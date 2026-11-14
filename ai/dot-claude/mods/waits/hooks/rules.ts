import type { Eta, Watch } from '../types'

const IST_OFFSET_MS = 330 * 60 * 1000

// IST is a fixed UTC+5:30 with no daylight saving, so plain arithmetic is exact.
export function ist(ms: number): string {
  const d = new Date(ms + IST_OFFSET_MS)
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`
}

export function left(ms: number): string {
  if (ms <= 0) return 'overdue'
  const m = Math.ceil(ms / 60000)
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`
}

export function ago(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000))
  return s < 90 ? `${s}s ago` : `${Math.round(s / 60)}m ago`
}

export function etaChip(e: Eta, now: number): string {
  return `⏳ ${e.label} ${left(e.dueAt - now)}`
}

export function watchChip(w: Watch): string {
  return `👁 ${w.label}${w.changes > 0 ? ` · ${w.changes}Δ` : ''}`
}

// One short line however many there are; the band and the pane hold the rest.
export function statusLine(etas: readonly Eta[], watches: readonly Watch[], now: number): string | undefined {
  const chips = [...etas.map(e => `${etaChip(e, now)} (${ist(e.dueAt)})`), ...watches.map(watchChip)]
  if (chips.length === 0) return undefined
  return chips.length <= 2 ? chips.join(' · ') : `${chips.slice(0, 2).join(' · ')} · +${chips.length - 2} more`
}

const has = (argv: readonly string[], ...flags: string[]) =>
  argv.some(a => flags.some(f => a === f || a.startsWith(`${f}=`)))

// Watches run with no one asked, so only commands that read are let through.
export function readOnlyReason(argv: readonly string[]): string | undefined {
  const [cmd, a = '', b = ''] = argv
  const bin = (cmd ?? '').split('/').pop() ?? ''
  switch (bin) {
    case 'cat': case 'head': case 'tail': case 'ls': case 'wc': case 'date': case 'dig': case 'stat':
      return has(argv, '-f', '-F', '--follow') ? 'tail -f never exits; the watch already polls' : undefined
    case 'gh': {
      if (a === 'api') {
        const method = argv.find((x, i) => /^(-X|--method)$/.test(argv[i - 1] ?? '')) ?? argv.find(x => x.startsWith('--method='))?.split('=')[1]
        if (method !== undefined && method.toUpperCase() !== 'GET') return 'gh api only with GET'
        return has(argv, '-f', '-F', '--field', '--raw-field', '--input') ? 'gh api fields make it a write' : undefined
      }
      const reads: Record<string, string[]> = {
        run: ['view', 'list'], pr: ['view', 'list', 'checks', 'status', 'diff'], release: ['view', 'list'],
        workflow: ['view', 'list'], issue: ['view', 'list'], repo: ['view'], search: ['prs', 'issues', 'commits'],
      }
      return reads[a]?.includes(b) ? undefined : `gh ${a} ${b} is not on the read-only list`
    }
    case 'kubectl': {
      if (has(argv, '-w', '--watch', '-f', '--follow')) return 'watch/follow never exits; the watch already polls'
      if (['get', 'describe', 'logs', 'top', 'version', 'events', 'api-resources'].includes(a)) return undefined
      return a === 'rollout' && (b === 'status' || b === 'history') ? undefined : `kubectl ${a} is not read-only`
    }
    case 'nomad': {
      if (has(argv, '-f', '-monitor')) return 'follow/monitor never exits'
      if (a === 'status' || a === 'version') return undefined
      if (['job', 'node', 'alloc', 'deployment', 'eval', 'server'].includes(a) && b === 'status') return undefined
      return a === 'alloc' && b === 'logs' ? undefined : `nomad ${a} ${b} is not read-only`
    }
    case 'git':
      return ['log', 'status', 'ls-remote', 'rev-parse', 'show', 'diff'].includes(a) ? undefined : `git ${a} is not on the read-only list`
    case 'aws': {
      if (a === 's3') return b === 'ls' ? undefined : 'aws s3 only ls'
      const verb = argv.slice(2).find(x => !x.startsWith('-')) ?? ''
      return /^(describe|list|get)-/.test(verb) && verb !== 'get-secret-value' ? undefined : `aws ${a} ${verb} is not a describe/list/get`
    }
    case 'curl':
      return has(argv, '-X', '--request', '-d', '--data', '--data-raw', '--data-binary', '-F', '--form', '-T', '--upload-file', '-o', '--output', '-O')
        ? 'curl only as a plain GET to stdout' : undefined
    default:
      return `${bin || '(empty)'} is not on the read-only list (gh, kubectl, nomad, git, aws, curl, cat/tail/ls/date/dig)`
  }
}

export function untilMatches(until: string | undefined, out: string): boolean {
  if (until === undefined) return false
  try { return new RegExp(until, 'm').test(out) } catch { return false }
}

export function fence(text: string, max = 3000): string {
  const t = text.length > max ? `…${text.slice(-max)}` : text
  return '```\n' + (t === '' ? '(empty)' : t.replaceAll('```', "'''")) + '\n```'
}

// argv shown as one copy-pasteable shell line.
export function shellLine(argv: readonly string[]): string {
  return argv.map(a => (/^[\w@%+=:,./-]+$/.test(a) ? a : `'${a.replaceAll("'", `'\\''`)}'`)).join(' ')
}

export function etaDetails(e: Eta, now: number): string {
  return [
    `### ⏳ ${e.label}`,
    e.note ? e.note : '_no note_',
    '',
    `Due **${ist(e.dueAt)} IST** (${left(e.dueAt - now)}${e.dueAt > now ? ' left' : ''}) · set at ${ist(e.startedAt)} IST`,
    '',
    'Claude set this ETA; nothing polls it.',
  ].join('\n')
}

export function watchDetails(w: Watch, now: number): string {
  return [
    `### 👁 ${w.label}`,
    w.note ? w.note : '_no note_',
    '',
    '```sh\n' + shellLine(w.argv) + '\n```',
    `Every ${Math.round(w.everyMs / 1000)}s · next poll ${ist(w.nextAt)} IST · ${w.polls} polls, ${w.changes} changes` +
      (w.fails > 0 ? `, ${w.fails} failed in a row` : ''),
    `Stops ${w.until ? `when output matches \`/${w.until}/\` or ` : ''}at ${ist(w.expiresAt)} IST · started ${ist(w.startedAt)} IST` +
      (w.cwd ? ` · in \`${w.cwd}\`` : ''),
    '',
    `Last output (${ago(now - w.lastAt)}):`,
    fence(w.last, 1500),
  ].join('\n')
}
