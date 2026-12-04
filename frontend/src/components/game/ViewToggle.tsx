import { useCallback, useState } from 'react'

export type ViewMode = 'cards' | 'list'

const MODES: readonly ViewMode[] = ['cards', 'list']
const LABELS: Record<ViewMode, string> = { cards: 'Cards', list: 'List' }
const keyFor = (pageKey: string) => `courtside.view.${pageKey}`

function readMode(pageKey: string, fallback: ViewMode): ViewMode {
  try {
    const stored = window.localStorage.getItem(keyFor(pageKey))
    return MODES.find((m) => m === stored) ?? fallback
  } catch {
    return fallback
  }
}

/** Per-page Cards/List choice, persisted under `courtside.view.<pageKey>`. Blocked storage is ignored. */
export function useViewMode(pageKey: string, fallback: ViewMode): [ViewMode, (m: ViewMode) => void] {
  const [mode, setMode] = useState<ViewMode>(() => readMode(pageKey, fallback))
  const update = useCallback(
    (next: ViewMode) => {
      setMode(next)
      try {
        window.localStorage.setItem(keyFor(pageKey), next)
      } catch {
        // storage unavailable: the choice still holds for this visit
      }
    },
    [pageKey],
  )
  return [mode, update]
}

export function ViewToggle({ mode, onChange }: { mode: ViewMode; onChange: (m: ViewMode) => void }) {
  return (
    <div className="gx-toggle" role="group" aria-label="View">
      {MODES.map((m) => (
        <button
          key={m}
          type="button"
          className="gx-toggle__btn"
          aria-pressed={mode === m}
          onClick={() => onChange(m)}
        >
          {LABELS[m]}
        </button>
      ))}
    </div>
  )
}
