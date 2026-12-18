import { clsx } from 'clsx'
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'

export type TabOption<T extends string> = { value: T; label: ReactNode; count?: number; testId?: string }

/** Underline tabs with a sliding active indicator (transform-based, honours reduced motion via CSS). */
export function Tabs<T extends string>({ value, onChange, options, ariaLabel, className, size = 'md' }: { value: T; onChange: (v: T) => void; options: TabOption<T>[]; ariaLabel: string; className?: string; size?: 'sm' | 'md' }) {
  const listRef = useRef<HTMLDivElement>(null)
  const [indicator, setIndicator] = useState<{ left: number; width: number } | null>(null)
  useLayoutEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')
    if (el) setIndicator({ left: el.offsetLeft, width: el.offsetWidth })
  }, [value, options.length])
  return (
    <div ref={listRef} role="tablist" aria-label={ariaLabel} className={clsx('relative flex gap-1 overflow-x-auto border-b border-line [scrollbar-width:none]', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          type="button"
          aria-selected={value === o.value}
          data-testid={o.testId}
          onClick={() => onChange(o.value)}
          className={clsx('t-fast -mb-px inline-flex shrink-0 items-center whitespace-nowrap gap-1.5 rounded-t-[var(--radius-control)] px-2.5 font-medium hover:text-ink', size === 'sm' ? 'min-h-8 py-1.5 text-[13px]' : 'min-h-11 px-3 py-2 text-[15px] sm:px-4 sm:text-[16px]', value === o.value ? 'font-semibold text-ink' : 'text-ink-2')}
        >
          {o.label}
          {o.count != null && <span className="rounded-full bg-raised px-1.5 text-meta text-ink-3 tnum">{o.count}</span>}
        </button>
      ))}
      <span aria-hidden="true" className="absolute bottom-[-1px] h-[3px] rounded-full bg-accent transition-[left,width] duration-[var(--dur-panel)] ease-[var(--ease)]" style={indicator ? { left: indicator.left, width: indicator.width } : { width: 0 }} />
    </div>
  )
}
