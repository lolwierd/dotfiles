// The butterflies. Each is drawn from wing outlines in the wing's own space
// (a: out from the body, b: forward, in forewing lengths) laid onto the
// picture through any two vectors, so one outline serves a basking butterfly
// seen from above, a closed one seen almost edge-on, a sleeper seen from the
// side, and the shadow each throws.

import { bayer, family, ink } from './raster.js'

export type Kind = 'tiger' | 'crow' | 'jezebel' | 'lime' | 'emigrant' | 'rose'

// near-black wing ground; by night it stands a little lighter than the indigo
export const DARK = family(['#5d524b', '#3d3532', '#2a2321'], ['#465070', '#333d5c', '#232b45'])
const BROWN = family(['#876b53', '#65503f', '#49392f'], ['#5b5560', '#48424e', '#35303b'])
const BLUE = ink('#d6e6e8', '#8ea3c2')
const BLUE2 = ink('#aecbd3', '#6f84a8')
const WHITE = ink('#ffffff', '#b4c0da')
const WHITE2 = ink('#ebe5d6', '#93a1c0')
const RIM = ink('#c2b7a1', '#5a668a')
const YELLOW = ink('#ecd88a', '#a8985e')
const YELLOW2 = ink('#d7ba5e', '#877745')
const GREEN = family(['#eaf0bf', '#d6e09a', '#a9b672'], ['#96a481', '#7d8b69', '#5c694e'])
// the one bright colour: the jezebel's border and the crimson rose
const RED = ink('#d8452f', '#a9523f')
const RED2 = ink('#a8362c', '#7e3d35')

type Outline = {
  /** x, y pairs round the wing. */
  points: number[]
  /** The edges, by index of their first point, that make the outer margin. */
  outer: [from: number, to: number]
  root: [a: number, b: number]
  reach: number
  /** The angles, about the root, the wing spans. */
  span: [from: number, to: number]
}

const FORE: Outline = {
  points: [0.05, 0.1, 0.3, 0.33, 0.62, 0.5, 0.9, 0.56, 1.0, 0.5, 0.99, 0.36, 0.9, 0.16, 0.78, -0.02, 0.45, -0.04, 0.05, -0.02],
  outer: [4, 6],
  root: [0.05, 0.03],
  reach: 1.06,
  span: [-0.12, 0.9],
}
// broader and blunter: the whites and yellows
const FORE_ROUND: Outline = {
  points: [0.05, 0.1, 0.3, 0.36, 0.6, 0.54, 0.84, 0.58, 0.95, 0.5, 0.97, 0.32, 0.92, 0.1, 0.8, -0.08, 0.45, -0.08, 0.05, -0.02],
  outer: [4, 6],
  root: [0.05, 0.03],
  reach: 1.03,
  span: [-0.18, 0.92],
}
const HIND: Outline = {
  points: [0.05, 0.02, 0.5, 0.0, 0.7, -0.1, 0.76, -0.3, 0.68, -0.52, 0.5, -0.68, 0.3, -0.72, 0.14, -0.62, 0.06, -0.35],
  outer: [2, 6],
  root: [0.05, 0.0],
  reach: 0.79,
  span: [-1.62, 0.0],
}
// the crimson rose carries a tail
const HIND_TAILED: Outline = {
  points: [0.05, 0.02, 0.48, 0.0, 0.66, -0.1, 0.7, -0.3, 0.62, -0.52, 0.52, -0.66, 0.5, -0.84, 0.47, -1.0, 0.37, -1.0, 0.37, -0.82, 0.3, -0.7, 0.14, -0.6, 0.06, -0.35],
  outer: [2, 10],
  root: [0.05, 0.0],
  reach: 0.79,
  span: [-1.62, 0.0],
}

export type Species = {
  kind: Kind
  /** Forewing length in pixels. */
  size: number
  fore: Outline
  hind: Outline
  body: number
  /** The pale inks that need a rim against the paper, and the rim; 0 for none. */
  pale: number[]
  rim: number
  /** The far wing, where it shows past the near one when they are shut. */
  edge: number
}

export const SPECIES: Record<Kind, Species> = {
  tiger: { kind: 'tiger', size: 15.5, fore: FORE, hind: HIND, body: DARK + 2, pale: [], rim: 0, edge: BROWN + 2 },
  crow: { kind: 'crow', size: 15, fore: FORE, hind: HIND, body: BROWN + 2, pale: [], rim: 0, edge: BROWN + 2 },
  jezebel: { kind: 'jezebel', size: 13, fore: FORE_ROUND, hind: HIND, body: DARK + 1, pale: [WHITE, WHITE2], rim: RIM, edge: RIM },
  lime: { kind: 'lime', size: 15.5, fore: FORE, hind: HIND, body: DARK + 2, pale: [], rim: 0, edge: BROWN + 2 },
  emigrant: { kind: 'emigrant', size: 12.5, fore: FORE_ROUND, hind: HIND, body: GREEN + 2, pale: [GREEN, GREEN + 1], rim: GREEN + 2, edge: GREEN + 2 },
  rose: { kind: 'rose', size: 16, fore: FORE, hind: HIND_TAILED, body: RED2, pale: [], rim: 0, edge: DARK + 2 },
}

