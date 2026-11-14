// Puddling: dry riverbank sand seen from above, a few pebbles, a forked twig
// reaching in from the window's edge and a damp patch by the message box.
// Butterflies of South Indian species rest on it. The clock sets how they hold
// their wings, the season sets how many there are, and when the person is
// waited on they gather on the damp patch, all facing one way.
//
// Pixel art: a pixel is 1/400 of the window's height. Each margin is
// rasterised on its own grid and written out as horizontal runs, one path per
// colour; regular dither is written as dashed runs. Nothing moves.

import type { Scene, SceneState } from './contract.js'
import { type Kind, SPECIES, drawWings, drawBody } from './butterfly.js'
import { SHADOW, GRAIN, DAMP, TWIG, PEBBLES, bayer, hash, noise, runs, style, GROUND_CLASS } from './raster.js'

export type Surface = 'desktop' | 'mobile'
export type Side = 'left' | 'right'
type Pt = readonly [x: number, y: number]

const TAU = Math.PI * 2
const IST = 5.5 * 3600_000

// ------------------------------------------------------------------ moment

export type Phase = 'night' | 'dawn' | 'morning' | 'forenoon' | 'midday' | 'afternoon' | 'dusk'

/** What the clock and the calendar say, in IST. */
export type Moment = {
  hour: number
  month: number
  /** Days since the epoch, IST. */
  day: number
  phase: Phase
  migration: boolean
  monsoon: boolean
  /** Where shadows fall, in pixels per unit of height. */
  sx: number
  sy: number
}

export function momentOf(now: number): Moment {
  const local = now + IST
  const date = new Date(local)
  const hour = date.getUTCHours() + date.getUTCMinutes() / 60
  const month = date.getUTCMonth() + 1
  const phase: Phase =
    hour < 5.5 || hour >= 19 ? 'night' : hour < 6.75 ? 'dawn' : hour < 10.5 ? 'morning' : hour < 11.5 ? 'forenoon' : hour < 15.5 ? 'midday' : hour < 17.5 ? 'afternoon' : 'dusk'
  // the sun crosses from the east (shadows fall left) to the west; the moon holds still
  let sx = 2
  let sy = 3

  if (phase !== 'night') {
    sx = Math.round(-6 + (12 * (hour - 5.5)) / 13.5)
    sx = sx === 0 ? 1 : sx
    sy = 2
  }

  return {
    hour,
    month,
    day: Math.floor(local / 86_400_000),
    phase,
    migration: month >= 10 || month === 4 || month === 5,
    monsoon: month >= 6 && month <= 9,
    sx,
    sy,
  }
}

// ------------------------------------------------------------------ layout

type Pebble = { x: number; y: number; rx: number; ry: number; turn: number; kind: number; seed: number }
type Twig = { stem: Pt[]; upper: Pt[]; lower: Pt[] }
type Layout = {
  wide: number
  high: number
  /** Nothing rests above this line: the title bar is there. */
  top: number
  pebbles: Pebble[]
  /** Pebbles big enough to perch on. */
  perches: number[]
  twig?: Twig
  patch?: { x: number; y: number; rx: number; ry: number }
}

