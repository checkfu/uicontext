import { Context, Duration, Effect, Layer, Stream, SubscriptionRef } from "effect"
import type { ScheduleDraft, ScheduledTask } from "../../../domain/Schedule.ts"
import { scheduleSentence } from "../../../domain/Schedule.ts"
import { roundTrip, SampleLatency, SampleOutage, Unreachable } from "../../shared/sample.ts"
import { type AppAccess, type Deliverable, type Download, type Entry, type Overview, type Receipt, type Task, type TaskDetail, TaskNotFound, type WorkMode, WorkRefused } from "../domain/Work.ts"
import { emptyState, exportOf, liveTask, type Script, scriptFor, seed, seedScripts, type State, titleFor, worstState } from "./seed.ts"
import { sampleClock } from "../../shared/clock.ts"

// Every read and write Work makes goes through this service. Queries and Commands capture it; no
// page names it. To run a real agent, implement `Work` over your agent runtime and point `WorkLive`
// at it. `overview` and `task` are streams: push each receipt, plan tick, page and file as it happens,
// and the sidebar, conversation, rail and browser follow.

/** Which sample the in-memory service starts from; tests provide `Layer.succeed(WorkFixture, "worst")`. */
export const WorkFixture: Context.Reference<"sample" | "worst" | "empty"> = Context.Reference<"sample" | "worst" | "empty">("work/WorkFixture", {
	defaultValue: () => "sample",
})

export interface StartOptions {
	readonly mode: WorkMode
	/** apps ticked out of this task in the + menu */
	readonly without?: ReadonlyArray<string>
	/** the scheduled task that starts it */
	readonly scheduled?: string
}

/** A live read that fails with `Unreachable` during a sample outage. */
const live = <A, E>(stream: Stream.Stream<A, E>): Stream.Stream<A, E | Unreachable> =>
	Stream.unwrap(Effect.map(Effect.service(SampleOutage), (down): Stream.Stream<A, E | Unreachable> => (down ? Stream.fail(new Unreachable()) : stream)))

