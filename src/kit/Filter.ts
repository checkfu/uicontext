import { Subscription, UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema, Stream } from "effect"
import * as Agent from "../agent/Agent.ts"
import { buttonStyle } from "../Button.ts"
import { GlyphView } from "../Glyph.ts"
import { Popover, PopoverTrigger } from "../Popover.ts"
import { sx } from "../Sx.ts"
import { color, font, motion, radius, shadow, space } from "../tokens.stylex.ts"
import { formatDate, isEmpty, type Item, optionOf, Outcome, Property, type PropertyKind, readValue, Value } from "./Property.ts"
import { makeRequestNonce } from "./RequestNonce.ts"

// K-FILTER: a filter bar and saved views. A filter is plain data (conditions on properties, all or
// any), so the app can send it to its query or use `filterItems` on the client. The bar shows each
// condition as a chip that opens its editor in a native popover; "Filter" adds one. Saved views
// sit above as buttons; a view whose filter was changed here offers Save, Save as new and Reset.
// Changing the filter is view state: `ChangedFilter` carries the new one, nothing is saved until
// the person asks.

export const FilterOperator = Schema.Literals([
	"contains",
	"notContains",
	"is",
	"isNot",
	"gt",
	"lt",
	"gte",
	"lte",
	"before",
	"after",
	"hasAny",
	"hasAll",
	"hasNone",
	"isEmpty",
	"isNotEmpty",
])
export type FilterOperator = typeof FilterOperator.Type

export const Condition = Schema.Struct({ key: Schema.String, op: FilterOperator, value: Value })
export type Condition = typeof Condition.Type

export const Filter = Schema.Struct({
	conditions: Schema.Array(Condition),
	match: Schema.Literals(["all", "any"]),
})
export type Filter = typeof Filter.Type

/** A saved view: its name and filter. `shared` views are everyone's; others are the person's own. */
export const SavedView = Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	filter: Filter,
	shared: Schema.optional(Schema.Boolean),
})
export type SavedView = typeof SavedView.Type

export const emptyFilter: Filter = { conditions: [], match: "all" }

// --- operators and matching ----------------------------------------------------------------------

const operators: Record<PropertyKind, ReadonlyArray<FilterOperator>> = {
	text: ["contains", "notContains", "is", "isNot", "isEmpty", "isNotEmpty"],
	url: ["contains", "notContains", "is", "isNot", "isEmpty", "isNotEmpty"],
	number: ["is", "isNot", "gt", "lt", "gte", "lte", "isEmpty", "isNotEmpty"],
	date: ["is", "before", "after", "isEmpty", "isNotEmpty"],
	select: ["is", "isNot", "isEmpty", "isNotEmpty"],
	person: ["is", "isNot", "isEmpty", "isNotEmpty"],
	multiSelect: ["hasAny", "hasAll", "hasNone", "isEmpty", "isNotEmpty"],
	checkbox: ["is"],
}

/** The operators that make sense for a property's kind, the first being the default. */
export const operatorsFor = (property: Property): ReadonlyArray<FilterOperator> => operators[property.kind]

const opLabels: Record<FilterOperator, string> = {
	contains: "contains",
	notContains: "doesn't contain",
	is: "is",
	isNot: "is not",
	gt: ">",
	lt: "<",
	gte: "≥",
	lte: "≤",
	before: "is before",
	after: "is after",
	hasAny: "has any of",
	hasAll: "has all of",
	hasNone: "has none of",
	isEmpty: "is empty",
	isNotEmpty: "is not empty",
}

export const operatorLabel = (property: Property, op: FilterOperator) =>
	(property.kind === "select" || property.kind === "person") && op === "is"
		? "is any of"
		: (property.kind === "select" || property.kind === "person") && op === "isNot"
			? "is none of"
			: opLabels[op]

const takesValue = (op: FilterOperator) => op !== "isEmpty" && op !== "isNotEmpty"

/** A new condition on a property, with its default operator and an empty value. */
export const newCondition = (property: Property): Condition => ({
	key: property.key,
	op: operatorsFor(property)[0]!,
	value:
		property.kind === "checkbox"
			? true
			: property.kind === "select" || property.kind === "person" || property.kind === "multiSelect"
				? []
				: null,
})

/** A condition still waiting for its value; it filters nothing yet. */
export const incomplete = (condition: Condition) => takesValue(condition.op) && isEmpty(condition.value)

