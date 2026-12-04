import type { JSX } from 'react'

/**
 * Calm ranking table (spec: docs/superpowers/specs/2026-12-04-courtside-game-ui-design.md,
 * "Shared components" item 4). A real table: rank, name, one main number, movement. The user's row
 * is tinted and marked in text and `aria-current`, not by colour alone. Styles: ./game.css `gx-lb`.
 */

export interface LeaderRow {
  id: string
  rank: number
  name: string
  /** The main number, already formatted. */
  value: string
  /** Places moved since last period: positive up, negative down. */
  movement?: number
  mine?: boolean
}

export interface LeaderboardProps {
  rows: LeaderRow[]
  /** Column heading for the main number, e.g. "Cats". */
  valueLabel: string
  caption: string
  onSelect?: (id: string) => void
}

function Movement({ movement }: { movement?: number }): JSX.Element {
  if (!movement || !Number.isFinite(movement)) {
    return (
      <>
        <span aria-hidden="true">·</span>
        <span className="gx-sr">no change</span>
      </>
    )
  }
  const places = Math.abs(movement)
  const up = movement > 0
  return (
    <>
      <span aria-hidden="true" className={up ? 'gx-lead' : 'gx-trail'}>
        {up ? '▲' : '▼'}
        {places}
      </span>
      <span className="gx-sr">{`${up ? 'up' : 'down'} ${places}`}</span>
    </>
  )
}

export function Leaderboard({ rows, valueLabel, caption, onSelect }: LeaderboardProps): JSX.Element {
  return (
    <table className="gx-lb">
      <caption className="gx-sr">{caption}</caption>
      <thead>
        <tr>
          <th scope="col" className="gx-sr">Rank</th>
          <th scope="col" className="gx-sr">Team</th>
          <th scope="col" className="gx-sr">{valueLabel}</th>
          <th scope="col" className="gx-sr">Movement</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr
            key={row.id}
            className={row.mine ? 'gx-lb__row gx-lb__row--mine' : 'gx-lb__row'}
            aria-current={row.mine ? 'true' : undefined}
          >
            <td className="gx-lb__rank gx-digits">{row.rank}</td>
            <th scope="row" className="gx-lb__name">
              {onSelect ? (
                <button type="button" className="gx-lb__btn" onClick={() => onSelect(row.id)}>
                  {row.name}
                </button>
              ) : (
                row.name
              )}
              {row.mine && <span className="gx-sr"> (you)</span>}
            </th>
            <td className="gx-lb__value gx-digits">{row.value}</td>
            <td className="gx-lb__move gx-digits">
              <Movement movement={row.movement} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
