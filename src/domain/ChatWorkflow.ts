import { Schema } from "effect"

// Workflows in a team chat: a trigger starts one, and its steps run in order. A step posts a
// message, asks the person who started it to fill out a form, calls a connected app, or asks the
// AI. Each step's output is a variable later steps use as `{{name}}`: the trigger gives
// `trigger.person` and `trigger.conversation` (a reaction also `trigger.emoji` and `trigger.message`), a form adds its fields by name, an app or AI step
// adds what it's named (`as`). A run waits while a form is out, and the person may skip it, which
// cancels the run.

export const WorkflowTrigger = /* @__PURE__ */ Schema.Literals(["shortcut", "joined", "reaction", "schedule", "app"])
export type WorkflowTrigger = typeof WorkflowTrigger.Type

export const triggerLabel: Readonly<Record<WorkflowTrigger, string>> = {
	shortcut: "From a shortcut",
	joined: "When someone joins a channel",
	reaction: "When someone reacts with an emoji",
	schedule: "On a schedule",
	app: "When a connected app sends an event",
}

export const WorkflowFormField = /* @__PURE__ */ Schema.Struct({
	name: Schema.String,
	label: Schema.String,
	/** a line of text, a paragraph, or one of `options` */
	kind: Schema.Literals(["text", "long", "choice"]),
	options: Schema.Array(Schema.String),
	required: Schema.Boolean,
})
export type WorkflowFormField = typeof WorkflowFormField.Type

export const WorkflowStep = /* @__PURE__ */ Schema.Union([
	/** `to`: "trigger" (where it started), "starter" (a DM to whoever started it), or a conversation id */
	Schema.TaggedStruct("Message", { to: Schema.String, text: Schema.String }),
	Schema.TaggedStruct("Form", { title: Schema.String, fields: Schema.Array(WorkflowFormField) }),
	/** one action of a connected app, its inputs as text that may use variables */
	Schema.TaggedStruct("App", { app: Schema.String, action: Schema.String, input: Schema.Record(Schema.String, Schema.String), as: Schema.String }),
	Schema.TaggedStruct("Ai", { prompt: Schema.String, as: Schema.String }),
])
export type WorkflowStep = typeof WorkflowStep.Type

export const WorkflowStage = /* @__PURE__ */ Schema.Literals(["draft", "published", "paused"])
export type WorkflowStage = typeof WorkflowStage.Type

export const ChatWorkflow = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	ownerName: Schema.String,
	trigger: WorkflowTrigger,
	/** where the trigger listens, or "" for anywhere */
	conversation: Schema.String,
	/** what the shortcut says in the composer's menu */
	shortcut: Schema.String,
	/** a reaction trigger's emoji: reacting with it starts a run */
	emoji: Schema.optional(Schema.String),
	/** a schedule's repeat, in minutes, and when it runs next (null while it's off) */
	every: Schema.optional(Schema.Number),
	nextAt: Schema.optional(Schema.NullOr(Schema.String)),
	steps: Schema.Array(WorkflowStep),
	stage: WorkflowStage,
	runs: Schema.Number,
	lastRunAt: Schema.NullOr(Schema.String),
})
export type ChatWorkflow = typeof ChatWorkflow.Type

export const WorkflowRunStage = /* @__PURE__ */ Schema.Literals(["running", "waiting", "succeeded", "failed", "canceled"])
export type WorkflowRunStage = typeof WorkflowRunStage.Type

export const WorkflowRun = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	workflow: Schema.String,
	starterName: Schema.String,
	conversation: Schema.String,
	stage: WorkflowRunStage,
	/** the step it's on or ended at, from 1 */
	step: Schema.Number,
	steps: Schema.Number,
	/** what's happening: "Waiting for Maya Chen to fill out Incident details", or why it failed */
	note: Schema.String,
	at: Schema.String,
})
export type WorkflowRun = typeof WorkflowRun.Type

/** A form a run is waiting on, for the person who started it. */
export const WorkflowFormRequest = /* @__PURE__ */ Schema.Struct({
	run: Schema.String,
	workflow: Schema.String,
	/** the workflow's name */
	name: Schema.String,
	conversation: Schema.String,
	title: Schema.String,
	fields: Schema.Array(WorkflowFormField),
	at: Schema.String,
})
export type WorkflowFormRequest = typeof WorkflowFormRequest.Type

export const stageLabel: Readonly<Record<WorkflowStage | WorkflowRunStage, string>> = {
	draft: "Draft", published: "Published", paused: "Paused",
	running: "Running", waiting: "Waiting", succeeded: "Done", failed: "Failed", canceled: "Canceled",
}