const day = (value: Value) => (typeof value === "string" ? value.slice(0, 10) : "")

const holds = (property: Property, condition: Condition, value: Value): boolean => {
	const { op } = condition
	const wanted = condition.value
	if (op === "isEmpty") return isEmpty(value)
	if (op === "isNotEmpty") return !isEmpty(value)
	switch (property.kind) {
		case "text":
		case "url": {
			const text = String(value ?? "").toLowerCase()
			const needle = String(wanted ?? "").toLowerCase()
			return op === "contains"
				? text.includes(needle)
				: op === "notContains"
					? !text.includes(needle)
					: op === "is"
						? text === needle
						: text !== needle
		}
		case "number": {
			if (typeof value !== "number" || typeof wanted !== "number") return op === "isNot"
			return op === "is"
				? value === wanted
				: op === "isNot"
					? value !== wanted
					: op === "gt"
						? value > wanted
						: op === "lt"
							? value < wanted
							: op === "gte"
								? value >= wanted
								: value <= wanted
		}
		case "date": {
			const a = day(value)
			const b = day(wanted)
			if (a === "") return false
			return op === "is" ? a === b : op === "before" ? a < b : a > b
		}
		case "select":
		case "person": {
			const choices = Array.isArray(wanted) ? wanted : [String(wanted)]
			const inside = typeof value === "string" && choices.includes(value)
			return op === "isNot" ? !inside : inside
		}
		case "multiSelect": {
			const have = Array.isArray(value) ? value : []
			const choices = Array.isArray(wanted) ? wanted : []
			return op === "hasAll"
				? choices.every((c) => have.includes(c))
				: op === "hasNone"
					? !choices.some((c) => have.includes(c))
					: choices.some((c) => have.includes(c))
		}
		case "checkbox":
			return (value === true) === (wanted === true)
	}
}

/** Whether an item passes a filter. Unknown properties and conditions without a value pass. */
export const matches = (item: Item, filter: Filter, properties: ReadonlyArray<Property>): boolean => {
	const results = filter.conditions.flatMap((condition) => {
		const property =
			condition.key === "title"
				? ({ key: "title", label: "Title", kind: "text" } satisfies Property)
				: properties.find((p) => p.key === condition.key)
		return property === undefined || incomplete(condition)
			? []
			: [holds(property, condition, readValue(item, condition.key))]
	})
	if (results.length === 0) return true
	return filter.match === "all" ? results.every(Boolean) : results.some(Boolean)
}

/** The items that pass a filter, in their order. */
export const filterItems = (items: ReadonlyArray<Item>, filter: Filter, properties: ReadonlyArray<Property>) =>
	filter.conditions.length === 0 ? items : items.filter((item) => matches(item, filter, properties))

const valueText = (property: Property, value: Value, locale: string | undefined): string => {
	if (Array.isArray(value)) {
		const labels = value.map((v) => optionOf(property, v)?.label ?? v)
		return labels.length > 2 ? `${labels.length} choices` : labels.join(", ")
	}
	if (property.kind === "checkbox") return value === true ? "checked" : "unchecked"
	if (property.kind === "date" && typeof value === "string") return formatDate(value, locale)
	if (property.kind === "number" && typeof value === "number") return new Intl.NumberFormat(locale).format(value)
	return value === null ? "" : `“${String(value)}”`
}

/** A condition in words: "Status is any of Todo, In Progress". */
export const describeCondition = (property: Property, condition: Condition, locale?: string) =>
	[
		property.label,
		operatorLabel(property, condition.op),
		takesValue(condition.op) && valueText(property, condition.value, locale),
	]
		.filter((part) => part !== false && part !== "")
		.join(" ")

const sameFilter = (a: Filter, b: Filter) => JSON.stringify(a) === JSON.stringify(b)

// --- the component ---------------------------------------------------------------------------------

export const FilterBarProps = Schema.Struct({
	/** what the bar filters, for its accessible name: "Issues" */
	label: Schema.String,
	agentId: Schema.optional(Schema.String),
	/** the properties a person can filter on */
	properties: Schema.Array(Property),
	filter: Filter,
	views: Schema.optional(Schema.Array(SavedView)),
	/** the active view's id */
	view: Schema.optional(Schema.NullOr(Schema.String)),
	/** why views can't be changed here: "Views are locked" */
	locked: Schema.optional(Schema.String),
	/** Pass null before saving, then return the outcome for each new view request. */
	saveViewOutcome: Schema.optional(Schema.NullOr(Outcome)),
	/** how many items pass, of how many: "12 of 340" */
	count: Schema.optional(Schema.Struct({ shown: Schema.Number, total: Schema.Number })),
	locale: Schema.optional(Schema.String),
})
export type FilterBarProps = typeof FilterBarProps.Type

