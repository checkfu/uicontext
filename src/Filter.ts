import { Component, Subscription, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema, Stream } from "effect"
import * as Agent from "./agent/Agent.ts"
import { buttonStyle, ButtonLabel } from "./Button.ts"
import { Outcome } from "./domain/Outcome.ts"
import {
	Condition,
	emptyFilter,
	Filter,
	FilterGroup,
	FilterOperator,
	type Item,
	Property,
	type PropertyKind,
	SavedView,
	sameView,
	Value,
	View,
	ViewInput,
	ViewLayout,
	viewOf,
} from "./domain/Record.ts"
import { allows, Can } from "./domain/Permission.ts"
import { GlyphView } from "./Glyph.ts"
import { Menu, type MenuEntry } from "./Menu.ts"
import { Popover, PopoverTrigger } from "./Popover.ts"
import { SegmentedControl } from "./SegmentedControl.ts"
import { sx, liveRegion } from "./Sx.ts"
import { color, corner, density, elevation, font, icon, motion, space, stroke } from "./tokens.stylex.ts"
import {
	choicesOf,
	fileName,
	formatDate,
	formatNumber,
	isEmpty,
	kindGlyph,
	optionOf,
	ratingMax,
	readValue,
	valueKind,
} from "./Property.ts"
import { makeRequestNonce } from "./RequestNonce.ts"
import { only } from "./Emit.ts"
import { Rating } from "./Rating.ts"
import { given, labels, localeOf, localeSource } from "./Locale.ts"
import { filterLabels } from "./locale/en/filter.ts"

const { t } = labels(filterLabels)

/** "48 deals", or "12 of 48 deals" while a filter hides some: a count says what it counts, in the app's word. */
const formatCount = (from: object, count: { readonly shown: number; readonly total: number; readonly noun?: { readonly one: string; readonly other: string } | undefined }, filtered: boolean, locale?: string) => {
	const n = new Intl.NumberFormat(locale)
	const words = count.noun ?? { one: t(from, "filter.record"), other: t(from, "filter.records") }
	const noun = new Intl.PluralRules(locale).select(count.total) === "one" ? words.one : words.other
	return filtered ? `${n.format(count.shown)} of ${n.format(count.total)} ${noun}` : `${n.format(count.total)} ${noun}`
}

// View Toolbar: a filter bar and saved views. A filter is plain data (conditions on properties, all or
// any), so the app can send it to its query or use `filterItems` on the client. The bar shows each
// condition as a chip that opens its editor in a native popover; "Filter" adds one. Saved views
// sit above as buttons; a view whose filter was changed here offers Save, Save as new and Reset.
// Changing the filter is view state: `RequestedChangeFilter` carries the new one, nothing is saved until
// the person asks. A saved view keeps a whole View: pass the rest of it as `current`, and a save
// asks for `config`, that view with this filter.
//
// The View Toolbar, further down, is the whole bar over a record view: saved views as tabs, the
// layout, this bar's chips, sort, grouping and the fields shown.

// The schemas live in the domain (a saved view keeps a whole View); these names stay for code
// written against this module.
export { Condition, emptyFilter, Filter, FilterGroup, FilterOperator, SavedView }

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
	email: ["contains", "notContains", "is", "isNot", "isEmpty", "isNotEmpty"],
	phone: ["contains", "notContains", "is", "isNot", "isEmpty", "isNotEmpty"],
	rating: ["gte", "lte", "is", "isNot", "gt", "lt", "isEmpty", "isNotEmpty"],
	attachment: ["isNotEmpty", "isEmpty", "contains", "notContains"],
	relation: ["hasAny", "hasAll", "hasNone", "isEmpty", "isNotEmpty"],
	// computed fields filter as their result kind
	rollup: [],
	formula: [],
}

/** The operators that make sense for a property's kind, the first being the default. */
export const operatorsFor = (property: Property): ReadonlyArray<FilterOperator> => operators[valueKind(property)]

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
	(valueKind(property) === "select" || valueKind(property) === "person") && op === "is"
		? "is any of"
		: (valueKind(property) === "select" || valueKind(property) === "person") && op === "isNot"
			? "is none of"
			: opLabels[op]

const takesValue = (op: FilterOperator) => op !== "isEmpty" && op !== "isNotEmpty"

