// The nest and who lives in it: the woven cup, the eggs, the chicks at each
// age, their gapes, and the parent bulbul seen from above.

import { Canvas, TAU, hyp, sgn, bayer, family, grain, hash, ink, noise } from './raster.js'

// twigs from straw to dark, then the two tones of the cup's lining
const TWIG = family(['#d9c191', '#b99c6f', '#917451', '#6a533b', '#4c3b2b'], ['#7d7770', '#635e5a', '#4d4847', '#383436', '#28252a'])
const EGG = family(['#fff1ec', '#f6d5d0', '#e0b0ae', '#c39494'], ['#c0afc0', '#a996ab', '#897990', '#6d6077'])
const SPECK = ink('#b9483d', '#864650')
const SPECK_DARK = ink('#8a3138', '#63323f')
const SKIN = family(['#f6bfae', '#e7a08f', '#c98075', '#a8665f'], ['#a98089', '#906a76', '#705260', '#58414e'])
const BULGE = ink('#77708a', '#3d3a52')
const DOWN = ink('#e6dccb', '#8f8b96')
const PIN = ink('#6f6c7c', '#33324a')
const BILL = ink('#dcae52', '#9a8250')
const BROWN = family(['#ae977b', '#8b735b', '#695544', '#514034'], ['#6f636a', '#574c57', '#403845', '#2f2a36'])
const SCALE = ink('#cdb999', '#7d7786')
const BLACK = family(['#544c46', '#2f2a26', '#1b1816'], ['#2a2c40', '#0d0e18', '#06070d'])
const WHITE = family(['#ffffff', '#e9e2d3'], ['#b4c0da', '#8f9cbc'])
const RIM = ink('#c4b9a3', '#535f84')
// the one bright thing in the scene, and it stays bright at night
const GAPE = family(['#ffd83a', '#ff9d1c', '#e3541b'], ['#ffd23d', '#f59020', '#cf4a1c'])

const clamp = (value: number, low: number, high: number): number => Math.max(low, Math.min(high, value))

/** How much larger than its drawing the parent is. */
export const BIRD = 1.3
export const NEST_R = 25
export const CUP_R = 15

/** The cup nest: a wall of fine twigs woven round, and a lining of rootlets. */
export function nest(c: Canvas, cx: number, cy: number, z: number): void {
  const mid = (NEST_R + CUP_R) / 2
  const halfWall = (NEST_R - CUP_R) / 2

  for (let y = Math.floor(cy - NEST_R - 3); y <= cy + NEST_R + 3; y++) {
    for (let x = Math.floor(cx - NEST_R - 3); x <= cx + NEST_R + 3; x++) {
      const dx = x + 0.5 - cx
      const dy = y + 0.5 - cy
      const d = hyp(dx, dy)
      const angle = Math.atan2(dy, dx)
      const toLight = (dx * c.lx + dy * c.ly) / Math.max(d, 0.01)

      if (d <= CUP_R) {
        // the lining: fine fibres laid round and round, darker where the wall shades them
        const fibre = noise(angle * d * 0.9 + 40, d * 1.9, 5)
        const tone = 3.5 + toLight * (d / CUP_R) * 0.9 - (fibre > 0.6 ? 1.1 : 0) + grain(x, y) * 0.7

        c.put(x, y, TWIG + clamp(Math.round(tone), 2, 4), z - 0.45)
      } else if (d <= NEST_R + (noise(angle * 6 + 20, 0, 9) - 0.5) * 3.5) {
        // the wall is a rounded ring: one slope faces out, the other into the cup
        const slope = (d - mid) / halfWall
        const weave = noise(angle * d * 0.42 + 60, d * 1.15, 3)
        const tone = 1.55 - slope * toLight * 1.2 + (weave - 0.5) * 2.6 + grain(x, y) * 0.8 + (d < CUP_R + 1.2 ? 1 : 0)

        c.put(x, y, TWIG + clamp(Math.round(tone), 0, 3), z)
      }
    }
  }

  // loose twigs laid round the wall, some with an end sticking out
  for (let i = 0; i < 58; i++) {
    const h = (k: number): number => hash(i, k, 77)
    const start = h(1) * TAU
    const radius = CUP_R + 1.5 + h(2) * (NEST_R - CUP_R + 0.5)
    const long = 7 + h(3) * 13
    const drift = (h(4) - 0.5) * 0.9
    const tone = TWIG + (h(5) < 0.4 ? 0 : h(5) < 0.6 ? 1 : h(5) < 0.85 ? 3 : 2)

    for (let s = -long / 2; s <= long / 2; s += 0.5) {
      const r = radius + drift * s
      const a = start + s / radius

      if (r > CUP_R + 0.3 && r < NEST_R + 5) {
        c.put(Math.floor(cx + Math.cos(a) * r), Math.floor(cy + Math.sin(a) * r), tone, z + 0.02)
      }
    }
  }
}

