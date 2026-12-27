import { describe, expect, it } from 'vitest'
import { closeRing, unwrapLons, type LonLat } from './geo'

describe('unwrapLons', () => {
  it('keeps continuous longitudes unchanged', () => {
    const pts: LonLat[] = [
      [10, 20],
      [25, 22],
      [40, 25],
    ]
    expect(unwrapLons(pts)).toEqual(pts)
  })

  it('unwraps eastward antimeridian crossings', () => {
    expect(
      unwrapLons([
        [170, 0],
        [-170, 5],
        [-160, 10],
      ]),
    ).toEqual([
      [170, 0],
      [190, 5],
      [200, 10],
    ])
  })

  it('unwraps westward antimeridian crossings', () => {
    expect(
      unwrapLons([
        [-170, 0],
        [170, -5],
        [160, -10],
      ]),
    ).toEqual([
      [-170, 0],
      [-190, -5],
      [-200, -10],
    ])
  })
})

describe('closeRing', () => {
  it('closes a non-polar ring cleanly', () => {
    const ring = closeRing([
      [0, 0],
      [10, 0],
      [10, 10],
    ])
    expect(ring).toHaveLength(4)
    expect(ring[0]).toEqual(ring[ring.length - 1])
  })

  it('routes a ring winding around the north pole through +90°', () => {
    const ring = closeRing([
      [-120, 75],
      [0, 75],
      [120, 75],
      [-120, 75],
    ])
    expect(ring.some(([, lat]) => lat === 90)).toBe(true)
    expect(ring[0]).toEqual(ring[ring.length - 1])
  })

  it('routes a ring winding around the south pole through -90°', () => {
    const ring = closeRing([
      [120, -75],
      [0, -75],
      [-120, -75],
      [120, -75],
    ])
    expect(ring.some(([, lat]) => lat === -90)).toBe(true)
    expect(ring[0]).toEqual(ring[ring.length - 1])
  })

  it('closes unclosed polar rings across the final meridian step without a wedge gap', () => {
    // Mimics shadowOutline where last point is ~5° short of first - 360°.
    const ring = closeRing([
      [10, 35],
      [-90, 35],
      [-170, 35],
      [100, 35],
      [15, 35],
    ])
    const polePts = ring.filter(([, lat]) => lat === 90)
    expect(polePts).toHaveLength(2)
    expect(Math.abs(polePts[0][0] - polePts[1][0])).toBeCloseTo(360, 9)
    expect(ring[0]).toEqual(ring[ring.length - 1])
  })

  it('returns fewer than 3 points unmodified', () => {
    const pts: LonLat[] = [
      [0, 0],
      [1, 1],
    ]
    expect(closeRing(pts)).toEqual(pts)
  })
})
