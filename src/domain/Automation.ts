import { Schema } from "effect"
import type { Item, Property, Value } from "./Record.ts"

// A database's automations: when a record is added, or a field is set to a value, set other fields
// ("When Status is set to In progress, set Start to today"). `runAutomations` applies them to one
// record's change, once, and says which ran; `automationText` reads one in plain words. No host.

/** What starts an automation: a record added, or `key` changed (to `to`, when given). */
export const AutomationTrigger = /* @__PURE__ */ Schema.Union([
	Schema.Struct({ kind: Schema.Literal("added") }),
	Schema.Struct({ kind: Schema.Literal("set"), key: Schema.String, to: Schema.optional(Schema.String) }),
])
export type AutomationTrigger = typeof AutomationTrigger.Type

/** What a field is set to: a value, today's date, the person who made the change, or nothing. */
export const AutomationValue = /* @__PURE__ */ Schema.Union([
	Schema.Struct({ kind: Schema.Literal("value"), value: Schema.String }),
	Schema.Struct({ kind: Schema.Literals(["today", "me", "empty"]) }),
])
export type AutomationValue = typeof AutomationValue.Type

export const Automation = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** off keeps it without running it */
	on: Schema.Boolean,
	when: AutomationTrigger,
	/** the fields it sets, in order */
	then: Schema.Array(Schema.Struct({ key: Schema.String, to: AutomationValue })),
})
export type Automation = typeof Automation.Type

const same = (a: Value | undefined, b: Value | undefined) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

const holds = (value: Value | undefined, to: string) => (Array.isArray(value) ? value.includes(to) : value === to)

/** Whether the change from `before` (null: just added) to `after` starts the automation. */
export const starts = (automation: Automation, before: Item | null, after: Item): boolean => {
	if (!automation.on) return false
	const when = automation.when
	if (when.kind === "added") return before === null
	if (before !== null && same(before.values[when.key], after.values[when.key])) return false
	return when.to === undefined ? before !== null : holds(after.values[when.key], when.to)
}

const valueOf = (field: Property | undefined, to: AutomationValue, context: { readonly today: string; readonly me: string }): Value => {
	switch (to.kind) {
		case "today":
			return context.today
		case "me":
			return context.me
		case "empty":
			return null
		case "value":
			return field?.kind === "number" ? Number(to.value) : field?.kind === "checkbox" ? to.value === "true" : to.value
	}
}

/**
 * The record once the automations its change starts have run, and their ids. Each runs once, in
 * order, on the change the person made; what one sets doesn't start another.
 */
export const runAutomations = (
	automations: ReadonlyArray<Automation>,
	fields: ReadonlyArray<Property>,
	before: Item | null,
	after: Item,
	context: { readonly today: string; readonly me: string },
): { readonly item: Item; readonly ran: ReadonlyArray<string> } => {
	const started = automations.filter((a) => starts(a, before, after))
	if (started.length === 0) return { item: after, ran: [] }
	const values = { ...after.values }
	for (const a of started) for (const step of a.then) values[step.key] = valueOf(fields.find((f) => f.key === step.key), step.to, context)
	return { item: { ...after, values }, ran: started.map((a) => a.id) }
}

const labelOf = (fields: ReadonlyArray<Property>, key: string) => fields.find((f) => f.key === key)?.label ?? key
const choiceOf = (fields: ReadonlyArray<Property>, key: string, value: string) =>
	fields.find((f) => f.key === key)?.options?.find((o) => o.value === value)?.label ?? value

/** An automation in plain words: "When Status is set to In progress, set Start to today". */
export const automationText = (automation: Automation, fields: ReadonlyArray<Property>, noun = "record"): string => {
	const when = automation.when
	const start =
		when.kind === "added"
			? `When a ${noun} is added`
			: when.to === undefined
				? `When ${labelOf(fields, when.key)} changes`
				: `When ${labelOf(fields, when.key)} is set to ${choiceOf(fields, when.key, when.to)}`
	const steps = automation.then.map(({ key, to }) =>
		to.kind === "empty" ? `clear ${labelOf(fields, key)}` : `set ${labelOf(fields, key)} to ${to.kind === "value" ? choiceOf(fields, key, to.value) : to.kind === "today" ? "today" : "the person who changed it"}`,
	)
	return `${start}, ${steps.join(" and ") || "do nothing"}`
}
