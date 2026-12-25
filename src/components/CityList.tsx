import { useMemo } from 'react'
import { localCircumstances } from '../astro/local'
import { duration, localTime, timeZoneAt } from '../lib/format'
import { useStore } from '../store'

interface CityListProps {
  onSelectCity?: () => void
}

export default function CityList({ onSelectCity }: CityListProps) {
  const selected = useStore((s) => s.selected)
  const pin = useStore((s) => s.pin)
  const setPin = useStore((s) => s.setPin)
  const flyTo = useStore((s) => s.flyTo)

  const rows = useMemo(() => {
    if (!selected) return []
    return selected.cities
      .map((c) => ({ city: c, lc: localCircumstances(selected.elements, c.lat, c.lon), tz: timeZoneAt(c.lat, c.lon) }))
      .sort((a, b) => (a.lc.max?.t ?? 0) - (b.lc.max?.t ?? 0))
  }, [selected])

  if (!selected) return null
  if (!rows.length) {
    return <p className="hint">No major cities lie along this path — it crosses mostly ocean or polar regions.</p>
  }

  return (
    <ul className="cities">
      {rows.map(({ city, lc, tz }) => {
        const central = lc.type === 'total' || lc.type === 'annular'
        const active = pin?.lat === city.lat && pin?.lon === city.lon
        return (
          <li key={`${city.name}-${city.lat}`}>
            <button
              type="button"
              className={`city${active ? ' city--active' : ''}`}
              onClick={() => {
                setPin({ lat: city.lat, lon: city.lon, label: `${city.name}, ${city.country}` })
                flyTo(city.lat, city.lon, 6)
                onSelectCity?.()
              }}
            >
              <span className="city__main">
                <span className="city__name">
                  {city.name}
                  <span className="city__country">{city.country}</span>
                </span>
                <span className="city__time">{lc.max ? localTime(lc.max.utcMs, tz) : '—'}</span>
              </span>
              <span className={`city__dur city__dur--${lc.type}`}>
                {central ? duration(lc.centralDuration) : `${Math.round(lc.obscuration * 100)}%`}
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}
