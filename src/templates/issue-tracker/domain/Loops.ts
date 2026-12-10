import { Schema } from "effect"
import type { AgentEditorProps } from "../../../AgentEditor.core.ts"
import type { Outcome } from "../../../domain/Outcome.ts"
import type { RunSummary } from "../../../domain/Run.ts"
import type { Item } from "../../../domain/Record.ts"
import { labelOptions, priorityOptions } from "./Issue.ts"
import { personName, teams } from "./Workspace.ts"

// Loops: an agent that works on its own in the tracker. A loop has instructions and starts on a
// schedule, when an issue starts to match its conditions, when a project is created or when a cycle
// starts or ends. It acts as its owner inside one team or the whole workspace, reaching only what that
// person can. Each edit publishes the next version; a run keeps the version it started with. A failed
// run can run again. Each run draws on its owner's AI credits; refused, the run fails and says why.
// No host: the page and the phone screen draw these.

export const LoopTrigger = /* @__PURE__ */ Schema.Literals(["schedule", "issue", "project", "cycle"])
export type LoopTrigger = typeof LoopTrigger.Type

export const Loop = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	instructions: Schema.String,
	owner: Schema.String,
	/** a team's id, or "workspace": where it acts */
	scope: Schema.String,
	trigger: LoopTrigger,
	/** schedule: hours between runs */
	every: Schema.Number,
	/** issue: what an issue has to be for the loop to start on it; "any" is no condition */
	priority: Schema.String,
	label: Schema.String,
	/** it may change issues other than the one that started it */
	outside: Schema.Boolean,
	/** it may search and read the connected repositories' code */
	code: Schema.Boolean,
	paused: Schema.Boolean,
	/** the published version, from 1 */
	version: Schema.Number,
})
export type Loop = typeof Loop.Type

export const LoopRun = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	loop: Schema.String,
	version: Schema.Number,
	status: Schema.Literals(["running", "succeeded", "failed"]),
	/** what started it: "Schedule", "Run now", "WEB-12 matched" */
	cause: Schema.String,
	/** the issue it ran on, when an issue started it */
	issue: Schema.optional(Schema.String),
	/** what it did, or why it failed */
	note: Schema.String,
	/** ISO 8601 */
	at: Schema.String,
})
export type LoopRun = typeof LoopRun.Type

export const Loops = /* @__PURE__ */ Schema.Struct({ loops: Schema.Array(Loop), runs: Schema.Array(LoopRun) })
export type Loops = typeof Loops.Type

/** What a person can do to a loop; the service answers each, or refuses with a sentence. */
export const LoopChange = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Create", { name: Schema.String, instructions: Schema.String }),
	Schema.TaggedStruct("Save", { id: Schema.String, name: Schema.optional(Schema.String), instructions: Schema.optional(Schema.String) }),
	Schema.TaggedStruct("Choose", { id: Schema.String, choice: Schema.String, value: Schema.String }),
	Schema.TaggedStruct("Allow", { id: Schema.String, tool: Schema.Literals(["outside", "code"]), on: Schema.Boolean }),
	Schema.TaggedStruct("Pause", { id: Schema.String, paused: Schema.Boolean }),
	Schema.TaggedStruct("Run", { id: Schema.String }),
	Schema.TaggedStruct("Retry", { run: Schema.String }),
	Schema.TaggedStruct("Delete", { id: Schema.String }),
])
export type LoopChange = typeof LoopChange.Type

const ANY = "any"

export const triggerChoices: ReadonlyArray<{ readonly value: LoopTrigger; readonly label: string; readonly description?: string }> = [
	{ value: "schedule", label: "On a schedule" },
	{ value: "issue", label: "When an issue starts to match", description: "Once per issue, the moment it matches." },
	{ value: "project", label: "When a project is created" },
	{ value: "cycle", label: "When a cycle starts or ends" },
]
export const everyChoices = [
	{ value: 1, label: "Every hour" },
	{ value: 6, label: "Every 6 hours" },
	{ value: 24, label: "Every day" },
	{ value: 168, label: "Every week" },
] as const

const labelOf = (options: ReadonlyArray<{ readonly value: string; readonly label: string }>, value: string) => options.find((o) => o.value === value)?.label ?? value
const scopeName = (scope: string) => (scope === "workspace" ? "the workspace" : teams.find((t) => t.id === scope)?.name ?? scope)

/** What starts the loop, in words: "Every day", "When an issue is Urgent with Bug". */
export const triggerText = (loop: Loop): string => {
	switch (loop.trigger) {
		case "schedule": return everyChoices.find((e) => e.value === loop.every)?.label ?? `Every ${loop.every} hours`
		case "project": return "When a project is created"
		case "cycle": return "When a cycle starts or ends"
		case "issue": {
			const parts = [loop.priority === ANY ? null : `is ${labelOf(priorityOptions, loop.priority)}`, loop.label === ANY ? null : `has ${labelOf(labelOptions, loop.label)}`].filter((p) => p !== null)
			return parts.length === 0 ? "When an issue is created" : `When an issue ${parts.join(" and ")}`
		}
	}
}

