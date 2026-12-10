import { addDays, addMonths, type IsoDate, parseDate } from "./dates/DateMath.ts"
import type { Condition, Filter, FilterOperator, Item, Property, PropertyOption, Value } from "./domain/Record.ts"
import { filterItems, readValue, valueKind } from "./domain/RecordQuery.ts"

// What a filter's value list shows, on any host: how many records each choice has, the choices
// picked when the list opened (pinned first), the rest, and those with no records folded away; a
// date field's quick picks; and choices found by name across every field.
// The browser's view is Filter.ts (FilterBar), the phone's native/ViewToolbar.ts.

/** Where a condition sits: its index at the top, or in the group at `group`. */
export interface ConditionAt {
	readonly index: number
	readonly group?: number | undefined
}

/** The filter without one condition: what the others let through, so a choice's count reads true. */
export const withoutCondition = (filter: Filter, at: ConditionAt): Filter =>
	at.group === undefined
		? { ...filter, conditions: filter.conditions.filter((_, i) => i !== at.index) }
		: {
				...filter,
				groups: (filter.groups ?? []).map((g, i) =>
					i === at.group ? { ...g, conditions: g.conditions.filter((_, j) => j !== at.index) } : g,
				),
			}

/** The choices a value holds: one for a select or person, each of a multi-select's or relation's. */
const choicesIn = (value: Value): ReadonlyArray<string> =>
	Array.isArray(value) ? value : typeof value === "string" && value !== "" ? [value] : []

/**
 * How many of `items` hold each choice of `property`, among those the rest of the filter lets
 * through: `choiceCounts(issues, status, withoutCondition(filter, at), fields)`.
 */
export const choiceCounts = (
	items: ReadonlyArray<Item>,
	property: Property,
	others: Filter,
	properties: ReadonlyArray<Property>,
): ReadonlyMap<string, number> => {
	const counts = new Map<string, number>()
	for (const item of filterItems(items, others, properties)) {
		for (const choice of choicesIn(readValue(item, property.key))) counts.set(choice, (counts.get(choice) ?? 0) + 1)
	}
	return counts
}

/** A value list in its three parts: the pinned choices, the rest with records, and those with none. */
export interface ChoiceList {
	readonly pinned: ReadonlyArray<PropertyOption>
	readonly matching: ReadonlyArray<PropertyOption>
	/** choices no record holds now; a list without counts has none */
	readonly empty: ReadonlyArray<PropertyOption>
}

/**
 * A value list, in the field's order within each part. `pinned` are the choices picked when the list
 * opened, so a box ticked now doesn't jump under the pointer; `query` keeps choices whose label has it.
 */
export const arrangeChoices = (
	options: ReadonlyArray<PropertyOption>,
	pinned: ReadonlyArray<string>,
	counts: ReadonlyMap<string, number> | undefined,
	query = "",
): ChoiceList => {
	const needle = query.trim().toLowerCase()
	const found = needle === "" ? options : options.filter((o) => o.label.toLowerCase().includes(needle))
	const first = found.filter((o) => pinned.includes(o.value))
	const rest = found.filter((o) => !pinned.includes(o.value))
	return counts === undefined
		? { pinned: first, matching: rest, empty: [] }
		: {
				pinned: first,
				matching: rest.filter((o) => (counts.get(o.value) ?? 0) > 0),
				empty: rest.filter((o) => (counts.get(o.value) ?? 0) === 0),
			}
}

/** Whether a field's values are a list of choices to tick: selects, people, multi-selects, relations. */
export const picksChoices = (property: Property) =>
	["select", "person", "multiSelect", "relation"].includes(valueKind(property))

/** The choices a condition has picked. */
export const pickedOf = (condition: Condition | undefined): ReadonlyArray<string> =>
	condition === undefined ? [] : choicesIn(condition.value)

// --- dates -------------------------------------------------------------------------------------------

/** A quick pick for a date field: today, a span back from today, or no date. */
export interface DatePreset {
	readonly id: "today" | "week" | "month" | "quarter" | "year" | "none"
	readonly op: FilterOperator
	readonly value: Value
}

/** The quick picks for a date field, as of `today` (an ISO day): each one a condition's op and value. */
export const datePresets = (today: IsoDate): ReadonlyArray<DatePreset> => [
	{ id: "today", op: "is", value: today },
	// "after" leaves the day itself out, so a week back is today and the six days before it
	{ id: "week", op: "after", value: addDays(today, -7) },
	{ id: "month", op: "after", value: addMonths(today, -1) },
	{ id: "quarter", op: "after", value: addMonths(today, -3) },
	{ id: "year", op: "after", value: addMonths(today, -12) },
	{ id: "none", op: "isEmpty", value: null },
]

/** The preset a condition is now, if any. */
export const presetOf = (presets: ReadonlyArray<DatePreset>, condition: Condition): DatePreset | undefined =>
	presets.find((p) => p.op === condition.op && (p.op === "isEmpty" || (typeof condition.value === "string" && condition.value.slice(0, 10) === p.value)))

/** How many of `items` a condition would keep, among those the rest of the filter lets through. */
export const countWith = (
	items: ReadonlyArray<Item>,
	others: Filter,
	properties: ReadonlyArray<Property>,
	condition: Condition,
): number => filterItems(filterItems(items, others, properties), { match: "all", conditions: [condition] }, properties).length

/**
 * A date typed in words or numbers as a condition: "10 days ago" or "last month" keeps what's after
 * it; a day keeps the operator in use when it compares days, or matches the day. Null when it isn't a date.
 */
export const typedDate = (
	text: string,
	op: FilterOperator,
	context: { readonly today: IsoDate; readonly locale?: string | undefined },
): { readonly op: FilterOperator; readonly value: IsoDate } | null => {
	const day = parseDate(text, context)
	if (day === null) return null
	const back = /\bago\b|^last |^-\d/u.test(text.trim().toLowerCase())
	return { op: back ? "after" : op === "before" || op === "after" ? op : "is", value: day }
}

// --- deep search -------------------------------------------------------------------------------------

/** A choice found by name across every field: "Labels › Bug". */
export interface FoundChoice {
	readonly property: Property
	readonly option: PropertyOption
}

/** Choices whose label has `query`, across every field that picks from a list, the closest first. */
export const findChoices = (properties: ReadonlyArray<Property>, query: string, limit = 8): ReadonlyArray<FoundChoice> => {
	const needle = query.trim().toLowerCase()
	if (needle === "") return []
	const found = properties.flatMap((property) =>
		picksChoices(property)
			? (property.options ?? []).filter((o) => o.label.toLowerCase().includes(needle)).map((option) => ({ property, option }))
			: [],
	)
	// a label that starts with what's typed comes before one that only holds it
	const starts = (f: FoundChoice) => (f.option.label.toLowerCase().startsWith(needle) ? 0 : 1)
	return [...found].sort((a, b) => starts(a) - starts(b)).slice(0, limit)
}

/** The condition a found choice adds: the field's first operator, with the one choice picked. */
export const choiceCondition = (found: FoundChoice): Condition => ({
	key: found.property.key,
	op: valueKind(found.property) === "multiSelect" || valueKind(found.property) === "relation" ? "hasAny" : "is",
	value: [found.option.value],
})