function inside(outline: Outline, a: number, b: number): boolean {
  const p = outline.points
  let isIn = false

  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const xi = p[i] as number
    const yi = p[i + 1] as number
    const xj = p[j] as number
    const yj = p[j + 1] as number

    if (yi > b !== yj > b && a < ((xj - xi) * (b - yi)) / (yj - yi) + xi) {
      isIn = !isIn
    }
  }

  return isIn
}

/** How far a point is from the wing's outer margin, in wing lengths. */
function fromMargin(outline: Outline, a: number, b: number): number {
  const p = outline.points
  let best = Infinity

  for (let i = outline.outer[0]; i <= outline.outer[1]; i++) {
    const x0 = p[i * 2] as number
    const y0 = p[i * 2 + 1] as number
    const x1 = p[((i + 1) * 2) % p.length] as number
    const y1 = p[((i + 1) * 2 + 1) % p.length] as number
    const dx = x1 - x0
    const dy = y1 - y0
    const t = Math.max(0, Math.min(1, ((a - x0) * dx + (b - y0) * dy) / (dx * dx + dy * dy)))

    best = Math.min(best, Math.hypot(a - x0 - dx * t, b - y0 - dy * t))
  }

  return best
}

const fract = (value: number): number => value - Math.floor(value)
const within = (value: number, from: number, to: number): boolean => value >= from && value <= to

/** The colour of a point of a wing. `under` is the underside, shown when the wings are shut. */
function paint(species: Species, isFore: boolean, a: number, b: number, x: number, y: number, under: boolean): number {
  const outline = isFore ? species.fore : species.hind
  const L = species.size
  const da = a - outline.root[0]
  const db = b - outline.root[1]
  const rho = Math.hypot(da, db) / outline.reach
  // where across the fan of veins the point lies, 0 to 1
  const t = (Math.atan2(db, da) - outline.span[0]) / (outline.span[1] - outline.span[0])
  const margin = fromMargin(outline, a, b) * L
  const grain = bayer(x, y)

  switch (species.kind) {
    case 'tiger': {
      const ground = under ? BROWN : DARK
      const cells = isFore ? 3 : 4
      const cell = fract(t * cells)

      if (within(rho, 0.2, 0.5) && within(cell, 0.24, 0.76)) {
        return BLUE2
      }
      if (within(rho, 0.59, 0.74) && within(fract(t * cells * 1.5 + 0.25), 0.22, 0.78)) {
        return BLUE
      }
      if (within(margin, 0.9, 2.1) && rho > 0.78 && within(fract(t * cells * 3), 0.25, 0.75)) {
        return BLUE2
      }

      return rho > 0.5 && grain < 2 ? ground : ground + 1
    }
    case 'crow': {
      const cells = isFore ? 4 : 5

      if (within(margin, 2.1, 3.3) && within(fract(t * cells + 0.5), 0.22, 0.78)) {
        return WHITE
      }
      if (within(margin, 0.5, 1.5) && within(fract(t * cells * 2), 0.3, 0.7)) {
        return WHITE2
      }
      // a paler, worn outer half
      if (under && rho > 0.3) {
        return grain < 9 ? BROWN : BROWN + 1
      }

      return rho > 0.62 && grain < 6 ? BROWN : rho < 0.3 ? BROWN + 2 : BROWN + 1
    }
    case 'jezebel': {
      const cells = isFore ? 4 : 5
      const cell = fract(t * cells)
      const vein = rho > 0.3 && (cell < 0.14 || cell > 0.86)

      if (under && !isFore) {
        // yellow, with a black border holding a row of red spots
        if (margin < 3.5) {
          return within(margin, 0.9, 2.8) && within(cell, 0.22, 0.78) ? RED : DARK + 1
        }

        return vein ? DARK + 1 : YELLOW
      }
      if (margin < 0.9 || (isFore && within(margin, 2.3, 3.3)) || vein) {
        return DARK + 1
      }
      if (under && rho > 0.7) {
        return YELLOW
      }

      return rho < 0.3 ? WHITE2 : WHITE
    }
    case 'lime': {
      const ground = under ? BROWN : DARK
      const cells = isFore ? 4 : 5
      const cell = fract(t * cells)

      if (within(margin, 1.0, 2.3) && within(fract(t * cells * 1.5), 0.25, 0.75)) {
        return YELLOW
      }
      if (isFore) {
        if (within(rho, 0.46, 0.66) && within(cell, 0.15, 0.85)) {
          return YELLOW
        }
        if (rho < 0.4 && rho > 0.12 && (under ? grain < 9 : grain < 4)) {
          return YELLOW2
        }
      } else {
        if (Math.hypot(a - 0.17, b + 0.5) < 0.085) {
          return RED2
        }
        if (within(rho, 0.14, 0.56)) {
          return cell < 0.1 && rho > 0.3 ? ground + 1 : rho < 0.24 ? YELLOW2 : YELLOW
        }
      }

      return rho > 0.6 && grain < 2 ? ground : ground + 1
    }
    case 'emigrant': {
      if (!under && isFore && margin < 1.1 && t > 0.3) {
        return DARK + 1
      }
      if (under && !isFore && Math.hypot(a - 0.38, b + 0.3) < 0.05) {
        return YELLOW2
      }

      return rho < 0.42 ? GREEN + 1 : grain < 5 ? GREEN + 1 : GREEN
    }
    case 'rose': {
      const cells = isFore ? 4 : 5
      const cell = fract(t * cells)

      if (isFore) {
        if ((within(rho, 0.44, 0.7) && within(cell, 0.12, 0.88)) || (within(rho, 0.8, 0.9) && t > 0.45 && within(cell, 0.15, 0.85))) {
          return WHITE2
        }
      } else {
        if (within(rho, 0.46, 0.64) && within(cell, 0.2, 0.8)) {
          return RED
        }
        if (within(margin, 0.9, 2.3) && within(fract(t * cells + 0.5), 0.22, 0.78) && b > -0.78) {
          return RED2
        }
      }

      return rho > 0.6 && grain < 2 ? DARK : DARK + 1
    }
  }
}

