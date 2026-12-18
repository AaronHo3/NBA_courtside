import { Disclosure } from '../ui/Disclosure'

const LEAD = 3

interface RecReasonsProps {
  reasons: string[]
  /** A display heading beside the lead reasons ("Why Maxey?"); visual only, the list keeps its "Reasons" name. */
  title?: string
  /** Model notes from the fast ranking and, when current, the refinement. */
  notes: string[]
}

/** The three strongest reasons up front; the rest and the model notes behind one disclosure that is always present. */
export function RecReasons({ reasons, notes, title }: RecReasonsProps) {
  const lead = reasons.slice(0, LEAD)
  const rest = reasons.slice(LEAD)
  return (
    <div className={title ? 'rec-reasons-wrap rec-reasons-wrap--why' : 'rec-reasons-wrap'}>
      {title && lead.length > 0 && <p className="rec-why-title" aria-hidden="true">{title}</p>}
      {lead.length > 0 && (
        <ul className="rec-reasons" aria-label="Reasons">
          {lead.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      )}
      {/* Always rendered, so notes arriving with a refinement never add a row and move the page. */}
      <Disclosure summary="All reasons and model notes" testId="rec-more-reasons">
        {rest.length === 0 && notes.length === 0 && <p className="rec-notes-empty">No further reasons or model notes.</p>}
        {rest.length > 0 && (
          <ul className="rec-reasons" aria-label="More reasons">
            {rest.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        )}
        {notes.length > 0 && (
          <ul className="rec-notes" aria-label="Model notes">
            {notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        )}
      </Disclosure>
    </div>
  )
}
