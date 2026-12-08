# Courtside "game mode" UI, phase 4b (Scouting & film, Data pages): implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bring the last pages into the game look:
- **Scouting:** shortlists as a card binder; reports open with the players' cards on top.
- **Games:** each game a scoreboard tile; the game page's header a jumbotron; play-by-play as a ticker-styled feed.
- **Evidence:** footage in a dark film-room frame with a replay HUD and recoloured timeline markers.
- **Data & methods and Fantasy data health:** a plain "system menu" layout.

**Architecture:**
- **One backend change, additive:** shortlist entries in API responses gain the player's identity (`full_name`, `team_abbreviation`, `position`) so a card can be drawn. Stored shortlists are not changed. No route or envelope changes.
- **New game components** in `src/components/game`, written without Tailwind and styled in `game.css`:
  - `EventFeed`
  - `FilmFrame`
  - `ReplayHud`
  - `SystemMenu` and `SystemRows`

  They take plain display props (strings and ids), never analytics or fantasy API types, so the copilot may use them (DEC-31).
- **Existing pieces are reused:**
  - cards come from `PlayerCard`, `nbaCardProps` and `useNbaRatings`, exactly as in phase 4a;
  - tiles and the game-page jumbotron come from `Scoreboard`;
  - the Cards/List switch comes from `useViewMode`/`ViewToggle`.

  Every table stays reachable from its List view, or from the feed's table toggle.

**Tech Stack:** FastAPI + pandas + pytest (`services/analytics`, uv), React 19 + TypeScript + Vite, Vitest + Testing Library, Playwright (`make e2e` with `make dev` up; `make e2e-fantasy`).

**Spec:** `docs/superpowers/specs/2026-12-04-courtside-game-ui-design.md` (approved). Read these sections:
- "Page by page → Scouting & film".
- "Page by page → Data & methods / Fantasy data health".
- "Constraints".
- "Left to the builder".

Also read the Global Constraints of `docs/superpowers/plans/2026-12-05-courtside-game-ui-phase4a.md`.

**Split:** this is the rest of the spec's step 4 ("…then Scouting & film, then Data pages"). After it, every page in the spec has its game presentation.

## Global Constraints

- **Phase 1–4a constraints still apply:**
  - no Tailwind in `src/components/game` or `src/fantasy`, and `gx-` rules live only in `game.css`;
  - the copilot imports only from `src/fantasy` and `src/components/game`;
  - nothing animates on first render, and motion limits hold;
  - cards are buttons or links whose accessible name includes name, rating and tier, and the tier label is always visible;
  - commit format `<type>: <description>`, and `make test` before committing;
  - no Prettier on whole files.
- **NBA cards** use `nbaCardProps(player, ratings.get(id), ratings.meta, isDemo)`. That means the current-season NBA OVR, "—" plus a reason when unrated, and the demo flag when `status.is_demo`.
- **"Every page keeps its content and controls"** (spec). Nothing is removed:
  - pin, remove and draft report on shortlists;
  - claims, interpretation, download and status on reports;
  - period filter, field-goals filter, paging and event selection on play-by-play;
  - upload, review and shortcuts on evidence;
  - every section on Data & methods and Health.
- **Tables move to the List view, never away.** Tests that assert table markup switch to the List view or are updated alongside the change (spec Constraints).
- **Analytics invariants:**
  - null means missing: an unknown player identity is `null`, never `""`;
  - demo and real data never mix: identities come from the active namespace's `players` table;
  - provider clips stay references, never downloaded.
- **Data pages: "plain, readable 'system menu' styling; no cards needed".** That means:
  - flat sections;
  - a left menu with the current section marked by `aria-current` and a visible marker, not colour alone;
  - key/value rows in place of stat tiles;
  - no cards, no glow, no tiers.

## Review Focus

