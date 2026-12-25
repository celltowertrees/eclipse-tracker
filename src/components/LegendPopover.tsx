import { useState } from 'react'
import { useStore } from '../store'
import { CloseIcon, LayersIcon } from './Icons'

export default function LegendPopover() {
  const [open, setOpen] = useState(false)
  const kind = useStore((s) => s.selected?.kind ?? 'T')

  return (
    <div className="legend-float">
      {open && (
        <div className="legend-popover" role="region" aria-label="Map legend">
          <div className="legend-popover__head">
            <span>Map legend</span>
            <button type="button" className="btn btn--ghost btn--icon-sm" onClick={() => setOpen(false)} aria-label="Close legend">
              <CloseIcon size={13} />
            </button>
          </div>
          <ul className="legend">
            <li>
              <span className={`swatch swatch--${kind}`} /> Path of {kind === 'A' ? 'annularity' : 'totality'}
            </li>
            <li>
              <span className="swatch swatch--zone" /> Partial eclipse boundary
            </li>
            <li>
              <span className="swatch swatch--iso" /> Magnitude 0.2 – 0.8
            </li>
            <li>
              <span className="swatch swatch--shadow" /> Live Moon shadow
            </li>
          </ul>
        </div>
      )}
      <button
        type="button"
        className={`map-pill${open ? ' map-pill--active' : ''}`}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label="Toggle map legend"
      >
        <LayersIcon size={14} />
        <span>Legend</span>
      </button>
    </div>
  )
}
