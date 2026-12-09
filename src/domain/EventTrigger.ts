import { Schema } from "effect"

// What starts work when an outside app has news. A hook is an address the app posts signed events
// to; a poll runs a read-only tool on one of the team's connections every few minutes and takes
// each new result as an event. Data and rules only, so a server, the browser's EventTriggers and
// the phone's read the same words.

export const TriggerSource = /* @__PURE__ */ Schema.Literals(["hook", "poll"])
export type TriggerSource = typeof TriggerSource.Type

/** listening takes events; paused takes none until resumed; failing stopped on its own, with why */
export const TriggerStage = /* @__PURE__ */ Schema.Literals(["listening", "paused", "failing"])
export type TriggerStage = typeof TriggerStage.Type

export const EventTrigger = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** what the person called it: "New issues" */
	label: Schema.String,
	source: TriggerSource,
	/** the app it hears, by name: "Issue tracker" */
	app: Schema.String,
	/** which events it takes: "issues.*", or "*" for all */
	events: Schema.String,
	stage: TriggerStage,
	/** why it's failing, in words */
	reason: Schema.optional(Schema.String),
	/** a hook's address, for the app to post to */
	address: Schema.optional(Schema.String),
	/** a poll's tool, and how many minutes apart it runs */
	tool: Schema.optional(Schema.String),
	every: Schema.optional(Schema.Number),
	/** ISO time a poll last ran */
	checkedAt: Schema.optional(Schema.String),
})
export type EventTrigger = typeof EventTrigger.Type

/** taken started work; ignored matched nothing; failed couldn't be read */
export const TriggerEventStage = /* @__PURE__ */ Schema.Literals(["taken", "ignored", "failed"])

export const TriggerEvent = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	trigger: Schema.String,
	/** the event's kind: "issues.opened" */
	kind: Schema.String,
	stage: TriggerEventStage,
	at: Schema.String,
	/** a line of what it carried */
	preview: Schema.String,
})
export type TriggerEvent = typeof TriggerEvent.Type

/** An app that can post to a hook, with the events a new hook takes unless told otherwise. */
export const HookApp = /* @__PURE__ */ Schema.Struct({ id: Schema.String, name: Schema.String, events: Schema.String })
export type HookApp = typeof HookApp.Type

/** A connection a poll can read from, with its read-only tools. */
export const PollSource = /* @__PURE__ */ Schema.Struct({ id: Schema.String, name: Schema.String, tools: Schema.Array(Schema.String) })
export type PollSource = typeof PollSource.Type

/** What a new trigger asks for. */
export const TriggerRequest = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Hook", { app: Schema.String, events: Schema.String, label: Schema.String }),
	Schema.TaggedStruct("Poll", { source: Schema.String, tool: Schema.String, every: Schema.Number, label: Schema.String }),
])
export type TriggerRequest = typeof TriggerRequest.Type

export const TriggerAction = /* @__PURE__ */ Schema.Literals(["pause", "resume", "check", "remove"])
export type TriggerAction = typeof TriggerAction.Type

/** How many minutes apart a poll can run. */
export const pollEvery: ReadonlyArray<number> = [5, 15, 60]

/** What a trigger offers now: a listening one pauses (and a poll checks now); a stopped one resumes. Any can go. */
export const triggerActions = (trigger: EventTrigger): ReadonlyArray<TriggerAction> => [
	...(trigger.stage === "listening" ? ["pause" as const] : ["resume" as const]),
	...(trigger.source === "poll" && trigger.stage === "listening" ? ["check" as const] : []),
	"remove",
]

/** What a trigger's form asks for, or the field that's wrong. */
export interface TriggerForm {
	readonly source: TriggerSource
	readonly app: string
	readonly events: string
	readonly pollSource: string
	readonly tool: string
	readonly every: number
	readonly label: string
}

export const triggerRequestOf = (form: TriggerForm, sources: ReadonlyArray<PollSource>):
	| { readonly _tag: "Ok"; readonly request: TriggerRequest }
	| { readonly _tag: "Problem"; readonly field: "app" | "source" | "tool" | "label" } => {
	const label = form.label.trim()
	if (form.source === "hook") {
		if (form.app === "") return { _tag: "Problem", field: "app" }
		if (label === "" || label.length > 80) return { _tag: "Problem", field: "label" }
		return { _tag: "Ok", request: { _tag: "Hook", app: form.app, events: form.events.trim() === "" ? "*" : form.events.trim(), label } }
	}
	const source = sources.find((s) => s.id === form.pollSource)
	if (source === undefined) return { _tag: "Problem", field: "source" }
	if (!source.tools.includes(form.tool)) return { _tag: "Problem", field: "tool" }
	if (label === "" || label.length > 80) return { _tag: "Problem", field: "label" }
	return { _tag: "Ok", request: { _tag: "Poll", source: source.id, tool: form.tool, every: pollEvery.includes(form.every) ? form.every : 15, label } }
}

/** Whether an event's kind is one a trigger takes: "*" takes all, "issues.*" takes "issues.opened". */
export const takesEvent = (filter: string, kind: string) =>
	filter.split(",").map((f) => f.trim()).filter((f) => f !== "").some((f) => f === "*" || f === kind || (f.endsWith(".*") && kind.startsWith(f.slice(0, -1))))
