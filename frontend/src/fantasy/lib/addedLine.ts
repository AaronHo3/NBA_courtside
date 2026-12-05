/** "Added after the draft: A, B (wk 3)", naming each player on `ids` that was not drafted; null when none. */
export function addedLine(ids: string[], drafted: string[], nameOf: (id: string) => string, weekOf: (id: string) => number | null): string | null {
  const draftedSet = new Set(drafted)
  const added = ids.filter((id) => !draftedSet.has(id))
  if (added.length === 0) return null
  const named = added.map((id) => {
    const week = weekOf(id)
    return week === null ? nameOf(id) : `${nameOf(id)} (wk ${week})`
  })
  return `Added after the draft: ${named.join(', ')}`
}