/** A new condition on a property, with its default operator and an empty value. */
export const newCondition = (property: Property): Condition => ({
	key: property.key,
	op: operatorsFor(property)[0]!,
	value:
		valueKind(property) === "checkbox"
			? true
			: ["select", "person", "multiSelect", "relation"].includes(valueKind(property))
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
	switch (valueKind(property)) {
		case "attachment": {
			const names = (Array.isArray(value) ? value : []).map((url) => fileName(url).toLowerCase())
			const needle = String(wanted ?? "").toLowerCase()
			const found = names.some((name) => name.includes(needle))
			return op === "notContains" ? !found : found
		}
		case "text":
		case "url":
		case "email":
		case "phone":
		case "rollup":
		case "formula": {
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
		case "number":
		case "rating": {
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
		case "multiSelect":
		case "relation": {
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
	/** each condition that can test something, as true or false; the rest are left out */
	const tested = (conditions: ReadonlyArray<Condition>) =>
		conditions.flatMap((condition) => {
			const property =
				condition.key === "title"
					? ({ key: "title", label: "Title", kind: "text" } satisfies Property)
					: properties.find((p) => p.key === condition.key)
			return property === undefined || incomplete(condition)
				? []
				: [holds(property, condition, readValue(item, condition.key))]
		})
	const fold = (results: ReadonlyArray<boolean>, match: Filter["match"]) =>
		match === "all" ? results.every(Boolean) : results.some(Boolean)
	const results = [
		...tested(filter.conditions),
		// a group counts as one condition; a group with nothing to test is left out like an empty condition
		...(filter.groups ?? []).flatMap((group) => {
			const inner = tested(group.conditions)
			return inner.length === 0 ? [] : [fold(inner, group.match)]
		}),
	]
	if (results.length === 0) return true
	return fold(results, filter.match)
}

/** Whether a filter has nothing in it: no conditions and no groups with conditions. */
export const isEmptyFilter = (filter: Filter) =>
	filter.conditions.length === 0 && (filter.groups ?? []).every((g) => g.conditions.length === 0)

/** Every condition in a filter, those in its groups included. */
export const allConditions = (filter: Filter): ReadonlyArray<Condition> => [
	...filter.conditions,
	...(filter.groups ?? []).flatMap((g) => g.conditions),
]

/** The items that pass a filter, in their order. */
export const filterItems = (items: ReadonlyArray<Item>, filter: Filter, properties: ReadonlyArray<Property>) =>
	isEmptyFilter(filter) ? items : items.filter((item) => matches(item, filter, properties))

const valueText = (property: Property, value: Value, locale: string | undefined): string => {
	if (Array.isArray(value)) {
		const labels = value.map((v) => optionOf(property, v)?.label ?? v)
		return labels.length > 2 ? `${labels.length} choices` : labels.join(", ")
	}
	const kind = valueKind(property)
	if (kind === "checkbox") return value === true ? "checked" : "unchecked"
	if (kind === "date" && typeof value === "string") return formatDate(value, locale)
	if (kind === "number" && typeof value === "number") return formatNumber(property, value, locale)
	if (kind === "rating" && typeof value === "number") return `${value} ★`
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

/** A filter in words, one line per condition and one per group: "any of: Stage is any of Won; Amount ≥ 50000". */
export const describeFilter = (properties: ReadonlyArray<Property>, filter: Filter, locale?: string): ReadonlyArray<string> => {
	const words = (conditions: ReadonlyArray<Condition>) =>
		conditions.flatMap((c) => {
			const property = properties.find((p) => p.key === c.key)
			return property === undefined ? [] : [describeCondition(property, c, locale)]
		})
	return [
		...words(filter.conditions),
		...(filter.groups ?? []).flatMap((g) => {
			const inner = words(g.conditions)
			return inner.length === 0 ? [] : [`${g.match === "any" ? "any" : "all"} of: ${inner.join("; ")}`]
		}),
	]
}

const sameFilter = (a: Filter, b: Filter) => JSON.stringify(a) === JSON.stringify(b)

/** The filter without one group; a filter left with no groups drops the key, so it reads as before. */
const withoutGroup = (filter: Filter, group: number): Filter => {
	const rest = (filter.groups ?? []).filter((_, i) => i !== group)
	const { groups: _groups, ...base } = filter
	return rest.length === 0 ? base : { ...base, groups: rest }
}

/** The open popover's name for a condition's editor: its index, or `g<group>:<index>` inside a group. */
const popoverOf = (group: number | undefined, index: number) => (group === undefined ? String(index) : `g${group}:${index}`)

// --- the component ---------------------------------------------------------------------------------

export const FilterBarProps = Schema.Struct({
	/** what the bar filters, for its accessible name: "Issues" */
	label: Schema.String,
	/** this bar's id for agents, unique on the page; `filter:<label>` by default */
	agentId: Schema.optional(Schema.String),
	/** the properties a person can filter on */
	properties: Schema.Array(Property),
	/** the conditions applied now; every change comes back as `RequestedChangeFilter` */
	filter: Filter,
	/** the rest of the view this filter belongs to (layout, sort, grouping); a saved view keeps all of it */
	current: Schema.optional(ViewInput),
	/** the saved views the bar lists to switch between */
	views: Schema.optional(Schema.Array(SavedView)),
	/** the active view's id */
	view: Schema.optional(Schema.NullOr(Schema.String)),
	/** whether the bar offers "Save as view"; true by default (the View Toolbar saves whole views itself) */
	saveAs: Schema.optional(Schema.Boolean),
	/** why views can't be changed here: "Views are locked" */
	locked: Schema.optional(Schema.String),
	/** Pass null before saving, then return the outcome for each new view request. */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
	/** how many items pass, of how many: "12 of 340" */
	count: Schema.optional(Schema.Struct({
		shown: Schema.Number,
		total: Schema.Number,
		/** what it counts, in the app's word: { one: "deal", other: "deals" }; records by default */
		noun: Schema.optional(Schema.Struct({ one: Schema.String, other: Schema.String })),
	})),
	/** the locale numbers and dates are formatted in; the browser's by default */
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
	/** a condition on `key`, at the top or in the group at `group` */
	AddedCondition: {
		key: Schema.String,
		op: Schema.optional(FilterOperator),
		value: Schema.optional(Value),
		group: Schema.optional(Schema.Number),
	},
	ChangedOperator: { index: Schema.Number, op: FilterOperator, group: Schema.optional(Schema.Number) },
	ChangedValue: { index: Schema.Number, value: Value, group: Schema.optional(Schema.Number) },
	ToggledChoice: { index: Schema.Number, choice: Schema.String, on: Schema.Boolean, group: Schema.optional(Schema.Number) },
	RemovedCondition: { index: Schema.Number, group: Schema.optional(Schema.Number) },
	ChangedMatch: { match: Schema.Literals(["all", "any"]), group: Schema.optional(Schema.Number) },
	/** a new, empty group, whose picker opens next */
	AddedGroup: {},
	RemovedGroup: { group: Schema.Number },
	UpdatedFilter: { filter: Filter },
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
	RequestedChangeFilter: { filter: Filter },
	/** show this saved view; pass its id back as `view` */
	RequestedSelectView: { view: Schema.String },
	/** save `config` (the current view with this filter) to the view (null: a new view named `label`) */
	RequestedSaveView: {
		view: Schema.NullOr(Schema.String),
		label: Schema.String,
		config: View,
		/** Present for a new view when the app supplies `outcome`. */
		request: Schema.optional(Schema.String),
	},
	/** delete this saved view */
	RequestedDeleteView: { view: Schema.String },
})
export type FilterBarEvents = typeof FilterBarEvents.Type

const propertyIn = (props: FilterBarProps, key: string) => props.properties.find((p) => p.key === key)

const activeOf = (props: FilterBarProps) => (props.views ?? []).find((v) => v.id === props.view)

/** The whole view a save keeps: `current` (or the active view) with this filter. */
const configOf = (props: FilterBarProps, filter: Filter): View =>
	viewOf({ ...(props.current ?? activeOf(props)?.view ?? {}), filter }, activeOf(props)?.view.layout)

/** Whether the bar differs from the active saved view: its filter, or with `current` the whole view. */
const unsavedOf = (props: FilterBarProps): boolean => {
	const active = activeOf(props)
	if (active === undefined) return false
	return props.current === undefined
		? !sameFilter(active.view.filter, props.filter)
		: !sameView(active.view, { ...props.current, filter: props.filter })
}

const checkFilterOn = (properties: ReadonlyArray<Property>, filter: Filter): string | undefined => {
	for (const c of allConditions(filter)) {
		const property = properties.find((p) => p.key === c.key)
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
			return {
				filter: props.filter,
				described: describeFilter(props.properties, props.filter, props.locale),
				view: props.view ?? null,
				views: (props.views ?? []).map((v) => ({ id: v.id, label: v.label, shared: v.shared === true })),
				unsaved: unsavedOf(props),
				fields: props.properties.map((p) => ({ key: p.key, label: p.label, kind: p.kind, ops: [...operatorsFor(p)] })),
				count: props.count ?? null,
				locked: props.locked ?? null,
			}
		},
	},
	actions: {
		UpdatedFilter: {
			description:
				"Replace the whole filter. Each condition is { key, op, value }: op from the field's ops; value an option value list for choices, text, a number, an ISO date, true/false",
			check: (_model, props, message: { readonly filter: Filter }) => checkFilterOn(props.properties, message.filter),
			settled: (_model, props, message: { readonly filter: Filter }) => sameFilter(props.filter, message.filter),
		},
		AddedCondition: {
			description: "Add one condition: key, and optionally op, value, and group (a group's index, to add inside it)",
			check: (_model, props, message: { readonly key: string; readonly op?: FilterOperator }) => {
				const property = propertyIn(props, message.key)
				if (property === undefined) return `There's no property ${message.key} to filter on.`
				return message.op === undefined || operatorsFor(property).includes(message.op)
					? undefined
					: `${property.label} takes ${operatorsFor(property).join(", ")}.`
			},
		},
		RemovedCondition: {
			description: "Remove the condition at this index (in the group at group, when given)",
			enabled: (_model, props) => !isEmptyFilter(props.filter),
		},
		AddedGroup: {
			description: "Add an empty group: its conditions count as one, joined by its own match (any by default)",
		},
		RemovedGroup: {
			description: "Remove the group at this index, with its conditions",
			enabled: (_model, props) => (props.filter.groups ?? []).length > 0,
		},
		ClearedFilter: {
			description: "Remove every condition and group",
			enabled: (_model, props) => !isEmptyFilter(props.filter),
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
		height: { default: 28, "@media (pointer: coarse)": density.control },
		paddingInline: space.md,
		borderRadius: corner.control,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: "transparent",
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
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
		backgroundColor: { default: color.panel, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.panel } },
		boxShadow: elevation.control,
		color: color.fg,
	},
	shared: { color: color.faint, fontSize: font.xs },
	dirty: { width: 6, height: 6, borderRadius: corner.pill, backgroundColor: color.info },
	bar: { display: "flex", alignItems: "center", gap: space.sm, flexWrap: "wrap", minHeight: 32 },
	chip: {
		display: "inline-flex",
		alignItems: "center",
		// on a touch screen its parts are 44px inside the border
		height: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": `calc(${density.control} + 2px)` },
		boxSizing: "border-box",
		overflow: "hidden",
		borderRadius: corner.control,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		boxShadow: elevation.control,
	},
	chipIncomplete: { borderStyle: "dashed", borderColor: color.lineStrong, boxShadow: "none" },
	chipButton: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		height: "100%",
		paddingInline: space.sm,
		borderWidth: 0,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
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
		width: { default: 26, "@media (pointer: coarse)": density.control },
		height: "100%",
		padding: 0,
		borderWidth: 0,
		borderInlineStartWidth: stroke.hairline,
		borderInlineStartStyle: "solid",
		borderInlineStartColor: color.line,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.faint, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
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
		height: density.control,
		paddingInline: space.md,
		borderRadius: corner.control,
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: { default: color.controlLine, ":focus": color.fg },
		backgroundColor: color.panel,
		boxShadow: { default: "none", ":focus": `0 0 0 3px color-mix(in srgb, ${color.fg} 8%, transparent)` },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" },
		outline: { default: "none", ":focus": "2px solid transparent" },
		transitionProperty: "border-color, box-shadow",
		transitionDuration: motion.fast,
	},
	choices: { display: "flex", flexDirection: "column", maxHeight: 240, overflowY: "auto", overscrollBehavior: "contain" },
	choice: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		height: density.control,
		paddingInline: space.sm,
		borderRadius: `calc(${corner.control} - 2px)`,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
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
		borderRadius: `calc(${corner.control} - 2px)`,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover }, ":focus-visible": color.hover },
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
	stars: { display: "flex", alignItems: "center", gap: space.sm },
	starCount: { width: 64, marginInlineStart: "auto" },
	match: {
		boxSizing: "border-box",
		height: { default: 28, "@media (pointer: coarse)": density.control },
		paddingInlineStart: space.sm,
		paddingInlineEnd: space.xs,
		borderRadius: corner.control,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: { default: color.line, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.lineStrong } },
		backgroundColor: color.panel,
		color: color.muted,
		fontFamily: "inherit",
		fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" },
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	kindGlyph: { width: 18, flexShrink: 0, color: color.faint, fontSize: font.xs, textAlign: "center" },
	addGroup: {
		marginTop: space.xs,
		borderTopWidth: stroke.hairline,
		borderTopStyle: "solid",
		borderTopColor: color.line,
		borderRadius: 0,
		color: color.muted,
	},
	// a group sits in a quiet tray, so its chips read as one condition beside the others
	group: {
		display: "inline-flex",
		alignItems: "center",
		flexWrap: "wrap",
		gap: space.xs,
		minHeight: 32,
		boxSizing: "border-box",
		paddingInline: space.xs,
		paddingBlock: 2,
		borderRadius: `calc(${corner.control} + 4px)`,
		borderWidth: stroke.hairline,
		borderStyle: "dashed",
		borderColor: color.lineStrong,
		backgroundColor: color.raised,
	},
	groupButton: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		minWidth: { default: `calc(${density.control} - 6px)`, "@media (pointer: coarse)": density.control },
		height: { default: `calc(${density.control} - 6px)`, "@media (pointer: coarse)": density.control },
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontFamily: "inherit",
		fontSize: font.sm,
		cursor: "pointer",
		whiteSpace: "nowrap",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
})

export const FilterBar = Html.component({
	name: "FilterBar",
	props: FilterBarProps,
	model: FilterBarModel,
	message: FilterBarMessage,
	events: FilterBarEvents,
	reads: { locale: localeSource },
	restore: (model) => ({ ...model, open: null, saving: null, nonce: makeRequestNonce(), seq: 0 }),
}).make({
	init: () => ({ open: null, query: "", name: "", nonce: makeRequestNonce(), seq: 0 }),
	subscriptions: ($) => {
		const outcome = $.props.outcome
		return [
			FilterAgent($),
			outcome != null &&
				outcome._tag !== "Pending" &&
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
			sameFilter(next, filter) ? $.model : $.emit(FilterBarEvents.RequestedChangeFilter({ filter: next }))
		const groups = filter.groups ?? []
		/** the filter with the conditions of the top level (no group) or of one group changed */
		const withConditions = (group: number | undefined, f: (cs: ReadonlyArray<Condition>) => ReadonlyArray<Condition>): Filter =>
			group === undefined
				? { ...filter, conditions: f(filter.conditions) }
				: { ...filter, groups: groups.map((g, i) => (i === group ? { ...g, conditions: f(g.conditions) } : g)) }
		const at = (index: number, group: number | undefined, f: (c: Condition) => Condition) =>
			change(withConditions(group, (cs) => cs.map((c, i) => (i === index ? f(c) : c))))
		const active = activeOf(props)

		return FilterBarMessage.match(message, {
			ToggledPopover: ({ popover, open }) =>
				open ? $.evolve({ open: popover, query: "" }) : model.open === popover ? $.evolve({ open: null }) : $.model,
			UpdatedQuery: ({ query }) => $.evolve({ query }),
			AddedCondition: ({ key, op, value, group }) => {
				const property = propertyIn(props, key)
				if (property === undefined || (group !== undefined && groups[group] === undefined)) return $.model
				const base = newCondition(property)
				const condition = {
					key,
					op: op !== undefined && operatorsFor(property).includes(op) ? op : base.op,
					value: value ?? base.value,
				}
				const count = group === undefined ? filter.conditions.length : groups[group]!.conditions.length
				// the new chip opens, so its value is the next thing to set
				return $.evolve({ open: popoverOf(group, count), query: "" }).emit(
					FilterBarEvents.RequestedChangeFilter({ filter: withConditions(group, (cs) => [...cs, condition]) }),
				)
			},
			ChangedOperator: ({ index, op, group }) => at(index, group, (c) => ({ ...c, op })),
			ChangedValue: ({ index, value, group }) => at(index, group, (c) => ({ ...c, value })),
			ToggledChoice: ({ index, choice, on, group }) =>
				at(index, group, (c) => {
					const list = Array.isArray(c.value) ? c.value : []
					return { ...c, value: on ? [...list.filter((v) => v !== choice), choice] : list.filter((v) => v !== choice) }
				}),
			RemovedCondition: ({ index, group }) => {
				const next = withConditions(group, (cs) => cs.filter((_, i) => i !== index))
				// a group left with nothing in it goes too
				return change(
					group === undefined || (next.groups?.[group]?.conditions.length ?? 0) > 0
						? next
						: withoutGroup(next, group),
				)
			},
			ChangedMatch: ({ match, group }) =>
				group === undefined
					? change({ ...filter, match })
					: change({ ...filter, groups: groups.map((g, i) => (i === group ? { ...g, match } : g)) }),
			AddedGroup: () =>
				$.evolve({ open: `gadd${groups.length}`, query: "" }).emit(
					FilterBarEvents.RequestedChangeFilter({ filter: { ...filter, groups: [...groups, { conditions: [], match: "any" }] } }),
				),
			RemovedGroup: ({ group }) => (groups[group] === undefined ? $.model : change(withoutGroup(filter, group))),
			UpdatedFilter: ({ filter: next }) => (checkFilterOn(props.properties, next) === undefined ? change(next) : $.model),
			ClearedFilter: () => change({ conditions: [], match: filter.match }),
			ClickedView: ({ view }) =>
				view === props.view || !(props.views ?? []).some((v) => v.id === view)
					? $.model
					: $.emit(FilterBarEvents.RequestedSelectView({ view })),
			ClickedSaveView: () =>
				active === undefined || props.locked !== undefined
					? $.model
					: $.emit(
							FilterBarEvents.RequestedSaveView({ view: active.id, label: active.label, config: configOf(props, filter) }),
						),
			UpdatedViewName: ({ name }) => (model.saving != null ? $.model : $.evolve({ name, saveError: null })),
			SubmittedNewView: ({ label }) => {
				const name = (label ?? model.name).trim()
				if (name === "" || props.locked !== undefined || model.saving != null) return $.model
				if (props.outcome === undefined) {
					return $.evolve({ open: null, name: "" }).emit(
						FilterBarEvents.RequestedSaveView({ view: null, label: name, config: configOf(props, filter) }),
					)
				}
				const request = `${model.nonce}.${model.seq}`
				return $.evolve({ name: label ?? model.name, saving: request, saveError: null, seq: model.seq + 1 }).emit(
					FilterBarEvents.RequestedSaveView({ view: null, label: name, config: configOf(props, filter), request }),
				)
			},
			SettledNewView: ({ outcome }) =>
				outcome.request !== model.saving || outcome._tag === "Pending"
					? $.model
					: outcome._tag === "Accepted"
						? $.evolve({ open: model.open === "save" ? null : model.open, name: "", saving: null, saveError: null })
						: $.evolve({ saving: null, saveError: outcome.reason }),
			ClickedResetView: () => (active === undefined ? $.model : change(active.view.filter)),
			ClickedDeleteView: ({ view }) =>
				props.locked !== undefined || !(props.views ?? []).some((v) => v.id === view)
					? $.model
					: $.emit(FilterBarEvents.RequestedDeleteView({ view })),
		})
	},
	view: (h, model) => {
		const props = h.props
		const { filter } = props
		const active = activeOf(props)
		const unsaved = unsavedOf(props)
		const addId = h.id("add")
		const saveId = h.id("save")
		const saving = model.saving != null
		const query = model.query.trim().toLowerCase()
		const addable = props.properties.filter((p) => query === "" || p.label.toLowerCase().includes(query))

		const valueEditor = (index: number, property: Property, condition: Condition, group: number | undefined) => {
			if (!takesValue(condition.op)) return null
			const inGroup = group === undefined ? {} : { group }
			// a rollup or formula takes a value of its result kind
			switch (valueKind(property)) {
				case "select":
				case "person":
				case "multiSelect":
				case "relation": {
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
											FilterBarMessage.ToggledChoice({ index, choice: o.value, on: checked, ...inGroup }),
										),
									o.glyph !== undefined && GlyphView(h, o.glyph),
									o.label,
								),
						),
					)
				}
				case "checkbox":
					return h.select
						.attrs({ "aria-label": t(h, "filter.labelValue", { label: property.label }), ...sx(styles.field) })
						.value(condition.value === true ? "true" : "false")
						.on("change", ({ value }) => FilterBarMessage.ChangedValue({ index, value: value === "true", ...inGroup }))
						.children(
							h.option.attrs({ value: "true" }).children(t(h, "filter.checked")),
							h.option.attrs({ value: "false" }).children(t(h, "filter.unchecked")),
						)
				case "rating": {
					const picked = typeof condition.value === "number" ? condition.value : 0
					return h.div.attrs(sx(styles.stars)).children(
						// real radios: one Tab stop, and the arrow keys move and choose
						Rating(h, {
							name: h.id("stars", `${group ?? ""}-${index}`),
							label: t(h, "filter.labelStars", { label: property.label }),
							max: ratingMax(property),
							value: picked === 0 ? null : picked,
							onChange: (n) => FilterBarMessage.ChangedValue({ index, value: n ?? 0, ...inGroup }),
						}),
						h.input
							.attrs({
								type: "number",
								min: "0",
								max: String(ratingMax(property)),
								step: "1",
								"aria-label": t(h, "filter.labelValue", { label: property.label }),
								...sx(styles.field, styles.starCount),
							})
							.value(picked === 0 && condition.value === null ? "" : String(picked))
							.on("input", ({ value }) => {
								const n = Number(value)
								return FilterBarMessage.ChangedValue({
									index,
									value: value.trim() === "" || !Number.isFinite(n) ? null : Math.round(n),
									...inGroup,
								})
							}),
					)
				}
				case "number":
					return h.input
						.attrs({
							type: "text",
							inputmode: "decimal",
							"aria-label": t(h, "filter.labelValue", { label: property.label }),
							placeholder: t(h, "filter.value"),
							...sx(styles.field),
						})
						.value(typeof condition.value === "number" ? String(condition.value) : "")
						.on("input", ({ value }) => {
							const n = Number(value)
							return FilterBarMessage.ChangedValue({
								index,
								value: value.trim() === "" || !Number.isFinite(n) ? null : n,
								...inGroup,
							})
						})
				case "date":
					return h.input
						.attrs({ type: "date", "aria-label": t(h, "filter.labelValue", { label: property.label }), ...sx(styles.field) })
						.value(typeof condition.value === "string" ? condition.value.slice(0, 10) : "")
						.on("input", ({ value }) => FilterBarMessage.ChangedValue({ index, value: value === "" ? null : value, ...inGroup }))
				default:
					// text, URL, email, phone, and a file's name for attachments
					return h.input
						.attrs({
							type: property.kind === "email" ? "email" : property.kind === "phone" ? "tel" : "text",
							"aria-label": t(h, "filter.labelValue", { label: property.label }),
							placeholder: property.kind === "attachment" ? t(h, "filter.fileName") : t(h, "filter.value"),
							...sx(styles.field),
						})
						.value(typeof condition.value === "string" ? condition.value : "")
						.on("input", ({ value }) => FilterBarMessage.ChangedValue({ index, value: value === "" ? null : value, ...inGroup }))
			}
		}

		const chip = (condition: Condition, index: number, group?: number) => {
			const property = propertyIn(props, condition.key)
			if (property === undefined) return null
			const popover = popoverOf(group, index)
			const id = h.id("condition", popover)
			const inGroup = group === undefined ? {} : { group }
			const value = takesValue(condition.op) ? valueText(property, condition.value, localeOf(h, props.locale)) : ""
			return h.span
				.key(popover)
				.attrs(sx(styles.chip, incomplete(condition) && styles.chipIncomplete))
				.children(
					PopoverTrigger(h, { target: id, style: styles.chipButton })
						.attrs({ "aria-label": t(h, "filter.describeconditionEditFilter", { describeCondition: describeCondition(property, condition, localeOf(h, props.locale)) }) })
						.children(
							// word breaks between key, operator and value; the inline flex drops them
							h.span.attrs(sx(styles.chipKey)).children(property.label),
							" ",
							h.span.attrs(sx(styles.chipOp)).children(operatorLabel(property, condition.op)),
							value !== "" && " ",
							value !== "" && h.span.children(value),
						),
					h.button
						.attrs({ type: "button", "aria-label": t(h, "filter.removeFilterLabel", { label: property.label }), ...sx(styles.chipRemove) })
						.on("click", FilterBarMessage.RemovedCondition({ index, ...inGroup }))
						.children("×"),
					Popover(h, {
						id,
						open: model.open === popover,
						onOpenChange: (open) => FilterBarMessage.ToggledPopover({ popover, open }),
						label: t(h, "filter.labelFilter", { label: property.label }),
						children: [
							h.div.attrs(sx(styles.panel)).children(
								h.p.attrs(sx(styles.panelTitle)).children(property.label),
								operatorsFor(property).length > 1 &&
									h.select
										.attrs({ "aria-label": t(h, "filter.operator"), ...sx(styles.field) })
										.value(condition.op)
										.on("change", ({ value }) =>
											FilterBarMessage.ChangedOperator({ index, op: value as FilterOperator, ...inGroup }),
										)
										.children(
											...operatorsFor(property).map((op) =>
												h.option.attrs({ value: op }).children(operatorLabel(property, op)),
											),
										),
								valueEditor(index, property, condition, group),
								h.div.attrs(sx(styles.row)).children(
									h.button
										.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost", tone: "danger" })) })
										.on("click", FilterBarMessage.RemovedCondition({ index, ...inGroup }))
										.children(t(h, "filter.remove")),
								),
							),
						],
					}),
				)
		}

		const groups = filter.groups ?? []
		/** what the top level joins: its conditions and its groups */
		const parts = filter.conditions.length + groups.length

		const matchSelect = (match: Filter["match"], group: number | undefined) =>
			h.select
				.attrs({
					"aria-label": group === undefined ? t(h, "filter.match") : t(h, "filter.groupGroupMatch", { group: group + 1 }),
					...sx(styles.match),
				})
				.value(match)
				.on("change", ({ value }) =>
					FilterBarMessage.ChangedMatch({ match: value === "any" ? "any" : "all", ...(group === undefined ? {} : { group }) }),
				)
				.children(
					h.option.attrs({ value: "all" }).children(group === undefined ? t(h, "filter.matchAll") : t(h, "filter.allOf")),
					h.option.attrs({ value: "any" }).children(group === undefined ? t(h, "filter.matchAny") : t(h, "filter.anyOf")),
				)

		/** the list of fields to filter on: a new condition at the top, or in a group */
		const propertyPicker = (group: number | undefined) =>
			h.div.attrs(sx(styles.panel)).children(
				h.input
					.attrs({
						type: "search",
						placeholder: t(h, "filter.filterBy"),
						"aria-label": t(h, "filter.findAField"),
						...sx(styles.field),
					})
					.value(model.query)
					.on("input", ({ value }) => FilterBarMessage.UpdatedQuery({ query: value })),
				h.div.attrs(sx(styles.choices)).children(
					...addable.map((p) =>
						h.button
							.key(p.key)
							.attrs({ type: "button", ...sx(styles.property) })
							.on("click", FilterBarMessage.AddedCondition({ key: p.key, ...(group === undefined ? {} : { group }) }))
							.children(
								h.span.attrs({ "aria-hidden": "true", ...sx(styles.kindGlyph) }).children(kindGlyph[p.kind]),
								p.label,
							),
					),
					addable.length === 0 && h.span.attrs(sx(styles.note)).children(t(h, "filter.noMatches")),
				),
				group === undefined &&
					h.button
						.attrs({ type: "button", ...sx(styles.property, styles.addGroup) })
						.on("click", FilterBarMessage.AddedGroup())
						.children(
							h.span.attrs({ "aria-hidden": "true", ...sx(styles.kindGlyph) }).children("( )"),
							t(h, "filter.addAGroup"),
						),
			)

		/** a group: its own any/all, its chips, a picker to add to it, and a button to remove it */
		const groupBox = (group: FilterGroup, g: number) => {
			const pickerId = h.id("group-add", String(g))
			const popover = `gadd${g}`
			return h.span
				.key(`group-${g}`)
				.attrs({ role: "group", "aria-label": t(h, "filter.filterGroupG", { g: g + 1 }), ...sx(styles.group) })
				.children(
					group.conditions.length > 1 && matchSelect(group.match, g),
					...group.conditions.map((condition, index) => chip(condition, index, g)),
					PopoverTrigger(h, { target: pickerId, style: styles.groupButton })
						.attrs({ "aria-label": t(h, "filter.addAFilterTo", { g: g + 1 }) })
						.children(group.conditions.length === 0 ? t(h, "filter.addAFilter") : "+"),
					Popover(h, {
						id: pickerId,
						open: model.open === popover,
						onOpenChange: (open) => FilterBarMessage.ToggledPopover({ popover, open }),
						label: t(h, "filter.addAFilterTo", { g: g + 1 }),
						children: [propertyPicker(g)],
					}),
					h.button
						.attrs({ type: "button", "aria-label": t(h, "filter.removeFilterGroupG", { g: g + 1 }), ...sx(styles.groupButton) })
						.on("click", FilterBarMessage.RemovedGroup({ group: g }))
						.children("×"),
				)
		}

		return h.div.attrs({ role: "search", "aria-label": t(h, "filter.filterLabel", { label: props.label }), ...sx(styles.root) }).children(
			(props.views ?? []).length > 0 &&
				h.nav.attrs({ "aria-label": t(h, "filter.labelViews", { label: props.label }), ...sx(styles.views) }).children(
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
								v.shared && h.span.attrs(sx(styles.shared)).children(t(h, "filter.shared")),
								v.id === props.view &&
									unsaved &&
									h.span.attrs({ role: "img", "aria-label": t(h, "filter.unsavedChanges"), ...sx(styles.dirty) }),
							),
					),
				),
			h.div.attrs(sx(styles.bar)).children(
				...filter.conditions.map((condition, index) => chip(condition, index)),
				...groups.map((group, g) => groupBox(group, g)),
				parts > 1 && matchSelect(filter.match, undefined),
				PopoverTrigger(h, { target: addId, style: buttonStyle({ size: "sm", emphasis: "ghost" }) })
					.children(parts === 0 ? t(h, "filter.filter") : t(h, "filter.filter2")),
				Popover(h, {
					id: addId,
					open: model.open === "add",
					onOpenChange: (open) => FilterBarMessage.ToggledPopover({ popover: "add", open }),
					label: t(h, "filter.addAFilter2"),
					children: [propertyPicker(undefined)],
				}),
				parts > 0 &&
					h.button
						.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
						.on("click", FilterBarMessage.ClearedFilter())
						.children(t(h, "filter.clear")),
				unsaved &&
					props.locked === undefined &&
					h.button
						.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
						.on("click", FilterBarMessage.ClickedResetView())
						.children(t(h, "filter.reset")),
				unsaved &&
					props.locked === undefined &&
					h.button
						.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", tone: "primary", emphasis: "soft" })) })
						.on("click", FilterBarMessage.ClickedSaveView())
						.children(active?.shared === true ? t(h, "filter.saveForEveryone") : t(h, "filter.save")),
				parts > 0 &&
					props.locked === undefined &&
					props.saveAs !== false &&
					h.div.key("save-view").attrs(sx(styles.saveView)).children(
						PopoverTrigger(h, { target: saveId, style: buttonStyle({ size: "sm", emphasis: "ghost" }) })
							.children(t(h, "filter.saveAsView")),
						Popover(h, {
							id: saveId,
							open: model.open === "save",
							onOpenChange: (open) => FilterBarMessage.ToggledPopover({ popover: "save", open }),
							label: t(h, "filter.saveAsANew"),
							children: [
								h.form
									.attrs({ "aria-busy": saving ? "true" : undefined, ...sx(styles.panel) })
									.on("submit", FilterBarMessage.SubmittedNewView({}))
									.children(
										h.input
											.attrs({
												type: "text",
												placeholder: t(h, "filter.viewName"),
												"aria-label": t(h, "filter.viewName"),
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
													.children(ButtonLabel(h, saving, t(h, "filter.saveView"), t(h, "filter.saving"))),
											),
									),
							],
						}),
					),
				props.locked !== undefined && h.span.attrs(sx(styles.note)).children(props.locked),
				h.span
						.attrs({ role: "status", ...sx(liveRegion.quiet, styles.count) })
						.children(
							props.count !== undefined ? formatCount(h, props.count, !isEmptyFilter(filter) || props.count.shown < props.count.total, localeOf(h, props.locale)) : null,
						),
			),
		)
	},
})

