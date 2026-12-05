# Courtside "game mode" UI, phase 4a (NBA OVR and the research pages): implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give every NBA player an NBA OVR and tier, and bring the seven NBA research pages into the game look:
- Player profile
- Compare
- Rankings
- Explorer
- Teams
- Matchups
- Shooting

**Architecture:**
- **Rating:** the analytics service computes the rating once per data refresh from the existing "balanced" lens. It serves the rating from one new endpoint, `GET /api/ratings/nba`.
- **Frontend:** reads that endpoint through one TanStack Query hook (`staleTime: Infinity`) and joins it to rows by `player_id`.
- **Cards:** every card comes from the existing `PlayerCard`, with two small extensions: an NBA headshot source, and a `TierBadge` for tables.
- **No change** to any existing analytics route or its response.

**Tech Stack:** FastAPI + pandas + pytest (`services/analytics`, uv), React 19 + TypeScript + Vite, Vitest + Testing Library, Playwright (`make e2e` with `make dev` up), Plotly (Explorer).

**Spec:** `docs/superpowers/specs/2026-12-04-courtside-game-ui-design.md` (approved). Read these sections:
- "Rating and tiers": the NBA OVR bullet.
- "Page by page → NBA research".
- "Constraints".

Read `docs/superpowers/plans/2026-12-05-courtside-game-ui-phase3.md` (Global Constraints) and `docs/analytics/ORIGINAL_CLAUDE.md` before any task.

**Split:** the spec's step 4 is "NBA research pages with the NBA OVR, then Scouting & film, then Data pages", and each step ships on its own. This plan is the first part. Scouting & film and the "system menu" restyle of Data & methods and Fantasy data health are phase 4b, with their own plan. Task 7 here only adds the rating's method section to Data & methods, because the spec requires the methods to be documented wherever a rating appears.

## Global Constraints

- Phase 1–3 constraints still apply:
  - no Tailwind in `src/components/game` (the research pages are Tailwind and may use it around the game components);
  - `gx-` rules live only in `game.css`;
  - the tier table and its thresholds;
  - motion limits, and nothing animates on first render;
  - cards are buttons or links whose accessible name includes name, rating and tier, and the tier label is always visible;
  - commit format, and `make test` before committing;
  - no Prettier on whole files.
- **NBA OVR definition, from the spec:**
  - the "balanced" lens percentile for the **current regular season**, with its minimums (10 games, 100 minutes), mapped linearly to 40–99;
  - computed once per season and data refresh, and cached in the analytics service;
  - cards always show the current season's rating, whatever season the page's tables show;
  - players under the minimums are **unrated**: the card shows "—" and "not enough games".
- **Analytics invariants:**
  - percentages are fractions;
  - null means missing;
  - demo and real data never mix (cards show the demo flag when `status.is_demo`);
  - the browser never contacts stats.nba.com (the NBA headshot CDN, `cdn.nba.com`, is already used and allowed);
  - every served row carries `source` and `fetched_at`.
- **Transparency:** each card's rating has its help text (what the rating is and how it is made), and Data & methods documents it. That page must say this is a user-defined index, not an official rating.
- **NBA Rankings shows no movement arrows** (spec: no previous ranking is stored).
- Where both ratings exist (a player profile with a fantasy session open), the card shows NBA OVR and offers Fantasy OVR on a toggle.

## Review Focus

1. **A player under the minimums, or one missing a lens component.** The card is unrated ("—", "Unrated" label, tag "not enough games"), not 40, and the rankings table shows "—" for him. Pinned in Task 1 (`under_minimums_is_unrated`, `missing_component_is_unrated`) and Task 2 (`unrated card says not enough games`).
2. **A page showing an older season.** The card still shows the current-season OVR and says so in its help text. A player retired before the current season is unrated with "not in the current season". Pinned in Task 1 (`rates_only_the_latest_regular_season`) and Task 3 (`profile of a retired player`).
3. **The ratings request fails or is slow.** Every page still renders its tables and charts, and cards show unrated until the data arrives. The hook never blocks a page. Pinned in Task 2 (`pages render while ratings load or fail`).
4. **Demo namespace.** Ratings come from demo data, cards carry the demo flag, and a real snapshot is never mixed in. Pinned in Task 1 (`demo namespace rows say source demo`) and Task 2 (`demo flag`).
5. **Fantasy toggle on the profile with no fantasy session, or with a player outside the fantasy snapshot.** No toggle appears; the NBA card stands alone. Pinned in Task 3 (`no toggle without a fantasy player`).

