# Decisions

Format: `DEC-nn` — date — decision — rationale — limitations.

## DEC-01 — 2026-10-09 — Standalone greenfield app in this repository
The working directory was empty. A sibling NBA analytics repo exists on this machine but the brief
forbids assuming access to another repository, so this app is self-contained. Its own adapters
fetch NBA data. Limitation: no reuse of the sibling's 2.2 GB cache; a CSV/parquet import path
exists if the user wants to feed it in later.

## DEC-02 — 2026-10-09 — Python 3.12 via uv, FastAPI, NumPy/pandas/SciPy, SQLite, Parquet
Python 3.14 is the system default but 3.12 has the broadest wheel coverage for the scientific
stack. uv pins everything in `uv.lock`. Frontend: Vite + React 19 + TypeScript, zustand for
state. No Redis/K8s/cloud. Limitation: single-user, single-process.

## DEC-03 — 2026-10-09 — ESPN public player endpoint is the eligibility/ADP/projection source
Verified (see DATA_SOURCES.md): `lm-api-reads.fantasy.espn.com/apis/v3/games/fba/seasons/2027/players`
with `view=kona_player_info` and an `x-fantasy-filter` header returns, without cookies, 1,095
active players with `eligibleSlots`, `defaultPositionId`, `ownership.averageDraftPosition`,
`draftRanksByRankType`, injury status, and ESPN's own projected season totals (stat split id
`102027`, statSourceId 1) for 349 players. This is the only accessible ESPN-specific eligibility
and ADP, so it is the primary source for both. Limitation: undocumented endpoint, can change
without notice; raw responses are cached so a failure never destroys the last snapshot.

## DEC-04 — 2026-10-09 — ESPN seasonId = NBA season end year
`seasons/2027` schedule starts 2026-10-20 and ends 2027-04-12, so ESPN 2027 == NBA `2026-27`.
Encoded as `espn_season_id("2026-27") == 2027` with a test.

## DEC-05 — 2026-10-09 — Schedule from ESPN proTeamSchedules, not NBA CDN
`cdn.nba.com/static/json/staticData/scheduleLeagueV2_1.json` returned non-JSON (blocked) from this
network, while ESPN's `view=proTeamSchedules_wl` returned all 1,200 regular-season games keyed by
`scoringPeriodId` (fantasy day), which is exactly the unit the lineup model needs.

## DEC-06 — 2026-10-09 — nba_api with its default headers; league-wide endpoints only
`commonallplayers`, `leaguedashplayerstats` (Totals) and `playergamelogs` return a whole season in
one request each (~0.3–1 s). Per-player endpoints are not used. Hand-rolled HTTP to
stats.nba.com hangs on this network; nba_api's header set is required.

## DEC-07 — 2026-10-09 — Default scoring preset: H2H Most Categories, with a confirm banner
Per the brief. The format is a required field; the UI shows a persistent "confirm your scoring
format" state until the user acknowledges it. Each-category and roto have separate objectives.

## DEC-08 — 2026-10-09 — Three recommendation layers, fast layer always authoritative fallback
Layer A (vectorized screening) answers every request synchronously. Layers B/C run as bounded
background jobs and only replace Layer A output when their revision ids match the current state.

## DEC-09 — 2026-10-09 — Projection default = blend of local baseline and ESPN projection
Where an ESPN projection exists the default projection is a weighted blend (weights in
MODEL_CARD.md, user-adjustable); otherwise the local baseline alone. Both are stored separately
with provenance; the UI shows which was used. Limitation: ESPN projections cover only ~350
players; blend weights were chosen by the retrospective check described in MODEL_CARD.md, which is
not a leak-free backtest.

## DEC-10 — 2026-10-09 — Lineup legality via assignment problem
Player-to-slot legality is solved with `scipy.optimize.linear_sum_assignment` on a bipartite cost
matrix (players x slots, infeasible pairs = large cost). This handles multi-eligibility correctly
(a player fills one slot). Daily collision modeling uses the same solver per scoring period under
a game-count cap. Primary-position caps are enforced as a separate counting constraint.

## DEC-11 — 2026-10-09 — Robust standardization over a fantasy-relevant pool
Category z-values use the pool of the top `managers * roster_size * 1.2` players ranked by an
unweighted first-pass value, with median/MAD scale (configurable to mean/std). Percentages are
standardized as volume-weighted impact (`FGM - b*FGA`) where `b` is the pool's aggregate rate.

## DEC-12 — 2026-10-09 — Correlated weekly simulation via shared latent factors
Per-player weekly outcomes = games_played (binomial with availability rate) x per-game stats with
a shared "minutes/usage" latent factor per player per week (lognormal) so categories move
together; shooting makes are binomial given attempts and a beta-shrunk rate. Documented as a
modeling choice, not calibrated on real weekly variance yet.

## DEC-13 — 2026-10-09 — ESPN ADP values ≥ 139 are treated as missing
The public endpoint reports `averageDraftPosition` ≈ 139.9–140.4 for every player without real draft data
(1,095 of 1,095 active players carry a value; only ~153 are below 139). Values ≥ 139.0 are stored as
NaN in the snapshot (`ADP_PLACEHOLDER_MIN`), so survival hints and the opponent model only use real ADP.
Limitation: a genuinely late-drafted player with true ADP 139+ is treated as undrafted.

