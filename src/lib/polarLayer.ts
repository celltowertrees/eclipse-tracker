// Polar-capable spherical WebGL custom layer for MapLibre GL globe projection.
// Renders totality/annularity path fill, path limits, central line, umbral shadow,
// day/night terminator, and shadow axis directly on the 3D unit sphere so features
// above ±85.05° latitude render cleanly without Web Mercator clamping or polar-cap glitches.

import type { CustomLayerInterface, CustomRenderMethodInput, Map as MLMap } from 'maplibre-gl'
import { RAD } from '../astro/besselian'
import type { EclipseKind, EclipseSummary } from '../astro/catalog'
import type { LonLat } from '../astro/geo'
import { shadowCenter, shadowOutlinePoints, terminator } from '../astro/shadow'
import type { EclipseGeometry } from './geometryTypes'
import type { MapTheme } from './theme'

const MAX_MERCATOR_SIN = Math.sin((85.051129 * Math.PI) / 180)

type RGBA = [number, number, number, number]

/** Parse a CSS color string (#rgb, #rrggbb, #rrggbbaa, rgb(), rgba()) to linear 0..1 RGBA. */
export function parseCssColor(css: string, opacity = 1): RGBA {
  const s = css.trim()
  if (s.startsWith('#')) {
    const h = s.slice(1)
    if (h.length === 3) {
      return [
        parseInt(h[0] + h[0], 16) / 255,
        parseInt(h[1] + h[1], 16) / 255,
        parseInt(h[2] + h[2], 16) / 255,
        opacity,
      ]
    }
    if (h.length === 6 || h.length === 8) {
      const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1
      return [
        parseInt(h.slice(0, 2), 16) / 255,
        parseInt(h.slice(2, 4), 16) / 255,
        parseInt(h.slice(4, 6), 16) / 255,
        a * opacity,
      ]
    }
  }
  const m = s.match(/rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)/i)
  if (m) {
    const a = m[4] !== undefined ? parseFloat(m[4]) : 1
    return [parseFloat(m[1]) / 255, parseFloat(m[2]) / 255, parseFloat(m[3]) / 255, a * opacity]
  }
  return [0, 0, 0, opacity]
}

function premultiply([r, g, b, a]: RGBA): RGBA {
  return [r * a, g * a, b * a, a]
}

function lonLatToSphere(lon: number, lat: number): [number, number, number] {
  const lo = lon * RAD
  const la = lat * RAD
  const c = Math.cos(la)
  return [Math.sin(lo) * c, Math.sin(la), Math.cos(lo) * c]
}

function lonLatToMerc(lon: number, lat: number): [number, number] {
  const x = lon / 360 + 0.5
  const sin = Math.max(-0.999999, Math.min(0.999999, Math.sin(lat * RAD)))
  const y = 0.5 - (0.25 * Math.log((1 + sin) / (1 - sin))) / Math.PI
  return [x, Math.max(0, Math.min(1, y))]
}

function projectMat4(m: Float32Array, x: number, y: number, z: number): [number, number, number] {
  const cx = m[0] * x + m[4] * y + m[8] * z + m[12]
  const cy = m[1] * x + m[5] * y + m[9] * z + m[13]
  const cw = m[3] * x + m[7] * y + m[11] * z + m[15]
  return [cx, cy, cw]
}

/**
 * Measure exact CSS pixels per spherical radian at the map center for consistent
 * dash sizing across all latitudes (including the poles) and zoom levels.
 */
function computePixelsPerRad(
  map: MLMap,
  mainMat: Float32Array,
  fallbackMat: Float32Array,
  transition: number,
  cssW: number,
  cssH: number,
): number {
  const center = map.getCenter()
  const latRad = center.lat * RAD
  const fallbackScale = (512 * Math.pow(2, map.getZoom())) / (2 * Math.PI * Math.max(0.05, Math.cos(latRad)))
  if (transition < 0.5) {
    const [mx, my] = lonLatToMerc(center.lng, center.lat)
    const eps = 1e-4
    const p0 = projectMat4(fallbackMat, mx, my, 0)
    const p1 = projectMat4(fallbackMat, mx + eps, my, 0)
    if (p0[2] > 1e-4 && p1[2] > 1e-4) {
      const dx = (p1[0] / p1[2] - p0[0] / p0[2]) * 0.5 * cssW
      const dy = (p1[1] / p1[2] - p0[1] / p0[2]) * 0.5 * cssH
      const px = Math.hypot(dx, dy)
      const rad = eps * 2 * Math.PI * Math.max(0.05, Math.cos(latRad))
      if (px > 1e-4) return px / rad
    }
    return fallbackScale
  }
  const s0 = lonLatToSphere(center.lng, center.lat)
  // Pick a unit tangent orthogonal to s0 so the probe works at ±90° too.
  const rx = Math.abs(s0[1]) < 0.9 ? 0 : 1
  const ry = Math.abs(s0[1]) < 0.9 ? 1 : 0
  let tx = ry * s0[2]
  let ty = -rx * s0[2]
  let tz = rx * s0[1] - ry * s0[0]
  const tn = Math.hypot(tx, ty, tz)
  tx /= tn
  ty /= tn
  tz /= tn

  const eps = 0.01
  const s1x = s0[0] + eps * tx
  const s1y = s0[1] + eps * ty
  const s1z = s0[2] + eps * tz
  const n1 = Math.hypot(s1x, s1y, s1z)

  const p0 = projectMat4(mainMat, s0[0], s0[1], s0[2])
  const p1 = projectMat4(mainMat, s1x / n1, s1y / n1, s1z / n1)
  if (p0[2] > 1e-4 && p1[2] > 1e-4) {
    const dx = (p1[0] / p1[2] - p0[0] / p0[2]) * 0.5 * cssW
    const dy = (p1[1] / p1[2] - p0[1] / p0[2]) * 0.5 * cssH
    const px = Math.hypot(dx, dy)
    if (px > 1e-4) return px / eps
  }
  return fallbackScale
}