/** An egg: pale pink, speckled with red, more thickly at the blunt end. */
export function egg(c: Canvas, x: number, y: number, angle: number, z: number, seed: number): void {
  const a = 5.2
  const b = 3.8

  c.blit(x, y, angle, a + 1, z, (u, v, px, py) => {
    const t = u / a

    if (Math.abs(t) >= 1) {
      return 0
    }
    const half = b * Math.sqrt(1 - t * t) * (1 + 0.16 * t)

    if (Math.abs(v) > half) {
      return 0
    }
    const wx = u * Math.cos(angle) - v * Math.sin(angle)
    const wy = u * Math.sin(angle) + v * Math.cos(angle)
    const lit = (wx / a) * c.lx + (wy / b) * c.ly
    const edge = hyp(t, v / b)

    if (hash(px, py, seed) < 0.1 + 0.2 * (t + 1) * 0.5 + (t > 0.3 ? 0.14 : 0)) {
      return hash(px, py, seed + 1) < 0.35 ? SPECK_DARK : SPECK
    }
    const tone = 1.05 - lit * 1.5 + grain(px, py) * 0.7 + (edge > 0.82 ? 0.5 : 0)

    return EGG + clamp(Math.round(tone), 0, 2)
  })
}

/** A wide-open mouth aimed straight up: a yellow flange round an orange throat. */
export function gape(c: Canvas, x: number, y: number, angle: number, size: number, z: number): void {
  const a = size * 1.18
  const b = size * 0.9

  c.blit(x, y, angle, a + 2, z, (u, v) => {
    const q = hyp(u / a, v / b)

    if (q > 1) {
      // the tips of the two halves of the bill
      return Math.abs(v) < 0.75 && Math.abs(u) < a + 1 ? GAPE : 0
    }

    return q > 0.66 ? GAPE : q > 0.3 ? GAPE + 1 : GAPE + 2
  })
}

export type Age = 'egg' | 'bare' | 'pin' | 'feathered'
/** How big a mouth is at each age. */
export const GAPE_SIZE: Record<Age, number> = { egg: 4, bare: 4.6, pin: 4.9, feathered: 5.2 }
export type Mood = 'awake' | 'asleep' | 'gaping'

/** Where the three of a clutch lie in the cup, and which way each one's head points. */
export function clutch(cx: number, cy: number, age: Age, mood: Mood, turn: number): { x: number; y: number; angle: number; hx: number; hy: number }[] {
  const out = age === 'feathered' ? 8.4 : age === 'pin' ? 6.6 : 5.9

  return [0, 1, 2].map(i => {
    const a = turn + (i * TAU) / 3
    const x = cx + Math.cos(a) * out
    const y = cy + Math.sin(a) * out
    // asleep, each lies round the heap with its head on the next one's back
    const angle = mood === 'asleep' ? a + TAU * 0.3 : mood === 'gaping' ? a : a + 0.5
    const reach = mood === 'asleep' ? (age === 'feathered' ? 5.5 : 4.6) : mood === 'gaping' ? (age === 'feathered' ? 2.6 : 2.4) : age === 'feathered' ? 6.5 : 5.4

    return { x, y, angle, hx: x + Math.cos(angle) * reach, hy: y + Math.sin(angle) * reach }
  })
}