## DEC-14 — 2026-10-09 — Replacement horizon = the user's *following* pick
Layer A's value-above-replacement compares a candidate with the best compatible player expected to still
be available at the user's next decision after this one (picks by other managers before the following
turn). Comparing against "best available right now" made every non-top candidate negative and ignored
opportunity cost. Survival hints still use the distance to the user's next turn.

## DEC-15 — 2026-10-09 — Baseline shrinkage weakened and recency increased after real validation
`make validate` (docs/VALIDATION.md) on the 2025-26 holdout (fit on 2023-24 and 2024-25; 383 players with
≥ 20 GP) showed the initial constants over-shrunk: k×0.35–0.5 beat k×1 on every category and recency
0.7/0.3 beat 0.55/0.30/0.15. Defaults are now k_minutes = 140 (STL/BLK 280), k_attempts FG 105 / FT 52 /
FG3 70, weights 0.6/0.3/0.1. The third-season weight is a judgment call (only two fit seasons existed);
the holdout is a single season, so these are indicative, not tuned to the decimal.

## DEC-16 — 2026-10-09 — Player universe for the real snapshot
NBA active-roster players (nba_api `commonallplayers`) plus ESPN active players with a pro team; ESPN
profiles without a team (199, mostly retired/overseas) are excluded. 970 players result. Players
without NBA history use the ESPN projection when present, else a rank-tiered minutes prior with
position-group rates and a 35 % coefficient of variation, labeled `prior`.

## DEC-17 — 2026-10-10 — Defaults set to the user's actual league
Per the user: H2H each category with ties allowed (a tied category counts half, the ESPN W-L-T
convention; selectable as zero in setup), 12 managers, 13-player rosters (10 starters PG/SG/SF/PF/C/
G/F/UTIL×3, 3 bench, 1 IR), no position limits except a maximum of 4 centers (ESPN primary position),
weekly lineups, snake draft. The draft position is unknown until draft day, so the draft screen's top
strip has a "My team" selector that sends `league_updated` and recomputes the schedule, replacement
horizon and recommendations. The objective for this format is the expected number of categories won
per weekly matchup; the 4-center cap is enforced in Layer A (flag + penalty) and in every rollout for
every manager.

## DEC-18 — 2026-10-10 — Fast ranking is the primary recommendation; refined layer is supplementary
`make evaluate` (docs/EVALUATION.md): 120 paired mock drafts per strategy on the 2025-26 holdout.
The fast ranking beat the opponents' value-order bot by +0.53 categories per matchup (SE 0.13,
79 better / 34 worse) and the naive last-season approach by about one category, but was not
distinguishable from drafting by projected value alone (+0.06, SE 0.06). The refined simulation
layer at a 2 s budget was not better than the opponents' bot (−0.32, SE 0.31, 20 drafts). Decision:
keep the shortlist ordered by the fast score, present the refined columns as supplementary and
label them as not yet validated, and treat the projection model (the component that carried the
result) as the thing to improve first. Follow-up at an 8 s budget (docs/EVALUATION_refined_8s.md, 5 seats × 4 seeds): refined −0.14 ± 0.29
vs the bot and −0.01 ± 0.27 vs projected value; depth does not rescue it. The refined layer stays
supplementary and is a candidate for removal from the default flow if a later experiment with ADP-based
opponents and more seeds does not show a gain.

## DEC-19 — 2026-10-10 — Learned (ridge) projections replace the hand-tuned baseline as the default source
Six seasons of history (2020-21 onward) were fetched. `app/projections/learned.py` fits a ridge regression
per stat on real year-to-year transitions (features: last two seasons' per-game and per-minute numbers,
minutes over the last 25 games, games history, age, team change; penalty chosen on the latest training
transition; only transitions whose target precedes the projection year are used). docs/PROJECTION_RESEARCH.md:
rank correlation with realized fantasy value 0.754 vs 0.718 (2024-25) and 0.660 vs 0.644 (2025-26) for the
baseline, better minutes/games error on both. Draft edge measured model-vs-model (my seat on ridge, opponents
on the baseline, 120 paired drafts per year, docs/EVALUATION_model_vs_model_*.md): +1.07 ± 0.11 categories
per matchup in 2025-26 but −0.07 ± 0.08 in 2024-25. The ranking gain is consistent; the draft gain is not,
so the edge is real but year-dependent and should be re-checked as seasons are added. The real snapshot now
uses ridge for every player with a feature season (baseline fallback otherwise), still blended 50/50 with
ESPN's projection where one exists.

## DEC-20 — 2026-10-10 — Rich ensemble becomes the default; games played stays in, projected not raw
Extended the learned model with role features (share of games at ≥ 28 / ≥ 20 minutes, last-10-game
minutes, games missed, playoff minutes) and a gradient-boosted variant; "ens" averages ridge and GBM on the
rich features. Ranking quality (docs/PROJECTION_RESEARCH.md): ens 0.763 / 0.655 vs plain ridge 0.754 / 0.660
on 2024-25 / 2025-26 (a wash). Draft edge model-vs-model: ens +0.16 / +0.59 (both years positive,
66–54 and 77–40), ridge −0.07 / +1.07 (higher mean, one losing year), mix −0.11 / +0.86. Ens is the
default because it never lost a year; the margins are inside noise and this should be revisited with a
third holdout. Games played: the model's shrunk projection beats flat, three-year-average and
last-season sources on ranking quality in both years (docs/GAMES_PLAYED_ABLATION.md); last-season GP is
harmful in both drafts and both rankings. Kept the projected GP in season value.