// In a margin's frame x is 0 at the chat's edge and grows toward the window's edge.
export const LAYOUTS: Record<Surface, Record<Side, Layout>> = {
  desktop: {
    right: {
      wide: 153,
      high: 400,
      top: 48,
      pebbles: [
        { x: 104, y: 92, rx: 11, ry: 8, turn: 0.4, kind: 0, seed: 3 },
        { x: 121, y: 104, rx: 5, ry: 4, turn: 1.2, kind: 2, seed: 5 },
        { x: 26, y: 150, rx: 6, ry: 5, turn: 0.2, kind: 1, seed: 7 },
        { x: 134, y: 322, rx: 12, ry: 9, turn: -0.5, kind: 1, seed: 9 },
        { x: 116, y: 338, rx: 4, ry: 3, turn: 0.3, kind: 0, seed: 11 },
        { x: 96, y: 386, rx: 8, ry: 6, turn: 0.1, kind: 3, seed: 13 },
        { x: 147, y: 176, rx: 7, ry: 5, turn: 0.9, kind: 2, seed: 15 },
      ],
      perches: [0, 3],
      twig: {
        stem: [[156, 221], [138, 225], [118, 232]],
        upper: [[118, 232], [104, 224], [84, 219], [58, 217], [34, 213]],
        lower: [[118, 232], [109, 260], [93, 289], [70, 306], [42, 314], [12, 318]],
      },
      patch: { x: 46, y: 369, rx: 51, ry: 29 },
    },
    left: {
      wide: 153,
      high: 400,
      top: 48,
      pebbles: [
        { x: 96, y: 318, rx: 13, ry: 9, turn: 0.3, kind: 2, seed: 21 },
        { x: 76, y: 332, rx: 5, ry: 4, turn: 1, kind: 1, seed: 23 },
        { x: 128, y: 148, rx: 8, ry: 6, turn: -0.3, kind: 0, seed: 25 },
        { x: 44, y: 96, rx: 5, ry: 4, turn: 0.5, kind: 3, seed: 27 },
        { x: 140, y: 372, rx: 7, ry: 5, turn: 0.2, kind: 0, seed: 29 },
        { x: 30, y: 250, rx: 4, ry: 3, turn: 0.2, kind: 1, seed: 31 },
      ],
      perches: [0],
    },
  },
  mobile: {
    right: {
      wide: 112,
      high: 560,
      top: 70,
      pebbles: [
        { x: 78, y: 130, rx: 10, ry: 7, turn: 0.4, kind: 0, seed: 3 },
        { x: 93, y: 141, rx: 4, ry: 3, turn: 1.2, kind: 2, seed: 5 },
        { x: 24, y: 214, rx: 5, ry: 4, turn: 0.2, kind: 1, seed: 7 },
        { x: 94, y: 452, rx: 11, ry: 8, turn: -0.5, kind: 1, seed: 9 },
        { x: 84, y: 536, rx: 6, ry: 5, turn: 0.1, kind: 3, seed: 13 },
      ],
      perches: [0, 3],
      twig: {
        stem: [[115, 308], [102, 311], [88, 317]],
        upper: [[88, 317], [76, 309], [60, 304], [40, 302], [22, 299]],
        lower: [[88, 317], [83, 342], [71, 366], [52, 380], [30, 386], [8, 389]],
      },
      patch: { x: 40, y: 500, rx: 44, ry: 30 },
    },
    left: {
      wide: 112,
      high: 560,
      top: 70,
      pebbles: [
        { x: 70, y: 420, rx: 12, ry: 8, turn: 0.3, kind: 2, seed: 21 },
        { x: 52, y: 433, rx: 4, ry: 3, turn: 1, kind: 1, seed: 23 },
        { x: 90, y: 196, rx: 7, ry: 5, turn: -0.3, kind: 0, seed: 25 },
        { x: 30, y: 120, rx: 5, ry: 4, turn: 0.5, kind: 3, seed: 27 },
        { x: 96, y: 520, rx: 6, ry: 5, turn: 0.2, kind: 0, seed: 29 },
      ],
      perches: [0],
    },
  },
}

// ------------------------------------------------------------------ roster

/** Which butterflies are about in a margin on a day. */
export function roster(side: Side, moment: Moment): Kind[] {
  const pool: Kind[] = ['jezebel', 'lime', 'emigrant', 'rose']
  const turn = Math.floor(hash(moment.day, 1, 77) * pool.length)
  const pick = (i: number): Kind => pool[(turn + i) % pool.length] as Kind

  if (side === 'left') {
    return moment.migration ? ['tiger', pick(2)] : moment.monsoon ? [pick(2)] : [pick(2), pick(3)]
  }
  if (moment.migration) {
    return ['tiger', 'crow', 'tiger', pick(0), 'tiger', pick(1)]
  }

  return moment.monsoon ? ['tiger', 'crow', pick(0)] : ['tiger', 'crow', pick(0), pick(1)]
}

