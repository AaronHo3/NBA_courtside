# Courtside "game mode" UI, phases 1–2: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the shared "game" look (player cards, scoreboards, ticker, leaderboard, cards/list toggle, fantasy OVR and tier) and apply it to My league and Performers.

**Architecture:** The backend adds a pure rating function (`app/engine/rating.py`) and serves `ovr`, `tier` and `ovr_preseason` on the existing `PlayerView`. The frontend adds `frontend/src/components/game/`: React components with no Tailwind and one unlayered `gx-`-prefixed stylesheet imported once from `main.tsx`. That makes them usable in both the Tailwind app and `.fantasy-root`. The My league tabs and Performers then render through those components, keeping their current tables as the List view.

**Tech Stack:** FastAPI + numpy (services/fantasy, uv), React 19 + TypeScript + Vite + Vitest + Testing Library, Playwright (`make e2e-fantasy`).

**Spec:** `docs/superpowers/specs/2026-12-04-courtside-game-ui-design.md` (approved). Read it before any task.

## Global Constraints

- No Tailwind classes in `frontend/src/components/game/*` or `frontend/src/fantasy/*`. Keep `@source not "./fantasy"` in `src/index.css`. Do not import `src/fantasy/styles/*` anywhere else (DEC-31).
- Every `gx-` rule goes in `frontend/src/components/game/game.css`. The stylesheet has no `@layer` and only `gx-`-prefixed selectors, and only `frontend/src/main.tsx` imports it.
- Colours come from the existing `--c-*` tokens (dark default, `:root[data-theme="light"]`). Teal means you lead or are better, coral means you trail or are worse, and orange is for actions. Amber glow appears only on scoreboard score digits and the week label.
- Numbers use IBM Plex Mono with `font-variant-numeric: tabular-nums`. Headings use Barlow Semi Condensed.
- **Motion:** a 2px hover lift on cards; a score digit that changed fades in (≤200ms); the ticker scrolls and pauses on hover or focus. With `@media (prefers-reduced-motion: reduce)` all three are off and the ticker becomes a static wrapped list. Nothing animates on first render.
- **Tiers (both ratings, everywhere):**

  | OVR | Tier |
  |---|---|
  | 95+ | Pink Diamond |
  | 90–94 | Diamond |
  | 85–89 | Amethyst |
  | 80–84 | Ruby |
  | 75–79 | Sapphire |
  | 70–74 | Emerald |
  | 60–69 | Gold |
  | 50–59 | Silver |
  | below 50 | Bronze |

- **Fantasy OVR:** players in the standardization pool (`pool_mask` from `standardized()`) map by percentile of per-game value (`z_per_game.sum(axis=1)`) within the pool to 60–99. Everyone else maps by percentile among the rest to 40–59.
- **Accessibility:**
  - Every card is a `<button>` (or a link) whose accessible name includes the name, rating and tier.
  - The tier label is always rendered as text.
  - Text contrast is ≥ 4.5:1 in both themes.
- No API route, envelope or behaviour change beyond the three new `PlayerView` fields. Fantasy invariants are unchanged: no network or LLM on the pick-commit path, and engine functions stay pure.
- README and screenshots use the sanitized demo session `demo9fc7b974` only. Never commit `data/fantasy/sessions/`, `data/fantasy/nba/`, `data/analytics/`, `exports/` or `.env`.
- Commits are `<type>: <description>` and end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Before each commit run `make test-fantasy` and `cd frontend && npm test && npm run typecheck && npm run lint`. Analytics has one known pre-existing failure, `test_available_references_go_stale_after_the_configured_age`; leave it alone.

## Review Focus