// --- the view toolbar --------------------------------------------------------------------------------

// View Toolbar: the bar over a record view. The first row holds the saved views as tabs (a dot marks
// unsaved changes; Reset, Save and Save as new appear beside them) and the layout switcher (a
// segmented control, a menu when the bar is narrow). The second row holds the filter chips, the
// Sort, Group and Fields menus, and the count. The toolbar owns nothing about the view: every change
// is `RequestedView` with the whole next View, so the app passes it back as `view`, and the same
// View goes to whichever record view `view.layout` names.
//
//   ViewToolbar(h, { props: { label: "Deals", fields, view: model.view, views, active: model.active,
//     layouts: ["table", "board", "calendar"], count: { shown: 12, total: 48 }, can: ["editFields"] },
//     onEmit: { RequestedView: ({ view }) => ..., RequestedSelectView: ({ view }) => ..., ... } })

const layoutNames: Record<ViewLayout, string> = {
	table: "Table",
	list: "List",
	board: "Board",
	calendar: "Calendar",
	gallery: "Gallery",
	timeline: "Timeline",
	form: "Form",
}

/** A short mark for each layout, as the layout switcher shows it. */
export const layoutGlyph: Record<ViewLayout, string> = {
	table: "▦",
	list: "☰",
	board: "▥",
	calendar: "▣",
	gallery: "◫",
	timeline: "≡",
	form: "✎",
}

