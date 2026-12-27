// Central line and umbral/antumbral path limits (Explanatory Supplement ch. 8).

import { RAD, elementsAt, type BesselianElements, type ElementsAt } from './besselian'
import { ellipsoidFor, fundamentalToGeo, zetaAt, type Ellipsoid } from './earth'
import { unwrapLons, type LonLat } from './geo'
import { contactRange, shadowOutlinePoints } from './shadow'

export interface CentralPoint {
  t: number
  lon: number
  lat: number
  /** 'T' where the umbra reaches the ground, 'A' where only the antumbra does */
  kind: 'T' | 'A'
}

export interface EclipsePath {
  central: CentralPoint[]
  north: LonLat[][]
  south: LonLat[][]
  /** Convex spherical polygon rings (quads + swept sunrise/sunset hulls) tiling the path */
  polygons: LonLat[][]
}

/** Sample step: 20 seconds */
const DT = 1 / 180
/** Extra quadratically clustered samples near sunrise/sunset limb contact */
const EDGE_SAMPLES = 5

/**
 * Point on a path limit at time t. The limit is where the observer's track relative
 * to the shadow is tangent to the umbra, i.e. perpendicular to the relative velocity.
 * side = +1 for the northern limit, −1 for the southern.
 */
function limitPoint(e: BesselianElements, E: ElementsAt, el: Ellipsoid, side: 1 | -1): LonLat | null {
  let xi = E.x
  let eta = E.y
  // For total eclipses (l2 < 0), |l2 - ζ tan f2| is smallest at ζ = 0; for annular (l2 > 0),
  // it is smaller inside the disk. Choosing the conservative side avoids overshooting the limb.
  let zeta = E.l2 < 0 ? 0 : (zetaAt(el, xi, eta) ?? 0)
  const sd = Math.sin(E.d)
  const cd = Math.cos(E.d)
  for (let i = 0; i < 12; i++) {
    const dxi = E.dmu * (zeta * cd - eta * sd)
    const deta = E.dmu * xi * sd - zeta * E.dd
    const a = E.dx - dxi
    const b = E.dy - deta
    const n = Math.hypot(a, b)
    if (n === 0) return null
    const L = Math.abs(E.l2 - zeta * e.tanf2)
    xi = E.x - (side * L * b) / n
    eta = E.y + (side * L * a) / n
    const z = zetaAt(el, xi, eta)
    if (z === null) {
      if (i < 4) {
        zeta = 0
        continue
      }
      return null
    }
    zeta = i < 4 ? 0.5 * (zeta + z) : z
  }
  const g = fundamentalToGeo(E, el, xi, eta, e.deltaT)
  return g ? [g.lon, g.lat] : null
}

function centralPointAt(e: BesselianElements, t: number): CentralPoint | null {
  const E = elementsAt(e, t)
  const c = fundamentalToGeo(E, ellipsoidFor(E), E.x, E.y, e.deltaT)
  return c ? { t, lon: c.lon, lat: c.lat, kind: E.l2 - c.zeta * e.tanf2 < 0 ? 'T' : 'A' } : null
}

function limitPointAt(e: BesselianElements, t: number, side: 1 | -1): LonLat | null {
  const E = elementsAt(e, t)
  return limitPoint(e, E, ellipsoidFor(E), side)
}

function refineEdge<T>(tOk: number, tBad: number, probe: (t: number) => T | null): number {
  let ok = tOk
  let bad = tBad
  for (let i = 0; i < 24; i++) {
    const m = (ok + bad) / 2
    if (probe(m) !== null) ok = m
    else bad = m
  }
  return ok
}

interface Timed<T> {
  t: number
  v: T
}

function timedRuns<T>(items: (Timed<T> | null)[]): Timed<T>[][] {
  const out: Timed<T>[][] = []
  let cur: Timed<T>[] = []
  for (const it of items) {
    if (it) cur.push(it)
    else if (cur.length) {
      out.push(cur)
      cur = []
    }
  }
  if (cur.length) out.push(cur)
  return out
}

/**
 * Refine the sunrise/sunset ends of a contiguous run via bisection and insert
 * quadratically clustered samples near ζ → 0 (where d(geo)/dt ~ 1/√Δt).
 */
