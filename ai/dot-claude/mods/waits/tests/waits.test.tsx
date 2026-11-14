import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

import { readOnlyReason, statusLine } from '../hooks/rules'

const RUN = (stdout: string) => ({ value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } })
const BAND = { plugin: 'waits', component: 'AbovePrompt', requestId: 'band', props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 4, bodyColumns: 100, scroll: { offset: 0, bodyRows: 4 }, view: {} } } as const
const PANE = {
  plugin: 'waits', component: 'Pane', requestId: 'waits',
  props: { title: 'Waiting on', isFocused: false, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
} as const

function engine(on: On, out: { value: string }, prompts: string[], status: { text?: string }, onRun?: () => void) {
  const clock = mock.clock(on, { now: Date.UTC(2026, 10, 14, 10, 0) }) // 15:30 IST
  on('process.run', () => { onRun?.(); return RUN(out.value + '\n') })
  on('prompt.submit', (_, e) => { prompts.push(String(e.text)); return { text: String(e.text) } })
  on('ui.status', (_, e) => { status.text = e.text; return { value: undefined } })
  on('ui.toast', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('tool.register', (_, e) => ({ value: { tool: `mcp__waits__${e.name}` } }))
  on('command.register', () => ({ value: { command: 'waits' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  return clock
}

test('only read-only commands pass', async () => {
  for (const argv of [
    ['gh', 'run', 'view', '1', '--json', 'status'], ['gh', 'pr', 'checks', '2981'], ['gh', 'api', 'repos/a/b/actions/runs'],
    ['gh', 'api', '-X', 'GET', 'repos/a/b'], ['kubectl', 'get', 'pods'], ['kubectl', 'rollout', 'status', 'deploy/x'],
    ['nomad', 'job', 'status', 'prepull'], ['aws', 'ec2', 'describe-instances'], ['/opt/homebrew/bin/gh', 'run', 'list'],
    ['curl', '-s', 'https://example.com/health'], ['date', '+%H:%M'],
  ]) expect(readOnlyReason(argv)).toBe(undefined)
  for (const argv of [
    ['gh', 'pr', 'merge', '1'], ['gh', 'api', '-X', 'POST', 'x'], ['gh', 'api', 'x', '-f', 'a=b'], ['kubectl', 'delete', 'pod', 'x'],
    ['kubectl', 'get', 'pods', '-w'], ['nomad', 'job', 'run', 'x.hcl'], ['aws', 'secretsmanager', 'get-secret-value'],
    ['aws', 's3', 'cp', 'a', 'b'], ['curl', '-X', 'POST', 'x'], ['bash', '-c', 'echo'], ['ssh', 'prod-0368', 'uptime'], ['tail', '-f', 'x'],
  ]) expect(readOnlyReason(argv)).not.toBe(undefined)
})

test('the status line stays one short line with many waits', async () => {
  const now = Date.UTC(2026, 10, 14, 10, 0)
  const eta = (label: string, m: number) => ({ label, startedAt: now, dueAt: now + m * 60000 })
  expect(statusLine([eta('CI', 45)], [], now)).toBe('⏳ CI 45m (16:15)')
  expect(statusLine([eta('a', 5), eta('b', 10), eta('c', 15)], [], now)).toBe('⏳ a 5m (15:35) · ⏳ b 10m (15:40) · +1 more')
  expect(statusLine([], [], now)).toBe(undefined)
})

test('a watch polls with no model call, wakes only on change, and stops at until', async ($, on) => {
  const out = { value: 'in_progress' }
  const prompts: string[] = []
  const clock = engine(on, out, prompts, {})
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const started = await $.tool.call({ tool: 'mcp__waits__watch', label: 'CI 1', note: 'image PR gate', argv: ['gh', 'run', 'view', '1'], every_seconds: 30, until: 'completed' } as never)
  expect(String((started as { result?: unknown }).result)).toContain('Watching "CI 1"')
  await clock.advance(95_000)
  expect(prompts.length).toBe(0)

  out.value = 'queued again'
  await clock.advance(32_000)
  expect(prompts.length).toBe(1)
  expect(prompts[0]).toContain('"CI 1" (image PR gate) changed')

  out.value = 'completed success'
  await clock.advance(32_000)
  expect(prompts.length).toBe(2)
  expect(prompts[1]).toContain('until pattern')
  expect((await $.tool.call({ tool: 'mcp__waits__watch', action: 'list' } as never) as { result?: unknown }).result).toBe('No watches.')
})

test('a write command is refused before it runs', async ($, on) => {
  let runs = 0
  engine(on, { value: '' }, [], {}, () => { runs += 1 })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const r = await $.tool.call({ tool: 'mcp__waits__watch', label: 'bad', argv: ['kubectl', 'delete', 'ns', 'prod'] } as never)
  expect(String((r as { deny?: unknown }).deny)).toContain('refused')
  expect(runs).toBe(0)
})

test('the band shows a chip per wait and the pane shows note, command and output', async ($, on) => {
  const status: { text?: string } = {}
  engine(on, { value: 'Running 3/10' }, [], status)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.tool.call({ tool: 'mcp__waits__eta', label: 'Hetzner RAM repair', minutes: 90, note: 'prod-0296 back in the pool after' } as never)
  await $.tool.call({ tool: 'mcp__waits__watch', label: 'Mac rollout', note: 'batch 3 of the macOS 15 images', argv: ['nomad', 'job', 'status', 'mac-rollout'] } as never)
  expect(status.text).toBe('⏳ Hetzner RAM repair 1h30 (17:00) · 👁 Mac rollout')

  for (const surface of ['terminal', 'desktop'] as const) {
    const band = await $.ui.mount({ ...BAND, surface })
    expect((await band.find({ type: 'Button', key: 'eta:Hetzner RAM repair' })) !== undefined).toBe(true)
    const chip = await band.find({ type: 'Button', key: 'watch:Mac rollout' })
    expect(chip !== undefined).toBe(true)
    await band.press({ key: 'watch:Mac rollout' })
    await band.unmount()

    const pane = await $.ui.mount({ ...PANE, surface })
    const md = await pane.find({ type: 'Markdown', text: /Mac rollout/ })
    expect(String(md?.text)).toContain('batch 3 of the macOS 15 images')
    expect(String(md?.text)).toContain('nomad job status mac-rollout')
    expect(String(md?.text)).toContain('Running 3/10')
    const eta = await pane.find({ type: 'Markdown', text: /Hetzner/ })
    expect(String(eta?.text)).toContain('Due **17:00 IST**')
    await pane.unmount()
  }
})