export const FilterBarModel = Schema.Struct({
	/** the open popover: "add", "save", or a condition's index */
	open: Schema.NullOr(Schema.String),
	query: Schema.String,
	name: Schema.String,
	saving: Schema.optional(Schema.NullOr(Schema.String)),
	saveError: Schema.optional(Schema.NullOr(Schema.String)),
	/** a per-instance prefix for save requests, re-seeded on restore; `seq` counts requests under it */
	nonce: Schema.String,
	seq: Schema.Number,
})
export type FilterBarModel = typeof FilterBarModel.Type

export const FilterBarMessage = UiSchema.TaggedEnum({
	ToggledPopover: { popover: Schema.String, open: Schema.Boolean },
	UpdatedQuery: { query: Schema.String },
	AddedCondition: { key: Schema.String, op: Schema.optional(FilterOperator), value: Schema.optional(Value) },
	ChangedOperator: { index: Schema.Number, op: FilterOperator },
	ChangedValue: { index: Schema.Number, value: Value },
	ToggledChoice: { index: Schema.Number, choice: Schema.String, on: Schema.Boolean },
	RemovedCondition: { index: Schema.Number },
	ChangedMatch: { match: Schema.Literals(["all", "any"]) },
	SetFilter: { filter: Filter },
	ClearedFilter: {},
	ClickedView: { view: Schema.String },
	ClickedSaveView: {},
	UpdatedViewName: { name: Schema.String },
	SubmittedNewView: { label: Schema.optional(Schema.String) },
	SettledNewView: { outcome: Outcome },
	ClickedResetView: {},
	ClickedDeleteView: { view: Schema.String },
})
export type FilterBarMessage = typeof FilterBarMessage.Type

export const FilterBarEvents = UiSchema.TaggedEnum({
	/** the person changed the filter here; keep it as view state and pass it back as `filter` */
	ChangedFilter: { filter: Filter },
	SelectedView: { view: Schema.String },
	/** save `filter` to the view (null: a new view named `label`) */
	RequestedSaveView: {
		view: Schema.NullOr(Schema.String),
		label: Schema.String,
		filter: Filter,
		/** Present for a new view when the app supplies `saveViewOutcome`. */
		request: Schema.optional(Schema.String),
	},
	RequestedDeleteView: { view: Schema.String },
})
export type FilterBarEvents = typeof FilterBarEvents.Type

const propertyIn = (props: FilterBarProps, key: string) => props.properties.find((p) => p.key === key)

const checkFilter = (props: FilterBarProps, filter: Filter): string | undefined => {
	for (const c of filter.conditions) {
		const property = propertyIn(props, c.key)
		if (property === undefined) return `There's no property ${c.key} to filter on.`
		if (!operatorsFor(property).includes(c.op)) {
			return `${property.label} takes ${operatorsFor(property).join(", ")}, not ${c.op}.`
		}
	}
	return undefined
}