1. **Ties and tiny pools in the rating.** If every pool player has the same value, or the pool holds one player, every rating must still be a finite integer in range. Pinned in Task 1 (`test_constant_values_and_singletons`).
2. **A player missing from the ranking snapshot.** `ovr` is `null` and the card shows "—" with the tier "Unrated" instead of crashing. Covered by Task 2's API test (`ovr_preseason` is `None` for a player absent from the preseason snapshot) and Task 4 (`renders unrated`).
3. **Light theme.** The tier colours and the scoreboard must stay readable in light mode. Task 3 adds the light overrides, and Task 15's screenshots cover both themes.
4. **A week with no stats yet, or a bye.** The jumbotron shows the projection labelled "projected", and a bye shows a single side with no crash. Pinned in Task 9 (`scoreboardFromMatchup` tests).
5. **Long lists stay fast to scan.** Free agents and All players default to the List view the first time, and the toggle persists per page. Pinned in Task 8 (`useViewMode` default and persistence) and Task 12.

---

## Phase 1: Foundation

### Task 1: Rating engine

**Files:**
- Create: `services/fantasy/app/engine/rating.py`
- Test: `services/fantasy/tests/test_rating.py`

**Interfaces:**
- Produces:
  - `TIERS: tuple[tuple[int, str], ...]`, ordered high to low: `((95,"Pink Diamond"),(90,"Diamond"),(85,"Amethyst"),(80,"Ruby"),(75,"Sapphire"),(70,"Emerald"),(60,"Gold"),(50,"Silver"),(0,"Bronze"))`.
  - `tier_for(ovr: int) -> str`.
  - `ovr_from_values(values: np.ndarray, pool_mask: np.ndarray) -> np.ndarray` returns an int array.
  - `@dataclass(frozen=True) class Rating: ovr: int; tier: str`.
  - `ratings(snap: Snapshot, league: LeagueConfig) -> dict[str, Rating]`, keyed by `player_id` and cached by `(snap.snapshot_id, league.n_managers, league.roster_size)`.

- [ ] **Step 1: Write the failing tests.**
  - `test_tier_boundaries`: `tier_for(95)=="Pink Diamond"`, `tier_for(94)=="Diamond"`, `tier_for(60)=="Gold"`, `tier_for(59)=="Silver"`, `tier_for(49)=="Bronze"`, `tier_for(40)=="Bronze"`.
  - `test_pool_maps_to_60_99_rest_to_40_59`: values `[5,4,3,2,1,0]` with the mask `[T,T,T,F,F,F]` give `[99,80,60,59,50,40]`. Use linear percentile by rank: `lo + round((hi-lo) * rank/(n-1))`, where rank 0 is the lowest.
  - `test_constant_values_and_singletons`: a pool of one gives 99, a rest of one gives 59, and equal values give equal ratings within the group (rank by average for ties).
  - `test_ratings_uses_per_game_value`: on a small `Snapshot` built the way `tests/test_rates.py` builds one, the player with the highest `standardized(...).z_per_game.sum(1)` is rated 99 and every value lies in `[40, 99]`.
- [ ] **Step 2: Run the tests and confirm they fail.** Run `cd services/fantasy && uv run pytest tests/test_rating.py -v`. Expected: ImportError.
- [ ] **Step 3: Implement.** Use `scipy.stats.rankdata(method="average")` if scipy is already a dependency. Otherwise use a numpy argsort with average ties. `ratings` calls `layer_a.standardized(snap, league)` and reads `.z_per_game.sum(axis=1)` and `.pool_mask`.
- [ ] **Step 4: Run the tests and confirm they pass.** Run the same command. Expected: 4 passed.
- [ ] **Step 5: Commit.** `feat: fantasy OVR rating and tiers from per-game value`

### Task 2: Serve `ovr`, `tier`, `ovr_preseason` on PlayerView

