// The drawing surface every part of the nest scene shares: the colours, a
// small pixel grid with a height for each pixel, the shadow pass, and the
// writer that turns a grid into svg paths.

export const TAU = Math.PI * 2
export const hyp = (a: number, b: number): number => Math.sqrt(a * a + b * b)
export const sgn = (a: number): number => (a > 0 ? 1 : a < 0 ? -1 : 0)
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]
export const bayer = (x: number, y: number): number => BAYER[(y & 3) * 4 + (x & 3)] as number
/** The ordered-dither grain of a pixel, -0.5 to 0.5. */
export const grain = (x: number, y: number): number => (bayer(x, y) + 0.5) / 16 - 0.5

export function hash(ix: number, iy: number, seed: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed, 1442695041)

  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h ^= h >>> 16

  return (h >>> 0) / 4294967296
}

/** Smooth noise, 0 to 1. */
export function noise(x: number, y: number, seed: number): number {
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

// ---------------------------------------------------------------- colours

// Every colour is a class with a day value and a night value. A family is a
// run of neighbouring tones from lit to shaded; a shadow falling on a tone
// turns it into the next one down.
const INKS: [light: string, dark: string][] = [['none', 'none']]
const DARKER: number[] = [0]

export const ink = (light: string, dark: string): number => {
  DARKER.push(INKS.length)

  return INKS.push([light, dark]) - 1
}
export const family = (light: string[], dark: string[]): number => {
  const first = INKS.length

  light.forEach((tone, i) => {
    ink(tone, dark[i] as string)
    if (i > 0) {
      DARKER[first + i - 1] = first + i
    }
  })

  return first
}

const LETTERS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'
// one letter while they last, then a letter and a digit; `_` is the ground and `__` the dash
const cls = (index: number): string => (index < 52 ? (LETTERS[index] as string) : `${LETTERS[index - 52]}${Math.floor((index - 52) / 52)}`)

export function style(): string {
  return (
    `<style>._{fill:#f2ede2}.__{stroke-dasharray:1}` +
    INKS.slice(1)
      .map(([light], i) => `.${cls(i + 1)}{stroke:${light}}`)
      .join('') +
    `@media (prefers-color-scheme:dark){._{fill:#10172a}` +
    INKS.slice(1)
      .map(([, dark], i) => `.${cls(i + 1)}{stroke:${dark}}`)
      .join('') +
    `}</style>`
  )
}

// ------------------------------------------------------------------- grid

/** A margin's pixels: a colour and a height above the floor for each. */
export class Canvas {
  readonly ink: Uint8Array
  readonly z: Float32Array
  /** Where the light comes from, a unit vector, and how far a shadow falls per unit of height. */
  lx = -0.6
  ly = -0.8
  ox = 2.4
  oy = 3.2

  constructor(
    readonly wide: number,
    readonly high: number
  ) {
    this.ink = new Uint8Array(wide * high)
    this.z = new Float32Array(wide * high)
  }

  put(x: number, y: number, inkAt: number, z: number): void {
    if (x >= 0 && x < this.wide && y >= 0 && y < this.high && inkAt !== 0) {
      this.ink[y * this.wide + x] = inkAt
      this.z[y * this.wide + x] = z
    }
  }

  at(x: number, y: number): number {
    return x >= 0 && x < this.wide && y >= 0 && y < this.high ? (this.ink[y * this.wide + x] as number) : 0
  }

  /**
   * Draw a shape that lies at an angle: `shape` is asked for the colour at
   * each point near (cx, cy), in the shape's own frame, u along the angle.
   */
  blit(cx: number, cy: number, angle: number, reach: number, z: number, shape: (u: number, v: number, x: number, y: number) => number): void {
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)

    for (let y = Math.floor(cy - reach); y <= Math.ceil(cy + reach); y++) {
      for (let x = Math.floor(cx - reach); x <= Math.ceil(cx + reach); x++) {
        const dx = x + 0.5 - cx
        const dy = y + 0.5 - cy
        const inkAt = shape(dx * cos + dy * sin, -dx * sin + dy * cos, x, y)

        if (inkAt > 0) {
          this.put(x, y, inkAt, z)
        }
      }
    }
  }

  /**
   * Shadows. Everything drawn is a thin sheet at its height; it shades
   * whatever lies lower, displaced by the difference in height. On the floor
   * the shadow is a soft-edged dither; on a thing it is the next tone down.
   */
  shadows(shadowInk: number): void {
    const { wide, high, ink: inks, z } = this
    const cast = new Uint8Array(wide * high)
    const steps = 9
    const step = 0.2
    const dx: number[] = []
    const dy: number[] = []
    // the span of each row that has anything on it: only pixels a caster can reach are looked at
    const first = new Int32Array(high).fill(wide)
    const last = new Int32Array(high).fill(-1)
    const shaded = new Uint8Array(high + 2)

    for (let k = 1; k <= steps; k++) {
      dx.push(Math.round(this.ox * k * step))
      dy.push(Math.round(this.oy * k * step))
    }
    for (let y = 0; y < high; y++) {
      for (let x = 0; x < wide; x++) {
        if (inks[y * wide + x] !== 0) {
          if (first[y] === wide) {
            first[y] = x
          }
          last[y] = x
        }
      }
    }
    for (let y = 0; y < high; y++) {
      let from = wide
      let to = -1

      for (let k = 0; k < steps; k++) {
        const qy = y - (dy[k] as number)

        if (qy >= 0 && qy < high && (last[qy] as number) >= 0) {
          from = Math.min(from, (first[qy] as number) + (dx[k] as number))
          to = Math.max(to, (last[qy] as number) + (dx[k] as number))
        }
      }
      from = Math.max(0, from)
      to = Math.min(wide - 1, to)
      for (let x = from; x <= to; x++) {
        const at = y * wide + x
        const floor = inks[at] === 0 ? 0 : (z[at] as number)

        for (let k = 0; k < steps; k++) {
          const qx = x - (dx[k] as number)
          const qy = y - (dy[k] as number)

          if (qx < 0 || qx >= wide || qy < 0 || qy >= high) {
            continue
          }
          const q = qy * wide + qx

          if (inks[q] !== 0 && Math.abs((z[q] as number) - floor - (k + 1) * step) < 0.1001) {
            cast[at] = 1
            shaded[y] = 1
            break
          }
        }
      }
    }
    for (let y = 0; y < high; y++) {
      if (shaded[y] === 0 && shaded[y + 1] === 0 && (y === 0 || shaded[y - 1] === 0)) {
        continue
      }
      for (let x = 0; x < wide; x++) {
        const at = y * wide + x

        if (inks[at] !== 0) {
          if (cast[at] === 1) {
            inks[at] = DARKER[inks[at] as number] as number
          }
          continue
        }
        let sum = 0

        for (let j = -1; j <= 1; j++) {
          for (let i = -1; i <= 1; i++) {
            const nx = x + i
            const ny = y + j

            if (nx >= 0 && nx < wide && ny >= 0 && ny < high) {
              sum += cast[ny * wide + nx] as number
            }
          }
        }
        if (bayer(x, y) < (sum / 9) * 8 - 0.01) {
          inks[at] = shadowInk
        }
      }
    }
  }
}

