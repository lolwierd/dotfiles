import { execFile } from "node:child_process"
import { homedir } from "node:os"

const labels = { codex: "Codex", claude: "Claude", opencodego: "OpenCode Go" } as const
export type UsagePool = keyof typeof labels
export type WeeklyUsage = { remaining: number; reset: number; updated: number }
type ReadUsage = (pool: UsagePool) => Promise<WeeklyUsage | undefined>
const minute = 60_000
const week = 7 * 24 * 60
const maxAge = 10 * minute

function record(value: unknown): Record<string, unknown> | undefined {
  if (value !== null && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>
  }
}

function isFresh(value: WeeklyUsage, now: number) {
  return value.updated >= now - maxAge && value.updated <= now + minute &&
    value.reset > now && value.reset <= now + (week + 1) * minute
}

// Only the general weekly window; short-term limits, add-ons and credits are
// different allowances and cannot stand in for it.
export function weekly(rows: unknown, pool: UsagePool, now: number): WeeklyUsage | undefined {
  if (!Array.isArray(rows)) return
  const matches = rows.map(record).filter(row => row?.provider === pool)
  const [row] = matches
  if (matches.length !== 1 || !row || row.error) return
  const usage = record(row.usage)
  if (!usage || (usage.dataConfidence != null && usage.dataConfidence !== "exact")) return
  const window = record(usage.secondary)
  const label = record(row.rateWindowLabels)?.secondary
  if (!window || window.windowMinutes !== week ||
      (label != null && (typeof label !== "string" || !/^weekly$/i.test(label)))) return
  const used = window.usedPercent
  if (typeof used !== "number" || !Number.isFinite(used) || used < 0 || used > 100 ||
      typeof usage.updatedAt !== "string" || typeof window.resetsAt !== "string") return
  const value = {
    remaining: Math.round((100 - used) * 10) / 10,
    reset: Date.parse(window.resetsAt),
    updated: Date.parse(usage.updatedAt),
  }
  if (isFresh(value, now)) return value
}

function readUsage(pool: UsagePool): Promise<WeeklyUsage | undefined> {
  // Fixed executable, arguments and cwd. No task context or server
  // environment is passed to the existing signed-in account helper.
  return new Promise(resolve => {
    const home = homedir()
    execFile("/Applications/CodexBar.app/Contents/Helpers/CodexBarCLI",
      ["usage", "--provider", pool, "--json", "--no-credits", "--web-timeout", "4"],
      { cwd: home, env: { HOME: home, PATH: "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin" },
        timeout: 6500, killSignal: "SIGKILL", maxBuffer: 256 * 1024, encoding: "utf8" },
      (error, stdout) => {
        if (error) return resolve(undefined)
        try { resolve(weekly(JSON.parse(stdout), pool, Date.now())) }
        catch { resolve(undefined) }
      })
  })
}

type Entry = { refreshAt: number; refreshing: boolean; value?: WeeklyUsage }

export function usageReader(read: ReadUsage = readUsage) {
  const cache = new Map<UsagePool, Entry>()

  function refresh(pool: UsagePool, entry: Entry) {
    entry.refreshing = true
    void Promise.resolve().then(() => read(pool)).then(result => {
      const now = Date.now()
      entry.refreshAt = now + minute
      if (result && isFresh(result, now) && Number.isFinite(result.remaining) &&
          result.remaining >= 0 && result.remaining <= 100 && result.updated >= (entry.value?.updated ?? -Infinity)) {
        const { remaining, reset, updated } = result
        entry.value = { remaining, reset, updated }
        entry.refreshAt = Math.max(now + minute, Math.min(reset, updated + maxAge, now + 5 * minute))
      }
    }).catch(() => {
      entry.refreshAt = Date.now() + minute
    }).finally(() => {
      entry.refreshing = false
    })
  }

  // The caller supplies the allowed pools for this request's provider scope.
  // Unauthorized pools are neither shown nor queried, even if already cached.
  // Refresh is opportunistic: this never waits for the account helper.
  return async (requested: readonly UsagePool[], authorized: readonly UsagePool[]): Promise<string> => {
    const allowed = new Set(authorized)
    const now = Date.now()
    const descriptions: string[] = []
    for (const pool of new Set(requested)) {
      if (!allowed.has(pool) || !Object.hasOwn(labels, pool)) continue
      let entry = cache.get(pool)
      if (!entry) {
        entry = { refreshAt: now, refreshing: false }
        cache.set(pool, entry)
      }
      if (!entry.refreshing && entry.refreshAt <= now) refresh(pool, entry)
      const value = entry.value
      if (!value) {
        descriptions.push(`${labels[pool]}: unknown`)
      } else if (!isFresh(value, now)) {
        descriptions.push(`${labels[pool]}: stale`)
      } else {
        const minutes = Math.ceil((value.reset - now) / minute)
        descriptions.push(`${labels[pool]}: ${value.remaining}% left, resets ${new Date(value.reset).toISOString()} (in ${Math.floor(minutes / 60)}h ${minutes % 60}m)`)
      }
    }
    return descriptions.length
      ? `Weekly usage hints (CodexBar active accounts; model account match not guaranteed): ${descriptions.join("; ")}. These readings do not establish model limits.`
      : ""
  }
}
