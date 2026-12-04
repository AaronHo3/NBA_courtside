import { useEffect, useState } from 'react'

export type InsightStatus = 'idle' | 'loading' | 'ready' | 'error'

export interface Insight<T> {
  data: T | null
  status: InsightStatus
  error: string | null
}

/** Loads one season insight; reloads when `key` changes and ignores answers that arrive after a newer request. */
export function useInsight<T>(load: (() => Promise<T>) | null, key: string): Insight<T> {
  const [state, setState] = useState<Insight<T>>({ data: null, status: 'idle', error: null })
  useEffect(() => {
    if (!load) return
    let current = true
    setState((s) => ({ ...s, status: 'loading', error: null }))
    load().then(
      (data) => current && setState({ data, status: 'ready', error: null }),
      (e: unknown) => current && setState((s) => ({ ...s, status: 'error', error: e instanceof Error ? e.message : String(e) })),
    )
    return () => {
      current = false
    }
  }, [key]) // `key` names everything `load` depends on
  return state
}
