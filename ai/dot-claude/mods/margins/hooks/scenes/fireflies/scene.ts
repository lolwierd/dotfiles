// Synchronous fireflies: a twig of a Western Ghats shrub leans into the right
// margin, and fireflies rest on its leaves. By day they are drab beetles seen
// from above; in the dark each is a two-by-two dot of light, or nothing.
//
// The picture is pixel art: a pixel is 1/400 of the window's height on the
// desktop. Each margin is rasterised onto its own small grid and written out
// as horizontal runs, one path per colour. Nothing moves: a drawing is one
// moment, made from the time, the date and the session's state alone.

import type { Scene, SceneState } from './contract.js'

export type Surface = 'desktop' | 'mobile'
export type Side = 'left' | 'right'
export type Pixel = { x: number; y: number; ink: number }

const TAU = Math.PI * 2
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]
const bayer = (x: number, y: number): number => BAYER[(y & 3) * 4 + (x & 3)] as number

function hash(a: number, b: number, c: number): number {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 1442695041)

  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h ^= h >>> 16

  return (h >>> 0) / 4294967296
}

// ------------------------------------------------------------------- time

const IST = 5.5 * 3600_000
const DAY = 86_400_000

/** The moment in India: hour of the day, day of the year from 1, and a day number. */
function moment(now: number): { hour: number; doy: number; dayNo: number } {
  const local = now + IST
  const date = new Date(local)
  const start = Date.UTC(date.getUTCFullYear(), 0, 1)

  return {
    hour: date.getUTCHours() + date.getUTCMinutes() / 60,
    doy: Math.floor((local - start) / DAY) + 1,
    dayNo: Math.floor(local / DAY),
  }
}

/** A value read off a line through points, by the day of the year. */
function along(points: readonly (readonly [number, number])[], doy: number): number {
  for (let i = 1; i < points.length; i++) {
    const [d1, v1] = points[i] as [number, number]
    const [d0, v0] = points[i - 1] as [number, number]

    if (doy <= d1) {
      return v0 + ((v1 - v0) * (doy - d0)) / (d1 - d0)
    }
  }

  return (points[points.length - 1] as [number, number])[1]
}

// Few in the cold dry months, a crowd from mid-May to late June, some through the rains.
const SEASON = [[1, 5], [60, 5], [105, 7], [128, 9], [136, 14], [150, 18], [165, 19], [176, 16], [184, 12], [215, 11], [260, 10], [290, 8], [320, 7], [345, 5], [366, 5]] as const

/** How many fireflies are about on a date. */
export function countOn(now: number): number {
  const { doy, dayNo } = moment(now)

  return Math.max(3, Math.round(along(SEASON, doy) + hash(dayNo, 7, 3) * 2 - 1))
}

/** How lit the moon is, 0 at new to 1 at full. */
function moonlight(now: number): number {
  const age = (((now - Date.UTC(2000, 0, 6, 18, 14)) / DAY) % 29.530588 + 29.530588) % 29.530588

  return (1 - Math.cos((age / 29.530588) * TAU)) / 2
}

// ---------------------------------------------------------------- colours

const rgb = (hex: string): [number, number, number] => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)]
const mix = (a: string, b: string, t: number): string => {
  const [ar, ag, ab] = rgb(a)
  const [br, bg, bb] = rgb(b)
  const to = (x: number, y: number): string => Math.round(x + (y - x) * t).toString(16).padStart(2, '0')

  return `#${to(ar, br)}${to(ag, bg)}${to(ab, bb)}`
}

// Every colour is a class. Its day and night values are worked out at each
// drawing, since the light changes with the hour, the season and the moon.
type Tone = { day: string; night: string; moon?: string; kind?: 'leaf' | 'old' | 'fixed' }
const INKS: Tone[] = [{ day: 'none', night: 'none' }]
const ink = (tone: Tone): number => INKS.push(tone) - 1
const family = (day: [string, string, string], night: [string, string, string], moon: [string, string, string], kind?: Tone['kind']): number => {
  const first = ink({ day: day[0], night: night[0], moon: moon[0], kind })

  ink({ day: day[1], night: night[1], moon: moon[1], kind })
  ink({ day: day[2], night: night[2], moon: moon[2], kind })

  return first
}