export class Work extends Context.Service<Work, {
	readonly overview: Stream.Stream<Overview, Unreachable>
	/** a task's conversation, plan, browser, files and context, live */
	readonly task: (task: string) => Stream.Stream<TaskDetail, TaskNotFound | Unreachable>
	readonly start: (text: string, options: StartOptions) => Effect.Effect<Task, WorkRefused>
	/** a follow-up on a task */
	readonly send: (task: string, text: string) => Effect.Effect<void, WorkRefused>
	/** an answer to an action with outside impact */
	readonly answer: (task: string, entry: string, choice: string) => Effect.Effect<void, WorkRefused>
	/** an answer to the agent asking to use apps */
	readonly grant: (task: string, entry: string, allow: boolean) => Effect.Effect<void, WorkRefused>
	readonly stop: (task: string) => Effect.Effect<void>
	readonly setAccess: (app: string, access: AppAccess) => Effect.Effect<void, WorkRefused>
	readonly schedule: (draft: ScheduleDraft, from?: string) => Effect.Effect<ScheduledTask, WorkRefused>
	readonly pauseSchedule: (id: string, paused: boolean) => Effect.Effect<void>
	readonly deleteSchedule: (id: string) => Effect.Effect<void>
	readonly runSchedule: (id: string) => Effect.Effect<Task, WorkRefused>
	readonly markRead: (task: string) => Effect.Effect<void>
	readonly selectTab: (task: string, tab: string) => Effect.Effect<void>
	readonly closeTab: (task: string, tab: string) => Effect.Effect<void>
	readonly download: (deliverable: string) => Effect.Effect<Download, WorkRefused>
}>()("work/Work") {
	/**
	 * An in-memory workspace with a short delay on every call. A task runs its script: the plan ticks
	 * step by step while receipts land, the browser moves between pages and the file is made, then the
	 * reply and an approval for anything with outside impact. An app set to Ask first stops the run to
	 * ask; Never skips the steps that need it. `WorkFixture`, or in development `?fixture=worst` or
	 * `?fixture=empty` in the page's URL, starts from the stress case or an empty workspace instead.
	 */
	static readonly sample = Layer.effect(Work, Effect.gen(function* () {
		const start = yield* sampleClock
		const fixture = wantsFixture() ?? (yield* Effect.service(WorkFixture))
		const state = yield* SubscriptionRef.make<State>(fixture === "worst" ? worstState(start) : fixture === "empty" ? emptyState() : seed(start))
		const scripts = new Map<string, Script>(Object.entries(seedScripts))
		/** per task: apps allowed or denied for this session */
		const grants = new Map<string, { readonly allowed: Set<string>; readonly denied: Set<string>; readonly without: Set<string> }>()
		const running = new Set<string>()
		const stopped = new Set<string>()
		const resume = new Set<string>()
		let ids = 100
		const nextId = (prefix: string) => `${prefix}${++ids}`
		const now = Effect.map(sampleClock, (ms) => new Date(ms).toISOString())
		const pause = (factor: number) => Effect.flatMap(Effect.service(SampleLatency), (ms) => (ms > 0 ? Effect.sleep(Duration.millis(ms * factor)) : Effect.void))
		const grantsOf = (task: string) => {
			const found = grants.get(task)
			if (found !== undefined) return found
			const fresh = { allowed: new Set<string>(), denied: new Set<string>(), without: new Set<string>() }
			grants.set(task, fresh)
			return fresh
		}

		const update = (f: (s: State) => State) => SubscriptionRef.update(state, f)
		const patch = (task: string, f: (t: TaskDetail) => TaskDetail) =>
			update((s) => (s.details[task] === undefined ? s : { ...s, details: { ...s.details, [task]: f(s.details[task]) } }))
		const patchTask = (task: string, f: (t: Task) => Task) => update((s) => ({ ...s, tasks: s.tasks.map((t) => (t.id === task ? f(t) : t)) }))
		const append = (task: string, entry: Entry) => patch(task, (t) => ({ ...t, entries: [...t.entries, entry] }))
		const touch = (task: string, fields: Partial<Task>) => Effect.flatMap(now, (at) => patchTask(task, (t) => ({ ...t, at, ...fields })))
		const patchRun = (task: string, run: string, f: (r: Extract<Entry, { _tag: "Run" }>) => Extract<Entry, { _tag: "Run" }>) =>
			patch(task, (t) => ({ ...t, entries: t.entries.map((e) => (e._tag === "Run" && e.id === run ? f(e) : e)) }))
		const setStep = (task: string, index: number, status: "in-progress" | "done") =>
			patch(task, (t) => ({ ...t, progress: t.progress.map((p, i) => (i === index ? { ...p, status } : p)) }))
		const access = (s: State, app: string): AppAccess => s.apps.find((a) => a.id === app)?.access ?? "ask"
		const connected = (s: State, app: string) => s.apps.find((a) => a.id === app)?.connected === true
		const isStopped = (task: string) => stopped.has(task)

		/**
		 * Works through the plan from its first unfinished step. Before a step that needs an app set to
		 * Ask first, it asks for every such app the rest of the plan needs, once, and stops until answered.
		 */
		const run = (task: string): Effect.Effect<void> => Effect.gen(function* () {
			const script = scripts.get(task)
			if (script === undefined) return
			const next = (yield* SubscriptionRef.get(state)).details[task]?.progress.findIndex((p) => p.status !== "done") ?? 0
			const from = next < 0 ? script.steps.length : next
			const g = grantsOf(task)
			const runId = nextId("run-")
			let started = false
			const beginRun = Effect.gen(function* () {
				if (started) return
				started = true
				yield* append(task, { _tag: "Run", id: runId, at: yield* now, seconds: 0, running: true, receipts: [] })
			})
			yield* touch(task, { state: "working" })
			for (let index = from; index < script.steps.length; index++) {
				if (isStopped(task)) return
				const step = script.steps[index]!
				const s = yield* SubscriptionRef.get(state)
				const needs = step.apps ?? []
				// apps to ask about: this step's and the rest of the plan's, set to Ask first and not answered yet
				const pending = [...new Set(script.steps.slice(index).flatMap((st) => st.apps ?? []))]
					.filter((app) => connected(s, app) && access(s, app) === "ask" && !g.allowed.has(app) && !g.denied.has(app) && !g.without.has(app))
				if (needs.some((app) => pending.includes(app))) {
					if (started) yield* patchRun(task, runId, (r) => ({ ...r, running: false, current: undefined }))
					yield* append(task, { _tag: "Permission", id: nextId("permission-"), at: yield* now, apps: pending, state: "pending" })
					yield* touch(task, { state: "waiting", unread: true })
					return
				}
				yield* beginRun
				const blocked = needs.find((app) => !connected(s, app) || access(s, app) === "never" || g.denied.has(app) || g.without.has(app))
				yield* setStep(task, index, "in-progress")
				yield* patchRun(task, runId, (r) => ({ ...r, current: step.working }))
				if (blocked !== undefined) {
					const name = s.apps.find((a) => a.id === blocked)?.name ?? blocked
					const why = access(s, blocked) === "never" ? "set to Never" : g.without.has(blocked) ? "left out of this task" : "not allowed"
					yield* pause(4)
					yield* patchRun(task, runId, (r) => ({ ...r, receipts: [...r.receipts, { id: nextId("r"), kind: "connector", text: `Skipped: ${step.label.toLowerCase()}`, problem: `${name} is ${why}` }] }))
					yield* setStep(task, index, "done")
					continue
				}
				if (step.tab !== undefined) {
					const tab = step.tab
					yield* patch(task, (t) => ({ ...t, active: tab.id, tabs: t.tabs.some((x) => x.id === tab.id) ? t.tabs : [...t.tabs, tab] }))
				}
				for (const receipt of step.receipts) {
					yield* pause(9)
					if (isStopped(task)) return
					const r: Receipt = { id: nextId("r"), ...receipt }
					yield* patchRun(task, runId, (run) => ({ ...run, receipts: [...run.receipts, r], seconds: run.seconds + Math.round(step.seconds / step.receipts.length) }))
				}
				if (step.reads !== undefined) {
					const reads = step.reads
					yield* patch(task, (t) => ({ ...t, context: { ...t.context, files: [...t.context.files, ...reads.filter((n) => !t.context.files.some((f) => f.name === n)).map((name) => ({ id: name, name }))] } }))
				}
				yield* setStep(task, index, "done")
			}
			if (isStopped(task)) return
			yield* beginRun
			// the file shows as it's made, then the reply and the approval
			const deliverable: Deliverable = { id: `${task}-file`, ...script.deliverable, generating: true }
			yield* patch(task, (t) => ({ ...t, deliverables: [...t.deliverables.filter((d) => d.id !== deliverable.id), deliverable] }))
			yield* append(task, { _tag: "Output", id: nextId("output-"), at: yield* now, deliverable: deliverable.id })
			yield* patchRun(task, runId, (r) => ({ ...r, current: "Saving the file" }))
			yield* pause(10)
			yield* patch(task, (t) => ({ ...t, deliverables: t.deliverables.map((d) => (d.id === deliverable.id ? { ...d, generating: false } : d)) }))
			yield* patchRun(task, runId, (r) => ({ ...r, running: false, current: undefined }))
			yield* append(task, { _tag: "Reply", id: nextId("reply-"), at: yield* now, text: script.reply })
			if (script.ask !== undefined) {
				yield* append(task, {
					_tag: "Ask", id: nextId("ask-"), at: yield* now, title: script.ask.title, tool: script.ask.tool, fields: script.ask.fields,
					choices: [{ id: "approve", label: script.ask.approve, primary: true }, { id: "later", label: "Not now", dismiss: true }], state: { _tag: "Pending" },
				})
				yield* touch(task, { state: "waiting", unread: true })
			} else {
				yield* touch(task, { state: "done", unread: true })
			}
		}).pipe(Effect.ensuring(Effect.gen(function* () {
			yield* patch(task, (t) => ({ ...t, running: false }))
			running.delete(task)
			// an answer that came in while the run was wrapping up starts the next one
			if (resume.delete(task)) yield* startRun(task)
		})))

		const startRun = (task: string): Effect.Effect<void> => Effect.gen(function* () {
			if (running.has(task)) {
				resume.add(task)
				return
			}
			running.add(task)
			stopped.delete(task)
			yield* patch(task, (t) => ({ ...t, running: true }))
			yield* Effect.forkDetach(run(task))
		})

		/** Ask mode: answer from what it can read, change nothing. */
		const answerOnly = (task: string, text: string) => Effect.gen(function* () {
			yield* pause(4)
			const runId = nextId("run-")
			yield* append(task, { _tag: "Run", id: runId, at: yield* now, seconds: 9, running: false, receipts: [
				{ id: nextId("r"), kind: "search", text: "Searched your files", detail: "read only" },
			] })
			yield* append(task, { _tag: "Reply", id: nextId("reply-"), at: yield* now, text: `In Ask mode I only read and answer. Here's what I'd do for “${titleFor(text)}”: gather the files it needs, work through them, and hand back one file you can check. Switch to Work and I'll do it.` })
			yield* touch(task, { state: "done", unread: true })
		})

		const create = (text: string, options: StartOptions) => Effect.gen(function* () {
			if (text.trim() === "") return yield* new WorkRefused({ reason: "Say what you want done." })
			const at = yield* now
			const id = nextId("task-")
			const script = scriptFor(text)
			scripts.set(id, script)
			const g = grantsOf(id)
			for (const app of options.without ?? []) g.without.add(app)
			const task: Task = { id, title: titleFor(text), at, state: "planning", unread: false, ...(options.scheduled === undefined ? {} : { scheduled: options.scheduled }) }
			const work = options.mode === "work"
			yield* update((st) => ({
				...st,
				tasks: [task, ...st.tasks],
				details: { ...st.details, [id]: {
					task: id, running: false, active: null, tabs: [], deliverables: [],
					entries: [{ _tag: "Person", id: nextId("msg-"), at, text: text.trim() }],
					progress: work ? script.steps.map((step, i) => ({ id: `p${i}`, label: step.label, status: "not-started" })) : [],
					context: { apps: work ? [...new Set(script.steps.flatMap((s) => s.apps ?? []))].filter((a) => !g.without.has(a)) : [], files: [], ...(work && script.folder !== undefined ? { folder: script.folder } : {}) },
				} },
			}))
			yield* Effect.forkDetach(Effect.gen(function* () {
				yield* pause(4)
				if (!work) return yield* answerOnly(id, text)
				yield* append(id, { _tag: "Plan", id: nextId("plan-"), at: yield* now, text: script.restate })
				yield* startRun(id)
			}))
			return task
		})

		return Work.of({
			overview: live(SubscriptionRef.changes(state).pipe(
				Stream.map((s): Overview => ({ tasks: s.tasks, scheduled: s.scheduled, apps: s.apps, plugins: s.plugins })),
				Stream.changesWith((a, b) => a.tasks === b.tasks && a.scheduled === b.scheduled && a.apps === b.apps),
				Stream.map((o) => ({ ...o, tasks: [...o.tasks].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)) })),
			)),
			task: (task) => live(Stream.unwrap(Effect.gen(function* () {
				const found = (yield* SubscriptionRef.get(state)).details[task]
				if (found === undefined) return yield* new TaskNotFound({ task })
				// the live sample task, or one left mid-run, picks up once someone looks at it
				if ((found.running || task === liveTask) && !running.has(task) && found.progress.some((p) => p.status !== "done") && !found.entries.some((e) => e._tag === "Permission" && e.state === "pending")) {
					yield* startRun(task)
				}
				return SubscriptionRef.changes(state).pipe(Stream.map((st) => st.details[task]!), Stream.changes)
			}))),
			start: (text, options) => roundTrip(create(text, options)),
			send: (task, text) => roundTrip(Effect.gen(function* () {
				if (text.trim() === "") return yield* new WorkRefused({ reason: "Write something first." })
				const queued = running.has(task)
				yield* append(task, { _tag: "Person", id: nextId("msg-"), at: yield* now, text: text.trim() })
				yield* touch(task, {})
				// a stopped task picks up where it stopped
				if (stopped.has(task)) {
					stopped.delete(task)
					yield* Effect.forkDetach(Effect.gen(function* () {
						yield* pause(3)
						yield* append(task, { _tag: "Reply", id: nextId("reply-"), at: yield* now, text: "Picking it up where I stopped." })
						yield* startRun(task)
					}))
					return
				}
				yield* Effect.forkDetach(Effect.gen(function* () {
					// a note sent while it works waits for the current run
					while (running.has(task)) yield* pause(4)
					yield* pause(4)
					yield* append(task, { _tag: "Reply", id: nextId("reply-"), at: yield* now, text: queued ? "Got it. I finished what I was on; tell me if you want the file changed." : "Noted. Tell me what to change in the file and I'll update it." })
				}))
			})),
			answer: (task, entry, choice) => roundTrip(Effect.gen(function* () {
				const detail = (yield* SubscriptionRef.get(state)).details[task]
				const ask = detail?.entries.find((e) => e.id === entry)
				if (ask === undefined || ask._tag !== "Ask") return yield* new WorkRefused({ reason: "This request is gone." })
				if (ask.state._tag !== "Pending") return yield* new WorkRefused({ reason: "This was already answered." })
				const at = yield* now
				yield* patch(task, (t) => ({ ...t, entries: t.entries.map((e) => (e.id === entry && e._tag === "Ask"
					? { ...e, state: { _tag: "Answered", choice, at, actor: { id: "callum", name: "Callum Reid", kind: "person" } } }
					: e)) }))
				const script = scripts.get(task)
				yield* Effect.forkDetach(Effect.gen(function* () {
					yield* pause(4)
					if (choice !== "approve" || script === undefined) {
						yield* append(task, { _tag: "Reply", id: nextId("reply-"), at: yield* now, text: "Okay, I've left it. The file is yours either way." })
						yield* touch(task, { state: "done", unread: false })
						return
					}
					yield* append(task, { _tag: "Run", id: nextId("run-"), at: yield* now, seconds: 6, running: false, receipts: [{ id: nextId("r"), ...script.done.receipt }] })
					yield* append(task, { _tag: "Reply", id: nextId("reply-"), at: yield* now, text: script.done.reply })
					yield* touch(task, { state: "done", unread: false })
				}))
			})),
			grant: (task, entry, allow) => roundTrip(Effect.gen(function* () {
				const detail = (yield* SubscriptionRef.get(state)).details[task]
				const ask = detail?.entries.find((e) => e.id === entry)
				if (ask === undefined || ask._tag !== "Permission") return yield* new WorkRefused({ reason: "This request is gone." })
				if (ask.state !== "pending") return yield* new WorkRefused({ reason: "This was already answered." })
				const g = grantsOf(task)
				for (const app of ask.apps) (allow ? g.allowed : g.denied).add(app)
				yield* patch(task, (t) => ({ ...t, entries: t.entries.map((e) => (e.id === entry && e._tag === "Permission" ? { ...e, state: allow ? "allowed" : "denied" } : e)) }))
				yield* startRun(task)
			})),
			stop: (task) => Effect.gen(function* () {
				if (!running.has(task)) return
				stopped.add(task)
				yield* patch(task, (t) => ({
					...t,
					progress: t.progress.map((p) => (p.status === "in-progress" ? { ...p, status: "not-started" } : p)),
					entries: [...t.entries.map((e) => (e._tag === "Run" && e.running ? { ...e, running: false, current: undefined } : e))],
				}))
				yield* append(task, { _tag: "Reply", id: nextId("reply-"), at: yield* now, text: "Stopped. Say go when you want me to pick it up from here." })
				yield* touch(task, { state: "stopped" })
			}),
			setAccess: (app, value) => roundTrip(Effect.gen(function* () {
				const s = yield* SubscriptionRef.get(state)
				const found = s.apps.find((a) => a.id === app)
				if (found === undefined) return yield* new WorkRefused({ reason: "That app isn't connected." })
				if (!found.connected) return yield* new WorkRefused({ reason: `Connect ${found.name} first.` })
				yield* update((st) => ({ ...st, apps: st.apps.map((a) => (a.id === app ? { ...a, access: value } : a)) }))
			})),
			schedule: (draft, from) => roundTrip(Effect.gen(function* () {
				if (draft.title.trim() === "" || draft.instruction.trim() === "") return yield* new WorkRefused({ reason: "A scheduled task needs a name and what to do." })
				const scheduled: ScheduledTask = { id: nextId("schedule-"), title: draft.title.trim(), instruction: draft.instruction.trim(), schedule: draft.schedule, paused: false }
				yield* update((st) => ({ ...st, scheduled: [scheduled, ...st.scheduled] }))
				if (from !== undefined) {
					yield* append(from, { _tag: "Scheduled", id: nextId("scheduled-"), at: yield* now, schedule: scheduled.id, title: scheduled.title, sentence: scheduleSentence(scheduled.schedule) })
					yield* touch(from, {})
				}
				return scheduled
			})),
			pauseSchedule: (id, paused) => roundTrip(update((s) => ({ ...s, scheduled: s.scheduled.map((t) => (t.id === id ? { ...t, paused } : t)) }))),
			deleteSchedule: (id) => roundTrip(update((s) => ({ ...s, scheduled: s.scheduled.filter((t) => t.id !== id) }))),
			runSchedule: (id) => roundTrip(Effect.gen(function* () {
				const found = (yield* SubscriptionRef.get(state)).scheduled.find((t) => t.id === id)
				if (found === undefined) return yield* new WorkRefused({ reason: "This scheduled task is gone." })
				const at = yield* now
				yield* update((s) => ({ ...s, scheduled: s.scheduled.map((t) => (t.id === id ? { ...t, lastRun: at } : t)) }))
				return yield* create(found.instruction, { mode: "work", scheduled: id })
			})),
			markRead: (task) => patchTask(task, (t) => (t.unread ? { ...t, unread: false } : t)),
			selectTab: (task, tab) => patch(task, (t) => ({ ...t, active: tab })),
			closeTab: (task, tab) => patch(task, (t) => {
				const index = t.tabs.findIndex((x) => x.id === tab)
				const tabs = t.tabs.filter((x) => x.id !== tab)
				return { ...t, tabs, active: t.active !== tab ? t.active : (tabs[Math.min(index, tabs.length - 1)]?.id ?? null) }
			}),
			download: (deliverable) => roundTrip(Effect.gen(function* () {
				const s = yield* SubscriptionRef.get(state)
				const found = Object.values(s.details).flatMap((d) => d.deliverables).find((d) => d.id === deliverable)
				if (found === undefined) return yield* new WorkRefused({ reason: "This file is gone." })
				if (found.generating === true) return yield* new WorkRefused({ reason: "The file is still being made." })
				return exportOf(found)
			})),
		})
	}))
}

const wantsFixture = (): "worst" | "empty" | undefined => {
	if (!import.meta.env.DEV || typeof location === "undefined") return undefined
	const fixture = new URLSearchParams(location.search).get("fixture")
	return fixture === "worst" || fixture === "empty" ? fixture : undefined
}

/** The implementation the app runs. Swap in your backend's Layer here. */
export const WorkLive = Work.sample
