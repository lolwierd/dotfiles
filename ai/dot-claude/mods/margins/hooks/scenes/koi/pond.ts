// The pond: a koi pond seen from directly above, drawn only in the margins
// beside the chat. The middle is still water and is left bare.
//
// The picture is pixel art. A pixel is 1/400 of the window's height on the
// desktop. Each margin is rasterised onto its own small grid and written out
// as horizontal runs, one path per colour. Nothing moves: a drawing is one
// moment, and where each koi is in it comes from the time alone.

import { DESKTOP_PATHS, MOBILE_PATHS } from './paths.js'

/** Everything the pond is drawn from. */
export type PondState = {
  /** When the drawing is made, ms since the epoch. */
  now: number
  /** A permission prompt or a question is waiting on the person. */
  waiting: boolean
}

export type Surface = 'desktop' | 'mobile'
export type Side = 'left' | 'right'

const TAU = Math.PI * 2
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]
const bayer = (x: number, y: number): number => BAYER[(y & 3) * 4 + (x & 3)] as number

// ---------------------------------------------------------------- colours

// Every colour is a class with a day value and a night value. A family is
// three neighbouring tones: lit, plain and shaded.
const INKS: [light: string, dark: string][] = [['none', 'none']]
const ink = (light: string, dark: string): number => INKS.push([light, dark]) - 1
const family = (light: [string, string, string], dark: [string, string, string]): number => {
  const first = ink(light[0], dark[0])

  ink(light[1], dark[1])
  ink(light[2], dark[2])

  return first
}

export const SHADOW = ink('#c9c0ab', '#080c18')
const RIPPLE = ink('#aebdc0', '#33456c')
const EYE = ink('#2a2622', '#04060c')
// at night the whites become a pale ink
const WHITE = family(['#ffffff', '#ffffff', '#e9e2d3'], ['#a9b6d2', '#9aa8c6', '#7f8db0'])
// white holds against the paper by a soft rim round the whole koi, fins and tail too
const RIM = ink('#c4b9a3', '#535f84')
const RED = family(['#f0714a', '#df4c2b', '#b23a20'], ['#a2523f', '#8a4233', '#643128'])
const SUMI = family(['#54535a', '#2b2b31', '#17171b'], ['#222b47', '#080b16', '#03050a'])
const GOLD = family(['#f8dd7c', '#eabb42', '#bf8a26'], ['#a38c50', '#8a733a', '#665428'])
const BRONZE = family(['#cdab79', '#ae8857', '#84633d'], ['#7a6a55', '#635542', '#483e32'])
const BLUE = family(['#b3c5d2', '#819cb2', '#56728b'], ['#60779a', '#495e7d', '#33435f'])
const ORANGE = family(['#f3a165', '#e17d3d', '#b85e2a'], ['#99694b', '#83543a', '#5f3e2e'])
// fins are thin: a fill and a darker ray
const FIN_WHITE = ink('#ffffff', '#909ebd')
const RAY_WHITE = ink('#e9e2d3', '#7f8db0')
const FIN_GOLD = ink('#f6e4a6', '#8c7c4f')
const RAY_GOLD = ink('#d6b25a', '#6a5a32')
const FIN_BRONZE = ink('#dcc49c', '#6e604d')
const RAY_BRONZE = ink('#b39368', '#51463a')
const PAD = family(['#adbf9b', '#91a680', '#748b67'], ['#35524c', '#294340', '#1c3033'])
const PETAL = ink('#fbeceb', '#a497b0')
const PETAL_SHADE = ink('#ecb9c1', '#7d6d8c')
const POLLEN = ink('#e4b94e', '#9b8447')
const GROUND = INKS.length

const NAMES = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'
const cls = (index: number): string => NAMES[index] as string

export const STYLE =
  `<style>.${cls(GROUND)}{fill:#f2ede2}` +
  INKS.slice(1)
    .map(([light], i) => `.${cls(i + 1)}{stroke:${light}}`)
    .join('') +
  `@media (prefers-color-scheme:dark){.${cls(GROUND)}{fill:#10172a}` +
  INKS.slice(1)
    .map(([, dark], i) => `.${cls(i + 1)}{stroke:${dark}}`)
    .join('') +
  `}</style>`