/** Layouts that group their records: a list's sections, a board's columns, a grid's group rows. */
const groupingLayouts: ReadonlyArray<ViewLayout> = ["table", "list", "board"]

/** Fields a view can group by: one choice per record. */
export const groupable = (field: Property) => ["select", "person", "checkbox", "relation"].includes(valueKind(field))

/** Fields a view can sort by: all but files. */
export const sortable = (field: Property) => valueKind(field) !== "attachment"

const TITLE_FIELD: Property = { key: "title", label: "Title", kind: "text" }

export const ViewToolbarAction = Schema.Literals(["editFields", "shareViews"])
export type ViewToolbarAction = typeof ViewToolbarAction.Type

export const ViewToolbarProps = Schema.Struct({
	/** what the view shows, for accessible names: "Deals" */
	label: Schema.String,
	/** this toolbar's id for agents, unique on the page; `view:<label>` by default */
	agentId: Schema.optional(Schema.String),
	/** the fields the view can filter, sort, group and show */
	fields: Schema.Array(Property),
	/** the view as shown now; every change comes back as `RequestedView` */
	view: ViewInput,
	/** the saved views the switcher lists */
	views: Schema.optional(Schema.Array(SavedView)),
	/** the saved view being shown, by id; null when the view is unsaved */
	active: Schema.optional(Schema.NullOr(Schema.String)),
	/** the layouts the switcher offers, in order; every layout by default */
	layouts: Schema.optional(Schema.Array(ViewLayout)),
	/** how many records pass the filter, of how many; leave it out while they load, so it never reads "0" */
	count: Schema.optional(Schema.Struct({
		shown: Schema.Number,
		total: Schema.Number,
		/** what it counts, in the app's word: { one: "deal", other: "deals" }; records by default */
		noun: Schema.optional(Schema.Struct({ one: Schema.String, other: Schema.String })),
	})),
	/** why saved views can't be changed here: "Views are locked" */
	locked: Schema.optional(Schema.String),
	/** Pass null before saving, then return the outcome for each new view request. */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
	/** the locale numbers and dates are formatted in; the browser's by default */
	locale: Schema.optional(Schema.String),
	/**
	 * "editFields" offers New field and Edit field in the Fields menu; "shareViews" offers sharing a
	 * saved view with everyone, and making a shared one private again
	 */
	can: Schema.optional(Can(["editFields", "shareViews"])),
	/**
	 * one Display button in place of the layout switch and the Sort, Group and Fields menus: a panel
	 * with the layouts, grouping and sub-grouping, ordering, and the fields as toggles. The filter row
	 * keeps to filters.
	 */
	display: Schema.optional(Schema.Boolean),
})
export type ViewToolbarProps = typeof ViewToolbarProps.Type

export const ViewToolbarModel = Schema.Struct({
	/** the Save as new popover is open */
	naming: Schema.Boolean,
	name: Schema.String,
	/** the saved view whose tab is a name field now, and what's typed in it */
	renaming: Schema.optional(Schema.NullOr(Schema.String)),
	rename: Schema.optional(Schema.String),
	/** the saved view waiting for its delete to be confirmed */
	deleting: Schema.optional(Schema.NullOr(Schema.String)),
	/** the sort panel is open */
	sorting: Schema.optional(Schema.Boolean),
	/** the Display panel is open */
	displaying: Schema.optional(Schema.Boolean),
	saving: Schema.NullOr(Schema.String),
	saveError: Schema.NullOr(Schema.String),
	/** a per-instance prefix for save requests, re-seeded on restore; `seq` counts requests under it */
	nonce: Schema.String,
	seq: Schema.Number,
})
export type ViewToolbarModel = typeof ViewToolbarModel.Type

const SortDirection = Schema.Literals(["asc", "desc"])

export const ViewToolbarMessage = UiSchema.TaggedEnum({
	ClickedView: { view: Schema.String },
	PickedLayout: { layout: ViewLayout },
	PickedSortField: { key: Schema.String },
	PickedSortDirection: { direction: SortDirection },
	PickedClearSort: {},
	/** the sort panel opened or closed */
	ToggledSortPanel: { open: Schema.Boolean },
	/** a sort level's field or direction changed, it moved, or it went */
	ChangedSortField: { index: Schema.Number, key: Schema.String },
	ChangedSortDirection: { index: Schema.Number, direction: SortDirection },
	ClickedMoveSortUp: { index: Schema.Number },
	ClickedRemoveSort: { index: Schema.Number },
	/** a field added as the last sort level */
	PickedAddSort: { key: Schema.String },
	PickedGroup: { key: Schema.NullOr(Schema.String) },
	PickedSubGroup: { key: Schema.NullOr(Schema.String) },
	/** the Display panel opened or closed */
	ToggledDisplayPanel: { open: Schema.Boolean },
	ToggledField: { key: Schema.String, shown: Schema.Boolean },
	PickedShowAllFields: {},
	PickedHideAllFields: {},
	PickedEditField: { key: Schema.NullOr(Schema.String) },
	ChangedFilterChips: { filter: Filter },
	/** an agent's change to some parts of the view; the rest stays */
	RequestedView: { view: ViewInput },
	ClickedSaveView: {},
	ToggledSaveAs: { open: Schema.Boolean },
	UpdatedViewName: { name: Schema.String },
	SubmittedNewView: { label: Schema.optional(Schema.String) },
	SettledNewView: { outcome: Outcome },
	ClickedResetView: {},
	/** the delete itself: from the confirmation, or an agent a person approved */
	ClickedDeleteView: { view: Schema.String },
	/** "Delete view" in a view's menu: asks to confirm first */
	PickedDeleteView: { view: Schema.String },
	ClickedKeepView: {},
	ClickedRenameView: { view: Schema.String },
	UpdatedRename: { name: Schema.String },
	/** Enter or leaving the name field keeps the new name; an agent names the view and the name */
	SubmittedRename: { view: Schema.optional(Schema.String), label: Schema.optional(Schema.String) },
	/** Escape in the name field: keep the old name */
	CancelledRename: {},
	ClickedDuplicateView: { view: Schema.String },
	ClickedShareView: { view: Schema.String, shared: Schema.Boolean },
})
export type ViewToolbarMessage = typeof ViewToolbarMessage.Type

export const ViewToolbarEvents = UiSchema.TaggedEnum({
	/** the person changed the view (layout, filter, sort, grouping, fields); pass it back as `view` */
	RequestedView: { view: View },
	/** show this saved view */
	RequestedSelectView: { view: Schema.String },
	/** save `config` to the view (null: a new view named `label`) */
	RequestedSaveView: {
		view: Schema.NullOr(Schema.String),
		label: Schema.String,
		config: View,
		/** Present for a new view when the app supplies `outcome`. */
		request: Schema.optional(Schema.String),
	},
	/** delete this saved view */
	RequestedDeleteView: { view: Schema.String },
	/** give this saved view a new name; pass the renamed view back in `views` */
	RequestedRenameView: { view: Schema.String, label: Schema.String },
	/** share this saved view with everyone (true), or make it the person's own again (false) */
	RequestedShareView: { view: Schema.String, shared: Schema.Boolean },
	/** open the field editor on this field, or on a new one (null) */
	RequestedEditField: { key: Schema.NullOr(Schema.String) },
})
export type ViewToolbarEvents = typeof ViewToolbarEvents.Type

const offeredLayouts = (props: ViewToolbarProps): ReadonlyArray<ViewLayout> =>
	props.layouts !== undefined && props.layouts.length > 0 ? props.layouts : ViewLayout.literals

const activeViewOf = (props: ViewToolbarProps) => (props.views ?? []).find((v) => v.id === props.active)

/** The whole view the toolbar shows: `view`, filled in, in the active view's layout when it names none. */
export const toolbarView = (props: ViewToolbarProps): View =>
	viewOf(props.view, activeViewOf(props)?.view.layout ?? offeredLayouts(props)[0] ?? "table")

/** Whether the shown view differs from the active saved view: its unsaved changes. */
export const toolbarUnsaved = (props: ViewToolbarProps): boolean => {
	const active = activeViewOf(props)
	return active !== undefined && !sameView(active.view, toolbarView(props))
}

const fieldIn = (props: ViewToolbarProps, key: string) =>
	key === TITLE_FIELD.key ? TITLE_FIELD : props.fields.find((f) => f.key === key)

const checkView = (props: ViewToolbarProps, view: ViewInput): string | undefined => {
	if (view.layout !== undefined && !offeredLayouts(props).includes(view.layout)) {
		return `This view offers ${offeredLayouts(props).join(", ")}, not ${view.layout}.`
	}
	for (const sort of view.sort ?? []) {
		if (fieldIn(props, sort.key) === undefined) return `There's no field ${sort.key} to sort by.`
	}
	if (view.groupBy != null) {
		const field = props.fields.find((f) => f.key === view.groupBy)
		if (field === undefined || !groupable(field)) {
			return `${view.groupBy} can't group records; pick one of ${props.fields.filter(groupable).map((f) => f.key).join(", ")}.`
		}
	}
	for (const key of [...(view.hidden ?? []), ...(view.order ?? [])]) {
		if (props.fields.every((f) => f.key !== key)) return `There's no field ${key}.`
	}
	return view.filter === undefined ? undefined : checkFilterOn(props.fields, view.filter)
}

const describeSort = (props: ViewToolbarProps, view: View) =>
	view.sort.flatMap((s) => {
		const field = fieldIn(props, s.key)
		return field === undefined ? [] : [`${field.label} ${s.direction === "asc" ? "ascending" : "descending"}`]
	})

