import { useMemo } from 'react'
import type { EclipseKind } from '../astro/catalog'
import { KIND_LABEL, utcDateShort } from '../lib/format'
import { useStore } from '../store'
import { ChevronDown, ChevronLeft, ChevronRight } from './Icons'

export type KindFilter = Record<EclipseKind, boolean>

interface EclipseSelectProps {
  kinds: KindFilter
  onToggleKind: (kind: EclipseKind) => void
  compact?: boolean
}

export default function EclipseSelect({ kinds, onToggleKind, compact = false }: EclipseSelectProps) {
  const catalog = useStore((s) => s.catalog)
  const selected = useStore((s) => s.selected)
  const select = useStore((s) => s.select)

  const list = useMemo(() => (catalog?.eclipses ?? []).filter((e) => kinds[e.kind] || e.id === selected?.id), [catalog, kinds, selected])
  const byDecade = useMemo(() => {
    const groups = new Map<string, { id: string; label: string }[]>()
    for (const e of list) {
      const decade = `${e.id.slice(0, 3)}0s`
      let group = groups.get(decade)
      if (!group) {
        group = []
        groups.set(decade, group)
      }
      group.push({
        id: e.id,
        label: `${utcDateShort(Date.parse(`${e.id}T00:00:00Z`))} · ${KIND_LABEL[e.kind]}`,
      })
    }
    return [...groups]
  }, [list])

  const idx = list.findIndex((e) => e.id === selected?.id)
  const step = (d: number) => {
    const next = list[idx + d]
    if (next) void select(next.id)
  }

  const currentLabel = selected
    ? `${utcDateShort(Date.parse(`${selected.id}T00:00:00Z`))} · ${KIND_LABEL[selected.kind]}`
    : 'Loading eclipses…'

  return (
    <div className={`picker${compact ? ' picker--compact' : ''}`}>
      <div className="picker__row">
        <button type="button" className="btn btn--icon" onClick={() => step(-1)} disabled={idx <= 0} aria-label="Previous eclipse">
          <ChevronLeft size={16} />
        </button>
        <div className="select-wrap">
          <div className="select-display" aria-hidden="true">
            {selected && <span className={`kind-dot kind-dot--${selected.kind}`} />}
            <span className="select-display__label">{currentLabel}</span>
            <ChevronDown size={14} className="select-display__chevron" />
          </div>
          <select
            id={compact ? 'eclipse-select-mobile' : 'eclipse-select'}
            className="select-native"
            value={selected?.id ?? ''}
            onChange={(ev) => void select(ev.target.value)}
            aria-label="Select solar eclipse"
          >
            {byDecade.map(([decade, items]) => (
              <optgroup key={decade} label={decade}>
                {items.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>
        <button
          type="button"
          className="btn btn--icon"
          onClick={() => step(1)}
          disabled={idx < 0 || idx >= list.length - 1}
          aria-label="Next eclipse"
        >
          <ChevronRight size={16} />
        </button>
      </div>
      {!compact && (
        <div className="picker__filters" role="group" aria-label="Filter by eclipse type">
          {(['T', 'A', 'H'] as const).map((k) => (
            <button
              key={k}
              type="button"
              className={`filter-pill${kinds[k] ? ' filter-pill--active' : ''}`}
              aria-pressed={kinds[k]}
              onClick={() => onToggleKind(k)}
            >
              <span className={`kind-dot kind-dot--${k}`} aria-hidden="true" />
              {KIND_LABEL[k]}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