---

### Task 1: NBA OVR in the analytics service

**Files:**
- Create: `services/analytics/app/analytics/rating.py`
- Create: `services/analytics/app/api/routers/ratings.py`; register it in `app/main.py` the same way the other routers are registered
- Test: `services/analytics/tests/analytics/test_nba_rating.py`, `services/analytics/tests/api/test_ratings_api.py`

**Interfaces:**
- Produces:
  - `TIER_FLOORS` in `app/analytics/rating.py`, copied from `frontend/src/components/game/tiers.ts`: 95 Pink Diamond, 90 Diamond, 85 Amethyst, 80 Ruby, 75 Sapphire, 70 Emerald, 60 Gold, 50 Silver, else Bronze.
  - `tier_for(ovr: int | None) -> str | None`.
  - `current_regular_season(db: Database) -> str | None`: the newest `season` in `player_season` that has `season_type = 'Regular Season'` rows.
  - `@dataclass(frozen=True) class NbaRating: player_id: int; ovr: int | None; tier: str | None; reason: str | None`. `reason` is `None` when rated; otherwise `"not enough games"` (below 10 GP or 100 minutes) or `"missing components"` (ineligible in the lens).
  - `nba_ratings(db: Database, season: str) -> list[NbaRating]`:
    - runs `rankings.rank(db, season, "Regular Season", list(LENS_INDEX["balanced"].components), mode="rate", normalization="percentile", min_gp=10, min_minutes=100.0)`;
    - eligible rows are sorted by `score` descending;
    - with `n` eligible rows, the row at 0-based position `i` gets `ovr = round(40 + 59 * (n - 1 - i) / (n - 1))`, and `99` when `n == 1`. Ties share the higher OVR (rank by `method="min"` on score).
    - every other player with a `player_season` row for that season is unrated, with the reason above.
  - `cached_nba_ratings(db: Database, namespace: str, generated_at: datetime | None) -> tuple[str | None, list[NbaRating]]`: a module-level dict keyed by `(namespace, generated_at, season)`, so a data refresh (new `generated_at`) recomputes.
  - `GET /api/ratings/nba`, which returns `ok(rows, meta)`:
    - each row is `{player_id, ovr, tier, reason, source, fetched_at}`, where `source` is `"demo"` in the demo namespace and `"derived:balanced-lens"` otherwise, and `fetched_at` is `manifest.generated_at`;
    - `meta` is `{season, season_type: "Regular Season", lens: "balanced", min_gp: 10, min_minutes: 100, population_size, method}`. `method` is exactly: `"Percentile of the Balanced lens score among players with at least 10 games and 100 minutes this regular season, mapped linearly to 40–99. A user-defined index, not an official rating."`
    - with no current season it returns `ok([], {... season: None})`.
  - Frontend path: `/api/analytics/ratings/nba`.