function refineRun<T>(run: Timed<T>[], probe: (t: number) => T | null): T[] {
  const tFirst = run[0].t
  const tLast = run[run.length - 1].t
  const t0 = refineEdge(tFirst, tFirst - DT, probe)
  const t1 = refineEdge(tLast, tLast + DT, probe)

  const out: T[] = []
  if (tFirst - t0 > 1e-7) {
    for (let k = 0; k < EDGE_SAMPLES; k++) {
      const f = k / EDGE_SAMPLES
      const v = probe(t0 + (tFirst - t0) * f * f)
      if (v !== null) out.push(v)
    }
  }
  for (const item of run) out.push(item.v)
  if (t1 - tLast > 1e-7) {
    for (let k = EDGE_SAMPLES - 1; k >= 0; k--) {
      const f = k / EDGE_SAMPLES
      const v = probe(t1 - (t1 - tLast) * f * f)
      if (v !== null) out.push(v)
    }
  }
  return out
}

/**
 * Convex hull of a compact set of spherical points, computed in a local
 * stereographic tangent plane centered at their 3D centroid. Works cleanly
 * over both poles and across the antimeridian with no coordinate singularities.
 */
function tangentConvexHull(pts: LonLat[]): LonLat[] | null {
  if (pts.length < 3) return null
  let cx = 0
  let cy = 0
  let cz = 0
  const vecs: [number, number, number][] = new Array(pts.length)
  for (let i = 0; i < pts.length; i++) {
    const lo = pts[i][0] * RAD
    const la = pts[i][1] * RAD
    const c = Math.cos(la)
    const x = Math.sin(lo) * c
    const y = Math.sin(la)
    const z = Math.cos(lo) * c
    vecs[i] = [x, y, z]
    cx += x
    cy += y
    cz += z
  }
  const cn = Math.hypot(cx, cy, cz)
  if (cn < 1e-9) return null
  cx /= cn
  cy /= cn
  cz /= cn

  // Orthonormal tangent basis (u, w) perpendicular to centroid c.
  const rx = Math.abs(cy) < 0.9 ? 0 : 1
  const ry = Math.abs(cy) < 0.9 ? 1 : 0
  let ux = ry * cz
  let uy = -rx * cz
  let uz = rx * cy - ry * cx
  const un = Math.hypot(ux, uy, uz)
  ux /= un
  uy /= un
  uz /= un
  const wx = cy * uz - cz * uy
  const wy = cz * ux - cx * uz
  const wz = cx * uy - cy * ux

  const proj: { x: number; y: number; pt: LonLat }[] = []
  for (let i = 0; i < pts.length; i++) {
    const [vx, vy, vz] = vecs[i]
    const denom = 1 + vx * cx + vy * cy + vz * cz
    if (denom < 1e-6) continue
    proj.push({
      x: (vx * ux + vy * uy + vz * uz) / denom,
      y: (vx * wx + vy * wy + vz * wz) / denom,
      pt: pts[i],
    })
  }
  if (proj.length < 3) return null

  proj.sort((a, b) => (a.x !== b.x ? a.x - b.x : a.y - b.y))
  const cross = (o: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }) =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)

  const lower: typeof proj = []
  for (const p of proj) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop()
    lower.push(p)
  }
  const upper: typeof proj = []
  for (let i = proj.length - 1; i >= 0; i--) {
    const p = proj[i]
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop()
    upper.push(p)
  }
  lower.pop()
  upper.pop()
  const hull = lower.concat(upper)
  if (hull.length < 3) return null

  const ring = unwrapLons(hull.map((h) => h.pt))
  ring.push([ring[0][0], ring[0][1]])
  return ring
}

/**
 * Sample instantaneous clipped umbral outlines across [tStart, tEnd] and connect
 * consecutive footprints via tangent-plane convex hulls. Covers grazing sunrise/sunset
 * caps and non-central eclipses smoothly without scalloping or self-intersections.
 */
function sweptShadowHulls(
  e: BesselianElements,
  tStart: number,
  tEnd: number,
  steps: number,
  cluster: 'start' | 'end' | 'none',
): LonLat[][] {
  if (tEnd <= tStart) return []
  const outlines: LonLat[][] = []
  for (let i = 0; i <= steps; i++) {
    const u = i / steps
    const s = cluster === 'start' ? u * u : cluster === 'end' ? 1 - (1 - u) * (1 - u) : u
    const t = tStart + (tEnd - tStart) * s
    const pts = shadowOutlinePoints(e, t, 'umbra', 24)
    if (pts) outlines.push(pts)
  }
  const out: LonLat[][] = []
  if (outlines.length === 1) {
    const h = tangentConvexHull(outlines[0])
    if (h) out.push(h)
    return out
  }
  for (let i = 0; i + 1 < outlines.length; i++) {
    const h = tangentConvexHull([...outlines[i], ...outlines[i + 1]])
    if (h) out.push(h)
  }
  return out
}

