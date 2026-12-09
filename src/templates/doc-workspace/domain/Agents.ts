import { Schema } from "effect"
import { formatTime } from "../../../domain/Time.ts"
import type { AgentEditorProps } from "../../../AgentEditor.core.ts"
import type { ApprovalProps } from "../../../Approval.core.ts"
import type { Outcome } from "../../../domain/Outcome.ts"
import type { RunSummary } from "../../../domain/Run.ts"

// Custom agents: agents a person sets up to do a job in the workspace on their own: when asked, on a
// schedule, or when a page is added under a page they watch. Each opens only the pages its owner
// shares with it, at view, comment or edit, and anything it would write waits on its run for the
// owner's Allow or Deny. A change makes a new version; a run keeps the version it started with.

export const AgentTrigger = /* @__PURE__ */ Schema.Literals(["manual", "schedule", "page_added"])
export type AgentTrigger = typeof AgentTrigger.Type

export const AgentLevel = /* @__PURE__ */ Schema.Literals(["view", "comment", "edit"])
export type AgentLevel = typeof AgentLevel.Type

export const CustomAgent = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	instructions: Schema.String,
	trigger: AgentTrigger,
	/** a schedule's interval in minutes: one of `everyChoices` */
	every: Schema.Number,
	/** the page a page trigger watches */
	watch: Schema.String,
	/** when its schedule was set, ISO: the first run comes one interval later */
	since: Schema.optional(Schema.String),
	/** counts from 0; each change adds one */
	version: Schema.Number,
	paused: Schema.Boolean,
	/** the pages it may open, and how far */
	pages: Schema.Array(Schema.Struct({ page: Schema.String, level: AgentLevel })),
})
export type CustomAgent = typeof CustomAgent.Type

export const RunStage = /* @__PURE__ */ Schema.Literals(["running", "waiting", "done", "failed", "stopped"])
export type RunStage = typeof RunStage.Type

export const AgentRun = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	agent: Schema.String,
	version: Schema.Number,
	/** now: a person ran it; schedule; page: a page was added under the watched one */
	cause: Schema.Literals(["now", "schedule", "page"]),
	/** the page the run is about, for a page trigger or a write */
	page: Schema.String,
	stage: RunStage,
	at: Schema.String,
	/** how it ended, in a sentence */
	note: Schema.String,
	/** a write waiting for the owner's answer */
	waiting: Schema.optional(Schema.Struct({ tool: Schema.String, title: Schema.String, detail: Schema.String })),
})
export type AgentRun = typeof AgentRun.Type

export const AgentChange = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Create", { name: Schema.String, instructions: Schema.String }),
	Schema.TaggedStruct("Setup", {
		id: Schema.String,
		name: Schema.optional(Schema.String),
		instructions: Schema.optional(Schema.String),
		trigger: Schema.optional(AgentTrigger),
		every: Schema.optional(Schema.Number),
		watch: Schema.optional(Schema.String),
	}),
	/** level "none" closes the page to it */
	Schema.TaggedStruct("Share", { id: Schema.String, page: Schema.String, level: Schema.Literals(["view", "comment", "edit", "none"]) }),
	Schema.TaggedStruct("Pause", { id: Schema.String, paused: Schema.Boolean }),
	Schema.TaggedStruct("Delete", { id: Schema.String }),
	Schema.TaggedStruct("Run", { id: Schema.String }),
	Schema.TaggedStruct("Answer", { run: Schema.String, allow: Schema.Boolean }),
	Schema.TaggedStruct("Stop", { run: Schema.String }),
])
export type AgentChange = typeof AgentChange.Type

export const AgentsState = /* @__PURE__ */ Schema.Struct({ agents: Schema.Array(CustomAgent), runs: Schema.Array(AgentRun) })
export type AgentsState = typeof AgentsState.Type

/** A schedule's intervals, in minutes. */
export const everyChoices: ReadonlyArray<{ readonly value: number; readonly label: string }> = [
	{ value: 15, label: "Every 15 minutes" },
	{ value: 60, label: "Every hour" },
	{ value: 1440, label: "Every day" },
	{ value: 10080, label: "Every week" },
]

export const triggerChoices: ReadonlyArray<{ readonly value: AgentTrigger; readonly label: string; readonly description: string }> = [
	{ value: "manual", label: "When you run it", description: "Only Run now starts it." },
	{ value: "schedule", label: "On a schedule", description: "It runs on its own, every interval." },
	{ value: "page_added", label: "When a page is added", description: "It runs on each new page under the page it watches." },
]