1. **A shortlist entry whose player is not in the `players` table** (another namespace, or a deleted bio). Its identity fields are `null`, and the card or row shows "Player {id}" with no team. Pinned in Task 1 (`test_unknown_player_identity_is_null`) and Task 2 (`entry without a name falls back to its id`).
2. **A game with no score yet, or a neutral-site game.** The tile shows "–" for each score and uses "vs" with a "Neutral site" sub-line, rather than claiming a home team. Pinned in Task 4 (`unplayed and neutral games`).
3. **Play-by-play feed paging and filters.** Previous/Next and the period and field-goal filters still drive the feed. A selected event stays marked with `aria-pressed`, and selecting it again clears the selection. Pinned in Task 5 (`feed keeps paging and selection`).
4. **Evidence asset with no segments, or a playhead outside every segment.** The HUD shows the time code and "NO SEGMENT"; it is never blank and never crashes. Pinned in Task 6 (`hud without a segment`).
5. **Health screen when every snapshot is demo, or when there are snapshot errors.** Both callouts still render inside the system-menu layout. Pinned in Task 7 (`health keeps the demo and error callouts`).

---

### Task 1: Shortlist entries carry player identity (analytics)

**Files:**
- Modify: `services/analytics/app/data/repositories/players.py`: add `identities`.
- Modify: `services/analytics/app/api/routers/scouting.py`: every route that returns a shortlist with entries (create, detail, patch, entry add, patch and delete) passes it through `_with_identities`.
- Modify: `services/analytics/app/scouting/reports.py`: `report["shortlist"]` entries get the same enrichment where the report is assembled for the API (`get_report` / create).
- Modify: `frontend/src/lib/types.ts`: `ShortlistEntry` gains `full_name?: string | null; team_abbreviation?: string | null; position?: string | null`.
- Test: `services/analytics/tests/api/test_scouting_shortlists.py`

**Interfaces:**
- Produces:
  - `players_repo.identities(db: Database, player_ids: Sequence[int]) -> dict[int, dict]`. It maps each known id to `{"full_name", "team_abbreviation", "position"}`; unknown ids are absent. It makes one query: `players` with the latest `player_season.team_abbreviation`, by the same rule `search` uses (latest season, most games).
  - `_with_identities(db, shortlist: dict) -> dict` in the router. It returns a **new** dict whose entries each carry the three keys, `None` when unknown. The state DB is never written.

- [ ] **Step 1: Write the failing tests** in `test_scouting_shortlists.py`:
  - `test_entries_carry_player_identity`: create a 4-entry shortlist as in the existing lifecycle test. Every entry from `GET /api/scouting/shortlists/{id}` has a non-empty `full_name`, and has the `team_abbreviation` and `position` keys.
  - `test_unknown_player_identity_is_null`: add entry `player_id=999999999` through `POST …/entries`. The detail shows that entry with `full_name is None`, `team_abbreviation is None` and `position is None`.
  - `test_report_shortlist_entries_carry_identity`: draft a report from the shortlist. Every `report["shortlist"]["entries"][i]["full_name"]` is a string.
- [ ] **Step 2: Run** `cd services/analytics && uv run pytest tests/api/test_scouting_shortlists.py -q`. Expected: the 3 new tests FAIL with a KeyError or assertion on `full_name`.
- [ ] **Step 3: Implement** `identities` and `_with_identities`, and wire them into the routes and the report payload.
- [ ] **Step 4: Run** the same file, then `uv run pytest -q` for the whole analytics suite. Expected: all pass.
- [ ] **Step 5: Commit:** `feat: shortlist entries carry player identity`.

### Task 2: Shortlist card binder

**Files:**
- Create: `frontend/src/pages/scouting/ShortlistBinder.tsx`
- Modify: `frontend/src/pages/ShortlistDetail.tsx`: the "Who is on it?" panel gets `ViewToggle` in its `actions`, with `useViewMode('shortlist', 'cards')`. Cards shows the binder; List shows the current list unchanged except that the name comes from `full_name`.
- Modify: `frontend/src/pages/scouting/ShortlistDrawer.tsx`: use `e.full_name ?? playerNames[e.player_id] ?? \`Player ${e.player_id}\`` for the name. The drawer stays a compact list (it is the working tool beside the candidate table).
- Test: `frontend/src/pages/scouting/ShortlistBinder.test.tsx`

