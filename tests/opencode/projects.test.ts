import { afterEach, expect, mock, test } from "bun:test"

// Exercise the actual plugin hooks with local sessions. Never start CodexBar or a model.
mock.module("../../config/dot-config/opencode/plugins/projects/usage", () => ({
  usageReader: () => async () => "",
}))
const { default: plugin } = await import("../../config/dot-config/opencode/plugins/projects/server")
const astra = "openai/gpt-6.3-astra", sol = "openai/gpt-6.2-sol"
const opus = "claude-agent/opus", sonnet = "claude-agent/sonnet"
const project = "project", coordinator = "project-coordinator", worker = "project-worker"
const root = "ses_root"
const { compactRepetition, projectProgress } = await import("../../config/dot-config/opencode/plugins/projects/progress")
const ref = (name: string) => ({ providerID: name.split("/")[0], id: name.split("/")[1] })
const cleanup: Array<() => Promise<void>> = []
afterEach(async () => { for (const dispose of cleanup.splice(0)) await dispose() })

async function fixture(models = [astra, opus, sol, sonnet]) {
  const sessions = new Map<string, any>(), storage = new Map<string, any>(), history = new Map<string, any[]>()
  const hooks = new Map<string, Function[]>(), tools = new Map<string, any>()
  const forms = new Map<string, any>()
  const notices: any[] = []
  const approvals = new Set<string>()
  const waiting = Promise.withResolvers<AbortSignal>()
  const release = Promise.withResolvers<void>()
  const base = { time: { created: 1 }, location: { directory: "/fixture" }, projectID: "fixture" }
  sessions.set(root, { ...base, id: root, agent: project, model: { ...ref(opus), variant: "xhigh" } })
  let command: any, seq = 0
  function hook(name: string, fn: Function) {
    hooks.set(name, [...hooks.get(name) ?? [], fn])
    return { dispose() {} }
  }
  async function call(name: string, event: any) {
    for (const fn of hooks.get(name) ?? []) await fn(event)
    return event
  }
  async function prompt({ sessionID = root, text, id = `msg_${++seq}` }: any) {
    const { metadata } = await call("prompt", { sessionID, messageID: id })
    history.set(sessionID, [...history.get(sessionID) ?? [], { type: "user", text, metadata, id }])
  }
  cleanup.push(await plugin.setup({
    location: { ...base.location, project: { id: base.projectID } },
    event: { subscribe: async function* () {} },
    rpc: { register: () => ({ dispose() {}, events: { emit() {} } }) },
    storage: { get: (key: string) => structuredClone(storage.get(key)),
      set: (key: string, value: unknown) => storage.set(key, structuredClone(value)) },
    agent: { transform(fn: Function) {
      fn({ get() {}, update(name: string, configure: Function) {
        const role: any = { permissions: [] }
        configure(role)
        if (name === worker && !role.instructions.includes("project_message")) throw new Error("Missing worker instructions")
      } })
    } },
    model: { list: () => ({ data: models.map(name => ({ ...ref(name), variants: [{ id: "high" }] })) }) },
    command: { transform: (fn: Function) => fn({ add: (def: any) => command = def }) },
    tool: { hook, transform: (fn: Function) => fn({ add: (def: any) => tools.set(def.name, def) }) },
    permission: { hook, list: async ({ sessionID }: any) => approvals.has(sessionID) ? [{}] : [], assert() {} },
    session: {
      hook, prompt,
      synthetic: async (input: any) => notices.push(input),
      form: {
        list: async () => [...forms.values()],
        create: async (props: any) => {
          const form = { ...props, id: `form_${++seq}` }
          forms.set(form.id, form)
          return form
        },
        cancel: async ({ formID }: any) => forms.delete(formID),
      },
      wait: async (_: any, { signal }: any) => {
        waiting.resolve(signal)
        signal.addEventListener("abort", () => release.resolve(), { once: true })
        await release.promise
      },
      get: async ({ sessionID }: any) => structuredClone(sessions.get(sessionID)),
      context: async ({ sessionID }: any) => history.get(sessionID) ?? [],
      list: async ({ parentID, limit = 17, cursor }: any) => {
        const { parent, offset } = cursor ?? { parent: parentID, offset: 0 }
        const children = [...sessions.values()].filter(s => s.parentID === parent)
        const end = offset + limit
        return { data: children.slice(offset, end), cursor: { next: end < children.length ? { parent, offset: end } : undefined } }
      },
      create: async (props: any) => {
        const child = { ...base, id: `ses_${++seq}`, ...props }
        sessions.set(child.id, child)
        return structuredClone(child)
      },
    },
  } as any))
  const role = (sessionID: string) => ({ sessionID, agent: sessions.get(sessionID).agent })
  return {
    sessions, history, call, forms, notices, approvals, waiting, release,
    idle: (sessionID: string, childSessionID: string) => call("experimental.idle", {
      sessionID, background: [{ kind: "subagent", sessionID, childSessionID }],
    }),
    command: (text: string) => command.execute({ sessionID: root, prompt: { text } }),
    user: (text: string) => prompt({ text }),
    context: async (id: string) => (await call("context", { ...role(id), system: [], messages: [],
      tools: { subagent: { description: "", input: {} }, project_route: {}, project_message: {} } })).tools,
    execute: (id: string, name: string, input: any) => tools.get(name).execute(input, role(id)),
    step: async (sessionID: string) => (await call("experimental.step", { sessionID, messages: [] })).messages,
    async send(sessionID: string, text: string, options: any = {}, id = `call_${++seq}`) {
      const input = { agent: sessionID === root ? coordinator : worker, description: text, prompt: text, ...options }
      const job = { ...role(sessionID), id, messageID: `msg_${seq}`, tool: "subagent", input }
      await call("execute.before", job)
      await prompt({ sessionID: input.sessionID, text: input.prompt })
      sessions.get(input.sessionID).time = { created: 1, busy: Date.now() }
      await call("experimental.step", { sessionID: input.sessionID, messages: [] })
      await call("execute.after", { ...job, status: "completed", result: { metadata: { sessionID: input.sessionID } } })
      sessions.get(input.sessionID).time = { created: 1, idle: Date.now() + 100 }
      return input.sessionID as string
    },
  }
}