/**
 * Fan-triangulate convex spherical polygon rings from each ring's normalized 3D
 * centroid to minimize chord depth and avoid any pole or antimeridian artifacts.
 * Layout per vertex: [sx, sy, sz, mx, my] (5 floats).
 */
function buildFillVertices(rings: LonLat[][]): Float32Array {
  let triCount = 0
  for (const r of rings) {
    const n = r.length > 1 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1] ? r.length - 1 : r.length
    if (n >= 3) triCount += n
  }
  const data = new Float32Array(triCount * 3 * 5)
  let o = 0

  for (const ring of rings) {
    const n =
      ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]
        ? ring.length - 1
        : ring.length
    if (n < 3) continue

    let cx = 0
    let cy = 0
    let cz = 0
    let cmx = 0
    let cmy = 0
    const spheres: [number, number, number][] = new Array(n)
    const mercs: [number, number][] = new Array(n)

    for (let i = 0; i < n; i++) {
      const [lon, lat] = ring[i]
      const sp = lonLatToSphere(lon, lat)
      const mc = lonLatToMerc(lon, lat)
      spheres[i] = sp
      mercs[i] = mc
      cx += sp[0]
      cy += sp[1]
      cz += sp[2]
      cmx += mc[0]
      cmy += mc[1]
    }

    const cn = Math.hypot(cx, cy, cz)
    if (cn < 1e-9) continue
    cx /= cn
    cy /= cn
    cz /= cn
    cmx /= n
    cmy /= n

    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      const s0 = spheres[i]
      const m0 = mercs[i]
      const s1 = spheres[j]
      const m1 = mercs[j]

      data[o++] = cx
      data[o++] = cy
      data[o++] = cz
      data[o++] = cmx
      data[o++] = cmy

      data[o++] = s0[0]
      data[o++] = s0[1]
      data[o++] = s0[2]
      data[o++] = m0[0]
      data[o++] = m0[1]

      data[o++] = s1[0]
      data[o++] = s1[1]
      data[o++] = s1[2]
      data[o++] = m1[0]
      data[o++] = m1[1]
    }
  }
  return o === data.length ? data : data.subarray(0, o)
}

/**
 * Build screen-space extruded line segments for an array of unwrapped polylines.
 * Layout per vertex (6 vertices per segment, 14 floats per vertex):
 * [s0x, s0y, s0z, s1x, s1y, s1z, m0x, m0y, m1x, m1y, arc0, arc1, endSign, sideSign]
 */
function buildLineVertices(polylines: LonLat[][]): Float32Array {
  let segCount = 0
  for (const line of polylines) {
    if (line.length >= 2) segCount += line.length - 1
  }
  const data = new Float32Array(segCount * 6 * 14)
  let o = 0

  const corners: [number, number][] = [
    [0, -1],
    [1, -1],
    [1, 1],
    [0, -1],
    [1, 1],
    [0, 1],
  ]

  for (const line of polylines) {
    if (line.length < 2) continue
    let arc = 0
    let prevS = lonLatToSphere(line[0][0], line[0][1])
    let prevM = lonLatToMerc(line[0][0], line[0][1])

    for (let i = 1; i < line.length; i++) {
      const curS = lonLatToSphere(line[i][0], line[i][1])
      const curM = lonLatToMerc(line[i][0], line[i][1])
      const dot = Math.max(-1, Math.min(1, prevS[0] * curS[0] + prevS[1] * curS[1] + prevS[2] * curS[2]))
      const nextArc = arc + Math.acos(dot)

      for (let c = 0; c < 6; c++) {
        const [endSign, sideSign] = corners[c]
        data[o++] = prevS[0]
        data[o++] = prevS[1]
        data[o++] = prevS[2]
        data[o++] = curS[0]
        data[o++] = curS[1]
        data[o++] = curS[2]
        data[o++] = prevM[0]
        data[o++] = prevM[1]
        data[o++] = curM[0]
        data[o++] = curM[1]
        data[o++] = arc
        data[o++] = nextArc
        data[o++] = endSign
        data[o++] = sideSign
      }

      prevS = curS
      prevM = curM
      arc = nextArc
    }
  }
  return o === data.length ? data : data.subarray(0, o)
}

