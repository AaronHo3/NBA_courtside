# OVR Trends Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Season-to-date OVR trends (Movers, chart, table, position rank) for NBA OVR on the research side and Fantasy OVR on the fantasy side, rebuilt per game date from stored game logs.

**Architecture:** Each service gets a pure "OVR as of date d" series builder over its stored game logs plus one read endpoint; both endpoints return the same series shape. The frontend has one pure module (`src/lib/trends.ts`: windows, movers, position rank) and one shared game-look board (`TrendsBoard` = Movers + SVG `TrendChart` + table) mounted by a research page (`/trends`) and a fantasy screen (`#/trends`).

**Tech Stack:** FastAPI + pandas (both services, uv), React 19 + TanStack Query + Vitest + Playwright (frontend). No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-07-ovr-trends-design.md`

## Global Constraints

- Approach B: every point is recomputed from stored game logs cut at `game_date <= d`; nothing is snapshotted. A trend point exists only for dates with at least one game in the source logs.
- NBA trend = existing NBA OVR rule (Balanced lens, per-game rate mode, percentile per component, weighted composite, eligible at 10 GP and 100 minutes **as of d**, linear 40–99, ties `method="min"`, tier floors from `rating.TIER_FLOORS`) with `net_rating` replaced by **plus/minus per minute** (summed `plus_minus` ÷ summed `min`), weight 1.0, higher is better. TS% from summed PTS/FGA/FTA as a fraction.
- NBA label copy, verbatim: `Trend OVR — uses plus/minus in place of net rating`.
- NBA positions: `players.position` split on `-` into G/F/C; a player counts in each part. No position → only in "All".
- Fantasy trend = `season/service.py::in_season` pipeline (`adjust_minutes` → `blend_rates` when `strategy.in_season_minutes`) → rating via `engine/rating.ovr_from_values` on `layer_a.standardized`, run with logs cut at d. First point = preseason value = `ratings(snap, league)` on the raw session snapshot (no overrides), dated the day before the first game date. Latest point must equal the card OVR.
- Fantasy positions: ESPN eligibility PG/SG/SF/PF/C only (drop G, F, UTIL, bench/IR slots). ESPN placeholders (`espn:<id>`) are excluded.
- Windows: `7d`, `30d`, `season`, measured back from the latest date in the series, not the clock. Change = last value − value at the latest point on or before the window start. No point on/before start → excluded from Movers, table change shows `new`. `season` starts at the player's first point.
- Position rank: among players with a point on the latest date in that position group, by OVR desc, ties share the better rank; copy `4th of 62 F`.
- Caches keyed by every input: analytics `(namespace, manifest.generated_at, season)`; fantasy `(snapshot_id, logs fetched_at, n_managers, roster_size, categories, overrides, in_season_minutes)`.
- Analytics rows carry `source` (`derived:balanced-lens-trend` or `demo`) and `fetched_at` (= `manifest.generated_at`); envelope `ok(rows, meta)`. Browser calls only `/api/analytics/*` and `/api/fantasy/*`.
- Demo and real never mix: the fantasy demo snapshot reads demo game logs only.
- DEC-31: no Tailwind in `src/fantasy` or `src/components/game`; `gx-` rules only in `game.css`. Nothing animates on first render. Teal/coral for signed change, no "buy/sell" styling.
- Never commit `data/`, `exports/`, `.env`. Commit format `<type>: <description>` ending `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Run `make test` before committing (the media-upload test is a known flake: rerun it alone).

## Review Focus

1. A player traded mid-season (two teams' logs on the same season) must be one series with summed totals, not two players. → Task 1 test `test_traded_player_is_one_series`.
2. A player who stops playing (injury) keeps his last eligible value but drops out of percentile pools only if he falls below eligibility — he must not vanish from the latest date while still eligible. → Task 1 test `test_idle_player_keeps_a_point_each_date`.
3. A fantasy session with `in_season_minutes` off: lines are flat except override steps, and the latest still equals the card. → Task 3 test `test_blend_off_is_flat`.
4. A season or session with no stored game logs: endpoints return an empty series with a reason, the page shows an empty state, no 500. → Task 2 `test_no_logs_season_is_empty`, Task 4 `test_trends_without_logs`, Task 6 `TrendsBoard` empty test.
5. Window longer than the data (7d on day 3): window start falls before the first point; season-start players are `new`, not errors. → Task 5 test `window before first point marks new`.

---

### Task 1: NBA trend series builder (analytics)

**Files:**
- Create: `services/analytics/app/analytics/rating_trend.py`
- Test: `services/analytics/tests/analytics/test_nba_trend.py`

**Interfaces:**
- Consumes: `rating.TIER_FLOORS`, `rating.MIN_GP`, `rating.MIN_MINUTES`, `rating._ovr_for_position`, `rating.SEASON_TYPE`, `LENS_INDEX["balanced"].components`, `composite.compute_composite`, `common.player_context`.
- Produces:
  - `TREND_COMPONENTS: tuple[ComponentSpec, ...]` (Balanced with `net_rating` → `pm_per_min`, weight 1.0).
  - `@dataclass(frozen=True) class TrendPoint: date: date; ovr: int`
  - `@dataclass(frozen=True) class PlayerTrend: player_id: int; name: str; team: str | None; positions: tuple[str, ...]; points: tuple[TrendPoint, ...]`
  - `def positions_of(raw: str | None) -> tuple[str, ...]` (`"G-F"` → `("G","F")`, `None`/`""` → `()`).
  - `def nba_trend(db: Database, season: str) -> tuple[list[date], list[PlayerTrend]]` — dates ascending; players with ≥1 point, sorted by player_id.
  - `def cached_nba_trend(db, namespace: str, generated_at: datetime | None, season: str) -> tuple[list[date], list[PlayerTrend]]`.

- [ ] **Step 1: Write failing tests** using a tiny in-memory `player_game_logs` + `players` fixture (follow `tests/analytics/test_nba_rating.py` for building a `Database` from frames). Tests:
  - `test_positions_of`: `positions_of("F-C") == ("F","C")`, `positions_of(None) == ()`.
  - `test_trend_components_swap_net_rating`: metrics of `TREND_COMPONENTS` equal Balanced's with `net_rating` replaced by `pm_per_min`, same weights and directions.
  - `test_point_only_after_eligibility`: a player reaching 10 games / 100 min on date D has no point before D and a point on D.
  - `test_as_of_uses_only_earlier_games`: changing a stat in a game after D does not change any point on or before D.
  - `test_latest_matches_static_rank_when_pm_equals_net`: with `plus_minus` chosen so `pm_per_min` orders players exactly as `net_rating` does, the latest-date OVRs equal `rating.nba_ratings(db, season)` OVRs.
  - `test_ties_share_higher_ovr`: two identical players get the same OVR, the higher one.
  - `test_traded_player_is_one_series`: rows with two `team_id`s for one player produce one `PlayerTrend` with summed games.
  - `test_idle_player_keeps_a_point_each_date`: an eligible player with no game on date D still has a point on D.
  - `test_no_logs_returns_empty`: `([], [])`.

- [ ] **Step 2: Run** `cd services/analytics && uv run pytest tests/analytics/test_nba_trend.py -q` — Expected: FAIL (module not found).

- [ ] **Step 3: Implement `rating_trend.py`.** Read `SELECT * FROM player_game_logs WHERE season = ? AND season_type = ?`; sort by `game_date`; for each unique date, build per-player cumulative sums (groupby `player_id` cumsum, then take each player's last row with `game_date <= d` — forward-fill over the date grid), derive per-game stats, `ts_pct` (`metrics.ts_pct` semantics, vectorised), `pm_per_min`, filter eligibility, call `compute_composite(frame, list(TREND_COMPONENTS), "percentile")`, then rank eligible scores (`method="min"`) and map with `_ovr_for_position`. Name/team/position from `player_context` (team = latest game's `team_abbreviation`). Module docstring states it is a trend estimate and why. Cache dict like `rating._CACHE`.

- [ ] **Step 4: Run** the test file — Expected: PASS. Then `uv run ruff check app/analytics/rating_trend.py tests/analytics/test_nba_trend.py && uv run ruff format --check` on those two files.

- [ ] **Step 5: Commit** `feat: NBA OVR trend series rebuilt from game logs`.

### Task 2: NBA trends endpoint

**Files:**
- Create: `services/analytics/app/api/routers/trends.py`
- Modify: `services/analytics/app/main.py` (register beside `ratings`)
- Test: `services/analytics/tests/api/test_trends_api.py`

**Interfaces:**
- Consumes: Task 1 `cached_nba_trend`, `rating.current_regular_season`.
- Produces: `GET /api/trends/nba?season=YYYY-YY` (browser `/api/analytics/trends/nba`). `season` optional, default = latest season present in `player_game_logs` regular season. Response `ok(rows, meta)`:
  - row: `{player_id: int, name: str, team: str|None, positions: [str], points: [{date: "YYYY-MM-DD", ovr: int}], source, fetched_at}`
  - meta: `{season, seasons: [str] (desc, seasons with game logs), dates: [str], latest_date: str|None, label: "Trend OVR — uses plus/minus in place of net rating", min_gp: 10, min_minutes: 100, reason: str|None}` — `reason` = `"no game logs for this season"` when empty.

- [ ] **Step 1: Failing tests** (follow `tests/api/test_ratings_api.py` client fixtures): `test_trends_default_season_is_latest`, `test_trends_rows_carry_source_and_fetched_at` (demo namespace → `source == "demo"`), `test_trends_meta_label_and_dates`, `test_no_logs_season_is_empty` (`?season=1900-01` → 200, `data == []`, `meta.reason == "no game logs for this season"`).
- [ ] **Step 2: Run** `uv run pytest tests/api/test_trends_api.py -q` — FAIL (404).
- [ ] **Step 3: Implement** the router (same shape as `routers/ratings.py`) and register it.
- [ ] **Step 4: Run** the file — PASS; then `uv run pytest -q` for the service — PASS (media flake aside).
- [ ] **Step 5: Commit** `feat: /api/trends/nba endpoint`.

### Task 3: Fantasy trend series builder

**Files:**
- Create: `services/fantasy/app/season/trends.py`
- Test: `services/fantasy/tests/test_season_trends.py`

**Interfaces:**
- Consumes: `minutes.adjust_minutes`, `MinutesBlendConfig`, `rates.blend_rates`, `rates.DEFAULT_RATES`, `layer_a.standardized`, `rating.ovr_from_values`, `rating.ratings`.
- Produces:
  - `FANTASY_POSITIONS = ("PG", "SG", "SF", "PF", "C")`
  - `@dataclass(frozen=True) class FantasyTrend: player_id: str; name: str; team: str | None; positions: tuple[str, ...]; points: tuple[tuple[date, int], ...]`
  - `def fantasy_trend(snap: Snapshot, league: LeagueConfig, logs: pd.DataFrame | None, overrides: Mapping[str, float], blend: bool) -> tuple[list[date], list[FantasyTrend]]` — pure. Dates = `[first_game_date - 1 day, *game_dates]`; the first date's values = `ratings(snap, league)`; date d's values = pipeline on `logs[logs.game_date <= d]`. Every snapshot player gets a point every date. Without logs: `([], [])`.
  - `def cached_fantasy_trend(...)` keyed as in Global Constraints.

- [ ] **Step 1: Failing tests** with the demo snapshot (`app.demo.generate.generate_demo_snapshot(n_players=120, seed=7)`) and a small synthetic log frame (columns as `season/tracker.py` writes them: `nba_id, game_date, min, pts, reb, ast, stl, blk, fg3m, fg3a, fgm, fga, ftm, fta, tov`):
  - `test_first_point_is_preseason_rating`: equals `ratings(snap, league)[pid].ovr` for every player.
  - `test_latest_point_equals_in_season_card`: equals the OVR `in_season` + `ratings` produce for the full logs (build it the same way `season/service.py::in_season` does).
  - `test_blend_off_is_flat`: `blend=False`, no overrides → every player's points are all equal.
  - `test_override_applies_from_first_game_date`: override on one player → his preseason point unchanged, his first game-date point differs.
  - `test_positions_are_espn_eligibility_only`: `positions` ⊆ `FANTASY_POSITIONS`.
  - `test_no_logs_is_empty`.
- [ ] **Step 2: Run** `cd services/fantasy && uv run pytest tests/test_season_trends.py -q` — FAIL.
- [ ] **Step 3: Implement.** Call `layer_a.standardized` + `ovr_from_values` directly per date (do not route through `rating.ratings`' 16-entry cache, which would thrash).
- [ ] **Step 4: Run** — PASS; ruff check/format on the two files.
- [ ] **Step 5: Commit** `feat: fantasy OVR trend series rebuilt from game logs`.

### Task 4: Fantasy demo logs and the trends endpoint

**Files:**
- Modify: `services/fantasy/app/season/game_logs.py` (`_paths`, `load_game_logs` gain `demo: bool = False` → `live/demo/game_logs_{season}.*`)
- Modify: `services/fantasy/app/season/service.py` (`in_season` and line ~889 pass `demo=snap.is_demo`; new `trends(ctx, session_id) -> S.TrendsResponse`)
- Create: `services/fantasy/app/demo/game_logs.py` (`generate_demo_game_logs(snap, season: str, start: date, end: date, seed: int = 7) -> pd.DataFrame`)
- Modify: `services/fantasy/app/cli.py` (`cmd_demo` also writes demo logs for the demo league season, start = season start, end = today)
- Modify: `services/fantasy/app/api/schemas.py`, `services/fantasy/app/api/season_routes.py`
- Test: `services/fantasy/tests/test_api_trends.py`, `services/fantasy/tests/test_demo_game_logs.py`

**Interfaces:**
- Produces: `GET /api/sessions/{session_id}/season/trends` → `S.TrendsResponse{dates: list[date], series: list[S.TrendSeriesView], source: str, fetched_at: str|None, is_demo: bool, reason: str|None}`; `TrendSeriesView{player_id: str, name: str, team: str|None, positions: list[str], points: list[TrendPointView{date, ovr}]}`. `source` = `"demo"` for demo sessions else `"derived:fantasy-ovr-trend"`. `reason = "no game logs stored yet"` when empty.

- [ ] **Step 1: Failing tests:** `test_demo_logs_shape` (one row per player-game, columns as tracker writes, dates within range, `min > 0`, makes ≤ attempts); `test_demo_session_reads_demo_logs_only` (real logs file present + demo logs present → demo session trends use demo logs); `test_trends_endpoint_shape`; `test_trends_without_logs` (200, empty, reason).
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement**; generator draws per-game lines around each player's snapshot per-game projection (Poisson counts, binomial makes) with ~3 games/week per team.
- [ ] **Step 4: Run** the two files and then `uv run pytest -q` — PASS. Regenerate the client: `make -C services/fantasy openapi`; add `TrendsResponse`/`TrendSeriesView` aliases in `frontend/src/fantasy/api/types.ts` and `seasonTrends: (id) => request('GET', \`/sessions/${encodeURIComponent(id)}/season/trends\`)` in `client.ts`.
- [ ] **Step 5: Commit** `feat: fantasy trends endpoint and demo game logs`.

### Task 5: Shared trend logic (frontend, pure)

**Files:**
- Create: `frontend/src/lib/trends.ts`, `frontend/src/lib/trends.test.ts`

**Interfaces:**
- Produces:
  - `type TrendWindow = '7d' | '30d' | 'season'`; `TREND_WINDOWS: { id: TrendWindow; label: string }[]` = Last 7 days / Last 30 days / Season.
  - `interface TrendSeries { id: string; name: string; team: string | null; positions: string[]; points: { date: string; ovr: number }[] }`
  - `windowChange(s: TrendSeries, w: TrendWindow, latestDate: string): { from: number; to: number; delta: number } | 'new' | null` (null = no point on latest date).
  - `movers(all: TrendSeries[], w, latestDate, position: string | null, n = 5): { risers: Mover[]; fallers: Mover[] }` where `Mover = { series: TrendSeries; delta: number; to: number }`; zero deltas excluded; ties broken by higher `to`, then name.
  - `positionRank(all, id, position: string, latestDate): { rank: number; of: number } | null`; `rankLabel({rank, of}, position) → "4th of 62 F"` (1st/2nd/3rd/11th–13th handled).
  - `tableRows(all, w, latestDate, position: string | null): TrendRow[]` (`TrendRow = { series; ovr; tier; change; rankAll; rankPos; posLabel }`), sorted by `ovr` desc.
- [ ] **Step 1: Failing tests:** each function's spec cases incl. `window before first point marks new`, `7d uses last point on or before start`, `ordinal 11th 12th 13th 21st 22nd`, `ties share the better rank`, `position filter restricts pool`.
- [ ] **Step 2: Run** `cd frontend && npx vitest run src/lib/trends.test.ts` — FAIL.
- [ ] **Step 3: Implement** (dates are ISO strings; subtract days via UTC `Date`).
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `feat: shared trend windows, movers and position rank`.

### Task 6: TrendChart and TrendsBoard (shared game components)

**Files:**
- Create: `frontend/src/components/game/TrendChart.tsx`, `TrendsBoard.tsx`, tests for each
- Modify: `frontend/src/components/game/game.css` (`gx-trend*` rules)

**Interfaces:**
- Consumes: Task 5; `TierBadge`, `tiers.ts` (`tierFor`), `Segmented`-style controls already in `components/game` or plain buttons with `aria-pressed`.
- Produces:
  - `TrendChart({ series: TrendSeries[]; context?: TrendSeries[]; dates: string[]; height?: number; label: string })` — inline SVG, real time axis, y 40–99 with tier floor gridlines; selected series bold with distinct colours (max 6), context lines faint; `<title>`/`aria-label` summary "OVR over time for …"; no animation; `role="img"`.
  - `TrendsBoard({ series: TrendSeries[]; dates: string[]; positions: string[]; ratingLabel: string; note?: ReactNode; onOpen?: (id: string) => void; empty?: string })` — window selector, position filter (`All` + positions), Risers/Fallers lists (signed delta in teal/coral, OVR, `TierBadge`, position rank label), chart of selected players (selecting in a list/table toggles; default = top riser), sortable table (Player, Pos, OVR, Change, Rank, Rank at pos). Shows `empty` text when `series` is empty.
- [ ] **Step 1: Failing tests:** chart renders one path per selected series + context paths with `gx-trend-context` class; board: window switch changes deltas, position filter changes lists and rank column header ("Rank at F"), selecting a row adds to chart (cap 6), `new` rendered for no-baseline players, empty state text, no element has an entrance-animation class on first render.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the files — PASS; `npm run typecheck`, `npm run lint` (no new warnings beyond 32).
- [ ] **Step 5: Commit** `feat: trend chart and trends board`.

### Task 7: Research Trends page and profile chart

**Files:**
- Create: `frontend/src/pages/Trends.tsx`, `Trends.test.tsx`
- Modify: `frontend/src/routes.tsx` (`{ path: 'trends', … }`), `frontend/src/components/layout/nav.ts` (NBA research item `{ id: 'trends', label: 'Trends', hint: 'Who is rising and falling', icon: TrendingUp, to: '/trends' }` after Rankings), `frontend/src/hooks/useApi.ts` (`useNbaTrends(season?: string)`), `frontend/src/lib/types.ts` (`NbaTrendRow`, `NbaTrendMeta`), `frontend/src/pages/PlayerProfile.tsx` (an "OVR trend" panel with `TrendChart` for that player, context = his position group, hidden when he has no points)
- Test: page test + `PlayerProfile` test addition

**Interfaces:**
- Consumes: Task 2 endpoint, Task 6 components. Adapter `nbaTrendSeries(rows) → TrendSeries[]` (`id: String(player_id)`), `onOpen` → `/players/{id}`.
- [ ] **Step 1: Failing tests:** page shows label copy verbatim, season picker lists `meta.seasons`, demo badge when `source === 'demo'`, early-season note text "Early-season moves partly reflect more players reaching 10 games." visible, empty state uses `meta.reason`; profile shows the trend panel only when the player has points.
- [ ] **Step 2–4:** run (FAIL) → implement → run (PASS), typecheck, lint.
- [ ] **Step 5: Commit** `feat: research Trends page and profile OVR trend`.

### Task 8: Fantasy Trends screen

**Files:**
- Create: `frontend/src/fantasy/screens/TrendsScreen.tsx`, `TrendsScreen.test.tsx`
- Modify: `frontend/src/fantasy/lib/router.ts` (`'trends'` in `Route` and `ROUTES`), `frontend/src/fantasy/App.tsx` (case), `frontend/src/components/layout/nav.ts` (Fantasy item `{ id: 'trends', label: 'Trends', hint: 'Fantasy OVR over the season', icon: TrendingUp, to: '#/trends', fantasy: true, afterDraft: true }` after Performers)

**Interfaces:**
- Consumes: Task 4 `api.seasonTrends`, Task 6 `TrendsBoard`. Positions = `FANTASY_POSITIONS`. Note copy: "Uses the minutes overrides set today for every date." shown only when the session has overrides.
- [ ] **Step 1: Failing tests:** renders board with fantasy label `Fantasy OVR`; demo label when `is_demo`; empty state "No game logs stored yet — refresh game logs on My league." when `reason`; `src/fantasy/lib/isolation.test.ts` still passes (no Tailwind classes).
- [ ] **Step 2–4:** run (FAIL) → implement → run (PASS), typecheck, lint.
- [ ] **Step 5: Commit** `feat: fantasy Trends screen`.

### Task 9: Load 2026-27 NBA data, e2e, docs

**Files:**
- Modify: `frontend/e2e/game-look.spec.ts` (+ research trends test), `frontend/e2e/fantasy/` (+ trends spec), `frontend/src/pages/methodology/MethodsSections.tsx` + `sections.ts` (section `trends`: method, plus/minus substitution, windows, position groups, early-season note), `docs/fantasy/DECISIONS.md` (DEC-42), `docs/fantasy/PROGRESS.md`
- [ ] **Step 1: Data load (network, server-side, explicit):** `make -C services/analytics ingest SEASONS="2026-27" FAMILIES="players,player_season,player_game_logs,team_season,team_game_logs,games"`; then `make -C services/analytics ingest-status`. Expected: those families `ok` for 2026-27. If the provider fails, record it and continue — the feature works on 2025-26.
- [ ] **Step 2: Failing tests:** Methodology section test; e2e: `/trends` shows Risers, Fallers, the chart and the table on demo data; fantasy e2e: demo session `#/trends` shows the board.
- [ ] **Step 3: Implement** the section and docs; run `make e2e` (with `make dev` up) and `make e2e-fantasy`.
- [ ] **Step 4: Run** `make test` — green (media flake aside, rerun alone).
- [ ] **Step 5: Commit** `docs: OVR trends method, DEC-42 and e2e coverage`.
