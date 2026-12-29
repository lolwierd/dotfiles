import { execFile } from "node:child_process"
import { homedir } from "node:os"

const labels = { codex: "Codex", claude: "Claude", opencodego: "OpenCode Go" } as const
type Pool = keyof typeof labels
type Weekly = { remaining: number; reset: number; updated: number }
const minute = 60_000
const week = 7 * 24 * 60

// Only a provider's general weekly window. Never use a model-specific extra,
// a short-term limit, credits or an estimated balance in its place.
export function weekly(rows: unknown, pool: Pool, now: number): Weekly | undefined {
  if (!Array.isArray(rows)) return
  const matches = rows.filter(row => row?.provider === pool)
  if (matches.length !== 1 || matches[0].error) return
  const { usage, rateWindowLabels } = matches[0]
  if (!usage || (usage.dataConfidence != null && usage.dataConfidence !== "exact")) return
  const updated = Date.parse(usage.updatedAt)
  if (!Number.isFinite(updated) || updated < now - 10 * minute || updated > now + minute) return
  const window = usage.secondary
  if (window?.windowMinutes !== week || (rateWindowLabels?.secondary && !/^weekly$/i.test(rateWindowLabels.secondary))) return
  const used = window.usedPercent
  const reset = Date.parse(window.resetsAt)
  if (!Number.isFinite(used) || used < 0 || used > 100 ||
      !Number.isFinite(reset) || reset <= now || reset > now + (week + 1) * minute) return
  return { remaining: Math.round((100 - used) * 10) / 10, reset, updated }
}

function readUsage(pool: Pool): Promise<Weekly | undefined> {
  // Fixed executable, arguments and cwd. Never pass a task, a path from the
  // workspace, or the server's environment to the account helper.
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

// Coalesce parallel requests and keep only the three numeric fields in memory.
export function usageReader(read = readUsage) {
  const cache = new Map<Pool, { expires: number; pending: Promise<Weekly | undefined> }>()
  async function describe(pool: Pool) {
    let entry = cache.get(pool)
    if (!entry || entry.expires <= Date.now()) {
      const fresh = { expires: Date.now() + minute, pending: read(pool).catch(() => undefined) }
      cache.set(pool, fresh)
      entry = fresh
      const result = await fresh.pending
      if (result) fresh.expires = Math.min(result.reset, result.updated + 10 * minute, Date.now() + 5 * minute)
    }
    const value = await entry.pending
    const now = Date.now()
    if (!value || value.reset <= now || value.updated < now - 10 * minute) return `${labels[pool]}: unknown`
    const minutes = Math.ceil((value.reset - now) / minute)
    return `${labels[pool]}: ${value.remaining}% left, resets ${new Date(value.reset).toISOString()} (in ${Math.floor(minutes / 60)}h ${minutes % 60}m)`
  }
  return async (pools: Pool[]) => `Weekly usage (CodexBar, active accounts): ${(await Promise.all(pools.map(describe))).join("; ")}.`
}