export const levelChoices: ReadonlyArray<{ readonly value: AgentLevel; readonly label: string }> = [
	{ value: "view", label: "Can view" },
	{ value: "comment", label: "Can comment" },
	{ value: "edit", label: "Can edit" },
]

export const levelLabel = (level: string) => levelChoices.find((l) => l.value === level)?.label ?? level

/** When it runs, in words: "Every day", "When a page is added under Requests". */
export const whenOf = (agent: CustomAgent, titleOf: (page: string) => string) =>
	agent.trigger === "schedule"
		? (everyChoices.find((e) => e.value === agent.every)?.label ?? `Every ${agent.every} minutes`)
		: agent.trigger === "page_added"
			? `When a page is added under ${titleOf(agent.watch) || "a page"}`
			: "When you run it"

/** When a scheduled agent runs next, for its row: "Next at 2:35 PM" within the day, "Next on Dec 5" for a daily or weekly one. */
export const nextLabel = (agent: CustomAgent, runs: ReadonlyArray<AgentRun>, timeZone?: string): string | undefined => {
	const next = nextRunAt(agent, runs)
	if (next === undefined) return undefined
	return agent.every < 1440
		? `Next at ${formatTime(next, { timeZone }, { hour: "numeric", minute: "2-digit" })}`
		: `Next on ${formatTime(next, { timeZone }, { month: "short", day: "numeric" })}`
}

/** Why it can't be saved, or undefined. */
export const setupProblem = (agent: Pick<CustomAgent, "name" | "instructions" | "trigger" | "every" | "watch">): string | undefined =>
	agent.name.trim() === ""
		? "Give the agent a name."
		: agent.name.length > 80
			? "Keep the name under 80 characters."
			: agent.instructions.length > 8000
				? "Keep the instructions under 8,000 characters."
				: agent.trigger === "schedule" && !everyChoices.some((e) => e.value === agent.every)
					? "Pick how often it runs."
					: agent.trigger === "page_added" && agent.watch === ""
						? "Pick the page it watches."
						: undefined

export const live = (stage: RunStage) => stage === "running" || stage === "waiting"

const causeWords = { now: "Run now", schedule: "Schedule", page: "New page" } as const
export const causeOf = (run: AgentRun) => causeWords[run.cause]

/**
 * The agents and runs after `change` by the owner, or why it's refused. `fresh` names a new agent
 * or run, `at` stamps a new run, and `titleOf` names the page a write would touch. A run reads what it may and, when it may edit a page,
 * asks before writing to it; without an edit page it finishes at once.
 */
export const applyAgentChange = (
	state: AgentsState,
	change: AgentChange,
	ctx: { readonly fresh: string; readonly at: string; readonly titleOf: (page: string) => string },
): AgentsState | string => {
	const put = (next: CustomAgent) => ({ ...state, agents: state.agents.map((a) => (a.id === next.id ? next : a)) })
	const putRun = (next: AgentRun) => ({ ...state, runs: state.runs.map((r) => (r.id === next.id ? next : r)) })
	if (change._tag === "Answer" || change._tag === "Stop") {
		const run = state.runs.find((r) => r.id === change.run)
		if (run === undefined) return "That run isn’t here any more."
		if (!live(run.stage)) return "That run already ended."
		if (change._tag === "Stop") return putRun({ ...run, stage: "stopped", note: "You stopped it." })
		if (run.waiting === undefined) return "Nothing is waiting on you."
		const { waiting: _waiting, ...rest } = run
		const page = ctx.titleOf(run.page) || "the page"
		return putRun({ ...rest, stage: "done", note: change.allow ? `Wrote to ${page}.` : `You denied the edit to ${page}, so it changed nothing.` })
	}
	if (change._tag === "Create") {
		const name = change.name.trim()
		const problem = setupProblem({ name, instructions: change.instructions, trigger: "manual", every: 0, watch: "" })
		if (problem !== undefined) return problem
		return { ...state, agents: [{ id: ctx.fresh, name, instructions: change.instructions, trigger: "manual", every: 0, watch: "", version: 0, paused: false, pages: [] }, ...state.agents] }
	}
	const agent = state.agents.find((a) => a.id === change.id)
	if (agent === undefined) return "That agent was deleted."
	switch (change._tag) {
		case "Setup": {
			const trigger = change.trigger ?? agent.trigger
			const next: CustomAgent = {
				...agent,
				name: change.name?.trim() ?? agent.name,
				instructions: change.instructions ?? agent.instructions,
				trigger,
				// a schedule starts daily and a page trigger on the first page it can open, until picked
				every: change.every ?? (trigger === "schedule" && agent.every === 0 ? 1440 : agent.every),
				...(trigger === "schedule" && (agent.trigger !== "schedule" || (change.every !== undefined && change.every !== agent.every)) ? { since: ctx.at } : {}),
				watch: change.watch ?? (trigger === "page_added" && agent.watch === "" ? (agent.pages[0]?.page ?? "") : agent.watch),
				version: agent.version + 1,
			}
			return setupProblem(next) ?? put(next)
		}
		case "Share": {
			const pages = change.level === "none"
				? agent.pages.filter((p) => p.page !== change.page)
				: agent.pages.some((p) => p.page === change.page)
					? agent.pages.map((p) => (p.page === change.page ? { page: p.page, level: change.level as AgentLevel } : p))
					: [...agent.pages, { page: change.page, level: change.level }]
			return put({ ...agent, pages })
		}
		case "Pause":
			return put({ ...agent, paused: change.paused })
		case "Delete":
			return { agents: state.agents.filter((a) => a.id !== agent.id), runs: state.runs.map((r) => (r.agent === agent.id && live(r.stage) ? { ...r, stage: "stopped" as const, note: "The agent was deleted." } : r)) }
		case "Run": {
			if (agent.paused) return "Resume it first: a paused agent doesn’t run."
			if (agent.pages.length === 0) return "Share a page with it first: it opens only pages you share."
			if (state.runs.some((r) => r.agent === agent.id && live(r.stage))) return "It’s already running."
			return { ...state, runs: [runOf(agent, "now", ctx), ...state.runs] }
		}
	}
}

