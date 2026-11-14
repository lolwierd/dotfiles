// Bulbul's nest: a balcony pot of bougainvillea seen from above, with a
// red-vented bulbul's nest in its outer branches, by the message box.
//
// The picture is pixel art drawn only in the margins. A pixel is 1/400 of the
// window's height on the desktop. Nothing moves: a drawing is one moment, and
// the hour, the season and the session decide what that moment holds.

import type { Scene, SceneState } from './contract.js'
import { type Age, CUP_R, GAPE_SIZE, type Mood, bulbul, chick, clutch, egg, gape, nest, shell } from './nest.js'
import { BRACT, BRACT_DRY, BRACT_PALE, type Spray, bract, drawPieces, pot, spray, triad } from './plant.js'
import { Canvas, TAU, hyp, sgn, encode, hash, ink, style } from './raster.js'

const SHADOW = ink('#c9c0ab', '#080c18')

export type Surface = 'desktop' | 'mobile'
export type Side = 'left' | 'right'

// ------------------------------------------------------------------ clock

const IST = 5.5 * 3600_000
const DAY = 86_400_000

/** What the moment is, in Indian time. */
export type Moment = {
  /** Days since the epoch, and the day of the year from 0. */
  day: number
  dayOfYear: number
  /** The hour of the day, 0 to 24, with its fraction. */
  hour: number
  isNight: boolean
  /** How far through the daylight it is, 0 at sunrise to 1 at sunset; at night, 0.3. */
  sun: number
  /** How much of the bougainvillea is in colour, about 0.3 in the monsoon to 1 in March. */
  bloom: number
}

export function momentOf(now: number): Moment {
  const local = now + IST
  const day = Math.floor(local / DAY)
  const date = new Date(day * DAY)
  const dayOfYear = Math.round((date.getTime() - Date.UTC(date.getUTCFullYear(), 0, 1)) / DAY)
  const hour = (local - day * DAY) / 3600_000
  // sunrise and sunset through the year at about 19 degrees north
  const season = Math.cos((TAU * (dayOfYear + 10)) / 365)
  const rise = 6.55 + 0.55 * season
  const set = 18.65 - 0.6 * season
  const isNight = hour < rise || hour >= set

  return {
    day,
    dayOfYear,
    hour,
    isNight,
    sun: isNight ? 0.3 : (hour - rise) / (set - rise),
    bloom: 0.66 + 0.36 * Math.cos((TAU * (dayOfYear - 75)) / 365),
  }
}

/** Set a canvas's light: the sun crosses from the left in the morning to the right at dusk; at night a high moon. */
function lightFor(c: Canvas, moment: Moment): void {
  if (moment.isNight) {
    c.ox = 1.6
    c.oy = 2.4
  } else {
    const long = 1 / (0.45 + Math.sin(Math.PI * moment.sun))

    c.ox = 3.4 * long * Math.cos(Math.PI * moment.sun)
    c.oy = 3.4 * (0.4 + 0.4 * long)
  }
  const size = hyp(c.ox, c.oy)

  c.lx = -c.ox / size
  c.ly = -c.oy / size
}

// ------------------------------------------------------------------ story

export type Parent = 'away' | 'perched' | 'brooding'

/** What the nest holds and who is at it. */
export type Story = { age: Age; mood: Mood; parent: Parent; slot: number; turn: number; fallen: boolean }

export function storyOf(state: SceneState, moment: Moment): Story {
  const age: Age = state.context >= 0.8 ? 'feathered' : state.context >= 0.4 ? 'pin' : state.turns >= 3 ? 'bare' : 'egg'
  // by day the parent comes and goes in spells of twelve minutes
  const slot = Math.floor(state.now / 720_000)
  const isHome = hash(slot, 3, 19) < (age === 'egg' ? 0.55 : 0.42)

  return {
    age,
    mood: state.waiting ? 'gaping' : state.working ? 'asleep' : 'awake',
    parent: moment.isNight ? 'brooding' : isHome ? 'perched' : 'away',
    slot,
    turn: hash(Math.floor(state.sessionStart / 1000), 5, 23) * TAU,
    fallen: state.failedAt > 0 && state.now - state.failedAt >= 0 && state.now - state.failedAt < 600_000,
  }
}

// ----------------------------------------------------------------- layout

type Layout = {
  wide: number
  high: number
  sprays: Spray[]
  pot?: [x: number, y: number, r: number]
  nest?: [x: number, y: number]
  /** Where fallen bracts may lie: a box, and how many at most. */
  litter: [x0: number, y0: number, x1: number, y1: number, most: number]
}

const sprayOf = (curve: Spray['curve'], from: number, to: number, z: number, seed: number, gap: number, start: number, end: number, leaf: number, bracts: number, bloomFrom: number): Spray => ({
  curve,
  from,
  to,
  z,
  seed,
  gap,
  start,
  end,
  leaf,
  bracts,
  bloomFrom,
})