const SHADOW = ink({ day: '#cdc4af', night: '#0a0f1d', kind: 'fixed' })
const TWIG = family(['#a48f72', '#836f57', '#5f5040'], ['#39394a', '#2a2b3c', '#1b1d2e'], ['#47475a', '#33354a', '#212438'])
// a family is lit, plain and shaded; then come its vein and its deepest tone
const LEAF = family(['#aabd8e', '#879f74', '#677f5d'], ['#21383c', '#192d35', '#13222d'], ['#2f4d4b', '#233d41', '#192e36'], 'leaf')
const LEAF_VEIN = ink({ day: '#c6d2aa', night: '#31504d', moon: '#44685f', kind: 'leaf' })
const LEAF_DEEP = ink({ day: '#566d50', night: '#0f1c27', moon: '#13232d', kind: 'leaf' })
// older leaves: yellower, and ochre by the end of the dry months
const OLD = family(['#b4bb8c', '#959f70', '#747f59'], ['#283e3b', '#1f3234', '#17262d'], ['#38544b', '#2a4241', '#1d3136'], 'old')
const OLD_VEIN = ink({ day: '#cdd3a8', night: '#35504a', moon: '#48685c', kind: 'old' })
const OLD_DEEP = ink({ day: '#626d4c', night: '#101c26', moon: '#14232c', kind: 'old' })
// fallen leaves, dry
const DRY = family(['#cdb588', '#b0966a', '#8c7451'], ['#34344a', '#28293d', '#1c1e31'], ['#424257', '#323348', '#232539'])
const DRY_VEIN = ink({ day: '#ddcba4', night: '#40405a', moon: '#525268' })
const DRY_DEEP = ink({ day: '#75603f', night: '#141627' })
// the one bright colour by day is the beetle's shield; by night, its light
const SHIELD = ink({ day: '#e88f6c', night: '#262633', kind: 'fixed' })
const WINGCASE = ink({ day: '#40372f', night: '#0e1722', kind: 'fixed' })
const EDGE = ink({ day: '#dac697', night: '#16232d', kind: 'fixed' })
const LAMP_ON = ink({ day: '#40372f', night: '#d8f27a', kind: 'fixed' })
// a flash that is only starting or dying away
const LAMP_DIM = ink({ day: '#40372f', night: '#8ea45a', kind: 'fixed' })
const LAMP_OFF = ink({ day: '#40372f', night: '#0e1722', kind: 'fixed' })
const SUTURE = ink({ day: '#6e5f4e', night: '#0e1722', kind: 'fixed' })
const FEELER = ink({ day: '#5a4c40', night: '#15222c', kind: 'fixed' })
const WING = ink({ day: '#d9d2c0', night: '#18203a', kind: 'fixed' })
const DROP = ink({ day: '#ffffff', night: '#6e80a8', kind: 'fixed' })
const DROP_RIM = ink({ day: '#a9bcc0', night: '#33456c', kind: 'fixed' })
const GROUND = INKS.length

const NAMES = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'
const cls = (index: number): string => NAMES[index] as string

/** The stylesheet for a moment: warm at the ends of the day, yellowing through the dry months, brighter under a full moon. */
function styleAt(now: number): string {
  const { hour, doy } = moment(now)
  // how warm the daylight is: low sun morning and evening
  const warm = hour >= 5.5 && hour < 9 ? (9 - hour) / 3.5 : hour >= 15.5 && hour < 19 ? (hour - 15.5) / 3.5 : 0
  const late = hour >= 19 || hour < 5.5 ? 1 : 0
  // the dry months: December to April, deepest in March
  const dry = along([[1, 0.55], [75, 1], [120, 0.7], [150, 0.15], [170, 0], [300, 0], [335, 0.3], [366, 0.55]], doy)
  // the rains make the leaves fresher
  const wet = along([[1, 0], [150, 0], [180, 1], [260, 1], [300, 0], [366, 0]], doy)
  const moon = moonlight(now)
  const day = (tone: Tone): string => {
    let c = tone.day

    if (tone.kind === 'leaf') {
      c = mix(mix(c, '#b3ab78', dry * 0.22), '#7fa878', wet * 0.18)
    } else if (tone.kind === 'old') {
      c = mix(mix(c, '#cfae62', dry * 0.6), '#86a578', wet * 0.2)
    }
    if (tone.kind !== 'fixed') {
      c = mix(mix(c, '#e9b877', warm * 0.2), '#8f93a8', late * 0.1)
    }

    return c
  }
  const night = (tone: Tone): string => (tone.moon === undefined ? tone.night : mix(tone.night, tone.moon, moon))
  const rule = (pick: (tone: Tone) => string): string =>
    INKS.slice(1)
      .map((tone, i) => `.${cls(i + 1)}{stroke:${pick(tone)}}`)
      .join('')

  return `<style>.${cls(GROUND)}{fill:#f2ede2}${rule(day)}@media (prefers-color-scheme:dark){.${cls(GROUND)}{fill:#10172a}${rule(night)}}</style>`
}

// ------------------------------------------------------------------- twig

// light falls from the upper left; shadows fall to the lower right
const LIGHT_X = -0.6
const LIGHT_Y = -0.8
const SHADOW_X = 3
const SHADOW_Y = 4
const STEP = 0.5