## DEC-21 — 2026-10-10 — Four holdout seasons: the ensemble is confirmed as the default
History now spans 2016-17..2025-26 (10 seasons; 2019-20 and 2020-21 games played are scaled to an
82-game pace, `learned.normalize_games`). Ranking quality (Spearman vs realized fantasy value) on four
holdouts, ens vs ridge vs baseline: 2022-23 0.740 / 0.727 / 0.720; 2023-24 0.784 / 0.770 / 0.775;
2024-25 0.759 / 0.753 / 0.718; 2025-26 0.659 / 0.658 / 0.644. The ensemble is first in every year.
Paired draft edge vs the same seat drafting on the baseline (120 drafts each, SE ≈ 0.1):
ens +0.06 / +0.81 / +0.01 / +0.65 (mean +0.38, never negative); ridge −0.63 / +0.36 / +0.03 / +0.87
(mean +0.16). The ensemble stays the default; the snapshot is rebuilt on ten seasons of training data.
Caveat: holdout universes contain only players with a current ESPN link, so older years lose retired
players; opponents still draft by value order rather than real ADP.

## DEC-22 — 2026-10-10 — Roster-aware (diminishing-returns) weighting tested and left off
Hypothesis: in H2H each category, +1 z is worth more in a category near the line than in one the
roster already dominates, so the fast ranking should scale each category by exp(-(T/s)²/2) where T is
the roster's category z-total. Implemented (`Strategy.roster_aware`, `roster_scale`) and tested in
paired drafts against the plain ranking (docs/EVALUATION_roster_aware_*.md, 120 drafts per cell, Δ
categories won per matchup vs projected value): s = 3.6 → −1.23 / +0.15 / −0.15 / −0.25 (2025-26 /
2024-25 / 2023-24 / 2022-23); s = 8 → −0.20 / +0.04 (two worst years); s = 14 → +0.01 / +0.05.
Reading: over a draft's range the category win probability is close to linear in value because
weekly category margins are noisy relative to a roster's total; discounting strong categories mostly
makes the drafter pass on the best available player. Total value wins. Default is off; the option and
the per-category marginal values remain available for inspection.

## DEC-23 — 2026-10-13 — Rookie discount and returning-from-lost-season adjustment
Preseason games are not ingested (bench-unit minutes, rested starters; low signal). Two groups the learned
model cannot see are adjusted in the snapshot build instead:
- **Rookies with no NBA history** (ESPN projection only): counting stats and minutes × 0.85, games capped at
  65, cv 0.35, source `espn_rookie_discounted`. Judgment call, not validated (ESPN's past rookie projections
  are not retrievable). Caleb Wilson moved from 29th to the mid-rounds, near his ADP.
- **Players with history who played zero games last season**: 22 such returns 2017-2025 (≥ 1,000 minutes
  the year before) produced a median 0.75× the baseline's projected per-game value, 0.85× minutes and 0.76×
  games on return; stars (Durant, Murray, Leonard, Porziņģis, Zion) matched or beat the per-game projection
  but still lost games, role players collapsed. Split by role in the last played season: stars (≥ 30 mpg, n=7: Durant, Wall, Bridges,
  Murray, Porziņģis, Bey, Porter) returned to a median 100 % / mean 94 % of projected games (71 % reached 60+,
  only Durant at 32 fell under 45) and 112 % of projected per-game value; role players (n=15) to 60 % of games
  and 56 % of per-game value. Applied: stars games × 0.94, rates × 1.0; role players games × 0.62, rates × 0.75
  (shrunk toward 1 for the small sample); uncertainty × 2 for both; source suffix `_returning`. Caveat: injury
  type is not in the data; the two Achilles returns among stars (Durant 0.57, Wall 0.78) were the worst, so an
  Achilles case like Haliburton may sit below the star average. The ridge/ensemble has no feature row for these players (they fall back to
  the baseline + ESPN blend), which is why the adjustment lives in the build.
Players with a short last season (Kessler 5 GP, Tatum 16 GP) need no special case: their games-played
history already pulls the learned model's availability projection down (56 and 62 games).

## DEC-24 — 2026-10-19 — Post-draft rosters are events, not a roster table
Adds, drops and trades after the draft are `roster_changed` events replayed like picks
(`DraftState.current_roster`, `owned_player_ids`); the draft record itself is locked once any exist.
One event carries every manager's moves of a sync, drops applied before adds, so a two-team trade
cannot half-apply. Sync bookkeeping that is not league truth (fetched_at, change summary, the
power table for movement arrows) lives in a `session_sync` cache row; a no-change sync writes no
events so auto-refresh never churns revisions.

## DEC-25 — 2026-10-19 — ESPN team mapping by roster overlap
Session managers map to ESPN teams by the share of their drafted players found on the ESPN roster
(greedy maximum assignment; normalized owner-name similarity only breaks ties), with manual
overrides in the link dialog. Names alone fail ("Kendall" vs "Kendall Moss", "Toby" vs "Tobias").
On the real league all 13 teams matched at 100 % overlap except the team that had already made
moves (77 %).