const FilterAgent = Agent.contract({
	component: "FilterBar",
	message: FilterBarMessage,
	id: (props: FilterBarProps) => props.agentId ?? `filter:${props.label}`,
	label: (_model: FilterBarModel, props) => `Filter ${props.label}`,
	snapshot: {
		schema: Schema.Struct({
			filter: Filter,
			described: Schema.Array(Schema.String),
			view: Schema.NullOr(Schema.String),
			views: Schema.Array(Schema.Struct({ id: Schema.String, label: Schema.String, shared: Schema.Boolean })),
			unsaved: Schema.Boolean,
			fields: Schema.Array(
				Schema.Struct({
					key: Schema.String,
					label: Schema.String,
					kind: Schema.String,
					ops: Schema.Array(Schema.String),
				}),
			),
			count: Schema.NullOr(Schema.Struct({ shown: Schema.Number, total: Schema.Number })),
			locked: Schema.NullOr(Schema.String),
		}),
		from: (_model, props) => {
			const active = (props.views ?? []).find((v) => v.id === props.view)
			return {
				filter: props.filter,
				described: props.filter.conditions.flatMap((c) => {
					const property = propertyIn(props, c.key)
					return property === undefined ? [] : [describeCondition(property, c, props.locale)]
				}),
				view: props.view ?? null,
				views: (props.views ?? []).map((v) => ({ id: v.id, label: v.label, shared: v.shared === true })),
				unsaved: active !== undefined && !sameFilter(active.filter, props.filter),
				fields: props.properties.map((p) => ({ key: p.key, label: p.label, kind: p.kind, ops: [...operatorsFor(p)] })),
				count: props.count ?? null,
				locked: props.locked ?? null,
			}
		},
	},
	actions: {
		SetFilter: {
			description:
				"Replace the whole filter. Each condition is { key, op, value }: op from the field's ops; value an option value list for choices, text, a number, an ISO date, true/false",
			check: (_model, props, message: { readonly filter: Filter }) => checkFilter(props, message.filter),
			settled: (_model, props, message: { readonly filter: Filter }) => sameFilter(props.filter, message.filter),
		},
		AddedCondition: {
			description: "Add one condition: key, and optionally op and value",
			check: (_model, props, message: { readonly key: string; readonly op?: FilterOperator }) => {
				const property = propertyIn(props, message.key)
				if (property === undefined) return `There's no property ${message.key} to filter on.`
				return message.op === undefined || operatorsFor(property).includes(message.op)
					? undefined
					: `${property.label} takes ${operatorsFor(property).join(", ")}.`
			},
		},
		RemovedCondition: {
			description: "Remove the condition at this index",
			enabled: (_model, props) => props.filter.conditions.length > 0,
		},
		ClearedFilter: {
			description: "Remove every condition",
			enabled: (_model, props) => props.filter.conditions.length > 0,
		},
		ClickedView: {
			description: "Switch to a saved view by id",
			enabled: (_model, props) => (props.views ?? []).length > 0,
			check: (_model, props, message: { readonly view: string }) =>
				(props.views ?? []).some((v) => v.id === message.view) ? undefined : `There's no view ${message.view}.`,
		},
		ClickedSaveView: {
			description: "Save the current filter to the active view (shared views change for everyone)",
			enabled: (_model, props) => props.locked === undefined && (props.views ?? []).some((v) => v.id === props.view),
			consequential: (_model, props) => (props.views ?? []).some((v) => v.id === props.view && v.shared === true),
			targetOf: (_model, props) => ({ view: props.view ?? null }),
		},
		SubmittedNewView: {
			description: "Save the current filter as a new view named label",
			enabled: (model, props) => props.locked === undefined && model.saving == null,
		},
		ClickedDeleteView: {
			description: "Delete a saved view",
			consequential: true,
			enabled: (_model, props) => props.locked === undefined && (props.views ?? []).length > 0,
			targetOf: (_model, _props, message: { readonly view: string }) => ({ view: message.view }),
		},
	},
})