**Files:**
- Modify: `services/fantasy/app/api/schemas.py` (`PlayerView`, ~line 145)
- Modify: `services/fantasy/app/recommend/service.py:38` (`player_view`)
- Modify: `services/fantasy/app/season/service.py` (free-agent views ~line 831; roster moves ~631)
- Modify: `services/fantasy/app/season/insights.py:81` (`Ctx.view`)
- Regenerate: `frontend/src/fantasy/api/openapi.json` and `frontend/src/fantasy/api/schema.d.ts` (`cd services/fantasy && make openapi`)
- Test: `services/fantasy/tests/test_api_insights.py`, `services/fantasy/tests/test_api_season.py`
- Docs: `docs/fantasy/DECISIONS.md`, a new DEC-39 summarising the OVR scale and tier table, with a pointer to the spec.

**Interfaces:**
- Consumes: `ratings`, `Rating` (Task 1).
- Produces:
  - `PlayerView.ovr: int | None = None`, `PlayerView.tier: str | None = None` and `PlayerView.ovr_preseason: int | None = None`.
  - `player_view(snap, i, state=None, preseason: Snapshot | None = None)`.
  - Rule: when `state` is given, `ovr`/`tier` come from `ratings(snap, state.league)`. When `preseason` is given, `ovr_preseason` comes from `ratings(preseason, state.league)`, or `None` if the player is absent there.
- Callers that rank with the in-season snapshot pass `preseason=<the session snapshot>`. These are the free agents, `Ctx.view` (compare, brief, schedule, punt) and roster moves when they use `season.snap`. Performers and draft callers pass nothing.

- [ ] **Step 1: Write the failing tests.**
  - In `test_api_season.py`, add `test_free_agents_carry_ovr_and_preseason`: every `items[*].player` has `40 <= ovr <= 99`, a `tier` from the table, and an `ovr_preseason` that is an int.
  - In `test_api_insights.py`, add `test_compare_players_carry_ovr`.
  - Add `test_ovr_preseason_none_when_missing`, a unit test of `player_view` with a `preseason` snapshot that lacks the player.
- [ ] **Step 2: Run them and confirm they fail.** Run `uv run pytest tests/test_api_season.py tests/test_api_insights.py -k ovr -v`. Expected: KeyError or AssertionError on `ovr`.
- [ ] **Step 3: Implement** the schema fields, the `player_view` parameter, and the caller changes. Then run `make openapi`.
- [ ] **Step 4: Run all fantasy tests.** Run `make test-fantasy`. Expected: all pass.
- [ ] **Step 5: Commit.** `feat: serve fantasy OVR, tier and preseason OVR on player views (DEC-39)`

### Task 3: Game stylesheet and tier tokens

**Files:**
- Create: `frontend/src/components/game/game.css`
- Create: `frontend/src/components/game/tiers.ts`
- Modify: `frontend/src/main.tsx` (add `import './components/game/game.css'` after `./index.css`)
- Test: `frontend/src/components/game/tiers.test.ts`

**Interfaces:**
- Produces:
  - `type TierName = 'Pink Diamond' | 'Diamond' | 'Amethyst' | 'Ruby' | 'Sapphire' | 'Emerald' | 'Gold' | 'Silver' | 'Bronze'`.
  - `tierFor(ovr: number | null | undefined): TierName | null`, which mirrors Task 1's thresholds.
  - `tierSlug(t: TierName | null): string`, for example `'pink-diamond'`, or `'unrated'` for null.
- CSS custom properties `--gx-tier-<slug>-a`, `--gx-tier-<slug>-b` and `--gx-tier-<slug>-ink` (gradient stops plus a text colour), with light-theme overrides under `:root[data-theme="light"]`.
- Class roots used by later tasks: `gx-card`, `gx-board`, `gx-ticker`, `gx-lb`, `gx-toggle`, `gx-grid`, `gx-digits` (mono, tabular), `gx-glow` (the amber text-shadow, used only inside `gx-board`), `gx-lead` and `gx-trail` (teal and coral from `--c-*`).

