import { useEffect, useMemo, useRef, useState } from 'react'
import type { EclipseKind } from '../astro/catalog'
import { localCircumstances } from '../astro/local'
import { duration, KIND_LABEL, utcDateShort } from '../lib/format'
import { locateUser } from '../lib/locate'
import { useStore } from '../store'
import CityList from './CityList'
import EclipseSelect, { type KindFilter } from './EclipseSelect'
import { ChevronDown, ChevronUp, LocateIcon, MapPinIcon } from './Icons'
import LocationCard from './LocationCard'
import Overview from './Overview'
import Timeline from './Timeline'

type Snap = 'peek' | 'half' | 'full'
type Tab = 'overview' | 'location' | 'cities'

interface MobileSheetProps {
  kinds: KindFilter
  onToggleKind: (kind: EclipseKind) => void
}

export default function MobileSheet({ kinds, onToggleKind }: MobileSheetProps) {
  const selected = useStore((s) => s.selected)
  const pin = useStore((s) => s.pin)
  const [snap, setSnap] = useState<Snap>('peek')
  const [tab, setTab] = useState<Tab>('overview')
  const [locateMsg, setLocateMsg] = useState<string | null>(null)
  const dragStartY = useRef<number | null>(null)

  useEffect(() => {
    return useStore.subscribe((s, prev) => {
      if (s.pin && s.pin !== prev.pin) {
        setTab('location')
        setSnap((cur) => (cur === 'peek' ? 'half' : cur))
      }
    })
  }, [])

  const pinSummary = useMemo(() => {
    if (!pin || !selected) return null
    const lc = localCircumstances(selected.elements, pin.lat, pin.lon)
    const name = pin.label ?? 'Dropped pin'
    if (lc.type === 'none' || !lc.visible) return `${name} · Not visible`
    if (lc.type === 'total' || lc.type === 'annular') {
      return `${name} · ${lc.type === 'total' ? 'Total' : 'Annular'} ${duration(lc.centralDuration)}`
    }
    return `${name} · ${Math.round(lc.obscuration * 100)}% partial`
  }, [pin, selected])

  const onHandlePointerDown = (ev: React.PointerEvent) => {
    dragStartY.current = ev.clientY
    ev.currentTarget.setPointerCapture(ev.pointerId)
  }

  const onHandlePointerUp = (ev: React.PointerEvent) => {
    if (dragStartY.current === null) return
    const dy = ev.clientY - dragStartY.current
    dragStartY.current = null
    if (dy < -28) {
      setSnap((s) => (s === 'peek' ? 'half' : 'full'))
    } else if (dy > 28) {
      setSnap((s) => (s === 'full' ? 'half' : 'peek'))
    } else {
      setSnap((s) => (s === 'peek' ? 'half' : 'peek'))
    }
  }

  const toggleSnap = () => setSnap((s) => (s === 'peek' ? 'half' : 'peek'))
  const kind = selected?.kind ?? 'T'

  return (
    <>
      <header className="mobile-topbar">
        <EclipseSelect kinds={kinds} onToggleKind={onToggleKind} compact />
        <button
          type="button"
          className="btn btn--icon mobile-topbar__locate"
          onClick={() => locateUser(setLocateMsg)}
          aria-label="Use my location"
        >
          <LocateIcon size={16} />
        </button>
      </header>
      {locateMsg && <div className="mobile-toast">{locateMsg}</div>}

      <section className={`sheet sheet--${snap}`} aria-label="Eclipse controls and details">
        <div className="sheet__grab">
          <div className="sheet__handle-area" onPointerDown={onHandlePointerDown} onPointerUp={onHandlePointerUp}>
            <div className="sheet__handle" aria-hidden="true" />
          </div>
          <button
            type="button"
            className="sheet__summary"
            onClick={toggleSnap}
            aria-expanded={snap !== 'peek'}
          >
            {pinSummary ? (
              <span className="sheet__summary-text">
                <MapPinIcon size={13} className="sheet__summary-pin" />
                <span className="sheet__summary-label">{pinSummary}</span>
              </span>
            ) : selected ? (
              <span className="sheet__summary-text">
                <span className={`kind-dot kind-dot--${selected.kind}`} aria-hidden="true" />
                <span className="sheet__summary-label">
                  {utcDateShort(Date.parse(`${selected.id}T00:00:00Z`))} · {duration(selected.greatest.durationS)} ·{' '}
                  {Math.round(selected.greatest.pathWidthKm)} km
                </span>
              </span>
            ) : (
              <span className="sheet__summary-text">Eclipse Tracker</span>
            )}
            <span className="sheet__summary-toggle">
              {snap === 'peek' ? (
                <>
                  Details <ChevronUp size={14} />
                </>
              ) : (
                <>
                  Map <ChevronDown size={14} />
                </>
              )}
            </span>
          </button>
        </div>

        <div className="sheet__timeline">
          <Timeline embedded />
        </div>

        {snap !== 'peek' && (
          <div className="sheet__expanded">
            <div className="sheet__tabs" role="tablist" aria-label="Inspector views">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'overview'}
                className={`sheet__tab${tab === 'overview' ? ' sheet__tab--active' : ''}`}
                onClick={() => setTab('overview')}
              >
                Overview
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'location'}
                className={`sheet__tab${tab === 'location' ? ' sheet__tab--active' : ''}`}
                onClick={() => setTab('location')}
              >
                Location
                {pin && <span className="sheet__tab-dot" aria-hidden="true" />}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'cities'}
                className={`sheet__tab${tab === 'cities' ? ' sheet__tab--active' : ''}`}
                onClick={() => setTab('cities')}
              >
                Cities ({selected?.cities.length ?? 0})
              </button>
            </div>

            <div className="sheet__body">
              {tab === 'overview' && (
                <>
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
                  <Overview />
                  <ul className="legend legend--inline">
                    <li>
                      <span className={`swatch swatch--${kind}`} /> Path of {kind === 'A' ? 'annularity' : 'totality'}
                    </li>
                    <li>
                      <span className="swatch swatch--zone" /> Partial boundary
                    </li>
                    <li>
                      <span className="swatch swatch--iso" /> Mag 0.2 – 0.8
                    </li>
                    <li>
                      <span className="swatch swatch--shadow" /> Live shadow
                    </li>
                  </ul>
                  <footer className="credits">
                    Predictions by Fred Espenak, NASA GSFC (Five Millennium Canon). Map © OpenStreetMap, OpenFreeMap, Natural Earth.
                  </footer>
                </>
              )}

              {tab === 'location' && (
                <LocationCard
                  showEmpty
                  onClear={() => setSnap('peek')}
                  onLocateStatus={setLocateMsg}
                />
              )}

              {tab === 'cities' && (
                <CityList
                  onSelectCity={() => {
                    setTab('location')
                    setSnap('half')
                  }}
                />
              )}
            </div>
          </div>
        )}
      </section>
    </>
  )
}