- [ ] **Step 1: Write the failing tests.** Use the session `demo_layout` / `client` fixtures from `tests/conftest.py`.
  - `test_nba_rating.py`:
    - `test_tier_for_thresholds`: 95 gives Pink Diamond; 94 Diamond; 60 Gold; 59 Silver; 49 Bronze; `None` gives `None`.
    - `test_top_eligible_is_99_and_bottom_is_40`: for the demo current season, the max OVR is 99, the min among rated is 40, and every rated OVR is within 40–99.
    - `test_order_follows_the_balanced_lens`: sorting rated players by OVR descending gives the same `player_id` order as the eligible rows of `rank(...)` with the balanced lens.
    - `test_under_minimums_is_unrated`: a player with `gp < 10` or `min < 100` has `ovr is None`, `tier is None` and `reason == "not enough games"`.
    - `test_missing_component_is_unrated`: monkeypatch one eligible row's `net_rating` to NaN in the population, or pick an ineligible demo row if one exists. That player has `reason == "missing components"`.
    - `test_rates_only_the_latest_regular_season`: `current_regular_season(db)` equals the max season in `player_season`, and a player who only has older seasons is absent from `nba_ratings(...)`.
  - `test_ratings_api.py`:
    - `test_ratings_endpoint_envelope`: `success` is true; `meta.lens == "balanced"`; `meta.min_gp == 10`; `meta.method` starts with `"Percentile of the Balanced lens"`; every row has `source` and `fetched_at` keys.
    - `test_demo_namespace_rows_say_source_demo`: every row's `source == "demo"`.
    - `test_ratings_are_cached_per_refresh`: two calls return identical data, and `rating.rank` is called once (monkeypatch a counter).
- [ ] **Step 2: Run** `cd services/analytics && uv run pytest -q tests/analytics/test_nba_rating.py tests/api/test_ratings_api.py`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement** `rating.py` and the router. Read `namespace` and `generated_at` through the existing deps (`get_namespace`, `get_layout` → `Manifest.load(layout).generated_at`).
- [ ] **Step 4: Run** the same command, then `make test-analytics`. Expected: PASS.
- [ ] **Step 5: Commit** — `feat: NBA OVR rating from the balanced lens, served at /api/ratings/nba`

---

### Task 2: Frontend NBA rating plumbing, card headshot source, tier badge

**Files:**
- Modify: `frontend/src/components/game/PlayerCard.tsx` and `Portrait.tsx` (an optional headshot URL)
- Create: `frontend/src/components/game/TierBadge.tsx`, plus its styles in `game.css`
- Create: `frontend/src/lib/nbaRating.ts`, `frontend/src/lib/nbaRating.test.ts`
- Modify: `frontend/src/hooks/useApi.ts` (`useNbaRatings`), `frontend/src/lib/types.ts` (`NbaRatingRow`, `NbaRatingMeta`)
- Test: `frontend/src/components/game/PlayerCard.test.tsx`, `frontend/src/components/game/TierBadge.test.tsx`

**Interfaces:**
- Produces:
  - `PlayerCardProps.portraitSrc?: string | null`. When it is present, `Portrait` uses it instead of the ESPN URL, with the same initials fallback on error. `Portrait` gains a matching `src?: string | null` prop.
  - `TierBadge({ ovr, reason }: { ovr: number | null | undefined; reason?: string | null })`:
    - renders `<span className="gx-tier gx-tier--{slug}" title={reason ?? undefined}>{ovr} {tier}</span>`;
    - unrated renders `<span className="gx-tier gx-tier--unrated">—</span>` with a `gx-sr` "unrated" and the reason as title;
    - the colour is the tier's `--gx-tier-*-a` outline only; the label is always text.
  - `useNbaRatings(): { get: (playerId: number) => NbaRatingRow | undefined; meta: NbaRatingMeta | undefined; isLoading: boolean; isError: boolean }`:
    - query key `['nba-ratings']`, path `/api/analytics/ratings/nba`, `staleTime: Infinity`, `retry: 1`;
    - while loading or after an error, `get` returns `undefined`.
  - In `src/lib/nbaRating.ts`:
    - `NBA_RATING_LABEL = 'NBA OVR'`;
    - `nbaRatingHelp(meta?: NbaRatingMeta): string`, which is `meta.method` plus `" Season: {meta.season}."`, or a static fallback of the same wording without the season;
    - `nbaCardProps(p: { player_id: number; full_name: string; team_abbreviation?: string | null; position?: string | null }, rating: NbaRatingRow | undefined, meta?: NbaRatingMeta, isDemo?: boolean): PlayerCardProps`. It returns:
      - `name`, `team`, `espnId: null`;
      - `portraitSrc: nbaHeadshotUrl(p.player_id)`;
      - `positions` from `position` split on `-`;
      - `ovr: rating?.ovr ?? null`;
      - `ratingLabel: NBA_RATING_LABEL`, `ratingHelp: nbaRatingHelp(meta)`;
      - `tags: [{ text: rating?.reason ?? 'not enough games' }]` when unrated and the ratings have loaded, and no tag while loading;
      - `demo: isDemo`.

