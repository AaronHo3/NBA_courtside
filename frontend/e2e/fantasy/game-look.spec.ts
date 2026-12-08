import { expect, test, type Page } from '@playwright/test'

// Cascade guard for the shared game components (src/components/game, `gx-` classes) inside
// `.fantasy-root`. Vitest runs without CSS, so only a real browser sees whether the prefixed fantasy
// element rules (`.fantasy-root button`, `p`, …) or rule order override the game look (DEC-31 note).
// Same data path as season.spec.ts: a completed demo draft, linked through the real link/apply, with
// the ESPN-derived reads (overview pairings, results) and the brief mocked at the network layer.

const LEAGUE_ID = 1000000001

/** Records the schedule's picks [from, to) with the snapshot's players in order; returns the new state. */
async function recordPicks(page: Page, sessionId: string, from: number, to?: number) {
  const health = await (await page.request.get('/api/fantasy/health')).json()
  const players = await (await page.request.get(`/api/fantasy/snapshots/${health.default_snapshot_id}/players?limit=200`)).json()
  const state = await (await page.request.get(`/api/fantasy/sessions/${sessionId}/state`)).json()
  const slots: { overall: number; manager_id: string }[] = state.schedule.slice(from, to)
  const items = slots.map((p, i) => ({
    type: 'pick_committed',
    payload: { overall: p.overall, manager_id: p.manager_id, player_id: players[from + i].player_id },
    idempotency_key: `e2e-pick-${p.overall}`,
  }))
  const res = await page.request.post(`/api/fantasy/sessions/${sessionId}/events/batch`, { data: { items, source: 'import' } })
  expect(res.ok()).toBeTruthy()
  return { state: await res.json(), players }
}

/** Computed style of the first match, read inside the page. */
async function styleOf(page: Page, selector: string, prop: string): Promise<string> {
  const el = page.locator(selector).first()
  await expect(el).toBeVisible()
  return el.evaluate((node, p) => getComputedStyle(node).getPropertyValue(p).trim(), prop)
}

