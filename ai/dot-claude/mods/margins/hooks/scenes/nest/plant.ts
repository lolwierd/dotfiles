// The bougainvillea: leaves, papery bracts in threes, woody stems, the pot,
// and the sprays that put them together.

import { Canvas, TAU, hyp, sgn, family, grain, hash, ink, noise } from './raster.js'

export const LEAF = family(['#a3b67c', '#7f9862', '#627c4e', '#4f6843'], ['#42604f', '#314c43', '#223838', '#1a2c30'])
export const LEAF_YOUNG = family(['#bccb8e', '#9db373', '#80985e', '#6a824f'], ['#4d6b53', '#3b574a', '#2a423e', '#203436'])
const VEIN = ink('#c3d19c', '#587660')
export const BRACT = family(['#e79dbe', '#cd6a9c', '#aa4d80', '#8a3c69'], ['#96608f', '#7a4878', '#5a3560', '#44294c'])
export const BRACT_PALE = family(['#f0b4cc', '#de86ae', '#bd6590', '#9c4f77'], ['#a06f97', '#855682', '#64406a', '#4c3154'])
/** A bract that has fallen and begun to dry. */
export const BRACT_DRY = family(['#e6b3bd', '#cf8f9f', '#ad7083'], ['#84688a', '#6c5274', '#523e5c'])
const FLOWER = ink('#fff8dc', '#c2bfa6')
const WOOD = family(['#b29b7b', '#8b7459', '#65523f'], ['#55525c', '#3f3d48', '#2b2a34'])
const POT = family(['#dba483', '#c28363', '#a2664b', '#84513d'], ['#74575a', '#5d444b', '#46333d', '#352833'])
const SOIL = family(['#7a6250', '#5f4b3f', '#4b3b33'], ['#33303b', '#272530', '#1d1c26'])

/** How wide a leaf is, as a share of its greatest width, at a share of its length. */
const ovate = (t: number, rise: number, fall: number): number => (t <= 0 || t >= 1 ? 0 : (t ** rise * (1 - t) ** fall) / ((rise / (rise + fall)) ** rise * (fall / (rise + fall)) ** fall))

/** A leaf or a bract from its base at (x, y): a blade folded a little along its midrib. */
function blade(c: Canvas, x: number, y: number, angle: number, long: number, wide: number, bend: number, z: number, tones: number, rib: number, rise: number, fall: number): void {
  const nx = -Math.sin(angle)
  const ny = Math.cos(angle)
  const toLight = nx * c.lx + ny * c.ly

  c.blit(x + (Math.cos(angle) * long) / 2, y + (Math.sin(angle) * long) / 2, angle, long / 2 + 2, z, (u0, v0, px, py) => {
    const t = (u0 + long / 2) / long

    if (t < 0 || t > 1) {
      return 0
    }
    const v = v0 - bend * long * t * (1 - t)
    const half = (wide / 2) * ovate(t, rise, fall)
    const side = Math.abs(v)

    if (side > Math.max(half, 0.5)) {
      return 0
    }
    if (side < 0.5 && t < 0.86) {
      return rib
    }
    // the half that faces the light is a tone lighter; both fall away toward the edge
    const facing = sgn(v) * toLight
    const tone = 1.45 - facing * 1.0 + (side / Math.max(half, 1)) * 0.5 + grain(px, py) * 0.9 + (t > 0.8 ? 0.3 : 0)

    return tones + Math.max(0, Math.min(2, Math.round(tone)))
  })
}

export function leaf(c: Canvas, x: number, y: number, angle: number, long: number, bend: number, z: number, young: boolean): void {
  blade(c, x, y, angle, long, long * 0.56, bend, z, young ? LEAF_YOUNG : LEAF, VEIN, 0.6, 0.95)
}

export function bract(c: Canvas, x: number, y: number, angle: number, long: number, bend: number, z: number, tones: number): void {
  blade(c, x, y, angle, long, long * 0.86, bend, z, tones, tones + (tones === BRACT_DRY ? 2 : 3), 0.5, 0.82)
}

/** Three bracts round their three small cream flowers. */
export function triad(c: Canvas, x: number, y: number, angle: number, long: number, z: number, tones: number, seed: number): void {
  for (let i = 0; i < 3; i++) {
    const a = angle + (i * TAU) / 3 + (hash(i, 3, seed) - 0.5) * 0.35

    bract(c, x - Math.cos(a) * 0.5, y - Math.sin(a) * 0.5, a, long * (0.88 + hash(i, 4, seed) * 0.24), (hash(i, 5, seed) - 0.5) * 0.3, z + i * 0.01, tones)
  }
  for (let i = 0; i < 3; i++) {
    const a = angle + ((i + 0.5) * TAU) / 3

    c.put(Math.floor(x + Math.cos(a) * 1.3), Math.floor(y + Math.sin(a) * 1.3), FLOWER, z + 0.05)
  }
}

type Curve = readonly [x0: number, y0: number, x1: number, y1: number, x2: number, y2: number]

const along = (p: Curve, t: number): [x: number, y: number, angle: number] => {
  const s = 1 - t

  return [
    s * s * p[0] + 2 * s * t * p[2] + t * t * p[4],
    s * s * p[1] + 2 * s * t * p[3] + t * t * p[5],
    Math.atan2(2 * s * (p[3] - p[1]) + 2 * t * (p[5] - p[3]), 2 * s * (p[2] - p[0]) + 2 * t * (p[4] - p[2])),
  ]
}