// ------------------------------------------------------------------ noise

function hash(ix: number, iy: number, seed: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed, 1442695041)

  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h ^= h >>> 16

  return (h >>> 0) / 4294967296
}

/** Smooth noise, 0 to 1. */
function noise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const fx = x - ix
  const fy = y - iy
  const sx = fx * fx * (3 - 2 * fx)
  const sy = fy * fy * (3 - 2 * fy)
  const top = hash(ix, iy, seed) * (1 - sx) + hash(ix + 1, iy, seed) * sx
  const bottom = hash(ix, iy + 1, seed) * (1 - sx) + hash(ix + 1, iy + 1, seed) * sx

  return top * (1 - sy) + bottom * sy
}

// ------------------------------------------------------------------- paths

/**
 * A closed swim path. `x` and `y` are a base loop plus one higher harmonic
 * each, in the margin's own frame: x is 0 at the chat's edge and grows toward
 * the window's edge, y grows downward. The koi's nose goes round once every
 * `minutes`.
 */
export type SwimPath = {
  cx: number
  cy: number
  ax: number
  ay: number
  bx: number
  by: number
  /** Phases of the two harmonics. */
  px: number
  py: number
  /** Which way round: 1 or -1. */
  turn: number
  minutes: number
  /** Where on the loop it is at time 0, in turns. */
  start: number
}

/** Where a koi is: its nose, its heading and how hard it is turning. */
export type Pose = { x: number; y: number; heading: number; curvature: number }

/** The pose on a swim path at an angle round it. */
export function poseAt(path: SwimPath, angle: number): Pose {
  const a = angle
  const x = path.cx + path.ax * Math.sin(a) + path.bx * Math.sin(2 * a + path.px)
  const y = path.cy + path.ay * Math.cos(a) + path.by * Math.cos(3 * a + path.py)
  const dx = path.ax * Math.cos(a) + 2 * path.bx * Math.cos(2 * a + path.px)
  const dy = -path.ay * Math.sin(a) - 3 * path.by * Math.sin(3 * a + path.py)
  const ddx = -path.ax * Math.sin(a) - 4 * path.bx * Math.sin(2 * a + path.px)
  const ddy = -path.ay * Math.cos(a) - 9 * path.by * Math.cos(3 * a + path.py)
  const speed = Math.hypot(dx, dy)

  return {
    x,
    y,
    heading: Math.atan2(path.turn * dy, path.turn * dx),
    curvature: (path.turn * (dx * ddy - dy * ddx)) / (speed * speed * speed),
  }
}

/** The angle round its path a koi has reached at a time. */
export function angleAt(path: SwimPath, now: number): number {
  const period = path.minutes * 60_000
  const turns = (((now % period) + period) % period) / period

  return path.turn * TAU * (turns + path.start)
}

// -------------------------------------------------------------------- koi

export type Variety = 'kohaku' | 'sanke' | 'tancho' | 'yamabuki' | 'chagoi' | 'asagi'

/** One koi: its variety, length nose to tail tip and greatest half-width, in pixels. */
export type Koi = { variety: Variety; length: number; girth: number; seed: number }

/** The hardest a body bends, in radians per pixel. */
export const MAX_BEND = 1 / 15
/** How far a fin reaches from the spine at most, in pixels, for a koi of a girth. */
export const reach = (girth: number): number => girth * 2.6 + 1

const BODY = 0.74 // of the length; the rest is the tail fin
const STEP = 0.5

type Spine = { n: number; x: Float64Array; y: Float64Array; nx: Float64Array; ny: Float64Array }

/**
 * The spine from nose to tail tip, a point every half pixel. The body lies
 * along the way the koi came, so it bends with the path's curvature; `sway`
 * adds the swimming wave, which grows toward the tail, at a phase.
 */