- [ ] **Step 1: Write the failing tests.**
  - `PlayerCard.test.tsx`, `it('uses the given headshot source')`: with `portraitSrc="https://cdn.nba.com/x.png"`, the img `src` is that URL; with an error event, the initials fallback shows.
  - `TierBadge.test.tsx`:
    - `it('shows rating and tier as text')`: `ovr={92}` gives the text `92 Diamond` and the class `gx-tier--diamond`.
    - `it('unrated shows a dash and why')`: `ovr={null} reason="not enough games"` gives the text `—`, the title `not enough games` and the sr text `unrated`.
  - `nbaRating.test.ts`:
    - `it('builds an NBA card')`: `nbaCardProps({ player_id: 1628983, full_name: 'Shai', team_abbreviation: 'OKC', position: 'G-F' }, { player_id: 1628983, ovr: 97, tier: 'Pink Diamond', reason: null, … }, meta)` gives `positions` `['G', 'F']`, `ovr` 97, `ratingLabel` `NBA OVR`, and a `portraitSrc` containing `1628983`.
    - `it('unrated card says not enough games')`: a rating with `ovr: null, reason: 'not enough games'` gives `tags[0].text` `not enough games`.
    - `it('no tag while ratings load')`: `rating` undefined and `meta` undefined gives no tags and `ovr` null.
    - `it('demo flag')`: `isDemo` true gives `demo: true`.
  - `useApi`-level: `it('pages render while ratings load or fail')`. Render a minimal component that calls `useNbaRatings()` and renders a card from `nbaCardProps`, with `fetch` stubbed to reject. The card renders with the accessible name `Shai, NBA OVR, Unrated`, and nothing throws.
