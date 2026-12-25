import type { ExpressionSpecification, GeoJSONSource, Map as MLMap } from 'maplibre-gl'
import { EMPTY_FC, type FC } from './geojson'
import type { MapTheme } from './theme'

export const SOURCES = [
  'zone',
  'zone-lines',
  'path',
  'limits',
  'central',
  'greatest',
  'cities',
  'penumbra',
  'umbra',
  'terminator',
  'axis',
] as const

export type SourceId = (typeof SOURCES)[number]

/** Color by the feature's eclipse kind ('T' | 'A' | 'H'). */
function kindColor(th: MapTheme): ExpressionSpecification {
  return ['match', ['get', 'kind'], 'T', th.total, 'A', th.annular, th.hybrid]
}

export function addLayers(map: MLMap, th: MapTheme) {
  for (const id of SOURCES) map.addSource(id, { type: 'geojson', data: EMPTY_FC })
  // Draw fills and lines beneath the base map's labels.
  const beforeId = map.getStyle().layers.find((l) => l.type === 'symbol')?.id
  const font = [th.font]

  map.addLayer({ id: 'zone-fill', type: 'fill', source: 'zone', paint: { 'fill-color': th.partial, 'fill-opacity': th.zoneOpacity } }, beforeId)
  map.addLayer(
    { id: 'penumbra-fill', type: 'fill', source: 'penumbra', paint: { 'fill-color': th.penumbra, 'fill-opacity': th.penumbraOpacity } },
    beforeId,
  )
  map.addLayer(
    {
      id: 'zone-outline',
      type: 'line',
      source: 'zone-lines',
      filter: ['==', ['get', 'kind'], 'outline'],
      paint: { 'line-color': th.partial, 'line-width': th.zoneLineWidth },
    },
    beforeId,
  )
  map.addLayer(
    {
      id: 'isolines',
      type: 'line',
      source: 'zone-lines',
      filter: ['==', ['get', 'kind'], 'iso'],
      paint: { 'line-color': th.partial, 'line-width': th.isolineWidth, 'line-dasharray': [1, 2] },
    },
    beforeId,
  )
  map.addLayer(
    {
      id: 'path-fill',
      type: 'fill',
      source: 'path',
      paint: { 'fill-color': kindColor(th), 'fill-opacity': th.pathOpacity, 'fill-antialias': false },
    },
    beforeId,
  )
  map.addLayer({ id: 'limits', type: 'line', source: 'limits', paint: { 'line-color': kindColor(th), 'line-width': th.limitWidth } }, beforeId)
  map.addLayer(
    {
      id: 'central',
      type: 'line',
      source: 'central',
      paint: { 'line-color': kindColor(th), 'line-width': th.centralWidth, 'line-dasharray': [4, 3] },
    },
    beforeId,
  )
  map.addLayer({ id: 'umbra-fill', type: 'fill', source: 'umbra', paint: { 'fill-color': th.umbra, 'fill-opacity': th.umbraOpacity } }, beforeId)
  map.addLayer(
    {
      id: 'terminator',
      type: 'line',
      source: 'terminator',
      paint: { 'line-color': th.terminator, 'line-width': 1, 'line-dasharray': [2, 2] },
    },
    beforeId,
  )

  // Labels and markers on top.
  map.addLayer({
    id: 'isoline-labels',
    type: 'symbol',
    source: 'zone-lines',
    filter: ['==', ['get', 'kind'], 'iso'],
    layout: { 'symbol-placement': 'line', 'symbol-spacing': 350, 'text-field': ['get', 'label'], 'text-font': font, 'text-size': 12 },
    paint: { 'text-color': th.partial, 'text-halo-color': th.labelHalo, 'text-halo-width': 1.5 },
  })
  map.addLayer({
    id: 'axis',
    type: 'circle',
    source: 'axis',
    paint: { 'circle-radius': 4, 'circle-color': th.marker, 'circle-stroke-color': th.markerStroke, 'circle-stroke-width': 2 },
  })
  map.addLayer({
    id: 'greatest',
    type: 'circle',
    source: 'greatest',
    paint: { 'circle-radius': 7, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': th.greatest, 'circle-stroke-width': 2.5 },
  })
  map.addLayer({
    id: 'greatest-label',
    type: 'symbol',
    source: 'greatest',
    layout: {
      'text-field': 'Greatest eclipse',
      'text-font': font,
      'text-size': 11,
      'text-offset': [0, -1.4],
      'text-anchor': 'bottom',
      'text-allow-overlap': true,
    },
    paint: { 'text-color': th.greatest, 'text-halo-color': th.labelHalo, 'text-halo-width': 1.6 },
  })
  map.addLayer({
    id: 'cities',
    type: 'circle',
    source: 'cities',
    paint: { 'circle-radius': 5, 'circle-color': th.marker, 'circle-stroke-color': th.markerStroke, 'circle-stroke-width': 2 },
  })
  map.addLayer({
    id: 'city-labels',
    type: 'symbol',
    source: 'cities',
    layout: { 'text-field': ['get', 'name'], 'text-font': font, 'text-size': 12, 'text-offset': [0, 1.1], 'text-anchor': 'top' },
    paint: { 'text-color': th.label, 'text-halo-color': th.labelHalo, 'text-halo-width': 1.6 },
  })
}

export function setSourceData(map: MLMap, updates: Partial<Record<SourceId, FC>>) {
  for (const [id, data] of Object.entries(updates) as [SourceId, FC][]) {
    ;(map.getSource(id) as GeoJSONSource | undefined)?.setData(data)
  }
}
