export type HudMode = 'live' | 'replay' | 'unknown' | 'non_game' | null

/** The HUD mode for a segment class; anything the HUD has no words for counts as no segment. */
export function hudModeOf(classification: string | null | undefined): HudMode {
  return classification && Object.hasOwn(MODE_TEXT, classification) ? (classification as Exclude<HudMode, null>) : null
}

export const MODE_TEXT: Record<Exclude<HudMode, null>, string> = { live: 'LIVE', replay: 'REPLAY', unknown: 'UNKNOWN', non_game: 'NON-GAME' }