/**
 * A grid as horizontal strokes, two paths per colour: plain runs, and runs of
 * every other pixel drawn as one dashed stroke, which is what keeps dither cheap.
 */
export function encode(grid: Uint8Array, wide: number, high: number): string {
  const solid: string[][] = INKS.map(() => [])
  const dashed: string[][] = INKS.map(() => [])
  const pen = new Int32Array(INKS.length * 4).fill(-1)
  const stroke = (paths: string[][], slot: number, x: number, y: number, long: number): void => {
    const px = pen[slot * 2] as number
    const into = paths[slot >> 1] as string[]

    into.push(px < 0 ? `M${x} ${y}h${long}` : `m${x - px} ${y - (pen[slot * 2 + 1] as number)}h${long}`)
    pen[slot * 2] = x + long
    pen[slot * 2 + 1] = y
  }

  const done = new Uint8Array(wide)

  for (let y = 0; y < high; y++) {
    const row = y * wide
    let x = 0

    done.fill(0)
    while (x < wide) {
      const inkAt = grid[row + x] as number

      if (inkAt === 0 || done[x] === 1) {
        x++
        continue
      }
      let end = x + 1

      while (end < wide && grid[row + end] === inkAt) {
        end++
      }
      if (end === x + 1) {
        // a lone pixel: how many more lone ones follow, each one pixel apart
        let count = 1

        while (x + count * 2 < wide && grid[row + x + count * 2] === inkAt && grid[row + x + count * 2 - 1] !== inkAt && (x + count * 2 + 1 >= wide || grid[row + x + count * 2 + 1] !== inkAt)) {
          done[x + count * 2] = 1
          count++
        }
        if (count > 1) {
          stroke(dashed, inkAt * 2 + 1, x, y, count * 2 - 1)
          x++
          continue
        }
      }
      stroke(solid, inkAt * 2, x, y, end - x)
      x = end
    }
  }

  return (
    `<g transform="translate(0 .5)" fill="none">` +
    INKS.map((_, i) => {
      const plain = (solid[i] as string[]).join('')
      const dotted = (dashed[i] as string[]).join('')

      return (plain === '' ? '' : `<path class="${cls(i)}" d="${plain}"/>`) + (dotted === '' ? '' : `<path class="${cls(i)} __" d="${dotted}"/>`)
    }).join('') +
    `</g>`
  )
}