const FILL_VERT = `
precision highp float;
attribute vec3 a_sphere;
attribute vec2 a_merc;
uniform mat4 u_main_matrix;
uniform mat4 u_fallback_matrix;
uniform vec4 u_clipping_plane;
uniform float u_transition;
uniform float u_world_offset;
varying float v_clip;

void main() {
  float clipVal = dot(a_sphere, u_clipping_plane.xyz) + u_clipping_plane.w;
  if (u_transition > 0.999) {
    vec4 g = u_main_matrix * vec4(a_sphere, 1.0);
    g.z = (1.0 - clipVal) * g.w;
    v_clip = clipVal;
    gl_Position = g;
    return;
  }
  vec4 f = u_fallback_matrix * vec4(a_merc.x + u_world_offset, a_merc.y, 0.0, 1.0);
  if (u_transition < 0.001) {
    if (abs(a_sphere.y) > ${MAX_MERCATOR_SIN.toFixed(6)}) {
      v_clip = -1.0;
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    v_clip = 1.0;
    f.z = 0.0;
    gl_Position = f;
    return;
  }
  vec4 g = u_main_matrix * vec4(a_sphere, 1.0);
  g.z = (1.0 - clipVal) * g.w;
  if (abs(a_sphere.y) > ${MAX_MERCATOR_SIN.toFixed(6)}) {
    v_clip = u_transition > 0.96 ? clipVal : -1.0;
    gl_Position = g;
    return;
  }
  vec4 res = g;
  res.xyw = mix(f.xyw, g.xyw, u_transition);
  res.z = mix(0.0, g.z, clamp((u_transition - 0.2) / 0.8, 0.0, 1.0));
  v_clip = mix(1.0, clipVal, clamp((u_transition - 0.2) / 0.8, 0.0, 1.0));
  gl_Position = res;
}
`

const FILL_FRAG = `
precision highp float;
uniform vec4 u_color;
varying float v_clip;
void main() {
  if (v_clip < 0.0) discard;
  gl_FragColor = u_color;
}
`

const LINE_VERT = `
precision highp float;
attribute vec3 a_sphere0;
attribute vec3 a_sphere1;
attribute vec2 a_merc0;
attribute vec2 a_merc1;
attribute vec2 a_arc;
attribute vec2 a_corner;

uniform mat4 u_main_matrix;
uniform mat4 u_fallback_matrix;
uniform vec4 u_clipping_plane;
uniform float u_transition;
uniform float u_world_offset;
uniform vec2 u_viewport;
uniform float u_half_width;
uniform float u_feather;
uniform float u_pixels_per_rad;

varying float v_along;
varying float v_half_len;
varying float v_across;
varying float v_arc_px;

vec4 projectPoint(vec3 sp, vec2 mc) {
  if (u_transition > 0.999) {
    return u_main_matrix * vec4(sp, 1.0);
  }
  vec4 f = u_fallback_matrix * vec4(mc.x + u_world_offset, mc.y, 0.0, 1.0);
  if (u_transition < 0.001) {
    f.z = 0.0;
    return f;
  }
  vec4 g = u_main_matrix * vec4(sp, 1.0);
  vec4 res = g;
  res.xyw = mix(f.xyw, g.xyw, u_transition);
  res.z = 0.0;
  return res;
}

void main() {
  vec3 s0 = a_sphere0;
  vec3 s1 = a_sphere1;
  vec2 m0 = a_merc0;
  vec2 m1 = a_merc1;
  float arc0 = a_arc.x;
  float arc1 = a_arc.y;

  if (u_transition > 0.2) {
    float c0 = dot(s0, u_clipping_plane.xyz) + u_clipping_plane.w;
    float c1 = dot(s1, u_clipping_plane.xyz) + u_clipping_plane.w;
    if (c0 < 0.0 && c1 < 0.0) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    if (c0 < 0.0) {
      float t = c0 / (c0 - c1);
      s0 = normalize(mix(s0, s1, t));
      m0 = mix(m0, m1, t);
      arc0 = mix(arc0, arc1, t);
    } else if (c1 < 0.0) {
      float t = c1 / (c1 - c0);
      s1 = normalize(mix(s1, s0, t));
      m1 = mix(m1, m0, t);
      arc1 = mix(arc1, arc0, t);
    }
  } else if (abs(s0.y) > ${MAX_MERCATOR_SIN.toFixed(6)} && abs(s1.y) > ${MAX_MERCATOR_SIN.toFixed(6)}) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  vec4 p0 = projectPoint(s0, m0);
  vec4 p1 = projectPoint(s1, m1);
  if (p0.w <= 0.0001 || p1.w <= 0.0001) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  vec2 px0 = (p0.xy / p0.w) * 0.5 * u_viewport;
  vec2 px1 = (p1.xy / p1.w) * 0.5 * u_viewport;
  vec2 diff = px1 - px0;
  float segLen = length(diff);
  vec2 dir = segLen > 0.0001 ? diff / segLen : vec2(1.0, 0.0);
  vec2 perp = vec2(-dir.y, dir.x);

  float pad = u_half_width + u_feather;
  bool isEnd = a_corner.x > 0.5;
  float endSign = isEnd ? 1.0 : -1.0;
  float across = a_corner.y * pad;
  vec2 offsetPx = dir * (endSign * pad) + perp * across;

  vec4 p = isEnd ? p1 : p0;
  p.xy += (offsetPx * 2.0 / u_viewport) * p.w;
  p.z = 0.0;
  gl_Position = p;

  v_half_len = segLen * 0.5;
  v_along = endSign * (v_half_len + pad);
  v_across = across;
  float arcPx0 = arc0 * u_pixels_per_rad;
  float arcPx1 = arc1 * u_pixels_per_rad;
  float extraArc = segLen > 0.001 ? (arcPx1 - arcPx0) * (pad / segLen) : 0.0;
  v_arc_px = isEnd ? arcPx1 + extraArc : arcPx0 - extraArc;
}
`

