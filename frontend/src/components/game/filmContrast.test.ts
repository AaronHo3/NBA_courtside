import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { contrastRatio, composite, readThemeTokens } from '@/lib/contrast'

// The film frame is dark in both themes: inside it, every text/mark token must read on its dark
// surfaces even when the page is in the light theme (and the Tailwind aliases must follow).
const SRC = resolve(__dirname, '../..')
const indexCss = readFileSync(join(SRC, 'index.css'), 'utf8')
const gameCss = readFileSync(join(SRC, 'components/game/game.css'), 'utf8')

function filmBlock(): Record<string, string> {
  const start = gameCss.indexOf('.gx-film {')
  const body = gameCss.slice(gameCss.indexOf('{', start) + 1, gameCss.indexOf('}', start))
  const out: Record<string, string> = {}
  for (const m of body.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out[m[1]] = m[2].trim()
  return out
}

const TEXT = ['--c-ink', '--c-ink-2', '--c-ink-3', '--c-accent', '--c-pos', '--c-neg', '--c-amber']
const ALIASES = ['--ink', '--ink-2', '--ink-3', '--surface', '--raised', '--line', '--line-strong', '--accent', '--accent-soft', '--pos', '--neg', '--good', '--warning', '--critical', '--demo', '--focus']

describe.each(['dark', 'light'] as const)('film frame in the %s theme', (theme) => {
  const film = filmBlock()
  const t = { ...readThemeTokens(indexCss, theme), ...film }
  const resolveVar = (v: string): string => (v.startsWith('var(') ? resolveVar(t[v.slice(4, -1)]) : v)

  it.each(TEXT.flatMap((fg) => ['--c-surface', '--c-raised'].map((bg) => [fg, bg])))('%s on %s ≥ 4.5', (fg, bg) => {
    const back = resolveVar(t[bg])
    const front = resolveVar(t[fg])
    expect(contrastRatio(front.startsWith('rgba') ? composite(front, back) : front, back)).toBeGreaterThanOrEqual(4.5)
  })

  it.each(ALIASES)('redeclares the Tailwind alias %s', (alias) => {
    expect(film[alias], `${alias} declared inside .gx-film`).toBeDefined()
  })
})