const styles = stylex.create({
	root: { display: "flex", flexDirection: "column", gap: space.sm, color: color.fg, fontSize: font.sm },
	views: { display: "flex", alignItems: "center", gap: space.xs, flexWrap: "wrap" },
	view: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		height: 28,
		paddingInline: space.md,
		borderRadius: radius.md,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: "transparent",
		backgroundColor: { default: "transparent", ":hover": color.hover },
		color: { default: color.muted, ":hover": color.fg },
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: 500,
		cursor: "pointer",
		transitionProperty: "background-color, color, box-shadow",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	viewActive: {
		borderColor: color.line,
		backgroundColor: { default: color.panel, ":hover": color.panel },
		boxShadow: shadow.sm,
		color: color.fg,
	},
	shared: { color: color.faint, fontSize: font.xs },
	dirty: { width: 6, height: 6, borderRadius: radius.full, backgroundColor: color.info },
	bar: { display: "flex", alignItems: "center", gap: space.sm, flexWrap: "wrap", minHeight: 32 },
	chip: {
		display: "inline-flex",
		alignItems: "center",
		height: 28,
		boxSizing: "border-box",
		overflow: "hidden",
		borderRadius: radius.md,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		boxShadow: shadow.sm,
	},
	chipIncomplete: { borderStyle: "dashed", borderColor: color.lineStrong, boxShadow: "none" },
	chipButton: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		height: "100%",
		paddingInline: space.sm,
		borderWidth: 0,
		backgroundColor: { default: "transparent", ":hover": color.hover },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		cursor: "pointer",
		whiteSpace: "nowrap",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: -2,
	},
	chipKey: { color: color.muted },
	chipOp: { color: color.faint },
	chipRemove: {
		width: 26,
		height: "100%",
		padding: 0,
		borderWidth: 0,
		borderInlineStartWidth: 1,
		borderInlineStartStyle: "solid",
		borderInlineStartColor: color.line,
		backgroundColor: { default: "transparent", ":hover": color.hover },
		color: { default: color.faint, ":hover": color.fg },
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: -2,
	},
	count: { marginInlineStart: "auto", color: color.faint, fontVariantNumeric: "tabular-nums" },
	panel: { display: "flex", flexDirection: "column", gap: space.md, padding: space.md, minWidth: 240 },
	panelTitle: { margin: 0, fontSize: font.sm, fontWeight: 600, letterSpacing: "-0.01em" },
	field: {
		boxSizing: "border-box",
		width: "100%",
		height: 32,
		paddingInline: space.md,
		borderRadius: radius.md,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: { default: color.controlLine, ":focus": color.fg },
		backgroundColor: color.panel,
		boxShadow: { default: "none", ":focus": `0 0 0 3px color-mix(in srgb, ${color.fg} 8%, transparent)` },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		outline: { default: "none", ":focus": "2px solid transparent" },
		transitionProperty: "border-color, box-shadow",
		transitionDuration: motion.fast,
	},
	choices: { display: "flex", flexDirection: "column", maxHeight: 240, overflowY: "auto" },
	choice: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		height: 32,
		paddingInline: space.sm,
		borderRadius: radius.sm,
		backgroundColor: { default: "transparent", ":hover": color.hover },
		cursor: "pointer",
	},
	check: { margin: 0, accentColor: color.accent },
	property: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		width: "100%",
		height: 32,
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: radius.sm,
		backgroundColor: { default: "transparent", ":hover": color.hover, ":focus-visible": color.hover },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		textAlign: "start",
		cursor: "pointer",
		outline: { default: "none", ":focus": "2px solid transparent" },
	},
	row: { display: "flex", alignItems: "center", gap: space.sm, justifyContent: "flex-end" },
	saveView: { display: "contents" },
	saveError: { margin: 0, color: color.danger, fontSize: font.sm },
	note: { color: color.faint, fontSize: font.xs },
})