- [ ] **Step 1: Write the failing test.** `tiers.test.ts` checks the same boundaries as `test_tier_boundaries`, plus `tierFor(null) === null` and `tierSlug('Pink Diamond') === 'pink-diamond'`.
- [ ] **Step 2: Run it and confirm it fails.** Run `cd frontend && npx vitest run src/components/game/tiers.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement `tiers.ts`, then write `game.css`.**
  - The stylesheet has no `@layer`.
  - It includes the reduced-motion block from Global Constraints.
  - Each ink colour must reach ≥ 4.5:1 against its card background in both themes. Check with any contrast calculator and note the ratios in a comment at the top of the tier section.
- [ ] **Step 4: Run the tests.** Run `npx vitest run src/components/game && npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit.** `feat: game stylesheet and tier tokens`

### Task 4: PlayerCard

**Files:**
- Create: `frontend/src/components/game/PlayerCard.tsx`
- Test: `frontend/src/components/game/PlayerCard.test.tsx`

**Interfaces:**
- Consumes: `tierFor`, `tierSlug` (Task 3). It also uses the headshot from `frontend/src/fantasy/components/performers/Portrait.tsx` (`Portrait`): move that file to `frontend/src/components/game/Portrait.tsx` and leave a re-export at the old path. In the moved file, render `className="portrait gx-portrait"` (and `fallback gx-portrait--fallback`) so the existing fantasy CSS keeps working and `game.css` styles the card version.
- Produces:

  ```ts
  type CardSize = 'full' | 'mini' | 'row'
  interface CardStat { label: string; value: string }
  interface PlayerCardProps {
    name: string; team: string | null | undefined; espnId: number | null | undefined
    positions: string[]; ovr: number | null | undefined; ratingLabel: string  // e.g. "Fantasy OVR"
    ratingHelp: string        // tooltip text: how the rating is made
    owner?: string            // "yours" | team name | "free agent" | "IR"
    stats?: CardStat[]        // up to 3 shown
    preseasonOvr?: number | null
    accent?: 'upgraded' | 'dimmed'
    demo?: boolean            // shows the existing demo flag text "demo"
    size?: CardSize           // default 'full'
    selected?: boolean
    onOpen?: () => void
  }
  export function PlayerCard(props: PlayerCardProps): JSX.Element
  ```

- [ ] **Step 1: Write the failing tests.**
  - `accessible name`: `getByRole('button', { name: /Aday Mara.*84.*Amethyst/ })`.
  - `renders unrated`: when `ovr={null}` it shows "—" and "Unrated".
  - `since preseason`: `ovr=84, preseasonOvr=79` shows "▲ 5 since preseason" with class `gx-lead`; `84/86` shows "▼ 2" with `gx-trail`; with no `preseasonOvr` there is no line.
  - `mini hides stats`: size `mini` renders no stat values.
  - `onOpen fires on click and Enter`.
  - `tier class`: the root has `gx-card--tier-amethyst`.
- [ ] **Step 2: Run them and confirm they fail.** Run `npx vitest run src/components/game/PlayerCard.test.tsx`.
- [ ] **Step 3: Implement.** The `ratingHelp` text goes in a `title` on the OVR, plus a visually hidden description linked with `aria-describedby`.
- [ ] **Step 4: Run the tests.** Run them again, plus `npx vitest run src/fantasy/components/performers` (Portrait re-export). Expected: PASS.
- [ ] **Step 5: Commit.** `feat: PlayerCard (full, mini, row)`

### Task 5: Scoreboard

**Files:**
- Create: `frontend/src/components/game/Scoreboard.tsx`
- Test: `frontend/src/components/game/Scoreboard.test.tsx`

**Interfaces:**
- Produces:

  ```ts
  interface BoardSide { label: string; score: number | string }
  interface BoardRow { key: string; label: string; left: string; right: string; leader: 'left' | 'right' | 'tie' | null; close?: boolean }
  interface ScoreboardProps {
    variant?: 'jumbotron' | 'tile'
    left: BoardSide; right: BoardSide | null  // null = bye
    center: string; centerSub?: string        // "WEEK 7", "day 4 / 7" or "projected"
    rows?: BoardRow[]; footer?: string        // footer: "projected: 89% to lose, 5.9–2.1"
    highlight?: 'left' | 'right' | null       // which side is the user's
    onOpen?: () => void
  }
  export function Scoreboard(props: ScoreboardProps): JSX.Element
  ```

