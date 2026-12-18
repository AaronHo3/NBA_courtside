# Redesign v3: visual QA record

Branch `redesign/v3`. Target: the broadcast / game-menu look of the two primary mockups (Draft Room,
Overview), applied across every page. Calculations, APIs, scoring settings and stored data are
unchanged. The only files touched are under `frontend/`.

## How it was checked

- **Sizes and themes.** Every route below was rendered at 1440×900, 1280×800, 820×1180 and 390×844,
  in dark and light, using `frontend/scripts/shots.mjs` against the sanitized demo session. Fantasy
  writes were blocked; only read-only POSTs were allowed.
- **Sideways scroll.** Horizontal overflow was measured on every capture.
  - Found and fixed: Shooting (tablet and phone), Profile (phone tabs), and Trends (phone, NBA and
    fantasy). Trends already overflowed on `main`.
  - After the fixes: no route scrolls sideways at any of the four sizes.
- **Unit tests.** 793/793 pass. The analytics suite passes 588 and fantasy 317 (`make -k test`).
- **Analytics e2e.** `npx playwright test` against `make dev`: 31/31 pass.
- **Fantasy e2e.** `make e2e-fantasy` uses its own API and temporary data: 15 pass.
  - Two tests skip by design: they need a synced season session.
  - That suite includes "recommendation and draft action in the first screen at 1280×800".
- **Static checks.** `tsc -b` is clean. The frontend lint passes with 32 warnings, all of them already
  on `main`. The build succeeds.
- **Backend lint.** `ruff` reports 2 errors in `services/fantasy`, in `app/sources/espn_league.py:185`
  and `tests/test_api_season.py:949`. Both already exist on `main`; this branch does not touch
  `services/`.

## Views

| # | View | Result |
|---|------|--------|
| 01 | Overview | Broadcast matchup board, season outlook, Watch strip, roster cards/list toggle |
| 02 | Explorer | Noun title + kicker; sticky player inspector with full card |
| 03 | Player profile | Broadcast banner: big OVR box and tier, hero card, team-colour field |
| 04 | Player shooting tab | Unchanged; inherits Panel and type tokens |
| 05 | Compare | Wide versus cards in an auto-fill grid, equal heights; light theme checked |
| 06 | Shooting | "Shot chart" with a shooter strip (OVR, FG%, 3P%, FGA from the zone rows) |
| 07 | Teams | Noun title + kicker |
| 08 | Matchups | Noun title + kicker |
| 09 | Rankings | Noun title + kicker; top-3 podium of wide cards with lens score |
| 10 | Trends | Noun title + kicker; table scrolls on phones |
| 11 | Scouting | Kicker added |
| 12 | Games | Shield scoreboard tiles (milestone 1 tokens) |
| 13 | Game detail | Inherits tokens; checked at all sizes |
| 14 | Evidence | Inherits tokens; checked at all sizes |
| 15 | Fantasy draft | Draft Room header, pick order, hero recommendation; stays side by side at 1280 |
| 16 | Recap | Card roster; display type |
| 17–26 | My league tabs | Page title follows the tab; broadcast matchup headlines; display chart titles |
| 21 | Free agents | Taller rows, swap preview pinned right with cutout faces and a big net Δ |
| 27 | Performers | Display stat numbers; spotlight cards with cutout portraits |
| 28 | Fantasy trends | Shared trends board; phone table scrolls |
| 29 | Setup | Inherits fantasy v3 type |
| 30 | Data & methods | Kept plain by design |
| 31 | Fantasy data health | Kept plain by design |

## Edge states

- **Active draft.** Checked with the isolated demo draft session (Portfolio demo draft, 5 picks, on
  the clock). Completed drafts open the recap.
- **Eight and nine categories.**
  - Eight: the demo league.
  - Nine: a Scoreboard unit test checks that each of nine categories gets its own column, in order,
    and that turnovers lead on the lower side.
- **Ties and bye weeks.** Covered by the Scoreboard and Overview unit tests.
- **Missing photos.** Portraits try the NBA CDN, then ESPN, then fall back to initials at the same
  size, so a missing photo causes no layout shift. In headless capture, `cdn.nba.com` refuses the
  browser (HTTP/2 protocol error), so NBA-page screenshots show the initials fallback. ESPN photos
  load normally.
- **Long names.** Wide and hero cards wrap names to two lines, and the shot-chart strip truncates.

## Before / after

`docs/media/redesign-v3/before` (main at `70d3df1`) and `docs/media/redesign-v3/after`: 12 pairs at
1440×900, dark, captured from the same sanitized demo data. The images are kept locally and not committed (about 6 MB).