## DEC-26 — 2026-10-19 — ESPN actuals replace nba_api standings when linked
`make season` and the Results tab read per-category weekly scores from ESPN's matchup
`scoreByStat` (FG%/FT% recomputed from makes/attempts ids 13–16) once the session is linked; the
nba_api game-log tracker remains behind `--nba-logs` for unlinked sessions.

## DEC-27 — 2026-10-19 — Week odds use the real schedule and ESPN status; power uses season averages
Matchup odds for a specific period simulate each player's actual games in that Monday-anchored
window (`data/nba/normalized/schedule.parquet`; season-average fallback with a note when the
schedule is missing); players ESPN lists OUT or in an IR slot play zero games that week, DAY_TO_DAY
keeps the projected availability. Power rankings use the season projection with IR players excluded
from counted starters. The projection snapshot stays immutable; live status is an overlay written by
sync. Measured on the real league: power rankings 0.27 s, one matchup 0.22 s (600 scenarios).

## DEC-28 — 2026-10-19 — Weekly projections are logged and frozen for a season-end audit
Every sync and overview writes the period's projected winner per pairing (P(win week), P(tie),
expected categories) to `season_predictions`. Rows are rewritten until the matchup period's first
day, then frozen exactly as last written, so roster moves after the fact cannot flatter the model.
`GET /season/predictions` scores frozen rows against ESPN's decided winner (ESPN's `winner`, or
category wins once the window has passed): hit rate and Brier score (0.25 = coin flip). A projected
winner is the side with the higher P(win week), ties broken by expected categories.

## DEC-29 — 2026-10-23 — Team performers measure what ESPN counted, on the project's category scale
"Contribution" uses ESPN's applied per-player box score for each matchup period (`mBoxscore`,
addressed by a scoring period inside the matchup period), stored per sync in `period_player_stats`
and never recomputed from NBA game logs, so it matches the team's actual weekly result including
daily lineup decisions. Value is per-game production in category-standard-deviation units
(`performance._per_game_scale`, uncentered so a player who did not play is exactly zero) x games
counted. The overperformance baseline is the snapshot's per-game projection x games actually played;
no other projection is substituted, and prior-only players are flagged "no baseline" and left
unranked. Season-to-date sums the stored periods.

## DEC-30 — 2026-10-23 — One design system, hand-written SVG charts, no chart framework
The frontend was redesigned as a single workspace (charcoal sidebar, warm stone canvas, teal for
actions, amber for draft status and what is the user's, green/red only for favoured/unfavoured and
over/under expectation; display numerals in Barlow Semi Condensed, body in IBM Plex Sans, tabular
numerals everywhere). Shared primitives live in `frontend/src/components/ui` (page header, filter
bar, stat card, chart frame with an explicit unavailable state, tooltip, player identity, states,
disclosure, "How this works") and charts in `frontend/src/components/charts` (aligned bar list,
diverging bars, scatter with equality line, heatmap with the value in every cell, two-sided
probability bars). They are plain React + SVG + CSS: no chart library, the only new dependency is
`lucide-react` for icons. Charts draw API values only; where a visual needs data the API does not
return (per-player week-by-week history, uncertainty on matchup odds) the frame shows what is
missing instead of inventing a series. Page selections (Season tab and week, Performers team /
scope / week) persist in the URL hash. Every statistical rule stays as before: FG%/FT% are makes ÷
attempts with attempts shown, turnovers keep "lower is better", missing values render as "—", and
expected production remains projection per game × games actually played.

## DEC-31 — 2026-10-24 — The copilot UI lives inside the Courtside frontend, unchanged
The standalone React app was moved verbatim into the analytics frontend as `frontend/src/fantasy`
and mounted full-screen at `/fantasy`, outside the analytics shell, so its own sidebar, hash routes
(`?session=<id>#/draft`) and design system (DEC-30) are untouched. It talks to `services/fantasy`
through the Vite proxy prefix `/api/fantasy` (the service still serves `/api/*`, same response
shapes, same error format). Isolation is done at build time rather than by rewriting styles: every
rule in `styles/*.css` is prefixed with `.fantasy-root` by a PostCSS pass (`:root`, `html`, `body`
and `#root` map to the container), Tailwind never scans `src/fantasy` for utility names, and
Tailwind's preflight and utilities are reverted inside the subtree (`all: revert`, except SVG and
replaced elements, whose presentational attributes `revert` would discard). The only source edits
were the API base, the template download link, nine `?? []` guards the strict compiler requires,
and a "Courtside analytics" link in the sidebar. Verified by pixel-diffing every screen against the
standalone app at 1440 px: identical layout and page heights; residual differences are the added
sidebar link, true (instead of synthesised) italics for the `open` slot labels because the shared
font link now includes IBM Plex Sans Italic, and anti-aliasing of text inside native `<select>`
controls. The CSV templates, session export/import, ESPN link and sync, season, performers and
recap screens keep their Playwright coverage in `frontend/e2e/fantasy`.
- Note (2026-12-04, game UI): the shared game components (`src/components/game`, `gx-` classes) are
  unlayered and render inside `.fantasy-root`, where the prefixed fantasy element rules
  (`.fantasy-root button`, `p`, …) would otherwise outrank them. Those element rules therefore exclude
  `gx-` classes with a zero-specificity guard, e.g. `button:where(:not([class*="gx-"]))` in
  `styles/base.css` and `styles/draft-side.css`, so every existing fantasy rule keeps its weight. New
  fantasy element rules must carry the same guard; `e2e/fantasy/game-look.spec.ts` checks the
  computed styles.