/** A run over every page it can open: it asks before writing to its first edit page; without one it ends at once. */
const runOf = (agent: CustomAgent, cause: "now" | "schedule", ctx: { readonly fresh: string; readonly at: string; readonly titleOf: (page: string) => string }): AgentRun => {
	const edit = agent.pages.find((p) => p.level === "edit")
	const read = agent.pages.length
	const base = { id: ctx.fresh, agent: agent.id, version: agent.version, cause, at: ctx.at }
	return edit === undefined
		? { ...base, page: "", stage: "done", note: `Read ${read === 1 ? "1 page" : `${read} pages`}. It can’t edit any, so it changed nothing.` }
		: {
				...base,
				page: edit.page,
				stage: "waiting",
				note: "Waiting for your answer.",
				waiting: { tool: "pages.update", title: `Edit ${ctx.titleOf(edit.page) || "a page"}`, detail: `Adds a summary of this week’s changes to the top of ${ctx.titleOf(edit.page) || "the page"}.` },
			}
}

/** When a scheduled agent next runs, ISO: one interval after its last run, or after its schedule was set. */
export const nextRunAt = (agent: CustomAgent, runs: ReadonlyArray<AgentRun>): string | undefined => {
	if (agent.trigger !== "schedule" || agent.paused || agent.every <= 0) return undefined
	const last = runs.filter((r) => r.agent === agent.id).reduce<string | undefined>((latest, r) => (latest === undefined || r.at > latest ? r.at : latest), agent.since)
	if (last === undefined) return undefined
	return new Date(Date.parse(last) + agent.every * 60_000).toISOString()
}

/**
 * The runs schedules owe by `now`: each scheduled agent that came due starts one run, dated when it
 * came due. One a time, however long it was away: a missed week doesn't pile up seven daily runs.
 */
export const runSchedules = (state: AgentsState, now: string, ctx: { readonly fresh: () => string; readonly titleOf: (page: string) => string }): AgentsState => {
	const started = state.agents.flatMap((agent) => {
		const due = nextRunAt(agent, state.runs)
		if (due === undefined || due > now || agent.pages.length === 0 || state.runs.some((r) => r.agent === agent.id && live(r.stage))) return []
		return [runOf(agent, "schedule", { fresh: ctx.fresh(), at: due, titleOf: ctx.titleOf })]
	})
	return started.length === 0 ? state : { ...state, runs: [...started, ...state.runs].sort((a, b) => b.at.localeCompare(a.at)) }
}

/**
 * The runs a new page starts: each agent watching a page above it. It acts as far as the watched
 * page is shared with it: an edit waits for the owner, a comment is left at once, a view only reads;
 * a watched page it can't open fails the run.
 */
