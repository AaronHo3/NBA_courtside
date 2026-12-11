import { useNavigate } from 'react-router-dom'
import { type CardTag, PlayerCard } from '@/components/game/PlayerCard'
import { Button } from '@/components/ui'
import { useNbaRatings, useStatus } from '@/hooks/useApi'
import { nbaCardProps } from '@/lib/nbaRating'
import type { ShortlistEntry } from '@/lib/types'
import { eligibilityLabel, entryName } from './model'

const NOTE_MAX = 40

/** A note short enough for a card tag: cut at a word before NOTE_MAX characters, full text kept for the tooltip. */
function noteTag(note: string): CardTag {
  if (note.length <= NOTE_MAX) return { text: note }
  const head = note.slice(0, NOTE_MAX - 4)
  const cut = head.lastIndexOf(' ')
  return { text: `${(cut > 0 ? head.slice(0, cut) : head).trimEnd()}…`, title: note }
}

function entryTags(e: ShortlistEntry): CardTag[] {
  const el = eligibilityLabel(e)
  const tags: CardTag[] = [{ text: el.text, tone: el.tone === 'good' ? 'good' : el.tone === 'warning' ? 'bad' : undefined }]
  if (e.pinned) tags.push({ text: 'pinned' })
  if (e.note) tags.push(noteTag(e.note))
  return tags
}

/** A shortlist as a card binder: one card per entry in rank order, with its pin and remove controls. */
export function ShortlistBinder({ entries, season, onPin, onRemove }: {
  entries: ShortlistEntry[]
  season: string
  onPin: (e: ShortlistEntry) => void
  onRemove: (e: ShortlistEntry) => void
}) {
  const ratings = useNbaRatings(season)
  const isDemo = useStatus().data?.data.is_demo
  const navigate = useNavigate()
  if (!entries.length) return null
  const ordered = [...entries].sort((a, b) => a.rank - b.rank)
  return (
    <ul aria-label="Shortlist cards" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {ordered.map((e) => {
        const name = entryName(e)
        const base = nbaCardProps({ player_id: e.player_id, full_name: name, team_abbreviation: e.team_abbreviation, position: e.position }, ratings.get(e.player_id), ratings.meta, isDemo)
        return (
          <li key={e.player_id} className="flex flex-col gap-1.5">
            <PlayerCard
              {...base}
              size="full"
              stats={[{ label: 'Rank', value: String(e.rank) }, { label: 'Score', value: e.score === null ? '–' : e.score.toFixed(1) }]}
              tags={[...(base.tags ?? []), ...entryTags(e)]}
              onOpen={() => navigate(`/players/${e.player_id}?season=${season}`)}
            />
            <span className="flex gap-1">
              <Button size="sm" variant="ghost" aria-label={`${e.pinned ? 'Unpin' : 'Pin'} ${name}`} onClick={() => onPin(e)}>{e.pinned ? 'Unpin' : 'Pin'}</Button>
              <Button size="sm" variant="ghost" aria-label={`Remove ${name}`} onClick={() => onRemove(e)}>Remove</Button>
            </span>
          </li>
        )
      })}
    </ul>
  )
}