## DEC-32 — 2026-10-24 — Courtside redesign: one shell, shared tokens, copilot restyled by tokens only
The copilot now renders inside the Courtside application shell (grouped sidebar: Overview, NBA
research, Scouting & film, Fantasy, Data & methods; toolbar with session/league/week context on
fantasy routes; ⌘K palette) and its own sidebar is gone. Its hash routes are unchanged. Its design
tokens (`frontend/src/fantasy/styles/tokens.css`) alias the shared palette (`--c-*` in
`frontend/src/index.css`): the copilot's "teal" action colour is the product accent (orange), teal
and coral are reserved for favoured/unfavoured and over/under expectation, amber for draft status
and what is yours; dark is primary and the light theme follows the toolbar toggle. No stylesheet
rule was rewritten for the theme; hardcoded light colours were replaced by tokens. Performers gained
feature cards, a player × category contribution heatmap, a totals / per-game toggle and "NBA
profile" links through `PlayerView.nba_id`; the research side links back through the copilot's
snapshot (`useFantasyPlayer`). Every calculation, label, caveat and revision check is unchanged;
the only API change is the additive `nba_id` field. Spec:
`docs/superpowers/specs/2026-10-24-courtside-redesign.md`.

## DEC-33 — 2026-10-25 — Free agents show actual production from stored game logs, never fetched on a request
`GET /season/free-agents?actuals=week|season` attaches each free agent's (and its best drop's) actual
per-game line for the current matchup period or season to date, scored on the projection's own
per-game z scale (`performance._per_game_scale`, the same numbers the CLI `performance` report
prints), with FG%/FT% as makes ÷ attempts over the window. The logs come from
`data/nba/live/game_logs_<season>.parquet`, written only by `POST /season/game-logs/refresh` (or the
CLI); the ranking request itself never contacts stats.nba.com, keeping the no-network invariant on
ranking paths. Players without a game in the window carry `actual: null` and the UI says so rather
than showing zeros. The Free agents tab ranks by projection by default; "This week (actual)" and
"Season to date (actual)" re-sort by `value_actual` and swap the z columns for the real line, and the
swap panel compares add and drop actual vs projected. Projection value, best drop and net Δ are
unchanged; actuals are context beside them, not a replacement scoring method.

## DEC-34 — 2026-10-25 — Season screens rank on in-season minutes; per-minute rates stay projected
The preseason baseline carries no depth chart: a player benched in October keeps his starter
projection (Vucevic at 24.5 min while logging 4-5) and a new starter keeps his bench one (Carter Jr.
at 26.5 while logging 30). `app/season/minutes.py` (pure) replaces projected minutes on season
screens only: a strategy override (`Strategy.minutes_overrides`, player_id -> minutes, 0 = benched,
revisioned like any strategy change) wins; otherwise, when `Strategy.in_season_minutes` is on
(default), projected minutes blend toward the player's mean over his last 10 stored games with
weight n/(n+4). Counting stats and their sd scale by used ÷ projected (capped at 2×), so a role change
moves value and a hot shooting week does not; FG%/FT% rates are untouched. Free agents, power
rankings, matchup odds and the sync's stored power table use the adjusted snapshot; performers and
the actual-vs-projected lines keep the preseason projection as the expectation (DEC-29, DEC-33).
Draft paths never see it. The adjusted snapshot carries a derived id (`<snapshot>+min:<hash>`) so
the standardization cache separates it; `ResponseIds.snapshot_id` still reports the session's
snapshot. The API says what it used (`FreeAgentView.minutes`, `FreeAgentsResponse.minutes`,
`SeasonOverview.minutes`); the Free agents tab shows a MIN column with the basis in its tooltip,
the minutes line in the swap panel, and an override input there. Players with no NBA team
(`NO_TEAM`) are no longer listed as free agents. The logs come only from the stored Parquet
(DEC-33); no request path fetches.