test("Opus picker keeps the request across background notices and permits Astra follow-ups", async () => {
  const f = await fixture()
  await f.user("Use Astra as coordinator")
  await f.execute(root, "project_route", { status: true })
  f.history.get(root)!.push({ type: "synthetic", text: "Backgrounded work:" },
    { type: "synthetic", metadata: { source: "shell" }, text: "shell finished" })
  const tools = await f.context(root)
  expect(tools.project_route).toBeDefined()
  expect(tools.subagent).toBeDefined()
  expect(tools.project_message).toBeUndefined()
  await f.execute(root, "project_route", { coordinator: "astra" })
  const lead = await f.send(root, "First task")
  expect(f.sessions.get(lead).model).toEqual(ref(astra))
  expect(f.sessions.get(root).model.variant).toBe("xhigh")
  f.history.get(root)!.push({ type: "synthetic", metadata: { source: "subagent", childID: lead } })
  expect(await f.send(root, "Check the missing case")).toBe(lead)
  await expect(f.send(root, "Check the missing case")).rejects.toThrow(/already sent/)
})

test("status preserves staged work; mode selection alone does not prompt", async () => {
  const f = await fixture()
  await f.command("")
  expect(f.history.size).toBe(0)
  await f.user("Check this")
  await f.execute(root, "project_route", { task: "Staged task" })
  const before = structuredClone(f.history.get(root))
  f.forms.set("other", { id: "other" })
  await f.command("status")
  await f.command("status")
  expect(f.history.get(root)).toEqual(before)
  expect(f.forms.has("other")).toBe(true)
  expect(f.forms.size).toBe(2)
  expect(JSON.stringify([...f.forms.values()])).toContain(astra)
  f.history.get(root)!.push({ type: "synthetic", text: "shell finished" })
  expect((await f.context(root)).subagent.description).toContain("staged")
  await f.send(root, "dispatch")
})

test("missing coordinator releases a staged task before any launch; recovery stays explicit", async () => {
  const models = [astra, opus, sol, sonnet]
  const f = await fixture(models)
  await f.user("Use Astra")
  await f.execute(root, "project_route", { coordinator: "astra", task: "first" })
  models.shift()
  await expect(f.send(root, "dispatch")).rejects.toThrow(/unavailable/)
  expect(f.sessions.size).toBe(1)
  expect((await f.context(root)).project_route).toBeDefined()
  await f.execute(root, "project_route", { coordinator: "opus" })
  expect(f.sessions.get(await f.send(root, "first")).model).toEqual(ref(opus))
})