type Kind = 0 | 1 | 2 // fresh, old, dry
const TONES = [LEAF, OLD, DRY]
const VEINS = [LEAF_VEIN, OLD_VEIN, DRY_VEIN]
const DEEPS = [LEAF_DEEP, OLD_DEEP, DRY_DEEP]

/** A leaf as it is asked for: where its stalk ends, which way it points, its size. */
type LeafSpec = { x: number; y: number; angle: number; length: number; width: number; kind: Kind; droop?: number; bite?: [u: number, v: number, r: number]; lying?: boolean; from?: number }
type Leaf = LeafSpec & { n: number; sx: Float64Array; sy: Float64Array; sa: Float64Array; pixels: Pixel[]; tipX: number; tipY: number }

/** Half a leaf's width at a place along it: narrow at the stalk, widest before the middle, drawn out to a drip tip. */
function halfWidth(leaf: LeafSpec, u: number): number {
  if (u <= 0 || u >= 1) {
    return 0
  }

  return Math.max(0.5, leaf.width * Math.sin(Math.PI * u ** 0.78) ** 0.9)
}

function makeLeaf(spec: LeafSpec): Leaf {
  const n = Math.round(spec.length / STEP) + 1
  const leaf: Leaf = { ...spec, n, sx: new Float64Array(n), sy: new Float64Array(n), sa: new Float64Array(n), pixels: [], tipX: 0, tipY: 0 }
  // a leaf hangs: it curves a little toward straight down along its length
  const bend = spec.lying ? 0.016 : (spec.droop ?? 0.011) * Math.sin(Math.PI / 2 - spec.angle)
  let x = spec.x
  let y = spec.y
  const found = new Map<number, [s: number, t: number, i: number]>()

  for (let i = 0; i < n; i++) {
    const a = spec.angle + bend * i * STEP

    leaf.sx[i] = x
    leaf.sy[i] = y
    leaf.sa[i] = a
    const half = halfWidth(spec, (i * STEP) / spec.length)

    for (let t = -half; t <= half; t += STEP) {
      const at = Math.floor(y + t * Math.cos(a)) * 4096 + Math.floor(x - t * Math.sin(a))
      const held = found.get(at)

      if (held === undefined || Math.abs(t) < Math.abs(held[1])) {
        found.set(at, [i * STEP, t, i])
      }
    }
    x += Math.cos(a) * STEP
    y += Math.sin(a) * STEP
  }
  leaf.tipX = x
  leaf.tipY = y
  const tone = TONES[spec.kind] as number
  const vein = VEINS[spec.kind] as number

  for (const [at, [s, t, i]] of found) {
    const px = at % 4096
    const py = Math.floor(at / 4096)
    const u = s / spec.length
    const half = halfWidth(spec, u)
    const side = Math.abs(t)

    if (spec.bite !== undefined && Math.hypot(s - spec.bite[0] * spec.length, t - spec.bite[1] * spec.width) < spec.bite[2]) {
      continue
    }
    const a = leaf.sa[i] as number
    const facing = Math.sign(t) * (-Math.sin(a) * LIGHT_X + Math.cos(a) * LIGHT_Y)
    const grain = (bayer(px, py) + 0.5) / 16 - 0.5
    const lit = facing * (0.42 + 0.58 * Math.min(1, side / Math.max(1, half))) + grain * 0.62 - (u < 0.16 ? 0.25 : 0)
    let inkAt = lit > 0.3 ? tone : lit < -0.3 ? tone + 2 : tone + 1

    // the far edge, away from the light, is in shade
    if (side > half - 0.9 && facing < -0.15 && half > 1.5) {
      inkAt = tone + 2
    }
    // side veins leave the midrib and sweep forward to the margin
    const gap = Math.max(4.2, spec.length / 8)
    const reach = (s - side * 0.85) / gap
    const off = Math.abs(reach - Math.round(reach)) * gap

    if (off < 0.5 && side > 0.9 && side < half - 1 && u > 0.1 && u < 0.86 && ((px + py) & 1) === 0) {
      inkAt = Math.min(tone + 2, inkAt + 1)
    }
    if (side < 0.5 && u < 0.93) {
      inkAt = vein
    }
    leaf.pixels.push({ x: px, y: py, ink: inkAt })
  }
  leaf.pixels.sort((p, q) => p.y - q.y || p.x - q.x)

  return leaf
}

/** A point of a leaf's blade: `u` along it, `v` across it from -1 to 1. */
function onLeaf(leaf: Leaf, u: number, v: number): { x: number; y: number; angle: number } {
  const i = Math.max(0, Math.min(leaf.n - 1, Math.round((u * leaf.length) / STEP)))
  const a = leaf.sa[i] as number
  const t = v * leaf.width

  return { x: (leaf.sx[i] as number) - t * Math.sin(a), y: (leaf.sy[i] as number) + t * Math.cos(a), angle: a }
}