## DEC-35 — 2026-10-25 — Redesign v2: event-driven route state, one fantasy hierarchy, readable type, layered dialogs
The URL is the only route state. Every hash-query write goes through `setHashQuery`
(`src/fantasy/lib/hashQuery.ts`), which pushes a history entry for tab changes (`{ push: true }`, so
Back undoes them) and replaces it for filters, then dispatches a `locationchange` event; the shell
(`AppShell`'s location hash) and the fantasy router (`src/fantasy/lib/router.ts`) read the location
through `useSyncExternalStore` subscribed to `hashchange`, `popstate` and `locationchange`, and the
shell re-announces React Router navigations, so the view, URL, breadcrumb, document title and
selected sidebar item cannot drift (`e2e/fantasy/navigation.spec.ts`). There is one fantasy
navigation hierarchy: Draft, Recap, My league, Performers, Setup; the separate "League matchups"
item is gone, and My league's five views (`SEASON_TABS` in `src/fantasy/lib/seasonTabs.ts`, re-exported
by `nav.ts`: Matchups, Power rankings, Free agents, Results, Track record) are at once the season tabs, the sidebar sub-items and the
breadcrumb, with `#/season?tab=matchups` and the other `tab=` links still honoured. Text follows
one scale (body 14px, `text-base` 15px, tables 13px, 12px `text-meta` / `--fs-xs` for secondary
metadata only) and every text token measures ≥ 4.5:1 on its surfaces in both themes, enforced by
`frontend/src/lib/contrast.test.ts`; `--ink-4` is decorative only, and the new `--c-control-line`,
`--c-amber-fill` and `--c-on-fill` cover borders and bright badges. Drawers are modal only when
they say so: both `Drawer` primitives take `modal` (default true: scrim, outside pointerdown
closes, `aria-modal`, Tab trap); the draft player peek is `modal={false}` so the picker stays usable
on draft night, `PerformerDrawer` stays modal, and the draft's "My team" panel at ≥ 1180px is a
plain `<aside>` with no dialog semantics or Esc handler (the drawer form is used only below that).
Open dialogs form a single layer stack kept on `globalThis` under a registered symbol, so the two
`useDialogFocus` copies (the copilot may not import the analytics one, DEC-31) agree on which
layer is on top: only it traps focus and handles Esc, and the fantasy `Modal` uses the same hook.
The import direction stays research → copilot: URL helpers (`fantasyHref`) and the season tabs live
in `src/fantasy/lib`, the bridge and `nav.ts` re-export them, and `src/fantasy/lib/isolation.test.ts`
fails on any copilot import of an analytics-side module.
API changes are additive only: `FreeAgentView.drop_z` (the best drop's per-category z on the add's
scale) lets the swap panel draw add and drop on one axis, as `nba_id` did for DEC-32. The session
store now gives each thread its own SQLite connection (`app/persistence/store.py`, writes
serialised by a lock), fixing intermittent 500s and `InterfaceError`s from a connection shared
across the server's worker threads. Calculations, labels, caveats and the pick-commit path are
unchanged. Brief: `docs/superpowers/specs/2026-10-25-courtside-redesign-v2-brief.md`; plan:
`docs/superpowers/plans/2026-10-25-courtside-redesign-v2.md`.

## DEC-36 — 2026-11-18 — League-wide players view reuses the per-team performers numbers
Comparing teams on the Performers page meant switching the team picker and remembering numbers.
`season/performers/league` (`league_performers` in `app/season/service.py`) groups the stored
period box scores by manager, runs `rank_performers` once per team exactly as the per-team endpoint
does but over every team's records at once, so `aggregate` sums a player's games whichever team
they counted for: one row per player, ranked on his whole stored season. A traded player therefore
keeps his rank (five games for one team and nine for the next are fourteen, not two short rows).
Ownership rides on the row instead: `owner_id` is who holds him now (null = free agent, used for the
highlight colour) and `owners` lists each stint with its weeks and games, shown under the team name
when he changed hands. Games played while on waivers are not in ESPN's applied box scores and so
are not counted; filling them from the stored NBA logs would need the same treatment for the
expectation and is left out. For a player with one owner the numbers equal the per-team view's.
The response carries the manager names and the user's id so the tab needs no draft-store lookups. In the UI the view is a season tab ("All
players") rather than a Performers mode: it is a league-wide table, which is what the "My league"
group holds, and it keeps the Performers page's team-centric charts untouched. `PerformerTable`
gained an optional `team` accessor (column + `--row-tint` on the row) instead of a second table.
Team colours come from a fixed palette assigned in manager order (`lib/managerColors.ts`), chosen
apart from the teal/coral signed pair and the orange action colour (DEC-32); highlighting is
additive (several teams at once) and is view state only, not persisted.


## DEC-37 — 2026-12-04 — Season screens also blend per-minute rates toward this season's
DEC-34 moved minutes but kept the projection's per-minute rates, so the preseason model kept
deciding what a player does per minute all season: a rookie blocking shots at twice his projected rate,
or a guard shooting .350, kept his preseason value per minute (Mara, Zubac and Suggs all read wrong
in week 7). `app/season/rates.py` (pure) runs after the minutes blend: every counting primitive's
per-minute rate (PTS, REB, AST, STL, BLK, FG3M, FG3A, FGM, FGA, FTM, FTA, TOV) moves toward the
player's whole-season rate (summed stat ÷ summed minutes from the stored logs) with weight
n/(n+8), so his own season outweighs the projection from his ninth game, then multiplies by the
minutes the blend used. The whole season is used, not the 10-game minutes window, so one hot week
moves a rate by a game's worth. FG%/FT% follow because makes and attempts blend separately and the
ratio is recomputed. Players under 30 season minutes keep the minutes-only line; a player with no
projected minutes takes his actual rates. Sd scales with each stat. The switch is the existing
`Strategy.in_season_minutes`, the adjusted snapshot id gains `+rate:<hash>`, and
`MinutesMetaView` reports `rates_k_games` and `players_rate_blended`. Performers and actual lines keep
the preseason projection as the expectation (DEC-29, DEC-33), and draft paths never see it.

## DEC-38 — 2026-12-04 — Season insight screens: compare, brief, alerts, schedule planner, punt finder
Five read-only season endpoints (`app/season/insights.py` over pure modules), all ranking on the
in-season snapshot (DEC-34, DEC-37) and reading stored state only; none fetches.
- `season/compare?a=&b=` (`compare.py`): two players side by side, per-game z per category, plain
  value and *need-weighted* value. Need is the user's per-category rank among teams (sum of per-game
  z over non-IR players): last place weighs 1.5, first 0.5. Season and last-5 actual lines come from
  the stored logs (missing stays missing), with the minutes and rate-blend basis.