/** The night roost on the twig. */
function roost(moment: Moment): Kind[] {
  if (moment.migration) {
    return ['tiger', 'tiger', 'crow', 'tiger', 'tiger', 'tiger', 'crow', 'tiger']
  }

  return moment.monsoon ? ['tiger', 'tiger', 'crow'] : ['tiger', 'tiger', 'crow', 'tiger']
}

// ------------------------------------------------------------------- poses

/** How a butterfly holds itself. */
export type Pose =
  | { at: 'open'; x: number; y: number; heading: number; spread: number; lift: number }
  | { at: 'closed'; x: number; y: number; heading: number; lean: 1 | -1; tilt: number }
  | { at: 'hang'; x: number; y: number; tilt: number; side: 1 | -1 }

export type Placed = { kind: Kind; pose: Pose }

/** Points along a polyline, a step apart, from its start. */
function along(line: readonly Pt[], step: number, from: number): Pt[] {
  const out: Pt[] = []
  let need = from

  for (let i = 0; i + 1 < line.length; i++) {
    const [ax, ay] = line[i] as Pt
    const [bx, by] = line[i + 1] as Pt
    const length = Math.hypot(bx - ax, by - ay)

    while (need <= length) {
      out.push([ax + ((bx - ax) * need) / length, ay + ((by - ay) * need) / length])
      need += step
    }
    need -= length
  }

  return out
}

/** Butterflies hanging under a limb of the twig, wings closed, from its tip inward. */
function hanging(kinds: readonly Kind[], limb: readonly Pt[], extra: readonly Pt[], seed: number, wide: number, step = 14): Placed[] {
  const tipFirst = [...limb].reverse()
  const slots = [...along(tipFirst, step, 9 + Math.floor(hash(seed, 2, 5) * 3) * 3), ...along([...extra].reverse(), step, 12)]

  return kinds.slice(0, slots.length).map((kind, i) => {
    const [x, y] = slots[i] as Pt

    return {
      kind,
      pose: { at: 'hang', x: Math.min(wide - 8, x), y: y + 1.5, tilt: (hash(seed, i, 9) - 0.5) * 0.7, side: -1 },
    }
  })
}