/** One chick: a body, and a head that is up, down, or all mouth. */
export function chick(c: Canvas, at: { x: number; y: number; angle: number; hx: number; hy: number }, age: Age, mood: Mood, z: number, seed: number): void {
  const a = age === 'feathered' ? 8.4 : age === 'pin' ? 7.4 : age === 'egg' ? 5.2 : 6.4
  const b = age === 'feathered' ? 5.6 : age === 'pin' ? 5 : age === 'egg' ? 3.6 : 4.4
  const tones = age === 'feathered' ? BROWN : SKIN
  const cos = Math.cos(at.angle)
  const sin = Math.sin(at.angle)

  c.blit(at.x, at.y, at.angle, a + 1, z, (u, v, px, py) => {
    const q = hyp(u / a, v / b)

    if (q > 1) {
      return 0
    }
    const lit = ((u * cos - v * sin) / a) * c.lx + ((u * sin + v * cos) / b) * c.ly
    const tone = 1.1 - lit * 1.6 + grain(px, py) * 0.8 + (q > 0.84 ? 0.6 : 0)
    const base = tones + clamp(Math.round(age === 'feathered' ? tone - 0.5 : tone), 0, 2)

    if (age === 'feathered') {
      // darker wings folded along each side, pale edges to the feathers of the back
      if (Math.abs(v) > b * 0.52 && u < a * 0.35 && q < 0.94) {
        return (Math.round(Math.abs(v) * 1.3) & 1) === 0 ? BROWN + 2 : BROWN + 3
      }

      return ((Math.round(u * 0.8) + Math.round(v)) & 3) === 0 && (Math.round(u * 0.8) & 1) === 0 && q < 0.85 ? SCALE : base
    }
    if (age === 'pin') {
      // the feathers are coming: a grey band of sheaths down the back, grey on the wings
      if (Math.abs(v) < b * 0.42 && u < a * 0.6 && q < 0.9) {
        return ((px + py) & 1) === 0 || Math.abs(v) < 0.7 ? PIN : SKIN + 2
      }
      if (Math.abs(v) > b * 0.62 && u < a * 0.2 && u > -a * 0.55) {
        return (px & 1) === 0 ? PIN : base
      }

      return base
    }
    // bare: a few wisps of down
    return hash(px, py, seed) < 0.06 && q < 0.7 ? DOWN : base
  })

  const hx = at.hx
  const hy = at.hy
  const head = age === 'feathered' ? 3.5 : age === 'pin' ? 3.2 : age === 'egg' ? 2.5 : 2.9

  if (mood === 'gaping') {
    // the head thrown back under the mouth
    c.blit(hx, hy, at.angle, head + 2, z + 0.25, (u, v) => (hyp(u, v) <= head + 1.6 ? (age === 'feathered' ? BLACK + 1 : age === 'pin' ? PIN : SKIN + 2) : 0))
    gape(c, hx, hy, at.angle, GAPE_SIZE[age], z + 0.3)

    return
  }
  c.blit(hx, hy, at.angle, head + 3, z + 0.1, (u, v, px, py) => {
    const d = hyp(u, v)
    const lit = ((u * cos - v * sin) * c.lx + (u * sin + v * cos) * c.ly) / head + grain(px, py) * 0.4

    if (d > head) {
      // the bill, only on a head that is up
      return mood === 'awake' && u > 0 && u < head + 2 && Math.abs(v) < (head + 2.3 - u) * 0.62 ? BILL : 0
    }
    if (age === 'feathered') {
      return BLACK + (lit > 0.3 ? 0 : 1)
    }
    // closed eyes are dark bulges on each side of a bare head
    if (Math.abs(Math.abs(v) - head * 0.6) < 0.85 && Math.abs(u - head * 0.15) < 1.1) {
      return BULGE
    }
    if (age === 'pin' && Math.abs(v) < head * 0.42 && u < head * 0.5) {
      return PIN
    }

    return SKIN + (lit > 0.25 ? 0 : d > head - 0.9 && lit < 0 ? 2 : 1)
  })
}

/**
 * A red-vented bulbul from above, its middle at (x, y), facing `heading`:
 * black crested head, scaly brown back, wings folded to a white rump, a dark
 * tail tipped white. `fluff` above 1 is a bird settled low to brood.
 */