/** A stem: a smooth line through points, thinning from one end to the other, with leaves set along it. */
type Stem = {
  points: readonly (readonly [number, number])[]
  thick: readonly [number, number]
  /** Where along it, which side, how far it stands off, how long and wide, and which kind. */
  leaves: readonly { at: number; side: 1 | -1; spread: number; length: number; width: number; kind?: Kind; bite?: [number, number, number]; droop?: number }[]
}

type Sprig = { stems: readonly Stem[]; fallen: readonly LeafSpec[] }
type Margin = { wide: number; high: number; sprig: Sprig }

/** Points every half pixel along a smooth line through the given ones. */
function trace(points: readonly (readonly [number, number])[]): { x: number; y: number; a: number }[] {
  const out: { x: number; y: number; a: number }[] = []
  const at = (i: number): readonly [number, number] => points[Math.max(0, Math.min(points.length - 1, i))] as [number, number]

  for (let i = 0; i < points.length - 1; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)]
    const steps = Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / STEP)

    for (let k = 0; k < steps; k++) {
      const t = k / steps
      const f = (j: 0 | 1): number => 0.5 * (2 * p1[j] + (p2[j] - p0[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t * t + (3 * p1[j] - p0[j] - 3 * p2[j] + p3[j]) * t * t * t)
      const d = (j: 0 | 1): number => 0.5 * (p2[j] - p0[j] + 2 * (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t + 3 * (3 * p1[j] - p0[j] - 3 * p2[j] + p3[j]) * t * t)

      out.push({ x: f(0), y: f(1), a: Math.atan2(d(1), d(0)) })
    }
  }

  return out
}

type Still = { leaves: Leaf[]; fallen: Leaf[]; twig: Pixel[] }
const STILL = new Map<string, Still>()
const PETIOLE = 3.5

/** What never changes in a margin: its twig and its leaves. Made once. */
function stillOf(surface: Surface, side: Side): Still {
  const key = `${surface} ${side}`
  const held = STILL.get(key)

  if (held !== undefined) {
    return held
  }
  const { sprig } = MARGINS[surface][side]
  const made: Still = { leaves: [], fallen: sprig.fallen.map(makeLeaf), twig: [] }
  const wood = new Map<number, number>()
  const dab = (x: number, y: number, inkAt: number): void => {
    const at = Math.floor(y) * 4096 + Math.floor(x)

    // a lit pixel is never overwritten by a shaded one
    if (!wood.has(at) || inkAt < (wood.get(at) as number)) {
      wood.set(at, inkAt)
    }
  }

  for (const stem of sprig.stems) {
    const line = trace(stem.points)

    line.forEach((p, i) => {
      const thick = stem.thick[0] + ((stem.thick[1] - stem.thick[0]) * i) / line.length

      dab(p.x, p.y, thick > 1.6 ? TWIG : TWIG + 1)
      if (thick > 1.6) {
        dab(p.x, p.y + 1, TWIG + 2)
      }
      if (thick > 2.6) {
        dab(p.x, p.y + 1, TWIG + 1)
        dab(p.x, p.y + 2, TWIG + 2)
      }
    })
    for (const set of stem.leaves) {
      const p = line[Math.min(line.length - 1, Math.round(set.at * (line.length - 1)))] as { x: number; y: number; a: number }
      const angle = p.a + set.side * set.spread

      for (let s = 0; s < PETIOLE; s += STEP) {
        dab(p.x + Math.cos(angle) * s, p.y + Math.sin(angle) * s, TWIG + 1)
      }
      made.leaves.push(makeLeaf({ x: p.x + Math.cos(angle) * PETIOLE, y: p.y + Math.sin(angle) * PETIOLE, angle, length: set.length, width: set.width, kind: set.kind ?? 0, bite: set.bite, droop: set.droop }))
    }
  }
  for (const [at, inkAt] of wood) {
    made.twig.push({ x: at % 4096, y: Math.floor(at / 4096), ink: inkAt })
  }
  STILL.set(key, made)

  return made
}

// The twigs. Right margins have the chat at x = 0 and the window's edge at
// x = wide; left margins have the window's edge at x = 0.
const MARGINS: Record<Surface, Record<Side, Margin>> = {
  desktop: {
    right: {
      wide: 153,
      high: 400,
      sprig: {
        stems: [
          {
            points: [[158, 166], [132, 180], [106, 206], [82, 242], [62, 282], [46, 318], [36, 340]],
            thick: [3, 1.2],
            leaves: [
              { at: 0.1, side: -1, spread: 1.0, length: 33, width: 7, kind: 1 },
              { at: 0.2, side: 1, spread: 0.95, length: 36, width: 7.5 },
              { at: 0.42, side: 1, spread: 0.9, length: 38, width: 8, bite: [0.55, -1.05, 3.4] },
              { at: 0.54, side: -1, spread: 0.95, length: 37, width: 7.5 },
              { at: 0.66, side: 1, spread: 0.9, length: 35, width: 7.5 },
              { at: 0.8, side: -1, spread: 0.85, length: 35, width: 7 },
              { at: 0.9, side: 1, spread: 0.95, length: 30, width: 6.5, kind: 1 },
              { at: 1, side: -1, spread: 0.14, length: 40, width: 7.5 },
            ],
          },
          {
            points: [[119, 192], [100, 176], [80, 168], [62, 168]],
            thick: [1.5, 1],
            leaves: [
              { at: 0.4, side: 1, spread: 1.0, length: 26, width: 6 },
              { at: 0.62, side: -1, spread: 0.9, length: 28, width: 6, kind: 1 },
              { at: 1, side: 1, spread: 0.2, length: 30, width: 6.5 },
            ],
          },
        ],
        fallen: [],
      },
    },
    left: {
      wide: 153,
      high: 400,
      sprig: {
        stems: [
          {
            points: [[-4, 286], [16, 292], [36, 306], [50, 324]],
            thick: [2, 1],
            leaves: [
              { at: 0.3, side: -1, spread: 0.95, length: 27, width: 6 },
              { at: 0.55, side: 1, spread: 0.9, length: 29, width: 6.5, kind: 1 },
              { at: 0.85, side: -1, spread: 0.85, length: 26, width: 6 },
              { at: 1, side: 1, spread: 0.1, length: 32, width: 6.5 },
            ],
          },
        ],
        fallen: [
          { x: 80, y: 391, angle: -0.3, length: 34, width: 5, kind: 2, lying: true },
          { x: 26, y: 378, angle: 0.45, length: 27, width: 5, kind: 2, lying: true, from: 1 },
          { x: 124, y: 372, angle: 2.5, length: 22, width: 5, kind: 2, lying: true, from: 2 },
        ],
      },
    },
  },
  mobile: {
    right: {
      wide: 112,
      high: 560,
      sprig: {
        stems: [
          {
            points: [[116, 370], [96, 384], [78, 410], [62, 444], [48, 478], [38, 500]],
            thick: [2.6, 1.2],
            leaves: [
              { at: 0.14, side: -1, spread: 1.0, length: 30, width: 6.5, kind: 1 },
              { at: 0.3, side: 1, spread: 0.95, length: 32, width: 7 },
              { at: 0.5, side: 1, spread: 0.9, length: 33, width: 7 },
              { at: 0.68, side: -1, spread: 0.9, length: 32, width: 7 },
              { at: 0.84, side: 1, spread: 0.95, length: 30, width: 6.5, kind: 1 },
              { at: 1, side: -1, spread: 0.2, length: 38, width: 7.5 },
            ],
          },
        ],
        fallen: [],
      },
    },
    left: {
      wide: 112,
      high: 560,
      sprig: {
        stems: [
          {
            points: [[-4, 452], [14, 458], [30, 472], [40, 488]],
            thick: [2, 1],
            leaves: [
              { at: 0.35, side: -1, spread: 0.95, length: 25, width: 5.5 },
              { at: 0.7, side: 1, spread: 0.9, length: 26, width: 6, kind: 1 },
              { at: 1, side: -1, spread: 0.1, length: 29, width: 6 },
            ],
          },
        ],
        fallen: [
          { x: 56, y: 551, angle: -0.3, length: 32, width: 5.5, kind: 2, lying: true },
          { x: 14, y: 540, angle: 0.5, length: 22, width: 5, kind: 2, lying: true, from: 1 },
        ],
      },
    },
  },
}

// ---------------------------------------------------------------- beetles

const LONG = 9

/**
 * A firefly from above, as pixels: its middle, the way its head points, and
 * whether it is on the wing. It is five pixels across and nine long, with two
 * feelers. The heading snaps to the eight compass points and the middle to a
 * pixel's centre, so the small shape stays crisp.
 */
export function drawBeetle(atX: number, atY: number, toward: number, lit: number, flying: boolean): Pixel[] {
  const heading = (Math.round(toward / (Math.PI / 4)) * Math.PI) / 4
  const cos = Math.cos(heading)
  const sin = Math.sin(heading)
  const cx = Math.floor(atX) + 0.5
  const cy = Math.floor(atY) + 0.5
  const pixels: Pixel[] = []
  const far = flying ? 9 : 8
  // on a diagonal the pixel rows lie closer together, so the bands are cut finer
  const slant = Math.abs(cos * sin) > 0.1
  const rim = slant ? 1.2 : 1.5

  for (let y = Math.floor(cy) - far; y <= Math.floor(cy) + far; y++) {
    for (let x = Math.floor(cx) - far; x <= Math.floor(cx) + far; x++) {
      const dx = x + 0.5 - cx
      const dy = y + 0.5 - cy
      const s = LONG / 2 - (dx * cos + dy * sin)
      const t = Math.abs(-dx * sin + dy * cos)
      let inkAt = 0

      if (s < 0) {
        // two feelers, spread forward
        if (s >= (slant ? -1.45 : -2) && Math.abs(t - (1.55 - s * 0.9)) < 0.5) {
          inkAt = FEELER
        }
      } else if (s < 1) {
        inkAt = t < 1.5 ? SHIELD : 0
      } else if (s < 3) {
        // the shield over the head, a dark spot at its back
        inkAt = t >= 2.5 ? 0 : s >= 2 && t < 0.5 ? WINGCASE : SHIELD
      } else if (s < LONG) {
        if (flying) {
          // wing cases lifted and spread, the soft wings a blur between them and the body
          const open = (s - 3) * 1.1

          if (t < 1.5) {
            inkAt = WINGCASE
          } else if (Math.abs(t - open - 1) < 0.72 && s < LONG - 1.5) {
            inkAt = EDGE
          } else if (t < open + 1 && s < LONG - 1.5 && ((x + y) & 1) === 0) {
            inkAt = WING
          }
        } else if (s < LONG - 1) {
          // dark wing cases with pale edges, and the seam where they meet
          inkAt = t >= 2.5 ? 0 : t > rim ? EDGE : t < 0.5 ? SUTURE : WINGCASE
        } else {
          inkAt = t >= 1.5 ? 0 : t > 0.5 ? EDGE : WINGCASE
        }
      }
      if (inkAt !== 0) {
        pixels.push({ x, y, ink: inkAt })
      }
    }
  }
  // the lamp: the last of the belly, two pixels by two
  const lx = Math.round(cx - cos * 3.5 + sin * 0.5 - 1)
  const ly = Math.round(cy - sin * 3.5 - cos * 0.5 - 1)

  for (let j = 0; j < 2; j++) {
    for (let i = 0; i < 2; i++) {
      pixels.push({ x: lx + i, y: ly + j, ink: lit >= 1 ? LAMP_ON : lit > 0 ? LAMP_DIM : LAMP_OFF })
    }
  }

  return pixels
}

/** One firefly in a drawing. */
/** `lit` is 0 for dark, 1 for alight, and between for a flash at its edge. */
export type Firefly = { x: number; y: number; heading: number; lit: number; flying: boolean; side: Side }

type Spot = { x: number; y: number; heading: number }

/** The places to rest on a leaf when wandering: `jitter` shifts them a little. */
function restSpots(leaf: Leaf, jitter: (k: number) => number): Spot[] {
  const spots: Spot[] = []

  const lean = jitter(9) < 0.5 ? 1 : -1

  for (const [u, sign] of [[0.3, lean], [0.63, -lean]] as const) {
    const uu = u + (jitter(u * 10) - 0.5) * 0.08
    const room = halfWidth(leaf, uu) - 3.4

    if (room < 0) {
      continue
    }
    const p = onLeaf(leaf, uu, (sign * Math.min(room, leaf.width * (0.2 + jitter(u * 10 + 1) * 0.2))) / leaf.width)
    const turn = jitter(u * 10 + 2)

    // most face along the leaf, one way or the other; a few sit askew
    spots.push({ x: p.x, y: p.y, heading: p.angle + (turn < 0.6 ? 0 : Math.PI) + (jitter(u * 10 + 3) < 0.2 ? (jitter(u * 10 + 4) < 0.5 ? 0.79 : -0.79) : 0) })
  }

  return spots
}

/** The places to wait, nearest the message box first: packed along the leaves, heads toward the tips. */
function waitSpots(leaves: readonly Leaf[], cornerX: number, cornerY: number): Spot[] {
  const all: Spot[] = []

  for (const leaf of leaves) {
    for (let s = leaf.length - 8; s > 6; s -= 10) {
      const u = s / leaf.length
      const half = halfWidth(leaf, u)

      if (half < 2.6) {
        continue
      }
      for (const t of half >= 6.6 ? [-3.4, 3.4] : [0]) {
        const p = onLeaf(leaf, u + (t > 0 ? 0.07 : -0.07), t / leaf.width)
        // most face the tip; a few sit a little askew
        const askew = hash(all.length, Math.round(leaf.x), 5)

        all.push({ x: p.x, y: p.y, heading: p.angle + (askew < 0.1 ? 0.79 : askew < 0.2 ? -0.79 : 0) })
      }
    }
  }
  all.sort((p, q) => Math.hypot(p.x - cornerX, p.y - cornerY) - Math.hypot(q.x - cornerX, q.y - cornerY))
  // none may sit on another
  const spots: Spot[] = []

  for (const spot of all) {
    if (spots.every(s => Math.hypot(s.x - spot.x, s.y - spot.y) >= 6.5)) {
      spots.push(spot)
    }
  }

  return spots
}

/** Every firefly of a surface at a moment. */
export function swarm(surface: Surface, state: SceneState): Firefly[] {
  const count = countOn(state.now)
  const { hour } = moment(state.now)
  // a few keep to the small twig on the left; the rest are on the right
  // when waiting, every one of them comes over to the leaves by the message box
  const leftCount = state.waiting ? 0 : Math.floor(count / 6)
  const flies: Firefly[] = []
  // the flash sweeps along the twig like a wave, so neighbours tend to light together
  const beat = hash(Math.floor(state.now / 997), state.turns, 5) + (state.now % 997) / 997
  const duty = hour >= 19 && hour < 23 ? 0.5 : hour >= 23 || hour < 3 ? 0.42 : hour < 6 ? 0.32 : 0.4

  for (const side of ['right', 'left'] as const) {
    const n = side === 'right' ? count - leftCount : leftCount
    const margin = MARGINS[surface][side]
    const still = stillOf(surface, side)
    const base = side === 'right' ? 0 : 100
    const mine: Firefly[] = []

    if (state.waiting) {
      const spots = waitSpots(still.leaves, side === 'right' ? 0 : margin.wide, margin.high)

      for (let i = 0; i < n && i < spots.length; i++) {
        const spot = spots[i] as Spot

        mine.push({ ...spot, lit: 1, flying: false, side })
      }
    } else {
      // while a turn runs, one or two are on the wing
      const aloft = state.working && side === 'right' ? (n >= 8 ? 2 : 1) : 0
      const first = Math.floor(hash(state.turns, 3, 9) * n)

      for (let i = 0; i < n; i++) {
        const id = base + i
        // each moves on in its own time, every few minutes
        const period = (5 + hash(id, 1, 2) * 16) * 60_000
        const spell = Math.floor((state.now + hash(id, 2, 2) * period) / period)
        const isAloft = aloft > 0 && ((i - first + n) % n) < aloft
        let best: Spot | undefined
        let bestRank = Infinity

        if (isAloft) {
          const air = Math.floor(state.now / 1000)

          for (let k = 0; k < 12 && best === undefined; k++) {
            const x = 16 + hash(id, air, k) * (margin.wide - 34)
            const y = margin.high - 30 - hash(id, air, k + 50) * margin.high * 0.5
            const clear = still.leaves.every(leaf => leaf.pixels.every(p => Math.abs(p.x - x) > 8 || Math.abs(p.y - y) > 8)) && mine.every(f => Math.hypot(f.x - x, f.y - y) > 14)

            if (clear) {
              best = { x, y, heading: hash(id, air, 99) * TAU }
            }
          }
        }
        const flying = best !== undefined

        if (best === undefined) {
          still.leaves.forEach((leaf, at) => {
            const spots = restSpots(leaf, k => hash(id * 64 + at, spell, k))

            spots.forEach((spot, k) => {
              // some leaves are liked more than others on a given night
              const rank = hash(id, spell, at * 8 + k) * (0.08 + hash(at, Math.floor(state.now / 5_400_000), 6) ** 2)

              if (rank < bestRank && mine.every(f => Math.hypot(f.x - spot.x, f.y - spot.y) > 11)) {
                best = spot
                bestRank = rank
              }
            })
          })
        }
        if (best !== undefined) {
          const found: Spot = best
          const wave = (found.x * 0.45 + found.y * 0.9) / 150 + hash(id, 4, 4) * 0.3
          const phase = (((beat + wave) % 1) + 1) % 1

          mine.push({ ...found, lit: phase < duty * 0.78 ? 1 : phase < duty ? 0.5 : 0, flying, side })
        }
      }
    }
    flies.push(...mine)
  }
  if (!state.waiting && flies.length > 0) {
    // never wholly dark, and never all alight: that is kept for waiting
    const pick = Math.floor(hash(Math.floor(state.now / 997), 8, 8) * flies.length)

    if (flies.every(f => f.lit < 1)) {
      ;(flies[pick] as Firefly).lit = 1
    }
    if (flies.length > 1 && flies.every(f => f.lit > 0)) {
      ;(flies[pick] as Firefly).lit = 0
    }
  }

  return flies
}

// ----------------------------------------------------------------- margin

/** One margin, as the paths of an svg in the margin's own pixels. */
function drawMargin(surface: Surface, side: Side, state: SceneState, flies: readonly Firefly[]): string {
  const { wide, high } = MARGINS[surface][side]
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
  const still = stillOf(surface, side)
  const { doy, dayNo } = moment(state.now)
  // more leaves lie fallen as the dry months go on
  const down = Math.round(along([[1, 2], [60, 3], [130, 3], [160, 1], [300, 1], [335, 2], [366, 2]], doy))
  const fallen = still.fallen.filter(leaf => (leaf.from ?? 0) < down)
  const sprites = flies.filter(f => f.side === side).map(f => ({ f, pixels: drawBeetle(f.x, f.y, f.heading, f.lit, f.flying) }))

  // shadows on the paper, under everything
  for (const leaf of still.leaves) {
    for (const p of leaf.pixels) {
      shade(p.x + SHADOW_X, p.y + SHADOW_Y)
    }
  }
  for (const p of still.twig) {
    shade(p.x + SHADOW_X, p.y + SHADOW_Y)
  }
  for (const leaf of fallen) {
    for (const p of leaf.pixels) {
      shade(p.x + 1, p.y + 2)
    }
  }
  for (const { f, pixels } of sprites) {
    if (f.flying) {
      for (const p of pixels) {
        shade(p.x + 7, p.y + 10)
      }
    }
  }
  for (const p of still.twig) {
    put(p.x, p.y, p.ink)
  }
  const deep = new Uint8Array(wide * high)

  for (const leaf of [...fallen, ...still.leaves]) {
    for (const p of leaf.pixels) {
      put(p.x, p.y, p.ink)
      if (p.x >= 0 && p.x < wide && p.y >= 0 && p.y < high) {
        deep[p.y * wide + p.x] = DEEPS[leaf.kind] as number
      }
    }
  }
  // in the rains, a drop hangs from a drip tip or two and beads sit on the blades
  const wet = along([[1, 0], [158, 0], [166, 1], [270, 1], [285, 0], [366, 0]], doy)

  still.leaves.forEach((leaf, at) => {
    if (hash(dayNo, at, wide) < wet * 0.45) {
      const x = Math.floor(leaf.tipX)
      const y = Math.floor(leaf.tipY)

      put(x, y + 1, DROP)
      put(x, y + 2, DROP_RIM)
    }
    if (hash(dayNo, at, wide + 1) < wet * 0.5) {
      const p = onLeaf(leaf, 0.3 + hash(dayNo, at, 3) * 0.4, (hash(dayNo, at, 4) - 0.5) * 0.9)
      const x = Math.floor(p.x)
      const y = Math.floor(p.y)

      if (x >= 0 && x < wide && y >= 0 && y < high && deep[y * wide + x] !== 0) {
        put(x, y, DROP)
        put(x + 1, y + 1, deep[y * wide + x] as number)
      }
    }
  })
  // each beetle, and the small shadow it lays on its leaf
  for (const { f, pixels } of sprites) {
    if (!f.flying) {
      for (const p of pixels) {
        const x = p.x + 1
        const y = p.y + 1

        if (x >= 0 && x < wide && y >= 0 && y < high && deep[y * wide + x] !== 0) {
          put(x, y, deep[y * wide + x] as number)
        }
      }
    }
  }
  for (const { pixels } of sprites) {
    for (const p of pixels) {
      put(p.x, p.y, p.ink)
    }
  }

  return runs(grid, wide, high)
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

/** The scene for a surface: a whole, still svg. */
export function draw(surface: Surface, state: SceneState): string {
  const { left, right } = MARGINS[surface]
  const flies = swarm(surface, state)

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" shape-rendering="crispEdges">${styleAt(state.now)}` +
    `<rect class="${cls(GROUND)}" width="100%" height="100%"/>` +
    `<svg viewBox="0 0 ${left.wide} ${left.high}" preserveAspectRatio="xMinYMax meet">${drawMargin(surface, 'left', state, flies)}</svg>` +
    `<svg viewBox="0 0 ${right.wide} ${right.high}" preserveAspectRatio="xMaxYMax meet">${drawMargin(surface, 'right', state, flies)}</svg>` +
    `</svg>`
  )
}

export const scene: Scene = {
  id: 'fireflies',
  title: 'Synchronous fireflies',
  render: state => ({
    desktop: draw('desktop', state),
    mobile: draw('mobile', state),
    alt: state.waiting
      ? 'Synchronous fireflies: every firefly gathered on the leaves by the message box, all alight, waiting on you'
      : 'Synchronous fireflies: a leafy twig in the margin with a few fireflies resting on its leaves',
  }),
}
