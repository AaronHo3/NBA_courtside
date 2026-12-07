import { expect, test, type Page } from '@playwright/test'

// Fantasy Trends on a completed demo draft: the demo league rebuilds Fantasy OVR from synthetic game
// logs generated in memory, so no network and no stored logs are needed.

async function completeDraft(page: Page, sessionId: string) {
  const health = await (await page.request.get('/api/fantasy/health')).json()
  const players = await (await page.request.get(`/api/fantasy/snapshots/${health.default_snapshot_id}/players?limit=200`)).json()
  const state = await (await page.request.get(`/api/fantasy/sessions/${sessionId}/state`)).json()
  const items = state.schedule.map((p: { overall: number; manager_id: string }, i: number) => ({
    type: 'pick_committed',
    payload: { overall: p.overall, manager_id: p.manager_id, player_id: players[i].player_id },
    idempotency_key: `e2e-trend-pick-${p.overall}`,
  }))
  const res = await page.request.post(`/api/fantasy/sessions/${sessionId}/events/batch`, { data: { items, source: 'import' } })
  expect(res.ok()).toBeTruthy()
}

test('demo league Trends shows the board', async ({ page }) => {
  await page.goto('/fantasy')
  await page.getByTestId('setup-confirm-format').check()
  await page.getByTestId('setup-create').click()
  await expect(page).toHaveURL(/\?session=[a-z0-9]+#\/draft/)
  const sessionId = new URL(page.url()).searchParams.get('session') ?? ''
  await completeDraft(page, sessionId)
  // the draft was completed through the API behind the UI: reload so the store reads the finished state
  await page.goto(`/fantasy?session=${sessionId}#/trends`)
  await page.reload()
  await expect(page.getByText(/Demo league: synthetic game logs/)).toBeVisible({ timeout: 20_000 })
  await expect(page.getByRole('list', { name: 'Risers' })).toBeVisible()
  await expect(page.locator('svg.gx-trend-chart path.gx-trend-line')).toHaveCount(1)
  await expect(page.getByRole('columnheader', { name: 'Fantasy OVR' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'PG' })).toBeVisible()
})