- [ ] **Step 2: Run** `cd frontend && npx vitest run src/components/game src/lib/nbaRating.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** `.gx-tier` is an inline pill using the tier variables already defined in `game.css` (border `1px solid var(--gx-tier-{slug}-a)`), with mono digits, and readable in light theme too.
- [ ] **Step 4: Run** the tests, then `npx tsc -b --noEmit`. Expected: PASS.
- [ ] **Step 5: Commit** — `feat: NBA rating hook, card headshot source and tier badge`

---

### Task 3: Player profile hero card with the rating toggle

**Files:**
- Modify: `frontend/src/pages/player/ProfileHero.tsx`, `frontend/src/pages/PlayerProfile.tsx`
- Modify: `frontend/src/lib/fantasyBridge.ts` (re-export `FANTASY_RATING_LABEL` and `FANTASY_RATING_HELP` from `@/fantasy/lib/cardProps`)
- Test: create `frontend/src/pages/player/ProfileHero.test.tsx`

**Interfaces:**
- Consumes: Task 2's `nbaCardProps`, `useNbaRatings` and `portraitSrc`.
- Produces:
  - `ProfileHero` gets a new prop, `cardStats: CardStat[]`. `PlayerProfile` passes the focus season's per-game PTS, REB and AST (`row.pts / row.gp` etc. from `focusRow`, formatted with one decimal; `[]` when there is no row).
  - The hero's `<Portrait size="xl">` is replaced by a `size="full"` `PlayerCard` with no `onOpen` (the page is already the player).
  - A `Segmented` toggle labelled `Rating`, with options `NBA OVR` and `Fantasy OVR`, renders under the card only when `useFantasyPlayer(id).player` is non-null. It is not persisted: the default is NBA. With Fantasy selected, `ovr`, `ratingLabel` and `ratingHelp` come from the fantasy player (`player.ovr`, the bridge constants), and everything else stays the same.
  - The rest of the hero (name heading, team line, fantasy line, actions) is unchanged. The `rise-in` on the header stays, because it is pre-existing.

- [ ] **Step 1: Write the failing tests** in `ProfileHero.test.tsx`. Mock `@/hooks/useApi`'s `useNbaRatings` and `@/lib/fantasyBridge`'s `useFantasyPlayer`, the way `Overview.test.tsx` mocks its hook.
  - `it('leads with the NBA card')`: `getByRole('group', { name: /Shai Gilgeous-Alexander, NBA OVR 97, Pink Diamond/ })`.
  - `it('toggles to the fantasy rating')`: with a fantasy player whose `ovr` is 88, clicking `Fantasy OVR` changes the group's name to `/Fantasy OVR 88, Amethyst/`.
  - `it('no toggle without a fantasy player')`: `queryByRole('group', { name: 'Rating' })` is null.
  - `it('profile of a retired player')`: a rating row with `ovr: null, reason: 'not in the current season'` gives a card named `/NBA OVR, Unrated/` whose description contains `not in the current season`. Ruling for the implementer: Task 1 omits such players entirely, so `get()` returns undefined. In that case, once the ratings have loaded (meta present), `nbaCardProps` uses the reason `not in the current season`, not `not enough games`. Add that branch to `nbaCardProps` with its own unit test in `nbaRating.test.ts`.
- [ ] **Step 2: Run** `cd frontend && npx vitest run src/pages/player src/lib/nbaRating.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run src/pages && npx tsc -b --noEmit`. Expected: PASS.
- [ ] **Step 5: Commit** — `feat: player profile leads with the card, with an NBA/fantasy rating toggle`

---

### Task 4: Compare as cards side by side

**Files:**
- Modify: `frontend/src/pages/compare/RosterStrip.tsx`
- Test: create `frontend/src/pages/compare/RosterStrip.test.tsx`

**Interfaces:**
- Consumes: Task 2.
- Produces:
  - The chips become a `<ul role="list" aria-label="Players in this comparison">` of `size="full"` cards, one `<li>` per player.
  - Under each card:
    - the colour swatch, with text "colour on every chart" in `sr-only`;
    - a `Remove {name}` button.
  - The card's `onOpen` navigates to `/players/{id}`; this replaces the sr-only link.
  - Card stats are `[]`: the comparison table right below already carries the numbers.
  - The list wraps (`flex flex-wrap gap-3`), and six cards must not overflow at 390px (they wrap).
  - The search box, the Clear button and the overflow notices are unchanged.
  - The table's existing per-row leader highlight (`r.best`) already satisfies "each stat row highlights its leader"; leave it.

- [ ] **Step 1: Write the failing test.** `it('shows each compared player as a card with a remove button')`: with 2 players and `useNbaRatings` mocked, `getAllByRole('listitem')` has length 2. Clicking `Remove Player A` calls `onRemove(id)`. Clicking the card navigates to `/players/{id}` (use a `MemoryRouter` plus a location probe).
- [ ] **Step 2: Run** `npx vitest run src/pages/compare`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run src/pages && npx tsc -b --noEmit`. Expected: PASS.
- [ ] **Step 5: Commit** — `feat: compare shows the players as cards side by side`

---

### Task 5: Rankings tier column; Explorer coloured by tier with the selected player's card

**Files:**
- Modify: `frontend/src/pages/rankings/RankingTable.tsx`
- Modify: `frontend/src/pages/explorer/helpers.ts` (a `TIER` colour key next to `POSITION` and `NONE`), `ExplorerChart.tsx`, `ChartControls.tsx`, `SelectionStrip.tsx`
- Modify: `frontend/src/components/game/tiers.ts` (`TIER_COLOURS`)
- Test: `frontend/src/pages/Rankings.test.tsx`, `frontend/src/pages/explorer/LeagueExplorer.test.tsx`, `frontend/src/components/game/tiers.test.ts`

