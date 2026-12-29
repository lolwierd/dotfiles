import { randomUUID } from "node:crypto"
import type { Plugin } from "@opencode/plugin"

export type ProgressAlertKind = "decision" | "blocked" | "failed" | "finding" | "milestone"
export type ProgressAlertResult = "accepted" | "duplicate" | "unavailable"
type Execution = "idle" | "running" | "succeeded" | "failed" | "interrupted"
type Session = Awaited<ReturnType<Plugin.Context["session"]["get"]>>

const maxRoots = 32
const maxWorkers = 48
const maxAlerts = 24
const maxSeenAlerts = 128
const maxJobs = 128
const maxPermissionIDs = 16
// Native plugin RPC disables schema patterns. validID checks the prefix and
// characters before a lookup, while the portable schema bounds the input.
const rootSchema = { type: "string", maxLength: 128 } as const
const alertKindSchema = { enum: ["decision", "blocked", "failed", "finding", "milestone"] } as const
const time = { type: "number" } as const

export type ProgressSnapshot = {
  rootID: string
  active: boolean
  background: boolean
  alerts: Array<{ id: string; kind: ProgressAlertKind; message: string; at: number }>
}

const rpc = {
  id: "project-progress",
  methods: {
    get: {
      input: { type: "object", properties: { rootID: rootSchema }, required: ["rootID"], additionalProperties: false },
      output: { anyOf: [{ type: "null" }, {
        type: "object",
        required: ["rootID", "active", "background", "alerts"],
        properties: {
          rootID: rootSchema,
          active: { type: "boolean" },
          background: { type: "boolean" },
          alerts: {
            type: "array", maxItems: maxAlerts, items: {
              type: "object",
              required: ["id", "kind", "message", "at"],
              properties: { id: { type: "string" }, kind: alertKindSchema, message: { type: "string", maxLength: 240 }, at: time },
              additionalProperties: false,
            },
          },
        },
        additionalProperties: false,
      }] },
    },
  },
  events: {
    changed: {
      schema: { type: "object", properties: { rootID: rootSchema }, required: ["rootID"], additionalProperties: false },
    },
  },
} as const

const eventTypes = [
  "session.execution.started", "session.execution.succeeded", "session.execution.failed",
  "session.execution.interrupted", "session.idle", "session.deleted", "session.archived",
  "session.moved", "session.agent.selected", "session.step.started", "permission.asked",
  "permission.replied", "experimental.job.updated", "session.text.started", "session.text.delta",
  "session.text.ended", "session.step.ended", "session.step.failed",
] as const

const shingleWords = 8
const recentShingles = 192
const evidenceWindows = 384
const minProseChars = 8_192
const maxDeltaChars = 65_536
const hashSeed = 2166136261