const LINE_FRAG = `
precision highp float;
uniform vec4 u_color;
uniform float u_half_width;
uniform float u_feather;
uniform float u_dash_on;
uniform float u_dash_period;

varying float v_along;
varying float v_half_len;
varying float v_across;
varying float v_arc_px;

void main() {
  float dx = max(0.0, abs(v_along) - v_half_len);
  float dist = length(vec2(dx, v_across));
  float alpha = 1.0 - smoothstep(u_half_width - u_feather, u_half_width + u_feather, dist);
  if (u_dash_period > 0.0) {
    float phase = mod(v_arc_px, u_dash_period);
    float edgeIn = smoothstep(0.0, u_feather, phase);
    float edgeOut = 1.0 - smoothstep(u_dash_on - u_feather, u_dash_on + u_feather, phase);
    alpha *= edgeIn * edgeOut;
  }
  if (alpha <= 0.001) discard;
  gl_FragColor = u_color * alpha;
}
`

const POINT_VERT = `
precision highp float;
attribute vec2 a_corner;
uniform vec3 u_sphere;
uniform vec2 u_merc;
uniform mat4 u_main_matrix;
uniform mat4 u_fallback_matrix;
uniform vec4 u_clipping_plane;
uniform float u_transition;
uniform float u_world_offset;
uniform vec2 u_viewport;
uniform float u_outer_radius;

varying vec2 v_px;

void main() {
  if (u_transition > 0.2) {
    float clipVal = dot(u_sphere, u_clipping_plane.xyz) + u_clipping_plane.w;
    if (clipVal < 0.0) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
  } else if (abs(u_sphere.y) > ${MAX_MERCATOR_SIN.toFixed(6)}) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  vec4 p;
  if (u_transition > 0.999) {
    p = u_main_matrix * vec4(u_sphere, 1.0);
  } else {
    vec4 f = u_fallback_matrix * vec4(u_merc.x + u_world_offset, u_merc.y, 0.0, 1.0);
    if (u_transition < 0.001) {
      p = f;
    } else {
      vec4 g = u_main_matrix * vec4(u_sphere, 1.0);
      p = g;
      p.xyw = mix(f.xyw, g.xyw, u_transition);
    }
  }
  if (p.w <= 0.0001) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec2 offsetPx = a_corner * u_outer_radius;
  p.xy += (offsetPx * 2.0 / u_viewport) * p.w;
  p.z = 0.0;
  gl_Position = p;
  v_px = offsetPx;
}
`

const POINT_FRAG = `
precision highp float;
uniform vec4 u_fill;
uniform vec4 u_stroke;
uniform float u_radius;
uniform float u_stroke_width;
uniform float u_feather;
varying vec2 v_px;

void main() {
  float r = length(v_px);
  float outer = u_radius + u_stroke_width;
  float alpha = 1.0 - smoothstep(outer - u_feather, outer + u_feather, r);
  if (alpha <= 0.001) discard;
  float strokeMix = smoothstep(u_radius - u_feather, u_radius + u_feather, r);
  vec4 col = mix(u_fill, u_stroke, strokeMix);
  gl_FragColor = col * alpha;
}
`

function compileShader(gl: WebGLRenderingContext, type: number, source: string): WebGLShader {
  const sh = gl.createShader(type)
  if (!sh) throw new Error('Unable to create WebGL shader')
  gl.shaderSource(sh, source)
  gl.compileShader(sh)
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh)
    gl.deleteShader(sh)
    throw new Error(`Shader compile error: ${log}`)
  }
  return sh
}

function linkProgram(gl: WebGLRenderingContext, vert: string, frag: string): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vert)
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, frag)
  const prog = gl.createProgram()
  if (!prog) throw new Error('Unable to create WebGL program')
  gl.attachShader(prog, vs)
  gl.attachShader(prog, fs)
  gl.linkProgram(prog)
  gl.deleteShader(vs)
  gl.deleteShader(fs)
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(prog)
    gl.deleteProgram(prog)
    throw new Error(`Program link error: ${log}`)
  }
  return prog
}

interface BufferSlot {
  buf: WebGLBuffer | null
  data: Float32Array
  count: number
  dirty: boolean
}

function makeSlot(): BufferSlot {
  return { buf: null, data: new Float32Array(0), count: 0, dirty: false }
}

interface FillLocations {
  aSphere: number
  aMerc: number
  uMain: WebGLUniformLocation | null
  uFallback: WebGLUniformLocation | null
  uClip: WebGLUniformLocation | null
  uTransition: WebGLUniformLocation | null
  uWorldOffset: WebGLUniformLocation | null
  uColor: WebGLUniformLocation | null
}

interface LineLocations {
  aSphere0: number
  aSphere1: number
  aMerc0: number
  aMerc1: number
  aArc: number
  aCorner: number
  uMain: WebGLUniformLocation | null
  uFallback: WebGLUniformLocation | null
  uClip: WebGLUniformLocation | null
  uTransition: WebGLUniformLocation | null
  uWorldOffset: WebGLUniformLocation | null
  uViewport: WebGLUniformLocation | null
  uHalfWidth: WebGLUniformLocation | null
  uFeather: WebGLUniformLocation | null
  uPixelsPerRad: WebGLUniformLocation | null
  uColor: WebGLUniformLocation | null
  uDashOn: WebGLUniformLocation | null
  uDashPeriod: WebGLUniformLocation | null
}