export function spineOf(pose: Pose, length: number, sway: number, phase: number): Spine {
  const n = Math.round(length / STEP) + 1
  const spine: Spine = { n, x: new Float64Array(n), y: new Float64Array(n), nx: new Float64Array(n), ny: new Float64Array(n) }
  const bend = Math.max(-MAX_BEND, Math.min(MAX_BEND, pose.curvature))
  let x = pose.x
  let y = pose.y

  for (let i = 0; i < n; i++) {
    const s = i * STEP
    const along = s / length
    const angle = pose.heading - bend * s + sway * along ** 1.3 * Math.sin(TAU * along * 0.95 - phase)
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)

    spine.x[i] = x
    spine.y[i] = y
    spine.nx[i] = -sin
    spine.ny[i] = cos
    x -= cos * STEP
    y -= sin * STEP
  }

  return spine
}

/** Half the body's width at a distance behind the nose. */
function halfWidth(koi: Koi, s: number): number {
  const u = s / (koi.length * BODY)

  if (u < 0.24) {
    return koi.girth * (1 - ((0.24 - u) / 0.24) ** 2.1) ** 0.62
  }

  return koi.girth * (1 - 0.68 * ((u - 0.24) / 0.76) ** 1.6)
}

type Blob = readonly [u: number, v: number, ru: number, rv: number]

/** Whether a point of the body is inside a patch; the edge wanders a little, as a real one does. */
function inBlob(blob: Blob, u: number, v: number, wobble: number): boolean {
  const du = (u - blob[0]) / blob[2]
  const dv = (v - blob[1]) / blob[3]

  return du * du + dv * dv < 1 + wobble
}

const anyBlob = (blobs: readonly Blob[], u: number, v: number, wobble: number): boolean => blobs.some(blob => inBlob(blob, u, v, wobble))

// Patches, in body terms: u from nose (0) to tail root (1), v across the back
// from -1 to 1, then how far each reaches along and across.
const KOHAKU_RED: readonly Blob[] = [
  [0.15, 0.05, 0.075, 0.62],
  [0.42, -0.15, 0.15, 1.5],
  [0.69, 0.35, 0.09, 1.1],
  [0.9, -0.3, 0.05, 1.2],
]
const SANKE_RED: readonly Blob[] = [
  [0.16, -0.05, 0.08, 0.7],
  [0.47, 0.25, 0.17, 1.4],
  [0.8, -0.35, 0.08, 1.2],
]
const SANKE_SUMI: readonly Blob[] = [
  [0.34, -0.55, 0.04, 0.4],
  [0.55, 0.5, 0.045, 0.42],
  [0.67, -0.25, 0.035, 0.36],
  [0.88, 0.3, 0.035, 0.6],
]
// the tancho's one mark: a round red crown
const TANCHO_RED: Blob = [0.185, 0, 0.08, 0.62]

/** What a pixel of the body is made of: a family, or one flat colour. */
function bodyInk(koi: Koi, u: number, v: number, s: number, t: number, x: number, y: number): { family: number; flat?: number } {
  const wobble = (noise(s * 0.55, t * 0.55, koi.seed) * 2 - 1) * 0.5

  switch (koi.variety) {
    case 'kohaku':
      return { family: anyBlob(KOHAKU_RED, u, v, wobble) ? RED : WHITE }
    case 'sanke':
      if (anyBlob(SANKE_SUMI, u, v, wobble * 0.6)) {
        return { family: SUMI }
      }

      return { family: anyBlob(SANKE_RED, u, v, wobble) ? RED : WHITE }
    case 'tancho':
      return { family: inBlob(TANCHO_RED, u, v, 0) ? RED : WHITE }
    case 'yamabuki':
      // a metallic back: a line of light along the head and shoulders
      return Math.abs(t) < 0.6 && u > 0.06 && u < 0.34 ? { family: GOLD, flat: GOLD } : { family: GOLD }
    case 'chagoi':
      // the faint net of large scales
      return u > 0.26 && Math.abs(v) < 0.8 && (x & 1) === 0 && (y & 1) === 0 && ((x + y) & 2) === 0 ? { family: BRONZE, flat: BRONZE + 2 } : { family: BRONZE }
    case 'asagi': {
      if (u < 0.2) {
        // a pale head with orange cheeks
        return Math.abs(v) > 0.55 && u > 0.09 ? { family: ORANGE } : { family: WHITE }
      }
      if (Math.abs(v) > 0.62) {
        return { family: ORANGE }
      }

      // the blue net of the back
      return { family: BLUE, flat: ((x + y) & 1) === 0 ? BLUE : BLUE + 2 }
    }
  }
}