const DESKTOP_RIGHT: Layout = {
  wide: 153,
  high: 400,
  pot: [173, 286, 48],
  nest: [37, 354],
  litter: [70, 362, 112, 396, 2],
  sprays: [
    // the branch the nest is built on, and the two twigs that hold it
    sprayOf([152, 288, 100, 318, 52, 352], 2.6, 1.6, 0.5, 1, 15, 0.12, 0.72, 15, 2, 0.4),
    sprayOf([70, 341, 46, 318, 22, 325], 1.6, 1, 0.5, 2, 11, 0.35, 1, 13, 3, 0.6),
    sprayOf([62, 352, 62, 378, 46, 393], 1.5, 1, 0.45, 3, 12, 0.5, 1, 13, 1, 0.8),
    // the rest of the plant, along the window's edge
    sprayOf([151, 278, 126, 222, 134, 158], 3, 1.8, 0.9, 4, 12, 0.1, 1, 17, 6, 0.25),
    sprayOf([134, 158, 142, 112, 122, 74], 1.8, 1, 0.95, 5, 11, 0.1, 1, 16, 6, 0.2),
    sprayOf([150, 280, 122, 268, 100, 240], 2, 1, 1, 6, 12, 0.25, 1, 15, 4, 0.5),
    sprayOf([151, 294, 140, 344, 120, 386], 2.4, 1, 0.95, 7, 12, 0.15, 1, 16, 5, 0.35),
  ],
}

const DESKTOP_LEFT: Layout = {
  wide: 153,
  high: 400,
  litter: [8, 296, 126, 394, 7],
  sprays: [sprayOf([0, 188, 26, 176, 52, 204], 2, 1, 0.9, 11, 12, 0.1, 1, 16, 4, 0.5), sprayOf([0, 222, 16, 246, 36, 256], 1.6, 1, 0.85, 12, 12, 0.3, 1, 14, 2, 0.6)],
}

/** A desktop margin squeezed into a phone's narrower one, keeping its foot. */
function squeeze(from: Layout, wide: number, high: number, isRight: boolean): Layout {
  const k = 0.7
  const mx = (x: number): number => (isRight ? wide - (from.wide - x) * k : x * k)
  const my = (y: number): number => y + high - from.high

  return {
    wide,
    high,
    pot: from.pot && [mx(from.pot[0]) + 6, my(from.pot[1]), from.pot[2] - 6],
    nest: from.nest && [Math.round(mx(from.nest[0])), my(from.nest[1])],
    litter: [mx(from.litter[0]), my(from.litter[1]), mx(from.litter[2]), my(from.litter[3]), from.litter[4]],
    sprays: from.sprays.map(s => ({ ...s, curve: [mx(s.curve[0]), my(s.curve[1]), mx(s.curve[2]), my(s.curve[3]), mx(s.curve[4]), my(s.curve[5])] })),
  }
}

export const LAYOUTS: Record<Surface, Record<Side, Layout>> = {
  desktop: { left: DESKTOP_LEFT, right: DESKTOP_RIGHT },
  mobile: { left: squeeze(DESKTOP_LEFT, 112, 560, false), right: squeeze(DESKTOP_RIGHT, 112, 560, true) },
}

// ---------------------------------------------------------------- drawing

type Piece = { z: number; draw: () => void }

/** The nest and everything at it, as pieces drawn after the twigs that hold it. */
function nestPieces(c: Canvas, cx: number, cy: number, story: Story, moment: Moment, pieces: Piece[]): void {
  const z = 1
  const { age, parent } = story
  // under a brooding parent only a waiting clutch shows, as mouths round her
  const mood: Mood = story.mood

  pieces.push({ z: 1.5, draw: () => nest(c, cx, cy, z) })

  if (parent !== 'brooding') {
    pieces.push({
      z: 1.51,
      draw: () => {
        const spots = clutch(cx, cy, age, mood, story.turn)

        if (age === 'egg' && mood !== 'gaping') {
          spots.forEach((spot, i) => egg(c, spot.x, spot.y, story.turn + (i * TAU) / 3 + 1.2 + hash(i, 1, 5) * 0.8, z - 0.25, 31 + i))

          return
        }
        if (age === 'egg') {
          // just out: the broken shells lie where the eggs were
          spots.forEach((spot, i) => shell(c, spot.x - Math.cos(spot.angle) * 3.5, spot.y - Math.sin(spot.angle) * 3.5, spot.angle + 2 + i, z - 0.3))
        }
        // the heap is drawn round so each head rests on the next back
        spots.forEach((spot, i) => chick(c, spot, age, mood, z - 0.2 + i * 0.01, 41 + i))
        if (mood === 'asleep') {
          chick(c, spots[0] as (typeof spots)[0], age, mood, z - 0.17, 41)
        }
      },
    })
  }
  if (story.fallen) {
    const a = story.turn + 0.9

    pieces.push({ z: 1.52, draw: () => bract(c, cx + Math.cos(a) * (CUP_R - 3), cy + Math.sin(a) * (CUP_R - 3), a + 0.5, 11, 0.1, z + 0.1, BRACT) })
  }
  if (parent === 'perched') {
    // on the rim's far side, turned to look into the cup
    const at = -1.75 + hash(story.slot, 1, 29) * 1.25
    const lean = hash(story.slot, 2, 29) < 0.5 ? 1 : -1
    const heading = at + Math.PI + lean * 0.98

    pieces.push({ z: 3, draw: () => bulbul(c, cx + Math.cos(at) * 30, cy + Math.sin(at) * 30, heading, 1, z + 0.5) })
  }
  if (parent === 'brooding') {
    const heading = -2.45 + hash(moment.day, 4, 31) * 1.8
    const cos = Math.cos(heading)
    const sin = Math.sin(heading)

    pieces.push({ z: 3, draw: () => bulbul(c, cx - cos * 1, cy - sin * 1, heading, 1.18, z + 0.3) })
    if (mood === 'gaping') {
      const size = GAPE_SIZE[age] - 0.4
      const mouths: [number, number][] = [
        [9, -16.5],
        [2, 17],
        [-10, -16],
      ]

      pieces.push({
        z: 3.1,
        draw: () => mouths.forEach(([u, v]) => gape(c, cx + u * cos - v * sin, cy + u * sin + v * cos, heading + sgn(v) * 1.3, size, z + 0.35)),
      })
    }
  }
}

