import type { BesselianElements } from '../astro/besselian'
import { haversineKm } from '../astro/earth'
import type { EclipseGeometry, WorkerRequest, WorkerResponse } from './geometryTypes'

export type { EclipseGeometry } from './geometryTypes'

const MAX_CACHE_SIZE = 20

interface PendingRequest {
  resolve: (g: EclipseGeometry) => void
  reject: (err: Error) => void
}

const cache = new Map<string, Promise<EclipseGeometry>>()
const pending = new Map<string, PendingRequest>()
let worker: Worker | null = null

function failAllPending(reason: string) {
  const err = new Error(reason)
  for (const [id, req] of pending) {
    cache.delete(id)
    req.reject(err)
  }
  pending.clear()
  if (worker) {
    worker.terminate()
    worker = null
  }
}

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL('../workers/eclipse.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (ev: MessageEvent<WorkerResponse>) => {
      const msg = ev.data
      const req = pending.get(msg.id)
      pending.delete(msg.id)
      if (!req) return
      if ('error' in msg) {
        cache.delete(msg.id)
        req.reject(new Error(msg.error))
      } else {
        req.resolve(msg.geometry)
      }
    }
    worker.onerror = (ev: ErrorEvent) => {
      failAllPending(ev.message || 'Eclipse worker encountered an error')
    }
    worker.onmessageerror = () => {
      failAllPending('Failed to deserialize eclipse worker message')
    }
  }
  return worker
}

/** Compute (or fetch from LRU cache) the path and visibility geometry for an eclipse. */
export function loadGeometry(id: string, elements: BesselianElements): Promise<EclipseGeometry> {
  const existing = cache.get(id)
  if (existing) {
    cache.delete(id)
    cache.set(id, existing)
    return existing
  }
  const p = new Promise<EclipseGeometry>((resolve, reject) => {
    pending.set(id, { resolve, reject })
    try {
      const req: WorkerRequest = { id, elements }
      getWorker().postMessage(req)
    } catch (err) {
      pending.delete(id)
      cache.delete(id)
      reject(err instanceof Error ? err : new Error('Failed to post message to eclipse worker'))
    }
  })
  if (cache.size >= MAX_CACHE_SIZE) {
    const oldest = cache.keys().next().value
    if (oldest !== undefined) cache.delete(oldest)
  }
  cache.set(id, p)
  return p
}

/** Distance in km from a point to the nearest point on the path limits. */
export function distanceToPathKm(g: EclipseGeometry, lat: number, lon: number): number | null {
  let best = Infinity
  for (const line of [...g.north, ...g.south]) {
    for (const [plon, plat] of line) best = Math.min(best, haversineKm(lat, lon, plat, plon))
  }
  return Number.isFinite(best) ? best : null
}