/** The color a stage reads as. */
export const stageTone = (stage: WorkflowStage | WorkflowRunStage): "neutral" | "success" | "warning" | "danger" | "info" =>
	stage === "published" || stage === "succeeded" ? "success" : stage === "paused" || stage === "waiting" ? "warning" : stage === "failed" ? "danger" : stage === "running" ? "info" : "neutral"

/** How often a schedule repeats: "Every day", "Every 2 hours". */
export const everyLabel = (minutes: number): string => {
	const unit = minutes % 10_080 === 0 ? { n: minutes / 10_080, one: "week" } : minutes % 1_440 === 0 ? { n: minutes / 1_440, one: "day" } : minutes % 60 === 0 ? { n: minutes / 60, one: "hour" } : { n: minutes, one: "minute" }
	return unit.n === 1 ? `Every ${unit.one}` : `Every ${unit.n} ${unit.one}s`
}

/** What starts a workflow and where, in a line: "From a shortcut: Report an incident", "When someone joins #design-crit", "Every day in #eng-platform". */
export const triggerLine = (w: Pick<ChatWorkflow, "trigger" | "shortcut" | "emoji" | "every" | "conversation">, where: (id: string) => string = (id) => id): string => {
	const at = w.conversation === "" ? "" : ` in ${where(w.conversation)}`
	switch (w.trigger) {
		case "shortcut": return `${triggerLabel.shortcut}${w.shortcut === "" ? "" : `: ${w.shortcut}`}${at}`
		case "joined": return w.conversation === "" ? triggerLabel.joined : `When someone joins ${where(w.conversation)}`
		case "reaction": return `${w.emoji === undefined || w.emoji === "" ? triggerLabel.reaction : `When someone reacts with ${w.emoji}`}${at}`
		case "schedule": return `${w.every === undefined ? triggerLabel.schedule : everyLabel(w.every)}${at}`
		case "app": return `${triggerLabel.app}${at}`
	}
}

/** A run still going: it may be canceled. */
export const isRunLive = (stage: WorkflowRunStage) => stage === "running" || stage === "waiting"

/** One line on what a step does, for a list of steps. */
export const stepLine = (step: WorkflowStep, where: (id: string) => string = (id) => id): string => {
	switch (step._tag) {
		case "Message": return `Send a message ${step.to === "trigger" ? "where it started" : step.to === "starter" ? "to the person who started it" : `to ${where(step.to)}`}`
		case "Form": return `Ask for ${step.title} (${step.fields.length} ${step.fields.length === 1 ? "field" : "fields"})`
		case "App": return `${step.action} in ${step.app}`
		case "Ai": return "Ask AI"
	}
}

/** `{{name}}` replaced with the variable's value, or nothing when there is none. */
export const fillVariables = (text: string, vars: Readonly<Record<string, string>>): string =>
	text.replaceAll(/\{\{\s*([^{}]+?)\s*\}\}/gu, (_m, name: string) => vars[name] ?? "")

/** The variables a step can use: the trigger's, then what each earlier step gave. */
export const variablesBefore = (steps: ReadonlyArray<WorkflowStep>, index: number): ReadonlyArray<string> => [
	"trigger.person", "trigger.conversation", "trigger.emoji", "trigger.message",
	...steps.slice(0, index).flatMap((s) => (s._tag === "Form" ? s.fields.map((f) => f.name) : s._tag === "App" || s._tag === "Ai" ? [s.as] : [])),
]

/** Why the steps can't be published, or null. */
export const workflowProblem = (steps: ReadonlyArray<WorkflowStep>): string | null => {
	if (steps.length === 0) return "Add a step."
	for (const [i, step] of steps.entries()) {
		const n = `Step ${i + 1}`
		if (step._tag === "Message" && step.text.trim() === "") return `${n}: the message is empty.`
		if (step._tag === "Form" && step.fields.length === 0) return `${n}: a form needs at least one field.`
		if (step._tag === "Form" && step.fields.some((f) => f.kind === "choice" && f.options.length === 0)) return `${n}: a choice needs options.`
		if (step._tag === "Ai" && step.prompt.trim() === "") return `${n}: the prompt is empty.`
	}
	return null
}

/** A form's answers checked against its fields: the answers to keep, or the first problem and its field. */
export const answersFor = (fields: ReadonlyArray<WorkflowFormField>, given: Readonly<Record<string, string>>):
	{ readonly answers: Readonly<Record<string, string>> } | { readonly problem: string; readonly field: string } => {
	const answers: Record<string, string> = {}
	for (const f of fields) {
		const v = (given[f.name] ?? "").trim()
		if (f.required && v === "") return { problem: `${f.label} is required.`, field: f.name }
		if (f.kind === "choice" && v !== "" && !f.options.includes(v)) return { problem: `${f.label}: pick one of the options.`, field: f.name }
		answers[f.name] = v.slice(0, 4000)
	}
	return { answers }
}
