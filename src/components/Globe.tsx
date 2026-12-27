import * as maplibregl from 'maplibre-gl'
import type { Map as MLMap, PaddingOptions } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
// Bundle MapLibre's tile worker (and its shared chunk) as a proper worker entry.
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { useEffect, useRef, useState } from 'react'
import { normLon } from '../astro/earth'
import { eclipseFeatures, shadowFeatures } from '../lib/geojson'
import { addLayers, setSourceData } from '../lib/mapLayers'
import type { EclipsePolarLayer } from '../lib/polarLayer'
import { onColorSchemeChange, readMapTheme } from '../lib/theme'
import { useStore } from '../store'

maplibregl.setWorkerUrl(maplibreWorkerUrl)

interface GlobeProps {
  isMobile: boolean
  panelOpen: boolean
}

function cameraPadding(isMobile: boolean, panelOpen: boolean): PaddingOptions {
  if (isMobile) return { left: 12, right: 12, top: 68, bottom: 152 }
  return { left: panelOpen ? 388 : 20, right: 20, top: 20, bottom: 112 }
}

/** Tune whole-globe zoom so the sphere fills the visible padded viewport comfortably. */
function fitZoom(map: MLMap, zoom: number, padding: PaddingOptions): number {
  if (zoom > 3) return zoom
  const el = map.getContainer()
  const availW = Math.max(240, el.clientWidth - (padding.left ?? 0) - (padding.right ?? 0))
  const availH = Math.max(240, el.clientHeight - (padding.top ?? 0) - (padding.bottom ?? 0))
  const size = Math.min(availW, availH)
  const boosted = zoom + 0.4
  return Math.max(0.35, boosted + Math.log2(Math.min(1.1, size / 680)))
}

export default function Globe({ isMobile, panelOpen }: GlobeProps) {
  const container = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MLMap | null>(null)
  const paddingRef = useRef<PaddingOptions>(cameraPadding(isMobile, panelOpen))
  const [mapError, setMapError] = useState<string | null>(null)

  useEffect(() => {
    const next = cameraPadding(isMobile, panelOpen)
    paddingRef.current = next
    mapRef.current?.easeTo({ padding: next, duration: 260 })
  }, [isMobile, panelOpen])

  useEffect(() => {
    let disposed = false
    let theme = readMapTheme()
    let map: MLMap
    try {
      map = new maplibregl.Map({
        container: container.current!,
        style: theme.style,
        center: [0, 20],
        zoom: 1.8,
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

    mapRef.current = map
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right')
    map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'top-right')

    if (import.meta.env.DEV) (window as unknown as { __map?: MLMap }).__map = map
    let ready = false
    let polarLayer: EclipsePolarLayer | null = null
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
      polarLayer = addLayers(map, theme)
      ready = true
      const s = useStore.getState()
      setSourceData(map, eclipseFeatures(s.selected, s.geometry))
      setSourceData(map, shadowFeatures(s.selected, s.t))
      polarLayer.setEclipse(s.selected, s.geometry)
      polarLayer.setShadow(s.selected, s.t)
    })

    map.on('error', (ev) => {
      if (!ready) setMapError(ev.error?.message || 'Unable to load map tiles.')
    })

    const offScheme = onColorSchemeChange(() => {
      theme = readMapTheme()
      ready = false
      polarLayer = null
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
        polarLayer?.setEclipse(s.selected, s.geometry)
      }
      if (ready && (s.t !== prev.t || s.selected !== prev.selected)) {
        setSourceData(map, shadowFeatures(s.selected, s.t))
        polarLayer?.setShadow(s.selected, s.t)
      }
      if (s.fly && s.fly !== prev.fly) {
        const pad = paddingRef.current
        map.flyTo({
          center: [s.fly.lon, s.fly.lat],
          zoom: fitZoom(map, s.fly.zoom, pad),
          padding: pad,
          speed: 1.2,
          essential: true,
        })
      }
      if (s.pin !== prev.pin) {
        if (s.pin) pinMarker.setLngLat([s.pin.lon, s.pin.lat]).addTo(map)
        else pinMarker.remove()
      }
    })

    const initial = useStore.getState()
    if (initial.fly) {
      const pad = paddingRef.current
      map.jumpTo({
        center: [initial.fly.lon, initial.fly.lat],
        zoom: fitZoom(map, initial.fly.zoom, pad),
        padding: pad,
      })
    } else {
      map.setPadding(paddingRef.current)
    }
    if (initial.pin) pinMarker.setLngLat([initial.pin.lon, initial.pin.lat]).addTo(map)

    return () => {
      disposed = true
      mapRef.current = null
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