**Interfaces:**
- Produces:
  - **Rankings:** an `OVR` column right after `#`. Its cell is `<TierBadge ovr={get(id)?.ovr} reason={…} />`, it sorts by OVR with unrated last, and its header has the title `NBA OVR: current regular season, Balanced lens (see Data & methods)`. This column always shows the current season, whatever season the ranking shows; the header title says so. No movement column.
  - `TIER_COLOURS: Record<TierName | 'Unrated', string>`: hex values for Plotly, matching the `--gx-tier-*-a` dark-theme values in `game.css`. Plotly cannot read CSS variables; add a comment saying the two must stay in step.
  - **Explorer colour by tier:**
    - The colour select gains `Tier (NBA OVR)` (`TIER = '__tier'` in helpers).
    - The chart then draws one trace per tier, in tier order, named by tier (legend = tier labels, so colour is never the only signal), plus an `Unrated` trace in the unrated colour.
    - Hover text gains `NBA OVR {ovr} · {tier}`.
  - **SelectionStrip:** with a row selected (or hovered, when the chart reports a hovered row), shows a `size="full"` `PlayerCard` from `nbaCardProps` beside the existing values and actions. The card's `onOpen` goes to `/players/{id}`. Plotly hover cannot render React, so the card shows in the strip; that is the "hovering or focusing a point shows the full card" behaviour (focus = keyboard selection from the table).

- [ ] **Step 1: Write the failing tests.**
  - `Rankings.test.tsx`, `it('shows each player\'s NBA OVR tier')`: with ratings mocked (97 for the first row, unrated for the second), the first row contains `97 Pink Diamond` and the second `—`. There is no `movement` column header.
  - `tiers.test.ts`, `it('has a plot colour for every tier and unrated')`: the keys equal `[...TIER_NAMES, 'Unrated']`.
  - `LeagueExplorer.test.tsx`:
    - `it('colours by tier')`: selecting `Tier (NBA OVR)` makes the chart's data (read through the existing Plot mock) have trace names that are a subset of the tier names plus `Unrated`.
    - `it('selected player shows the card')`: clicking a table row shows `getByRole('button', { name: /NBA OVR/ })` inside the selection strip.
- [ ] **Step 2: Run** `npx vitest run src/pages/Rankings.test.tsx src/pages/explorer src/components/game/tiers.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run src/pages src/components && npx tsc -b --noEmit`. Expected: PASS.
- [ ] **Step 5: Commit** — `feat: rankings show NBA OVR tiers; explorer colours by tier and shows the selected card`

---

### Task 6: Teams roster hand, Matchups VS, Shooting card

**Files:**
- Modify: `frontend/src/pages/teams/RosterPanel.tsx`, `frontend/src/pages/matchups/PairDetail.tsx`, `frontend/src/pages/ShootingLab.tsx`
- Test: `frontend/src/pages/teams/RosterPanel.test.tsx` (create), `frontend/src/pages/MatchupExplorer.test.tsx`, `frontend/src/pages/ShootingLab.test.tsx`

**Interfaces:**
- Produces:
  - **Teams:** `RosterPanel` starts with a `<ul role="list" aria-label="{team} roster" className="gx-hand">` of `size="mini"` cards, sorted by minutes descending. Each card's `onOpen` goes to `/players/{id}`. The shares chart and the table follow, unchanged. The hand uses the `.gx-hand` class from phase 3.
  - **Matchups:** `PairDetail` starts with a VS header: the scorer's `size="full"` card, a centre `VS` label (`gx-board-week gx-glow`, decorative, `aria-hidden`), and the defender's card. Names come from the pair's rows (`off_player_name`, `def_player_name`), positions from `off_position` and `def_position`. On narrow widths the two cards stack. The season table stays below.
  - **Shooting:** when subject A is a player, a `size="full"` card for that player sits beside the court, above the court on narrow widths. Team subjects get no card.
- **Rulings (stated in the DEC entry, Task 7):**
  - The spec's Teams "team banner" is the existing `TeamHeader`, unchanged.
  - The spec's "lineups and on/off as scoreboards against opponents" is not built: lineup and on/off rows are not paired with opponents in the data, and a scoreboard with one side would mislead. They stay tables.
  - The Matchups "stat comparisons as opposing bars" is not built: the pair's numbers are one player's possessions against the other, not two comparable stat lines. The table stays.
  - Shooting's "court drawn dark with zones lit cold→hot" is the court as it is (already themed, zones already coloured by FG% vs league); no restyle.