**Interfaces:**
- Consumes: Task 1's entry fields; `nbaCardProps`, `useNbaRatings` and `useStatus` as used in `pages/matchups/PairDetail.tsx`.
- Produces: `ShortlistBinder({ entries, season, onPin, onRemove }: { entries: ShortlistEntry[]; season: string; onPin: (e: ShortlistEntry) => void; onRemove: (e: ShortlistEntry) => void })`.
  - It renders a grid (`<ul aria-label="Shortlist cards">`) with one `<li>` per entry in rank order.
  - Each `<li>` holds a `PlayerCard` with `size="mini"`.
  - `stats`: `[{label: 'Rank', value: String(rank)}, {label: 'Score', value: score === null ? '–' : score.toFixed(1)}]`.
  - `tags`: the eligibility label from `eligibilityLabel(e)`, with `tone` `'bad'` when ineligible; `pinned` when pinned; the entry note when present. These come on top of the unrated tag from `nbaCardProps`.
  - `onOpen` navigates to `/players/{id}?season={season}`.
  - Under the card, Pin/Unpin and Remove buttons whose accessible names include the player's name (`Pin LeBron James`, `Remove LeBron James`).

- [ ] **Step 1: Write the failing tests:**
  - `renders one card per entry in rank order`: card names are in entry rank order.
  - `entry without a name falls back to its id`: an entry with `full_name: null` reads "Player 42".
  - `pin and remove call back with the entry`.
  - `pinned and ineligible entries show their tags`.
- [ ] **Step 2: Run** `cd frontend && npx vitest run src/pages/scouting/ShortlistBinder.test.tsx`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `ShortlistBinder` and wire it into `ShortlistDetail` and the drawer. Use a Tailwind grid in the page file only (`grid gap-3 sm:grid-cols-2 lg:grid-cols-4`).
- [ ] **Step 4: Run** the test, `npx tsc -b` and `npm run lint` (32 warnings, no new ones). Expected: pass.
- [ ] **Step 5: Commit:** `feat: shortlist card binder`.

### Task 3: Report opens with the cards on top

**Files:**
- Create: `frontend/src/pages/scouting/ReportCards.tsx`
- Modify: `frontend/src/pages/ReportView.tsx`: render `<ReportCards report={r} />` between the header and the first section.
- Test: `frontend/src/pages/scouting/ReportCards.test.tsx`

**Interfaces:**
- Produces: `ReportCards({ report }: { report: Report })`.
  - Players come from `report.shortlist.entries`, using Task 1's fields, in rank order. Without a shortlist they come from the `statistical` section's `players` (`player_id` and `full_name`; no team or position).
  - It renders `<section aria-label="Players in this report">` with mini `PlayerCard`s linking to `/players/{id}?season={report.season}`.
  - It renders nothing when there are no players.

- [ ] **Step 1: Write the failing tests:**
  - `cards come from the shortlist in rank order`;
  - `falls back to the statistical section without a shortlist`;
  - `renders nothing without players`.
- [ ] **Step 2: Run** `npx vitest run src/pages/scouting/ReportCards.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement** and mount it in `ReportView`.
- [ ] **Step 4: Run** the test, then `npx playwright test e2e/scouting.spec.ts` with `make dev` up. Expected: pass. The draft-report flow still lands on the report, and "Statistical measurements" is visible.
- [ ] **Step 5: Commit:** `feat: report opens with the players' cards`.

### Task 4: Games as scoreboard tiles, game page jumbotron

**Files:**
- Create: `frontend/src/pages/games/gameBoard.ts` and its test `gameBoard.test.ts`.
- Modify: `frontend/src/pages/Games.tsx`:
  - `useViewMode('games', 'cards')` plus `ViewToggle` in the Panel `actions`;
  - Cards view is a `<ul aria-label="Games">` grid of `Scoreboard variant="tile"` that opens the game (same URL as the row click);
  - List view is the current `DataTable`, unchanged.