interface PointLocations {
  aCorner: number
  uSphere: WebGLUniformLocation | null
  uMerc: WebGLUniformLocation | null
  uMain: WebGLUniformLocation | null
  uFallback: WebGLUniformLocation | null
  uClip: WebGLUniformLocation | null
  uTransition: WebGLUniformLocation | null
  uWorldOffset: WebGLUniformLocation | null
  uViewport: WebGLUniformLocation | null
  uOuterRadius: WebGLUniformLocation | null
  uFill: WebGLUniformLocation | null
  uStroke: WebGLUniformLocation | null
  uRadius: WebGLUniformLocation | null
  uStrokeWidth: WebGLUniformLocation | null
  uFeather: WebGLUniformLocation | null
}

export class EclipsePolarLayer implements CustomLayerInterface {
  readonly id = 'eclipse-polar'
  readonly type = 'custom' as const
  readonly renderingMode = '2d' as const

  private map: MLMap | null = null
  private theme: MapTheme

  private fillProg: WebGLProgram | null = null
  private lineProg: WebGLProgram | null = null
  private pointProg: WebGLProgram | null = null
  private fillLoc!: FillLocations
  private lineLoc!: LineLocations
  private pointLoc!: PointLocations
  private quadBuf: WebGLBuffer | null = null

  private pathKind: EclipseKind = 'T'
  private pathFill = makeSlot()
  private limitsLine = makeSlot()
  private centralTotal = makeSlot()
  private centralAnnular = makeSlot()
  private umbraFill = makeSlot()
  private terminatorLine = makeSlot()
  private axisPoint: LonLat | null = null

  constructor(theme: MapTheme) {
    this.theme = theme
  }

  private kindColor(kind: EclipseKind): string {
    return kind === 'T' ? this.theme.total : kind === 'A' ? this.theme.annular : this.theme.hybrid
  }

  setEclipse(e: EclipseSummary | null, g: EclipseGeometry | null) {
    this.pathKind = e?.kind ?? 'T'
    if (!g) {
      this.setSlot(this.pathFill, new Float32Array(0), 5)
      this.setSlot(this.limitsLine, new Float32Array(0), 14)
      this.setSlot(this.centralTotal, new Float32Array(0), 14)
      this.setSlot(this.centralAnnular, new Float32Array(0), 14)
    } else {
      this.setSlot(this.pathFill, buildFillVertices(g.polygons), 5)
      this.setSlot(this.limitsLine, buildLineVertices([...g.north, ...g.south]), 14)
      const totalSegs = g.central.filter((s) => s.kind === 'T').map((s) => s.coords)
      const annularSegs = g.central.filter((s) => s.kind === 'A').map((s) => s.coords)
      this.setSlot(this.centralTotal, buildLineVertices(totalSegs), 14)
      this.setSlot(this.centralAnnular, buildLineVertices(annularSegs), 14)
    }
    this.map?.triggerRepaint()
  }

  setShadow(e: EclipseSummary | null, t: number) {
    if (!e) {
      this.setSlot(this.umbraFill, new Float32Array(0), 5)
      this.setSlot(this.terminatorLine, new Float32Array(0), 14)
      this.axisPoint = null
    } else {
      const umbraPts = shadowOutlinePoints(e.elements, t, 'umbra', 72)
      this.setSlot(this.umbraFill, umbraPts ? buildFillVertices([umbraPts]) : new Float32Array(0), 5)
      const term = terminator(e.elements, t)
      this.setSlot(this.terminatorLine, buildLineVertices([term]), 14)
      this.axisPoint = shadowCenter(e.elements, t)
    }
    this.map?.triggerRepaint()
  }

  private setSlot(slot: BufferSlot, data: Float32Array, strideFloats: number) {
    slot.data = data
    slot.count = data.length / strideFloats
    slot.dirty = true
  }

  private syncSlot(gl: WebGLRenderingContext, slot: BufferSlot): boolean {
    if (slot.count === 0) return false
    if (!slot.buf) {
      slot.buf = gl.createBuffer()
      slot.dirty = true
    }
    if (slot.dirty) {
      gl.bindBuffer(gl.ARRAY_BUFFER, slot.buf)
      gl.bufferData(gl.ARRAY_BUFFER, slot.data, gl.STATIC_DRAW)
      slot.dirty = false
    }
    return true
  }

