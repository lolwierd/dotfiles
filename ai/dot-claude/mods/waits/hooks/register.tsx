import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Eta, Watch } from '../types'
import {
  etaChip, etaDetails, fence, ist, readOnlyReason, statusLine, untilMatches, watchChip, watchDetails,
} from './rules'

// Change a tag when that list's fields change: it declines what an earlier version stored.
const etas = atom({ plugin: 'waits', key: 'etas' } as const, [] as readonly Eta[], { shape: 'etas-1' })
const watches = atom({ plugin: 'waits', key: 'watches' } as const, [] as readonly Watch[], { shape: 'watches-1' })
const selected = atom({ plugin: 'waits', key: 'selected' } as const, null as string | null)
// The time the drawings count down from, moved on by the tick so they redraw.
const nowAtom = atom({ plugin: 'waits', key: 'now' } as const, 0)

const PANE = 'waits'
const ETA_TOOL = 'mcp__waits__eta'
const WATCH_TOOL = 'mcp__waits__watch'
const TICK_MS = 5_000
const REDRAW_MS = 30_000
const MIN_EVERY_S = 15
const MAX_WATCHES = 8
const MAX_FAILS = 3

// Module memory: polls in flight, overdue toasts given, and the queued wake-up.
const inFlight = new Set<string>()
const overdueSeen = new Set<string>()
let isWakeQueued = false
const queued: string[] = []
let lastRedraw = 0

async function refresh($: EngineInterface, now: number) {
  await update($, nowAtom, () => now)
  const e = await read($, etas)
  const w = await read($, watches)
  $.ui.status(statusLine(e, w, now))
  for (const x of e) {
    if (x.dueAt <= now && !overdueSeen.has(x.label)) {
      overdueSeen.add(x.label)
      $.ui.toast(`${x.label}: ETA ${ist(x.dueAt)} IST has passed`)
    }
  }
}

// Not awaited by polls: prompt.submit resolves only when the queued turn starts.
async function wake($: EngineInterface, message: string) {
  queued.push(message)
  if (isWakeQueued) return
  isWakeQueued = true
  // Let a burst of changes from one tick land in one prompt.
  await $.clock.sleep(1_000)
  const text = queued.splice(0).join('\n\n')
  try {
    await $.prompt.submit({ text })
  } catch (err) {
    $.ui.toast(`waits could not wake the session: ${String(err).slice(0, 120)}`)
  } finally {
    isWakeQueued = false
  }
}

async function removeWatch($: EngineInterface, label: string) {
  await update($, watches, list => list.filter(w => w.label !== label))
  await refresh($, await $.clock.now())
}

async function removeEta($: EngineInterface, label: string) {
  await update($, etas, list => list.filter(e => e.label !== label))
  overdueSeen.delete(label)
  await refresh($, await $.clock.now())
}

async function poll($: EngineInterface, w: Watch, now: number) {
  inFlight.add(w.label)
  try {
    let out: string
    let isOk = true
    try {
      const r = await $.process.run(w.argv, { cwd: w.cwd, timeoutMs: 60_000 })
      isOk = r.exitCode === 0
      out = (r.stdout + (isOk ? '' : `\n[exit ${r.exitCode}] ${r.stderr}`)).trim()
    } catch (err) {
      isOk = false
      out = `[could not run] ${String(err)}`
    }
    const fails = isOk ? 0 : w.fails + 1
    const isChanged = isOk && out !== w.last
    const isDone = isOk && untilMatches(w.until, out)
    const isExpired = now >= w.expiresAt

    await update($, watches, list => list.map(x => x.label !== w.label ? x : {
      ...x, polls: x.polls + 1, fails, nextAt: now + x.everyMs,
      last: isOk ? out : x.last, lastAt: isOk ? now : x.lastAt, changes: x.changes + (isChanged ? 1 : 0),
    }))

    const at = `${ist(now)} IST, poll ${w.polls + 1}`
    const why = w.note ? ` (${w.note})` : ''
    if (isDone) {
      await removeWatch($, w.label)
      void wake($, `Watch "${w.label}"${why} reached its until pattern /${w.until}/ (${at}) and stopped. Output:\n${fence(out)}`)
    } else if (fails >= MAX_FAILS) {
      await removeWatch($, w.label)
      void wake($, `Watch "${w.label}"${why} failed ${fails} polls in a row and stopped (${at}). Last error:\n${fence(out)}`)
    } else if (isExpired) {
      await removeWatch($, w.label)
      void wake($, `Watch "${w.label}"${why} ran out its time (${at}) and stopped. Last output:\n${fence(isOk ? out : w.last)}`)
    } else if (isChanged) {
      void wake($, `Watch "${w.label}"${why} changed (${at}). Now:\n${fence(out)}\nBefore:\n${fence(w.last)}`)
    }
  } finally {
    inFlight.delete(w.label)
  }
}

