import { create } from 'zustand'
import { greatestT, type Catalog, type EclipseSummary } from './astro/catalog'
import { loadGeometry, type EclipseGeometry } from './lib/geometry'

export interface Pin {
  lat: number
  lon: number
  label?: string
}

export interface FlyTarget {
  lat: number
  lon: number
  zoom: number
  nonce: number
}

interface State {
  catalog: Catalog | null
  selected: EclipseSummary | null
  geometry: EclipseGeometry | null
  loading: boolean
  error: string | null
  /** Animation time, hours from t0 */
  t: number
  playing: boolean
  /** Simulated seconds per real second */
  speed: number
  pin: Pin | null
  fly: FlyTarget | null

  init: () => Promise<void>
  select: (id: string) => Promise<void>
  setT: (t: number) => void
  setPlaying: (p: boolean) => void
  setSpeed: (s: number) => void
  setPin: (p: Pin | null) => void
  flyTo: (lat: number, lon: number, zoom?: number) => void
}

function readHashId(): string {
  try {
    return decodeURIComponent(location.hash.slice(1))
  } catch {
    return ''
  }
}

function defaultId(c: Catalog): string {
  const fromHash = readHashId()
  if (c.eclipses.some((e) => e.id === fromHash)) return fromHash
  const now = Date.now()
  return (c.eclipses.find((e) => Date.parse(e.greatest.utc) > now) ?? c.eclipses[c.eclipses.length - 1]).id
}

let initInFlight = false
let hashListenerAttached = false
let flyNonce = 0

export const useStore = create<State>((set, get) => ({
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

  init: async () => {
    if (get().catalog || initInFlight) return
    initInFlight = true
    set({ error: null })
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}data/catalog.json`)
      if (!res.ok) throw new Error(`Failed to load eclipse catalog (${res.status})`)
      const catalog = (await res.json()) as Catalog
      set({ catalog })
      if (!hashListenerAttached) {
        hashListenerAttached = true
        window.addEventListener('hashchange', () => {
          const id = readHashId()
          if (id && id !== get().selected?.id) void get().select(id)
        })
      }
      await get().select(defaultId(catalog))
    } catch (err) {
      set({ error: err instanceof Error ? err.message : 'Failed to load eclipse catalog' })
    } finally {
      initInFlight = false
    }
  },

  select: async (id) => {
    const e = get().catalog?.eclipses.find((x) => x.id === id)
    if (!e) return
    if (readHashId() !== id) history.replaceState(null, '', `#${id}`)
    set({ selected: e, geometry: null, loading: true, error: null, playing: false, pin: null, t: greatestT(e) })
    get().flyTo(e.greatest.lat, e.greatest.lon, 1.6)
    try {
      const geometry = await loadGeometry(id, e.elements)
      if (get().selected?.id === id) set({ geometry, loading: false })
    } catch (err) {
      if (get().selected?.id === id) {
        set({ loading: false, error: err instanceof Error ? err.message : 'Failed to compute eclipse path' })
      }
    }
  },

  setT: (t) => set({ t }),
  setPlaying: (playing) => set({ playing }),
  setSpeed: (speed) => set({ speed }),
  setPin: (pin) => set({ pin }),
  flyTo: (lat, lon, zoom = 5) => set({ fly: { lat, lon, zoom, nonce: ++flyNonce } }),
}))