test("a new explicit destination supersedes an unlaunched brief", async () => {
  const f = await fixture()
  await f.user("Review")
  await f.execute(root, "project_route", { task: "old brief" })
  await f.command("--model opus")
  const lead = await f.send(root, "new brief")
  expect(f.sessions.get(lead).model).toEqual(ref(opus))
  expect(f.history.get(lead)?.at(-1).text).toBe("new brief")
  await f.execute(root, "project_route", { task: "review" })
  await f.command("--workers sonnet,sol")
  expect((await f.context(root)).project_route).toBeDefined()
  expect(await f.send(root, "new review")).toBe(lead)
})

test("reordered defaults take effect via command and route", async () => {
  const f = await fixture()
  await f.command("--workers sol,sonnet")
  await f.command("--workers sonnet,sol")
  await f.user("Review")
  const lead = await f.send(root, "Review")
  expect(f.sessions.get(await f.send(lead, "First")).model).toEqual(ref(sonnet))
  await f.execute(root, "project_route", { workers: ["sol", "sonnet"] })
  expect(f.sessions.get(await f.send(lead, "Second")).model).toEqual(ref(sol))
})

test("same-model blind reviews are independent; call replay and same-target repeat are duplicates", async () => {
  const f = await fixture()
  await f.user("Review twice")
  const lead = await f.send(root, "Review twice")
  const first = await f.send(lead, "Review", {}, "call_1")
  await expect(f.send(lead, "Review", { sessionID: first })).rejects.toThrow(/duplicate/)
  await expect(f.send(lead, "Review", {}, "call_1")).rejects.toThrow(/duplicate/)
  const second = await f.send(lead, "Review")
  expect(second).not.toBe(first)
  await f.send(lead, "Check more", { sessionID: first })
  await expect(f.send(lead, "Check more", { sessionID: first })).rejects.toThrow(/duplicate/)
  await f.send(root, "Another review")
  expect(await f.send(lead, "Review", { sessionID: first })).toBe(first)
})

test("repeat blockers are delivered once per assignment", async () => {
  const f = await fixture()
  await f.user("Build")
  const lead = await f.send(root, "Build")
  const id = await f.send(lead, "Compile")
  for (const task of ["Compile", "Retest"]) {
    if (task === "Retest") await f.send(lead, task, { sessionID: id })
    const report = () => f.execute(id, "project_report", { kind: "blocked", message: "Missing compiler" })
    await report()
    await report()
    expect(await f.step(lead)).toHaveLength(1)
    expect(await f.step(lead)).toHaveLength(0)
  }
})

test("routine notices do not release a coordinator's wait; blockers do", async () => {
  const f = await fixture()
  await f.user("Build")
  const lead = await f.send(root, "Build")
  const id = await f.send(lead, "Compile")
  const idle = f.idle(lead, id)
  const signal = await f.waiting.promise
  try {
    await f.execute(id, "project_report", { kind: "milestone", message: "Compiled" })
    expect(signal.aborted).toBe(false)
    await f.execute(id, "project_report", { kind: "blocked", message: "Missing runtime" })
    expect(signal.aborted).toBe(true)
  } finally {
    f.release.resolve()
    await idle
  }
})

test("urgent decisions reach Project once while a worker is busy; stopped chats stay stopped", async () => {
  const f = await fixture()
  await f.user("Build")
  const lead = await f.send(root, "Build")
  const id = await f.send(lead, "Check")
  const report = (kind: string, message: string) => f.execute(lead, "project_report", { kind, message })
  await report("decision", "No outstanding workers")
  expect(f.notices).toHaveLength(0)
  f.sessions.get(id).time = { created: 1, busy: Date.now() }
  await report("milestone", "Compiled")
  await Promise.all([report("decision", "Which region?"), report("decision", "Which region?")])
  expect(f.notices).toHaveLength(1)
  const [notice] = f.notices
  expect(notice.sessionID).toBe(root)
  expect(notice.text).toContain("Which region?")
  expect(notice.delivery).toBe("steer")
  f.sessions.get(id).time.idle = Date.now() + 10
  expect((await report("decision", "Which region?")).content).toContain("Already sent")
  delete f.sessions.get(id).time.idle
  f.sessions.get(root).outcome = "interrupted"
  await report("blocked", "Missing approval")
  expect(f.notices).toHaveLength(1)
})