/** Everything alive in a margin at a moment, in the margin's inner frame. */
export function placed(surface: Surface, side: Side, state: SceneState): Placed[] {
  const layout = LAYOUTS[surface][side]
  const moment = momentOf(state.now)
  const { twig, patch } = layout

  if (moment.phase === 'night') {
    if (twig === undefined) {
      return []
    }

    return state.waiting ? hanging(roost(moment), twig.lower, [], moment.day, layout.wide, 11.5) : hanging(roost(moment), twig.upper, twig.stem, moment.day, layout.wide)
  }

  const kinds = roster(side, moment)

  if (state.waiting && patch !== undefined) {
    // a puddling club: staggered rows on the damp sand, every head the same way
    const heading = -2.45 + (hash(moment.day, 3, 31) - 0.5) * 0.5
    const fx = Math.cos(heading)
    const fy = Math.sin(heading)
    const club = [...kinds, 'tiger', 'emigrant'] as Kind[]
    const spots: { x: number; y: number; order: number }[] = []

    for (let row = -3; row <= 3; row++) {
      for (let col = -4; col <= 4; col++) {
        const u = col * 21 + (row & 1) * 10.5
        const v = row * 18
        const x = patch.x + 2 + u * fx - v * fy
        const y = patch.y - 4 + u * fy + v * fx
        const d = Math.hypot((x - patch.x) / (patch.rx - 9), (y - patch.y + 4) / (patch.ry - 7))

        if (d < 1.12 && x > 17 && y < layout.high - 8) {
          spots.push({ x, y, order: d + hash(col, row, moment.day) * 0.25 })
        }
      }
    }
    spots.sort((a, b) => a.order - b.order)
    const lean: 1 | -1 = moment.sx * -fy + moment.sy * fx > 0 ? 1 : -1

    return club
      .slice(0, spots.length)
      .map((kind, i): Placed => {
        const spot = spots[i] as { x: number; y: number }
        const jitter = (hash(i, 4, moment.day) - 0.5) * 0.24
        const basks = (moment.phase === 'morning' || moment.phase === 'afternoon') && i % 4 === 2

        return {
          kind,
          pose: basks
            ? { at: 'open', x: spot.x, y: spot.y, heading: heading + jitter, spread: 0.55, lift: 1 }
            : { at: 'closed', x: spot.x, y: spot.y, heading: heading + jitter, lean, tilt: 0.82 + hash(i, 6, moment.day) * 0.12 },
        }
      })
      .sort((a, b) => a.pose.y - b.pose.y)
  }

  const out: Placed[] = []
  const roosting = moment.phase === 'dusk' || moment.phase === 'dawn'
  const sleepers: Kind[] = []
  const flier = state.working && side === 'right' && !roosting ? state.turns % kinds.length : -1
  const taken = new Set<number>()
  // nothing settles on the sand under the twig, where the sleepers hang
  const perches = twig === undefined ? [] : [twig.stem, twig.upper, twig.lower].flatMap(limb => along(limb, 8, 0))

  kinds.forEach((kind, i) => {
    if (roosting && twig !== undefined && (kind === 'tiger' || kind === 'crow')) {
      sleepers.push(kind)

      return
    }
    // each butterfly keeps its place for some minutes, and one moves on every turn
    const minutes = 6 + ((i * 5) % 7)
    const spell = Math.floor(state.now / (minutes * 60_000) + i * 0.37) + Math.floor((state.turns + i) / kinds.length) * 7919
    const seed = (side === 'left' ? 400 : 100) + i * 13
    let x = 0
    let y = 0
    let onPerch = -1

    for (let attempt = 0; attempt < 12; attempt++) {
      const perch = layout.perches[Math.floor(hash(spell, attempt, seed + 1) * layout.perches.length)] as number

      if (attempt === 0 && hash(spell, 0, seed) < 0.3 && !taken.has(perch) && i !== flier) {
        const pebble = layout.pebbles[perch] as Pebble

        x = pebble.x - 1
        y = pebble.y - 1
        onPerch = perch
      } else {
        x = 17 + hash(spell, attempt, seed + 2) * (layout.wide - 34)
        y = layout.top + 16 + hash(spell, attempt, seed + 3) * (layout.high - layout.top - 34)
      }
      const clear =
        out.every(other => Math.hypot(other.pose.x - x, other.pose.y - y) > 40) &&
        (onPerch >= 0 || layout.pebbles.every(pebble => Math.hypot(pebble.x - x, pebble.y - y) > pebble.rx + 18)) &&
        perches.every(([tx, ty]) => Math.hypot(tx - x, ty + 7 - y) > 29)

      if (clear) {
        break
      }
      onPerch = -1
    }
    if (onPerch >= 0) {
      taken.add(onPerch)
    }
    const heading = hash(spell, 5, seed) * TAU
    const vary = hash(spell, 6, seed)
    let pose: Pose

    if (i === flier) {
      pose = { at: 'open', x, y, heading, spread: 0.92, lift: 5 }
    } else if (moment.phase === 'morning') {
      pose = { at: 'open', x, y, heading, spread: 0.88 + vary * 0.12, lift: 1 }
    } else if (moment.phase === 'forenoon' || moment.phase === 'afternoon') {
      pose = vary < 0.3 ? { at: 'closed', x, y, heading, lean: vary < 0.15 ? 1 : -1, tilt: 0.6 } : { at: 'open', x, y, heading, spread: 0.45 + vary * 0.4, lift: 1 }
    } else {
      // midday and roosting: wings shut over the back
      const fx = Math.cos(heading)
      const fy = Math.sin(heading)

      pose = { at: 'closed', x, y, heading, lean: moment.sx * -fy + moment.sy * fx > 0 ? 1 : -1, tilt: 0.5 + vary * 0.2 }
    }
    out.push({ kind, pose })
  })
  if (sleepers.length > 0 && twig !== undefined) {
    out.push(...hanging(sleepers, twig.upper, twig.stem, moment.day, layout.wide))
  }

  return out
}

