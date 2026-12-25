import type { EclipseSummary } from '../astro/catalog'
import { shadowCenter, shadowOutline, terminator } from '../astro/shadow'
import type { EclipseGeometry } from './geometryTypes'

export type FC = GeoJSON.FeatureCollection
export const EMPTY_FC: FC = { type: 'FeatureCollection', features: [] }

export function fc(features: GeoJSON.Feature[]): FC {
  return { type: 'FeatureCollection', features }
}

export function line(coordinates: number[][], properties: GeoJSON.GeoJsonProperties = {}): GeoJSON.Feature {
  return {
    type: 'Feature',
    properties,
    geometry: { type: 'LineString', coordinates },
  }
}

export interface EclipseFeatureSets {
  greatest: FC
  cities: FC
  zone: FC
  'zone-lines': FC
  path: FC
  limits: FC
  central: FC
}

export interface ShadowFeatureSets {
  penumbra: FC
  umbra: FC
  terminator: FC
  axis: FC
}

export function eclipseFeatures(e: EclipseSummary | null, g: EclipseGeometry | null): EclipseFeatureSets {
  const kind = e?.kind ?? 'T'
  const greatest = e
    ? fc([{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [e.greatest.lon, e.greatest.lat] } }])
    : EMPTY_FC
  const cities = fc(
    (e?.cities ?? []).map((c) => ({
      type: 'Feature',
      properties: { name: c.name, country: c.country },
      geometry: { type: 'Point', coordinates: [c.lon, c.lat] },
    })),
  )

  if (!g) {
    return {
      greatest,
      cities,
      zone: EMPTY_FC,
      'zone-lines': EMPTY_FC,
      path: EMPTY_FC,
      limits: EMPTY_FC,
      central: EMPTY_FC,
    }
  }

  return {
    greatest,
    cities,
    zone: fc(g.partial.zone.map((coordinates) => ({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates } }))),
    'zone-lines': fc([
      ...g.partial.outline.map((l) => line(l, { kind: 'outline' })),
      ...g.partial.isolines.flatMap((iso) => iso.lines.map((l) => line(l, { kind: 'iso', label: iso.magnitude.toFixed(1) }))),
    ]),
    path: fc([
      {
        type: 'Feature',
        properties: { kind },
        geometry: { type: 'MultiPolygon', coordinates: g.polygons.map((ring) => [ring]) },
      },
    ]),
    limits: fc([...g.north, ...g.south].map((l) => line(l, { kind }))),
    central: fc(g.central.map((s) => line(s.coords, { kind: s.kind }))),
  }
}

export function shadowFeatures(e: EclipseSummary | null, t: number): ShadowFeatureSets {
  if (!e) return { penumbra: EMPTY_FC, umbra: EMPTY_FC, terminator: EMPTY_FC, axis: EMPTY_FC }
  const poly = (ring: number[][] | null): FC =>
    ring ? fc([{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } }]) : EMPTY_FC
  const c = shadowCenter(e.elements, t)
  return {
    penumbra: poly(shadowOutline(e.elements, t, 'penumbra')),
    umbra: poly(shadowOutline(e.elements, t, 'umbra')),
    terminator: fc([line(terminator(e.elements, t))]),
    axis: c ? fc([{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: c } }]) : EMPTY_FC,
  }
}
