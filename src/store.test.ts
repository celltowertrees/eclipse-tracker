import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Catalog } from './astro/catalog'
import type { EclipseGeometry } from './lib/geometryTypes'

const { loadGeometryMock } = vi.hoisted(() => ({
  loadGeometryMock: vi.fn(),
}))

vi.mock('./lib/geometry', () => ({
  loadGeometry: loadGeometryMock,
}))

import { useStore } from './store'

const fullCatalog = JSON.parse(readFileSync(new URL('../public/data/catalog.json', import.meta.url), 'utf8')) as Catalog
const sampleCatalog: Catalog = {
  acknowledgement: fullCatalog.acknowledgement,
  eclipses: [
    fullCatalog.eclipses.find((e) => e.id === '2024-04-08')!,
    fullCatalog.eclipses.find((e) => e.id === '2027-08-02')!,
  ],
}

const dummyGeometry: EclipseGeometry = {
  penumbraRange: [-3, 3],
  umbraRange: [-1.5, 1.5],
  central: [],
  north: [],
  south: [],
  polygons: [],
  partial: { zone: [], outline: [], isolines: [] },
}

function stubBrowser(initialHash = '') {
  const locationObj = { hash: initialHash }
  const historyObj = {
    replaceState: vi.fn((_data: unknown, _unused: string, url?: string | URL | null) => {
      if (typeof url === 'string' && url.startsWith('#')) locationObj.hash = url
    }),
  }
  const windowObj = {
    addEventListener: vi.fn(),
  }
  vi.stubGlobal('location', locationObj)
  vi.stubGlobal('history', historyObj)
  vi.stubGlobal('window', windowObj)
  return { locationObj, historyObj, windowObj }
}

describe('useStore', () => {
  beforeEach(() => {
    loadGeometryMock.mockReset()
    useStore.setState({
      catalog: null,
      selected: null,
      geometry: null,
      loading: false,
      error: null,
      t: 0,
      playing: false,
      speed: 600,
      pin: null,
      fly: null,
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('recovers and retries cleanly when catalog fetch fails initially', async () => {
    stubBrowser()
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({ ok: true, json: async () => sampleCatalog })
    vi.stubGlobal('fetch', fetchMock)
    loadGeometryMock.mockResolvedValue(dummyGeometry)

    await useStore.getState().init()
    expect(useStore.getState().catalog).toBeNull()
    expect(useStore.getState().error).toContain('503')

    await useStore.getState().init()
    expect(useStore.getState().catalog).toEqual(sampleCatalog)
    expect(useStore.getState().error).toBeNull()
    expect(useStore.getState().selected?.id).toBe('2027-08-02')
  })

  it('ignores malformed URL hashes and respects valid ones', async () => {
    stubBrowser('#%E0%A4%A')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => sampleCatalog }))
    loadGeometryMock.mockResolvedValue(dummyGeometry)

    await useStore.getState().init()
    expect(useStore.getState().selected?.id).toBe('2027-08-02')

    useStore.setState({ catalog: null, selected: null, geometry: null })
    stubBrowser('#2024-04-08')
    await useStore.getState().init()
    expect(useStore.getState().selected?.id).toBe('2024-04-08')
  })

  it('ignores stale geometry responses when switching eclipses rapidly', async () => {
    stubBrowser()
    useStore.setState({ catalog: sampleCatalog })

    let resolveFirst!: (g: EclipseGeometry) => void
    let resolveSecond!: (g: EclipseGeometry) => void
    const firstGeom: EclipseGeometry = { ...dummyGeometry, penumbraRange: [-2, 2] }
    const secondGeom: EclipseGeometry = { ...dummyGeometry, penumbraRange: [-3, 3] }

    loadGeometryMock
      .mockImplementationOnce(() => new Promise<EclipseGeometry>((r) => (resolveFirst = r)))
      .mockImplementationOnce(() => new Promise<EclipseGeometry>((r) => (resolveSecond = r)))

    const p1 = useStore.getState().select('2024-04-08')
    const p2 = useStore.getState().select('2027-08-02')

    resolveSecond(secondGeom)
    await p2
    expect(useStore.getState().selected?.id).toBe('2027-08-02')
    expect(useStore.getState().geometry).toBe(secondGeom)
    expect(useStore.getState().loading).toBe(false)

    resolveFirst(firstGeom)
    await p1
    expect(useStore.getState().selected?.id).toBe('2027-08-02')
    expect(useStore.getState().geometry).toBe(secondGeom)
  })

  it('clears loading and records error when geometry computation fails', async () => {
    stubBrowser()
    useStore.setState({ catalog: sampleCatalog })
    loadGeometryMock.mockRejectedValueOnce(new Error('Worker crashed'))

    await useStore.getState().select('2024-04-08')
    expect(useStore.getState().loading).toBe(false)
    expect(useStore.getState().geometry).toBeNull()
    expect(useStore.getState().error).toBe('Worker crashed')
  })

  it('assigns strictly increasing nonces for flyTo', () => {
    useStore.getState().flyTo(10, 20)
    const n1 = useStore.getState().fly!.nonce
    useStore.getState().flyTo(10, 20)
    const n2 = useStore.getState().fly!.nonce
    expect(n2).toBeGreaterThan(n1)
  })
})