// ----------------------------------------------------------------- drawing

type Put = (x: number, y: number, ink: number) => void
type Shade = (x: number, y: number) => void

function drawPebble(put: Put, shade: Shade, pebble: Pebble, moment: Moment): void {
  const norm = Math.hypot(moment.sx, moment.sy)
  const lx = -moment.sx / norm
  const ly = -moment.sy / norm
  const reach = Math.max(pebble.rx, pebble.ry) + 2
  const cos = Math.cos(pebble.turn)
  const sin = Math.sin(pebble.turn)
  const family = PEBBLES[pebble.kind] as number
  const height = Math.min(pebble.rx, pebble.ry) / 9
  const offX = Math.round(moment.sx * height * 0.8)
  const offY = Math.max(1, Math.round(moment.sy * height))
  const inside = (x: number, y: number): number => {
    const dx = x + 0.5 - pebble.x
    const dy = y + 0.5 - pebble.y
    const u = (dx * cos + dy * sin) / pebble.rx
    const v = (-dx * sin + dy * cos) / pebble.ry
    const wobble = 1 + (noise((dx + 40) * 0.22, (dy + 40) * 0.22, pebble.seed) - 0.5) * 0.3

    return (Math.abs(u) ** 2.4 + Math.abs(v) ** 2.4) ** (1 / 2.4) / wobble
  }

  for (let y = Math.floor(pebble.y - reach); y <= pebble.y + reach; y++) {
    for (let x = Math.floor(pebble.x - reach); x <= pebble.x + reach; x++) {
      const d = inside(x, y)

      if (d > 1) {
        continue
      }
      shade(x + offX, y + offY)
      shade(x + Math.sign(offX), y + 1)
      const dx = (x + 0.5 - pebble.x) / pebble.rx
      const dy = (y + 0.5 - pebble.y) / pebble.ry
      const lit = (dx * lx + dy * ly) * 0.95 + ((bayer(x, y) + 0.5) / 16 - 0.5) * 0.7
      // a vein of quartz across some, speckles on others
      const band = pebble.kind === 2 && Math.abs(dx * 0.8 + dy * 0.6 - 0.15) < 0.09
      const speck = pebble.kind === 3 && hash(x, y, pebble.seed) < 0.1
      const edge = inside(x + Math.sign(moment.sx), y + 1) > 1

      put(x, y, band ? family : speck ? family + 2 : edge && lit < 0.2 ? family + 2 : lit > 0.22 ? family : lit < -0.34 ? family + 2 : family + 1)
    }
  }
}

/** The damp patch: wet in the middle, drying to the paper in dither. */
function drawPatch(put: Put, patch: { x: number; y: number; rx: number; ry: number }, moment: Moment): void {
  // wider after the rains, a little smaller in the dry months
  const grow = moment.monsoon ? 1.08 : moment.month >= 3 && moment.month <= 5 ? 0.9 : 1
  const rx = patch.rx * grow
  const ry = patch.ry * grow

  for (let y = Math.floor(patch.y - ry * 1.4); y <= patch.y + ry * 1.4; y++) {
    for (let x = Math.floor(patch.x - rx * 1.4); x <= patch.x + rx * 1.4; x++) {
      const wobble = (noise(x * 0.07, y * 0.07, 91) - 0.5) * 0.5 + (noise(x * 0.21, y * 0.21, 92) - 0.5) * 0.16
      const d = Math.hypot((x + 0.5 - patch.x) / rx, (y + 0.5 - patch.y) / ry) + wobble
      const grain = bayer(x, y)

      if (d > 1.16) {
        continue
      }
      if (d > 0.98) {
        // the drying rim: thinning dots
        if (grain < (1.16 - d) * 44) {
          put(x, y, DAMP)
        }
      } else if (d > 0.62) {
        put(x, y, grain < (0.98 - d) * 28 - 2 ? DAMP + 1 : DAMP)
      } else if (d > 0.26) {
        put(x, y, grain < (0.62 - d) * 26 - 3 ? DAMP + 2 : DAMP + 1)
      } else {
        put(x, y, grain < 6 + (0.26 - d) * 20 ? DAMP + 2 : DAMP + 1)
      }
    }
  }
}

