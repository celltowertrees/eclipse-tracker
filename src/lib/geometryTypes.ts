import type { BesselianElements } from '../astro/besselian'
import type { LonLat } from '../astro/geo'
import type { PartialZone } from '../astro/partialZone'

export interface EclipseGeometry {
  /** Hours from t0 during which the penumbra / umbra touch the Earth */
  penumbraRange: [number, number] | null
  umbraRange: [number, number] | null
  central: { kind: 'T' | 'A'; coords: LonLat[] }[]
  north: LonLat[][]
  south: LonLat[][]
  polygons: LonLat[][]
  partial: PartialZone
}

export interface WorkerRequest {
  id: string
  elements: BesselianElements
}

export type WorkerResponse =
  | { id: string; geometry: EclipseGeometry }
  | { id: string; error: string }
