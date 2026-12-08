import { Schema } from "effect"
import { ApprovalChoice, ApprovalField, ApprovalState } from "../../../domain/Approval.ts"
import { DeliverableContent } from "../../../domain/Deliverable.ts"
import { ScheduledTask } from "../../../domain/Schedule.ts"

// Work's nouns. You hand over an outcome as a task. The agent restates it and plans it (its
// progress), works through the plan in your apps (connectors) and its browser, leaving a receipt for
// each thing it did, asks before anything with outside impact, and hands back deliverables: real
// files you open in a viewer. A task can be made recurring as a scheduled task.

export const TaskState = /* @__PURE__ */ Schema.Literals(["planning", "working", "waiting", "done", "stopped"])
export type TaskState = typeof TaskState.Type

export const Task = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	title: Schema.String,
	/** ISO 8601: its last activity */
	at: Schema.String,
	state: TaskState,
	unread: Schema.Boolean,
	/** the scheduled task that started it */
	scheduled: Schema.optional(Schema.String),
})
export type Task = typeof Task.Type

export const AppAccess = /* @__PURE__ */ Schema.Literals(["always", "ask", "never"])
export type AppAccess = typeof AppAccess.Type

export const MarkTone = /* @__PURE__ */ Schema.Literals(["gray", "red", "orange", "yellow", "green", "blue", "indigo", "purple"])

/** One of your apps the agent can work in: a connector. */
export const App = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	mark: Schema.Struct({ letter: Schema.String, tone: MarkTone }),
	/** what the agent does there: "Read, draft and send email" */
	description: Schema.String,
	access: AppAccess,
	connected: Schema.Boolean,
	/** "full": it acts there; "view": it only reads */
	scope: Schema.Literals(["full", "view"]),
	/** a reach to say out loud when it asks: "Can send email as you" */
	warning: Schema.optional(Schema.String),
})
export type App = typeof App.Type

export const Plugin = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	commands: Schema.Array(Schema.Struct({ name: Schema.String, description: Schema.String, prompt: Schema.String })),
})
export type Plugin = typeof Plugin.Type

export const ProgressItem = /* @__PURE__ */ Schema.Struct({ id: Schema.String, label: Schema.String, status: Schema.Literals(["not-started", "in-progress", "done"]) })
export type ProgressItem = typeof ProgressItem.Type

export const ReceiptKind = /* @__PURE__ */ Schema.Literals(["browser", "computer", "file", "connector", "search", "sheet", "document", "slides", "mail", "think"])

/** One thing the agent did, in the past tense. */
export const Receipt = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	kind: ReceiptKind,
	text: Schema.String,
	detail: Schema.optional(Schema.String),
	/** what it did inside a page: "Click", "Navigate to URL" */
	actions: Schema.optional(Schema.Array(Schema.String)),
	/** skipped, and why */
	problem: Schema.optional(Schema.String),
})
export type Receipt = typeof Receipt.Type

/** A page the agent's browser shows, drawn from data. */
export const Page = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Folder", {
		path: Schema.String,
		files: Schema.Array(Schema.Struct({ name: Schema.String, modified: Schema.String, by: Schema.String, open: Schema.optional(Schema.Boolean) })),
	}),
	Schema.TaggedStruct("Pricing", {
		vendor: Schema.String,
		tagline: Schema.String,
		tone: MarkTone,
		plans: Schema.Array(Schema.Struct({ name: Schema.String, price: Schema.String, unit: Schema.String, features: Schema.Array(Schema.String), popular: Schema.optional(Schema.Boolean) })),
	}),
	Schema.TaggedStruct("Channel", {
		channel: Schema.String,
		messages: Schema.Array(Schema.Struct({ id: Schema.String, who: Schema.String, at: Schema.String, text: Schema.String, lit: Schema.optional(Schema.Boolean) })),
	}),
	Schema.TaggedStruct("Ledger", {
		title: Schema.String,
		rows: Schema.Array(Schema.Struct({ id: Schema.String, date: Schema.String, text: Schema.String, amount: Schema.String, lit: Schema.optional(Schema.Boolean) })),
	}),
	Schema.TaggedStruct("Note", { title: Schema.String, lines: Schema.Array(Schema.String) }),
])
export type Page = typeof Page.Type

export const Tab = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	title: Schema.String,
	url: Schema.String,
	mark: Schema.Struct({ letter: Schema.String, tone: MarkTone }),
	page: Page,
})
export type Tab = typeof Tab.Type

