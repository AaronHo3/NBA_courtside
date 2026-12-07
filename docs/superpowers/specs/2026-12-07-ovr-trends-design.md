# OVR Trends — design

Date: 2026-12-07 · Status: draft for owner approval · Builds on DEC-39 (Fantasy OVR) and DEC-41 (NBA OVR).

## Intent

The owner wants to **watch** how players' ratings move over a season: who is rising, who is
dropping, and how each player compares with others at his position and with the whole league.
Both ratings are tracked: **NBA OVR** (research side) and **Fantasy OVR** (fantasy side).

In the owner's words, these are "just for looking at so I can watch trends". Pickup, trade and
start/sit decisions keep using the existing analysis (free agents, insights, performers). This is a
calm viewing feature, not a decision tool.

## Goals

1. A **Movers** list: biggest risers and fallers over a chosen window (last 7 days, last 30 days,
   season to date).
2. A **trend chart**: OVR over time for one player, or several to compare, with the rest of the
   player's position drawn faintly behind as context.
3. A **full table**: every player with current trend OVR, change over the window, rank overall and
   rank at his position. Sortable, filterable by position.
4. **Position rank in every Trends view** (Movers, table, chart tooltips, the profile trend chart),
   e.g. "4th of 62 F". Not added to existing cards. No separate position-based OVR.
5. Full **season-to-date history from day one**, with no gaps caused by how often the owner refreshes.

## Non-goals

- No alerts, notifications, badges or "pick him up" suggestions. No change to recommendations.
- No change to how NBA OVR or Fantasy OVR are defined or shown on cards today.
- No history across league-setting changes. History is recomputed under today's settings (see Approaches).
- No export, no sharing, no new ESPN calls.

## Anti-goals (would make this a failure even if it works)

- A trend line that jumps because the *method* changed rather than the player (e.g. mixing stored
  and rebuilt values).
- Demo and real data appearing on the same chart or list.
- A page that looks like a signal to act (red/green "BUY" styling). Teal/coral for signed change is fine (DEC-32).

## Approaches considered

- **A. Save a copy at every refresh, from now on.** Exact "what it said that day", but starts empty,
  has gaps whenever the owner doesn't refresh, and cannot show anything before today.
- **B. Rebuild any date's OVR from stored game logs on demand.** *Chosen by the owner.* Full season
  history immediately; a late refresh back-fills every day from game dates; every day is computed the
  same way. Cost: past values follow today's rules and data (changed league settings or projections
  recompute all of history), and computation must be cached.
- **C. Rebuild once, then save copies going forward.** Rejected: the two halves are computed
  differently and a projection or settings change shows up as a false jump at the seam.

## How it works (decided)

### Dates

A trend point exists for each **date on which at least one game in the source logs was played**,
from the season's first game date to the latest game date in the stored logs. OVR as of date *d* uses
only games with `game_date <= d`. Days without games carry no point (the chart connects points by
date on a real time axis). Windows ("last 7 days", etc.) are measured back from the latest game date,
not from today's clock.

### NBA OVR trend (analytics service)

- Source: `player_game_logs` (regular season) for the selected season. The Balanced lens components
  are recomputed from summed game-log totals up to *d*:
  points, assists, rebounds, steals, blocks, turnovers per game; TS% from summed PTS, FGA, FTA
  (fraction, not percent).
- **Net rating is not in game logs.** The trend uses **plus/minus per minute** (summed `plus_minus`
  ÷ summed `min`) in its place, with the same weight (1.0) and direction. Everything else is the
  existing NBA OVR rule: per-game rate mode, percentile per component, weighted composite, eligibility
  10 GP and 100 minutes **as of d**, linear 40–99, ties `method="min"`, same tier floors.
- Consequence, shown in the UI: the NBA trend value can differ by a few points from the NBA OVR on
  cards (which uses real net rating from `player_season`). Label: "Trend OVR — uses plus/minus in place
  of net rating". Trend views use the trend value consistently, including for the latest date.
- Early season: nobody is eligible until players reach 10 games, so the NBA lines start around the
  third or fourth week. Before eligibility a player has no point (not a 40).
- *(my call)* While players keep reaching 10 games the eligible pool grows, which nudges everyone's
  percentile without any change in their play. This is shown, not hidden: the Trends help text says
  early-season moves partly reflect the pool filling up.
- *(my call)* NBA has no preseason point. A player's change over a window is his last value minus his
  value at the window's start date; "season to date" starts from his first eligible date.
- **Season picker**, defaulting to the latest season with game logs. Past seasons work too (logs go
  back to 1996-97), which also means 2025-26 is viewable in full before 2026-27 data is loaded.
- Position groups use the NBA listed position from `players.position`: **G, F, C**. Combined listings
  count in each group (G-F is in G and F; F-C in F and C). Players with no listed position appear only
  in the "All" view.
- Must respect analytics invariants: demo namespace and real namespace never mix; rows carry
  `source` (`derived:balanced-lens-trend` or `demo`) and `fetched_at` (latest `fetched_at` of the logs used);
  the browser never contacts stats.nba.com.

### Fantasy OVR trend (fantasy service)

