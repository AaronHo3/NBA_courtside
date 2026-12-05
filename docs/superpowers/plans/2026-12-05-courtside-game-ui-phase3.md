# Courtside "game mode" UI, phase 3: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bring the Overview lobby, the Draft screen and the Draft recap into the game look, using the components phases 1–2 already shipped.

**Architecture:** No backend change. Everything renders through `frontend/src/components/game/` (PlayerCard, Scoreboard, Ticker, ViewToggle). Two helpers move out of `TodayTab` into `src/fantasy/lib/` so the Overview (Tailwind app) can reuse them through `src/lib/fantasyBridge.ts`. Draft and Recap read OVR and tier from the store's `players` map (`PlayerView.ovr`), never from `CandidateView.tier`. That field is the draft's value-tier number, a different concept.

**Tech Stack:** React 19 + TypeScript + Vite, Vitest + Testing Library, Playwright (`make e2e-fantasy`, `make e2e`), TanStack Query on the Overview.

**Spec:** `docs/superpowers/specs/2026-12-04-courtside-game-ui-design.md` (approved), sections "Page by page" (Overview, Fantasy → Draft and Recap) and "Data behind the scoreboards". Read it and `docs/superpowers/plans/2026-12-04-courtside-game-ui-phase1-2.md` (Global Constraints) before any task.

## Global Constraints

- Every Global Constraint of the phase 1–2 plan still applies:
  - no Tailwind in `src/components/game` or `src/fantasy`;
  - `gx-` rules only in `game.css`;
  - the tier table;
  - the motion limits;
  - cards are buttons whose accessible name includes name, rating and tier;
  - the sanitized demo session only for media;
  - commit format and the pre-commit test commands.
- Nothing animates on first render (spec anti-goal). The Recap "reveal" plays only when the user presses its button, and never under `prefers-reduced-motion: reduce`.
- Fantasy OVR on Draft and Recap is the session-snapshot rating already on `PlayerView`. Those cards never show "since preseason": the field is `null` there, and the card already omits the line.
- The draft pick path is untouched: no new network call, store action or ordering change around `commitPick` (fantasy invariant: no network or LLM on pick commit).
- Long lists stay fast. The draft shortlist keeps List as its default (`useViewMode('draft-shortlist', 'list')`) because rows carry Draft, Preview and Compare. Recap's final rosters default to Cards (`useViewMode('recap-rosters', 'cards')`).
- Overview card clicks leave the fantasy app the way Performers does: `/players/:nbaId` with `state: { from: { href: '/', label: 'Overview' } }`. A player without an NBA id goes to the Performers href instead.
- Do not run Prettier on whole files (the repo has no Prettier config, so it would rewrite them with semicolons). Match the surrounding style by hand.

## Review Focus

1. **Overview before the week has stats, or in a bye week.** The jumbotron shows the projection labelled "projected", and a bye shows one side. Both come from `scoreboardForToday`. Task 2 pins both cases (`overview lobby falls back to the projected board`, `bye`).
2. **Brief request fails but the overview loads.** The Overview must still show the old matchup summary and everything else, with no crash and no endless skeleton. Pinned in Task 2 (`brief error keeps the matchup summary`).
3. **A rostered player with no NBA id** (a fantasy-only id, e.g. a two-way signing). The Overview card click must go to Performers, not `/players/null`. Pinned in Task 2 (`card without an NBA id opens performers`).
4. **Recap during an in-progress draft, or with roster moves after the draft.** Cards follow `current_rosters` when `has_roster_moves`, and pick order otherwise. Players added after the draft are tagged "added" and listed after the drafted ones. Pinned in Task 5 (`roster moves`).
5. **Reveal pressed under reduced motion, or pressed twice.** No stagger class appears under reduced motion, and a second press restarts the reveal instead of stacking timers. Pinned in Task 5 (`reveal`).

---

### Task 1: Shared brief helpers and the odds line under the live score