/** The fill and ray of a fin, by how far out along it (0 at the root, 1 at the tip). */
function finInk(koi: Koi, out: number, x: number, y: number): [fill: number, ray: number] {
  switch (koi.variety) {
    case 'yamabuki':
      return [FIN_GOLD, RAY_GOLD]
    case 'chagoi':
      return [FIN_BRONZE, RAY_BRONZE]
    case 'asagi':
      return out * 16 < 6 + bayer(x, y) * 0.3 ? [ORANGE + 1, ORANGE + 2] : [FIN_WHITE, RAY_WHITE]
    default:
      return [FIN_WHITE, RAY_WHITE]
  }
}

// light falls from the upper left; shadows fall to the lower right
const LIGHT_X = -0.6
const LIGHT_Y = -0.8
const SHADOW_X = 3
const SHADOW_Y = 4

/** A paddle-shaped fin rooted on the flank: whether a point is in it, and how far out. */
function inFin(ds: number, dt: number, sweep: number, long: number, wide: number): number {
  const a = ds * Math.cos(sweep) + dt * Math.sin(sweep)
  const b = -ds * Math.sin(sweep) + dt * Math.cos(sweep)

  if (a < 0 || a > long) {
    return -1
  }
  const out = a / long
  const half = wide * Math.sin(Math.PI * out ** 0.6) ** 0.7

  return Math.abs(b) <= half ? (Math.abs(b) > half - 0.75 || out > 0.86 ? out + 2 : out) : -1
}

/** A pixel of a drawing: where, and which colour. */
export type Pixel = { x: number; y: number; ink: number }

