import { centralSegments, computePath } from '../astro/path'
import { computePartialZone } from '../astro/partialZone'
import { contactRange } from '../astro/shadow'
import type { EclipseGeometry, WorkerRequest, WorkerResponse } from '../lib/geometryTypes'

self.onmessage = (ev: MessageEvent<WorkerRequest>) => {
  const { id, elements } = ev.data
  try {
    const penumbraRange = contactRange(elements, 'penumbra')
    const umbraRange = contactRange(elements, 'umbra')
    const path = computePath(elements, umbraRange)
    const geometry: EclipseGeometry = {
      penumbraRange,
      umbraRange,
      central: centralSegments(path.central),
      north: path.north,
      south: path.south,
      polygons: path.polygons,
      partial: computePartialZone(elements, 1, 3, penumbraRange),
    }
    const res: WorkerResponse = { id, geometry }
    self.postMessage(res)
  } catch (err) {
    const res: WorkerResponse = {
      id,
      error: err instanceof Error ? err.message : 'Failed to compute eclipse geometry',
    }
    self.postMessage(res)
  }
}