**Files:**
- Create: `frontend/src/fantasy/lib/cardStats.ts`, `frontend/src/fantasy/lib/cardStats.test.ts`
- Create: `frontend/src/fantasy/lib/briefTicker.ts`, `frontend/src/fantasy/lib/briefTicker.test.ts`
- Modify: `frontend/src/fantasy/components/season/TodayTab.tsx` (delete `ALERT_KIND`, `tickerItems` and `topStats`; import the helpers)
- Modify: `frontend/src/fantasy/lib/scoreboardData.ts` (`scoreboardForToday`) and `scoreboardData.test.ts`
- Modify: `frontend/src/lib/fantasyBridge.ts` (re-exports)

**Interfaces:**
- Produces:
  - `leagueCategoryStats(p: PlayerView, categories: CategoryDef[], n?: number): CardStat[]`. The default `n` is 3. It returns the first `n` league categories whose `p.per_game[key]` is not null or undefined, labelled with `categoryLabel` and formatted with `fmtCategoryValue`. This is today's `topStats`, moved.
  - `briefTickerItems(b: BriefResponse, open: (playerId: string) => void): TickerItem[]`, which is today's `tickerItems`, moved verbatim with its `ALERT_KIND` map.
  - `scoreboardForToday(...)`, with the same signature as today. On the brief path (`brief.categories.length > 0`), the result now carries `footer: projectedFooter(matchup.odds, matchup.home_manager_id === userId)` when `matchup?.odds` exists. Otherwise it has no footer.
  - `src/lib/fantasyBridge.ts` re-exports `fantasyCardProps`, `scoreboardForToday`, `briefTickerItems` and `leagueCategoryStats`.

- [ ] **Step 1: Write the failing tests**

`cardStats.test.ts`, `it('takes the first three league categories that have a value')`: a player with `per_game: { PTS: 20, REB: null, AST: 5, FG_PCT: 0.512, STL: 1 }` and categories `[PTS, REB, AST, FG_PCT, STL]` gives labels `['Points', 'Assists', 'FG%']`, and the FG% value reads `.512`. Use `fmtCategoryValue` to derive the expected string rather than hard-coding it.

`briefTicker.test.ts`, `it('lists alerts first, then injured players without an injury alert of their own')`:
- input: one `injury` alert for p1, one `returned` alert for p2, and `injured: [p1, p3]`;
- expected kinds `['OUT', 'BACK', <p3.injury_status uppercased>]`;
- calling `onSelect` on the second item calls `open('p2')`.

`scoreboardData.test.ts`, `it('keeps the simulated odds as a footer under the live score')`: with a brief that has categories and a matchup with odds, `scoreboardForToday(...).footer` equals what `scoreboardFromMatchup` gives for the same matchup with no result. Without odds, `footer` is `undefined`.

- [ ] **Step 2: Run them to verify they fail**

Run: `cd frontend && npx vitest run src/fantasy/lib`
Expected: FAIL. The modules don't exist yet and the footer is undefined.

- [ ] **Step 3: Move the helpers, add the footer, update TodayTab and the bridge**

- [ ] **Step 4: Run the tests and the TodayTab suite**

Run: `cd frontend && npx vitest run src/fantasy/lib src/fantasy/components/season`
Expected: PASS. The existing TodayTab tests are unchanged and still green.

- [ ] **Step 5: Commit** — `refactor: share brief ticker and card stats; odds line under the live score`

---

### Task 2: Overview lobby

The lobby keeps everything the Overview shows today (season outlook, track record, feature cards, next actions, recent players, method note). It adds three game pieces at the top of the linked view:
- a jumbotron for the user's matchup;
- the alerts ticker;
- the user's roster as a hand of mini cards.

The roster hand covers the spec's "starters" and "today's games" items in one place, split into two groups. The spec's data section sets "today's games" to the user's players playing today. Showing them as a separate tile row would repeat the same cards.

**Files:**
- Modify: `frontend/src/pages/overview/useOverviewData.ts`
- Create: `frontend/src/pages/overview/LobbyMatchup.tsx`, `frontend/src/pages/overview/RosterHand.tsx`
- Modify: `frontend/src/pages/Overview.tsx` (the `MatchupBlock` panel body becomes `LobbyMatchup`; add the Ticker and the RosterHand section)
- Test: `frontend/src/pages/overview/Overview.test.tsx`

