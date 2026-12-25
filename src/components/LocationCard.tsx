import { useMemo } from 'react'
import { localCircumstances, type Contact } from '../astro/local'
import { duration, latLon, localTime, timeZoneAt, utcTime } from '../lib/format'
import { distanceToPathKm } from '../lib/geometry'
import { locateUser } from '../lib/locate'
import { useStore } from '../store'
import { CloseIcon, LocateIcon, MapPinIcon } from './Icons'

function Row({ label, c, tz }: { label: string; c: Contact | null; tz: string | null }) {
  if (!c) return null
  return (
    <tr className={c.alt < 0 ? 'below-horizon' : undefined}>
      <th>{label}</th>
      <td>{utcTime(c.utcMs)}</td>
      <td>{localTime(c.utcMs, tz)}</td>
      <td className="num">{c.alt.toFixed(0)}°</td>
    </tr>
  )
}

interface LocationCardProps {
  showEmpty?: boolean
  onClear?: () => void
  onLocateStatus?: (msg: string | null) => void
}

export default function LocationCard({ showEmpty = false, onClear, onLocateStatus }: LocationCardProps) {
  const pin = useStore((s) => s.pin)
  const selected = useStore((s) => s.selected)
  const geometry = useStore((s) => s.geometry)
  const setPin = useStore((s) => s.setPin)
  const flyTo = useStore((s) => s.flyTo)

  const info = useMemo(() => {
    if (!pin || !selected) return null
    return {
      lc: localCircumstances(selected.elements, pin.lat, pin.lon),
      tz: timeZoneAt(pin.lat, pin.lon),
    }
  }, [pin, selected])

  if (!pin || !selected || !info) {
    if (!showEmpty) return null
    return (
      <div className="empty-location">
        <p className="hint">Tap anywhere on the globe to inspect local contact times and Sun altitude.</p>
        <button type="button" className="btn btn--subtle" onClick={() => locateUser(onLocateStatus)}>
          <LocateIcon size={14} />
          Use my location
        </button>
      </div>
    )
  }

  const { lc, tz } = info
  const central = lc.type === 'total' || lc.type === 'annular'
  const dist = !central && geometry ? distanceToPathKm(geometry, pin.lat, pin.lon) : null

  return (
    <section className="card card--pin">
      <header className="card__header">
        <div className="card__title">
          <div className="pin-heading">
            <MapPinIcon size={14} className="pin-heading__icon" />
            <h3>{pin.label ?? 'Dropped pin'}</h3>
          </div>
          <div className="muted small">
            {latLon(pin.lat, pin.lon)}
            {tz && ` · ${tz}`}
          </div>
        </div>
        <div className="card__actions">
          <button type="button" className="btn btn--ghost btn--xs" onClick={() => flyTo(pin.lat, pin.lon, 8)}>
            Zoom
          </button>
          <button
            type="button"
            className="btn btn--ghost btn--icon-sm"
            onClick={() => {
              setPin(null)
              onClear?.()
            }}
            aria-label="Clear location"
          >
            <CloseIcon size={14} />
          </button>
        </div>
      </header>

      {lc.type === 'none' || !lc.visible ? (
        <p className="verdict verdict--none">
          No eclipse visible from here{lc.type !== 'none' ? ' (Sun below the horizon)' : ''}.
        </p>
      ) : (
        <>
          <p className={`verdict verdict--${lc.type}`}>
            {central ? (
              <>
                <strong>{lc.type === 'total' ? 'Total' : 'Annular'} eclipse</strong> · {duration(lc.centralDuration)}
              </>
            ) : (
              <>
                <strong>Partial eclipse</strong> · {(lc.obscuration * 100).toFixed(0)}% covered
                {dist !== null && <span className="muted"> · {Math.round(dist).toLocaleString()} km off path</span>}
              </>
            )}
          </p>

          <dl className="kpi-row kpi-row--compact">
            <div className="kpi">
              <dt>Magnitude</dt>
              <dd>{lc.magnitude.toFixed(3)}</dd>
            </div>
            <div className="kpi">
              <dt>Obscuration</dt>
              <dd>{(lc.obscuration * 100).toFixed(1)}%</dd>
            </div>
            <div className="kpi">
              <dt>Max Sun alt</dt>
              <dd>{lc.max?.alt.toFixed(0)}°</dd>
            </div>
          </dl>

          <table className="contacts">
            <thead>
              <tr>
                <th aria-label="Phase" />
                <th>UTC</th>
                <th>Local</th>
                <th className="num">Alt</th>
              </tr>
            </thead>
            <tbody>
              <Row label="Partial begins" c={lc.c1} tz={tz} />
              <Row label={lc.type === 'total' ? 'Totality begins' : 'Annularity begins'} c={lc.c2} tz={tz} />
              <Row label="Maximum" c={lc.max} tz={tz} />
              <Row label={lc.type === 'total' ? 'Totality ends' : 'Annularity ends'} c={lc.c3} tz={tz} />
              <Row label="Partial ends" c={lc.c4} tz={tz} />
            </tbody>
          </table>

          {[lc.c1, lc.c2, lc.max, lc.c3, lc.c4].some((c) => c && c.alt < 0) && (
            <p className="muted small">Dimmed rows occur with the Sun below the horizon.</p>
          )}
        </>
      )}
    </section>
  )
}
