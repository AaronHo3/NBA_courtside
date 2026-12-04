import { useEffect, useId, useState } from 'react'
import { api as defaultApi, type ApiClient } from '../../api/client'
import type { PlayerView } from '../../api/types'

const DEBOUNCE_MS = 150
const LIMIT = 8

interface PlayerSearchProps {
  label: string
  snapshotId: string | null
  sessionId: string
  selected: string | null
  onPick: (player: PlayerView) => void
  client?: ApiClient
}

/** A name box that lists matching players from the session's snapshot; picking one reports it. */
export function PlayerSearch({ label, snapshotId, sessionId, selected, onPick, client = defaultApi }: PlayerSearchProps) {
  const id = useId()
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<PlayerView[]>([])
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    const q = query.trim()
    if (!snapshotId || q.length < 2) {
      setResults([])
      return
    }
    let current = true
    const t = setTimeout(() => {
      client.players(snapshotId, { q, limit: LIMIT, sessionId }).then(
        (r) => {
          if (current) {
            setResults(r)
            setError(null)
          }
        },
        (e: unknown) => current && setError(e instanceof Error ? e.message : String(e)),
      )
    }, DEBOUNCE_MS)
    return () => {
      current = false
      clearTimeout(t)
    }
  }, [query, snapshotId, sessionId, client])

  return (
    <div className="field player-search">
      <label htmlFor={id}>{label}</label>
      <input id={id} type="search" value={query} placeholder={selected ? 'Change player…' : 'Type a name'} onChange={(e) => setQuery(e.target.value)} autoComplete="off" />
      {error && <span className="neg">{error}</span>}
      {results.length > 0 && (
        <ul className="search-results" role="listbox" aria-label={`${label} matches`}>
          {results.map((p) => (
            <li key={p.player_id} role="option" aria-selected={p.player_id === selected}>
              <button
                type="button"
                className="ghost"
                onClick={() => {
                  onPick(p)
                  setQuery('')
                  setResults([])
                }}
              >
                {p.name} <span className="muted">{p.team ?? 'FA'}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