/** A koi as pixels, in the frame its pose is in. */
export function drawKoi(koi: Koi, pose: Pose, sway: number, phase: number): Pixel[] {
  const spine = spineOf(pose, koi.length, sway, phase)
  const far = reach(koi.girth) + 1
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity

  for (let i = 0; i < spine.n; i++) {
    minX = Math.min(minX, spine.x[i] as number)
    maxX = Math.max(maxX, spine.x[i] as number)
    minY = Math.min(minY, spine.y[i] as number)
    maxY = Math.max(maxY, spine.y[i] as number)
  }
  const x0 = Math.floor(minX - far)
  const y0 = Math.floor(minY - far)
  const wide = Math.ceil(maxX + far) - x0 + 1
  const high = Math.ceil(maxY + far) - y0 + 1
  // for each pixel, the nearest point of the spine and the side it lies on
  const along = new Float32Array(wide * high).fill(-1)
  const across = new Float32Array(wide * high)
  const bodyLength = koi.length * BODY
  const pecRoot = bodyLength * 0.26
  const pecLong = bodyLength * 0.25
  const pelRoot = bodyLength * 0.55
  const pelLong = bodyLength * 0.15
  const tailWide = koi.girth * 1.2

  for (let i = 0; i < spine.n; i++) {
    const s = i * STEP
    const limit = s > bodyLength ? tailWide + 1 : s > pecRoot - 1 && s < pelRoot + pelLong + 1 ? far : halfWidth(koi, s) + 1
    const sx = spine.x[i] as number
    const sy = spine.y[i] as number
    const nx = spine.nx[i] as number
    const ny = spine.ny[i] as number

    for (let t = -limit; t <= limit; t += STEP) {
      const at = (Math.floor(sy + t * ny) - y0) * wide + (Math.floor(sx + t * nx) - x0)

      if ((along[at] as number) < 0 || Math.abs(t) < Math.abs(across[at] as number)) {
        along[at] = s
        across[at] = t
      }
    }
  }

  const pixels: Pixel[] = []

  for (let at = 0; at < along.length; at++) {
    const s = along[at] as number

    if (s < 0) {
      continue
    }
    const t = across[at] as number
    const x = x0 + (at % wide)
    const y = y0 + Math.floor(at / wide)
    const side = Math.abs(t)
    const i = Math.round(s / STEP)
    // how much this pixel's flank faces the light, -1 to 1
    const facing = Math.sign(t) * ((spine.nx[i] as number) * LIGHT_X + (spine.ny[i] as number) * LIGHT_Y)
    const grain = (bayer(x, y) + 0.5) / 16 - 0.5
    let inkAt = 0

    if (s <= bodyLength) {
      const half = Math.max(0.55, halfWidth(koi, s))

      if (side <= half) {
        const u = s / bodyLength
        const made = bodyInk(koi, u, t / koi.girth, s, t, x, y)
        const lit = facing * Math.min(1, side / half) + grain * 0.55

        if (side < 0.55 && u > 0.34 && u < 0.7) {
          // the dorsal fin, folded along the back
          inkAt = ((x + y) & 1) === 0 || made.family === WHITE ? made.family + 2 : made.family + 1
        } else if (made.flat !== undefined) {
          inkAt = lit < -0.45 ? made.family + 2 : made.flat
        } else {
          inkAt = lit > 0.4 ? made.family : lit < -0.34 || (side > half - 0.8 && facing < 0.1) ? made.family + 2 : made.family + 1
        }
      } else {
        // paired fins: the pectorals, then the small pelvics
        const pecAt = halfWidth(koi, pecRoot) * 0.7
        const pelAt = halfWidth(koi, pelRoot) * 0.8
        const pec = inFin(s - pecRoot, side - pecAt, 0.85, pecLong, pecLong * 0.42)
        const pel = pec >= 0 ? -1 : inFin(s - pelRoot, side - pelAt, 1.05, pelLong, pelLong * 0.4)
        const fin = pec >= 0 ? pec : pel

        if (fin >= 0) {
          const out = fin >= 2 ? fin - 2 : fin
          const [fill, ray] = finInk(koi, out, x, y)

          inkAt = fin >= 2 ? ray : fill
        }
      }
    } else {
      // the tail fin: it spreads, forks and thins toward the tips
      const q = (s - bodyLength) / (koi.length - bodyLength)
      const root = halfWidth(koi, bodyLength)
      const half = (root + (tailWide - root) * q ** 0.9) * (q > 0.9 ? 1 - 0.3 * ((q - 0.9) / 0.1) ** 2 : 1)
      const notch = q > 0.55 ? ((q - 0.55) / 0.45) ** 1.3 * tailWide * 0.62 : -1

      if (side <= half && side >= notch) {
        const [fill, ray] = finInk(koi, 0.35 + q * 0.65, x, y)
        const isEdge = q > 0.45 && (side > half - 0.8 || q > 0.95)

        if (side <= half) {
          inkAt = isEdge ? ray : fill
        }
      }
    }
    if (inkAt !== 0) {
      pixels.push({ x, y, ink: inkAt })
    }
  }

  // white, wherever it meets the water, is rimmed
  const held = new Set(pixels.map(pixel => pixel.y * 4096 + pixel.x))

  for (const pixel of pixels) {
    const isWhite = (pixel.ink >= WHITE && pixel.ink <= WHITE + 2) || pixel.ink === FIN_WHITE || pixel.ink === RAY_WHITE
    const at = pixel.y * 4096 + pixel.x

    if (isWhite && !(held.has(at - 1) && held.has(at + 1) && held.has(at - 4096) && held.has(at + 4096))) {
      pixel.ink = RIM
    }
  }

  // the eyes: one dark pixel on each side of the head
  const eyeAt = Math.round((bodyLength * 0.11) / STEP)
  const eyeOut = halfWidth(koi, eyeAt * STEP) * 0.82

  for (const sign of [-1, 1]) {
    const ex = Math.floor((spine.x[eyeAt] as number) + sign * eyeOut * (spine.nx[eyeAt] as number))
    const ey = Math.floor((spine.y[eyeAt] as number) + sign * eyeOut * (spine.ny[eyeAt] as number))
    const found = pixels.find(pixel => pixel.x === ex && pixel.y === ey)

    if (found !== undefined) {
      found.ink = EYE
    }
  }

  return pixels
}

// ------------------------------------------------------------------- pond

type Pad = { x: number; y: number; r: number; notch: number; bloom?: [dx: number, dy: number] }

