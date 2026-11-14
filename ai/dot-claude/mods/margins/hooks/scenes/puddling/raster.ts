// The shared ground of the picture: colours, ordered dither, noise, and the
// writer that turns a grid of colour indexes into svg paths.

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]
export const bayer = (x: number, y: number): number => BAYER[(y & 3) * 4 + (x & 3)] as number

// Every colour is a class with a day value and a night value. A family is
// three neighbouring tones: lit, plain and shaded.
export const INKS: [light: string, dark: string][] = [['none', 'none']]
export const ink = (light: string, dark: string): number => INKS.push([light, dark]) - 1
export const family = (light: [string, string, string], dark: [string, string, string]): number => {
  const first = ink(light[0], dark[0])

  ink(light[1], dark[1])
  ink(light[2], dark[2])

  return first
}

export const SHADOW = ink('#cdc4ae', '#080c18')
// loose grains of sand: one darker, one paler than the paper
export const GRAIN = ink('#d3c8b0', '#1c2540')
ink('#fbf8f0', '#18203a')
// damp sand, from just damp to wet; by night the wet catches a little sky
export const DAMP = family(['#e3d9c3', '#d3c6aa', '#bfb092'], ['#131b31', '#172039', '#1c2743'])
export const TWIG = family(['#a8937a', '#86705a', '#614f40'], ['#4b526d', '#394059', '#252a40'])
export const PEBBLES = [
  family(['#d9d4c9', '#bcb6aa', '#989185'], ['#3b4564', '#2c3552', '#1d2439']),
  family(['#dfcdae', '#c7b08b', '#a38b68'], ['#463f58', '#363148', '#242135']),
  family(['#c2c7c8', '#a0a7aa', '#7b8387'], ['#34405e', '#27314c', '#191f35']),
  family(['#d8b9a4', '#bf9a84', '#987563'], ['#4a3d55', '#3a2f45', '#272033']),
]

const NAMES = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'
const cls = (index: number): string => NAMES[index] as string
export const GROUND_CLASS = 'Z'

/** The palette: day by default, night under the dark scheme. Call after every ink is made. */
export const style = (): string =>
  `<style>.${GROUND_CLASS}{fill:#f2ede2}` +
  INKS.slice(1)
    .map(([light], i) => `.${cls(i + 1)}{stroke:${light}}`)
    .join('') +
  `@media (prefers-color-scheme:dark){.${GROUND_CLASS}{fill:#10172a}` +
  INKS.slice(1)
    .map(([, dark], i) => `.${cls(i + 1)}{stroke:${dark}}`)
    .join('') +
  `}</style>`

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

/**
 * A grid as horizontal runs, one path per colour, in relative moves. Single
 * pixels standing two or four apart, as ordered dither leaves them, are
 * written as one dashed run each.
 */
export function runs(grid: Uint8Array, wide: number, high: number): string {
  // per colour: solid runs, then runs dashed 1 on 1 off, then 1 on 3 off
  const paths: string[][] = INKS.map(() => ['', '', ''])
  const last: [x: number, y: number][][] = INKS.map(() => [[0, 0], [0, 0], [0, 0]])
  const emit = (inkAt: number, kind: number, x: number, y: number, length: number): void => {
    const at = (last[inkAt] as [number, number][])[kind] as [number, number]
    const slot = paths[inkAt] as string[]

    slot[kind] += slot[kind] === '' ? `M${x} ${y}h${length}` : `m${x - at[0]} ${y - at[1]}h${length}`
    at[0] = x + length
    at[1] = y
  }

  for (let y = 0; y < high; y++) {
    const found: [x: number, length: number, ink: number][] = []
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
      found.push([x, end - x, inkAt])
      x = end
    }
    const used = new Uint8Array(found.length)

    for (const gap of [2, 4]) {
      for (let i = 0; i < found.length; i++) {
        const [x0, length, inkAt] = found[i] as [number, number, number]

        if (used[i] === 1 || length !== 1) {
          continue
        }
        // the chain of same-coloured single pixels, each `gap` after the last
        const chain = [i]
        let want = x0 + gap

        for (let j = i + 1; j < found.length && (found[j] as [number, number, number])[0] <= want; j++) {
          const [xj, lengthJ, inkJ] = found[j] as [number, number, number]

          if (xj === want && lengthJ === 1 && inkJ === inkAt && used[j] === 0) {
            chain.push(j)
            want += gap
          }
        }
        if (chain.length >= 3) {
          for (const j of chain) {
            used[j] = 1
          }
          emit(inkAt, gap / 2, x0, y, (chain.length - 1) * gap + 1)
        }
      }
    }
    for (let i = 0; i < found.length; i++) {
      if (used[i] === 0) {
        const [x0, length, inkAt] = found[i] as [number, number, number]

        emit(inkAt, 0, x0, y, length)
      }
    }
  }
  const dash = ['', ' stroke-dasharray="1 1"', ' stroke-dasharray="1 3"']

  return (
    `<g transform="translate(0 .5)" fill="none">` +
    paths.map((kinds, i) => kinds.map((d, kind) => (d === '' ? '' : `<path class="${cls(i)}"${dash[kind]} d="${d}"/>`)).join('')).join('') +
    `</g>`
  )
}