- `season/alerts` (`alerts.py`): from the logs, a game after ≥8 days without one (or a first game
  ≥14 days after opening night) within the last 4 days is a return, and last-3 minutes ≥6 above the
  earlier mean is a minutes jump. From ESPN status, `live_status.write_live_status` now keeps the
  last file of an earlier US day as `players.prev.parquet`, and OUT→active / active→injured
  changes against it become alerts. Only the user's players and free agents within 1.0 per-game
  value of his weakest player are listed.
- `season/brief` and CLI `brief <session>` (`brief.py`): ESPN's live category score for the current
  week, players with a game today against the active slots, injuries, the top alerts and the best
  need-weighted pickup, as a headline plus short lines. `scripts/macos/nightly-sync.sh` posts it
  as the notification after each scheduled sync (falls back to the sync summary).
- `season/schedule` (`playoffs.py`): games per NBA team per matchup period, by default the playoff
  weeks (`matchup_period_count`+1 .. 22), with the user's roster and the best free agents by
  value × games. Teams come from ESPN's live status when present.
- `season/punt` (`punt.py`): a normal approximation of the weekly simulation (Poisson counting
  stats with the usage factor, binomial shooting) scores a roster against every opponent in a few
  array sums. For "balanced" and for each category, up to N free-agent swaps are chosen greedily
  to maximise the average chance of winning a week *while conceding that category*, then every plan
  is scored with all categories in play, so a punt ranks well only when it truly wins more weeks.
  Trades are not modelled.

## DEC-39 — 2026-12-04 — Fantasy OVR rating and tiers on every player view
`PlayerView` carries `ovr` (40-99), `tier` and `ovr_preseason` (`app/engine/rating.py`), computed
from per-game value (standardized, summed over categories) for the league config. The draftable
pool maps to 60-99 by percentile of per-game value; everyone else maps to 40-59. Gold (60+) and
above is therefore rosterable.
- Tiers: 95+ Pink Diamond, 90 Diamond, 85 Amethyst, 80 Ruby, 75 Sapphire, 70 Emerald, 60 Gold,
  50 Silver, below 50 Bronze.
- Snapshot per endpoint: every season view (free agents, compare, brief, schedule, punt via
  `Ctx.view`, and performers, league performers and roster moves via `_season_view`) rates
  `ovr`/`tier` on the in-season snapshot and passes the session (preseason) snapshot so
  `ovr_preseason` shows the movement; it is `None` when the player is absent there. A player
  therefore shows the same OVR on every season page. Performers still compute contribution and
  expectation on the session snapshot (DEC-33); only the player view is rated in-season. Calls with
  no session state (some draft routes) leave all three `None`.
- Spec: `docs/superpowers/specs/2026-12-04-courtside-game-ui-design.md`.

## DEC-40 — 2026-12-05 — Game UI phase 3: Overview lobby, draft cards, recap
Overview, the draft screen and the recap now use the shared game components. Plan:
`docs/superpowers/plans/2026-12-05-courtside-game-ui-phase3.md`. Rulings:
- Overview: the spec's "starters" and "today's games" are one roster hand in two groups,
  "Playing today (n / slots)" and "Rest of the roster", each sorted by OVR. There is no live NBA
  scores feed, so "today's games" is the user's players with a game today, and two rows would show
  the same cards twice. The simulated odds sit in a disclosure under the jumbotron. When the brief
  is loading or fails, the old matchup summary shows instead. Card clicks open the NBA profile with
  a way back to Overview; players with no NBA id open Performers.
- The live Today board keeps the simulated odds as its footer (`scoreboardForToday`), as the
  matchup view already did.
- Draft: the hero leads with a full card (Value, Fills, ADP), and Draft stays the next focusable
  element. The shortlist defaults to List (`courtside.view.draft-shortlist`) because its rows carry
  Draft, Preview and Compare. A card click only previews that player in the hero, so a pick is
  never one stray click away. Draft and Recap cards show the session-snapshot OVR from
  `PlayerView`, not `CandidateView.tier` (the value-tier number).
- Recap: the "revealed in order" grid is static. It plays only when the user presses "Reveal in
  pick order", never under reduced motion, and a second press restarts it. This is the spec's
  "nothing animates on load" anti-goal. Final rosters default to Cards (one hand per manager) and
  keep the table as List.
- New game pieces skip the Overview's `rise-in` entrance animation, for the same reason.

## DEC-41 — 2026-12-05 — Game UI phase 4a: NBA OVR and the research pages
Every NBA player now has an NBA OVR and tier, and the player profile, Compare, Rankings, Explorer,
Teams, Matchups and Shooting use the shared game components. Plan:
`docs/superpowers/plans/2026-12-05-courtside-game-ui-phase4a.md`. Rulings:
- NBA OVR is served by one endpoint, `GET /api/ratings/nba` (`app/analytics/rating.py`), and the
  frontend joins it to rows by `player_id` with one cached query. No existing analytics route or
  response changed. It is the Balanced lens percentile for the current regular season (at least 10
  games and 100 minutes), mapped linearly to 40–99, cached per namespace and data refresh.
- Unrated players show "—" with a reason: "not enough games", "missing components", or "not in the
  current season" (the player has no current regular-season row, e.g. retired). Never 40.
