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

  it('returns fewer than 3 points unmodified', () => {
    const pts: LonLat[] = [
      [0, 0],
      [1, 1],
    ]
    expect(closeRing(pts)).toEqual(pts)
  })
})