test("a worker in the middle of dispatch counts as starting for decisions and status", async () => {
  const f = await fixture()
  await f.user("Build")
  const lead = await f.send(root, "Build")
  await f.call("execute.before", { sessionID: lead, agent: coordinator, tool: "subagent", id: "pending",
    messageID: "msg_pending", input: { agent: worker, prompt: "Build", description: "Compile" } })
  await f.execute(lead, "project_report", { kind: "decision", message: "Which target?" })
  expect(f.notices).toHaveLength(1)
  expect((await f.execute(root, "project_route", { status: true })).content).toContain("1 starting")
  f.sessions.get(root).agent = "build"
  await f.command("status")
  const summary = [...f.forms.values()][0].fields[0].description
  expect(summary).toContain("hidden")
  expect(summary).not.toContain("Compile")
})

test("dense repetition is removed only from prose, preserving code, data and surrounding content", () => {
  const text = "This synthetic fixture repeats a plain prose sentence for the streaming detector. ".repeat(400)
  const code = "````text\n```\n" + text + "\n````\n"
  const table = "fixture\tcategory\tstatus\tresult\n".repeat(650)
  const input = code + table + "Important preface. " + text + "Important conclusion."
  const result = compactRepetition(input)
  expect(result.startsWith(code + table + "Important preface. ")).toBe(true)
  expect(result.endsWith("Important conclusion.")).toBe(true)
  expect(result.length).toBeLessThan(code.length + table.length + 2000)
  expect(compactRepetition(result)).toBe(result)
  expect(compactRepetition(text + "This synthetic fixture ended.")).toEndWith("This synthetic fixture ended.")
  for (const structured of ["    return false\n".repeat(600), "alpha,beta\n".repeat(800)]) {
    expect(compactRepetition(structured)).toBe(structured)
  }
})

test("the stream monitor interrupts only the looping session and never resumes it", async () => {
  const location = { directory: "/fixture", project: { id: "fixture" } }
  const base = { location, projectID: location.project.id, time: { busy: 2, created: 1 } }
  const parent = { ...base, id: root, agent: project }
  const lead = { ...base, id: "ses_lead", agent: coordinator, parentID: root }
  const child = { ...base, id: "ses_child", agent: worker, parentID: lead.id }
  const interrupted: any[] = []
  const events = new ReadableStream<any>({ start(controller) {
    const prose = "This fixture repeats a sentence to simulate an unproductive stream of generated prose. ".repeat(300)
    const combinations = Array.from({ length: 120 }, (_, n) => Array.from({ length: 7 },
      (_, bit) => `The selected option is ${n & (1 << bit) ? "enabled" : "disabled"} for this particular configuration.`
    ).join(" ")).join("\n")
    controller.enqueue({ type: "session.text.delta", created: 3, data: {
      sessionID: child.id, assistantMessageID: "msg_similar", ordinal: 0, delta: combinations,
    } })
    for (const session of [child, parent, lead]) {
      controller.enqueue({ type: "session.text.delta", created: 3, data: {
        sessionID: session.id, assistantMessageID: `msg_${session.id}`, ordinal: 0,
        delta: session === child ? "```text\n" + prose + "\n```" : prose,
      } })
    }
  } })
  const done = Promise.withResolvers<void>()
  const progress = projectProgress({
    location,
    rpc: { register: () => ({ events: { emit() {} }, dispose() {} }) },
    session: {
      get: async ({ sessionID }: any) => [parent, lead, child].find(s => s.id === sessionID),
      hook: () => ({ dispose() {} }),
      interrupt: async (input: any) => {
        interrupted.push(input)
        if (interrupted.length === 2) done.resolve()
        return { interrupted: true }
      },
    },
    event: { subscribe: ({ signal }: any) => {
      const reader = events.getReader()
      signal.addEventListener("abort", () => reader.cancel())
      return { [Symbol.asyncIterator]: () => ({ next: () => reader.read() }) }
    } },
  } as any)
  cleanup.push(progress.dispose)
  for (const s of [parent, lead, child]) progress.watch(parent as any, s as any, lead.id)
  await done.promise
  expect(interrupted).toEqual([{ sessionID: root, resume: false }, { sessionID: lead.id, resume: false }])
})

test("a partial command only locks the named setting, including after compaction", async () => {
  const f = await fixture()
  await f.command("--workers sonnet Start")
  await f.context(root)
  f.history.set(root, [{ type: "compaction" }])
  await f.execute(root, "project_route", { coordinator: "opus" })
  await expect(f.execute(root, "project_route", { workers: [sol] })).rejects.toThrow(/locked/)
  const id = await f.send(root, "First")
  expect(f.sessions.get(id).model).toEqual(ref(opus))
  expect(f.sessions.get(await f.send(id, "Work")).model).toEqual(ref(sonnet))
})

