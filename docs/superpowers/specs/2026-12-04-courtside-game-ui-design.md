# Courtside "game mode" UI overhaul: design

Date: 2026-12-04. Status: draft for approval. Supersedes the *visual* direction of
`2026-10-24-courtside-redesign.md` (DEC-32); its information architecture, routes and features stay.

## Intent

Courtside works; it reads like a stats dashboard. The owner wants it to feel like a game when he opens
it: players as collectible cards with ratings, contests as scoreboards. It is used daily (often from
the installed Mac app) to check the fantasy week and make roster moves, so the game feel must never
cost speed or clarity. "Game-flavoured but calm", not an arcade.

Success: opening My league or Performers feels like a sports-game menu; every number and feature is
still there and as quick to read; the research pages share the same look.

## Goals

- One visual language across the whole app (NBA research, scouting and film, fantasy, data pages).
- Two signature components used everywhere: the **player card** and the **scoreboard**. Plus a
  **ticker** for alerts and a **leaderboard** for rankings.
- A player **rating (OVR 40–99) and tier** that mean the same on every page.

## Non-goals

- No feature, data, route or API behaviour changes beyond what the rating and the card need.
- No new animation system, sound, gamification (XP, badges, streaks) or social features.
- No mobile-specific redesign (layouts must not break on narrow widths; nothing more).

## Anti-goals (a failure even if it "works")

- Slower to scan: a 50-row free-agent list that only exists as a card grid; numbers that move,
  glow or flash without a reason; anything that auto-animates on load.
- Ratings that look authoritative but hide how they are made (the analytics side's rule is
  transparent methods; the fantasy side's is no hidden scoring).
- Breaking the light theme, keyboard use, or the fantasy CSS isolation (DEC-31).

## Look (decided with the owner: "option 1, calm with a little glow")

Reference mockups: `.superpowers/brainstorm/4332-1796358662/content/calm-components.html` (option 1)
and `directions.html` (direction C: scoreboards for contests, cards for players).

- Dark primary, same palette tokens (`--c-*` in `frontend/src/index.css`); light theme restyled to match.
- Numbers in a monospaced, tabular face (IBM Plex Mono is already loaded) so they read like LED
  digits; headings keep Barlow Semi Condensed.
- Amber accent with a **soft glow only on scoreboards** (score digits, week label). Nowhere else glows.
- Teal = you lead / better, coral = you trail / worse (unchanged rule); orange stays for actions.
- Motion is limited to: card lifts 2px on hover; a changed score digit fades in (≤200ms); the
  ticker scrolls slowly and pauses on hover/focus. `prefers-reduced-motion` turns all of it off.

## Shared components

All live in one place, `frontend/src/components/game/` (decided: plain, class-scoped CSS with a
`gx-` prefix in an unlayered stylesheet, so the same classes work in the Tailwind app and inside
`.fantasy-root`, whose reset is `@layer base` and loses to unlayered rules). React components there
must not use Tailwind classes, so the fantasy code may import them. The fantasy stylesheet rule
("do not import fantasy CSS elsewhere") is untouched: game CSS is not fantasy CSS.

1. **PlayerCard** (sizes: `full` ~180px wide, `mini` ~64px chip for hands/rosters, `row` for lists).
   Gradient border in the tier colour; OVR top-left; tier label; headshot (existing `Portrait` /
   ESPN headshot fallback to initials); name; team mark and positions; owner line (yours / team name /
   free agent / IR); three key stats chosen by the page; a "▲/▼ n since preseason" line where a
   preseason value exists. Click opens the page's existing player drawer or profile.
2. **Scoreboard**: two sides with big scores, a centre label (week, day k of 7, or a game status),
   category rows with each side's value, the leader in teal and the trailer in coral, and an optional
   "close" marker. Variants: `jumbotron` (one featured contest) and `tile` (many small ones).
3. **Ticker**: one strip of short items (kind label + text), slow scroll, pause on hover/focus,
   each item a link. Falls back to a static wrapped list with reduced motion.
4. **Leaderboard**: rank, name, main number, movement arrow, user's row highlighted; sortable where
   the current table is.
5. **ViewToggle**: Cards / List on every page that lists many players; the choice persists per page
   in localStorage. List view is the current table, restyled.

## Data behind the scoreboards (builder's call, after review)

- **The jumbotron score is ESPN's running category score as of the last sync** (the approved mockup
  shows "2 – 6" and per-category totals; the Today tab already serves them from `season/brief`).
  The simulated odds stay, as one line under the score ("projected: 89% to lose, 5.9–2.1") and in
  the existing detail. Before the week has stats, the board shows the projection instead, labelled
  "projected". Nothing refreshes on its own: the digit fade only plays when a sync or the
  existing auto-refresh setting changes the number.
- **Overview "today's games" tiles show the user's players playing today** (from `season/brief`),
  not NBA scores: no feed of live NBA scores exists and the browser may not fetch one.
- **NBA Rankings has no movement arrows** (no previous ranking is stored); the fantasy Power
  rankings keep theirs (stored per sync).

## Rating and tiers