**Interfaces:**
- Consumes: Task 1's bridge exports, plus `Scoreboard`, `Ticker` and `PlayerCard` from `@/components/game/*`.
- Produces:
  - `useOverviewData()` now also returns `brief: UseQueryResult<BriefResponse>`, with query key `['fantasy', 'brief', sid]`, `enabled: ready && linked` and `staleTime: 60_000`. Existing tests mock this hook without `brief`, so callers must read `brief?.data`.
  - `LobbyMatchup({ ov, brief, userId, names }: { ov: SeasonOverview; brief: BriefResponse | undefined; userId: string | null; names: Record<string, string> })`:
    - **When `scoreboardForToday` returns a board:** it renders `<Scoreboard variant="jumbotron" …/>`. The existing `MatchupSummary` (when odds exist) goes below it inside `<Disclosure summary="Simulated odds and chance per category" testId="matchup-odds">`.
    - **With no board:** it renders exactly what `MatchupBlock` renders today. This covers a missing brief, a brief error, and no matchup.
    - The matchup is passed only when `ov.user_matchup?.period === brief.period`.
  - `RosterHand({ rows, playingToday, slots, onOpen }: { rows: PlayerView[]; playingToday: PlayerView[]; slots: number; onOpen: (p: PlayerView) => void })`:
    - Group "Playing today (n / slots)" holds the ids in `playingToday`.
    - Group "Rest of the roster" holds the rest of `rows`.
    - Within each group, cards sort by `ovr` descending, with nulls last.
    - Each card is `size="mini"`, from `fantasyCardProps`.
    - Each group is a `<ul role="list" aria-label=…>` of `<li>` (the same list semantics as `PlayerCardGrid`).
    - `rows` is `performers.data.contributors.filter((r) => r.on_roster).map((r) => r.player)`. If performers aren't loaded, `rows` is `brief.playing_today`, so only the first group renders.
  - The Overview's card click is `openPlayer(p: PlayerView)`. It calls `navigate('/players/' + nbaIdOf(p), { state: { from: { href: '/', label: 'Overview' } } })`, or `navigate(performersHref)` when `nbaIdOf(p)` is null.
  - The Ticker is labelled `"Alerts and injuries"`. Its items come from `briefTickerItems(brief, (id) => openPlayer(byId(id)))`. With no items, the ticker isn't rendered.

- [ ] **Step 1: Write the failing tests** in `Overview.test.tsx`, with the mocked hook returning `brief: { data: makeBrief(...) }`. `makeBrief` is a local fixture with the `BriefResponse` fields from `api/types.ts`:
  - `it('leads with the jumbotron and keeps the simulated odds in a disclosure')`:
    - `container.querySelector('.gx-board--jumbotron')` is not null;
    - its text contains `WEEK 1`;
    - `within(screen.getByTestId('matchup-odds')).getByTestId('matchup-outcome')` exists;
    - the footer text starts with `projected:`.
  - `it('overview lobby falls back to the projected board')`: a brief with `categories: []` still gives a jumbotron, and its text contains `projected`.
  - `it('bye')`: with `user_matchup.away_manager_id: null` and an empty-category brief, the board has no score on the right side, or there's no board and `matchup-none` says "bye week". Assert whichever `scoreboardForToday` returns.
  - `it('brief error keeps the matchup summary')`: with `brief: { error: new Error('x') }`, `screen.getByTestId('matchup-outcome')` is visible (not inside a closed disclosure) and there's no jumbotron.
  - `it('shows the roster as a hand: playing today first, then the rest')`:
    - two lists labelled `Playing today (1 / 10)` and `Rest of the roster`;
    - the rest list is sorted by OVR (a 90 before a 72);
    - a player with `on_roster: false` is absent.
  - `it('card without an NBA id opens performers')`: click the mini card of a player whose `nba_id` is null; the router location becomes the performers href. Use a `MemoryRouter` with a location probe, as `PerformersScreen.test.tsx` does with `Profile`.
  - `it('ticker lists alerts')`: a brief with one injury alert renders `getByRole('region', { name: 'Alerts and injuries' })`.

- [ ] **Step 2: Run them to verify they fail**

Run: `cd frontend && npx vitest run src/pages/overview`
Expected: FAIL. There's no jumbotron and no `matchup-odds`.