- [ ] **Step 1: Write the failing tests.**
  - `RosterPanel.test.tsx`, `it('opens with the roster as a hand of cards by minutes')`: 3 roster rows with min 30, 10 and 20 give a list `/roster/` whose buttons appear in that minutes order (30, 20, 10).
  - `MatchupExplorer.test.tsx`, `it('pair detail faces the two players')`: with the pair query mocked, there are two cards named `/Scorer Guy, NBA OVR/` and `/Defender Guy, NBA OVR/`, in that DOM order.
  - `ShootingLab.test.tsx`, `it('shows the player card beside the court')`: with subject A a player, a card named `/{player name}, NBA OVR/` exists; with subject A a team, no card.
- [ ] **Step 2: Run** `npx vitest run src/pages`. Expected: FAIL (the 3 new tests).
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run src/pages && npx tsc -b --noEmit && npm run lint`. Expected: PASS, and lint stays at the baseline of 32 warnings.
- [ ] **Step 5: Commit** — `feat: team roster hand, matchup VS header and the shooter's card`

---

### Task 7: Method docs, browser guard, decisions, media

**Files:**
- Modify: `frontend/src/pages/methodology/MethodsSections.tsx` (a "Ratings (OVR)" section)
- Create: `frontend/e2e/game-look.spec.ts` (analytics suite; `make e2e` with `make dev` running)
- Modify: `docs/fantasy/DECISIONS.md` (DEC-41 for this plan's rulings), `docs/fantasy/PROGRESS.md`
- Modify: README media for the player profile (`docs/media/shots/player-profile.png`), recaptured with `frontend/scripts/capture-screens.mjs` against the real `nba` namespace, which is public NBA data. No fantasy session is needed for this shot. Close any fantasy session in the capture browser, or pass none, so no private league name appears.

**Interfaces:**
- **Methods section:**
  - The section is titled `Ratings (OVR)`, with id `ratings`, so `SectionNav` links to it. It has two subsections:
    - **NBA OVR:** the `meta.method` sentence; the components and weights of the Balanced lens (read from `useLenses()`, not hard-coded); the minimums; what unrated means; and that cards show the current regular season.
    - **Fantasy OVR:** `FANTASY_RATING_HELP` from the bridge.
  - Both subsections list the tier table.
- **E2E checks** in `game-look.spec.ts`:
  - on `/players/{id}` for a rated player, `.gx-card` has a gradient `background-image`, and its accessible name contains `NBA OVR`;
  - on `/rankings`, the first data row contains a `.gx-tier` element;
  - on `/compare?ids=a,b` (use the URL format `pages/compare/sync.ts` writes), there are two `.gx-card` elements and no horizontal overflow at 390px.

- [ ] **Step 1: Write the methods section test** in `frontend/src/pages/methodology/` (create `MethodsSections.test.tsx` if none exists). `it('documents both ratings and the tier table')`: headings `NBA OVR` and `Fantasy OVR` exist, the text `not an official rating` is present, and `Pink Diamond` appears in a table. Run it → FAIL. Implement → PASS.
- [ ] **Step 2: Write the E2E spec**, run `make e2e` with `make dev` up → PASS. Then run `make e2e-fantasy`; it is unaffected but must stay green.
- [ ] **Step 3: DEC-41, PROGRESS and media.**
  - DEC-41 lists:
    - the one-endpoint join (instead of fields on every row);
    - the 4a/4b split;
    - the four Task 6 rulings;
    - the Explorer hover-to-strip choice;
    - Rankings keeps its sortable table with a tier column, rather than becoming the 4-column `Leaderboard`: the table carries every lens component, a contribution panel per row and CSV export, which the leaderboard cannot;
    - the "not in the current season" reason.
  - Recapture `player-profile.png` at 1440×900. Confirm no fantasy session id or league name appears in the image or in any committed file.
- [ ] **Step 4: Full checks:** `make test`, `cd frontend && npm run typecheck && npm run lint`.
- [ ] **Step 5: Commit** — `docs: NBA OVR method, phase 4a decisions, progress and media`