- Digit fade: a `ScoreDigits` subcomponent keeps the previous value in a ref and adds `gx-digits--changed` only when the value changes after mount.

- [ ] **Step 1: Write the failing tests.**
  - `leader colours`: a row with `leader:'left'` gives the left cell `gx-lead` and the right cell `gx-trail`; a tie gives neither.
  - `close marker`: `close:true` renders the text "close".
  - `bye`: `right=null` renders "bye" and no right score.
  - `no fade on mount, fade on change`: the initial render has no `gx-digits--changed`, and a rerender with a new score adds it.
  - `glow only here`: the score elements have `gx-glow`.
- [ ] **Step 2: Run them and confirm they fail.** Run `npx vitest run src/components/game/Scoreboard.test.tsx`.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the tests and confirm they pass.**
- [ ] **Step 5: Commit.** `feat: Scoreboard (jumbotron, tile)`

### Task 6: Ticker

**Files:**
- Create: `frontend/src/components/game/Ticker.tsx`
- Test: `frontend/src/components/game/Ticker.test.tsx`

**Interfaces:**
- Produces: `interface TickerItem { id: string; kind: string; text: string; onSelect?: () => void }` and `export function Ticker({ items, label }: { items: TickerItem[]; label: string }): JSX.Element | null`.
- Structure: a `<section aria-label={label}>` wrapping a list. Each item is a button when it has `onSelect`, otherwise text. For the loop, the track renders the list twice and hides the copy with `aria-hidden` and `inert`. The scroll is a CSS animation in `game.css` that pauses on `:hover` and `:focus-within`. Under reduced motion only one copy shows and it wraps.

- [ ] **Step 1: Write the failing tests.**
  - `empty renders nothing`.
  - `items are reachable once`: `getAllByRole('button', { name: /Aday Mara/ })` has length 1, because the duplicate is inert or hidden.
  - `kind label shown`: the text "BACK".
  - `select fires`.
- [ ] **Step 2: Run them and confirm they fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the tests and confirm they pass.**
- [ ] **Step 5: Commit.** `feat: Ticker`

### Task 7: Leaderboard

**Files:**
- Create: `frontend/src/components/game/Leaderboard.tsx`
- Test: `frontend/src/components/game/Leaderboard.test.tsx`

**Interfaces:**
- Produces: `interface LeaderRow { id: string; rank: number; name: string; value: string; movement?: number; mine?: boolean }` and `export function Leaderboard({ rows, valueLabel, caption, onSelect }: { rows: LeaderRow[]; valueLabel: string; caption: string; onSelect?: (id: string) => void }): JSX.Element`.
- Movement: positive renders "▲n" with `gx-lead`, negative "▼n" with `gx-trail`, zero or undefined "·". The arrow has an accessible text such as "up 1".
- Markup: a `<table>` with the caption, so it is a real table for screen readers. The user's row gets `gx-lb__row--mine` and `aria-current="true"`.

- [ ] **Step 1: Write the failing tests.**
  - `movement arrows and text`.
  - `mine highlighted`.
  - `select by row button`.
- [ ] **Step 2: Run them and confirm they fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the tests and confirm they pass.**
- [ ] **Step 5: Commit.** `feat: Leaderboard`

### Task 8: ViewToggle and useViewMode

**Files:**
- Create: `frontend/src/components/game/ViewToggle.tsx`
- Test: `frontend/src/components/game/ViewToggle.test.tsx`