  onAdd(map: MLMap, gl: WebGLRenderingContext) {
    this.map = map
    this.fillProg = linkProgram(gl, FILL_VERT, FILL_FRAG)
    this.lineProg = linkProgram(gl, LINE_VERT, LINE_FRAG)
    this.pointProg = linkProgram(gl, POINT_VERT, POINT_FRAG)

    this.fillLoc = {
      aSphere: gl.getAttribLocation(this.fillProg, 'a_sphere'),
      aMerc: gl.getAttribLocation(this.fillProg, 'a_merc'),
      uMain: gl.getUniformLocation(this.fillProg, 'u_main_matrix'),
      uFallback: gl.getUniformLocation(this.fillProg, 'u_fallback_matrix'),
      uClip: gl.getUniformLocation(this.fillProg, 'u_clipping_plane'),
      uTransition: gl.getUniformLocation(this.fillProg, 'u_transition'),
      uWorldOffset: gl.getUniformLocation(this.fillProg, 'u_world_offset'),
      uColor: gl.getUniformLocation(this.fillProg, 'u_color'),
    }

    this.lineLoc = {
      aSphere0: gl.getAttribLocation(this.lineProg, 'a_sphere0'),
      aSphere1: gl.getAttribLocation(this.lineProg, 'a_sphere1'),
      aMerc0: gl.getAttribLocation(this.lineProg, 'a_merc0'),
      aMerc1: gl.getAttribLocation(this.lineProg, 'a_merc1'),
      aArc: gl.getAttribLocation(this.lineProg, 'a_arc'),
      aCorner: gl.getAttribLocation(this.lineProg, 'a_corner'),
      uMain: gl.getUniformLocation(this.lineProg, 'u_main_matrix'),
      uFallback: gl.getUniformLocation(this.lineProg, 'u_fallback_matrix'),
      uClip: gl.getUniformLocation(this.lineProg, 'u_clipping_plane'),
      uTransition: gl.getUniformLocation(this.lineProg, 'u_transition'),
      uWorldOffset: gl.getUniformLocation(this.lineProg, 'u_world_offset'),
      uViewport: gl.getUniformLocation(this.lineProg, 'u_viewport'),
      uHalfWidth: gl.getUniformLocation(this.lineProg, 'u_half_width'),
      uFeather: gl.getUniformLocation(this.lineProg, 'u_feather'),
      uPixelsPerRad: gl.getUniformLocation(this.lineProg, 'u_pixels_per_rad'),
      uColor: gl.getUniformLocation(this.lineProg, 'u_color'),
      uDashOn: gl.getUniformLocation(this.lineProg, 'u_dash_on'),
      uDashPeriod: gl.getUniformLocation(this.lineProg, 'u_dash_period'),
    }

    this.pointLoc = {
      aCorner: gl.getAttribLocation(this.pointProg, 'a_corner'),
      uSphere: gl.getUniformLocation(this.pointProg, 'u_sphere'),
      uMerc: gl.getUniformLocation(this.pointProg, 'u_merc'),
      uMain: gl.getUniformLocation(this.pointProg, 'u_main_matrix'),
      uFallback: gl.getUniformLocation(this.pointProg, 'u_fallback_matrix'),
      uClip: gl.getUniformLocation(this.pointProg, 'u_clipping_plane'),
      uTransition: gl.getUniformLocation(this.pointProg, 'u_transition'),
      uWorldOffset: gl.getUniformLocation(this.pointProg, 'u_world_offset'),
      uViewport: gl.getUniformLocation(this.pointProg, 'u_viewport'),
      uOuterRadius: gl.getUniformLocation(this.pointProg, 'u_outer_radius'),
      uFill: gl.getUniformLocation(this.pointProg, 'u_fill'),
      uStroke: gl.getUniformLocation(this.pointProg, 'u_stroke'),
      uRadius: gl.getUniformLocation(this.pointProg, 'u_radius'),
      uStrokeWidth: gl.getUniformLocation(this.pointProg, 'u_stroke_width'),
      uFeather: gl.getUniformLocation(this.pointProg, 'u_feather'),
    }

    this.quadBuf = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW)

