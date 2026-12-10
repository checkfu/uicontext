import type { Condition, Filter, Item, Property, PropertyOption, Value } from "./domain/Record.ts"
import { filterItems, readValue, valueKind } from "./domain/RecordQuery.ts"

// What a filter's value list shows, on any host: how many records each choice has, the choices
// picked when the list opened (pinned first), the rest, and those with no records folded away.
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