/** Whether an issue meets the loop's conditions. */
export const matches = (loop: Loop, issue: Item): boolean =>
	(loop.scope === "workspace" || issue.values["team"] === loop.scope)
	&& (loop.priority === ANY || issue.values["priority"] === loop.priority)
	&& (loop.label === ANY || (Array.isArray(issue.values["labels"]) && issue.values["labels"].includes(loop.label)))

/** Whether an edit made the issue match: it matches now and didn't before (or is new). */
export const startsMatching = (loop: Loop, issue: Item, before: Item | null): boolean =>
	loop.trigger === "issue" && !loop.paused && matches(loop, issue) && (before === null || !matches(loop, before))

/** What the issue page shows of loops: what ran on the issue, newest first, and the loops watching it. */
export const IssueLoops = /* @__PURE__ */ Schema.Struct({
	runs: Schema.Array(Schema.Struct({ run: LoopRun, name: Schema.String })),
	watching: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String, when: Schema.String })),
})
export type IssueLoops = typeof IssueLoops.Type

/** The loops on one issue: its runs, and the issue loops whose conditions it meets. */
export const issueLoops = (book: Loops, issue: Item): IssueLoops => ({
	runs: book.runs.filter((r) => r.issue === issue.id).map((run) => ({ run, name: book.loops.find((l) => l.id === run.loop)?.name ?? "A deleted loop" })),
	watching: book.loops.filter((l) => l.trigger === "issue" && !l.paused && matches(l, issue)).map((l) => ({ id: l.id, name: l.name, when: triggerText(l) })),
})

/** Why a new loop can't be made, or null. */
export const loopProblem = (name: string, instructions: string): string | null =>
	name.trim() === "" ? "Give the loop a name." : instructions.trim() === "" ? "Say what the loop does, as you'd tell a teammate." : null

/** A run as the kit's run history lists it; a failed one can run again. */
export const runSummary = (run: LoopRun): RunSummary => ({
	id: run.id,
	title: run.cause,
	status: run.status,
	reason: run.note,
	trigger: run.cause,
	startedAt: run.at,
	version: `v${run.version}`,
	sideEffects: true,
	can: run.status === "failed" ? ["replay"] : [],
})

/** The loop as the kit's settings form shows it: what starts it, where it acts and what it may touch. */
export const loopEditorProps = (loop: Loop, outcome: Outcome | null): AgentEditorProps => ({
	id: loop.id,
	name: loop.name,
	instructions: { value: loop.instructions, hint: "The job, as you'd tell a teammate.", placeholder: "Every Monday, find issues in triage older than a week and suggest an owner for each.", maxLength: 8000 },
	choices: [
		{ id: "trigger", label: "When it runs", value: loop.trigger, options: triggerChoices.map((t) => ({ value: t.value, label: t.label, ...(t.description === undefined ? {} : { description: t.description }) })) },
		...(loop.trigger === "schedule" ? [{ id: "every", label: "How often", value: String(loop.every), options: everyChoices.map((e) => ({ value: String(e.value), label: e.label })) }] : []),
		...(loop.trigger === "issue" ? [
			{ id: "priority", label: "Priority is", value: loop.priority, options: [{ value: ANY, label: "Any" }, ...priorityOptions.map((o) => ({ value: o.value, label: o.label }))] },
			{ id: "label", label: "Has label", value: loop.label, options: [{ value: ANY, label: "Any" }, ...labelOptions.map((o) => ({ value: o.value, label: o.label }))] },
		] : []),
		{ id: "scope", label: "Acts in", hint: `As ${personName(loop.owner)}, reaching only what they can.`, value: loop.scope, options: [{ value: "workspace", label: "The whole workspace" }, ...teams.map((t) => ({ value: t.id, label: t.name }))] },
	],
	tools: {
		label: "What it may do",
		items: [
			{ id: "outside", label: "Change other issues", description: "Beyond the one that started it.", on: loop.outside },
			{ id: "code", label: "Read the code", description: "Search and read the connected repositories.", on: loop.code },
		],
	},
	version: { state: "published", label: `v${loop.version}`, note: "Each save publishes the next version. Runs keep the version they started with." },
	can: ["edit", "delete"],
	deletion: { consequences: `Its runs stay in the history; nothing starts it again in ${scopeName(loop.scope)}.` },
	outcome,
})

/** A choice from the settings form, applied to the loop; null when the value isn't one it offers. */
export const chooseOn = (loop: Loop, choice: string, value: string): Loop | null => {
	switch (choice) {
		case "trigger": return Schema.is(LoopTrigger)(value) ? { ...loop, trigger: value } : null
		case "every": return everyChoices.some((e) => String(e.value) === value) ? { ...loop, every: Number(value) } : null
		case "priority": return value === ANY || priorityOptions.some((o) => o.value === value) ? { ...loop, priority: value } : null
		case "label": return value === ANY || labelOptions.some((o) => o.value === value) ? { ...loop, label: value } : null
		case "scope": return value === "workspace" || teams.some((t) => t.id === value) ? { ...loop, scope: value } : null
		default: return null
	}
}

export const blankLoop = (id: string, owner: string, name: string, instructions: string): Loop =>
	({ id, name: name.trim(), instructions: instructions.trim(), owner, scope: "workspace", trigger: "schedule", every: 24, priority: ANY, label: ANY, outside: false, code: false, paused: false, version: 1 })