/** A woody stem along a curve, thinning from one width to another. */
export function stem(c: Canvas, p: Curve, from: number, to: number, z: number): void {
  const long = hyp(p[2] - p[0], p[3] - p[1]) + hyp(p[4] - p[2], p[5] - p[3])
  const n = Math.ceil(long * 2)

  for (let i = 0; i <= n; i++) {
    const t = i / n
    const [x, y] = along(p, t)
    const r = (from + (to - from) * t) / 2

    for (let py = Math.floor(y - r); py <= Math.floor(y + r); py++) {
      for (let px = Math.floor(x - r); px <= Math.floor(x + r); px++) {
        const dx = px + 0.5 - x
        const dy = py + 0.5 - y

        if (dx * dx + dy * dy <= Math.max(r * r, 0.3)) {
          const lit = (dx * c.lx + dy * c.ly) / Math.max(r, 0.5)

          c.put(px, py, WOOD + (r < 0.8 ? 1 : lit > 0.3 ? 0 : lit < -0.3 ? 2 : 1), z)
        }
      }
    }
  }
}

/** A branch and what grows on it. */
export type Spray = {
  curve: Curve
  /** Stem width at each end. */
  from: number
  to: number
  z: number
  seed: number
  /** Leaves: how far apart, and from what share of the branch on. */
  gap: number
  start: number
  /** The share of the branch where the leaves stop; 1 puts a leaf at the tip. */
  end: number
  leaf: number
  /** Clusters of bracts: how many, and from what share of the branch on. */
  bracts: number
  bloomFrom: number
}

type Piece = { z: number; draw: () => void }

/** The pieces of a spray, to be drawn lowest first. `bloom`, 0 to 1, is how much of it is in colour. */
export function spray(c: Canvas, s: Spray, bloom: number, pieces: Piece[]): void {
  const p = s.curve
  const long = hyp(p[2] - p[0], p[3] - p[1]) + hyp(p[4] - p[2], p[5] - p[3])

  pieces.push({ z: s.z, draw: () => stem(c, p, s.from, s.to, s.z) })
  const count = Math.floor((long * (s.end - s.start)) / s.gap)

  for (let i = 0; i <= count; i++) {
    const h = (k: number): number => hash(i, k, s.seed)
    const t = Math.min(s.end, s.start + ((i + h(1) * 0.5) * s.gap) / long)
    const [x, y, heading] = along(p, t)
    const side = i % 2 === 0 ? 1 : -1
    const angle = i === count && s.end === 1 ? heading + (h(2) - 0.5) * 0.5 : heading + side * (0.75 + h(2) * 0.55)
    const size = s.leaf * (0.78 + h(3) * 0.44)
    const z = s.z + 0.12 + h(4) * 0.4

    pieces.push({ z, draw: () => leaf(c, x, y, angle, size, (h(5) - 0.5) * 0.5, z, t > 0.82 || h(6) < 0.22) })
  }
  for (let i = 0; i < s.bracts; i++) {
    const h = (k: number): number => hash(i, k + 10, s.seed)
    const t = s.bloomFrom + ((1 - s.bloomFrom) * (i + 0.3 + h(1) * 0.6)) / s.bracts
    const [bx, by, heading] = along(p, Math.min(1, t))
    const side = i % 2 === 0 ? 1 : -1
    const off = i === s.bracts - 1 ? 2 : 4 + h(2) * 6
    const x = bx - Math.sin(heading) * side * off + Math.cos(heading) * (i === s.bracts - 1 ? 4 : 0)
    const y = by + Math.cos(heading) * side * off + Math.sin(heading) * (i === s.bracts - 1 ? 4 : 0)
    const z = s.z + 0.5 + h(3) * 0.4

    if (h(4) < bloom) {
      pieces.push({ z, draw: () => triad(c, x, y, h(5) * TAU, 9.5 + h(6) * 3.5, z, h(7) < 0.3 ? BRACT_PALE : BRACT, s.seed * 31 + i) })
    } else if (h(8) < 0.7) {
      pieces.push({ z: z - 0.3, draw: () => leaf(c, bx, by, heading + side * (0.5 + h(5)), s.leaf * (0.7 + h(6) * 0.3), 0, z - 0.3, true) })
    }
  }
}

export function drawPieces(pieces: Piece[]): void {
  pieces
    .map((piece, i) => ({ piece, i }))
    .sort((a, b) => a.piece.z - b.piece.z || a.i - b.i)
    .forEach(({ piece }) => piece.draw())
}

/** A terracotta pot from above: its rim, and the soil inside. */
export function pot(c: Canvas, cx: number, cy: number, r: number): void {
  const rim = 5

  for (let y = Math.floor(cy - r); y <= cy + r; y++) {
    for (let x = Math.floor(cx - r); x <= cx + r; x++) {
      const dx = x + 0.5 - cx
      const dy = y + 0.5 - cy
      const d = hyp(dx, dy)

      if (d > r) {
        continue
      }
      if (d > r - rim) {
        // the rim is a rounded lip: its outer slope faces out, its inner slope in
        const slope = (d - (r - rim / 2)) / (rim / 2)
        const lit = (slope * (dx * c.lx + dy * c.ly)) / d
        const tone = 1.3 - lit * 1.5 + grain(x, y) * 0.8 + (d > r - 1 ? 0.6 : 0) + (d < r - rim + 1 ? 0.9 : 0)

        c.put(x, y, POT + Math.max(0, Math.min(3, Math.round(tone))), 0.9)
      } else {
        const tone = 0.9 + (noise(x * 0.35, y * 0.35, 7) - 0.5) * 2.2 + grain(x, y) * 0.9 + (d > r - rim - 3 && (dx * c.lx + dy * c.ly) / d > 0.2 ? 0.8 : 0)

        c.put(x, y, SOIL + Math.max(0, Math.min(2, Math.round(tone))), 0.6)
      }
    }
  }
}
