import { useId, useState, type JSX } from 'react'

/**
 * Scoreboard for a contest (spec: docs/superpowers/specs/2026-12-04-courtside-game-ui-design.md,
 * "Shared components" item 2). `jumbotron` for one featured contest, `tile` for many small ones.
 * Styles live in ./game.css under `gx-board`; no Tailwind here, so fantasy code can import it.
 * The amber glow (`gx-glow`) is used only here: on the two scores and the centre label.
 */

export interface BoardSide {
  label: string
  /** null shows the name with no score digit (e.g. the user's side in a bye week). */
  score: number | string | null
}

export interface BoardRow {
  key: string
  label: string
  left: string
  right: string
  leader: 'left' | 'right' | 'tie' | null
  close?: boolean
}

export interface ScoreboardProps {
  variant?: 'jumbotron' | 'tile'
  /** `right: null` means a bye week. */
  left: BoardSide
  right: BoardSide | null
  /** "WEEK 7", or a game status */
  center: string
  /** "day 4 / 7" or "projected" */
  centerSub?: string
  rows?: BoardRow[]
  /** e.g. "projected: 89% to lose, 5.9–2.1" */
  footer?: string
  /** Which side is the user's. */
  highlight?: 'left' | 'right' | null
  onOpen?: () => void
}

type Side = 'left' | 'right'

function toNumber(score: number | string | null): number | null {
  if (score === null) return null
  if (typeof score === 'number') return Number.isFinite(score) ? score : null
  if (score.trim() === '') return null
  const parsed = Number(score)
  return Number.isFinite(parsed) ? parsed : null
}

/** Which side's score is ahead; null when tied, a bye, or not comparable. */
function scoreLeader(left: BoardSide, right: BoardSide | null): Side | null {
  if (!right) return null
  const a = toNumber(left.score)
  const b = toNumber(right.score)
  if (a === null || b === null || a === b) return null
  return a > b ? 'left' : 'right'
}

function toneClass(side: Side, leader: Side | 'tie' | null): string {
  if (leader !== 'left' && leader !== 'right') return ''
  return leader === side ? 'gx-lead' : 'gx-trail'
}

function boardLabel(center: string, left: BoardSide, right: BoardSide | null): string {
  const side = (s: BoardSide) => (s.score === null ? s.label : `${s.label} ${s.score}`)
  return `${center}: ${side(left)}, ${right ? side(right) : 'bye'}`
}

interface ScoreDigitsProps {
  value: number | string
  className: string
}

/**
 * A score that fades in when its value changes after mount (never on first render). The previous
 * value is kept in state (React's "store information from previous renders" pattern), and each change
 * bumps a key so the fade replays. `--gx-fade-ms` is 0 under prefers-reduced-motion.
 */
function ScoreDigits({ value, className }: ScoreDigitsProps): JSX.Element {
  const [previous, setPrevious] = useState(value)
  const [changes, setChanges] = useState(0)
  if (!Object.is(value, previous)) {
    setPrevious(value)
    setChanges((count) => count + 1)
  }
  const classes = ['gx-digits', 'gx-glow', className, changes > 0 ? 'gx-digits--changed' : ''].filter(Boolean).join(' ')
  return (
    <span key={changes} className={classes}>
      {value}
    </span>
  )
}

interface SideViewProps {
  side: Side
  data: BoardSide | null
  leader: Side | null
  you: boolean
}

function SideView({ side, data, leader, you }: SideViewProps): JSX.Element {
  const className = ['gx-board-side', `gx-board-side--${side}`, you ? 'gx-board-side--you' : ''].filter(Boolean).join(' ')
  if (!data) {
    return (
      <span className={className}>
        <span className="gx-board-bye">bye</span>
      </span>
    )
  }
  return (
    <span className={className}>
      <span className="gx-board-name">{data.label}</span>
      {data.score !== null && <ScoreDigits value={data.score} className={['gx-board-score', toneClass(side, leader)].filter(Boolean).join(' ')} />}
    </span>
  )
}

interface RowsProps {
  rows: BoardRow[]
  leftLabel: string
  rightLabel: string
}

function cellClass(side: Side, leader: BoardRow['leader']): string {
  return ['gx-board-val', 'gx-digits', toneClass(side, leader)].filter(Boolean).join(' ')
}

function Rows({ rows, leftLabel, rightLabel }: RowsProps): JSX.Element {
  return (
    <table className="gx-board-rows">
      <thead>
        <tr>
          <th scope="col" className="gx-sr">{leftLabel}</th>
          <th scope="col" className="gx-sr">Category</th>
          <th scope="col" className="gx-sr">{rightLabel}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.key} className="gx-board-row">
            <td className={cellClass('left', row.leader)}>
              {row.left}
              {row.leader === 'left' && <span className="gx-sr"> leads</span>}
            </td>
            <th scope="row" className="gx-board-cat">
              {row.label}
              {row.leader === 'tie' && <span className="gx-sr"> tied</span>}
              {row.close && (
                <>
                  {' '}
                  <span className="gx-board-close">close</span>
                </>
              )}
            </th>
            <td className={cellClass('right', row.leader)}>
              {row.right}
              {row.leader === 'right' && <span className="gx-sr"> leads</span>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export function Scoreboard(props: ScoreboardProps): JSX.Element {
  const { variant = 'jumbotron', left, right, center, centerSub, rows = [], footer, highlight = null, onOpen } = props
  const detailId = useId()
  const label = boardLabel(center, left, right)
  const leader = scoreLeader(left, right)
  const detail = [centerSub, footer].filter(Boolean).join('. ')
  const describedBy = detail ? detailId : undefined
  const className = ['gx-board', `gx-board--${variant}`, onOpen ? 'gx-board--open' : ''].filter(Boolean).join(' ')

  const headInner = (
    <>
      <SideView side="left" data={left} leader={leader} you={highlight === 'left'} />
      <span className="gx-board-center">
        <span className="gx-board-week gx-glow">{center}</span>
        {centerSub && <span className="gx-board-sub">{centerSub}</span>}
      </span>
      <SideView side="right" data={right} leader={leader} you={highlight === 'right'} />
    </>
  )

  const head = onOpen ? (
    <button type="button" className="gx-board-head gx-board-hit" aria-label={label} aria-describedby={describedBy} onClick={onOpen}>
      {headInner}
    </button>
  ) : (
    <div className="gx-board-head">{headInner}</div>
  )

  const body = (
    <>
      {head}
      {rows.length > 0 && <Rows rows={rows} leftLabel={left.label} rightLabel={right?.label ?? 'bye'} />}
      {footer && <p className="gx-board-foot">{footer}</p>}
      {detail && (
        <span id={detailId} className="gx-sr">
          {detail}
        </span>
      )}
    </>
  )

  // Interactive: the head is a button (a table cannot sit inside one); its ::after stretches over
  // the whole board so a click anywhere opens it.
  if (onOpen) return <div className={className}>{body}</div>
  return (
    <div className={className} role="group" aria-label={label} aria-describedby={describedBy}>
      {body}
    </div>
  )
}