/** One margin's pond edge: its size in pixels, its koi with their paths, and its lily pads. */
type Margin = { wide: number; high: number; koi: readonly Koi[]; paths: readonly SwimPath[]; pads: readonly Pad[] }

const KOHAKU: Koi = { variety: 'kohaku', length: 43, girth: 5.2, seed: 11 }
const TANCHO: Koi = { variety: 'tancho', length: 40, girth: 4.8, seed: 23 }
const YAMABUKI: Koi = { variety: 'yamabuki', length: 35, girth: 4.2, seed: 37 }
const ASAGI: Koi = { variety: 'asagi', length: 37, girth: 4.4, seed: 41 }
const SANKE: Koi = { variety: 'sanke', length: 38, girth: 4.7, seed: 53 }
const CHAGOI: Koi = { variety: 'chagoi', length: 44, girth: 5.6, seed: 67 }

/** The pond's edges on each surface. In a margin's frame x is 0 at the chat's edge. */
export const PONDS: Record<Surface, Record<Side, Margin>> = {
  desktop: {
    right: {
      wide: 153,
      high: 400,
      koi: [KOHAKU, TANCHO, YAMABUKI, ASAGI],
      paths: DESKTOP_PATHS.right,
      pads: [
        { x: 149, y: 104, r: 19, notch: 3.6 },
        { x: 136, y: 137, r: 9, notch: 1.9 },
        { x: 139, y: 393, r: 17, notch: 4.1, bloom: [-7, -9] },
      ],
    },
    left: {
      wide: 153,
      high: 400,
      koi: [SANKE, CHAGOI],
      paths: DESKTOP_PATHS.left,
      pads: [
        { x: 150, y: 232, r: 17, notch: 2.7, bloom: [-8, 5] },
        { x: 143, y: 262, r: 8, notch: 4.4 },
      ],
    },
  },
  mobile: {
    right: {
      wide: 112,
      high: 560,
      koi: [KOHAKU, YAMABUKI, ASAGI],
      paths: MOBILE_PATHS.right,
      pads: [{ x: 108, y: 150, r: 15, notch: 3.5, bloom: [-6, 4] }],
    },
    left: {
      wide: 112,
      high: 560,
      koi: [SANKE, CHAGOI, TANCHO],
      paths: MOBILE_PATHS.left,
      pads: [{ x: 109, y: 400, r: 14, notch: 2.6 }],
    },
  },
}

/**
 * Where a koi waits: nose toward the corner by the message box, on a ray out
 * of it. The right margin's koi crowd the corner; the left's hang further off.
 */
function waitingPose(near: boolean, index: number, count: number, margin: Margin): Pose {
  // the rays fan from along the foot of the window to straight up
  const ray = 0.2 + (index / Math.max(1, count - 1)) * (1.4 - 0.2)
  const off = near ? (index % 2 === 0 ? 26 : 63) : 68 + index * 30
  const cornerX = 12
  const cornerY = margin.high - 7

  return {
    x: cornerX + off * Math.cos(ray),
    y: cornerY - off * Math.sin(ray),
    heading: Math.atan2(Math.sin(ray), -Math.cos(ray)),
    curvature: (index % 2 === 0 ? 1 : -1) * 0.012,
  }
}

/**
 * Each koi of a margin as it is at a moment: its pose and its pixels, in the
 * margin's own pixels as they are drawn. The right margin has the chat at
 * x = 0; the left margin is its mirror, with the chat at x = wide.
 */
export function school(surface: Surface, side: Side, state: PondState): { koi: Koi; pose: Pose; pixels: Pixel[] }[] {
  const margin = PONDS[surface][side]

  return margin.koi.map((koi, index) => {
    const path = margin.paths[index] as SwimPath
    const swum = state.waiting ? waitingPose(side === 'right' || surface === 'mobile', index, margin.koi.length, margin) : poseAt(path, angleAt(path, state.now))
    const pose = side === 'left' ? { x: margin.wide - swum.x, y: swum.y, heading: Math.PI - swum.heading, curvature: -swum.curvature } : swum
    // the swimming wave is somewhere else in its beat at every drawing
    const beat = TAU * hash(Math.floor(state.now / 1000), index, koi.seed)

    return { koi, pose, pixels: drawKoi(koi, pose, state.waiting ? 0.3 : 0.5, beat) }
  })
}