export function computePath(e: BesselianElements, umbraRange?: [number, number] | null): EclipsePath {
  const range = umbraRange === undefined ? contactRange(e, 'umbra') : umbraRange
  if (range === null) return { central: [], north: [], south: [], polygons: [] }

  const tStart = Math.max(-4, range[0] - 0.05)
  const tEnd = Math.min(4, range[1] + 0.05)

  const centralRaw: (Timed<CentralPoint> | null)[] = []
  const northRaw: (Timed<LonLat> | null)[] = []
  const southRaw: (Timed<LonLat> | null)[] = []
  const bothRaw: (Timed<{ n: LonLat; s: LonLat }> | null)[] = []

  for (let t = tStart; t <= tEnd; t += DT) {
    const E = elementsAt(e, t)
    const el = ellipsoidFor(E)
    const c = fundamentalToGeo(E, el, E.x, E.y, e.deltaT)
    centralRaw.push(c ? { t, v: { t, lon: c.lon, lat: c.lat, kind: E.l2 - c.zeta * e.tanf2 < 0 ? 'T' : 'A' } } : null)
    const n = limitPoint(e, E, el, 1)
    const s = limitPoint(e, E, el, -1)
    northRaw.push(n ? { t, v: n } : null)
    southRaw.push(s ? { t, v: s } : null)
    bothRaw.push(n && s ? { t, v: { n, s } } : null)
  }

  const central = timedRuns(centralRaw).flatMap((run) => refineRun(run, (t) => centralPointAt(e, t)))
  const north = timedRuns(northRaw).map((run) => unwrapLons(refineRun(run, (t) => limitPointAt(e, t, 1))))
  const south = timedRuns(southRaw).map((run) => unwrapLons(refineRun(run, (t) => limitPointAt(e, t, -1))))

  const polygons: LonLat[][] = []
  const bothRuns = timedRuns(bothRaw)

  // Main body quads between consecutive paired limit samples. Rendered on the 3D
  // unit sphere (with stencil union), so quads over the poles are kept intact.
  for (const run of bothRuns) {
    for (let i = 0; i + 1 < run.length; i++) {
      const hull = tangentConvexHull([run[i].v.n, run[i + 1].v.n, run[i + 1].v.s, run[i].v.s])
      if (hull) polygons.push(hull)
    }
  }

  // Swept umbral footprints cover the oblique sunrise/sunset ends (where one limit
  // enters or exits the Earth's limb minutes before the other) and non-central eclipses.
  if (bothRuns.length > 0) {
    const firstBothT = bothRuns[0][0].t
    const lastBothT = bothRuns[bothRuns.length - 1][bothRuns[bothRuns.length - 1].length - 1].t
    const capStartEnd = Math.min(range[1], firstBothT + DT * 2)
    const capEndStart = Math.max(range[0], lastBothT - DT * 2)
    polygons.push(...sweptShadowHulls(e, range[0], capStartEnd, 24, 'start'))
    polygons.push(...sweptShadowHulls(e, capEndStart, range[1], 24, 'end'))
  } else {
    polygons.push(...sweptShadowHulls(e, range[0], range[1], 48, 'none'))
  }

  return { central, north, south, polygons }
}

/** Split the central line into unwrapped segments of constant kind (for hybrid eclipses). */
export function centralSegments(central: CentralPoint[]): { kind: 'T' | 'A'; coords: LonLat[] }[] {
  const segs: { kind: 'T' | 'A'; coords: LonLat[] }[] = []
  let prevT = -Infinity
  for (const p of central) {
    const last = segs[segs.length - 1]
    const gap = p.t - prevT > DT * 1.5
    if (!last || last.kind !== p.kind || gap) {
      const coords: LonLat[] = last && !gap ? [last.coords[last.coords.length - 1]] : []
      segs.push({ kind: p.kind, coords })
    }
    segs[segs.length - 1].coords.push([p.lon, p.lat])
    prevT = p.t
  }
  return segs.map((s) => ({ kind: s.kind, coords: unwrapLons(s.coords) }))
}

/** Northern (+1) or southern (−1) limit point at time t (hours from t0). */
export function limitAt(e: BesselianElements, t: number, side: 1 | -1): LonLat | null {
  return limitPointAt(e, t, side)
}

/** Central-line point at time t (hours from t0). */
export function centralAt(e: BesselianElements, t: number): LonLat | null {
  const E = elementsAt(e, t)
  const c = fundamentalToGeo(E, ellipsoidFor(E), E.x, E.y, e.deltaT)
  return c ? [c.lon, c.lat] : null
}