**Interfaces:**
- Produces:
  - `type ViewMode = 'cards' | 'list'`.
  - `useViewMode(pageKey: string, fallback: ViewMode): [ViewMode, (m: ViewMode) => void]`. It is stored in localStorage under `courtside.view.<pageKey>`, and a localStorage that throws is ignored.
  - `ViewToggle({ mode, onChange }: { mode: ViewMode; onChange: (m: ViewMode) => void })`. It is a two-button group with `aria-pressed`, labelled "Cards" and "List".

- [ ] **Step 1: Write the failing tests.**
  - `defaults to fallback`.
  - `persists per page`: set `cards` on page `a`, remount, and get `cards`; page `b` still gets its fallback.
  - `bad storage value falls back`.
  - `aria-pressed reflects mode`.
- [ ] **Step 2: Run them and confirm they fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the tests.** Run them and `npm run typecheck && npm run lint`. Expected: PASS.
- [ ] **Step 5: Commit.** `feat: ViewToggle with per-page persistence`

---

## Phase 2: My league and Performers

Each tab keeps its data loading, controls and existing test IDs. The new components wrap or precede the existing content. A test that asserts table markup either moves to the List view (by clicking "List" first) or is updated in the same task.

### Task 9: Scoreboard data adapters

**Files:**
- Create: `frontend/src/fantasy/lib/scoreboardData.ts`
- Test: `frontend/src/fantasy/lib/scoreboardData.test.ts`

**Interfaces:**
- Consumes: `MatchupPairView`, `WeekResultView`, `BriefResponse`, `CategoryDef` (or whatever `overview.categories` is typed as) from `fantasy/api/types`, and the `ScoreboardProps` shape (Task 5).
- Produces:
  - `scoreboardFromMatchup(pair: MatchupPairView, result: WeekResultView | null, names: (id: string) => string, userId: string, categories: { key: string; label: string; lower_is_better?: boolean }[]): ScoreboardProps`.
  - `scoreboardFromBrief(brief: BriefResponse, myName: string): ScoreboardProps`.
- Rules:
  - When `result` exists and any category value is non-null, the score is ESPN's `cats_won`, the rows are the values, and the leader comes from `results[key]`. The footer is `projected: <p>% to <win|lose>, <expected_a>–<expected_b>` from `pair.odds`.
  - Otherwise the score is `odds.expected_a/b` (1 decimal), `centerSub` is `'projected'`, and the rows use `cat_p_a` (leader is the side above 0.5, and |p−0.5| < 0.1 marks it close).
  - A bye gives `right = null`.
  - The user's side is always `left`, so swap home and away when the user is away.
  - Format FG% and FT% as `.xxx`; format counts as integers.

- [ ] **Step 1: Write the failing tests.**
  - `uses ESPN running score when the week has stats`.
  - `falls back to projection labelled projected`.
  - `user is always left even when away`.
  - `bye has no right side`.
  - `ratio cats formatted .xxx`.
  - `brief maps leader me/them/tie and close`.
- [ ] **Step 2: Run them and confirm they fail.** Run `npx vitest run src/fantasy/lib/scoreboardData.test.ts`.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the tests and confirm they pass.**
- [ ] **Step 5: Commit.** `feat: scoreboard adapters for matchups and the brief`

### Task 10: Matchups tab: jumbotron and tiles

**Files:**
- Modify: `frontend/src/fantasy/components/season/MatchupsTab.tsx`
- Test: `frontend/src/fantasy/components/season/MatchupsTab.test.tsx`

**Interfaces:**
- Consumes: `Scoreboard` (Task 5) and `scoreboardFromMatchup` (Task 9).
- Changes:
  - The featured matchup renders a `jumbotron` above the existing `MatchupCard`, whose detail, odds and roster moves stay.
  - The other pairings render as a grid of `tile` boards that replaces the compact list. Clicking a tile swaps it into the featured slot, using the existing `setSelectedKey` behaviour.
  - The week label is `WEEK <period>`.

