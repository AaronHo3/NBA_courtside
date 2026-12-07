import { expect, test, type APIRequestContext } from '@playwright/test'

type Rating = { player_id: number; ovr: number | null }

/** Rated players, best first, from the same endpoint the cards read. */
async function ratedIds(request: APIRequestContext): Promise<number[]> {
  const body = (await (await request.get('/api/analytics/ratings/nba')).json()) as { data: Rating[] }
  return body.data
    .filter((r) => r.ovr !== null)
    .sort((a, b) => (b.ovr ?? 0) - (a.ovr ?? 0))
    .map((r) => r.player_id)
}

test.describe('game look on the NBA research pages', () => {
  test('player profile leads with an NBA OVR card', async ({ page, request }) => {
    const [top] = await ratedIds(request)
    await page.goto(`/players/${top}`)
    const card = page.locator('.gx-card').first()
    await expect(card).toBeVisible()
    await expect(card).toHaveAttribute('aria-label', /NBA OVR \d+/)
    const bg = await card.evaluate((el) => getComputedStyle(el).backgroundImage)
    expect(bg).toContain('gradient')
  })

  test('rankings show a tier badge per row', async ({ page }) => {
    await page.goto('/rankings')
    const firstRow = page.locator('tbody tr[data-index]').first()
    await expect(firstRow).toBeVisible()
    await expect(firstRow.locator('.gx-tier')).toHaveCount(1)
  })

  test('compare shows the players as cards without overflow at 390px', async ({ page, request }) => {
    const [a, b] = await ratedIds(request)
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto(`/compare?ids=${a},${b}`)
    const list = page.getByRole('list', { name: 'Players in this comparison' })
    await expect(list.locator('.gx-card')).toHaveCount(2)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)
  })
})

test.describe('OVR trends', () => {
  test('the Trends page shows movers, the chart and the table', async ({ page }) => {
    await page.goto('/trends')
    await expect(page.getByText('Trend OVR — uses plus/minus in place of net rating')).toBeVisible()
    await expect(page.getByRole('list', { name: 'Risers' })).toBeVisible()
    await expect(page.getByRole('list', { name: 'Fallers' })).toBeVisible()
    await expect(page.locator('svg.gx-trend-chart path.gx-trend-line')).toHaveCount(1)
    await expect(page.locator('table.gx-trend-table tbody tr').first()).toBeVisible()
    await page.getByRole('group', { name: 'Position' }).getByRole('button', { name: 'C' }).click()
    await expect(page.getByRole('columnheader', { name: 'Rank at C' })).toBeVisible()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)
  })
})