/** A dithered ring on the water. */
function ripple(put: (x: number, y: number, ink: number) => void, cx: number, cy: number, radius: number, density: number): void {
  for (let y = Math.floor(cy - radius - 1); y <= cy + radius + 1; y++) {
    for (let x = Math.floor(cx - radius - 1); x <= cx + radius + 1; x++) {
      if (Math.abs(Math.hypot(x + 0.5 - cx, y + 0.5 - cy) - radius) < 0.55 && bayer(x, y) < density) {
        put(x, y, RIPPLE)
      }
    }
  }
}

/** One margin, as the paths of an svg in the margin's own pixels. */
function drawMargin(surface: Surface, side: Side, state: PondState): string {
  const margin = PONDS[surface][side]
  const { wide, high } = margin
  const grid = new Uint8Array(wide * high)
  const put = (x: number, y: number, inkAt: number): void => {
    if (x >= 0 && x < wide && y >= 0 && y < high) {
      grid[y * wide + x] = inkAt
    }
  }
  const shade = (x: number, y: number): void => {
    if (((x + y) & 1) === 0) {
      put(x, y, SHADOW)
    }
  }
  const fish = school(surface, side, state)
  const still = stillOf(surface, side)

  // shadows on the pond floor, under everything
  for (const { pixels } of fish) {
    for (const pixel of pixels) {
      shade(pixel.x + SHADOW_X, pixel.y + SHADOW_Y)
    }
  }
  for (const pixel of still.shadows) {
    shade(pixel.x, pixel.y)
  }

  // rings where a koi touches the surface
  if (state.waiting) {
    const count = side === 'right' || surface === 'mobile' ? 2 : 1

    for (let i = 0; i < count; i++) {
      const at = fish[i * 2] ?? fish[0]

      if (at !== undefined) {
        const rx = at.pose.x + Math.cos(at.pose.heading) * 5
        const ry = at.pose.y + Math.sin(at.pose.heading) * 5

        ripple(put, rx, ry, 5, 8)
        ripple(put, rx, ry, 9.5, 5)
        if (i === 0) {
          ripple(put, rx, ry, 14, 3)
        }
      }
    }
  } else {
    // now and then one koi has just touched the surface
    const spell = Math.floor(state.now / 420_000)
    const which = Math.floor(hash(spell, 1, wide) * fish.length * 1.6)
    const at = fish[which]

    if (at !== undefined) {
      const rx = at.pose.x + Math.cos(at.pose.heading) * 4
      const ry = at.pose.y + Math.sin(at.pose.heading) * 4

      ripple(put, rx, ry, 5, 7)
      ripple(put, rx, ry, 10, 4)
    }
  }

  for (const { pixels } of fish) {
    for (const pixel of pixels) {
      put(pixel.x, pixel.y, pixel.ink)
    }
  }

  // lily pads float over the koi
  for (const pixel of still.pads) {
    put(pixel.x, pixel.y, pixel.ink)
  }

  return runs(grid, wide, high)
}

type Still = { shadows: Pixel[]; pads: Pixel[] }
const STILL = new Map<string, Still>()

/** What never changes in a margin: its lily pads, and their shadows. Made once. */
function stillOf(surface: Surface, side: Side): Still {
  const key = `${surface} ${side}`
  const held = STILL.get(key)

  if (held !== undefined) {
    return held
  }
  const margin = PONDS[surface][side]
  const flip = side === 'left'
  const made: Still = { shadows: [], pads: [] }

  for (const given of margin.pads) {
    const pad: Pad = flip ? { ...given, x: margin.wide - given.x, notch: Math.PI - given.notch, bloom: given.bloom && [-given.bloom[0], given.bloom[1]] } : given

    for (let y = Math.floor(pad.y - pad.r); y <= pad.y + pad.r; y++) {
      for (let x = Math.floor(pad.x - pad.r); x <= pad.x + pad.r; x++) {
        if (inPad(pad, x, y)) {
          made.shadows.push({ x: x + 2, y: y + 3, ink: SHADOW })
          made.pads.push({ x, y, ink: padInk(pad, x, y) })
        }
      }
    }
    if (pad.bloom !== undefined) {
      bloom((x, y, inkAt) => made.pads.push({ x, y, ink: inkAt }), Math.round(pad.x + pad.bloom[0]), Math.round(pad.y + pad.bloom[1]))
    }
  }
  STILL.set(key, made)

  return made
}

