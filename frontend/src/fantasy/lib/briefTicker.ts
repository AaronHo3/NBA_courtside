import type { TickerItem } from '../../components/game/Ticker'
import type { AlertView, BriefResponse } from '../api/types'

const ALERT_KIND: Record<AlertView['kind'], string> = {
  injury: 'OUT',
  returned: 'BACK',
  status_return: 'CLEARED',
  minutes_up: 'MINUTES ▲',
}

/** The brief's alerts first, then injured players without an injury alert of their own, as one ticker. */
export function briefTickerItems(b: BriefResponse, open: (playerId: string) => void): TickerItem[] {
  const alerted = new Set(b.alerts.filter((a) => a.kind === 'injury').map((a) => a.player.player_id))
  const fromAlerts = b.alerts.map((a) => ({
    id: `${a.kind}-${a.player.player_id}`,
    kind: ALERT_KIND[a.kind],
    text: a.message,
    onSelect: () => open(a.player.player_id),
  }))
  const fromInjured = b.injured
    .filter((p) => !alerted.has(p.player_id))
    .map((p) => ({
      id: `injured-${p.player_id}`,
      kind: (p.injury_status ?? 'OUT').toUpperCase(),
      text: [p.name, p.team].filter(Boolean).join(' · '),
      onSelect: () => open(p.player_id),
    }))
  return [...fromAlerts, ...fromInjured]
}
