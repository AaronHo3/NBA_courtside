import type { JSX, ReactNode } from 'react'

/** A dark "film room" frame around footage and its timeline. Dark in both themes. */
export function FilmFrame({ title, children }: { title: string; children: ReactNode }): JSX.Element {
  return (
    <section className="gx-film" aria-label={title}>
      <header className="gx-film-head">
        <span className="gx-film-dot" aria-hidden="true" />
        {title}
      </header>
      <div className="gx-film-body">{children}</div>
    </section>
  )
}

export type HudMode = 'live' | 'replay' | 'unknown' | 'non_game' | null

const MODE_TEXT: Record<Exclude<HudMode, null>, string> = { live: 'LIVE', replay: 'REPLAY', unknown: 'UNKNOWN', non_game: 'NON-GAME' }

/** Replay-style HUD: the segment's class at the playhead (always in words) and the time code. */
export function ReplayHud({ time, total, mode }: { time: string; total: string; mode: HudMode }): JSX.Element {
  const slug = mode ?? 'none'
  return (
    <div className="gx-hud" role="status" aria-live="off">
      <span className={`gx-hud-mode gx-hud-mode--${slug}`}>{mode ? MODE_TEXT[mode] : 'NO SEGMENT'}</span>
      <span className="gx-hud-time gx-digits">
        {time} / {total}
      </span>
    </div>
  )
}
