/**
 * NBA team ids by tricode, for the logo watermark on player cards. The ids are the stats.nba.com
 * team ids stored by the analytics service (GET /api/analytics/teams); ESPN's short codes are aliased.
 */
const TEAM_IDS: Record<string, number> = {
  ATL: 1610612737, BOS: 1610612738, BKN: 1610612751, CHA: 1610612766, CHI: 1610612741,
  CLE: 1610612739, DAL: 1610612742, DEN: 1610612743, DET: 1610612765, GSW: 1610612744,
  HOU: 1610612745, IND: 1610612754, LAC: 1610612746, LAL: 1610612747, MEM: 1610612763,
  MIA: 1610612748, MIL: 1610612749, MIN: 1610612750, NOP: 1610612740, NYK: 1610612752,
  OKC: 1610612760, ORL: 1610612753, PHI: 1610612755, PHX: 1610612756, POR: 1610612757,
  SAC: 1610612758, SAS: 1610612759, TOR: 1610612761, UTA: 1610612762, WAS: 1610612764,
}

const ALIASES: Record<string, string> = { GS: 'GSW', NO: 'NOP', NY: 'NYK', SA: 'SAS', UTAH: 'UTA', WSH: 'WAS', PHO: 'PHX', BRK: 'BKN', CHO: 'CHA' }

export function teamIdFor(tricode: string | null | undefined): number | null {
  if (!tricode) return null
  const code = tricode.toUpperCase()
  return TEAM_IDS[ALIASES[code] ?? code] ?? null
}

/** NBA's public logo for a tricode, or null for free agents, unknown codes and fantasy teams. */
export function teamLogoFor(tricode: string | null | undefined): string | null {
  const id = teamIdFor(tricode)
  return id ? `https://cdn.nba.com/logos/nba/${id}/primary/L/logo.svg` : null
}

/** The NBA CDN's large transparent cutout for a small headshot URL from the same CDN; other URLs pass through. */
export function largeHeadshot(src: string | null | undefined): string | null {
  if (!src) return null
  return src.replace('/260x190/', '/1040x760/')
}