// with the wings shut the forewing is drawn back behind the hindwing
const BACK = 0.24
const BACK_COS = Math.cos(BACK)
const BACK_SIN = Math.sin(BACK)

export const key = (x: number, y: number): number => (y + 256) * 1024 + (x + 256)

/**
 * One side's pair of wings, laid from the thorax at (px, py) along `forward`
 * (the pixels one wing length ahead covers) and `out` (one wing length out
 * from the body). `shut` draws the pair as it lies folded; `flat` paints every
 * pixel one colour.
 */
export function drawWings(
  into: Map<number, number>,
  species: Species,
  px: number,
  py: number,
  forward: [number, number],
  out: [number, number],
  shut: boolean,
  under: boolean,
  flat = 0,
): void {
  const [ax, ay] = forward
  const [bx, by] = out
  const det = ax * by - ay * bx

  if (Math.abs(det) < 1e-6) {
    return
  }
  let x0 = Infinity
  let x1 = -Infinity
  let y0 = Infinity
  let y1 = -Infinity

  for (const [a, b] of [[0, -1.1], [0, 0.75], [1.1, -1.1], [1.1, 0.75]] as const) {
    x0 = Math.min(x0, px + b * ax + a * bx)
    x1 = Math.max(x1, px + b * ax + a * bx)
    y0 = Math.min(y0, py + b * ay + a * by)
    y1 = Math.max(y1, py + b * ay + a * by)
  }
  for (let y = Math.floor(y0); y <= Math.ceil(y1); y++) {
    for (let x = Math.floor(x0); x <= Math.ceil(x1); x++) {
      const dx = x + 0.5 - px
      const dy = y + 0.5 - py
      const b = (dx * by - dy * bx) / det
      const a = (ax * dy - ay * dx) / det

      if (a < 0) {
        continue
      }
      // the forewing's own coordinates when it is drawn back
      let fa = a
      let fb = b

      if (shut) {
        const da = a - species.fore.root[0]
        const db = b - species.fore.root[1]

        fa = species.fore.root[0] + da * BACK_COS - db * BACK_SIN
        fb = species.fore.root[1] + da * BACK_SIN + db * BACK_COS
      }
      const onFore = inside(species.fore, fa, fb)
      const onHind = inside(species.hind, a, b)

      if (!onFore && !onHind) {
        continue
      }
      // from above the forewing lies over the hindwing; folded, the hindwing covers it
      const isFore = shut ? !onHind : onFore

      into.set(key(x, y), flat !== 0 ? flat : isFore ? paint(species, true, fa, fb, x, y, under) : paint(species, false, a, b, x, y, under))
    }
  }
}

/** The body and antennae, head along (fx, fy), nudged by (ox, oy). */
export function drawBody(into: Map<number, number>, species: Species, px: number, py: number, fx: number, fy: number, ox: number, oy: number, above: boolean): void {
  const L = species.size
  const feelers = above ? [0.34, -0.34] : [0.15, 0.55].map(angle => angle * (ox * -fy + oy * fx > 0 ? -1 : 1))

  for (const angle of feelers) {
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    const dx = fx * cos - fy * sin
    const dy = fx * sin + fy * cos

    for (let s = 1; s <= L * (above ? 0.33 : 0.26); s += 0.5) {
      const k = key(Math.floor(px + ox + fx * L * 0.3 + dx * s), Math.floor(py + oy + fy * L * 0.3 + dy * s))

      if (!into.has(k)) {
        into.set(k, DARK)
      }
    }
  }
  for (let s = above ? -0.56 : -0.22; s <= 0.32; s += 0.5 / L) {
    const x = px + ox + fx * L * s
    const y = py + oy + fy * L * s

    into.set(key(Math.floor(x), Math.floor(y)), s > 0.22 ? DARK + 2 : species.body)
    if (above && s > -0.12 && s < 0.2) {
      // the thorax is a little stouter
      into.set(key(Math.floor(x + 0.5), Math.floor(y + 0.5)), species.body)
    }
  }
}