function drawTwig(put: Put, shade: Shade, twig: Twig, moment: Moment, wide: number): void {
  const limbs: [line: readonly Pt[], from: number, to: number][] = [
    [twig.stem, 2.1, 1.7],
    [twig.upper, 1.5, 0.75],
    [twig.lower, 1.5, 0.7],
  ]
  const offX = Math.round(moment.sx * 1.5)
  const offY = moment.sy * 2 + 1
  const lightX = -Math.sign(moment.sx)

  for (const [line, from, to] of limbs) {
    const total = line.slice(1).reduce((sum, [x, y], i) => sum + Math.hypot(x - (line[i] as Pt)[0], y - (line[i] as Pt)[1]), 0)
    let done = 0

    for (let i = 0; i + 1 < line.length; i++) {
      const [ax, ay] = line[i] as Pt
      const [bx, by] = line[i + 1] as Pt
      const length = Math.hypot(bx - ax, by - ay)

      for (let s = 0; s <= length; s += 0.4) {
        const t = (done + s) / total
        const cx = ax + ((bx - ax) * s) / length
        const cy = ay + ((by - ay) * s) / length
        const r = from + (to - from) * t + (hash(Math.floor((done + s) / 9), 3, 17) < 0.25 ? 0.45 : 0)

        for (let y = Math.floor(cy - r); y <= cy + r; y++) {
          for (let x = Math.floor(cx - r); x <= cx + r; x++) {
            const dx = x + 0.5 - cx
            const dy = y + 0.5 - cy

            if (Math.hypot(dx, dy) <= r && x < wide) {
              shade(x + offX, y + offY)
              put(x, y, dy > r * 0.3 ? TWIG + 2 : dy < -r * 0.35 || dx * lightX > r * 0.5 ? TWIG : TWIG + 1)
            }
          }
        }
      }
      done += length
    }
  }
  // two short spurs and a bud
  const spurs: [limb: readonly Pt[], at: number, dx: number, dy: number][] = [
    [twig.upper, 1, -7, -6],
    [twig.lower, 1, 5, 8],
    [twig.stem, 1, -3, -8],
  ]

  for (const [limb, at, dx, dy] of spurs) {
    const [x0, y0] = limb[at] as Pt
    const steps = Math.max(Math.abs(dx), Math.abs(dy))

    for (let s = 0; s <= steps; s++) {
      const x = Math.round(x0 + (dx * s) / steps)
      const y = Math.round(y0 + (dy * s) / steps)

      shade(x + offX, y + offY)
      put(x, y, s === steps ? TWIG : TWIG + 1)
    }
  }
}