const ViewToolbarAgent = Agent.contract({
	component: "ViewToolbar",
	message: ViewToolbarMessage,
	id: (props: ViewToolbarProps) => props.agentId ?? `view:${props.label}`,
	label: (_model: ViewToolbarModel, props) => `${props.label} view`,
	snapshot: {
		schema: Schema.Struct({
			view: View,
			filter: Schema.Array(Schema.String),
			sort: Schema.Array(Schema.String),
			layouts: Schema.Array(Schema.String),
			active: Schema.NullOr(Schema.String),
			views: Schema.Array(Schema.Struct({ id: Schema.String, label: Schema.String, shared: Schema.Boolean })),
			unsaved: Schema.Boolean,
			fields: Schema.Array(
				Schema.Struct({
					key: Schema.String,
					label: Schema.String,
					kind: Schema.String,
					hidden: Schema.Boolean,
					groupable: Schema.Boolean,
					ops: Schema.Array(Schema.String),
				}),
			),
			count: Schema.NullOr(Schema.Struct({ shown: Schema.Number, total: Schema.Number })),
			locked: Schema.NullOr(Schema.String),
			canEditFields: Schema.Boolean,
		}),
		from: (_model, props) => {
			const view = toolbarView(props)
			return {
				view,
				filter: describeFilter([TITLE_FIELD, ...props.fields], view.filter, props.locale),
				sort: describeSort(props, view),
				layouts: [...offeredLayouts(props)],
				active: props.active ?? null,
				views: (props.views ?? []).map((v) => ({ id: v.id, label: v.label, shared: v.shared === true })),
				unsaved: toolbarUnsaved(props),
				fields: props.fields.map((f) => ({
					key: f.key,
					label: f.label,
					kind: f.kind,
					hidden: view.hidden.includes(f.key),
					groupable: groupable(f),
					ops: [...operatorsFor(f)],
				})),
				count: props.count ?? null,
				locked: props.locked ?? null,
				canEditFields: allows(props.can, "editFields"),
			}
		},
	},
	actions: {
		RequestedView: {
			description:
				"Change parts of the view; the rest stays. view: { layout?, filter?: { conditions: [{ key, op, value }], match }, sort?: [{ key, direction: asc|desc }], groupBy?: key|null, hidden?: [keys] }",
			check: (_model, props, message: { readonly view: ViewInput }) => checkView(props, message.view),
			settled: (_model, props, message: { readonly view: ViewInput }) =>
				sameView(toolbarView(props), { ...toolbarView(props), ...message.view }),
		},
		PickedLayout: {
			description: "Show the records in another layout",
			check: (_model, props, message: { readonly layout: ViewLayout }) =>
				offeredLayouts(props).includes(message.layout) ? undefined : `This view offers ${offeredLayouts(props).join(", ")}.`,
		},
		ClickedView: {
			description: "Switch to a saved view by id",
			enabled: (_model, props) => (props.views ?? []).length > 0,
			check: (_model, props, message: { readonly view: string }) =>
				(props.views ?? []).some((v) => v.id === message.view) ? undefined : `There's no view ${message.view}.`,
		},
		ClickedSaveView: {
			description: "Save the view as it is now to the active saved view (shared views change for everyone)",
			enabled: (_model, props) => props.locked === undefined && activeViewOf(props) !== undefined,
			consequential: (_model, props) => activeViewOf(props)?.shared === true,
			targetOf: (_model, props) => ({ view: props.active ?? null }),
		},
		SubmittedNewView: {
			description: "Save the view as it is now as a new view named label",
			enabled: (model, props) => props.locked === undefined && model.saving === null,
		},
		ClickedResetView: {
			description: "Undo the unsaved changes to the active view",
			enabled: (_model, props) => toolbarUnsaved(props),
		},
		ClickedDeleteView: {
			description: "Delete a saved view",
			consequential: true,
			enabled: (_model, props) => props.locked === undefined && (props.views ?? []).length > 0,
			targetOf: (_model, _props, message: { readonly view: string }) => ({ view: message.view }),
		},
		SubmittedRename: {
			description: "Rename a saved view: { view: its id, label: the new name }",
			enabled: (_model, props) => props.locked === undefined && (props.views ?? []).length > 0,
			check: (_model, props, message: { readonly view?: string | undefined; readonly label?: string | undefined }) =>
				message.view === undefined || !(props.views ?? []).some((v) => v.id === message.view)
					? `There's no view ${message.view ?? ""}.`
					: (message.label ?? "").trim() === ""
						? "Give the view a name."
						: undefined,
		},
		ClickedDuplicateView: {
			description: "Copy a saved view as a new view named after it",
			enabled: (_model, props) => props.locked === undefined && (props.views ?? []).length > 0,
			check: (_model, props, message: { readonly view: string }) =>
				(props.views ?? []).some((v) => v.id === message.view) ? undefined : `There's no view ${message.view}.`,
		},
		ClickedShareView: {
			description: "Share a saved view with everyone (shared: true), or make it private again (false)",
			consequential: true,
			enabled: (_model, props) => props.locked === undefined && allows(props.can, "shareViews"),
			check: (_model, props, message: { readonly view: string }) =>
				(props.views ?? []).some((v) => v.id === message.view) ? undefined : `There's no view ${message.view}.`,
			targetOf: (_model, _props, message: { readonly view: string }) => ({ view: message.view }),
		},
		PickedEditField: {
			description: "Open the field editor on a field by key, or on a new field (null)",
			enabled: (_model, props) => allows(props.can, "editFields"),
			check: (_model, props, message: { readonly key: string | null }) =>
				message.key === null || props.fields.some((f) => f.key === message.key)
					? undefined
					: `There's no field ${message.key}.`,
		},
	},
})

// a scrolling tab row's end fades while more tabs lie past it; a row that fits has no timeline, so no fade
const tabsFade = stylex.keyframes({ from: { maskPosition: "-32px 0" }, to: { maskPosition: "0 0" } })
const tabsFadeRtl = stylex.keyframes({ from: { maskPosition: "0 0" }, to: { maskPosition: "-32px 0" } })

const bar = stylex.create({
	root: {
		containerType: "inline-size",
		display: "flex",
		flexDirection: "column",
		color: color.fg,
		fontSize: font.sm,
		minWidth: 0,
	},
	// one line at every width: the tabs scroll, and the actions and the view menu stay at the end
	top: {
		display: "flex",
		flexWrap: "nowrap",
		alignItems: "center",
		columnGap: space.sm,
		rowGap: space.sm,
		minHeight: 40,
		paddingBottom: space.sm,
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
	},
	tabs: {
		display: "flex",
		alignItems: "center",
		gap: 2,
		minWidth: 0,
		flexGrow: 1,
		flexShrink: 1,
		flexBasis: "auto",
		overflowX: "auto",
		overscrollBehaviorX: "contain",
		scrollbarWidth: "none",
		// the end fades while more tabs lie past it, and stops fading once scrolled there
		maskImage: { default: "linear-gradient(to right, black calc(100% - 32px), transparent)", ":dir(rtl)": "linear-gradient(to left, black calc(100% - 32px), transparent)" },
		maskSize: "calc(100% + 32px) 100%",
		maskRepeat: "no-repeat",
		maskPosition: { default: "0 0", ":dir(rtl)": "-32px 0" },
		animationName: { default: tabsFade, ":dir(rtl)": tabsFadeRtl },
		animationTimingFunction: "linear",
		animationFillMode: "both",
		animationTimeline: "scroll(self inline)",
		// room for the focus ring inside the scroller
		padding: 2,
		margin: -2,
	},
	tab: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.sm,
		flexShrink: 0,
		boxSizing: "border-box",
		height: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		paddingInline: space.md,
		borderRadius: corner.control,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: "transparent",
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontFamily: "inherit",
		fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" },
		fontWeight: 500,
		whiteSpace: "nowrap",
		cursor: "pointer",
		transitionProperty: "background-color, color, border-color, box-shadow",
		transitionDuration: { default: motion.fast, "@media (prefers-reduced-motion: reduce)": "0s" },
		transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: 1,
	},
	tabActive: {
		borderColor: color.line,
		backgroundColor: { default: color.panel, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.panel } },
		boxShadow: elevation.control,
		color: color.fg,
	},
	sharedMark: { flexShrink: 0, width: 14, height: 14, color: color.faint },
	sharedStroke: { fill: "none", stroke: "currentColor", strokeWidth: `calc(${icon.stroke} * 1.3 / 1.5)`, strokeLinecap: "round" },
	dirty: { width: 6, height: 6, flexShrink: 0, borderRadius: corner.pill, backgroundColor: color.info },
	actions: { display: "flex", alignItems: "center", gap: space.xs, flexShrink: 0 },
	divider: { width: 1, height: 16, flexShrink: 0, backgroundColor: color.line, marginInline: space.xs },
	// the segmented layout switcher needs room; beside saved views it becomes a menu sooner
	wide: { display: { default: "flex", "@container (max-width: 1023px)": "none" }, flexShrink: 0 },
	narrow: { display: { default: "none", "@container (max-width: 1023px)": "flex" }, flexShrink: 0 },
	wideAlone: { display: { default: "flex", "@container (max-width: 559px)": "none" }, flexShrink: 0 },
	narrowAlone: { display: { default: "none", "@container (max-width: 559px)": "flex" }, flexShrink: 0 },
	controls: {
		display: "flex",
		alignItems: "flex-start",
		flexWrap: "wrap",
		columnGap: space.sm,
		rowGap: space.xs,
		paddingTop: space.sm,
	},
	controlsAlone: { paddingTop: 0 },
	filter: { flexGrow: 1, flexShrink: 1, flexBasis: "auto", minWidth: 0 },
	menus: {
		display: "flex",
		alignItems: "center",
		justifyContent: { default: "flex-end", "@container (max-width: 559px)": "flex-start" },
		gap: space.xs,
		flexWrap: "wrap",
		minHeight: 32,
		marginInlineStart: { default: "auto", "@container (max-width: 559px)": 0 },
	},
	count: {
		display: "inline-flex",
		alignItems: "center",
		height: 28,
		paddingInlineStart: space.sm,
		color: color.faint,
		fontVariantNumeric: "tabular-nums",
		whiteSpace: "nowrap",
	},
	locked: { color: color.faint, fontSize: font.xs, whiteSpace: "nowrap" },
	panel: { display: "flex", flexDirection: "column", gap: space.md, padding: space.md, minWidth: 260 },
	panelTitle: { margin: 0, fontSize: font.sm, fontWeight: 600, letterSpacing: "-0.01em" },
	panelHint: { margin: 0, color: color.muted, fontSize: font.xs, lineHeight: 1.45 },
	input: {
		boxSizing: "border-box",
		width: "100%",
		height: density.control,
		paddingInline: space.md,
		borderRadius: corner.control,
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: { default: color.controlLine, ":focus": color.fg },
		backgroundColor: color.panel,
		boxShadow: { default: "none", ":focus": `0 0 0 3px color-mix(in srgb, ${color.fg} 8%, transparent)` },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" },
		outline: { default: "none", ":focus": "2px solid transparent" },
	},
	error: { margin: 0, color: color.danger, fontSize: font.sm },
	row: { display: "flex", alignItems: "center", justifyContent: "flex-end", gap: space.sm },
	saveAs: { display: "contents" },
	renameInput: {
		width: "14ch",
		cursor: "text",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	confirm: { flexWrap: "wrap" },
	// a delete confirmation takes its own line under the tabs
	topWrap: { flexWrap: "wrap" },
	confirmText: { color: color.fg, fontWeight: 500, whiteSpace: "nowrap" },
	sortPopover: { maxWidth: "calc(100vw - 16px)" },
	displayPanel: { width: 340, maxWidth: "100%", boxSizing: "border-box", gap: space.lg },
	layoutTiles: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(84px, 1fr))", gap: space.sm },
	layoutTile: {
		display: "flex", flexDirection: "column", alignItems: "center", gap: space.xs, paddingBlock: space.md, paddingInline: space.sm,
		borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: `calc(${corner.card} - 4px)`,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } }, color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontFamily: "inherit", fontSize: font.sm, fontWeight: 500, cursor: "pointer",
		transitionProperty: "background-color, color, border-color", transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` }, outlineOffset: 1,
	},
	layoutTileOn: { backgroundColor: { default: color.selected, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.selected } }, color: color.fg, borderColor: color.controlLine },
	layoutTileGlyph: { fontSize: font.base, lineHeight: 1 },
	displayRow: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md, minWidth: 0 },
	displayLabel: { color: color.muted, fontSize: font.sm, whiteSpace: "nowrap" },
	displaySelect: { width: "auto", minWidth: 0, maxWidth: 170, flexShrink: 1 },
	displayOrdering: { display: "flex", alignItems: "center", gap: space.xs, minWidth: 0 },
	displayProps: { display: "flex", flexDirection: "column", gap: space.sm, paddingTop: space.md, borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	displayChips: { display: "flex", flexWrap: "wrap", gap: space.xs },
	displayChip: {
		height: `calc(${density.control} - 6px)`, paddingInline: space.md, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.control,
		backgroundColor: "transparent", color: { default: color.faint, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } }, fontFamily: "inherit", fontSize: font.xs, fontWeight: 500, cursor: "pointer",
		transitionProperty: "background-color, color", transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` }, outlineOffset: 1,
	},
	displayChipOn: { backgroundColor: color.selected, color: color.fg, borderColor: color.controlLine },
	sortList: { display: "flex", flexDirection: "column", gap: space.sm, margin: 0, padding: 0, listStyle: "none" },
	sortRow: {
		display: "grid",
		gridTemplateColumns: "56px minmax(0, 1fr) minmax(0, 0.8fr) auto auto",
		alignItems: "center",
		gap: space.xs,
		minWidth: { default: 380, "@media (max-width: 479px)": 0 },
	},
	sortRank: { color: color.faint, fontSize: font.xs, whiteSpace: "nowrap" },
	sortField: { minWidth: 0 },
	sortDirection: { minWidth: 0 },
	sortFoot: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.sm },
	sortAdd: { width: "auto", flexGrow: 1, maxWidth: 220, color: color.muted },
	iconButton: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		width: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		height: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover:not([aria-disabled])": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.muted, ":hover:not([aria-disabled])": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontFamily: "inherit",
		fontSize: font.sm,
		cursor: { default: "pointer", ":is([aria-disabled])": "default" },
		opacity: { default: 1, ":is([aria-disabled])": 0.35 },
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
})

