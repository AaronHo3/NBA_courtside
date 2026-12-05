import { TIER_COLOURS, TIER_NAMES, tierFor, tierPlotColours, tierSlug } from './tiers'

describe('tierFor', () => {
  it('mirrors the service tier boundaries', () => {
    expect(tierFor(95)).toBe('Pink Diamond')
    expect(tierFor(94)).toBe('Diamond')
    expect(tierFor(90)).toBe('Diamond')
    expect(tierFor(89)).toBe('Amethyst')
    expect(tierFor(85)).toBe('Amethyst')
    expect(tierFor(84)).toBe('Ruby')
    expect(tierFor(80)).toBe('Ruby')
    expect(tierFor(79)).toBe('Sapphire')
    expect(tierFor(75)).toBe('Sapphire')
    expect(tierFor(74)).toBe('Emerald')
    expect(tierFor(70)).toBe('Emerald')
    expect(tierFor(69)).toBe('Gold')
    expect(tierFor(60)).toBe('Gold')
    expect(tierFor(59)).toBe('Silver')
    expect(tierFor(50)).toBe('Silver')
    expect(tierFor(49)).toBe('Bronze')
    expect(tierFor(40)).toBe('Bronze')
  })

  it('returns null when there is no rating', () => {
    expect(tierFor(null)).toBeNull()
    expect(tierFor(undefined)).toBeNull()
    expect(tierFor(Number.NaN)).toBeNull()
  })
})

describe('tierSlug', () => {
  it('kebab-cases tier names', () => {
    expect(tierSlug('Pink Diamond')).toBe('pink-diamond')
    expect(tierSlug('Gold')).toBe('gold')
  })

  it('uses unrated for null', () => {
    expect(tierSlug(null)).toBe('unrated')
  })

  it('gives every tier a distinct slug', () => {
    expect(new Set(TIER_NAMES.map(tierSlug)).size).toBe(9)
  })
})

describe('TIER_COLOURS', () => {
  it('has a plot colour for every tier and unrated', () => {
    expect(Object.keys(TIER_COLOURS)).toEqual([...TIER_NAMES, 'Unrated'])
    for (const c of Object.values(TIER_COLOURS)) expect(c).toMatch(/^#[0-9a-f]{6}$/)
  })
})

describe('tierPlotColours', () => {
  it('reads the current theme tier outline and a visible unrated colour', () => {
    const root = document.documentElement.style
    root.setProperty('--gx-tier-diamond-a', '#5fb8d6')
    root.setProperty('--gx-tier-unrated-ink', '#6b665e')
    const colours = tierPlotColours()
    expect(colours.Diamond).toBe('#5fb8d6')
    expect(colours.Unrated).toBe('#6b665e')
    expect(colours.Gold).toBe(TIER_COLOURS.Gold)
    root.removeProperty('--gx-tier-diamond-a')
    root.removeProperty('--gx-tier-unrated-ink')
  })
})
