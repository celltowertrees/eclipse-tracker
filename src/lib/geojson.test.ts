import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { greatestT, type Catalog } from '../astro/catalog'
import { computePartialZone } from '../astro/partialZone'
import { centralSegments, computePath } from '../astro/path'
import { contactRange } from '../astro/shadow'
import { eclipseFeatures, shadowFeatures } from './geojson'
import type { EclipseGeometry } from './geometryTypes'

const catalog = JSON.parse(readFileSync(new URL('../../public/data/catalog.json', import.meta.url), 'utf8')) as Catalog
const eclipse = catalog.eclipses.find((e) => e.id === '2023-04-20')!

describe('geojson builders', () => {
  it('returns empty collections when no eclipse is selected', () => {
    const f = eclipseFeatures(null, null)
    for (const col of Object.values(f)) expect(col.features).toEqual([])
    const s = shadowFeatures(null, 0)
    for (const col of Object.values(s)) expect(col.features).toEqual([])
  })

  it('populates greatest and cities even before geometry finishes loading', () => {
    const f = eclipseFeatures(eclipse, null)
    expect(f.greatest.features).toHaveLength(1)
    expect(f.cities.features).toHaveLength(eclipse.cities.length)
    expect(f.path.features).toHaveLength(0)
    expect(f.zone.features).toHaveLength(0)
  })

  it('builds path, limits, hybrid central segments, and isolines from geometry', () => {
    const penumbraRange = contactRange(eclipse.elements, 'penumbra')
    const umbraRange = contactRange(eclipse.elements, 'umbra')
    const path = computePath(eclipse.elements, umbraRange)
    const geometry: EclipseGeometry = {
      penumbraRange,
      umbraRange,
      central: centralSegments(path.central),
      north: path.north,
      south: path.south,
      polygons: path.polygons,
      partial: computePartialZone(eclipse.elements, 4, 10, penumbraRange),
    }

    const f = eclipseFeatures(eclipse, geometry)
    expect(f.path.features).toHaveLength(1)
    expect(f.path.features[0].properties?.kind).toBe('H')
    expect(f.limits.features.length).toBeGreaterThan(0)
    const centralKinds = f.central.features.map((feat) => feat.properties?.kind)
    expect(centralKinds).toContain('A')
    expect(centralKinds).toContain('T')
    expect(f['zone-lines'].features.some((feat) => feat.properties?.kind === 'outline')).toBe(true)
    expect(f['zone-lines'].features.some((feat) => feat.properties?.kind === 'iso' && feat.properties?.label === '0.2')).toBe(true)
  })

  it('builds shadow features at greatest eclipse', () => {
    const s = shadowFeatures(eclipse, greatestT(eclipse))
    expect(s.penumbra.features).toHaveLength(1)
    expect(s.umbra.features).toHaveLength(1)
    expect(s.terminator.features).toHaveLength(1)
    expect(s.axis.features).toHaveLength(1)
  })
})
