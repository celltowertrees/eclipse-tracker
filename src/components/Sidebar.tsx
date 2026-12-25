import { useState } from 'react'
import type { EclipseKind } from '../astro/catalog'
import { KIND_LABEL, utcDateShort } from '../lib/format'
import { locateUser } from '../lib/locate'
import { useStore } from '../store'
import CityList from './CityList'
import EclipseSelect, { type KindFilter } from './EclipseSelect'
import { EclipseLogo, LocateIcon, PanelToggleIcon } from './Icons'
import LocationCard from './LocationCard'
import Overview from './Overview'

interface SidebarProps {
  open: boolean
  onToggleOpen: () => void
  kinds: KindFilter
  onToggleKind: (kind: EclipseKind) => void
}

export default function Sidebar({ open, onToggleOpen, kinds, onToggleKind }: SidebarProps) {
  const selected = useStore((s) => s.selected)
  const [locateMsg, setLocateMsg] = useState<string | null>(null)

  if (!open) {
    return (
      <div className="panel-collapsed">
        <button type="button" className="map-pill map-pill--brand" onClick={onToggleOpen} aria-label="Open inspector panel">
          <EclipseLogo size={18} />
          <span className="panel-collapsed__title">
            {selected ? `${utcDateShort(Date.parse(`${selected.id}T00:00:00Z`))} · ${KIND_LABEL[selected.kind]}` : 'Eclipse Tracker'}
          </span>
          <PanelToggleIcon size={15} className="panel-collapsed__icon" />
        </button>
      </div>
    )
  }

  return (
    <aside className="sidebar" aria-label="Eclipse details">
      <div className="sidebar__top">
        <header className="brand">
          <div className="brand__id">
            <EclipseLogo size={22} />
            <h1>Eclipse Tracker</h1>
          </div>
          <div className="brand__actions">
            <button
              type="button"
              className="btn btn--ghost btn--icon-sm"
              onClick={() => locateUser(setLocateMsg)}
              aria-label="Use my location"
              title="Use my location"
            >
              <LocateIcon size={15} />
            </button>
            <button
              type="button"
              className="btn btn--ghost btn--icon-sm"
              onClick={onToggleOpen}
              aria-label="Collapse panel"
              title="Collapse panel"
            >
              <PanelToggleIcon size={15} />
            </button>
          </div>
        </header>
        {locateMsg && <p className="locate-msg">{locateMsg}</p>}
        <EclipseSelect kinds={kinds} onToggleKind={onToggleKind} />
      </div>

      <div className="sidebar__body">
        <Overview />
        <LocationCard onLocateStatus={setLocateMsg} />
        <div className="section-block">
          <div className="section-header">
            <h3 className="section-title">Along the path</h3>
            <span className="section-hint">Click globe to pin any spot</span>
          </div>
          <CityList />
        </div>
        <footer className="credits">
          Predictions by Fred Espenak, NASA GSFC (Five Millennium Canon, Espenak &amp; Meeus). Map © OpenStreetMap contributors, OpenFreeMap,
          Natural Earth. Geometric times (±few s; lunar limb not modelled).
        </footer>
      </div>
    </aside>
  )
}