// Degenerate streams can consist almost entirely of blank lines with the
// same one-word sentence between them. The dense prose detector deliberately
// ignores these. Match only long, sparse runs, never code or structured rows.
const sparseRun = /(?:^|\n) {0,3}([\p{L}]{1,32}[?!.])(?:[\s\p{Cf}.]*\n {0,3}\1){15,}/gu
export function compactRepetition(text: string) {
  if (text.length < 512) return text
  const compact = (prose: string) => prose.replace(sparseRun, (run, phrase) => run.length >= 512 &&
    run.replace(/[\s\p{Cf}]/gu, "").length < run.length / 3
    ? `\n${phrase} [Repeated output omitted from model context.]` : run)
  let fence = "", start = 0, output = ""
  for (const match of text.matchAll(/^ {0,3}(`{3,}|~{3,})(.*)$/gm)) {
    if (!fence) {
      output += compact(text.slice(start, match.index))
      start = match.index
      fence = match[1]
    } else if (match[1].startsWith(fence) && !match[2].trim()) {
      const end = match.index + match[0].length
      output += text.slice(start, end)
      start = end
      fence = ""
    }
  }
  return output + (fence ? text.slice(start) : compact(text.slice(start)))
}

function mix(hash: number, part: number) {
  return Math.imul(hash ^ part, 16777619) >>> 0
}

// The detector looks for sustained
// repetition in prose, skipping fenced code, structured lines and inline code.
class TextLoop {
  private readonly words = new Uint32Array(shingleWords)
  private readonly shingles = new Uint32Array(recentShingles)
  private readonly lastSeen = new Map<number, number>()
  private readonly repeats = new Uint8Array(evidenceWindows)
  private wordHash = hashSeed
  private wordLength = 0
  private wordCount = 0
  private windows = 0
  private repeatCount = 0
  private proseChars = 0
  private lineWords = 0
  private sentenceEnd = false
  private leading = true
  private indent = 0
  private skip = false
  private ignored = false
  private comma = false
  private fence?: { marker: "`" | "~"; length: number }
  private fenceMarker?: "`" | "~"
  private fenceRun = 0
  private invalidFenceTail = false
  private sparse = ""
  private unchecked = 0

  constructor(readonly messageID: string, readonly ordinal: number) {}

  private reset() {
    this.wordHash = hashSeed
    this.wordLength = this.wordCount = this.windows = this.repeatCount = this.proseChars = 0
    this.lastSeen.clear()
  }

  private finishWord() {
    if (!this.wordLength) return false
    this.words[this.wordCount++ % shingleWords] = this.wordHash
    this.wordHash = hashSeed
    this.wordLength = 0
    this.lineWords++
    if (this.wordCount < shingleWords) return false

    let hash = hashSeed
    for (let offset = 0; offset < shingleWords; offset++) {
      hash = mix(hash, this.words[(this.wordCount + offset) % shingleWords]!)
    }
    const window = this.windows++
    const recentSlot = window % recentShingles
    const repeated = this.lastSeen.has(hash) ? 1 : 0
    const expired = this.shingles[recentSlot]!
    if (this.lastSeen.get(expired) === window - recentShingles) this.lastSeen.delete(expired)
    this.shingles[recentSlot] = hash
    this.lastSeen.set(hash, window)
    const evidenceSlot = window % evidenceWindows
    this.repeatCount += repeated - (window >= evidenceWindows ? this.repeats[evidenceSlot]! : 0)
    this.repeats[evidenceSlot] = repeated
    return this.proseChars >= minProseChars && this.windows >= evidenceWindows &&
      this.repeatCount >= evidenceWindows - 8
  }

  accept(delta: string) {
    if (this.ignored) return false
    // Bounded overlap catches a run split across provider chunks. Never store
    // this transient buffer in an alert, log, or persistent session data.
    if (!this.fence) {
      this.sparse += delta.slice(0, maxDeltaChars)
      this.unchecked += delta.length
      if (this.unchecked >= 512) {
        this.unchecked = 0
        if (compactRepetition(this.sparse) !== this.sparse) return true
        this.sparse = this.sparse.slice(-8192)
      }
    } else {
      this.sparse = ""
    }
    for (const char of delta.slice(0, maxDeltaChars)) {
      if (char === "\n" || char === "\r") {
        if (this.fenceMarker && this.fenceRun >= 3 && !this.invalidFenceTail) {
          if (!this.fence) this.fence = { marker: this.fenceMarker, length: this.fenceRun }
          else if (this.fence.marker === this.fenceMarker && this.fenceRun >= this.fence.length) delete this.fence
        }
        if (!this.skip && !this.fence) {
          if (this.finishWord()) return true
          if (this.lineWords > 0 && this.lineWords < shingleWords && !this.sentenceEnd) this.reset()
        }
        this.leading = true
        this.skip = this.sentenceEnd = this.comma = this.invalidFenceTail = false
        this.indent = this.fenceRun = this.lineWords = 0
        delete this.fenceMarker
        continue
      }
      if (this.leading && char === " " && !this.fenceRun) {
        if (++this.indent === 4) {
          this.leading = false
          this.skip = true
          this.reset()
        }
        continue
      }
      if (this.leading && (char === "`" || char === "~") && (!this.fenceMarker || this.fenceMarker === char)) {
        if (!this.fenceMarker) this.reset()
        this.fenceMarker = char
        this.fenceRun++
        this.skip = true
        continue
      }
      if (this.fenceMarker) {
        this.leading = false
        if (this.fence ? char !== " " && char !== "\t" : this.fenceMarker === "`" && char === "`") {
          this.invalidFenceTail = true
        }
        continue
      }
      const start = this.leading
      this.leading = false
      if (this.skip || this.fence) continue
      if (/[\t`|<>{}\[\]\p{N}]/u.test(char) || (start && /[-*+#>"'“]/u.test(char)) ||
          (this.comma && /\p{L}/u.test(char))) {
        this.skip = true
        this.reset()
        continue
      }
      this.comma = char === ","
      this.proseChars = Math.min(minProseChars, this.proseChars + 1)
      if (/\p{L}/u.test(char)) {
        if (++this.wordLength > 48) {
          this.skip = true
          this.reset()
        } else {
          this.wordHash = mix(this.wordHash, char.toLowerCase().codePointAt(0)!)
        }
      } else {
        if (/[.!?]/u.test(char)) this.sentenceEnd = true
        if (this.finishWord()) return true
      }
    }
    if (delta.length > maxDeltaChars) {
      // Do not connect evidence on either side of an unexamined span.
      this.reset()
      this.ignored = true
    }
    return false
  }
}

type Member = {
  execution: Execution
  held?: true
  permissions: Set<string>
  approvalOverflow?: true
  permissionSeed?: { events: Map<string, boolean>; overflow: boolean }
  sequence?: number
  at: number
  text?: TextLoop
  loopReported?: true
}
type Root = {
  created?: number
  coordinatorID?: string
  members: Map<string, Member>
  alerts: Map<string, ProgressSnapshot["alerts"][number]>
  seen: Set<string>
  pending: Map<string, Promise<boolean>>
  jobs: Map<string, string>
  active: boolean
  background: boolean
}

function isActive(member: Member) {
  return member.execution === "running" && !member.held && !member.permissionSeed &&
    !member.permissions.size && !member.approvalOverflow
}

function validID(value: unknown): value is string {
  return typeof value === "string" && /^ses[a-zA-Z0-9_-]+$/.test(value) && value.length <= 128
}

export function projectProgress(ctx: Plugin.Context) {
  const roots = new Map<string, Root>()
  const changes = new Map<string, Promise<boolean>>()
  const stream = new AbortController()
  const generation = randomUUID()
  let nextAlertID = 0
  let disposed = false
  let listening = true
  const registration = Promise.resolve().then(() => ctx.rpc.register(rpc, {
    async get(input): Promise<ProgressSnapshot | null> {
      const rootID = (input as { rootID?: unknown } | null)?.rootID
      if (!validID(rootID) || disposed) return null
      const root = roots.get(rootID)
      if (!root || root.created === undefined) return null
      const session = await getSession(rootID)
      if (!isRoot(session) || session.time.created !== root.created || roots.get(rootID) !== root) return null
      return {
        rootID,
        active: root.active,
        background: root.background,
        alerts: [...root.alerts.values()].slice(-maxAlerts),
      }
    },
  })).catch(() => undefined)

  function notify(rootID: string) {
    const queued = changes.get(rootID)
    if (queued) return queued
    const notice = registration.then(async result => {
      changes.delete(rootID)
      if (!result || disposed) return false
      await result.events.emit("changed", { rootID })
      return true
    }).catch(() => false)
    changes.set(rootID, notice)
    return notice
  }

  // Forget progress only. Native jobs can outlive the root execution.
  function stop(rootID: string) {
    const root = roots.get(rootID)
    if (!root) return
    roots.delete(rootID)
    if (root.created !== undefined) notify(rootID)
  }

  function stateFor(rootID: string) {
    if (disposed || !listening || !validID(rootID)) return
    const existing = roots.get(rootID)
    if (existing) return existing
    if (roots.size >= maxRoots) {
      const inactive = [...roots].find(([, root]) => root.created !== undefined && !root.background && !root.pending.size &&
        ![...root.members.values()].some(member => member.execution === "running"))
      if (!inactive) return
      stop(inactive[0])
    }
    const root: Root = {
      members: new Map(), alerts: new Map(), seen: new Set(), pending: new Map(), jobs: new Map(),
      active: false, background: false,
    }
    roots.set(rootID, root)
    return root
  }

  function getSession(id: string) {
    return ctx.session.get({ sessionID: id as Session["id"] }).catch(() => undefined)
  }

  function local(session: Session | undefined): session is Session {
    return Boolean(session && !session.fork && !ctx.location.workspaceID && session.time.archived === undefined &&
      session.location.directory === ctx.location.directory && session.projectID === ctx.location.project.id)
  }

  function isRoot(session: Session | undefined): session is Session {
    return local(session) && !session.parentID && session.agent === "project"
  }

  async function alertFor(rootID: string, root: Root, key: string, kind: ProgressAlertKind, message: string): Promise<ProgressAlertResult> {
    if (!await ready() || roots.get(rootID) !== root) return "unavailable"
    if (root.seen.has(key)) return "duplicate"
    const pending = root.pending.get(key)
    if (pending) return await pending ? "duplicate" : "unavailable"
    if (root.pending.size >= maxAlerts) return "unavailable"
    root.alerts.set(key, { id: `${generation}:${++nextAlertID}`, kind, message, at: Date.now() })
    const result = notify(rootID).then(delivered => {
      root.pending.delete(key)
      if (!delivered || !listening || disposed || roots.get(rootID) !== root) {
        root.alerts.delete(key)
        return false
      }
      root.seen.add(key)
      while (root.seen.size > maxSeenAlerts) {
        const oldest = root.seen.values().next()
        if (!oldest.done) root.seen.delete(oldest.value)
      }
      while (root.alerts.size - root.pending.size > maxAlerts) {
        const oldest = [...root.alerts.keys()].find(id => !root.pending.has(id))
        if (oldest !== undefined) root.alerts.delete(oldest)
      }
      return true
    })
    root.pending.set(key, result)
    return await result ? "accepted" : "unavailable"
  }

  function updateActivity(rootID: string, root: Root) {
    const active = [...root.members.values()].some(isActive)
    const background = root.jobs.size > 0
    if (active === root.active && background === root.background) return
    root.active = active
    root.background = background
    notify(rootID)
  }

  function owns(rootID: string, root: Root, sessionID: string) {
    return root.created !== undefined && (rootID === sessionID || root.members.has(sessionID))
  }

  function recordJob(root: Root, jobID: string, ownerID: string) {
    if (root.jobs.size < maxJobs) root.jobs.set(jobID, ownerID)
  }

  function permissionAsked(member: Member, permissionID: string) {
    if (member.permissions.size < maxPermissionIDs) member.permissions.add(permissionID)
    else if (!member.permissions.has(permissionID)) member.approvalOverflow = true
  }

  function recordPermissionEvent(member: Member, permissionID: string, pending: boolean) {
    const seed = member.permissionSeed
    if (!seed) return
    if (seed.events.size < maxPermissionIDs * 2 || seed.events.has(permissionID)) seed.events.set(permissionID, pending)
    else seed.overflow = true
  }

  function addMember(root: Root, session: Session) {
    if (root.members.has(session.id)) return
    if (root.members.size >= maxWorkers + 1) {
      const idle = [...root.members].find(([id, member]) => id !== root.coordinatorID && member.execution !== "running")
      if (!idle) return
      root.members.delete(idle[0])
    }
    const { busy, idle } = session.time
    const execution = (busy ?? 0) > (idle ?? 0) ? "running" : session.outcome ?? "idle"
    const member: Member = { execution, permissions: new Set(), at: Math.max(busy ?? 0, idle ?? 0) }
    root.members.set(session.id, member)
    return member
  }

  async function seedPermissions(session: Session, member: Member | undefined) {
    if (member?.execution !== "running") return
    const seed = { events: new Map<string, boolean>(), overflow: false }
    member.permissionSeed = seed
    const requests = await ctx.permission.list({ sessionID: session.id }).catch(() => undefined)
    if (member.permissionSeed !== seed) return
    delete member.permissionSeed
    if (seed.overflow) member.approvalOverflow = true
    for (const request of requests ?? []) {
      if (seed.events.get(request.id) !== false) permissionAsked(member, request.id)
    }
  }

  async function track(rootID: string, coordinatorID: string, childID?: string) {
    if (!validID(coordinatorID) || (childID !== undefined && !validID(childID))) return
    if (!await ready()) return
    const root = stateFor(rootID)
    if (!root || (root.coordinatorID && root.coordinatorID !== coordinatorID)) return
    const [parent, lead, child] = await Promise.all([
      getSession(rootID), getSession(coordinatorID), childID && getSession(childID),
    ])
    if (roots.get(rootID) !== root) return
    if (!isRoot(parent) || !local(lead) || lead.parentID !== rootID || lead.agent !== "project-coordinator" ||
        (childID && (!local(child || undefined) || !child || child.parentID !== coordinatorID || child.agent !== "project-worker")) ||
        (root.created !== undefined && root.created !== parent.time.created) ||
        (root.coordinatorID && root.coordinatorID !== coordinatorID)) {
      if (root.created === undefined) stop(rootID)
      return
    }
    const firstVisible = root.created === undefined
    root.created = parent.time.created
    root.coordinatorID = coordinatorID
    await Promise.all([
      seedPermissions(lead, addMember(root, lead)),
      child && seedPermissions(child, addMember(root, child)),
    ])
    if (roots.get(rootID) !== root) return
    updateActivity(rootID, root)
    if (firstVisible) notify(rootID)
  }

  // Callers must pass curated user-facing summaries, never raw tool/model output.
  async function alert(rootID: string, stableID: string, kind: ProgressAlertKind, message: string): Promise<ProgressAlertResult> {
    if (!stableID || stableID.length > 192 || !alertKindSchema.enum.includes(kind)) return "unavailable"
    const summary = message.replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim().slice(0, 240)
    if (!summary || !await ready()) return "unavailable"
    const root = stateFor(rootID)
    if (!root) return "unavailable"
    const session = await getSession(rootID)
    if (roots.get(rootID) !== root) return "unavailable"
    if (!isRoot(session) || (root.created !== undefined && root.created !== session.time.created)) {
      stop(rootID)
      return "unavailable"
    }
    root.created = session.time.created
    return alertFor(rootID, root, `caller:${stableID}`, kind, summary)
  }

  const idleHook = Promise.resolve().then(() => ctx.session.hook("experimental.idle", ({ sessionID, background }) => {
    for (const [rootID, root] of roots) {
      if (!owns(rootID, root, sessionID)) continue
      const member = root.members.get(sessionID)
      if (member?.execution === "running") {
        member.held = true
        delete member.text
      }
      for (const job of background) {
        if (job.kind === "subagent" && owns(rootID, root, job.sessionID)) {
          recordJob(root, `subagent:${job.childSessionID}`, job.sessionID)
        }
      }
      updateActivity(rootID, root)
    }
  })).catch(() => undefined)

  async function ready() {
    const [rpc, hook] = await Promise.all([registration, idleHook])
    return Boolean(rpc && hook && listening && !disposed)
  }

  const events = (async () => {
    for await (const event of ctx.event.subscribe({ types: eventTypes, signal: stream.signal })) {
      if (disposed) break
      if (event.type === "experimental.job.updated") {
        const job = event.data.info
        const key = job.kind === "subagent" ? `subagent:${job.childSessionID}` : `job:${job.id}`
        for (const [rootID, root] of roots) {
          if (!owns(rootID, root, job.sessionID)) continue
          if (job.status === "running") recordJob(root, key, job.sessionID)
          else root.jobs.delete(key)
          updateActivity(rootID, root)
        }
        continue
      }
      const { sessionID } = event.data
      const removed = event.type === "session.deleted" || event.type === "session.archived" ||
        event.type === "session.moved"
      const ownRoot = roots.get(sessionID)
      if (ownRoot && (removed || event.type === "session.execution.interrupted" ||
          (event.type === "session.agent.selected" && event.data.agent !== "project"))) stop(sessionID)
      if (ownRoot?.created !== undefined && event.type === "session.execution.failed") {
        void alertFor(sessionID, ownRoot, `execution:${event.id}`, "failed", "The Project conversation failed during execution.")
      }
      for (const [rootID, root] of roots) {
        const member = root.members.get(sessionID)
        if (!member) continue
        if (removed || (event.type === "session.agent.selected" &&
            event.data.agent !== (sessionID === root.coordinatorID ? "project-coordinator" : "project-worker"))) {
          if (sessionID === root.coordinatorID) stop(rootID)
          else {
            root.members.delete(sessionID)
            for (const [id, ownerID] of root.jobs) {
              if (ownerID === sessionID) root.jobs.delete(id)
            }
            updateActivity(rootID, root)
          }
          continue
        }
        switch (event.type) {
          case "session.agent.selected":
            break
          case "session.text.started":
          case "session.text.delta":
          case "session.text.ended": {
            const { assistantMessageID, ordinal } = event.data
            const matches = member.text?.messageID === assistantMessageID && member.text.ordinal === ordinal
            if (event.type === "session.text.ended") {
              if (matches) delete member.text
              continue
            }
            if (member.loopReported || !isActive(member) || event.created < member.at) continue
            if (!matches) member.text = new TextLoop(assistantMessageID, ordinal)
            if (event.type === "session.text.delta" && member.text?.accept(event.data.delta)) {
              member.loopReported = true
              delete member.text
              const role = sessionID === root.coordinatorID ? "Coordinator" : "Worker"
              void alertFor(rootID, root, `repeated-text:${sessionID}:${assistantMessageID}`, "blocked",
                `${role} may be repeating. Check ${sessionID} output; if looping, stop only that session. Check pending input and active work before continuing.`)
            }
            continue
          }
          case "session.step.ended":
          case "session.step.failed":
            if (member.text?.messageID === event.data.assistantMessageID) delete member.text
            continue
          case "permission.asked":
            if (member.execution === "running" && event.created >= member.at) {
              recordPermissionEvent(member, event.data.id, true)
              permissionAsked(member, event.data.id)
            }
            break
          case "permission.replied":
            recordPermissionEvent(member, event.data.requestID, false)
            member.permissions.delete(event.data.requestID)
            break
          case "session.idle":
            if (member.execution === "running" && event.created >= member.at) {
              member.execution = "idle"
              delete member.text
              delete member.permissionSeed
              member.permissions.clear()
              delete member.approvalOverflow
            }
            break
          default: {
            const sequence = event.durable.seq
            if (member.sequence !== undefined && sequence <= member.sequence) break
            member.at = event.created
            member.sequence = sequence
            delete member.held
            if (event.type === "session.step.started") {
              member.execution = "running"
              delete member.text
              break
            }
            delete member.text
            delete member.loopReported
            delete member.permissionSeed
            member.permissions.clear()
            delete member.approvalOverflow
            if (event.type === "session.execution.started") member.execution = "running"
            else if (event.type === "session.execution.succeeded") member.execution = "succeeded"
            else if (event.type === "session.execution.interrupted") member.execution = "interrupted"
            else {
              member.execution = "failed"
              const role = sessionID === root.coordinatorID ? "The coordinator" : "A project worker"
              void alertFor(rootID, root, `execution:${event.id}`, "failed", `${role} failed during execution.`)
            }
          }
        }
        updateActivity(rootID, root)
      }
    }
  })().catch(() => undefined).finally(() => {
    listening = false
    if (!disposed) for (const rootID of roots.keys()) stop(rootID)
  })

  async function dispose() {
    if (disposed) return
    disposed = true
    stream.abort()
    for (const rootID of roots.keys()) stop(rootID)
    await Promise.all([events, registration.then(result => result?.dispose()), idleHook.then(result => result?.dispose())])
  }

  return { track, alert, stop, dispose }
}