test("missing defaults do not block a team; explicit names and paid choices stay binding", async () => {
  const f = await fixture([opus, sonnet, "opencode-go/deepseek-v4.1-flash"])
  await expect(f.command("--model astra")).rejects.toThrow(/unavailable/)
  await expect(f.command("--workers opencode-go/deepseek-v4.1-flash")).rejects.toThrow()
  await f.command("Work")
  expect(f.sessions.get(await f.send(root, "First")).model).toEqual(ref(opus))
})

test("an archived coordinator is replaced instead of blocking the conversation", async () => {
  const f = await fixture()
  await f.user("Start")
  const first = await f.send(root, "First")
  f.sessions.get(first).time.archived = Date.now() + 200
  await f.user("Continue")
  const next = await f.send(root, "Continue")
  expect(next).not.toBe(first)
  expect(f.sessions.get(next).model).toEqual(ref(astra))
})

test("private stays private until explicit opt-in, including in a fork", async () => {
  const f = await fixture()
  await f.command("--private")
  await f.user("Test")
  await expect(f.send(root, "Test", { model: astra })).rejects.toThrow(/provider scope/)
  const fork = { ...f.sessions.get(root), id: "ses_fork", fork: { sessionID: root }, agent: "build" }
  f.sessions.set(fork.id, fork)
  await f.call("fork", { sessionID: fork.id })
  const request = { sessionID: fork.id, agent: "build", kind: "primary" }
  await f.call("model.request", { ...request, model: ref(opus) })
  await expect(f.call("model.request", { ...request, model: ref(astra) })).rejects.toThrow()
  await f.command("--share-workspace --model astra")
  expect(f.sessions.get(await f.send(root, "Test")).model).toEqual(ref(astra))
})

test("worker selection supports defaults, different models for the same brief, variants and reuse", async () => {
  const f = await fixture()
  await f.user("Check")
  const id = await f.send(root, "Review")
  const a = await f.send(id, "Check")
  const b = await f.send(id, "Check", { model: "sonnet#high" })
  expect(f.sessions.get(a).model).toEqual(ref(sol))
  expect(f.sessions.get(b).model).toEqual({ ...ref(sonnet), variant: "high" })
  expect(await f.send(id, "Continue", { sessionID: b })).toBe(b)
  await f.command("--workers none")
  expect((await f.context(id)).subagent).toBeUndefined()
})

test("uncapped peers, paged discovery, private delivery once, and no worker roster in the prompt", async () => {
  const f = await fixture()
  await f.user("Split the tasks")
  const id = await f.send(root, "Run")
  const ids: string[] = []
  for (let i = 0; i < 65; i++) ids.push(await f.send(id, `Task ${i}`, { model: i % 2 ? sonnet : sol }))
  expect((await f.context(id)).subagent.description).not.toContain(ids[1])
  f.sessions.get(ids[63]).time.busy = Date.now() + 200
  f.approvals.add(ids[64])
  const { content } = await f.execute(root, "project_route", { status: true })
  expect(content).toContain(ids[63])
  expect(content).toContain(ids[64])
  expect(content).toContain("65")
  expect(content).not.toContain(ids[30])
  f.approvals.clear()
  delete f.sessions.get(ids[63]).time.busy
  const message = (from: string, input: any) => f.execute(from, "project_message", input)
  let after: string | undefined
  const peers = []
  do {
    const page = JSON.parse((await message(ids[0], { after })).content)
    peers.push(...page.peers)
    after = page.after
  } while (after)
  expect(peers.map(p => p.sessionID)).toEqual(ids.slice(1))
  for (const target of [root, id, ids[0]]) {
    await expect(message(ids[0], { sessionID: target, message: "no" })).rejects.toThrow()
  }
  const note = { sessionID: ids[63], message: "API ready" }
  await message(ids[0], note)
  await message(ids[0], note)
  expect(await f.step(ids[1])).toEqual([])
  const received = await f.step(ids[63])
  expect(received).toHaveLength(1)
  expect(received[0].metadata.senderID).toBe(ids[0])
  expect(await f.step(ids[63])).toEqual([])
  await message(ids[63], { sessionID: ids[0], message: "Tests passed" })
  expect((await f.step(ids[0]))[0].text).toContain("Tests passed")
  await message(ids[0], note)
  await f.command("--model opus")
  expect(await f.step(ids[63])).toEqual([])
  await expect(message(ids[0], note)).rejects.toThrow()
})