/** How a direction reads for a field: "A → Z" for text, "1 → 9" for numbers, "Old → new" for dates. */
const directionLabel = (field: Property | undefined, direction: "asc" | "desc") => {
	const kind = field === undefined ? "text" : valueKind(field)
	const [from, to] =
		kind === "number" || kind === "rating"
			? ["1", "9"]
			: kind === "date"
				? ["Old", "new"]
				: kind === "checkbox"
					? ["☐", "☑"]
					: kind === "select" || kind === "person"
						? ["First", "last"]
						: ["A", "Z"]
	return direction === "asc" ? `${from} → ${to}` : `${to.charAt(0).toUpperCase()}${to.slice(1)} → ${from.toLowerCase()}`
}


const RenameInput = Html.ref("ViewToolbar.rename", "input")
const ViewTab = Html.ref("ViewToolbar.tab", "button")
const silent = () => Component.noop

/** "Pipeline copy", then "Pipeline copy 2", so a duplicate never takes a name in use. */
export const copyName = (label: string, taken: ReadonlyArray<string>) => {
	const base = `${label} copy`
	const lower = new Set(taken.map((t) => t.toLowerCase()))
	if (!lower.has(base.toLowerCase())) return base
	let n = 2
	while (lower.has(`${base} ${n}`.toLowerCase())) n++
	return `${base} ${n}`
}