- Modify: `frontend/src/pages/games/GameHeader.tsx`: the teams/score/date line becomes `Scoreboard variant="jumbotron"` built by `gameBoardProps`. The neutral-site and status badges and the four coverage `Stat`s stay below it.
- Modify: `frontend/e2e/evidence.spec.ts`: the games-list test clicks the `List` button before the `tbody tr` assertions. Add a test, `games list shows scoreboard tiles`: the first tile button is visible, and clicking it lands on `/games/{id}`.

**Interfaces:**
- Produces: `gameBoardProps(game: Game, teams: Team[] | undefined): Pick<ScoreboardProps, 'left' | 'right' | 'center' | 'centerSub'>`.
  - `left` is the away side and `right` the home side. Each is `{ label: <abbreviation, or the id as a string>, score: <score, or '–' when either score is null> }`.
  - `center` is the date formatted `Mon D` (UTC; `Nov 5`).
  - `centerSub` is `'Neutral site'` when `neutral_site`, else `'Final'` when both scores are present, else `game.status`.

- [ ] **Step 1: Write the failing tests** in `gameBoard.test.ts`:
  - `away left, home right with scores`;
  - `unplayed and neutral games`: null scores give '–' on both sides; neutral gives 'Neutral site';
  - `unknown team falls back to its id`.
- [ ] **Step 2: Run** `npx vitest run src/pages/games/gameBoard.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `gameBoardProps`, the Games cards view and the GameHeader jumbotron.
- [ ] **Step 4: Run** vitest, `npx tsc -b`, lint, then `npx playwright test e2e/evidence.spec.ts` with `make dev` up. Expected: pass; the pilot-game parts may skip as before.
- [ ] **Step 5: Commit:** `feat: games as scoreboard tiles`.

### Task 5: Play-by-play feed

**Files:**
- Create: `frontend/src/components/game/EventFeed.tsx` and `EventFeed.test.tsx`; add `gx-feed*` rules to `game.css`, using the ticker's raised strip, separators and digits look.
- Modify: `frontend/src/pages/GameDetail.tsx`:
  - a `Toggle` labelled "Table view", bound to `useBoolParam('table', false)`, joins the panel `actions`;
  - by default the panel shows `EventFeed`, and with `table` it shows the current `EventTable`;
  - paging moves into a small `EventPager` (the existing toolbar markup) used under both views.
- Modify: `frontend/src/pages/games/EventTable.tsx`: the toolbar becomes the exported `EventPager({ meta, count, onPage })`. This is the same markup, moved.
- Modify: `frontend/e2e/evidence.spec.ts`: the pilot-game test opens `/games/0022400001?season=2024-25&fg=1&table=1`, keeping its `tbody` assertions. Add `feed shows events and selects one` (skips like its neighbour when the pilot game is absent): the first `feed` item button is clicked and the event-detail panel appears.

**Interfaces:**
- Produces:
  - `FeedItem { id: string; stamp: string; text: string; score?: string; flag?: string; muted?: boolean }`.
  - `EventFeed({ items, label, selectedId, onSelect, empty }: { items: FeedItem[]; label: string; selectedId: string | null; onSelect: (id: string) => void; empty: string })`.
  - It renders `<ol aria-label={label} className="gx-feed">` with one `<li>` per item. Each item is a `<button aria-pressed>` containing the stamp in `gx-digits`, the text, the score and the flag.
  - `empty` is shown when `items` is empty.
- GameDetail maps each `GameEvent` to a `FeedItem`:
  - `id` = `` `${system}:${source_event_id}:${source_order}` ``;
  - `stamp` = `` `${periodLabel} ${clockLabel}` ``;
  - `text` = `eventTitle(e)` plus `' (dup)'` when duplicated, and `muted` when duplicated;
  - `score` = `away–home`, or omitted;
  - `flag` = `'video'` when `video_available`.

  Selecting an item sets the existing `ev` param; selecting the selected item clears it.

- [ ] **Step 1: Write the failing tests** in `EventFeed.test.tsx`:
  - `renders items in order with stamp, text and score`;
  - `feed keeps paging and selection`: `aria-pressed` follows `selectedId`, and a click calls `onSelect(id)`;
  - `muted items carry the muted class`;
  - `empty message when no items`;
  - `no animation classes on first render`.
- [ ] **Step 2: Run** `npx vitest run src/components/game/EventFeed.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement** EventFeed, the CSS, EventPager and the GameDetail wiring.
- [ ] **Step 4: Run** vitest, tsc, lint and `npx playwright test e2e/evidence.spec.ts`. Expected: pass.
- [ ] **Step 5: Commit:** `feat: play-by-play feed`.

