export type Eta = {
  label: string
  note?: string
  startedAt: number
  dueAt: number
}

export type Watch = {
  label: string
  note?: string
  argv: readonly string[]
  cwd?: string
  everyMs: number
  until?: string
  startedAt: number
  expiresAt: number
  nextAt: number
  last: string
  lastAt: number
  polls: number
  fails: number
  changes: number
}

declare module 'claude-code' {
  interface PluginState {
    waits: {
      etas: Shaped<readonly Eta[]>
      watches: Shaped<readonly Watch[]>
      selected: string | null
      now: number
    }
  }
}