- [ ] **Step 1: Update and add tests.**
  - `featured jumbotron shows my side left`.
  - `other pairings are tiles and clicking one features it` (replaces the list-based assertion).
  - Existing MatchupCard assertions stay.
- [ ] **Step 2: Run them and confirm they fail.** Run `npx vitest run src/fantasy/components/season/MatchupsTab.test.tsx`.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the tests and confirm they pass.**
- [ ] **Step 5: Commit.** `feat: matchups as a jumbotron plus scoreboard tiles`

### Task 11: Today tab: scoreboard, ticker, pickup cards

**Files:**
- Modify: `frontend/src/fantasy/components/season/TodayTab.tsx`
- Test: `frontend/src/fantasy/components/season/InsightTabs.test.tsx` (Today cases)

**Interfaces:**
- Consumes: `Scoreboard`, `scoreboardFromBrief`, `Ticker`, `PlayerCard`, and `openDrawer` from `useDraftStore`.
- Changes:
  - The header is a `jumbotron` from the brief.
  - The alerts and the injured list become one `Ticker`, with kinds from the alert kind (for example BACK, DEBUT, MINUTES ▲, OUT) and items that open the drawer.
  - "Playing today" becomes a row of `mini` cards.
  - Each pickup is an add card and a drop card with the need gain between them.
  - The `summaryLines` text stays below.

- [ ] **Step 1: Update tests.**
  - `today shows a scoreboard with the opponent`.
  - `alerts are in the ticker`.
  - `pickup add card opens the drawer`.
- [ ] **Step 2: Run them and confirm they fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the tests and confirm they pass.**
- [ ] **Step 5: Commit.** `feat: Today tab as a scoreboard with ticker and pickup cards`

### Task 12: All players and Free agents: card grid with List toggle

**Files:**
- Create: `frontend/src/fantasy/components/season/PlayerCardGrid.tsx` (maps `PlayerView` plus per-page stat picks to `PlayerCard`s in a `gx-grid`)
- Modify: `frontend/src/fantasy/components/season/LeaguePlayersTab.tsx` and `FreeAgentsTab.tsx`
- Test: `LeaguePlayersTab.test.tsx`, `FreeAgentsTab.test.tsx`, plus a new `PlayerCardGrid.test.tsx`

**Interfaces:**
- Consumes: `PlayerCard`, `ViewToggle`, `useViewMode`.
- Produces: `PlayerCardGrid({ items, onOpen }: { items: { player: PlayerView; owner: string; stats: CardStat[]; accent?: 'upgraded' | 'dimmed' }[]; onOpen: (playerId: string) => void })`. It shows the fantasy rating with `ratingLabel="Fantasy OVR"` and help text "Per-game value in this league's categories; 60+ means rosterable here."
- Defaults:
  - `useViewMode('league-players', 'list')` and `useViewMode('free-agents', 'list')`.
  - Free-agent cards show the page's top three category z values as stats. The owner line is "free agent", "yours" or the team name.
  - League player cards show contribution per game, games, and minutes.

- [ ] **Step 1: Write tests.**
  - `list is the default and the table is unchanged`.
  - `cards view renders one card per row in rank order`.
  - `choice persists after remount`.
- [ ] **Step 2: Run them and confirm they fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the tests and confirm they pass.**
- [ ] **Step 5: Commit.** `feat: card grid with list toggle for league players and free agents`

### Task 13: Power, Compare, Schedule, Punt

**Files:**
- Modify: `PowerTab.tsx`, `CompareTab.tsx`, `ScheduleTab.tsx`, `PuntTab.tsx` (all in `frontend/src/fantasy/components/season/`)
- Modify: `frontend/src/fantasy/styles/season.css` (fantasy-only layout for the VS bars, pips and meters)
- Test: `PowerTab.test.tsx`, `InsightTabs.test.tsx`