export const ViewToolbar = Html.component({
	name: "ViewToolbar",
	props: ViewToolbarProps,
	model: ViewToolbarModel,
	message: ViewToolbarMessage,
	events: ViewToolbarEvents,
	reads: { locale: localeSource },
	restore: (model) => ({
		...model,
		naming: false,
		saving: null,
		renaming: null,
		deleting: null,
		sorting: false,
		displaying: false,
		nonce: makeRequestNonce(),
		seq: 0,
	}),
}).make({
	init: () => ({
		naming: false,
		name: "",
		saving: null,
		saveError: null,
		renaming: null,
		rename: "",
		deleting: null,
		sorting: false,
		nonce: makeRequestNonce(),
		seq: 0,
	}),
	subscriptions: ($) => {
		const outcome = $.props.outcome
		return [
			ViewToolbarAgent($),
			outcome != null &&
				outcome._tag !== "Pending" &&
				outcome.request === $.model.saving &&
				Subscription.make("save-view-outcome", outcome.request, () =>
					Stream.make(ViewToolbarMessage.SettledNewView({ outcome })),
				),
		]
	},
	update: ($, message) => {
		const props = $.props
		const model = $.model
		const view = toolbarView(props)
		const active = activeViewOf(props)
		const change = (next: View) => (sameView(next, view) ? $.model : $.emit(ViewToolbarEvents.RequestedView({ view: next })))
		const primary = view.sort[0]

		return ViewToolbarMessage.match(message, {
			ClickedView: ({ view: id }) =>
				id === props.active || !(props.views ?? []).some((v) => v.id === id)
					? $.model
					: $.emit(ViewToolbarEvents.RequestedSelectView({ view: id })),
			PickedLayout: ({ layout }) =>
				offeredLayouts(props).includes(layout) ? change({ ...view, layout }) : $.model,
			PickedSortField: ({ key }) =>
				fieldIn(props, key) === undefined
					? $.model
					: change({
							...view,
							sort: [
								{ key, direction: view.sort.find((s) => s.key === key)?.direction ?? primary?.direction ?? "asc" },
								...view.sort.filter((s) => s.key !== key),
							],
						}),
			PickedSortDirection: ({ direction }) =>
				primary === undefined ? $.model : change({ ...view, sort: [{ ...primary, direction }, ...view.sort.slice(1)] }),
			PickedClearSort: () => change({ ...view, sort: [] }),
			ToggledSortPanel: ({ open }) => (open === (model.sorting === true) ? $.model : $.evolve({ sorting: open })),
			ChangedSortField: ({ index, key }) => {
				const level = view.sort[index]
				if (level === undefined || fieldIn(props, key) === undefined) return $.model
				// a field sorts once: picking one already in the stack moves it here
				const rest = view.sort.filter((s, i) => i === index || s.key !== key)
				return change({ ...view, sort: rest.map((s) => (s === level ? { ...s, key } : s)) })
			},
			ChangedSortDirection: ({ index, direction }) =>
				view.sort[index] === undefined
					? $.model
					: change({ ...view, sort: view.sort.map((s, i) => (i === index ? { ...s, direction } : s)) }),
			ClickedMoveSortUp: ({ index }) => {
				if (index <= 0 || index >= view.sort.length) return $.model
				const next = [...view.sort]
				const [moved] = next.splice(index, 1)
				next.splice(index - 1, 0, moved!)
				return change({ ...view, sort: next })
			},
			ClickedRemoveSort: ({ index }) => change({ ...view, sort: view.sort.filter((_, i) => i !== index) }),
			PickedAddSort: ({ key }) =>
				fieldIn(props, key) === undefined || view.sort.some((s) => s.key === key)
					? $.model
					: change({ ...view, sort: [...view.sort, { key, direction: "asc" }] }),
			PickedGroup: ({ key }) => {
				if (key === null) return change({ ...view, groupBy: null })
				const field = props.fields.find((f) => f.key === key)
				return field === undefined || !groupable(field) ? $.model : change({ ...view, groupBy: key })
			},
			PickedSubGroup: ({ key }) => {
				if (key === null) return change({ ...view, subGroupBy: null })
				const field = props.fields.find((f) => f.key === key)
				return field === undefined || !groupable(field) || key === view.groupBy ? $.model : change({ ...view, subGroupBy: key })
			},
			ToggledDisplayPanel: ({ open }) => (open === (model.displaying === true) ? $.model : $.evolve({ displaying: open })),
			ToggledField: ({ key, shown }) =>
				props.fields.every((f) => f.key !== key)
					? $.model
					: change({ ...view, hidden: shown ? view.hidden.filter((k) => k !== key) : [...view.hidden.filter((k) => k !== key), key] }),
			PickedShowAllFields: () => change({ ...view, hidden: [] }),
			PickedHideAllFields: () => change({ ...view, hidden: props.fields.map((f) => f.key) }),
			PickedEditField: ({ key }) =>
				!allows(props.can, "editFields") || (key !== null && props.fields.every((f) => f.key !== key))
					? $.model
					: $.emit(ViewToolbarEvents.RequestedEditField({ key })),
			ChangedFilterChips: ({ filter }) => change({ ...view, filter }),
			RequestedView: ({ view: parts }) =>
				checkView(props, parts) === undefined ? change(viewOf({ ...view, ...parts }, view.layout)) : $.model,
			ClickedSaveView: () =>
				active === undefined || props.locked !== undefined
					? $.model
					: $.emit(ViewToolbarEvents.RequestedSaveView({ view: active.id, label: active.label, config: view })),
			ToggledSaveAs: ({ open }) => (open === model.naming ? $.model : $.evolve({ naming: open })),
			UpdatedViewName: ({ name }) => (model.saving !== null ? $.model : $.evolve({ name, saveError: null })),
			SubmittedNewView: ({ label }) => {
				const name = (label ?? model.name).trim()
				if (name === "" || props.locked !== undefined || model.saving !== null) return $.model
				if (props.outcome === undefined) {
					return $.evolve({ naming: false, name: "" }).emit(
						ViewToolbarEvents.RequestedSaveView({ view: null, label: name, config: view }),
					)
				}
				const request = `${model.nonce}.${model.seq}`
				return $.evolve({ name: label ?? model.name, saving: request, saveError: null, seq: model.seq + 1 }).emit(
					ViewToolbarEvents.RequestedSaveView({ view: null, label: name, config: view, request }),
				)
			},
			SettledNewView: ({ outcome }) =>
				outcome.request !== model.saving || outcome._tag === "Pending"
					? $.model
					: outcome._tag === "Accepted"
						? $.evolve({ naming: false, name: "", saving: null, saveError: null })
						: $.evolve({ saving: null, saveError: outcome.reason }),
			ClickedResetView: () => (active === undefined ? $.model : change(viewOf(active.view, active.view.layout))),
			ClickedDeleteView: ({ view: id }) =>
				props.locked !== undefined || !(props.views ?? []).some((v) => v.id === id)
					? $.evolve({ deleting: null })
					: $.evolve({ deleting: null }).emit(ViewToolbarEvents.RequestedDeleteView({ view: id })),
			// a saved view can't come back, so the menu asks first
			PickedDeleteView: ({ view: id }) =>
				props.locked !== undefined || !(props.views ?? []).some((v) => v.id === id)
					? $.model
					: $.evolve({ deleting: id, renaming: null }),
			ClickedKeepView: () => $.evolve({ deleting: null }),
			ClickedRenameView: ({ view: id }) => {
				const saved = (props.views ?? []).find((v) => v.id === id)
				if (saved === undefined || props.locked !== undefined) return $.model
				return $.evolve({ renaming: id, rename: saved.label, deleting: null }).run(
					HtmlCommand.focus(RenameInput, silent),
				)
			},
			UpdatedRename: ({ name }) => (model.renaming == null ? $.model : $.evolve({ rename: name })),
			SubmittedRename: ({ view: named, label: typed }) => {
				const id = named ?? model.renaming
				if (id == null) return $.model
				const saved = (props.views ?? []).find((v) => v.id === id)
				const label = (typed ?? model.rename ?? "").trim()
				// focus goes back to the tab the name field stood in; an agent's rename moves no focus
				const closed = $.evolve({ renaming: null, rename: "" })
				const done = model.renaming === id ? closed.run(HtmlCommand.focus(ViewTab.at(id), silent)) : closed
				// an empty or unchanged name keeps the old one
				return saved === undefined || label === "" || label === saved.label || props.locked !== undefined
					? done
					: done.emit(ViewToolbarEvents.RequestedRenameView({ view: id, label }))
			},
			CancelledRename: () => {
				const id = model.renaming
				if (id == null) return $.model
				return $.evolve({ renaming: null, rename: "" }).run(HtmlCommand.focus(ViewTab.at(id), silent))
			},
			ClickedDuplicateView: ({ view: id }) => {
				const saved = (props.views ?? []).find((v) => v.id === id)
				if (saved === undefined || props.locked !== undefined) return $.model
				const label = copyName(saved.label, (props.views ?? []).map((v) => v.label))
				// the active view duplicates as shown, unsaved changes included; another as it was saved
				const config = id === props.active ? view : viewOf(saved.view, saved.view.layout)
				return $.emit(ViewToolbarEvents.RequestedSaveView({ view: null, label, config }))
			},
			ClickedShareView: ({ view: id, shared }) => {
				const saved = (props.views ?? []).find((v) => v.id === id)
				if (saved === undefined || props.locked !== undefined || !allows(props.can, "shareViews")) return $.model
				return (saved.shared === true) === shared ? $.model : $.emit(ViewToolbarEvents.RequestedShareView({ view: id, shared }))
			},
		})
	},
	view: (h, model) => {
		const props = h.props
		const view = toolbarView(props)
		const active = activeViewOf(props)
		const unsaved = toolbarUnsaved(props)
		const layouts = offeredLayouts(props)
		const editable = props.locked === undefined
		const saving = model.saving !== null
		const saveAsId = h.id("save-as")
		const canEditFields = allows(props.can, "editFields")
		const primary = view.sort[0]
		const sortField = primary === undefined ? undefined : fieldIn(props, primary.key)
		const groupField = view.groupBy === null ? undefined : props.fields.find((f) => f.key === view.groupBy)
		const groupFields = props.fields.filter(groupable)
		const hiddenCount = view.hidden.filter((key) => props.fields.some((f) => f.key === key)).length
		// a fresh view with nothing to keep offers no save
		const worthSaving = active === undefined && !sameView(view, viewOf({ layout: view.layout }))
		// saving needs somewhere to keep views: a toolbar given no `views` offers none
		const offerSaveAs = editable && props.views !== undefined && (unsaved || worthSaving)
		const deleting = model.deleting == null ? undefined : (props.views ?? []).find((v) => v.id === model.deleting)
		const sortId = h.id("sort")
		const sortable_ = [TITLE_FIELD, ...props.fields.filter(sortable)]
		const unsorted = sortable_.filter((f) => !view.sort.some((s) => s.key === f.key))

		const menuEvents = (handlers: {
			readonly RequestedPick?: (value: string) => ViewToolbarMessage | undefined
			readonly RequestedToggle?: (value: string, checked: boolean) => ViewToolbarMessage | undefined
			readonly RequestedPickRadio?: (group: string, value: string) => ViewToolbarMessage | undefined
		}) => ({
			RequestedPick: ({ value }: { readonly value: string }) => handlers.RequestedPick?.(value),
			RequestedToggle: ({ value, checked }: { readonly value: string; readonly checked: boolean }) =>
				handlers.RequestedToggle?.(value, checked),
			RequestedPickRadio: ({ group, value }: { readonly group: string; readonly value: string }) =>
				handlers.RequestedPickRadio?.(group, value),
		})

		const sortEntries: ReadonlyArray<MenuEntry> = [
			{
				_tag: "Radio",
				group: "sort-field",
				label: t(h, "filter.sortBy"),
				value: primary?.key ?? null,
				options: [TITLE_FIELD, ...props.fields.filter(sortable)].map((f) => ({ value: f.key, label: f.label })),
			},
			{ _tag: "Separator" },
			{
				_tag: "Radio",
				group: "sort-direction",
				label: t(h, "filter.order"),
				value: primary?.direction ?? null,
				options: [
					{ value: "asc", label: t(h, "filter.ascending"), disabled: primary === undefined },
					{ value: "desc", label: t(h, "filter.descending"), disabled: primary === undefined },
				],
			},
			{ _tag: "Separator" },
			{ _tag: "Item", value: "clear-sort", label: t(h, "filter.clearSort"), disabled: view.sort.length === 0 },
		]

		const groupEntries: ReadonlyArray<MenuEntry> = [
			{
				_tag: "Radio",
				group: "group",
				label: t(h, "filter.groupBy"),
				value: view.groupBy ?? "none",
				options: [{ value: "none", label: t(h, "filter.none") }, ...groupFields.map((f) => ({ value: f.key, label: f.label }))],
			},
		]

		const fieldEntries: ReadonlyArray<MenuEntry> = [
			{ _tag: "Label", label: t(h, "filter.shownInThisView") },
			...props.fields.map(
				(f): MenuEntry => ({
					_tag: "Checkbox",
					value: `field:${f.key}`,
					label: `${kindGlyph[f.kind]}  ${f.label}`,
					checked: !view.hidden.includes(f.key),
				}),
			),
			{ _tag: "Separator" },
			{ _tag: "Item", value: "show-all", label: t(h, "filter.showAll"), disabled: hiddenCount === 0 },
			{ _tag: "Item", value: "hide-all", label: t(h, "filter.hideAll"), disabled: hiddenCount === props.fields.length },
			...(canEditFields
				? ([
						{ _tag: "Separator" },
						{
							_tag: "Submenu",
							value: "edit-field",
							label: t(h, "filter.editField"),
							entries: props.fields.map((f) => ({
								_tag: "Item" as const,
								value: `edit:${f.key}`,
								label: `${kindGlyph[f.kind]}  ${f.label}`,
							})),
						},
						{ _tag: "Item", value: "new-field", label: t(h, "filter.newField") },
					] satisfies ReadonlyArray<MenuEntry>)
				: []),
		]

		const saveActions = () => [
			unsaved &&
				editable &&
				h.button
					.key("reset")
					.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
					.on("click", ViewToolbarMessage.ClickedResetView())
					.children(t(h, "filter.reset")),
			unsaved &&
				editable &&
				h.button
					.key("save")
					.attrs({
						type: "button",
						title: active?.shared === true ? t(h, "filter.everyoneWithAccessSees") : undefined,
						...sx(...buttonStyle({ size: "sm", tone: "primary", emphasis: "soft" })),
					})
					.on("click", ViewToolbarMessage.ClickedSaveView())
					.children(active?.shared === true ? t(h, "filter.saveForEveryone") : t(h, "filter.save")),
		]

		const saveAs =
			offerSaveAs &&
			h.div.key("save-as").attrs(sx(bar.saveAs)).children(
				PopoverTrigger(h, { target: saveAsId, style: buttonStyle({ size: "sm", emphasis: "ghost" }) })
					.children(active === undefined ? t(h, "filter.saveView") : t(h, "filter.saveAsNew")),
				Popover(h, {
					id: saveAsId,
					open: model.naming,
					placement: "bottom-end",
					onOpenChange: (open) => ViewToolbarMessage.ToggledSaveAs({ open }),
					label: t(h, "filter.saveAsANew"),
					children: [
						h.form
							.attrs({ "aria-busy": saving ? "true" : undefined, ...sx(bar.panel) })
							.on("submit", ViewToolbarMessage.SubmittedNewView({}))
							.children(
								h.p.attrs(sx(bar.panelTitle)).children(t(h, "filter.newView")),
								h.p
									.attrs(sx(bar.panelHint))
									.children(t(h, "filter.keepsTheTolowercaseLayout", { toLowerCase: layoutNames[view.layout].toLowerCase() })),
								h.input
									.attrs({
										type: "text",
										placeholder: t(h, "filter.viewName"),
										"aria-label": t(h, "filter.viewName"),
										required: "",
										readonly: saving ? "" : undefined,
										...sx(bar.input),
									})
									.value(model.name)
									.on("input", ({ value }) => ViewToolbarMessage.UpdatedViewName({ name: value })),
								model.saveError !== null && h.p.attrs({ role: "alert", ...sx(bar.error) }).children(model.saveError),
								h.div.attrs(sx(bar.row)).children(
									h.button
										.attrs({
											type: "submit",
											"aria-disabled": saving ? "true" : undefined,
											...sx(...buttonStyle({ size: "sm", tone: "primary" })),
										})
										.children(ButtonLabel(h, saving, t(h, "filter.saveView"), t(h, "filter.saving"))),
								),
							),
					],
				}),
			)

		const viewMenu =
			active !== undefined &&
			editable &&
			Menu(h, {
				key: "view-options",
				props: {
					label: t(h, "filter.labelOptions", { label: active.label }),
					iconOnly: true,
					emphasis: "ghost",
					size: "sm",
					align: "end",
					entries: [
						{ _tag: "Item", value: "rename-view", label: t(h, "filter.rename") },
						{ _tag: "Item", value: "duplicate-view", label: t(h, "filter.duplicate") },
						...(allows(props.can, "shareViews")
							? [
									active.shared === true
										? ({ _tag: "Item", value: "unshare-view", label: t(h, "filter.makePrivate") } as const)
										: ({ _tag: "Item", value: "share-view", label: t(h, "filter.shareWithEveryone") } as const),
								]
							: []),
						{ _tag: "Separator" },
						{ _tag: "Item", value: "delete-view", label: t(h, "filter.deleteView"), tone: "danger" },
					],
				},
				onEmit: menuEvents({
					RequestedPick: (value) =>
						value === "delete-view"
							? ViewToolbarMessage.PickedDeleteView({ view: active.id })
							: value === "rename-view"
								? ViewToolbarMessage.ClickedRenameView({ view: active.id })
								: value === "duplicate-view"
									? ViewToolbarMessage.ClickedDuplicateView({ view: active.id })
									: value === "share-view" || value === "unshare-view"
										? ViewToolbarMessage.ClickedShareView({ view: active.id, shared: value === "share-view" })
										: undefined,
				}),
			})

		// with no saved views the switcher has the first row to itself
		const alone = (props.views ?? []).length === 0
		const displayId = h.id("display")
		const displayRow = (label: string, control: unknown) => h.label.attrs(sx(bar.displayRow)).children(h.span.attrs(sx(bar.displayLabel)).children(label), control as never)
		const groupSelect = (id: string, value: string | null, exclude: string | null, onPick: (key: string | null) => ViewToolbarMessage) =>
			h.select
				.attrs({ id, ...sx(bar.input, bar.displaySelect) })
				.value(value ?? "")
				.on("change", ({ value: picked }) => onPick(picked === "" ? null : picked))
				.children(
					h.option.attrs({ value: "" }).children(t(h, "filter.noGrouping")),
					...groupFields.filter((f) => f.key !== exclude).map((f) => h.option.key(f.key).attrs({ value: f.key }).children(f.label)),
				)
		const displayPanel =
			props.display === true &&
			h.div.key("display").attrs(sx(bar.saveAs)).children(
				PopoverTrigger(h, { target: displayId, style: buttonStyle({ size: "sm", emphasis: "outline" }) })
					.attrs({ "aria-label": t(h, "filter.displayOptions") })
					.children(h.span.attrs({ "aria-hidden": "true" }).children("☰"), t(h, "filter.display")),
				Popover(h, {
					id: displayId,
					open: model.displaying === true,
					placement: "bottom-end",
					onOpenChange: (open) => ViewToolbarMessage.ToggledDisplayPanel({ open }),
					label: t(h, "filter.displayOptions"),
					style: bar.sortPopover,
					children: [
						h.div.attrs(sx(bar.panel, bar.displayPanel)).children(
							layouts.length > 1 &&
								h.div.attrs({ role: "group", "aria-label": t(h, "filter.layout"), ...sx(bar.layoutTiles) }).children(
									...layouts.map((layout) =>
										h.button
											.key(layout)
											.attrs({ type: "button", "aria-pressed": `${layout === view.layout}`, ...sx(bar.layoutTile, layout === view.layout && bar.layoutTileOn) })
											.on("click", ViewToolbarMessage.PickedLayout({ layout }))
											.children(h.span.attrs({ "aria-hidden": "true", ...sx(bar.layoutTileGlyph) }).children(layoutGlyph[layout]), layoutNames[layout]),
									),
								),
							groupingLayouts.includes(view.layout) &&
								groupFields.length > 0 &&
								displayRow(view.layout === "board" ? "Columns" : "Grouping", groupSelect(`${displayId}-group`, view.groupBy, null, (key) => ViewToolbarMessage.PickedGroup({ key }))),
							view.layout === "list" &&
								view.groupBy !== null &&
								displayRow("Sub-grouping", groupSelect(`${displayId}-sub`, view.subGroupBy ?? null, view.groupBy, (key) => ViewToolbarMessage.PickedSubGroup({ key }))),
							displayRow(
								"Ordering",
								h.span.attrs(sx(bar.displayOrdering)).children(
									h.select
										.attrs({ "aria-label": t(h, "filter.orderBy"), ...sx(bar.input, bar.displaySelect) })
										.value(primary?.key ?? "")
										.on("change", ({ value }) => (value === "" ? ViewToolbarMessage.PickedClearSort() : ViewToolbarMessage.PickedSortField({ key: value })))
										.children(
											h.option.attrs({ value: "" }).children(t(h, "filter.manual")),
											...sortable_.map((f) => h.option.key(f.key).attrs({ value: f.key }).children(f.label)),
										),
									h.button
										.attrs({
											type: "button",
											"aria-label": primary?.direction === "desc" ? t(h, "filter.descendingSwitchToAscending") : t(h, "filter.ascendingSwitchToDescending"),
											"aria-disabled": primary === undefined ? "true" : undefined,
											title: primary === undefined ? undefined : directionLabel(sortField, primary.direction),
											...sx(bar.iconButton),
										})
										.on("click", () =>
											primary === undefined
												? undefined
												: ViewToolbarMessage.PickedSortDirection({ direction: primary.direction === "asc" ? "desc" : "asc" }),
										)
										.children(primary?.direction === "desc" ? "↓" : "↑"),
								),
							),
							h.div.attrs({ role: "group", "aria-labelledby": `${displayId}-props`, ...sx(bar.displayProps) }).children(
								h.span.attrs({ id: `${displayId}-props`, ...sx(bar.displayLabel) }).children(t(h, "filter.displayProperties")),
								h.div.attrs(sx(bar.displayChips)).children(
									...props.fields.map((f) => {
										const shown = !view.hidden.includes(f.key)
										return h.button
											.key(f.key)
											.attrs({ type: "button", "aria-pressed": `${shown}`, ...sx(bar.displayChip, shown && bar.displayChipOn) })
											.on("click", ViewToolbarMessage.ToggledField({ key: f.key, shown: !shown }))
											.children(f.label)
									}),
								),
							),
						),
					],
				}),
			)
		const layoutSwitch =
			props.display !== true &&
			layouts.length > 1 && [
				h.div.key("layout-wide").attrs(sx(alone ? bar.wideAlone : bar.wide)).children(
					SegmentedControl(h, {
						key: "layout",
						label: t(h, "filter.layout"),
						size: "sm",
						value: view.layout,
						options: layouts.map((layout) => ({ value: layout, label: layoutNames[layout], icon: layoutGlyph[layout] })),
						onChange: (value) => ViewToolbarMessage.PickedLayout({ layout: value as ViewLayout }),
					}),
				),
				h.div.key("layout-narrow").attrs(sx(alone ? bar.narrowAlone : bar.narrow)).children(
					Menu(h, {
						key: "layout",
						props: {
							label: `${layoutGlyph[view.layout]}  ${layoutNames[view.layout]}`,
							emphasis: "outline",
							size: "sm",
							align: "end",
							entries: [
								{
									_tag: "Radio",
									group: "layout",
									label: t(h, "filter.layout"),
									value: view.layout,
									options: layouts.map((layout) => ({ value: layout, label: `${layoutGlyph[layout]}  ${layoutNames[layout]}` })),
								},
							],
						},
						onEmit: menuEvents({
							RequestedPickRadio: (_group, value) => ViewToolbarMessage.PickedLayout({ layout: value as ViewLayout }),
						}),
					}),
				),
			]

		// no saved views, no layout switch and no lock: the top row would be an empty band
		const top = props.views !== undefined || props.locked !== undefined || layoutSwitch !== false
		return h.div.attrs({ role: "group", "aria-label": t(h, "filter.labelView", { label: props.label }), ...sx(bar.root) }).children(
			top && h.div.attrs(sx(bar.top, deleting !== undefined && bar.topWrap)).children(
				(props.views ?? []).length > 0
					? h.nav.attrs({ "aria-label": t(h, "filter.labelViews", { label: props.label }), ...sx(bar.tabs) }).children(
							...(props.views ?? []).map((v) =>
								model.renaming === v.id
									? h.input
											.key(`rename-${v.id}`)
											.ref(RenameInput)
											.attrs({
												type: "text",
												"aria-label": t(h, "filter.renameLabel", { label: v.label }),
												enterkeyhint: "done",
												...sx(bar.tab, bar.tabActive, bar.renameInput),
											})
											.value(model.rename ?? v.label)
											.on("input", ({ value }) => ViewToolbarMessage.UpdatedRename({ name: value }))
											.on(
												"keydown",
												({ key, composing }) =>
													composing
														? undefined
														: key === "Enter"
															? ViewToolbarMessage.SubmittedRename({})
															: key === "Escape"
																? ViewToolbarMessage.CancelledRename()
																: undefined,
												{ preventDefault: true },
											)
											.on("blur", ViewToolbarMessage.SubmittedRename({}))
									: h.button
									.key(v.id)
									.ref(ViewTab.at(v.id))
									.attrs({
										type: "button",
										"aria-current": v.id === props.active ? "true" : undefined,
										title: v.id === props.active && editable ? t(h, "filter.doubleClickToRename") : undefined,
										...sx(bar.tab, v.id === props.active && bar.tabActive),
									})
									.on("click", ViewToolbarMessage.ClickedView({ view: v.id }))
									.on("dblclick", () => (v.id === props.active && editable ? ViewToolbarMessage.ClickedRenameView({ view: v.id }) : undefined))
									.children(
										v.label,
										v.shared === true &&
											h.svg
												.attrs({ viewBox: "0 0 16 16", role: "img", "aria-label": t(h, "filter.shared"), ...sx(bar.sharedMark) })
												.children(
													h.circle.attrs({ cx: "6", cy: "5.5", r: "2.25", ...sx(bar.sharedStroke) }),
													h.path.attrs({ d: "M2 13c.4-2.3 2-3.5 4-3.5s3.6 1.2 4 3.5", ...sx(bar.sharedStroke) }),
													h.path.attrs({ d: "M10.5 3.6a2.2 2.2 0 0 1 0 4.1M12 9.8c1.2.4 1.9 1.5 2.1 3.2", ...sx(bar.sharedStroke) }),
												),
										v.id === props.active &&
											unsaved &&
											h.span.attrs({ role: "img", "aria-label": t(h, "filter.unsavedChanges"), ...sx(bar.dirty) }),
									),
							),
						)
					: h.span.attrs(sx(bar.tabs)),
				deleting !== undefined
					? h.div.key("confirm-delete").attrs({ role: "alert", ...sx(bar.actions, bar.confirm) }).children(
							h.span.attrs(sx(bar.confirmText)).children(
								deleting.shared === true ? t(h, "filter.deleteLabelForEveryone", { label: deleting.label }) : t(h, "filter.deleteLabel", { label: deleting.label }),
							),
							h.button
								.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
								.on("click", ViewToolbarMessage.ClickedKeepView())
								.children(t(h, "filter.keep")),
							h.button
								.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", tone: "danger" })) })
								.on("click", ViewToolbarMessage.ClickedDeleteView({ view: deleting.id }))
								.children(t(h, "filter.deleteView")),
						)
					: h.div.attrs(sx(bar.actions)).children(...saveActions(), saveAs),
				viewMenu,
				props.locked !== undefined && h.span.attrs(sx(bar.locked)).children(props.locked),
				layouts.length > 1 && !alone && h.span.attrs({ "aria-hidden": "true", ...sx(bar.divider, bar.wide) }),
				...(layoutSwitch || []),
			),
			h.div.attrs(sx(bar.controls, !top && bar.controlsAlone)).children(
				h.div.attrs(sx(bar.filter)).children(
					FilterBar(h, {
						props: {
							label: props.label,
							agentId: `${props.agentId ?? `view:${props.label}`}:filter`,
							// the title filters like any text field, as it sorts
							properties: props.fields.some((f) => f.key === TITLE_FIELD.key) ? props.fields : [TITLE_FIELD, ...props.fields],
							filter: view.filter,
							saveAs: false,
							...given("locale", localeOf(h, props.locale)),
						},
						onEmit: only({
							RequestedChangeFilter: ({ filter }) => ViewToolbarMessage.ChangedFilterChips({ filter }),
						}),
					}),
				),
				h.div.attrs(sx(bar.menus)).children(
					displayPanel,
					props.display !== true &&
					h.div.key("sort").attrs(sx(bar.saveAs)).children(
						PopoverTrigger(h, { target: sortId, style: buttonStyle({ size: "sm", emphasis: primary === undefined ? "ghost" : "outline" }) })
							.children(
							sortField === undefined || primary === undefined ? t(h, "filter.sort") : t(h, "filter.sortLabelValueValue", { label: sortField.label, value: (primary.direction === "asc" ? "↑" : "↓"), value2: (view.sort.length > 1 ? ` +${view.sort.length - 1}` : "") }),
						),
						Popover(h, {
							id: sortId,
							open: model.sorting === true,
							placement: "bottom-end",
							onOpenChange: (open) => ViewToolbarMessage.ToggledSortPanel({ open }),
							label: t(h, "filter.sort"),
							style: bar.sortPopover,
							children: [
								h.div.attrs(sx(bar.panel)).children(
									h.p.attrs(sx(bar.panelTitle)).children(t(h, "filter.sort")),
									view.sort.length === 0
										? h.p.attrs(sx(bar.panelHint)).children(t(h, "filter.recordsShowInThe"))
										: h.ol.attrs({ "aria-label": t(h, "filter.sortOrder"), ...sx(bar.sortList) }).children(
												...view.sort.map((level, index) => {
													const field = fieldIn(props, level.key)
													const name = field?.label ?? level.key
													return h.li.key(`${index}:${level.key}`).attrs(sx(bar.sortRow)).children(
														h.span.attrs({ "aria-hidden": "true", ...sx(bar.sortRank) }).children(index === 0 ? t(h, "filter.sortBy") : t(h, "filter.thenBy")),
														h.select
															.attrs({ "aria-label": t(h, "filter.sortLevelNField", { n: index + 1 }), ...sx(bar.input, bar.sortField) })
															.value(level.key)
															.on("change", ({ value }) => ViewToolbarMessage.ChangedSortField({ index, key: value }))
															.children(
																...sortable_
																	.filter((f) => f.key === level.key || !view.sort.some((s) => s.key === f.key))
																	.map((f) => h.option.key(f.key).attrs({ value: f.key }).children(f.label)),
															),
														h.select
															.attrs({ "aria-label": t(h, "filter.nameOrder", { name }), ...sx(bar.input, bar.sortDirection) })
															.value(level.direction)
															.on("change", ({ value }) =>
																ViewToolbarMessage.ChangedSortDirection({ index, direction: value === "desc" ? "desc" : "asc" }),
															)
															.children(
																h.option.attrs({ value: "asc" }).children(directionLabel(field, "asc")),
																h.option.attrs({ value: "desc" }).children(directionLabel(field, "desc")),
															),
														h.button
															.attrs({
																type: "button",
																"aria-label": t(h, "filter.sortByNameFirst", { name }),
																"aria-disabled": index === 0 ? "true" : undefined,
																...sx(bar.iconButton),
															})
															.on("click", () => (index === 0 ? undefined : ViewToolbarMessage.ClickedMoveSortUp({ index })))
															.children("↑"),
														h.button
															.attrs({ type: "button", "aria-label": t(h, "filter.stopSortingByName", { name }), ...sx(bar.iconButton) })
															.on("click", ViewToolbarMessage.ClickedRemoveSort({ index }))
															.children("×"),
													)
												}),
											),
									h.div.attrs(sx(bar.sortFoot)).children(
										unsorted.length > 0 &&
											h.select
												.attrs({ "aria-label": t(h, "filter.addASort"), ...sx(bar.input, bar.sortAdd) })
												.value("")
												.on("change", ({ value }) => (value === "" ? undefined : ViewToolbarMessage.PickedAddSort({ key: value })))
												.children(
													h.option.attrs({ value: "" }).children(view.sort.length === 0 ? t(h, "filter.addASort2") : t(h, "filter.thenBy2")),
													...unsorted.map((f) => h.option.key(f.key).attrs({ value: f.key }).children(f.label)),
												),
										view.sort.length > 0 &&
											h.button
												.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
												.on("click", ViewToolbarMessage.PickedClearSort())
												.children(t(h, "filter.clearSort")),
									),
								),
							],
						}),
					),
					props.display !== true &&
					groupingLayouts.includes(view.layout) &&
						groupFields.length > 0 &&
						Menu(h, {
							key: "group",
							props: {
								label: groupField === undefined ? t(h, "filter.group") : t(h, "filter.groupLabel", { label: groupField.label }),
								emphasis: groupField === undefined ? "ghost" : "outline",
								size: "sm",
								align: "end",
								entries: groupEntries,
							},
							onEmit: menuEvents({
								RequestedPickRadio: (_group, value) => ViewToolbarMessage.PickedGroup({ key: value === "none" ? null : value }),
							}),
						}),
					props.display !== true &&
					Menu(h, {
						key: "fields",
						props: {
							label: hiddenCount === 0 ? t(h, "filter.fields") : t(h, "filter.fieldsHiddencountHidden", { hiddenCount }),
							emphasis: hiddenCount === 0 ? "ghost" : "outline",
							size: "sm",
							align: "end",
							entries: fieldEntries,
						},
						onEmit: menuEvents({
							RequestedToggle: (value, checked) =>
								value.startsWith("field:")
									? ViewToolbarMessage.ToggledField({ key: value.slice("field:".length), shown: checked })
									: undefined,
							RequestedPick: (value) =>
								value === "show-all"
									? ViewToolbarMessage.PickedShowAllFields()
									: value === "hide-all"
										? ViewToolbarMessage.PickedHideAllFields()
										: value === "new-field"
											? ViewToolbarMessage.PickedEditField({ key: null })
											: value.startsWith("edit:")
												? ViewToolbarMessage.PickedEditField({ key: value.slice("edit:".length) })
												: undefined,
						}),
					}),
					h.span
							.attrs({ role: "status", ...sx(liveRegion.quiet, bar.count) })
							.children(props.count !== undefined ? formatCount(h, props.count, !isEmptyFilter(view.filter) || props.count.shown < props.count.total, localeOf(h, props.locale)) : null),
				),
			),
		)
	},
})
