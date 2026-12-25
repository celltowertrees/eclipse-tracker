import * as maplibregl from 'maplibre-gl'
import type { Map as MLMap } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
// Bundle MapLibre's tile worker (and its shared chunk) as a proper worker entry.
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { useEffect, useRef, useState } from 'react'
import { normLon } from '../astro/earth'
import { eclipseFeatures, shadowFeatures } from '../lib/geojson'
import { addLayers, setSourceData } from '../lib/mapLayers'
import { onColorSchemeChange, readMapTheme } from '../lib/theme'
import { useStore } from '../store'

maplibregl.setWorkerUrl(maplibreWorkerUrl)

/** Whole-globe zooms are tuned for a ~900px-wide view; shrink them on small screens. */
function fitZoom(map: MLMap, zoom: number): number {
  if (zoom > 3) return zoom
  const size = Math.min(map.getContainer().clientWidth, map.getContainer().clientHeight)
  return Math.max(0.2, zoom + Math.log2(Math.min(1, size / 700)))
}

export default function Globe() {
  const container = useRef<HTMLDivElement>(null)
  const [mapError, setMapError] = useState<string | null>(null)

  useEffect(() => {
    let disposed = false
    let theme = readMapTheme()
    let map: MLMap
    try {
      map = new maplibregl.Map({
        container: container.current!,
        style: theme.style,
        center: [0, 20],
        zoom: 1.4,
        attributionControl: { compact: true },
      })
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to initialize the 3D globe (WebGL may be unavailable).'
      queueMicrotask(() => {
        if (!disposed) setMapError(msg)
      })
      return () => {
        disposed = true
      }
    }

    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right')
    map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'top-left')

    if (import.meta.env.DEV) (window as unknown as { __map?: MLMap }).__map = map
    let ready = false
    const pinEl = document.createElement('div')
    pinEl.className = 'pin-marker'
    const pinMarker = new maplibregl.Marker({ element: pinEl })

    // Fires on first load and after every setStyle (e.g. a light/dark switch).
    map.on('style.load', () => {
      setMapError(null)
      map.setProjection({ type: 'globe' })
      map.setSky({
        'sky-color': theme.sky,
        'horizon-color': theme.horizon,
        'fog-color': theme.sky,
        'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 5, 1, 7, 0],
      })
      addLayers(map, theme)
      ready = true
      const s = useStore.getState()
      setSourceData(map, eclipseFeatures(s.selected, s.geometry))
      setSourceData(map, shadowFeatures(s.selected, s.t))
    })

    map.on('error', (ev) => {
      if (!ready) setMapError(ev.error?.message || 'Unable to load map tiles.')
    })

    const offScheme = onColorSchemeChange(() => {
      theme = readMapTheme()
      ready = false
      map.setStyle(theme.style, { diff: false })
    })

    map.on('click', (ev) => {
      if (!ready) return
      const city = map.queryRenderedFeatures(ev.point, { layers: ['cities'] })[0]
      if (city && city.geometry.type === 'Point') {
        const [lon, lat] = city.geometry.coordinates
        useStore.getState().setPin({ lat, lon, label: `${city.properties.name}, ${city.properties.country}` })
      } else {
        useStore.getState().setPin({ lat: ev.lngLat.lat, lon: normLon(ev.lngLat.lng) })
      }
    })
    map.on('mouseenter', 'cities', () => (map.getCanvas().style.cursor = 'pointer'))
    map.on('mouseleave', 'cities', () => (map.getCanvas().style.cursor = ''))

    const unsub = useStore.subscribe((s, prev) => {
      if (ready && (s.selected !== prev.selected || s.geometry !== prev.geometry)) {
        setSourceData(map, eclipseFeatures(s.selected, s.geometry))
      }
      if (ready && (s.t !== prev.t || s.selected !== prev.selected)) {
        setSourceData(map, shadowFeatures(s.selected, s.t))
      }
      if (s.fly && s.fly !== prev.fly) {
        map.flyTo({ center: [s.fly.lon, s.fly.lat], zoom: fitZoom(map, s.fly.zoom), speed: 1.2, essential: true })
      }
      if (s.pin !== prev.pin) {
        if (s.pin) pinMarker.setLngLat([s.pin.lon, s.pin.lat]).addTo(map)
        else pinMarker.remove()
      }
    })

    const initial = useStore.getState()
    if (initial.fly) map.jumpTo({ center: [initial.fly.lon, initial.fly.lat], zoom: fitZoom(map, initial.fly.zoom) })
    if (initial.pin) pinMarker.setLngLat([initial.pin.lon, initial.pin.lat]).addTo(map)

    return () => {
      disposed = true
      unsub()
      offScheme()
      pinMarker.remove()
      map.remove()
      if (import.meta.env.DEV) delete (window as unknown as { __map?: MLMap }).__map
    }
  }, [])

  return (
    <>
      <div ref={container} className="globe" />
      {mapError && (
        <div className="map-error" role="alert">
          {mapError}
        </div>
      )}
    </>
  )
}