    for (const slot of [this.pathFill, this.limitsLine, this.centralTotal, this.centralAnnular, this.umbraFill, this.terminatorLine]) {
      slot.buf = null
      slot.dirty = true
    }
  }

  onRemove(_map: MLMap, gl: WebGLRenderingContext) {
    for (const slot of [this.pathFill, this.limitsLine, this.centralTotal, this.centralAnnular, this.umbraFill, this.terminatorLine]) {
      if (slot.buf) gl.deleteBuffer(slot.buf)
      slot.buf = null
    }
    if (this.quadBuf) gl.deleteBuffer(this.quadBuf)
    this.quadBuf = null
    if (this.fillProg) gl.deleteProgram(this.fillProg)
    if (this.lineProg) gl.deleteProgram(this.lineProg)
    if (this.pointProg) gl.deleteProgram(this.pointProg)
    this.fillProg = null
    this.lineProg = null
    this.pointProg = null
    this.map = null
  }

  render(gl: WebGLRenderingContext, options: CustomRenderMethodInput) {
    if (!this.fillProg || !this.lineProg || !this.pointProg || !this.map) return

    const pd = options.defaultProjectionData
    const mainMat = new Float32Array(pd.mainMatrix)
    const fallbackMat = new Float32Array(pd.fallbackMatrix)
    const clipPlane = pd.clippingPlane
    const transition = pd.projectionTransition
    const worldOffsets = transition > 0.999 ? [0] : [-1, 0, 1]

    const dpr = Math.max(1, window.devicePixelRatio || 1)
    const cssW = Math.max(1, gl.drawingBufferWidth / dpr)
    const cssH = Math.max(1, gl.drawingBufferHeight / dpr)
    const feather = 0.7 / dpr
    const pixelsPerRad = computePixelsPerRad(this.map, mainMat, fallbackMat, transition, cssW, cssH)

    gl.disable(gl.DEPTH_TEST)
    gl.disable(gl.CULL_FACE)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)

    const hasStencil = (gl.getParameter(gl.STENCIL_BITS) as number) > 0

    // 1. Path fill (stencil-unioned for uniform translucency across quads & sunrise/sunset hulls)
    this.drawFill(
      gl,
      this.pathFill,
      premultiply(parseCssColor(this.kindColor(this.pathKind), this.theme.pathOpacity)),
      mainMat,
      fallbackMat,
      clipPlane,
      transition,
      worldOffsets,
      hasStencil,
    )

    // 2. Path northern & southern limits (solid)
    this.drawLine(
      gl,
      this.limitsLine,
      premultiply(parseCssColor(this.kindColor(this.pathKind), 1)),
      this.theme.limitWidth * 0.5,
      feather,
      0,
      0,
      pixelsPerRad,
      cssW,
      cssH,
      mainMat,
      fallbackMat,
      clipPlane,
      transition,
      worldOffsets,
    )

    // 3. Central line (dashed [4, 3], per-segment total/annular colors for hybrid eclipses)
    const cw = this.theme.centralWidth
    this.drawLine(
      gl,
      this.centralTotal,
      premultiply(parseCssColor(this.theme.total, 1)),
      cw * 0.5,
      feather,
      4 * cw,
      7 * cw,
      pixelsPerRad,
      cssW,
      cssH,
      mainMat,
      fallbackMat,
      clipPlane,
      transition,
      worldOffsets,
    )
    this.drawLine(
      gl,
      this.centralAnnular,
      premultiply(parseCssColor(this.theme.annular, 1)),
      cw * 0.5,
      feather,
      4 * cw,
      7 * cw,
      pixelsPerRad,
      cssW,
      cssH,
      mainMat,
      fallbackMat,
      clipPlane,
      transition,
      worldOffsets,
    )

    // 4. Instantaneous umbral shadow fill
    this.drawFill(
      gl,
      this.umbraFill,
      premultiply(parseCssColor(this.theme.umbra, this.theme.umbraOpacity)),
      mainMat,
      fallbackMat,
      clipPlane,
      transition,
      worldOffsets,
      hasStencil,
    )

    // 5. Day/night terminator (dashed [2, 2])
    this.drawLine(
      gl,
      this.terminatorLine,
      premultiply(parseCssColor(this.theme.terminator, 1)),
      0.5,
      feather,
      2,
      4,
      pixelsPerRad,
      cssW,
      cssH,
      mainMat,
      fallbackMat,
      clipPlane,
      transition,
      worldOffsets,
    )

    // 6. Shadow axis dot (matches circle-radius: 4, stroke-width: 2)
    if (this.axisPoint) {
      this.drawPoint(gl, this.axisPoint, 4, 2, feather, cssW, cssH, mainMat, fallbackMat, clipPlane, transition, worldOffsets)
    }
  }

  private drawFill(
    gl: WebGLRenderingContext,
    slot: BufferSlot,
    color: RGBA,
    mainMat: Float32Array,
    fallbackMat: Float32Array,
    clipPlane: [number, number, number, number],
    transition: number,
    worldOffsets: number[],
    hasStencil: boolean,
  ) {
    if (!this.syncSlot(gl, slot)) return
    const loc = this.fillLoc
    gl.useProgram(this.fillProg)
    gl.bindBuffer(gl.ARRAY_BUFFER, slot.buf)
    gl.enableVertexAttribArray(loc.aSphere)
    gl.vertexAttribPointer(loc.aSphere, 3, gl.FLOAT, false, 20, 0)
    gl.enableVertexAttribArray(loc.aMerc)
    gl.vertexAttribPointer(loc.aMerc, 2, gl.FLOAT, false, 20, 12)

    gl.uniformMatrix4fv(loc.uMain, false, mainMat)
    gl.uniformMatrix4fv(loc.uFallback, false, fallbackMat)
    gl.uniform4f(loc.uClip, clipPlane[0], clipPlane[1], clipPlane[2], clipPlane[3])
    gl.uniform1f(loc.uTransition, transition)
    gl.uniform4f(loc.uColor, color[0], color[1], color[2], color[3])

    const drawAll = () => {
      for (const wo of worldOffsets) {
        gl.uniform1f(loc.uWorldOffset, wo)
        gl.drawArrays(gl.TRIANGLES, 0, slot.count)
      }
    }

    if (hasStencil) {
      gl.enable(gl.STENCIL_TEST)
      gl.stencilMask(0x80)
      gl.clearStencil(0)
      gl.clear(gl.STENCIL_BUFFER_BIT)

      // Pass 1: mark union of all overlapping quads & swept disks in bit 0x80.
      gl.colorMask(false, false, false, false)
      gl.stencilFunc(gl.ALWAYS, 0x80, 0x80)
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE)
      drawAll()

      // Pass 2: shade once per covered pixel and immediately clear bit 0x80.
      gl.colorMask(true, true, true, true)
      gl.stencilFunc(gl.EQUAL, 0x80, 0x80)
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.ZERO)
      drawAll()

      gl.disable(gl.STENCIL_TEST)
      gl.stencilMask(0xff)
    } else {
      drawAll()
    }

    gl.disableVertexAttribArray(loc.aSphere)
    gl.disableVertexAttribArray(loc.aMerc)
  }

  private drawLine(
    gl: WebGLRenderingContext,
    slot: BufferSlot,
    color: RGBA,
    halfWidth: number,
    feather: number,
    dashOn: number,
    dashPeriod: number,
    pixelsPerRad: number,
    cssW: number,
    cssH: number,
    mainMat: Float32Array,
    fallbackMat: Float32Array,
    clipPlane: [number, number, number, number],
    transition: number,
    worldOffsets: number[],
  ) {
    if (!this.syncSlot(gl, slot)) return
    const loc = this.lineLoc
    gl.useProgram(this.lineProg)
    gl.bindBuffer(gl.ARRAY_BUFFER, slot.buf)

    const stride = 14 * 4
    gl.enableVertexAttribArray(loc.aSphere0)
    gl.vertexAttribPointer(loc.aSphere0, 3, gl.FLOAT, false, stride, 0)
    gl.enableVertexAttribArray(loc.aSphere1)
    gl.vertexAttribPointer(loc.aSphere1, 3, gl.FLOAT, false, stride, 12)
    gl.enableVertexAttribArray(loc.aMerc0)
    gl.vertexAttribPointer(loc.aMerc0, 2, gl.FLOAT, false, stride, 24)
    gl.enableVertexAttribArray(loc.aMerc1)
    gl.vertexAttribPointer(loc.aMerc1, 2, gl.FLOAT, false, stride, 32)
    gl.enableVertexAttribArray(loc.aArc)
    gl.vertexAttribPointer(loc.aArc, 2, gl.FLOAT, false, stride, 40)
    gl.enableVertexAttribArray(loc.aCorner)
    gl.vertexAttribPointer(loc.aCorner, 2, gl.FLOAT, false, stride, 48)

    gl.uniformMatrix4fv(loc.uMain, false, mainMat)
    gl.uniformMatrix4fv(loc.uFallback, false, fallbackMat)
    gl.uniform4f(loc.uClip, clipPlane[0], clipPlane[1], clipPlane[2], clipPlane[3])
    gl.uniform1f(loc.uTransition, transition)
    gl.uniform2f(loc.uViewport, cssW, cssH)
    gl.uniform1f(loc.uHalfWidth, halfWidth)
    gl.uniform1f(loc.uFeather, feather)
    gl.uniform1f(loc.uPixelsPerRad, pixelsPerRad)
    gl.uniform4f(loc.uColor, color[0], color[1], color[2], color[3])
    gl.uniform1f(loc.uDashOn, dashOn)
    gl.uniform1f(loc.uDashPeriod, dashPeriod)

    for (const wo of worldOffsets) {
      gl.uniform1f(loc.uWorldOffset, wo)
      gl.drawArrays(gl.TRIANGLES, 0, slot.count)
    }

    gl.disableVertexAttribArray(loc.aSphere0)
    gl.disableVertexAttribArray(loc.aSphere1)
    gl.disableVertexAttribArray(loc.aMerc0)
    gl.disableVertexAttribArray(loc.aMerc1)
    gl.disableVertexAttribArray(loc.aArc)
    gl.disableVertexAttribArray(loc.aCorner)
  }

  private drawPoint(
    gl: WebGLRenderingContext,
    pt: LonLat,
    radius: number,
    strokeWidth: number,
    feather: number,
    cssW: number,
    cssH: number,
    mainMat: Float32Array,
    fallbackMat: Float32Array,
    clipPlane: [number, number, number, number],
    transition: number,
    worldOffsets: number[],
  ) {
    if (!this.quadBuf) return
    const loc = this.pointLoc
    const sp = lonLatToSphere(pt[0], pt[1])
    const mc = lonLatToMerc(pt[0], pt[1])
    const fill = premultiply(parseCssColor(this.theme.marker, 1))
    const stroke = premultiply(parseCssColor(this.theme.markerStroke, 1))

    gl.useProgram(this.pointProg)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf)
    gl.enableVertexAttribArray(loc.aCorner)
    gl.vertexAttribPointer(loc.aCorner, 2, gl.FLOAT, false, 8, 0)

    gl.uniform3f(loc.uSphere, sp[0], sp[1], sp[2])
    gl.uniform2f(loc.uMerc, mc[0], mc[1])
    gl.uniformMatrix4fv(loc.uMain, false, mainMat)
    gl.uniformMatrix4fv(loc.uFallback, false, fallbackMat)
    gl.uniform4f(loc.uClip, clipPlane[0], clipPlane[1], clipPlane[2], clipPlane[3])
    gl.uniform1f(loc.uTransition, transition)
    gl.uniform2f(loc.uViewport, cssW, cssH)
    gl.uniform1f(loc.uOuterRadius, radius + strokeWidth + feather)
    gl.uniform4f(loc.uFill, fill[0], fill[1], fill[2], fill[3])
    gl.uniform4f(loc.uStroke, stroke[0], stroke[1], stroke[2], stroke[3])
    gl.uniform1f(loc.uRadius, radius)
    gl.uniform1f(loc.uStrokeWidth, strokeWidth)
    gl.uniform1f(loc.uFeather, feather)

    for (const wo of worldOffsets) {
      gl.uniform1f(loc.uWorldOffset, wo)
      gl.drawArrays(gl.TRIANGLES, 0, 6)
    }

    gl.disableVertexAttribArray(loc.aCorner)
  }
}
