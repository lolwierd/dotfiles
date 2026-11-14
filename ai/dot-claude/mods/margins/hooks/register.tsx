import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, ThemeSetArgs } from 'claude-code'

import { makeColors } from './make-colors.js'
import type { SceneState } from './scenes/contract.js'
import { SCENES, sceneById } from './scenes/index.js'
import type { MarginsSession } from '../types'

const PLUGIN = 'margins'
const BACKDROP = 'margins'
const LIMIT = 131072
// Tools that put a question to the person.
const ASKING_TOOLS = ['AskUserQuestion', 'ExitPlanMode']
// `$.store` keys: the scene the person pinned with /scene (absent: a random
// one each session), and the scene the last session drew, so a random pick
// does not show the same one twice in a row.
const PINNED = 'pinned'
const LAST = 'last'

// Paper and ink by day, indigo and a pale ink by night, the grounds every
// scene is drawn on. The accent is a deep pond green, so vermilion stays the
// colour of danger.
const { theme, problems } = makeColors({
  label: 'Margins',
  roles: { accent: '#2f6b5a', danger: '#d9482b', success: '#4b7d46', warning: '#a8731c', pro: '#6b5aa0' },
  light: {
    gray: {
      anchors: {
        'surface-0': '#f2ede2',
        'surface-1': '#f6f2e9',
        'surface-2': '#faf7f0',
        'text-primary': '#22262b',
        'text-secondary': '#454b52',
        'text-muted': '#5f666d',
      },
    },
  },
  dark: {
    gray: {
      anchors: {
        'surface-0': '#10172a',
        'surface-1': '#141c32',
        'surface-2': '#19223a',
        'surface-3': '#1c2640',
        'text-primary': '#dfe7f6',
        'text-secondary': '#b5c2dd',
        'text-muted': '#8f9ebe',
      },
    },
  },
})

// The chat sits under a plain veil of the ground's own colour (no tint, so
// each mode uses its own) with no blur: the pixels in the margins stay crisp.
const LOOK: ThemeSetArgs = {
  colors: theme,
  backdrop: { scene: BACKDROP, glass: { blur: 0, opacity: 0.8 } },
}

const IDLE: MarginsSession = { scene: '', sessionStart: 0, working: false, waiting: false, turns: 0, context: 0, failedAt: 0 }
const session = atom({ plugin: 'margins', key: 'session' } as const, IDLE, { shape: 'session-1' })

let isWaiting = false
// A failed tool call is noted here and written with the next change, so a
// failure costs no redraw of its own.
let failedAt = 0

/**
 * Writes a change to the session. Every write redraws the scene, so one is
 * made only at a session start, a turn's start or end, a wait's start or
 * end, or a /scene pick. Never throws: the scene is decoration.
 */
async function change($: EngineInterface, patch: Partial<MarginsSession>): Promise<void> {
  try {
    await update($, session, held => ({ ...held, ...patch, failedAt: Math.max(held.failedAt, failedAt) }))
  } catch {
    // The scene stays as it was until the next change.
  }
}

/** How full the context is, 0 to 1, or what was held when it can't be read. */
async function contextNow($: EngineInterface, held: number): Promise<number> {
  try {
    const percent = (await $.session.usage()).context.percent

    return typeof percent === 'number' ? Math.min(1, Math.max(0, percent / 100)) : held
  } catch {
    return held
  }
}

function random(): number {
  return (crypto.getRandomValues(new Uint32Array(1))[0] ?? 0) / 2 ** 32
}

/** The scene a new session shows: the pinned one, or a random one that is not the last session's. */
async function chooseScene($: EngineInterface): Promise<string> {
  try {
    const pinned = await $.store.get(PINNED)

    if (typeof pinned === 'string' && sceneById(pinned) !== undefined) {
      return pinned
    }
    const last = await $.store.get(LAST)
    const others = SCENES.filter(scene => scene.id !== last)
    const pool = others.length > 0 ? others : SCENES
    const pick = pool[Math.floor(random() * pool.length)] ?? SCENES[0]
    const id = pick?.id ?? 'koi'

    await $.store.set(LAST, id)

    return id
  } catch {
    return SCENES[0]?.id ?? 'koi'
  }
}