/** A file the task made. */
export const Deliverable = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** with its extension: "Halden-Account-Plan.pptx" */
	name: Schema.String,
	content: DeliverableContent,
	/** pages the agent added or changed, from 0 */
	changed: Schema.optional(Schema.Array(Schema.Number)),
	/** still being made */
	generating: Schema.optional(Schema.Boolean),
})
export type Deliverable = typeof Deliverable.Type

export const Entry = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Person", { id: Schema.String, at: Schema.String, text: Schema.String, command: Schema.optional(Schema.String) }),
	/** the job said back in one sentence; the plan itself is the task's progress */
	Schema.TaggedStruct("Plan", { id: Schema.String, at: Schema.String, text: Schema.String }),
	/** a stretch of work, folded into "Worked for 2m 30s" */
	Schema.TaggedStruct("Run", {
		id: Schema.String, at: Schema.String, seconds: Schema.Number, running: Schema.Boolean,
		receipts: Schema.Array(Receipt), current: Schema.optional(Schema.String),
	}),
	Schema.TaggedStruct("Reply", { id: Schema.String, at: Schema.String, text: Schema.String }),
	Schema.TaggedStruct("Output", { id: Schema.String, at: Schema.String, deliverable: Schema.String }),
	/** the task reached apps set to Ask first */
	Schema.TaggedStruct("Permission", {
		id: Schema.String, at: Schema.String, apps: Schema.Array(Schema.String), state: Schema.Literals(["pending", "allowed", "denied"]),
	}),
	/** an action with outside impact, waiting for your OK */
	Schema.TaggedStruct("Ask", {
		id: Schema.String, at: Schema.String, title: Schema.String, tool: Schema.optional(Schema.String),
		fields: Schema.Array(ApprovalField), choices: Schema.Array(ApprovalChoice), state: ApprovalState,
	}),
	Schema.TaggedStruct("Scheduled", { id: Schema.String, at: Schema.String, schedule: Schema.String, title: Schema.String, sentence: Schema.String }),
])
export type Entry = typeof Entry.Type

/** Everything live about one task: its conversation, plan, browser, files and context. */
export const TaskDetail = /* @__PURE__ */ Schema.Struct({
	task: Schema.String,
	entries: Schema.Array(Entry),
	progress: Schema.Array(ProgressItem),
	tabs: Schema.Array(Tab),
	active: Schema.NullOr(Schema.String),
	deliverables: Schema.Array(Deliverable),
	context: Schema.Struct({
		/** the apps it uses, by id */
		apps: Schema.Array(Schema.String),
		folder: Schema.optional(Schema.String),
		files: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String })),
	}),
	running: Schema.Boolean,
})
export type TaskDetail = typeof TaskDetail.Type

/** The workspace at a glance: tasks newest first, scheduled tasks, your apps and plugins. */
export const Overview = /* @__PURE__ */ Schema.Struct({
	tasks: Schema.Array(Task),
	scheduled: Schema.Array(ScheduledTask),
	apps: Schema.Array(App),
	plugins: Schema.Array(Plugin),
})
export type Overview = typeof Overview.Type

/** How a task takes what you write: Work does it in your apps; Ask only answers. */
export const WorkMode = /* @__PURE__ */ Schema.Literals(["work", "ask"])
export type WorkMode = typeof WorkMode.Type

export const workModes = [
	{ id: "work", label: "Work", description: "Does the task in your apps and hands back a file" },
	{ id: "ask", label: "Ask", description: "Answers from what it can read; changes nothing" },
] as const

/** What a task starts from: the text after a command, or the command's own prompt when that's all there is. */
export const startText = (text: string, command: string | undefined, plugins: ReadonlyArray<Plugin>) => {
	if (command === undefined) return text
	const rest = text.replace(new RegExp(`^/${command}\\s*`, "u"), "").trim()
	if (rest !== "") return rest
	return plugins.flatMap((p) => p.commands).find((c) => c.name === command)?.prompt ?? text
}

/** A file to save: what Download hands the browser. */
export const Download = /* @__PURE__ */ Schema.Struct({ name: Schema.String, type: Schema.String, text: Schema.String })
export type Download = typeof Download.Type

export class TaskNotFound extends Schema.TaggedError<TaskNotFound>()("TaskNotFound", { task: Schema.String }) {}
/** The backend refused a change: `reason` is the sentence to show. */
export class WorkRefused extends Schema.TaggedError<WorkRefused>()("WorkRefused", { reason: Schema.String }) {}

export const me = { id: "callum", name: "Callum Reid", kind: "person" } as const
export const agentName = "Work"