**Changes:**
- **Power:** a `Leaderboard` of `expected_cats` ("5.4 cats") with `movement` from `overview.movement`. The existing heatmap and compare panel stay below.
- **Compare:** two full `PlayerCard`s facing each other. Each category row is a pair of opposing bars sized by need-weighted value, with the leader side in `gx-lead`. The verdict line stays.
- **Schedule:** games per period render as pips (`●` played or scheduled, `○` empty up to the period's maximum). The count text is kept for screen readers (`aria-label="3 games"`).
- **Punt:** one panel per plan with a `<meter>` for the week-win chance (min 0, max 1) and the percentage as text.

- [ ] **Step 1: Write or update the tests.**
  - `power leaderboard marks my row and shows movement`.
  - `compare renders two cards and bars`.
  - `schedule pips have accessible counts`.
  - `punt meter value equals plan_win_prob`.
- [ ] **Step 2: Run them and confirm they fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the tests and confirm they pass.**
- [ ] **Step 5: Commit.** `feat: power leaderboard, VS compare, schedule pips, punt meters`

### Task 14: Results and Track record

**Files:**
- Modify: `frontend/src/fantasy/components/season/ResultsTab.tsx` and `PredictionsTab.tsx`
- Test: `PredictionsTab.test.tsx`, plus a new `ResultsTab.test.tsx`

**Changes:**
- **Results:** each finished matchup renders as a `tile` scoreboard via `scoreboardFromMatchup` with its `WeekResultView`. The existing table moves behind `useViewMode('results', 'cards')`.
- **Track record:** a strip of small squares above the table, one per finished prediction. A correct prediction gets `gx-lead` and the text "✓", a wrong one `gx-trail` and "✗", each with a title such as "Week 3: predicted Team A, 71%".

- [ ] **Step 1: Write the tests.**
  - `results tiles per finished matchup`.
  - `track strip shows one light per finished prediction with text marks`.
- [ ] **Step 2: Run them and confirm they fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the tests and confirm they pass.**
- [ ] **Step 5: Commit.** `feat: results as scoreboards and a track-record light strip`

### Task 15: Performers as a squad of cards, then a full check

**Files:**
- Modify: `frontend/src/fantasy/screens/PerformersScreen.tsx`. It is 390 lines, so put the card section in a new `frontend/src/fantasy/components/performers/PerformerCards.tsx`.
- Test: `frontend/src/fantasy/components/performers/PerformerCards.test.tsx`, plus any existing PerformersScreen tests
- Modify: `README.md` screenshots, if any show these screens (capture with `frontend/scripts/capture-screens.mjs` against `demo9fc7b974` only)

**Interfaces:**
- Consumes: `PlayerCardGrid` (Task 12), `useViewMode('performers', 'cards')`.
- Cards are in contribution order.
  - Set `accent: 'upgraded'` when `over_expected_per_game` is above +0.5, and `'dimmed'` when it is below −0.5.
  - The stats are contribution per game, games, and the top category from `contribution_by_category`.
  - Clicking a card sets the screen's existing `selectedId`/`openId`.
  - The existing charts, `FeatureCards` and the table (now the List view) stay.

- [ ] **Step 1: Write the tests.**
  - `cards ordered by contribution`.
  - `upgraded and dimmed accents follow over_expected_per_game thresholds`.
  - `clicking a card opens the drawer`.
- [ ] **Step 2: Run them and confirm they fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the full check.**
  - `make test-fantasy`.
  - `cd frontend && npm test && npm run typecheck && npm run lint`.
  - `make e2e-fantasy`. Update selectors only where a test asserted the replaced list in Matchups.
  - With `make dev` running, screenshot My league (Matchups, Today, Free agents in both views, Power) and Performers on the demo session, in dark and in light. Check the light theme's contrast and that nothing animates on load.
- [ ] **Step 5: Commit.** `feat: performers as a squad of player cards`. Then note the phase in `docs/fantasy/PROGRESS.md` in the same commit.