/** One margin at a moment, as svg paths in the margin's own pixels. */
export function drawMargin(surface: Surface, side: Side, story: Story, moment: Moment): string {
  const layout = LAYOUTS[surface][side]
  const c = new Canvas(layout.wide, layout.high)
  const pieces: Piece[] = []

  lightFor(c, moment)
  if (layout.pot !== undefined) {
    pot(c, ...layout.pot)
  }

  // bracts the wind has brought down: a new scatter every day, more of them in the flowering months
  const [x0, y0, x1, y1, most] = layout.litter
  const count = Math.round(most * moment.bloom * (0.55 + 0.45 * hash(moment.day, 1, layout.wide + x0)))

  for (let i = 0; i < count; i++) {
    const h = (k: number): number => hash(moment.day, i * 16 + k, 47 + x0)
    const x = x0 + h(1) * (x1 - x0)
    const y = y0 + h(2) * (y1 - y0)

    if (h(3) < 0.4) {
      triad(c, x, y, h(4) * TAU, 9 + h(5) * 2, 0.2, h(6) < 0.5 ? BRACT_PALE : BRACT_DRY, i)
    } else {
      bract(c, x, y, h(4) * TAU, 9 + h(5) * 3, (h(7) - 0.5) * 0.5, 0.2, h(6) < 0.4 ? BRACT_PALE : BRACT_DRY)
    }
  }

  for (const s of layout.sprays) {
    spray(c, s, moment.bloom, pieces)
  }
  if (layout.nest !== undefined) {
    nestPieces(c, layout.nest[0], layout.nest[1], story, moment, pieces)
  }
  drawPieces(pieces)
  c.shadows(SHADOW)

  return encode(c.ink, c.wide, c.high)
}

/** The scene for a surface: a whole, still svg. */
export function draw(surface: Surface, state: SceneState): string {
  const moment = momentOf(state.now)
  const story = storyOf(state, moment)
  const { left, right } = LAYOUTS[surface]

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" shape-rendering="crispEdges">${style()}` +
    `<rect class="_" width="100%" height="100%"/>` +
    `<svg viewBox="0 0 ${left.wide} ${left.high}" preserveAspectRatio="xMinYMax meet">${drawMargin(surface, 'left', story, moment)}</svg>` +
    `<svg viewBox="0 0 ${right.wide} ${right.high}" preserveAspectRatio="xMaxYMax meet">${drawMargin(surface, 'right', story, moment)}</svg>` +
    `</svg>`
  )
}

export function describe(state: SceneState): string {
  const moment = momentOf(state.now)
  const story = storyOf(state, moment)
  const young = story.age === 'egg' ? (story.mood === 'gaping' ? 'three hatchlings' : 'three speckled pink eggs') : story.age === 'bare' ? 'three bare chicks' : story.age === 'pin' ? 'three chicks in pin feathers' : 'three feathered chicks'
  const doing = story.mood === 'gaping' ? ', mouths wide open, waiting on you' : story.mood === 'asleep' && story.age !== 'egg' ? ', asleep in a heap' : ''
  const parent = story.parent === 'brooding' ? '; the parent broods over them for the night' : story.parent === 'perched' ? '; the parent is perched on the rim' : ''

  return `Bulbul's nest: a bougainvillea seen from above, and in its branches a nest with ${young}${doing}${parent}`
}

export const scene: Scene = {
  id: 'nest',
  title: "Bulbul's nest",
  render: state => ({ desktop: draw('desktop', state), mobile: draw('mobile', state), alt: describe(state) }),
}