async function tick($: EngineInterface) {
  const now = await $.clock.now()
  const list = await read($, watches)
  const due = list.filter(w => w.nextAt <= now && !inFlight.has(w.label))
  await Promise.all(due.map(w => poll($, w, now)))
  if (due.length > 0 || now - lastRedraw >= REDRAW_MS) {
    lastRedraw = now
    await refresh($, now)
  }
}

async function openPane($: EngineInterface, label: string | null) {
  await update($, selected, () => label)
  await $.ui.open({ id: PANE, title: 'Waiting on' })
}

const str = (x: unknown) => (typeof x === 'string' && x.trim() !== '' ? x.trim() : undefined)

type EtaInput = { label?: unknown; minutes?: unknown; note?: unknown; done?: unknown }
type WatchInput = { action?: unknown; label?: unknown; note?: unknown; argv?: unknown; every_seconds?: unknown; until?: unknown; max_hours?: unknown; cwd?: unknown }

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.tool.register({
      name: 'eta',
      isDeferred: false,
      description:
        'Shows the user what this session is waiting on, with the finish time in IST and a countdown, above the prompt and in the status line. ' +
        'Call it with label, minutes and a one-line note (what it is and why we wait) when you start waiting on anything that takes more than about 2 minutes ' +
        'and that no watch can poll; call it again with the same label to move the ETA; call it with done: true when it finishes or you stop waiting. ' +
        'For something a command can check, use the watch tool instead.',
      inputSchema: {
        type: 'object',
        properties: {
          label: { type: 'string', description: '2-5 words, e.g. "Mac rollout batch 3"' },
          minutes: { type: 'number', description: 'Minutes from now until it should finish' },
          note: { type: 'string', description: 'One line: what it is and why we wait, e.g. "Hetzner repairing prod-0296 RAM; back in the pool after"' },
          done: { type: 'boolean', description: 'true to remove this wait' },
        },
        required: ['label'],
      },
    })
    await $.tool.register({
      name: 'watch',
      isDeferred: false,
      description:
        'Watch something without spending turns: the mod runs a read-only command (argv, no shell) every every_seconds, compares the output with the last run, ' +
        'and sends you a message only when the output changes, matches until, fails 3 times, or runs out of time. Use this instead of sleep loops or Monitor ' +
        'for rollouts, CI, deploys and jobs, then end your turn and wait for the message. Make the output change only when the state does: ' +
        'pick fields with --json/--jq or -o jsonpath, and leave out timestamps and ages. Always give a one-line note saying what it watches and why. ' +
        'Allowed: gh (view/list/checks, api GET), kubectl get/describe/logs/rollout status, nomad status, git log/status/ls-remote, aws describe/list/get, ' +
        'curl GET, cat/tail/ls/date/dig. action start (default) needs label and argv and returns the first output; action stop needs label; action list shows the watches.',
      inputSchema: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['start', 'stop', 'list'] },
          label: { type: 'string', description: '2-5 words, e.g. "backend-core CI #2981"' },
          note: { type: 'string', description: 'One line: what this watches and why, e.g. "image PR gate; merge when green"' },
          argv: { type: 'array', items: { type: 'string' }, description: 'Command and arguments, no shell, e.g. ["gh","run","view","123","--json","status,conclusion","--jq",".status+\\" \\"+.conclusion"]' },
          every_seconds: { type: 'number', description: `Seconds between polls, at least ${MIN_EVERY_S}; default 60` },
          until: { type: 'string', description: 'Regex; when the output matches, report and stop (e.g. "completed")' },
          max_hours: { type: 'number', description: 'Stop after this many hours; default 6, at most 24' },
          cwd: { type: 'string', description: 'Absolute directory to run in; default the session folder' },
        },
      },
    })
    await $.command.register({ name: 'waits', description: 'Show what this session is waiting on: notes, commands, last output' })
    $.clock.every(TICK_MS, () => tick($))
    await refresh($, await $.clock.now())
    return next(e)
  })

  on('command.run', { command: 'waits' }, async $ => {
    await openPane($, null)
    const e = await read($, etas)
    const w = await read($, watches)
    return { text: e.length + w.length === 0 ? 'Nothing is being waited on.' : `Waiting on ${e.length + w.length}: opened the Waiting on pane.` }
  })

  on('tool.call', { tool: ETA_TOOL }, async ($, ev) => {
    const input = ev as unknown as EtaInput
    const label = str(input.label)?.slice(0, 60)
    if (label === undefined) return { deny: 'eta: label is required' }
    if (input.done === true) {
      await removeEta($, label)
      return { result: `Cleared "${label}".` }
    }
    if (typeof input.minutes !== 'number' || !(input.minutes >= 0) || input.minutes > 7 * 24 * 60) {
      return { deny: 'eta: minutes must be a number from 0 to 10080, or pass done: true' }
    }
    const now = await $.clock.now()
    const dueAt = now + input.minutes * 60000
    const note = str(input.note)?.slice(0, 300)
    await update($, etas, list => {
      const old = list.find(x => x.label === label)
      return [...list.filter(x => x.label !== label), { label, note: note ?? old?.note, dueAt, startedAt: old?.startedAt ?? now }]
    })
    overdueSeen.delete(label)
    await refresh($, now)
    return { result: `Showing "${label}" due ${ist(dueAt)} IST.` }
  })

  on('tool.call', { tool: WATCH_TOOL }, async ($, ev) => {
    const input = ev as unknown as WatchInput
    const action = input.action ?? 'start'
    const label = str(input.label)?.slice(0, 60)
    const list = await read($, watches)

    if (action === 'list') {
      if (list.length === 0) return { result: 'No watches.' }
      return { result: list.map(w => `${w.label}: ${w.argv.join(' ')} every ${w.everyMs / 1000}s, ${w.polls} polls, ${w.changes} changes, ends ${ist(w.expiresAt)} IST`).join('\n') }
    }
    if (label === undefined) return { deny: 'watch: label is required' }
    if (action === 'stop') {
      if (!list.some(w => w.label === label)) return { deny: `watch: no watch named "${label}"` }
      await removeWatch($, label)
      return { result: `Stopped "${label}".` }
    }
    if (action !== 'start') return { deny: 'watch: action is start, stop or list' }

    const argv = input.argv
    if (!Array.isArray(argv) || argv.length === 0 || !argv.every(x => typeof x === 'string')) return { deny: 'watch: argv must be a non-empty list of strings' }
    const why = readOnlyReason(argv as string[])
    if (why !== undefined) return { deny: `watch: refused, ${why}` }
    if (!list.some(w => w.label === label) && list.length >= MAX_WATCHES) return { deny: `watch: at most ${MAX_WATCHES} watches; stop one first` }
    const everyS = typeof input.every_seconds === 'number' ? Math.max(MIN_EVERY_S, input.every_seconds) : 60
    const hours = typeof input.max_hours === 'number' ? Math.min(24, Math.max(0.1, input.max_hours)) : 6
    const until = str(input.until)
    if (until !== undefined) { try { new RegExp(until) } catch { return { deny: 'watch: until is not a valid regex' } } }
    const cwd = typeof input.cwd === 'string' && input.cwd.startsWith('/') ? input.cwd : undefined

    let first
    try {
      first = await $.process.run(argv as string[], { cwd, timeoutMs: 60_000 })
    } catch (err) {
      return { deny: `watch: the command could not run: ${String(err)}` }
    }
    const out = first.stdout.trim()
    if (first.exitCode !== 0) return { deny: `watch: the first run exited ${first.exitCode}, not started.\n${first.stderr.slice(0, 1500)}` }
    if (untilMatches(until, out)) return { result: `Not started: the output already matches /${until}/.\n${fence(out)}` }

    const now = await $.clock.now()
    const w: Watch = {
      label, note: str(input.note)?.slice(0, 300), argv: argv as string[], cwd, everyMs: everyS * 1000, until,
      startedAt: now, expiresAt: now + hours * 3_600_000, nextAt: now + everyS * 1000,
      last: out, lastAt: now, polls: 1, fails: 0, changes: 0,
    }
    await update($, watches, l => [...l.filter(x => x.label !== label), w])
    await refresh($, now)
    return { result: `Watching "${label}" every ${everyS}s until ${ist(w.expiresAt)} IST. You will get a message when it changes; end your turn now. First output:\n${fence(out)}` }
  })

  // One chip per wait above the prompt; a press opens the pane on that one.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const e1 = await read($, etas)
    const w1 = await read($, watches)
    if (e1.length + w1.length === 0 || e.props.hasSurvey) return next(e)
    const now = (await read($, nowAtom)) || (await $.clock.now())
    const { Box, Button, Text } = $.ui.resolve(e)
    return (
      <Box flexDirection="row" flexWrap="wrap" gap={1}>
        <Text dimColor>Waiting on</Text>
        {e1.map(x => (
          <Button key={`eta:${x.label}`} plain onPress={() => openPane($, `eta:${x.label}`)}>
            {etaChip(x, now)}
          </Button>
        ))}
        {w1.map(x => (
          <Button key={`watch:${x.label}`} plain onPress={() => openPane($, `watch:${x.label}`)}>
            {watchChip(x)}
          </Button>
        ))}
      </Box>
    )
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Button, Markdown, Text } = $.ui.resolve(e)
    const e1 = await read($, etas)
    const w1 = await read($, watches)
    const pick = await read($, selected)
    const now = (await read($, nowAtom)) || (await $.clock.now())

    if (e1.length + w1.length === 0) return <Text dimColor>Nothing is being waited on.</Text>

    if (e.props.placement === 'widget') {
      return (
        <Box flexDirection="column">
          {e1.map(x => <Text>{etaChip(x, now)}</Text>)}
          {w1.map(x => <Text>{watchChip(x)}</Text>)}
        </Box>
      )
    }

    // The picked one first, the rest after it in the order they were started.
    const items = [
      ...w1.map(x => ({ id: `watch:${x.label}`, md: watchDetails(x, now), stop: () => removeWatch($, x.label), stopLabel: 'Stop watching' })),
      ...e1.map(x => ({ id: `eta:${x.label}`, md: etaDetails(x, now), stop: () => removeEta($, x.label), stopLabel: 'Clear' })),
    ].sort((a, b) => (a.id === pick ? -1 : b.id === pick ? 1 : 0))

    return (
      <Box flexDirection="column" gap={1}>
        {items.map(it => (
          <Box key={it.id} flexDirection="column">
            <Markdown text={it.md} />
            <Button key={`stop:${it.id}`} label={it.stopLabel} onPress={it.stop} />
          </Box>
        ))}
      </Box>
    )
  })
}