- [ ] **Step 3: Implement** `useOverviewData`'s `brief`, `LobbyMatchup`, `RosterHand`, and the Overview layout: the matchup panel body, then the ticker, then a `Section` titled "Your roster" holding `RosterHand`. Update older Overview tests that assert `matchup-outcome` visibility on the linked path, because that element now sits inside the disclosure. Only `toBeInTheDocument` holds there, or open it first. This is a test update that goes with the change, which the spec allows.

- [ ] **Step 4: Run them to verify they pass**

Run: `cd frontend && npx vitest run src/pages && npx tsc -b --noEmit`
Expected: PASS.

- [ ] **Step 5: Commit** — `feat: overview lobby with jumbotron, alerts ticker and roster hand`

---

### Task 3: Draft recommendations as cards

**Files:**
- Modify: `frontend/src/fantasy/components/draft/RecommendationCard.tsx` (and its CSS in `src/fantasy/styles/draft-rec.css`)
- Modify: `frontend/src/fantasy/components/draft/ShortlistTable.tsx` (the toggle and the card grid)
- Test: `RecommendationCard.test.tsx`; create `frontend/src/fantasy/components/draft/ShortlistTable.test.tsx` if none exists

**Interfaces:**
- Consumes: `PlayerCard`, `fantasyCardProps`, `useViewMode` and `ViewToggle` from phases 1–2, plus `PlayerCardGrid` from `src/fantasy/components/season/PlayerCardGrid.tsx`.
- Produces:
  - **Hero:** `rec-head` replaces the 52px `Portrait` and the name block with a `size="full"` `PlayerCard`, built from `fantasyCardProps(players[h.player_id])`:
    - stats `[{ label: 'Value', value: fmtNum(h.score, 2) }, { label: 'Fills', value: h.slot ?? '—' }, { label: 'ADP', value: fmtNum(h.adp, 1) }]`;
    - `onOpen = () => openDrawer(h.player_id)`.
    - If `players[h.player_id]` is missing, the hero keeps the old Portrait block.
    - The wrapper `<div data-testid="rec-name" data-player-id={h.player_id}>` moves onto the card's container.
    - The badges (`completion risk`, `eligibility unverified`, flags) and the team/positions/fills line stay beside the card. The Draft button stays the next focusable element after the card.
  - **Shortlist:** `const [view, setView] = useViewMode('draft-shortlist', 'list')`, with a `ViewToggle` in the shortlist header.
    - In Cards view, a `PlayerCardGrid` labelled `"Recommendations"` shows the same rows in the same order. Stats are the same three as the hero.
    - A card with the same draft tier as the hero gets `tags: [{ text: 'same tier' }]`.
    - A card's `onOpen` calls `setPreview(c.player_id, c)`, which previews it in the hero, where Draft, Preview and Compare live.
    - The List view is today's table, unchanged, including `data-testid="shortlist-table"`.

