// Screenshots of named routes for visual review (redesign work).
//
//   node scripts/shots.mjs --session demo9fc7b974 --out /tmp/shots [--w 1440 --h 900] [--theme light] [--full] name=/path name2=/fantasy#/draft
//
// Fantasy paths get `?session=<id>` added. Only the given (sanitized) session is listed, and any
// non-GET request to the fantasy service is dropped, so nothing is saved.
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const argv = process.argv.slice(2)
const opts = {}
const pages = []
for (let i = 0; i < argv.length; i += 1) {
  const a = argv[i]
  if (a.startsWith('--')) {
    const next = argv[i + 1]
    if (next === undefined || next.startsWith('--') || next.includes('=')) opts[a.slice(2)] = true
    else { opts[a.slice(2)] = next; i += 1 }
  } else {
    const at = a.indexOf('=')
    pages.push([a.slice(0, at), a.slice(at + 1)])
  }
}
const BASE = opts.base ?? 'http://127.0.0.1:5173'
const SESSION = opts.session
const OUT = resolve(opts.out ?? 'shots')
const W = Number(opts.w ?? 1440)
const H = Number(opts.h ?? 900)
const theme = opts.theme === 'light' ? 'light' : 'dark'
mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch()
const context = await browser.newContext({ viewport: { width: W, height: H }, colorScheme: theme, deviceScaleFactor: Number(opts.scale ?? 1) })
await context.addInitScript(([sid, th]) => {
  try {
    if (sid) window.localStorage.setItem('copilot.session', sid)
    window.localStorage.setItem('theme', th)
    document.documentElement.dataset.theme = th
  } catch {
    /* storage blocked */
  }
}, [SESSION ?? '', theme])
const page = await context.newPage()
if (SESSION) {
  await page.route((u) => new URL(u.href).pathname === '/api/fantasy/sessions', async (r) => {
    if (r.request().method() !== 'GET') return r.fallback()
    const res = await r.fetch()
    const rows = await res.json()
    await r.fulfill({ response: res, json: rows.filter((s) => s.id === SESSION) })
  })
}
// Read-only computations that happen to be POSTs (no event is recorded): recommendations, compare, punt advice.
const READ_POSTS = /\/sessions\/[^/]+\/(recommend\/fast|recommend\/refine|compare|punt-advisor)$/
if (!opts.write) await page.route('**/api/fantasy/**', (r) => {
  const req = r.request()
  if (req.method() === 'GET' || (req.method() === 'POST' && READ_POSTS.test(new URL(req.url()).pathname))) return r.fallback()
  return r.abort()
})
const errors = []
page.on('pageerror', (e) => errors.push(String(e).split('\n')[0]))

for (const [name, path] of pages) {
  const url = path.startsWith('/fantasy') && SESSION ? path.replace('/fantasy', `/fantasy?session=${SESSION}`) : path
  await page.goto(BASE + url, { waitUntil: 'load', timeout: 60_000 })
  await page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => {})
  await page.waitForTimeout(Number(opts.wait ?? 1200))
  // Lazy images below the fold: load them all (eager) and wait, so full-page shots show real portraits.
  await page.evaluate(async () => {
    const imgs = [...document.images]
    imgs.forEach((i) => { i.loading = 'eager' })
    await Promise.all(imgs.map((i) => (i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; setTimeout(r, 8000) }))))
  })
  await page.waitForTimeout(300)
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: Boolean(opts.full) })
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  console.log(`${name}${overflow > 1 ? `  (horizontal overflow ${overflow}px)` : ''}`)
}
await browser.close()
if (errors.length) console.log('page errors:', [...new Set(errors)].join(' | '))
