import { useEffect, useState } from 'react'

/**
 * The section nearest the top of the viewport (the first id until the observer reports).
 * `enabled` defers observing until the sections are on the page (e.g. after data loads).
 */
export function useActiveSection(ids: readonly string[], enabled = true): string {
  const [active, setActive] = useState<string>(ids[0] ?? '')
  useEffect(() => {
    if (!enabled || typeof IntersectionObserver === 'undefined') return
    const visible = new Map<string, number>()
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) visible.set(e.target.id, e.boundingClientRect.top)
          else visible.delete(e.target.id)
        }
        const top = [...visible.entries()].sort((a, b) => a[1] - b[1])[0]
        if (top) setActive(top[0])
      },
      { rootMargin: '-80px 0px -60% 0px', threshold: [0, 0.1] },
    )
    for (const id of ids) {
      const el = document.getElementById(id)
      if (el) io.observe(el)
    }
    return () => io.disconnect()
  }, [ids, enabled])
  return active
}
