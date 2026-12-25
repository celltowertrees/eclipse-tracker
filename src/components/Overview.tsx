import { duration, KIND_LABEL, latLon, utcDateLong, utcTime } from '../lib/format'
import { useStore } from '../store'
import { TargetIcon } from './Icons'

export default function Overview() {
  const e = useStore((s) => s.selected)
  const flyTo = useStore((s) => s.flyTo)
  if (!e) return null
  const ms = Date.parse(e.greatest.utc)

  return (
    <section className="overview">
      <div className="overview__head">
        <span className="overview__kicker">
          <span className={`kind-dot kind-dot--${e.kind}`} aria-hidden="true" />
          {KIND_LABEL[e.kind]} solar eclipse
        </span>
        <h2 className="overview__date">{utcDateLong(ms)}</h2>
      </div>

      <dl className="kpi-row">
        <div className="kpi">
          <dt>Duration</dt>
          <dd>{duration(e.greatest.durationS)}</dd>
        </div>
        <div className="kpi">
          <dt>Path width</dt>
          <dd>{Math.round(e.greatest.pathWidthKm)} km</dd>
        </div>
        <div className="kpi">
          <dt>Greatest UTC</dt>
          <dd>{utcTime(ms)}</dd>
        </div>
      </dl>

      <div className="meta-strip">
        <span>Mag {e.magnitude.toFixed(3)}</span>
        <span aria-hidden="true">·</span>
        <span>Gamma {e.gamma.toFixed(3)}</span>
        <span aria-hidden="true">·</span>
        <span>Saros {e.saros}</span>
      </div>

      <button type="button" className="action-row" onClick={() => flyTo(e.greatest.lat, e.greatest.lon, 4)}>
        <TargetIcon size={13} className="action-row__icon" />
        <span className="action-row__text">
          {latLon(e.greatest.lat, e.greatest.lon)}
        </span>
        <span className="action-row__meta">Sun {Math.round(e.greatest.alt)}°</span>
      </button>
    </section>
  )
}