### Task 6: Evidence film room and replay HUD

**Files:**
- Create: `frontend/src/components/game/FilmRoom.tsx`, exporting `FilmFrame` and `ReplayHud`, and `FilmRoom.test.tsx`; add `gx-film*` and `gx-hud*` rules to `game.css`. The frame is dark in both themes; HUD text contrast is at least 4.5:1.
- Modify: `frontend/src/pages/EvidenceAsset.tsx`: the video and the timeline sit inside `FilmFrame title="Film room"`, with `ReplayHud` between them. The mode comes from the segment containing the playhead.
- Modify: `frontend/src/pages/evidence/Timeline.tsx`: `FILL` and the stroke colours use the `--c-*` tokens (live → `--c-pos`, replay → `--c-amber`, unknown → `--c-ink-3`, non_game → `--c-line`, anchors and annotations → `--c-accent`, playhead → `--c-neg`) instead of the stale `--color-*` fallbacks. Markers are otherwise unchanged.
- Modify: `frontend/src/pages/EvidenceLibrary.tsx`: the footage panel body (upload and asset table) sits inside `FilmFrame title="Footage"`. The read-only notice stays outside it.
- Test: `frontend/src/components/game/FilmRoom.test.tsx`

**Interfaces:**
- Produces:
  - `FilmFrame({ title, children }: { title: string; children: ReactNode })` renders `<section className="gx-film" aria-label={title}>` with a header strip.
  - `HudMode = 'live' | 'replay' | 'unknown' | 'non_game' | null`.
  - `ReplayHud({ time, total, mode }: { time: string; total: string; mode: HudMode })` renders `<div className="gx-hud" role="status" aria-live="off">`:
    - the mode chip reads `LIVE` / `REPLAY` / `UNKNOWN` / `NON-GAME`, or `NO SEGMENT` for `null`;
    - the time reads `{time} / {total}` in `gx-digits`.
  - The chip always carries text (not colour alone).

- [ ] **Step 1: Write the failing tests:**
  - `frame is a labelled section`;
  - `hud shows mode and time code`;
  - `hud without a segment` (`mode={null}` reads "NO SEGMENT" and the time is still shown).