- [ ] **Step 1: Write the failing tests**
  - `RecommendationCard.test.tsx`, `it('leads with the player card')`:
    - `getByRole('button', { name: /Hero Guy, Fantasy OVR 88, Amethyst/ })` exists (seed the store's `players` with `ovr: 88`);
    - clicking it calls `openDrawer` with the hero id;
    - update the existing focus-order test so the element after the card button is `rec-draft`.
  - `ShortlistTable.test.tsx`, `it('cards view previews a player in the hero instead of drafting')`:
    - switch to Cards and click the second card;
    - the store's `previewPlayerId` is that id, and `commitPick` was not called;
    - `getByRole('list', { name: 'Recommendations' })` exists;
    - remounting keeps Cards (persisted).
  - `it('list is the default during a draft')`: on first render `getByTestId('shortlist-table')` exists and the List toggle is pressed.

- [ ] **Step 2: Run them to verify they fail** — `cd frontend && npx vitest run src/fantasy/components/draft` → FAIL.
- [ ] **Step 3: Implement.** No Tailwind. Any new layout CSS goes in `draft-rec.css`, and must not use element selectors that would hit `gx-` elements (DEC-31 note).
- [ ] **Step 4: Run** `npx vitest run src/fantasy && npx tsc -b --noEmit` → PASS. Then `make e2e-fantasy`: `draft.spec.ts` must pass unchanged, since List is the default.
- [ ] **Step 5: Commit** — `feat: draft recommendations as player cards`

---

### Task 4: Pick clock digits and each team's hand

**Files:**
- Modify: `frontend/src/fantasy/components/draft/Scoreboard.tsx` (the draft status strip)
- Create: `frontend/src/fantasy/components/draft/TeamHand.tsx`
- Modify: `frontend/src/fantasy/components/draft/TeamsPanel.tsx`
- Test: create `frontend/src/fantasy/components/draft/TeamHand.test.tsx`; add to `DraftScreen.test.tsx`

**Interfaces:**
- Produces:
  - `TeamHand({ ids, label, onOpen }: { ids: string[]; label: string; onOpen: (playerId: string) => void })`. It renders a `<ul role="list" aria-label={label} className="gx-hand">` of `<li>` holding mini `PlayerCard`s from `fantasyCardProps(players[id])`, in the order given. An id missing from `players` is skipped. Add `.gx-hand` to `game.css`: a wrapping flex row with `gap: 6px`, no list style, margin or padding.
  - `addedLine(ids: string[], drafted: string[], nameOf: (id: string) => string, weekOf: (id: string) => number | null): string | null`, exported from `TeamHand.tsx`. It returns `"Added after the draft: A, B (wk 3)"`, or `null` when nothing was added. TeamsPanel and Task 5 use it. `weekOf` reproduces TeamsPanel's existing "added wk N" logic.
  - The status strip's round, overall and "my next pick" values get `className="gx-digits gx-glow"`. This strip is the draft's scoreboard, so the spec's glow rule allows it. Its `data-testid`s stay the same.
  - TeamsPanel's `roster-list` is replaced by `<TeamHand ids={ids} label={`${m.name} roster`} onOpen={openDrawer} />` and the `addedLine` paragraph. The position counts and the select stay.

- [ ] **Step 1: Write the failing tests**
  - `TeamHand.test.tsx`, `it('renders one mini card per known id, in order, and skips unknown ids')`: ids `['a', 'zz', 'b']`, where `zz` isn't in `players`, give two list items, a then b. Clicking b calls `onOpen('b')`.
  - `it('addedLine names players added after the draft with their week')`: `addedLine(['a', 'c'], ['a'], (id) => (id === 'c' ? 'C Guy' : id), () => 3)` returns `'Added after the draft: C Guy (wk 3)'`, and it returns `null` when nothing was added.
  - `DraftScreen.test.tsx`, `it('pick clock digits use the LED face')`: `getByTestId('top-overall')` has the class `gx-digits`.
- [ ] **Step 2: Run → FAIL.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run src/fantasy && npx tsc -b --noEmit` → PASS. Check the Teams tab in the running app at ~1024px: the hand must wrap inside the side column without horizontal overflow.
- [ ] **Step 5: Commit** — `feat: pick clock in LED digits and each team's hand of mini cards`

---

### Task 5: Draft recap

**Files:**
- Create: `frontend/src/fantasy/components/recap/RecapRoster.tsx`, `RecapRoster.test.tsx`
- Modify: `frontend/src/fantasy/screens/RecapScreen.tsx`
- Modify: `frontend/src/components/game/game.css` (the reveal keyframes) and `frontend/src/fantasy/styles/` (stat-sheet styling for the profile panel; pick the existing recap or draft stylesheet)

**Interfaces:**
- Consumes: `PlayerCardGrid` and `PlayerCardItem`, Task 1's `leagueCategoryStats`, and Task 4's `TeamHand` and `addedLine`.
- Produces:
  - `RecapRoster({ managerId }: { managerId: string })`, which lists the user's final roster as full cards in a `PlayerCardGrid` labelled `"My final roster"`:
    - **Order:** drafted players by `overall` ascending (from `state.picks`), then players added after the draft (ids in `current_rosters[uid]` but not `rosters[uid]`, used only when `has_roster_moves`).
    - **Removed players:** a drafted player no longer in `current_rosters` is left out when `has_roster_moves`.
    - **Tags:** a drafted card gets `{ text: 'R{round} · #{overall}' }`, and keepers append ` · keeper`. An added card gets `{ text: 'added', tone: 'good' }`.
    - **Stats and click:** `leagueCategoryStats(player, state.league.categories ?? [])`, and `onOpen = openDrawer`.
  - **Reveal:** a `button` labelled `Reveal in pick order`, shown only when the grid has at least one card. Pressing it sets a `revealKey` state (incremented on each press), which keys the grid so a second press restarts the reveal. It also adds the class `gx-grid--reveal` to the grid wrapper. The reveal is CSS only:
    - `.gx-grid--reveal > li` gets `animation: gx-reveal 240ms ease-out both` with `animation-delay: calc(var(--gx-i) * 60ms)`;
    - each `li` gets `style={{ '--gx-i': index }}`;
    - `PlayerCardGrid` gains an optional `reveal?: boolean` prop to set the class and the index variable;
    - inside the `prefers-reduced-motion: reduce` block, `.gx-grid--reveal > li { animation: none }`.
    - The component also checks `matchMedia('(prefers-reduced-motion: reduce)')` and doesn't add the class when it matches, so tests can assert it.
  - **RecapScreen:**
    - A new panel, "My final roster", goes first after the stat row and holds `RecapRoster`.
    - The "Final rosters" panel gets `useViewMode('recap-rosters', 'cards')` and a `ViewToggle`. Cards shows one `TeamHand` per manager, under the heading `{name}{ (you)} · {n} players`, with its `addedLine`. List is the existing `OpponentRosters` table, unchanged.
    - The "My category profile" panel gets the class `stat-sheet`. That's a CSS-only restyle: numeric cells in IBM Plex Mono with tabular numbers, row rules, and the existing teal/coral for strong and weak categories. Its table markup is unchanged.

- [ ] **Step 1: Write the failing tests** in `RecapRoster.test.tsx`, seeding the draft store with a state fixture (`makeState` in `src/fantasy/test/fixtures`):
  - `it('lists my drafted players in pick order with their pick tag')`: the cards' accessible names, in DOM order, follow `overall` ascending, and the first card's description contains `R1 · #`.
  - `it('roster moves')`:
    - with `has_roster_moves: true`, a dropped drafted player is absent;
    - an added player comes last and is tagged `added`.
  - `it('reveal')`:
    - no `gx-grid--reveal` on first render;
    - pressing the button adds it;
    - with `matchMedia` stubbed to match reduced motion, pressing it doesn't add it.
  - `RecapScreen`, `it('final rosters default to cards and keep the table as the list')`, in a new `RecapScreen.test.tsx`:
    - one `list` per manager labelled `{name} roster`;
    - clicking List shows `getByRole('table', { name: 'Rosters by manager' })`.
- [ ] **Step 2: Run → FAIL.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run src/fantasy && npx tsc -b --noEmit && npm run lint` → PASS, with no new lint warnings (the baseline is 32).
- [ ] **Step 5: Commit** — `feat: draft recap with my roster as cards, team hands and a stat sheet`

---

### Task 6: Browser guard, docs and media

**Files:**
- Modify: `frontend/e2e/fantasy/game-look.spec.ts`
- Modify: `docs/fantasy/PROGRESS.md` and `docs/fantasy/DECISIONS.md` (a new DEC entry for this plan's rulings: the roster hand on Overview, List as the default shortlist view, and the user-triggered reveal)
- Modify: README media for Overview, Draft and Recap if those shots exist, recaptured from the sanitized demo `demo9fc7b974` with `frontend/scripts/capture-screens.mjs`

- [ ] **Step 1: Extend the guard.**
  - Visit `#/recap` for the completed demo draft it already builds. Assert:
    - `.gx-hand` has `display: flex`;
    - the mini card's `--gx-card-a` is set;
    - the recap grid's `li` has `animation-name: none` before Reveal is pressed.
  - Visit `#/draft` (complete) and assert `[data-testid="top-overall"]` uses `IBM Plex Mono` in its computed `font-family`.
- [ ] **Step 2: Run** `make e2e-fantasy` → all pass (2 skipped as before). Then, with `make dev` running, run `make e2e` and check that the analytics suite's Overview assertions still pass.
- [ ] **Step 3: Write the DEC entry, update PROGRESS, recapture the media.** Confirm no session id other than `demo9fc7b974` appears in any committed file or image.
- [ ] **Step 4: Run the full checks:** `make test-fantasy`, then `cd frontend && npm test && npm run typecheck && npm run lint`.
- [ ] **Step 5: Commit** — `docs: phase 3 decisions, progress and media`
