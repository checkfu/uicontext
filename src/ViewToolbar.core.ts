import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { Outcome } from "./domain/Outcome.ts"
import { Can } from "./domain/Permission.ts"
import { type CompletedWindow, Completion } from "./domain/Completion.ts"
import { type Condition, type Filter, type FilterOperator, Item, Property, type PropertyKind, SavedView, sameView, type Value, View, ViewInput, ViewLayout, ViewMark, viewOf } from "./domain/Record.ts"
import { formatDate, formatNumber, optionOf, takesValue, valueKind } from "./domain/RecordQuery.ts"

// What a view toolbar is, on any host: its props and events, the view it shows, and filters in
// words. The browser's view is Filter.ts (FilterBar and ViewToolbar), the phone's
// native/ViewToolbar.ts.

export const operators: Record<PropertyKind, ReadonlyArray<FilterOperator>> = {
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

/**
 * The operators that make sense for a property's kind, the first being the default. Given the value,
 * a multi-select drops "has all of" while one choice or none is picked, where it means "has".
 */
export const operatorsFor = (property: Property, value?: Value): ReadonlyArray<FilterOperator> => {
	const ops = operators[valueKind(property)]
	return value !== undefined && Array.isArray(value) && value.length < 2 ? ops.filter((op) => op !== "hasAll") : ops
}

export const opLabels: Record<FilterOperator, string> = {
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

/** The operators a condition's editor offers: those for its value, and the one it has now. */
export const operatorsOf = (property: Property, condition: Condition): ReadonlyArray<FilterOperator> => {
	const ops = operatorsFor(property, condition.value)
	return ops.includes(condition.op) ? ops : [...ops, condition.op]
}

/** How an operator reads with this many choices picked, for fields that pick from a list. */
const choiceOps: Partial<Record<FilterOperator, readonly [one: string, many: string]>> = {
	is: ["is", "is any of"],
	isNot: ["is not", "is none of"],
	hasAny: ["has", "has any of"],
	hasAll: ["has", "has all of"],
	hasNone: ["doesn't have", "has none of"],
}

/**
 * An operator in words. With the condition's value it reads by how many choices are picked: "Status
 * is Done", "Status is any of Todo, Done"; without one, as the list of operators shows it.
 */
export const operatorLabel = (property: Property, op: FilterOperator, value?: Value) => {
	const kind = valueKind(property)
	const words = ["select", "person", "multiSelect", "relation"].includes(kind) ? choiceOps[op] : undefined
	if (words === undefined) return opLabels[op]
	if (value === undefined) return words[1]
	return Array.isArray(value) && value.length > 1 ? words[1] : words[0]
}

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

export const valueText = (property: Property, value: Value, locale: string | undefined): string => {
	if (Array.isArray(value)) {
		// in the field's order (a workflow's states, priorities), not the order they were picked
		const order = (v: string) => { const i = property.options?.findIndex((o) => o.value === v) ?? -1; return i === -1 ? Number.MAX_SAFE_INTEGER : i }
		const labels = [...value].sort((a, b) => order(a) - order(b)).map((v) => optionOf(property, v)?.label ?? v)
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
		operatorLabel(property, condition.op, condition.value),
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

/** Each layout's name, as the switcher says it. */
export const layoutNames: Record<ViewLayout, string> = {
	table: "Table",
	list: "List",
	board: "Board",
	calendar: "Calendar",
	gallery: "Gallery",
	timeline: "Timeline",
	form: "Form",
	chart: "Chart",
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
	chart: "▮",
}

/** Layouts that group their records: a list's sections, a board's columns, a grid's group rows. */
export const groupingLayouts: ReadonlyArray<ViewLayout> = ["table", "list", "board"]

/** Layouts that can nest records under their parent (see the view's `subItems`). */
export const nestingLayouts: ReadonlyArray<ViewLayout> = ["table", "list"]

/** Fields that can name a record's parent: relations. */
export const nestable = (field: Property) => field.kind === "relation"

/** Fields a view can group by: one choice per record. */
export const groupable = (field: Property) => ["select", "person", "checkbox", "relation"].includes(valueKind(field))

/** Fields a view can sort by: all but files. */
export const sortable = (field: Property) => valueKind(field) !== "attachment"

/** The title, as a field a view can sort by. */
export const TITLE_FIELD: Property = { key: "title", label: "Title", kind: "text" }

export const ViewToolbarAction = /* @__PURE__ */ Schema.Literals(["editFields", "shareViews", "makeDefault"])
export type ViewToolbarAction = typeof ViewToolbarAction.Type

export const ViewToolbarProps = /* @__PURE__ */ Schema.Struct({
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
	/**
	 * the records the view filters: each choice in a filter's value list shows how many of them hold
	 * it (under the rest of the filter), and choices none hold fold away
	 */
	items: Schema.optional(Schema.Array(Item)),
	/** today in the reader's time zone, an ISO day, for a date field's quick picks; the device's by default */
	today: Schema.optional(Schema.String),
	/**
	 * what makes a record finished: Display then offers which finished records show (all, the past
	 * day, week or month, none) and whether the latest finished come first
	 */
	completion: Schema.optional(Completion),
	/** the locale numbers and dates are formatted in; the browser's by default */
	locale: Schema.optional(Schema.String),
	/**
	 * "editFields" offers New field and Edit field in the Fields menu; "shareViews" offers sharing a
	 * saved view with everyone, and making a shared one private again
	 */
	can: Schema.optional(Can(["editFields", "shareViews", "makeDefault"])),
	/**
	 * the view this page shows until someone changes it. While the shown view's display (all but its
	 * filter) differs, Display carries a dot and offers Reset; with "makeDefault" in `can`, also Make
	 * default
	 */
	defaultView: Schema.optional(ViewInput),
	/**
	 * one Display button in place of the layout switch and the Sort, Group and Fields menus: a panel
	 * with the layouts, grouping and sub-grouping, ordering, and the fields as toggles. The filter row
	 * keeps to filters.
	 */
	display: Schema.optional(Schema.Boolean),
	/**
	 * the filter, display and count row: "onDemand" (the default under a row of views or layouts) keeps
	 * it behind a filter button until asked for, or while a filter applies; "shown" always shows it
	 */
	controls: Schema.optional(Schema.Literals(["shown", "onDemand"])),
})
export type ViewToolbarProps = typeof ViewToolbarProps.Type

export const ViewToolbarEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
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
	/** give this saved view another icon or color; pass the marked view back in `views` (`markView` makes it) */
	RequestedMarkView: { view: Schema.String, mark: ViewMark },
	/** open the field editor on this field, or on a new one (null) */
	RequestedEditField: { key: Schema.NullOr(Schema.String) },
	/** make the shown view this page's default; pass it back as `defaultView` */
	RequestedMakeDefault: { view: View },
})
export type ViewToolbarEvents = typeof ViewToolbarEvents.Type

/** The layouts the switcher offers. */
export const offeredLayouts = (props: ViewToolbarProps): ReadonlyArray<ViewLayout> =>
	props.layouts !== undefined && props.layouts.length > 0 ? props.layouts : ViewLayout.literals

/** The saved view being shown. */
export const activeViewOf = (props: ViewToolbarProps) => (props.views ?? []).find((v) => v.id === props.active)

/** The whole view the toolbar shows: `view`, filled in, in the active view's layout when it names none. */
export const toolbarView = (props: ViewToolbarProps): View =>
	viewOf(props.view, activeViewOf(props)?.view.layout ?? offeredLayouts(props)[0] ?? "table")

/** Whether the shown view differs from the active saved view: its unsaved changes. */
export const toolbarUnsaved = (props: ViewToolbarProps): boolean => {
	const active = activeViewOf(props)
	return active !== undefined && !sameView(active.view, toolbarView(props))
}

/** The default view, whole, in the layout the toolbar starts on when it names none. */
const defaultOf = (props: ViewToolbarProps): View | undefined =>
	props.defaultView === undefined ? undefined : viewOf(props.defaultView, offeredLayouts(props)[0] ?? "table")

/** Whether the shown view's display (layout, grouping, order, fields: all but the filter) differs from `defaultView`. */
export const displayChanged = (props: ViewToolbarProps): boolean => {
	const base = defaultOf(props)
	if (base === undefined) return false
	const view = toolbarView(props)
	return !sameView({ ...view, filter: base.filter }, base)
}

/** The default view's display, keeping the shown view's filter: what Reset asks for. */
export const resetDisplay = (props: ViewToolbarProps): View => {
	const view = toolbarView(props)
	return { ...(defaultOf(props) ?? view), filter: view.filter }
}

/** Whether a layout shows its empty groups unless the view says: a board does, a list doesn't. */
export const emptyGroupsByDefault = (layout: ViewLayout) => layout === "board"

/** Whether the view shows its groups with no records. */
export const showsEmptyGroups = (view: View) => view.emptyGroups ?? emptyGroupsByDefault(view.layout)

/** The view with its display choices for finished records and empty groups; a choice equal to the default leaves no key. */
export const withDisplay = (
	view: View,
	change: { readonly completed?: CompletedWindow; readonly completedByRecency?: boolean; readonly emptyGroups?: boolean },
): View => {
	const { completed, completedByRecency, emptyGroups, ...rest } = view
	const span = change.completed ?? completed
	const recency = change.completedByRecency ?? completedByRecency
	const empty = change.emptyGroups ?? emptyGroups
	return {
		...rest,
		...(span === undefined || span === "all" ? {} : { completed: span }),
		...(recency === true ? { completedByRecency: true } : {}),
		...(empty === undefined || empty === emptyGroupsByDefault(view.layout) ? {} : { emptyGroups: empty }),
	}
}

/**
 * A name for a new view, from what it shows: the choices its filter picks ("Urgent, High · Bug"),
 * else the field it groups by, else its layout. Never a name in use: "Bug 2" after "Bug".
 */
export const suggestViewName = (properties: ReadonlyArray<Property>, view: View, taken: ReadonlyArray<string> = []): string => {
	const picked = view.filter.conditions.flatMap((c) => {
		const property = properties.find((p) => p.key === c.key)
		// a "not" condition names what's left out, which makes a poor name
		if (property === undefined || !takesValue(c.op) || c.op === "isNot" || c.op === "hasNone") return []
		const values = Array.isArray(c.value) ? c.value : c.value === null ? [] : [c.value]
		if (values.length === 0) return []
		if (values.length > 2 || property.options === undefined) return [property.label]
		return [values.map((v) => optionOf(property, String(v))?.label ?? String(v)).join(", ")]
	})
	const group = view.groupBy == null ? undefined : properties.find((p) => p.key === view.groupBy)?.label
	const base = picked.length > 0 ? picked.slice(0, 2).join(" · ") : (group ?? layoutNames[view.layout])
	const lower = new Set(taken.map((t) => t.toLowerCase()))
	if (!lower.has(base.toLowerCase())) return base
	let n = 2
	while (lower.has(`${base} ${n}`.toLowerCase())) n++
	return `${base} ${n}`
}

/** "Pipeline copy", then "Pipeline copy 2", so a duplicate never takes a name in use. */
export const copyName = (label: string, taken: ReadonlyArray<string>) => {
	const base = `${label} copy`
	const lower = new Set(taken.map((t) => t.toLowerCase()))
	if (!lower.has(base.toLowerCase())) return base
	let n = 2
	while (lower.has(`${base} ${n}`.toLowerCase())) n++
	return `${base} ${n}`
}