- Phase 4 is split: 4a is this plan; Scouting & film and the "system menu" restyle of Data &
  methods and Fantasy data health are 4b, with their own plan. 4a adds only the "Ratings (OVR)"
  method section to Data & methods.
- Teams: the spec's "team banner" is the existing `TeamHeader`, unchanged. Lineups and on/off stay
  tables, not scoreboards: their rows are not paired with opponents, and a one-sided scoreboard
  would mislead.
- Matchups: no "opposing bars". The pair's numbers are one player's possessions against the other,
  not two comparable stat lines, so the season table stays under the VS header.
- Shooting: the court is unchanged. It is already themed and its zones are already coloured by FG%
  against the league.
- Explorer: Plotly hover cannot render React, so the "hover shows the card" behaviour lives in the
  selection strip. While a player is selected, the strip's card follows the hovered marker or table
  row; with nothing selected the strip keeps its hint, so no tall card pops in and out under the
  chart.
- Rankings keeps its sortable table with an OVR tier column rather than becoming the 4-column
  `Leaderboard`: the table carries every lens component, a contribution panel per row and CSV
  export, which the leaderboard cannot. No movement arrows (no previous ranking is stored).

## DEC-42 — 2026-12-07 — OVR trends (NBA OVR and Fantasy OVR over a season)
Both ratings now have a season history for watching (not for decisions): Movers, a chart over time
and a full table with rank overall and at a position. Spec:
`docs/superpowers/specs/2026-12-07-ovr-trends-design.md`; plan:
`docs/superpowers/plans/2026-12-07-ovr-trends.md`. Rulings:
- History is rebuilt, not stored: every point is recomputed from the stored game logs cut at that
  date (approach B). A late refresh back-fills every day; changed settings recompute all history.
- NBA trend (`app/analytics/rating_trend.py`, `GET /api/trends/nba?season=`) is the NBA OVR rule with
  net rating replaced by plus/minus per minute, which game logs carry. It is labelled "Trend OVR —
  uses plus/minus in place of net rating" and can differ by a few points from card NBA OVR. Positions
  are the listed G/F/C (a G-F counts in both). Scoring is vectorised (`composite_scores`, tested equal
  to `compute_composite`) so a full season builds in about a second.
- Fantasy trend (`app/season/trends.py`, `GET /api/sessions/{id}/season/trends`) runs the same
  pipeline as the cards (minutes overrides and blend, then the DEC-37 rate blend) per date; the
  latest point equals the card and the first point is preseason (no overrides), equal to "since
  preseason". Positions are ESPN eligibility PG/SG/SF/PF/C.
- The demo league's trend uses synthetic game logs generated in memory (`app/demo/game_logs.py`),
  never the stored real logs. They feed only the Trends endpoint, so demo cards elsewhere still show
  preseason values.
- The shared board, chart and trend logic live in `src/components/game` (`TrendsBoard`,
  `TrendChart`, `trends.ts`) so the copilot imports only shared game modules (DEC-31). Research
  mounts it at `/trends` and in a profile panel; fantasy at `#/trends`.
- 2026-27 NBA data was loaded with the existing ingestion CLI (server-side).

## DEC-43 — 2026-12-07 — Game UI phase 4b: Scouting & film, Data pages
The last pages of the game-mode spec (`docs/superpowers/specs/2026-12-04-courtside-game-ui-design.md`);
plan `docs/superpowers/plans/2026-12-07-courtside-game-ui-phase4b.md`.
- Scouting: a shortlist opens as a card binder (full NBA cards with rank, score, eligibility, pin and
  remove; List keeps the old rows). Reports open with the players' mini cards on top. The shortlist
  drawer beside the candidates stays a compact list (it is the working tool).
- Shortlist API responses add `full_name`, `team_abbreviation` and `position` per entry, read from the
  active namespace's `players` table at request time (null when unknown). Stored shortlists are unchanged;
  no route or envelope changed.
- Games: each game a scoreboard tile (List keeps the table); a game page leads with a jumbotron.
  Play-by-play is a ticker-styled feed (`EventFeed`); "Table view" (`?table=1`) keeps the table.
- Evidence: footage sits in a film-room frame (`FilmFrame`, dark in both themes; it re-declares the
  dark ink/surface tokens so Tailwind content inside stays readable) with a replay HUD (`ReplayHud`)
  naming the segment class at the playhead in words. Timeline colours use the `--c-*` tokens.
- Data & methods and Fantasy data health use a plain system menu (`SystemMenu`, `SystemRows`): a
  numbered section menu with ▸ and `aria-current`, key/value rows instead of stat tiles, no cards.
  In the hash-routed copilot the menu scrolls (`onJump`) instead of following `#id`.
- Fantasy `base.css` `a` now excludes `gx-` classes like the other element rules (DEC-31 note).
- Tables are never removed: every table is one toggle away (List view or Table view).

## DEC-44 — 2026-12-10 — NBA OVR follows the season a page shows
Supersedes the "current regular season" part of DEC-41. `GET /api/ratings/nba?season=` rates any
regular season (cached per season), and every view that shows one season asks for that season:
player profile, Rankings, Explorer (cards and tier colours), Teams roster hand, Shooting card,
Scouting shortlist binder and report cards, and Compare (its season picker). Matchups
(multi-season) and Data & methods keep the default, the current regular season. A player with no row in the rated season reads
"no <season> regular season". The Explorer's "tier colours are another season" note is gone
because the mismatch can no longer happen.