/** One butterfly as pixels, with the pixels of its shadow. */
export function drawButterfly(one: Placed, moment: Moment): { pixels: Map<number, number>; shadow: Map<number, number> } {
  const species = SPECIES[one.kind]
  const L = species.size
  const pixels = new Map<number, number>()
  const shadow = new Map<number, number>()
  const pose = one.pose
  const cast = (from: Map<number, number>, dx: number, dy: number): void => {
    for (const key of from.keys()) {
      shadow.set(key + Math.round(dy) * 1024 + Math.round(dx), 1)
    }
  }

  if (pose.at === 'open') {
    const fx = Math.cos(pose.heading)
    const fy = Math.sin(pose.heading)

    for (const side of [1, -1]) {
      drawWings(pixels, species, pose.x, pose.y, [fx * L, fy * L], [-fy * L * pose.spread * side, fx * L * pose.spread * side], false, false)
    }
    drawBody(pixels, species, pose.x, pose.y, fx, fy, 0, 0, true)
    if (pose.lift > 1) {
      // in the air: the shadow falls well away, and thinner
      cast(pixels, moment.sx * 2 + Math.sign(moment.sx) * 2, 9)
      for (const key of [...shadow.keys()]) {
        if ((key & 1) === 1) {
          shadow.delete(key)
        }
      }
    } else {
      cast(pixels, Math.round(moment.sx * 0.4) || Math.sign(moment.sx), 2)
      // half-raised wings throw a wider shadow
      if (pose.spread < 0.8) {
        const far = new Map<number, number>()
        const k = (1 - pose.spread) * 0.22

        for (const side of [1, -1]) {
          drawWings(far, species, pose.x + 1, pose.y + 2, [fx * L, fy * L], [-fy * L * pose.spread * side + moment.sx * L * k, fx * L * pose.spread * side + moment.sy * L * k], false, false)
        }
        cast(far, 0, 0)
      }
    }
  } else if (pose.at === 'closed') {
    const fx = Math.cos(pose.heading)
    const fy = Math.sin(pose.heading)
    const tilt = pose.tilt

    // the far wing shows as a dark edge past the near one
    drawBody(pixels, species, pose.x, pose.y, fx, fy, fy * 0.6 * pose.lean, -fx * 0.6 * pose.lean, false)
    drawWings(pixels, species, pose.x, pose.y, [fx * L, fy * L], [-fy * L * (tilt + 0.07) * pose.lean, fx * L * (tilt + 0.07) * pose.lean], true, true, species.edge)
    drawWings(pixels, species, pose.x, pose.y, [fx * L, fy * L], [-fy * L * tilt * pose.lean, fx * L * tilt * pose.lean], true, true)
    cast(pixels, Math.sign(moment.sx), 1)
    // upright wings throw their whole outline along the ground
    const far = new Map<number, number>()
    const k = 0.15

    drawWings(far, species, pose.x + Math.sign(moment.sx), pose.y + 1, [fx * L, fy * L], [moment.sx * L * k, moment.sy * L * k * 1.2], true, true)
    cast(far, 0, 0)
  } else {
    // asleep under the twig, seen from the side: the body lies along it and the shut wings hang like a leaf
    const fx = Math.cos(pose.tilt) * pose.side
    const fy = Math.sin(pose.tilt) * pose.side
    const dx = -Math.sin(pose.tilt) * 0.92
    const dy = Math.cos(pose.tilt) * 0.92

    drawBody(pixels, species, pose.x, pose.y, fx, fy, 0, 0, false)
    // each sleeper is edged all round, so a row of them stays a row of wings
    const wings = new Map<number, number>()

    drawWings(wings, species, pose.x, pose.y, [fx * L, fy * L], [dx * L, dy * L], true, true)
    for (const [key, ink] of wings) {
      const isEdge = !(wings.has(key - 1) && wings.has(key + 1) && wings.has(key - 1024) && wings.has(key + 1024))

      pixels.set(key, isEdge ? species.edge : ink)
    }
    cast(pixels, Math.round(moment.sx * 1.5), moment.sy * 2 + 1)
  }
  // pale wings hold against the paper by a soft rim
  if (species.rim !== 0) {
    for (const [key, ink] of pixels) {
      if (species.pale.includes(ink) && !(pixels.has(key - 1) && pixels.has(key + 1) && pixels.has(key - 1024) && pixels.has(key + 1024))) {
        pixels.set(key, species.rim)
      }
    }
  }

  return { pixels, shadow }
}