function inPad(pad: Pad, x: number, y: number): boolean {
  const dx = x + 0.5 - pad.x
  const dy = y + 0.5 - pad.y
  const d = Math.hypot(dx, dy)

  if (d > pad.r) {
    return false
  }
  // the notch: a narrow wedge cut to the middle
  const off = Math.abs(((Math.atan2(dy, dx) - pad.notch + Math.PI * 3) % TAU) - Math.PI)

  return d < 1.5 || off > 0.24
}

function padInk(pad: Pad, x: number, y: number): number {
  const dx = x + 0.5 - pad.x
  const dy = y + 0.5 - pad.y
  const d = Math.hypot(dx, dy)
  const lit = (dx * LIGHT_X + dy * LIGHT_Y) / pad.r + ((bayer(x, y) + 0.5) / 16 - 0.5) * 0.9
  // veins run from the middle to the rim
  const spoke = (((Math.atan2(dy, dx) - pad.notch + TAU * 2) % TAU) / TAU) * 9
  const isVein = d > 2 && d < pad.r - 2 && Math.abs(spoke - Math.round(spoke)) * d * 0.7 < 0.42 && ((x + y) & 1) === 0

  if (isVein) {
    return PAD
  }
  if (d > pad.r - 1.1 && dx * LIGHT_X + dy * LIGHT_Y < 0) {
    return PAD + 2
  }

  return lit > 0.3 ? PAD : lit < -0.42 ? PAD + 2 : PAD + 1
}

// a small water lily, seen from above
const BLOOM = ['..p.p..', '.pPpPp.', 'pPpopPp', '.poYop.', 'pPpopPp', '.pPpPp.', '..p.p..']

function bloom(put: (x: number, y: number, ink: number) => void, cx: number, cy: number): void {
  BLOOM.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      const mark = row[i]
      const inkAt = mark === 'p' ? PETAL : mark === 'P' ? PETAL_SHADE : mark === 'o' ? PETAL : mark === 'Y' ? POLLEN : 0

      if (inkAt !== 0) {
        put(cx - 3 + i, cy - 3 + j, inkAt)
      }
    }
  })
}

/** A grid as horizontal runs: one path per colour. */
export function runs(grid: Uint8Array, wide: number, high: number): string {
  const paths: string[] = INKS.map(() => '')

  for (let y = 0; y < high; y++) {
    let x = 0

    while (x < wide) {
      const inkAt = grid[y * wide + x] as number

      if (inkAt === 0) {
        x++
        continue
      }
      let end = x + 1

      while (end < wide && grid[y * wide + end] === inkAt) {
        end++
      }
      paths[inkAt] += `M${x} ${y}h${end - x}`
      x = end
    }
  }

  return `<g transform="translate(0 .5)" fill="none">${paths.map((d, i) => (d === '' ? '' : `<path class="${cls(i)}" d="${d}"/>`)).join('')}</g>`
}

/** The pond for a surface: a whole, still svg. */
export function draw(surface: Surface, state: PondState): string {
  const { left, right } = PONDS[surface]
  const pin = surface === 'desktop' ? 'YMax' : 'YMid'

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" shape-rendering="crispEdges">${STYLE}` +
    `<rect class="${cls(GROUND)}" width="100%" height="100%"/>` +
    `<svg viewBox="0 0 ${left.wide} ${left.high}" preserveAspectRatio="xMin${pin} meet">${drawMargin(surface, 'left', state)}</svg>` +
    `<svg viewBox="0 0 ${right.wide} ${right.high}" preserveAspectRatio="xMax${pin} meet">${drawMargin(surface, 'right', state)}</svg>` +
    `</svg>`
  )
}

export function describe(state: PondState): string {
  return state.waiting
    ? 'Koi: a pond seen from above, its koi gathered by the message box, waiting on you'
    : 'Koi: a pond seen from above, a few koi swimming along its edges'
}