export function bulbul(c: Canvas, x: number, y: number, heading: number, fluff: number, z: number): void {
  const cos = Math.cos(heading)
  const sin = Math.sin(heading)
  const bodyLong = 13.5
  const bodyWide = 9.2 * fluff
  const headAt = fluff > 1 ? 12 : 13.5
  const light = (u: number, v: number): number => (u * cos - v * sin) * c.lx + (u * sin + v * cos) * c.ly
  const sideLight = light(0, 1)

  c.blit(x - cos * 7 * BIRD, y - sin * 7 * BIRD, heading, 32 * BIRD, z, (u0, v0, px, py) => {
    const u = u0 / BIRD - 7
    const v = v0 / BIRD
    const side = Math.abs(v)
    const g = grain(px, py)
    const hu = u - headAt

    // the head
    if (hyp(hu / 5.5, v / 5.1) <= 1) {
      const lit = light(hu, v) / 5 + g * 0.5

      // the crest: a darker tuft lying back along the crown
      if (hu < 0.5 && side < 1.6 + hu * 0.25) {
        return BLACK + 2
      }

      return BLACK + (lit > 0.38 ? 0 : lit < -0.3 ? 2 : 1)
    }
    // the bill
    if (hu > 0 && hu < 9.2 && side < (9.4 - hu) * 0.4) {
      return BLACK + 2
    }

    const inBody = hyp(u / bodyLong, v / bodyWide) <= 1

    // the black of the hood breaks up into the brown of the back
    if (inBody && hu < 0 && hu > -7 && bayer(px, py) < (hu + 7) * 4 - side * 1.6) {
      return BLACK + 1
    }

    // the folded wings: long feathers, each with a pale edge
    const w = (u + 16) / 23

    if (w > 0 && w < 1) {
      const centre = 2.2 * fluff + (bodyWide - 3.2 - 2.2 * fluff) * w ** 0.8
      const half = 3.4 * Math.sin(Math.PI * w ** 0.7) ** 0.7
      const off = side - centre

      if (Math.abs(off) <= half) {
        const feather = (((off + half) % 2.2) + 2.2) % 2.2

        if (off > half - 1) {
          return sgn(v) * sideLight > 0 ? SCALE : BROWN + 3
        }

        return feather < 1 ? BROWN + 2 : BROWN + (w < 0.45 ? 3 : 1)
      }
    }

    // the back: brown feathers with pale edges, which is what makes it scaly
    if (hyp(u / bodyLong, v / bodyWide) <= 1 && u > -11.5) {
      const row = Math.floor((u + 40) / 3)
      const cell = (((Math.floor(v + 40) + (row % 2) * 2) % 4) + 4) % 4
      const within = (((u + 40) % 3) + 3) % 3

      if ((within < 1 && cell !== 3) || (within >= 1 && within < 2 && cell === 3)) {
        return SCALE
      }
      const lit = (sgn(v) * sideLight * side) / bodyWide + g * 0.5

      return BROWN + (lit > 0.22 ? 0 : lit < -0.28 ? 2 : 1)
    }

    // the white rump behind the wing tips
    if (u <= -9 && u > -18 && side < 3.6 - Math.max(0, -13 - u) * 0.25) {
      return u < -17 || side > 2.5 ? WHITE + 1 : WHITE
    }

    // the tail
    if (u <= -14 && u > -36) {
      const q = (-14 - u) / 22
      const half = (2.3 + q * 1.5) * (q > 0.88 ? 1 - 0.3 * ((q - 0.88) / 0.12) ** 2 : 1)

      if (side <= half) {
        if (q > 0.87) {
          return side > half - 1 || q > 0.96 ? RIM : WHITE
        }

        return side < 0.5 ? BROWN + 3 : BLACK + (q > 0.5 || side > half - 1 ? 1 : 0)
      }
    }

    return 0
  })
}

/** Half an eggshell, left where the chick came out of it. */
export function shell(c: Canvas, x: number, y: number, angle: number, z: number): void {
  c.blit(x, y, angle, 5, z, (u, v, px, py) => {
    const q = hyp(u / 3.6, v / 3.2)

    if (q > 1 || u > 0.4 + ((px + py) & 1)) {
      return 0
    }

    return q < 0.55 ? EGG + 3 : EGG + (u < -2 ? 1 : 0)
  })
}