test('game components keep their own look inside .fantasy-root', async ({ page }) => {
  page.on('dialog', (d) => void d.accept())
  await page.goto('/fantasy')
  await page.getByTestId('setup-confirm-format').check()
  await page.getByTestId('setup-create').click()
  await expect(page).toHaveURL(/\?session=[a-z0-9]+#\/draft/)
  const sessionId = new URL(page.url()).searchParams.get('session') ?? ''
  const root = '.fantasy-root'
  const size = page.viewportSize()!

  // --- draft (mid-draft: a finished draft shows the recap here): LED pick clock; team hands fit -------
  await recordPicks(page, sessionId, 0, 24)
  await page.reload()
  expect(await styleOf(page, `${root} [data-testid='top-overall']`, 'font-family')).toContain('IBM Plex Mono')
  for (const width of [1024, 1280]) {
    await page.setViewportSize({ width, height: size.height })
    await page.getByTestId('tab-teams').first().click()
    const hand = page.locator(`${root} .gx-hand`).first()
    await expect(hand).toBeVisible()
    expect(await hand.evaluate((n) => n.scrollWidth <= n.clientWidth && n.getBoundingClientRect().right <= window.innerWidth)).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  }
  await page.setViewportSize(size)

  const { state, players } = await recordPicks(page, sessionId, 24)
  expect(state.is_complete).toBe(true)
  const managers: { id: string; name: string }[] = state.league.managers
  const userId: string = state.league.user_manager_id
  const opponent = managers.find((m) => m.id !== userId)!
  const third = managers.find((m) => m.id !== userId && m.id !== opponent.id)!
  const fourth = managers.find((m) => ![userId, opponent.id, third.id].includes(m.id))

  // link through the real backend (no ESPN call on apply)
  const mapping = Object.fromEntries(managers.map((m, i) => [m.id, i + 1]))
  const applied = await page.request.post(`/api/fantasy/sessions/${sessionId}/espn/link/apply`, { data: { league_id: LEAGUE_ID, mapping } })
  expect(applied.ok()).toBeTruthy()

  const ids = { draft_revision: 1, strategy_revision: 0, league_revision: 1, last_seq: 1, snapshot_id: 'x', projection_version: 'v', seed: 1 }
  await page.route('**/api/fantasy/sessions/*/season/overview*', async (route) => {
    const real = await route.fetch()
    const body = await real.json()
    if (!real.ok() || !body.league_categories) {
      await route.fulfill({ response: real })
      return
    }
    const odds = (a: string, b: string) => ({
      period: 1, manager_a: a, manager_b: b, expected_a: 5.1, expected_b: 2.9, p_win_a: 0.7, p_tie: 0.1, p_win_b: 0.2,
      cat_p_a: Object.fromEntries(body.league_categories.map((c: { key: string }) => [c.key, 0.66])), modal_score: [5, 3], games_a: 30, games_b: 28, notes: [],
    })
    const userPair = { period: 1, home_manager_id: userId, away_manager_id: opponent.id, odds: odds(userId, opponent.id) }
    const other = fourth
      ? { period: 1, home_manager_id: third.id, away_manager_id: fourth.id, odds: odds(third.id, fourth.id) }
      : { period: 1, home_manager_id: third.id, away_manager_id: null, odds: null }
    await route.fulfill({ json: { ...body, linked: true, league_name: 'Mock Thieves', synced_at: '2026-10-19T04:00:00+00:00', current_period: 1, matchups: [userPair, other], user_matchup: userPair } })
  })
  await page.route('**/api/fantasy/sessions/*/season/results*', (route) =>
    route.fulfill({
      json: {
        ids,
        period: 1,
        results: [
          {
            period: 1,
            home: { manager_id: userId, values: { PTS: 400 }, results: { PTS: 'WIN' }, cats_won: 1 },
            away: { manager_id: opponent.id, values: { PTS: 380 }, results: { PTS: 'LOSS' }, cats_won: 0 },
            winner: 'UNDECIDED',
          },
        ],
        projected: [],
      },
    }),
  )
  // two players on different tiers: Pink Diamond (97) and Gold (62)
  const star = { ...players[0], ovr: 97, tier: 'Pink Diamond', ovr_preseason: 97 }
  const role = { ...players[1], ovr: 62, tier: 'Gold', ovr_preseason: 62 }
  await page.route('**/api/fantasy/sessions/*/season/brief*', (route) =>
    route.fulfill({
      json: {
        ids, date: '2026-10-21', period: 1, opponent_id: opponent.id, opponent: opponent.name, record: [1, 0, 0],
        categories: [{ key: 'PTS', label: 'Points', mine: 400, theirs: 380, leader: 'me', close: false }],
        playing_today: [star, role], slots: 10, injured: [], alerts: [], pickups: [{ add: { ...players[2], ovr: 70, tier: 'Emerald' }, drop: role, need_gain: 0.42 }],
        headline: 'Week 1: leading 1-0', lines: [],
      },
    }),
  )

  await page.goto(`/fantasy?session=${sessionId}#/season`)
  await page.reload()

  // --- player cards: gradient border, tier colours resolve per tier --------------------------------
  await page.getByTestId('season-tab-today').click()
  await expect(page.getByText('Week 1: leading 1-0')).toBeVisible()
  expect(await styleOf(page, `${root} .gx-card`, 'background-image')).toContain('gradient')
  const pink = await styleOf(page, `${root} .gx-card--tier-pink-diamond`, '--gx-card-a')
  const gold = await styleOf(page, `${root} .gx-card--tier-gold`, '--gx-card-a')
  expect(pink).not.toBe('')
  expect(gold).not.toBe('')
  expect(pink).not.toBe(gold)
  // hover lifts the card (translateY(--gx-lift)); the fantasy button rules must not flatten it
  const card = page.locator(`${root} .gx-card`).first()
  await card.hover()
  await expect.poll(() => card.evaluate((n) => new DOMMatrix(getComputedStyle(n).transform).m42)).toBeLessThan(0)

  // --- pickups: add, gain, drop side by side when the list is wide; stacked when the column is narrow -
  const tracks = async () => (await styleOf(page, `${root} .today-pickup`, 'grid-template-columns')).split(' ').length
  expect(await tracks()).toBe(3)
  // 520px leaves a ~454px list: three columns would squeeze the 180px cards (the old viewport breakpoint
  // was 480px, so 481–525px overflowed)
  await page.setViewportSize({ width: 520, height: size.height })
  await expect.poll(tracks).toBe(1)
  const pickup = page.locator(`${root} .today-pickup`).first()
  expect(await pickup.evaluate((n) => n.scrollWidth <= n.clientWidth)).toBe(true)
  await page.setViewportSize(size)

  // --- scoreboard tiles: the clickable head keeps its 3-column grid ---------------------------------
  await page.getByTestId('season-tab-matchups').click()
  expect(await styleOf(page, `${root} .gx-board--tile .gx-board-head`, 'display')).toBe('grid')
  expect(await styleOf(page, `${root} .gx-board--tile .gx-board-head`, 'min-height')).not.toBe('34px')

  // --- leaderboard: team names stay bold -----------------------------------------------------------
  await page.getByTestId('season-tab-power').click()
  expect(Number(await styleOf(page, `${root} .gx-lb__name`, 'font-weight'))).toBeGreaterThanOrEqual(600)

  // --- view toggle: game buttons, not fantasy buttons; the pressed one is filled ---------------------
  await page.getByTestId('season-tab-results').click()
  expect(await styleOf(page, `${root} .gx-toggle__btn`, 'min-height')).not.toBe('34px')
  const pressedBg = await styleOf(page, `${root} .gx-toggle__btn[aria-pressed='true']`, 'background-color')
  const idleBg = await styleOf(page, `${root} .gx-toggle__btn[aria-pressed='false']`, 'background-color')
  expect(pressedBg).not.toBe(idleBg)
  expect(pressedBg).not.toBe('rgba(0, 0, 0, 0)')

  // --- draft recap: team hands wrap as a row of mini cards; nothing animates until Reveal ------------
  await page.goto(`/fantasy?session=${sessionId}#/recap`)
  expect(await styleOf(page, `${root} .gx-hand`, 'display')).toBe('flex')
  expect(await styleOf(page, `${root} .gx-hand .gx-card--mini`, '--gx-card-a')).not.toBe('')
  const myRoster = `${root} [aria-label='My final roster'] > li`
  expect(await styleOf(page, myRoster, 'animation-name')).toBe('none')
  await page.getByRole('button', { name: 'Reveal in pick order' }).click()
  expect(await styleOf(page, myRoster, 'animation-name')).toBe('gx-reveal')

  await page.unrouteAll({ behavior: 'ignoreErrors' })
})

test('data health uses the system menu with its own link colours', async ({ page }) => {
  await page.goto('/fantasy#/health')
  const nav = page.getByRole('navigation', { name: 'On this page' })
  await expect(nav.locator('.gx-sys-link[aria-current="location"]')).toContainText('Status')
  expect(await styleOf(page, '.fantasy-root .gx-sys-list', 'font-family')).toContain('IBM Plex Mono')
  const [linkColour, tealColour] = await page.evaluate(() => {
    const root = document.querySelector('.fantasy-root')!
    const probe = document.createElement('span')
    probe.style.color = 'var(--teal)'
    root.appendChild(probe)
    const teal = getComputedStyle(probe).color
    probe.remove()
    const link = document.querySelector('.fantasy-root .gx-sys-link:not([aria-current])')!
    return [getComputedStyle(link).color, teal]
  })
  expect(linkColour).not.toBe(tealColour)
  await nav.getByRole('link', { name: /Snapshots/ }).click()
  await expect(page).toHaveURL(/#\/health/)
  await expect(nav.locator('.gx-sys-link[aria-current="location"]')).toContainText('Snapshots')
})