- [ ] **Step 2: Run** `npx vitest run src/components/game/FilmRoom.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement** the components and CSS, then wire up EvidenceAsset, Timeline and EvidenceLibrary.
- [ ] **Step 4: Run** vitest, tsc, lint and `npx playwright test e2e/review.spec.ts` (`make dev` up). Expected: pass; the local-only parts skip as before.
- [ ] **Step 5: Commit:** `feat: evidence film room and replay HUD`.

### Task 7: System menu for Data & methods and Fantasy data health

**Files:**
- Create: `frontend/src/components/game/SystemMenu.tsx`, exporting `SystemMenu` and `SystemRows`, and `SystemMenu.test.tsx`; add `gx-sys*` rules to `game.css`. The styling is plain: flat sections, a monospace section index, the `▸` marker on the current item, and no glow or cards.
- Modify: `frontend/src/pages/methodology/SectionNav.tsx`: keep the IntersectionObserver logic as `useActiveSection(ids: readonly string[]): string`, and render `SystemMenu`'s nav in place of the Tailwind list. Keep `aria-label="On this page"` so the e2e and links hold.
- Modify: `frontend/src/pages/Methodology.tsx`: wrap the layout in `SystemMenu`. Every section component is unchanged and in the same order.
- Modify: `frontend/src/fantasy/screens/HealthScreen.tsx`:
  - wrap the screen in `SystemMenu` with sections `status` ("Status"), `snapshots` ("Snapshots") and `data-health` ("Data health report");
  - the three `StatCard`s become one `SystemRows` (`Backend`, `Sessions`, `Snapshots`, each with its detail);
  - callouts and tables are unchanged.
- Test: `frontend/src/components/game/SystemMenu.test.tsx`, and new `frontend/src/fantasy/screens/HealthScreen.test.tsx`.

**Interfaces:**
- Produces:
  - `SystemMenu({ label, items, activeId, children }: { label: string; items: ReadonlyArray<{ id: string; title: string }>; activeId: string | null; children: ReactNode })`.
    - It renders `<div className="gx-sys">` with `<nav aria-label={label}>`.
    - The nav holds an `<ol>` of `<a href="#{id}">`. The current item has `aria-current="location"` and a `▸` marker (`aria-hidden`), and each item has its index `01.`, `02.`.
    - The content follows the nav.
  - `SystemRows({ rows }: { rows: ReadonlyArray<{ key: string; label: string; value: ReactNode; detail?: ReactNode; tone?: 'good' | 'bad' }> })` renders a `<dl className="gx-sys-rows">`. Tone is shown as a text suffix ("ok" / "error") as well as colour.

- [ ] **Step 1: Write the failing tests:**
  - SystemMenu:
    - `marks the active item with aria-current and a marker`;
    - `items link to their section ids`;
    - `rows render label, value and detail`;
    - `tone is never colour alone`.
  - HealthScreen (mock `api.health` as other fantasy screen tests do):
    - `health renders the three sections in a system menu`;
    - `health keeps the demo and error callouts` (all snapshots demo plus one `snapshot_errors` entry: both callouts visible).
- [ ] **Step 2: Run** `npx vitest run src/components/game/SystemMenu.test.tsx src/fantasy/screens/HealthScreen.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement** the components and CSS, then wire up Methodology and Health.
- [ ] **Step 4: Run** vitest, tsc, lint and `npm run test`, then `npx playwright test e2e/workflow.spec.ts` (methodology test) and `make e2e-fantasy`. Expected: pass.
- [ ] **Step 5: Commit:** `feat: system menu for Data & methods and data health`.

### Task 8: Decisions, progress and the game-look e2e

**Files:**
- Modify: `docs/fantasy/DECISIONS.md`: append **DEC-43**, covering:
  - the 4b presentation choices: binder, report cards, game tiles, feed with table toggle, film room and HUD, system menu;
  - the additive shortlist identity fields;
  - "tables live on in List / Table view".
- Modify: `docs/fantasy/PROGRESS.md`: add a 2026-12-07 phase 4b entry.
- Modify: `frontend/e2e/game-look.spec.ts`: add a `phase 4b` describe with these tests:
  - `games show scoreboard tiles`;
  - `methodology uses the system menu` (nav "On this page" has an item with `aria-current="location"`);
  - `shortlist opens as a binder`: create a shortlist through the API as `scouting.spec.ts` does, open `/scouting/shortlists/{id}`, and check that "Shortlist cards" is visible.
- Modify: `frontend/e2e/fantasy/game-look.spec.ts`: add `data health uses the system menu`.

- [ ] **Step 1:** Write the e2e additions. Run `make e2e` (with `make dev` up) and `make e2e-fantasy`. Expected: all pass. A known cold-start timeout in `scouting.spec` is rerun once alone.
- [ ] **Step 2:** Write DEC-43 and the progress entry.
- [ ] **Step 3:** Run `make test`, `npx tsc -b` and `npm run lint`. Expected: green, 32 warnings.
- [ ] **Step 4: Commit:** `docs: phase 4b decisions, progress and e2e`.