- Per league/session, because Fantasy OVR depends on the league's team count and roster size.
- OVR as of *d* = the **same pipeline that produces today's in-season Fantasy OVR**
  (`season/service.py::in_season`), run with the stored game logs cut at `game_date <= d`: preseason
  projection snapshot → `adjust_minutes` (overrides + recent-minutes blend) → `blend_rates` (DEC-37) →
  `ratings()` (pool 60–99, rest 40–59), scored in the league's categories. The latest date's trend
  value must equal the card value (test this).
- *(my call)* Trends follow the league's strategy exactly as cards do: when `in_season_minutes` is
  off, lines are flat apart from overrides. Flipping it recomputes all history (consistent with approach B).
- Manual minutes overrides currently set are applied to every date (they are not time-stamped today).
  Noted in the UI help text.
- *(my call)* The first point is the **preseason** value computed exactly as cards compute
  `ovr_preseason` today: `ratings()` on the raw session snapshot, with no overrides. So "season to
  date" change equals the existing "since preseason" line on cards (test this). A player with a
  minutes override therefore shows a step on his first game date; that step is real (it is the override).
- Position groups use **ESPN eligibility**: PG, SG, SF, PF, C (G/F/UTIL slots are not positions).
  Multi-eligible players count in each group they qualify for.
- *(my call)* Position rank counts every rated player in the session snapshot at that position
  (pool and non-pool alike). ESPN placeholder players (`espn:<id>`, not in the snapshot) have no
  rating and do not appear in trends.
- Fantasy invariants hold: FG%/FT% from summed makes and attempts, turnovers lower is better,
  pure engine functions, no network or LLM on request paths.

### Refreshing data

- No new automatic refresh. Trends extend whenever the existing refreshes run: fantasy
  "Refresh game logs" (button or CLI), and NBA `make -C services/analytics ingest SEASONS="2026-27"`.
- **Part of this work:** load 2026-27 NBA game logs, player_season and players data so the research
  side has a current season to trend. The ingest runs server-side through the existing CLI and is run
  by the builder as a separate, explicit step (it calls stats.nba.com from the server, never the browser).
- *(my call)* Side effect, intended: once 2026-27 `player_season` loads, every research card's NBA OVR
  moves to 2026-27 (DEC-41 uses the latest regular season). By early December most rotation players
  have 10+ games, so few cards read "not enough games".

### Caching

Computed series are cached keyed by **every** input that changes the values (analytics: namespace +
logs `fetched_at` + season; fantasy: snapshot id + logs `fetched_at` + league size and categories +
overrides hash + `in_season_minutes` + blend configs). Cache may live in memory
and/or a git-ignored file under the existing data directories (never committed). Target: after the
first computation, the trends page responds in well under a second; the first computation for a full
season should take no more than a few seconds and the UI shows a skeleton while it runs.

### Where it appears (my call)

- **Research:** a new nav item "Trends" under *NBA research* (`/trends`), holding Movers, the table
  and the chart for NBA OVR. The player profile gains a small trend chart for that player.
- **Fantasy:** a new "Trends" item under *Fantasy* (`#/trends`, after draft), holding the same three
  views for Fantasy OVR in the active league.
- Shared look: the Movers list, table and chart are game-look components in
  `frontend/src/components/game` (no Tailwind there, `gx-` rules in `game.css`), mounted by both sides
  so the two pages read as one feature. Fantasy pages keep DEC-31 isolation.

Rough sketch of each Trends page:

```
Trends · NBA OVR (trend)         Season [2026-27 ▾]   Position [All · G · F · C]
┌ Risers ── last 7 days ▾ ─────┐ ┌ Fallers ────────────────────┐
│ ▲ +6  J. Doe   F  78 Sapph.  │ │ ▼ −5  A. Roe   G  71 Emer.  │
│ ▲ +5  …                      │ │ ▼ −4  …                     │
└──────────────────────────────┘ └─────────────────────────────┘
[ chart: OVR over time, selected players bold, rest of position faint ]
[ table: Player · Pos · OVR · Δ window · Rank all · Rank at pos   (sortable) ]
```

Selecting a player in Movers or the table adds him to the chart (up to six, matching Compare).

## Constraints

- Repo rules: `make test` before committing; never commit `data/analytics/`, `data/fantasy/nba/`,
  `data/fantasy/sessions/`, `exports/`, `.env`; browser calls only `/api/analytics/*` and
  `/api/fantasy/*`; existing response envelopes (`ok(rows, meta)` on analytics).
- Nothing animates on first render. Dark theme primary; teal/coral for signed differences.
- Public media and screenshots use the sanitized demo session, never the private league.

## Left to the builder

- Exact endpoint paths and payload shapes, within the envelopes above.
- Chart library usage (the app already uses Plotly in the Explorer).
- How the per-date recomputation is made fast (cumulative sums per player are the obvious route).
- Empty, loading and error states, following existing patterns.
- Demo data: the demo namespace and demo fantasy session should produce plausible trends so tests,
  e2e and README media work without real data.
- *(my call)* Fantasy game logs are stored per season, not per session, so the demo session must not
  read the real live logs: it gets its own synthetic, `source='demo'` logs generated alongside the
  existing fantasy demo data, and CI/e2e use those.
