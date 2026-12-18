import { useId, useState, type CSSProperties, type JSX } from 'react'

/**
 * Scoreboard for a contest (spec: docs/superpowers/specs/2026-12-04-courtside-game-ui-design.md,
 * "Shared components" item 2). `jumbotron` for one featured contest, `tile` for many small ones.
 * Styles live in ./game.css under `gx-board`; no Tailwind here, so fantasy code can import it.
 * Broadcast look (redesign v3): team marks, a big italic score, and on wide boards the categories run
 * across with one line per team and a ✓ on each winner; narrow boards keep one row per category. It is
 * one table either way (explicit ARIA table roles, so the grid layout keeps its semantics).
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

const MARK_HUES = ['#9b7bff', '#5f8ff0', '#e24d8b', '#f2b33d', '#4cc3f0', '#c07a4a']

/** A stable hue for a team name (identity only; "you" is always teal). */
function markHue(label: string): string {
  let h = 0
  for (const ch of label) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return MARK_HUES[h % MARK_HUES.length]
}

function markInitials(label: string): string {
  const words = label.replace(/\(you\)/i, '').trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return '?'
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
  // "Manager 05" → "05": a numbered placeholder name is told apart by its number, not "MO" for every team.
  const last = words[words.length - 1]
  if (/^\d{1,3}$/.test(last)) return last
  return (words[0][0] + last[0]).toUpperCase()
}

/** Team mark: a shield with stable initials (fantasy teams have no logos). Decorative; the name is text beside it. */
function TeamMark({ label, you }: { label: string; you: boolean }): JSX.Element {
  const style = { '--gx-mark': you ? 'var(--c-pos)' : markHue(label) } as CSSProperties
  return (
    <span className="gx-mark" style={style} aria-hidden="true">
      <svg viewBox="0 0 64 72" className="gx-mark-shield">
        <path d="M32 3 59 12v24c0 17-11.5 27.5-27 33C16.5 63.5 5 53 5 36V12Z" />
      </svg>
      <span className="gx-mark-text">{markInitials(label)}</span>
    </span>
  )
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
      <TeamMark label={data.label} you={you} />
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

const Check = () => <span className="gx-board-check" aria-hidden="true">✓</span>

function Rows({ rows, leftLabel, rightLabel }: RowsProps): JSX.Element {
  // Explicit roles: on wide boards the table is laid out as a grid (categories across), which would
  // otherwise drop its table semantics in some browsers. DOM order stays one row per category.
  return (
    <table className="gx-board-rows" role="table" style={{ '--gx-cats': rows.length } as CSSProperties}>
      <thead role="rowgroup">
        <tr role="row" className="gx-board-headrow">
          <th scope="col" role="columnheader" className="gx-board-team gx-board-team--left">{leftLabel}</th>
          <th scope="col" role="columnheader" className="gx-board-corner"><span className="gx-sr">Category</span></th>
          <th scope="col" role="columnheader" className="gx-board-team gx-board-team--right">{rightLabel}</th>
        </tr>
      </thead>
      <tbody role="rowgroup">
        {rows.map((row, i) => (
          <tr
            key={row.key}
            role="row"
            className={`gx-board-row${row.close ? ' gx-board-row--close' : ''}`}
            style={{ '--gx-col': i + 2 } as CSSProperties}
          >
            <td role="cell" className={cellClass('left', row.leader)}>
              {row.left}
              {row.leader === 'left' && <><Check /><span className="gx-sr"> leads</span></>}
            </td>
            <th scope="row" role="rowheader" className="gx-board-cat">
              {row.label}
              {row.leader === 'tie' && <span className="gx-sr"> tied</span>}
              {row.close && (
                <>
                  {' '}
                  <span className="gx-board-close">close</span>
                </>
              )}
            </th>
            <td role="cell" className={cellClass('right', row.leader)}>
              {row.right}
              {row.leader === 'right' && <><Check /><span className="gx-sr"> leads</span></>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** "Blocks +1" for a close counting category; the name alone when the margin is not a plain count. */
function closeCue(row: BoardRow): string {
  const a = Number(row.left), b = Number(row.right)
  if (Number.isFinite(a) && Number.isFinite(b) && Number.isInteger(a) && Number.isInteger(b) && a !== b) return `${row.label} ${a > b ? '+' : '−'}${Math.abs(a - b)}`
  return row.label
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
      {(footer || rows.some((row) => row.close)) && (
        <div className="gx-board-footrow">
          {rows.filter((row) => row.close).map((row) => (
            <span key={row.key} className="gx-board-cue" aria-hidden="true">{closeCue(row)} · close</span>
          ))}
          {footer && <p className="gx-board-foot">{footer}</p>}
        </div>
      )}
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