const titleOf = (id: string): string => sceneById(id)?.title ?? id
const LIST = (): string => SCENES.map(scene => `${scene.id} (${scene.title})`).join(', ')

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const unpainted = problems.find(line => line.startsWith("Desktop won't paint"))

    if (unpainted !== undefined) {
      $.ui.toast(unpainted)
    }
    await $.command.register({
      name: 'scene',
      description: 'Pick the scene in the margins: a name, next, or random (a different one each session)',
      argumentHint: '[name | next | random]',
    })
    // A reload runs this again: the session keeps the scene it already shows.
    const held = await read($, session)
    const scene = sceneById(held.scene) !== undefined ? held.scene : await chooseScene($)

    await change($, { scene, sessionStart: held.sessionStart || (await $.clock.now()) })
    await $.theme.set(LOOK)

    return next(e)
  })

  on('command.run', { command: 'scene' }, async ($, e) => {
    const asked = e.args.trim().toLowerCase()
    const held = await read($, session)
    const ids = SCENES.map(scene => scene.id)

    if (asked === '') {
      return { text: `Showing ${titleOf(held.scene)}. Scenes: ${LIST()}. /scene <name> pins one, /scene next steps through them, /scene random gives each session a different one.` }
    }
    if (asked === 'random') {
      await $.store.delete(PINNED)

      return { text: `A different scene each session from now on. This session keeps ${titleOf(held.scene)}.` }
    }
    const id =
      asked === 'next'
        ? ids[(ids.indexOf(held.scene) + 1) % ids.length]
        : (ids.find(one => one === asked) ?? SCENES.find(scene => scene.title.toLowerCase() === asked)?.id)

    if (id === undefined) {
      return { text: `No scene "${asked}". Scenes: ${LIST()}.` }
    }
    await $.store.set(PINNED, id)
    await change($, { scene: id })

    return { text: `Showing ${titleOf(id)}, in this and later sessions until /scene random.` }
  })

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) {
      isWaiting = false
      await change($, { working: true, waiting: false })
    }

    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) {
      isWaiting = false
      const held = await read($, session)

      await change($, { working: false, waiting: false, turns: held.turns + 1, context: await contextNow($, held.context) })
    }

    return next(e)
  })

  // A tool that asks the person something is a wait until it ends; so is a
  // tool call a permission prompt was put up for. A failed call is noted.
  on('tool.call', async ($, e, next) => {
    if (e.agentId !== undefined) {
      return next(e)
    }
    if (ASKING_TOOLS.includes(e.tool)) {
      isWaiting = true
      await change($, { waiting: true })
    }
    try {
      const ran = await next(e)

      if ('isError' in ran && ran.isError === true) {
        failedAt = await $.clock.now()
      }

      return ran
    } finally {
      if (isWaiting) {
        isWaiting = false
        await change($, { waiting: false })
      }
    }
  })

  // A permission prompt is about to be put to the person. The tool call it
  // belongs to ends the wait when it ends.
  on('classic.PermissionRequest', async ($, e, next) => {
    if (!isWaiting) {
      isWaiting = true
      await change($, { waiting: true })
    }

    return next(e)
  })

  on('ui.render', { component: 'Backdrop' }, async ($, e, next) => {
    if (e.surface !== 'desktop' && e.surface !== 'mobile') {
      return next(e)
    }
    if (e.props.scene !== BACKDROP || e.props.plugin !== PLUGIN) {
      return next(e)
    }
    const { Svg } = $.ui.resolve(e)
    // Reading the session subscribes the drawing: the scene is drawn again
    // when the session changes, and at no other time.
    const held = await read($, session)
    const now = await $.clock.now()
    const state: SceneState = {
      now,
      sessionStart: held.sessionStart || now,
      working: held.working,
      waiting: held.waiting,
      context: held.context,
      turns: held.turns,
      failedAt: held.failedAt,
    }
    const fallback = SCENES[0]
    const scene = sceneById(held.scene) ?? fallback
    let drawn = fallback?.render(state)

    try {
      const made = scene?.render(state)
      const source = e.surface === 'mobile' ? made?.mobile : made?.desktop

      // A scene that throws or draws past the limit gives way to the first.
      if (made !== undefined && source !== undefined && source.length <= LIMIT) {
        drawn = made
      }
    } catch {
      // drawn stays the fallback
    }
    if (drawn === undefined) {
      return next(e)
    }

    return <Svg source={e.surface === 'mobile' ? drawn.mobile : drawn.desktop} alt={drawn.alt} isInteractive />
  })
}