/** One margin, as the paths of an svg in the margin's own pixels. */
function drawMargin(surface: Surface, side: Side, state: SceneState): string {
  const layout = LAYOUTS[surface][side]
  const { wide, high } = layout
  const grid = new Uint8Array(wide * high)
  const moment = momentOf(state.now)
  // the left margin is drawn in the same inner frame and then mirrored, so its light is mirrored first
  const flip = side === 'left'
  const lit: Moment = flip ? { ...moment, sx: -moment.sx } : moment
  const put: Put = (x, y, ink) => {
    if (x >= 0 && x < wide && y >= 0 && y < high) {
      grid[y * wide + (flip ? wide - 1 - x : x)] = ink
    }
  }
  const shade: Shade = (x, y) => {
    if (((x + y) & 1) === 0) {
      put(x, y, SHADOW)
    }
  }
  const keyX = (key: number): number => (key & 1023) - 256
  const keyY = (key: number): number => (key >> 10) - 256

  if (layout.patch !== undefined) {
    drawPatch(put, layout.patch, moment)
  }
  // loose grains, thicker round the pebbles
  const grains = Math.round((wide * high) / 520)

  for (let i = 0; i < grains; i++) {
    let x = Math.floor(hash(i, 1, wide + (flip ? 7 : 0)) * wide)
    let y = Math.floor(layout.top - 10 + hash(i, 2, wide + (flip ? 7 : 0)) * (high - layout.top + 10))

    if (i % 3 === 0) {
      const pebble = layout.pebbles[i % layout.pebbles.length] as Pebble
      const angle = hash(i, 3, 5) * TAU
      const far = Math.max(pebble.rx, pebble.ry) + 3 + hash(i, 4, 5) * 12

      x = Math.round(pebble.x + Math.cos(angle) * far)
      y = Math.round(pebble.y + Math.sin(angle) * far * 0.8)
    }
    put(x, y, GRAIN)
    if (i % 5 === 0) {
      put(x + 1, y, GRAIN + 1)
    }
  }

  const life = placed(surface, side, state).map(one => ({ one, ...drawButterfly(one, lit) }))
  const below = life.filter(({ one }) => one.pose.at !== 'hang')
  const above = life.filter(({ one }) => one.pose.at === 'hang')

  for (const pebble of layout.pebbles) {
    drawPebble(put, shade, pebble, lit)
  }
  for (const { shadow } of below) {
    for (const key of shadow.keys()) {
      shade(keyX(key), keyY(key))
    }
  }
  for (const { pixels } of below) {
    for (const [key, ink] of pixels) {
      put(keyX(key), keyY(key), ink)
    }
  }
  if (layout.twig !== undefined) {
    // the twig stands off the sand: its shadow, and its sleepers', lie under it
    const none = (): void => {}

    drawTwig(none, shade, layout.twig, lit, wide)
    for (const { shadow } of above) {
      for (const key of shadow.keys()) {
        shade(keyX(key), keyY(key))
      }
    }
    for (const { pixels } of above) {
      for (const [key, ink] of pixels) {
        put(keyX(key), keyY(key), ink)
      }
    }
    drawTwig(put, none, layout.twig, lit, wide)
  }

  return runs(grid, wide, high)
}

/** The scene for a surface: a whole, still svg. */
export function draw(surface: Surface, state: SceneState): string {
  const { left, right } = LAYOUTS[surface]
  const pin = surface === 'desktop' ? 'YMax' : 'YMid'

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" shape-rendering="crispEdges">${style()}` +
    `<rect class="${GROUND_CLASS}" width="100%" height="100%"/>` +
    `<svg viewBox="0 0 ${left.wide} ${left.high}" preserveAspectRatio="xMin${pin} meet">${drawMargin(surface, 'left', state)}</svg>` +
    `<svg viewBox="0 0 ${right.wide} ${right.high}" preserveAspectRatio="xMax${pin} meet">${drawMargin(surface, 'right', state)}</svg>` +
    `</svg>`
  )
}

function describe(state: SceneState): string {
  const moment = momentOf(state.now)

  if (moment.phase === 'night') {
    return state.waiting
      ? 'Puddling: blue tiger butterflies asleep on the twig nearest the message box, waiting on you'
      : 'Puddling: riverbank sand at night, blue tiger butterflies asleep in a row under a twig'
  }
  if (state.waiting) {
    return 'Puddling: butterflies gathered on the damp sand by the message box, all facing one way, waiting on you'
  }

  return moment.phase === 'morning'
    ? 'Puddling: riverbank sand from above, butterflies basking with their wings open'
    : moment.phase === 'dusk' || moment.phase === 'dawn'
      ? 'Puddling: riverbank sand from above, butterflies gone to roost on a twig'
      : 'Puddling: riverbank sand from above, a few butterflies resting with their wings closed'
}

export const scene: Scene = {
  id: 'puddling',
  title: 'Puddling',
  render: state => ({ desktop: draw('desktop', state), mobile: draw('mobile', state), alt: describe(state) }),
}