- **Fantasy OVR** (fantasy pages): from the player's per-game value (sum of per-game category z,
  the Compare tab's "Value / game") on whichever snapshot the endpoint already ranks with: the
  in-season snapshot (DEC-34/37) on season screens, the session snapshot on Draft and Recap. Scale
  (builder's call, after review): players inside the standardization pool (`n_managers ×
  roster_size × POOL_FACTOR`, i.e. rosterable players) map by percentile within the pool to 60–99;
  everyone else maps by percentile among the rest to 40–59. So **Gold or better means "worth a
  roster spot in this league"**, and free agents still get a rating. Served on the existing
  `PlayerView` as `ovr`, `tier` and, on season screens only, `ovr_preseason` (the same scale on the
  session snapshot), which drives "▲/▼ since preseason"; draft screens omit that line.
- **NBA OVR** (research pages, builder's call): percentile on the existing "balanced" lens for the
  **current regular season** with its minimums (10 games, 100 minutes), mapped linearly to 40–99,
  computed once per season and data refresh and cached in the analytics service, and served on its
  player rows. Cards always show the current season's rating, whatever season a page's tables
  show. Players under the minimums are **unrated**: the card shows "—" and "not enough games".
- **Tiers by OVR** (both ratings): 95+ Pink Diamond, 90–94 Diamond, 85–89 Amethyst, 80–84 Ruby, 75–79 Sapphire,
  70–74 Emerald, 60–69 Gold, 50–59 Silver, below 50 Bronze. Same thresholds everywhere.
- Each card's rating has a tooltip/disclosure saying which rating it is and how it is made; the
  Data & methods page documents both. Where both ratings exist (a player profile), the card
  shows the page's rating and offers the other on a toggle.

## Page by page

Every page keeps its content and controls; this is how each is presented.

**Home: Overview**: the lobby: jumbotron of the user's live matchup, the ticker (alerts and
injuries), the starters as a hand of mini cards, today's NBA games as scoreboard tiles.

**NBA research**
- Explorer: plot points coloured by tier; hovering or focusing a point shows the full card.
- Compare (up to six): full cards side by side; each stat row highlights its leader.
- Shooting: the court drawn dark with zones lit cold→hot; the player's card beside it.
- Teams: a team banner; roster as a row of cards; lineups and on/off as scoreboards against opponents.
- Matchups: a "VS" layout: two cards facing each other, stat comparisons as opposing bars.
- Rankings: leaderboard with tier badges and movement.
- Player profile: the full card as the page hero, with the NBA/fantasy rating toggle.

**Scouting & film**
- Scouting: shortlists as a card binder (grid of cards); reports open with the card on top.
- Games: each game a scoreboard tile; play-by-play as a feed styled like the ticker.
- Evidence: dark film-room frames, timestamped markers styled as a replay HUD.

**Fantasy**
- Draft: recommendations as full cards; the board shows each team's hand of mini cards; the pick
  clock in LED digits.
- Recap: final roster as cards revealed in order (static grid with reduced motion); team profile as
  a stat sheet.
- My league: Matchups = jumbotron for the user's game plus tiles for the rest; Today = scoreboard
  header, ticker for alerts, pickups as cards; Power rankings = leaderboard; All players and Free
  agents = card grid with the List toggle; Compare = VS layout with need-weighted bars per
  category; Schedule = games per week as lit pips (●●●○); Punt finder = one card per plan with the
  week-win chance as a meter; Results / Track record = past scoreboards and a win/loss light strip.
- Performers: the squad's cards ranked by contribution; overperformers get an "▲ upgraded" tier
  glow on the border, underperformers a dimmed border; the existing charts stay below.
- Setup: same controls, restyled panels.

**Data & methods / Fantasy data health**: plain, readable "system menu" styling; no cards needed.

## Order of work (decided with the owner)

1. Foundation: tokens for the look, the `gx-` stylesheet, PlayerCard, Scoreboard, Ticker,
   Leaderboard, ViewToggle; the fantasy OVR/tier fields.
2. My league (Today, Matchups first, then the other tabs) and Performers.
3. Overview, then Draft and Recap.
4. NBA research pages with the NBA OVR, then Scouting & film, then Data pages.
Each step ships on its own (tests green, app usable) so the app is never half-restyled for long.

## Constraints

- Analytics invariants (`docs/analytics/ORIGINAL_CLAUDE.md`) and fantasy invariants
  (`docs/fantasy/ORIGINAL_CLAUDE.md`) unchanged; browser never contacts stats.nba.com; demo and real
  data never mix (cards must show the demo flag where the current UI does).
- Fantasy isolation (DEC-31): no Tailwind classes in `src/fantasy`; keep `@source not "./fantasy"`.
- Accessibility: cards are buttons/links with full accessible names (name, rating, tier); tier is
  never conveyed by colour alone (the label is always present); contrast ≥ 4.5:1 for text.
- Existing Vitest and Playwright suites keep passing; tests that assert table markup move to the
  List view or are updated alongside the change.
- README media and screenshots use the sanitized demo session only.

## Left to the builder

Exact tier colours and gradients (consistent with the palette and readable in both themes), card
stat choices per page, spacing, the ticker's speed, how the headshot is cropped, and component APIs.
