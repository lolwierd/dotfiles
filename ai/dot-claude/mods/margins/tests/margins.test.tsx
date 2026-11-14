import { expect, mock, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'
import type { On } from 'claude-code'

import type { SceneState } from '../hooks/scenes/contract.js'
import { SCENES } from '../hooks/scenes/index.js'
import type { MarginsSession } from '../types'

// The `$` a test holds.
type Engine = Parameters<TestBody>[0]

const BACKDROP = {
  plugin: 'margins',
  component: 'Backdrop',
  surface: 'desktop',
  props: { scene: 'margins', plugin: 'margins', glass: { blur: 0, opacity: 0.8 } },
} as const

const NOON = Date.UTC(2026, 10, 14, 8)
const LIMIT = 131072
const MOVING = /<animate|<set\b|@keyframes|animation|transition/

const stateAt = (now: number, patch: Partial<SceneState> = {}): SceneState => ({
  now,
  sessionStart: now - 3600_000,
  working: false,
  waiting: false,
  context: 0.3,
  turns: 4,
  failedAt: 0,
  ...patch,
})

// What stands beneath the mod in a test: the engine's answers to its calls.
function world(on: On, tool?: () => Promise<{ isError?: boolean }>) {
  const clock = mock.clock(on, { now: NOON })
  const seen: { session?: MarginsSession; writes: number; look?: { colors?: unknown; backdrop?: unknown }; commands: string[] } = { writes: 0, commands: [] }

  mock.store(on)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('theme.set', (_, e) => {
    seen.look = e

    return { value: { isDrawn: true, requestId: 'test' } }
  })
  on('command.register', (_, e) => {
    seen.commands.push(e.name)

    return { value: undefined } as never
  })
  on('session.usage', () => ({ value: { startedAt: NOON, context: { percent: 42, window: 200000 }, rateLimits: {}, cost: {} } }) as never)
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('tool.call', async () => {
    const outcome = (await tool?.()) ?? {}

    return (outcome.isError === true ? { result: {}, isError: true } : { result: {} }) as never
  })
  on('state.set', (_, e, next) => {
    if (e.key === 'session') {
      seen.session = (e.value as unknown as { value: MarginsSession }).value
      seen.writes++
    }

    return next(e)
  })

  return { clock, seen }
}

async function drawn($: Engine, surface: 'desktop' | 'mobile' = 'desktop') {
  const ui = await $.ui.mount({ ...BACKDROP, surface })
  const svg = await ui.find({ type: 'Svg' })
  const source = String(svg?.props.source ?? '')
  await ui.unmount()

  return source
}

const begin = ($: Engine) => $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
const start = ($: Engine, turnId: string) => $.turn.start({ text: 'hello', turnId })
const complete = ($: Engine, turnId: string) =>
  $.turn.complete({ answer: 'done', reason: 'answer', isAborted: false, turnId } as never)
const scene = ($: Engine, args: string) => $.command.run({ command: 'scene', args } as never)

for (const one of SCENES) {
  // a year takes longer than one test may, so it is drawn a quarter at a time
  for (const quarter of [0, 1, 2, 3]) {
  test(`${one.id}: across quarter ${quarter + 1} of a year, on the desktop and the phone, it fits, stands still and draws the same twice`, () => {
    const from = Date.UTC(2026, quarter * 3, 1)
    let largest = 0

    // every 61st hour of the quarter (61 and 24 share no factor, so every hour of the day comes round),
    // with the minutes drifting, waiting and working in turn; each scene's own check covers every hour
    for (let hour = 0; hour < 92 * 24; hour += 61) {
      const now = from + hour * 3600_000 + (hour % 60) * 61_000
      const state = stateAt(now, { waiting: hour % 3 === 0, working: hour % 3 === 1, turns: hour % 20, context: (hour % 10) / 10, failedAt: hour % 5 === 0 ? now - 60_000 : 0 })
      const made = one.render(state)

      for (const source of [made.desktop, made.mobile]) {
        largest = Math.max(largest, source.length)
        if (!source.startsWith('<svg') || MOVING.test(source)) {
          throw new Error(`hour ${hour}: not a still svg`)
        }
      }
      if (hour % 3 === 0 && one.render(state).desktop !== made.desktop) {
        throw new Error(`hour ${hour}: drawn differently twice`)
      }
    }

    expect(largest <= LIMIT).toBe(true)
  })
  }

  test(`${one.id}: waiting on the person changes the drawing`, () => {
    const idle = one.render(stateAt(NOON))
    const waiting = one.render(stateAt(NOON, { waiting: true }))

    expect(waiting.desktop === idle.desktop).toBe(false)
  })
}

test('the look is the palette and the scene behind a plain veil, and /scene is offered', async ($, on) => {
  const { seen } = world(on)
  await begin($)

  expect(seen.look?.colors).toBeDefined()
  expect(seen.look?.backdrop).toEqual({ scene: 'margins', glass: { blur: 0, opacity: 0.8 } })
  expect(seen.commands).toEqual(['scene'])
  expect(SCENES.some(one => one.id === seen.session?.scene)).toBe(true)
})

test('the session shows a scene on the desktop and the phone', async ($, on) => {
  world(on)
  await begin($)

  expect((await drawn($, 'desktop')).startsWith('<svg')).toBe(true)
  expect((await drawn($, 'mobile')).startsWith('<svg')).toBe(true)
})

test('/scene names the scenes, pins one, steps to the next, and goes back to random', async ($, on) => {
  const { seen } = world(on)
  await begin($)
  const first = SCENES[0]?.id ?? ''

  expect((await scene($, '')).text).toContain('Scenes:')
  expect((await scene($, 'no-such-scene')).text).toContain('No scene')
  expect((await scene($, first)).text).toContain('until /scene random')
  expect(seen.session?.scene).toBe(first)
  await scene($, 'next')
  expect(seen.session?.scene).toBe(SCENES[1 % SCENES.length]?.id)
  expect((await scene($, 'random')).text).toContain('different scene each session')
})

test('a turn and its end are written: the count goes up and the context is read', async ($, on) => {
  const { seen } = world(on)
  await begin($)
  await start($, 't1')
  expect(seen.session?.working).toBe(true)
  await complete($, 't1')
  expect(seen.session?.working).toBe(false)
  expect(seen.session?.turns).toBe(1)
  expect(seen.session?.context).toBe(0.42)
})

test("a subagent's turn is not the session's", async ($, on) => {
  const { seen } = world(on)
  await begin($)
  const before = seen.writes
  await $.turn.start({ text: 'hello', turnId: 's1', agentId: 'agent-1' } as never)

  expect(seen.writes).toBe(before)
})

test('a question waits on the person until it is answered', async ($, on) => {
  let during: boolean | undefined
  const { seen } = world(on, async () => {
    during = seen.session?.waiting

    return {}
  })
  await begin($)
  await start($, 't1')
  await $.tool.call({ tool: 'AskUserQuestion', input: {}, tool_use_id: 'q1' } as never)

  expect(during).toBe(true)
  expect(seen.session?.waiting).toBe(false)
})

test('a failed tool call is noted, and written with the next change', async ($, on) => {
  const { seen } = world(on, async () => ({ isError: true }))
  await begin($)
  await start($, 't1')
  await $.tool.call({ tool: 'Bash', input: { command: 'false' }, tool_use_id: 'b1' } as never)
  await complete($, 't1')

  expect((seen.session?.failedAt ?? 0) > 0).toBe(true)
})

test("another plugin's scene is left to the engine", async ($, on) => {
  world(on)
  await begin($)
  const ui = await $.ui.mount({ ...BACKDROP, props: { ...BACKDROP.props, plugin: 'other' } })
  const svg = await ui.find({ type: 'Svg' })
  await ui.unmount()

  expect(svg).toBe(undefined)
})