export const runPageAdded = (
	state: AgentsState,
	page: { readonly id: string; readonly title: string; readonly above: ReadonlyArray<string> },
	ctx: { readonly fresh: () => string; readonly at: string },
): AgentsState => {
	const title = page.title || "the new page"
	const started = state.agents.flatMap((agent): ReadonlyArray<AgentRun> => {
		if (agent.trigger !== "page_added" || agent.paused || !page.above.includes(agent.watch)) return []
		if (state.runs.some((r) => r.agent === agent.id && live(r.stage))) return []
		const base = { id: ctx.fresh(), agent: agent.id, version: agent.version, cause: "page" as const, page: page.id, at: ctx.at }
		const level = agent.pages.filter((p) => p.page === page.id || page.above.includes(p.page)).map((p) => p.level)
		if (level.length === 0) return [{ ...base, stage: "failed", note: "Couldn’t open the new page: it wasn’t shared with the agent." }]
		if (level.includes("edit")) {
			return [{ ...base, stage: "waiting", note: "Waiting for your answer.", waiting: { tool: "pages.update", title: `Edit ${title}`, detail: `Adds what’s missing to ${title}, as its instructions say.` } }]
		}
		if (level.includes("comment")) return [{ ...base, stage: "done", note: `Commented on ${title}.` }]
		return [{ ...base, stage: "done", note: `Read ${title}. It can only view, so it changed nothing.` }]
	})
	return started.length === 0 ? state : { ...state, runs: [...started, ...state.runs] }
}

/** A run as the kit's run history lists it. */
export const runSummary = (run: AgentRun, titleOf: (page: string) => string): RunSummary => ({
	id: run.id,
	title: run.page === "" ? causeOf(run) : `${causeOf(run)}: ${titleOf(run.page) || "a page"}`,
	status: run.stage === "done" ? "succeeded" : run.stage,
	...(run.stage === "waiting" ? { statusLabel: "Needs you" } : {}),
	reason: run.note,
	trigger: causeOf(run),
	startedAt: run.at,
	version: `v${run.version + 1}`,
	sideEffects: true,
	can: live(run.stage) ? ["stop"] : [],
})

/** The write a run waits on, as the kit's approval asks it. */
export const runApproval = (run: AgentRun, agent: CustomAgent): ApprovalProps | null =>
	run.waiting === undefined ? null : {
		id: run.id,
		title: run.waiting.title,
		tool: run.waiting.tool,
		digest: `${run.id}:${run.waiting.tool}`,
		actor: { id: agent.id, name: agent.name, kind: "agent" },
		fields: [{ label: "What it would do", value: run.waiting.detail, kind: "long" }],
		choices: [
			{ id: "deny", label: "Deny", answered: "Denied", dismiss: true },
			{ id: "allow", label: "Allow", answered: "Allowed", primary: true },
		],
		can: ["answer"],
		state: { _tag: "Pending" },
	}

/** The agent as the kit's settings form shows it: what starts it, and the pages it may open. */
export const agentEditorProps = (
	agent: CustomAgent,
	pages: ReadonlyArray<{ readonly id: string; readonly title: string }>,
	outcome: Outcome | null,
): AgentEditorProps => {
	const titleOf = (page: string) => pages.find((p) => p.id === page)?.title ?? "Untitled"
	const watchable = agent.pages.length > 0 ? agent.pages.map((p) => ({ id: p.page, title: titleOf(p.page) })) : pages
	return {
		id: agent.id,
		name: agent.name,
		instructions: { value: agent.instructions, hint: "The job, as you'd tell a teammate.", placeholder: "Every week, summarize what changed in the pages you can open.", maxLength: 8000 },
		choices: [
			{ id: "trigger", label: "When it runs", value: agent.trigger, options: triggerChoices.map((t) => ({ value: t.value, label: t.label, description: t.description })) },
			...(agent.trigger === "schedule" ? [{ id: "every", label: "How often", value: String(agent.every), options: everyChoices.map((e) => ({ value: String(e.value), label: e.label })) }] : []),
			...(agent.trigger === "page_added" ? [{ id: "watch", label: "Watches", hint: "It runs on each page added under this one.", value: agent.watch, options: watchable.map((p) => ({ value: p.id, label: p.title })) }] : []),
		],
		knowledge: {
			label: "Pages it can open",
			hint: "It opens only these, as its own member of the workspace. Anything it would write waits for your answer.",
			items: agent.pages.map((p) => ({ id: p.page, label: titleOf(p.page), detail: levelLabel(p.level) })),
			addLabel: "Share a page",
		},
		version: { state: "published", label: `v${agent.version + 1}`, note: "Runs keep the version they started with." },
		can: ["edit", "delete"],
		deletion: { consequences: "Every page it held is closed to it, and a run in progress stops." },
		outcome,
	}
}