export const FilterBar = Html.component({
	name: "FilterBar",
	props: FilterBarProps,
	model: FilterBarModel,
	message: FilterBarMessage,
	events: FilterBarEvents,
	restore: (model) => ({ ...model, open: null, saving: null, nonce: makeRequestNonce(), seq: 0 }),
}).make({
	init: () => ({ open: null, query: "", name: "", nonce: makeRequestNonce(), seq: 0 }),
	subscriptions: ($) => {
		const outcome = $.props.saveViewOutcome
		return [
			FilterAgent($),
			outcome != null &&
				outcome.request === $.model.saving &&
				Subscription.make("save-view-outcome", outcome.request, () =>
					Stream.make(FilterBarMessage.SettledNewView({ outcome })),
				),
		]
	},
	update: ($, message) => {
		const props = $.props
		const model = $.model
		const { filter } = props
		const change = (next: Filter) =>
			sameFilter(next, filter) ? $.model : $.emit(FilterBarEvents.ChangedFilter({ filter: next }))
		const at = (index: number, f: (c: Condition) => Condition) =>
			change({ ...filter, conditions: filter.conditions.map((c, i) => (i === index ? f(c) : c)) })
		const active = (props.views ?? []).find((v) => v.id === props.view)

		return FilterBarMessage.match(message, {
			ToggledPopover: ({ popover, open }) =>
				open ? $.evolve({ open: popover, query: "" }) : model.open === popover ? $.evolve({ open: null }) : $.model,
			UpdatedQuery: ({ query }) => $.evolve({ query }),
			AddedCondition: ({ key, op, value }) => {
				const property = propertyIn(props, key)
				if (property === undefined) return $.model
				const base = newCondition(property)
				const condition = {
					key,
					op: op !== undefined && operatorsFor(property).includes(op) ? op : base.op,
					value: value ?? base.value,
				}
				const next = { ...filter, conditions: [...filter.conditions, condition] }
				// the new chip opens, so its value is the next thing to set
				return $.evolve({ open: String(filter.conditions.length), query: "" }).emit(
					FilterBarEvents.ChangedFilter({ filter: next }),
				)
			},
			ChangedOperator: ({ index, op }) => at(index, (c) => ({ ...c, op })),
			ChangedValue: ({ index, value }) => at(index, (c) => ({ ...c, value })),
			ToggledChoice: ({ index, choice, on }) =>
				at(index, (c) => {
					const list = Array.isArray(c.value) ? c.value : []
					return { ...c, value: on ? [...list.filter((v) => v !== choice), choice] : list.filter((v) => v !== choice) }
				}),
			RemovedCondition: ({ index }) =>
				change({ ...filter, conditions: filter.conditions.filter((_, i) => i !== index) }),
			ChangedMatch: ({ match }) => change({ ...filter, match }),
			SetFilter: ({ filter: next }) => (checkFilter(props, next) === undefined ? change(next) : $.model),
			ClearedFilter: () => change({ ...filter, conditions: [] }),
			ClickedView: ({ view }) =>
				view === props.view || !(props.views ?? []).some((v) => v.id === view)
					? $.model
					: $.emit(FilterBarEvents.SelectedView({ view })),
			ClickedSaveView: () =>
				active === undefined || props.locked !== undefined
					? $.model
					: $.emit(FilterBarEvents.RequestedSaveView({ view: active.id, label: active.label, filter })),
			UpdatedViewName: ({ name }) => (model.saving != null ? $.model : $.evolve({ name, saveError: null })),
			SubmittedNewView: ({ label }) => {
				const name = (label ?? model.name).trim()
				if (name === "" || props.locked !== undefined || model.saving != null) return $.model
				if (props.saveViewOutcome === undefined) {
					return $.evolve({ open: null, name: "" }).emit(
						FilterBarEvents.RequestedSaveView({ view: null, label: name, filter }),
					)
				}
				const request = `${model.nonce}.${model.seq}`
				return $.evolve({ name: label ?? model.name, saving: request, saveError: null, seq: model.seq + 1 }).emit(
					FilterBarEvents.RequestedSaveView({ view: null, label: name, filter, request }),
				)
			},
			SettledNewView: ({ outcome }) =>
				outcome.request !== model.saving
					? $.model
					: outcome.refused === null
						? $.evolve({ open: model.open === "save" ? null : model.open, name: "", saving: null, saveError: null })
						: $.evolve({ saving: null, saveError: outcome.refused }),
			ClickedResetView: () => (active === undefined ? $.model : change(active.filter)),
			ClickedDeleteView: ({ view }) =>
				props.locked !== undefined || !(props.views ?? []).some((v) => v.id === view)
					? $.model
					: $.emit(FilterBarEvents.RequestedDeleteView({ view })),
		})
	},
	view: (h, model) => {
		const props = h.props
		const { filter } = props
		const active = (props.views ?? []).find((v) => v.id === props.view)
		const unsaved = active !== undefined && !sameFilter(active.filter, filter)
		const addId = h.id("add")
		const saveId = h.id("save")
		const saving = model.saving != null
		const query = model.query.trim().toLowerCase()
		const addable = props.properties.filter((p) => query === "" || p.label.toLowerCase().includes(query))

		const valueEditor = (index: number, property: Property, condition: Condition) => {
			if (!takesValue(condition.op)) return null
			switch (property.kind) {
				case "select":
				case "person":
				case "multiSelect": {
					const chosen = Array.isArray(condition.value) ? condition.value : []
					return h.div.attrs({ role: "group", "aria-label": property.label, ...sx(styles.choices) }).children(
						...(property.options ?? []).map((o) =>
							h.label
								.key(o.value)
								.attrs(sx(styles.choice))
								.children(
									h.input
										.attrs({ type: "checkbox", ...sx(styles.check) })
										.checked(chosen.includes(o.value))
										.on("change", ({ checked }) =>
											FilterBarMessage.ToggledChoice({ index, choice: o.value, on: checked }),
										),
									o.glyph !== undefined && GlyphView(h, o.glyph),
									o.label,
								),
						),
					)
				}
				case "checkbox":
					return h.select
						.attrs({ "aria-label": `${property.label} value`, ...sx(styles.field) })
						.value(condition.value === true ? "true" : "false")
						.on("change", ({ value }) => FilterBarMessage.ChangedValue({ index, value: value === "true" }))
						.children(
							h.option.attrs({ value: "true" }).children("Checked"),
							h.option.attrs({ value: "false" }).children("Unchecked"),
						)
				case "number":
					return h.input
						.attrs({
							type: "text",
							inputmode: "decimal",
							"aria-label": `${property.label} value`,
							placeholder: "Value",
							...sx(styles.field),
						})
						.value(typeof condition.value === "number" ? String(condition.value) : "")
						.on("input", ({ value }) => {
							const n = Number(value)
							return FilterBarMessage.ChangedValue({
								index,
								value: value.trim() === "" || !Number.isFinite(n) ? null : n,
							})
						})
				case "date":
					return h.input
						.attrs({ type: "date", "aria-label": `${property.label} value`, ...sx(styles.field) })
						.value(typeof condition.value === "string" ? condition.value.slice(0, 10) : "")
						.on("input", ({ value }) => FilterBarMessage.ChangedValue({ index, value: value === "" ? null : value }))
				default:
					return h.input
						.attrs({ type: "text", "aria-label": `${property.label} value`, placeholder: "Value", ...sx(styles.field) })
						.value(typeof condition.value === "string" ? condition.value : "")
						.on("input", ({ value }) => FilterBarMessage.ChangedValue({ index, value: value === "" ? null : value }))
			}
		}

		const chip = (condition: Condition, index: number) => {
			const property = propertyIn(props, condition.key)
			if (property === undefined) return null
			const id = h.id("condition", String(index))
			const popover = String(index)
			const value = takesValue(condition.op) ? valueText(property, condition.value, props.locale) : ""
			return h.span
				.key(String(index))
				.attrs(sx(styles.chip, incomplete(condition) && styles.chipIncomplete))
				.children(
					PopoverTrigger(h, { target: id, style: styles.chipButton })
						.attrs({ "aria-label": `Edit filter: ${describeCondition(property, condition, props.locale)}` })
						.children(
							h.span.attrs(sx(styles.chipKey)).children(property.label),
							h.span.attrs(sx(styles.chipOp)).children(operatorLabel(property, condition.op)),
							value !== "" && h.span.children(value),
						),
					h.button
						.attrs({ type: "button", "aria-label": `Remove filter: ${property.label}`, ...sx(styles.chipRemove) })
						.on("click", FilterBarMessage.RemovedCondition({ index }))
						.children("×"),
					Popover(h, {
						id,
						open: model.open === popover,
						onToggle: (open) => FilterBarMessage.ToggledPopover({ popover, open }),
						label: `${property.label} filter`,
						children: [
							h.div.attrs(sx(styles.panel)).children(
								h.p.attrs(sx(styles.panelTitle)).children(property.label),
								operatorsFor(property).length > 1 &&
									h.select
										.attrs({ "aria-label": "Operator", ...sx(styles.field) })
										.value(condition.op)
										.on("change", ({ value }) =>
											FilterBarMessage.ChangedOperator({ index, op: value as FilterOperator }),
										)
										.children(
											...operatorsFor(property).map((op) =>
												h.option.attrs({ value: op }).children(operatorLabel(property, op)),
											),
										),
								valueEditor(index, property, condition),
								h.div.attrs(sx(styles.row)).children(
									h.button
										.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost", tone: "danger" })) })
										.on("click", FilterBarMessage.RemovedCondition({ index }))
										.children("Remove"),
								),
							),
						],
					}),
				)
		}

		return h.div.attrs({ role: "search", "aria-label": `Filter ${props.label}`, ...sx(styles.root) }).children(
			(props.views ?? []).length > 0 &&
				h.nav.attrs({ "aria-label": `${props.label} views`, ...sx(styles.views) }).children(
					...(props.views ?? []).map((v) =>
						h.button
							.key(v.id)
							.attrs({
								type: "button",
								"aria-current": v.id === props.view ? "true" : undefined,
								...sx(styles.view, v.id === props.view && styles.viewActive),
							})
							.on("click", FilterBarMessage.ClickedView({ view: v.id }))
							.children(
								v.label,
								v.shared === true && h.span.attrs(sx(styles.shared)).children("Shared"),
								v.id === props.view &&
									unsaved &&
									h.span.attrs({ role: "img", "aria-label": "unsaved changes", ...sx(styles.dirty) }),
							),
					),
				),
			h.div.attrs(sx(styles.bar)).children(
				...filter.conditions.map(chip),
				filter.conditions.length > 1 &&
					h.select
						.attrs({ "aria-label": "Match", ...sx(styles.chip, styles.chipButton) })
						.value(filter.match)
						.on("change", ({ value }) => FilterBarMessage.ChangedMatch({ match: value === "any" ? "any" : "all" }))
						.children(
							h.option.attrs({ value: "all" }).children("Match all"),
							h.option.attrs({ value: "any" }).children("Match any"),
						),
				PopoverTrigger(h, { target: addId })
					.attrs(sx(...buttonStyle({ size: "sm", emphasis: "ghost" })))
					.children(filter.conditions.length === 0 ? "≡ Filter" : "+ Filter"),
				Popover(h, {
					id: addId,
					open: model.open === "add",
					onToggle: (open) => FilterBarMessage.ToggledPopover({ popover: "add", open }),
					label: "Add a filter",
					children: [
						h.div.attrs(sx(styles.panel)).children(
							h.input
								.attrs({
									type: "search",
									placeholder: "Filter by…",
									"aria-label": "Find a property",
									...sx(styles.field),
								})
								.value(model.query)
								.on("input", ({ value }) => FilterBarMessage.UpdatedQuery({ query: value })),
							h.div.attrs(sx(styles.choices)).children(
								...addable.map((p) =>
									h.button
										.key(p.key)
										.attrs({ type: "button", ...sx(styles.property) })
										.on("click", FilterBarMessage.AddedCondition({ key: p.key }))
										.children(p.label),
								),
								addable.length === 0 && h.span.attrs(sx(styles.note)).children("No matches"),
							),
						),
					],
				}),
				filter.conditions.length > 0 &&
					h.button
						.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
						.on("click", FilterBarMessage.ClearedFilter())
						.children("Clear"),
				unsaved &&
					props.locked === undefined &&
					h.button
						.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
						.on("click", FilterBarMessage.ClickedResetView())
						.children("Reset"),
				unsaved &&
					props.locked === undefined &&
					h.button
						.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", tone: "primary", emphasis: "soft" })) })
						.on("click", FilterBarMessage.ClickedSaveView())
						.children(active?.shared === true ? "Save for everyone" : "Save"),
				filter.conditions.length > 0 &&
					props.locked === undefined &&
					h.div.key("save-view").attrs(sx(styles.saveView)).children(
						PopoverTrigger(h, { target: saveId })
							.attrs(sx(...buttonStyle({ size: "sm", emphasis: "ghost" })))
							.children("Save as view"),
						Popover(h, {
							id: saveId,
							open: model.open === "save",
							onToggle: (open) => FilterBarMessage.ToggledPopover({ popover: "save", open }),
							label: "Save as a new view",
							children: [
								h.form
									.attrs({ "aria-busy": saving ? "true" : undefined, ...sx(styles.panel) })
									.on("submit", FilterBarMessage.SubmittedNewView({}))
									.children(
										h.input
											.attrs({
												type: "text",
												placeholder: "View name",
												"aria-label": "View name",
												required: "",
													readonly: saving ? "" : undefined,
												...sx(styles.field),
											})
											.value(model.name)
											.on("input", ({ value }) => FilterBarMessage.UpdatedViewName({ name: value })),
										model.saveError != null &&
											h.p.attrs({ role: "alert", ...sx(styles.saveError) }).children(model.saveError),
										h.div
											.attrs(sx(styles.row))
											.children(
												h.button
													.attrs({
														type: "submit",
														"aria-disabled": saving ? "true" : undefined,
														...sx(...buttonStyle({ size: "sm", tone: "primary" })),
													})
													.children(saving ? "Saving…" : "Save view"),
											),
									),
							],
						}),
					),
				props.locked !== undefined && h.span.attrs(sx(styles.note)).children(props.locked),
				props.count !== undefined &&
					h.span
						.attrs({ role: "status", ...sx(styles.count) })
						.children(
							filter.conditions.length === 0
								? `${new Intl.NumberFormat(props.locale).format(props.count.total)}`
								: `${new Intl.NumberFormat(props.locale).format(props.count.shown)} of ${new Intl.NumberFormat(props.locale).format(props.count.total)}`,
						),
			),
		)
	},
})
