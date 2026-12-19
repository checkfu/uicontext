import type { Property, Sort, Value } from "../domain/Record.ts"
import { type ItemAction, formatValue, parseInput, valueKind } from "../Property.ts"

// What a Data Grid column does with a value, as plain functions for its update and view: what a
// header's click sorts by, what a value copies as and pastes back as, what a field takes, whether its
// cells sit right-aligned, and whether a column action shows on it.

/** Whether a column action shows in `key`'s column menu. */
export const offersOn = (action: ItemAction, key: string): boolean => action.columns === undefined || action.columns.includes(key)

/** The sort a header click asks for: a new first key, its direction flipped, then dropped; Shift adds or flips a later key. */
export const nextSort = (sort: ReadonlyArray<Sort>, key: string, add: boolean): ReadonlyArray<Sort> => {
	const at = sort.findIndex((s) => s.key === key)
	const current = sort[at]
	if (!add) {
		if (at !== 0 || current === undefined) return [{ key, direction: "asc" }]
		return current.direction === "asc" ? [{ key, direction: "desc" }] : []
	}
	if (current === undefined) return [...sort, { key, direction: "asc" }]
	return current.direction === "asc"
		? sort.map((s) => (s.key === key ? { key, direction: "desc" as const } : s))
		: sort.filter((s) => s.key !== key)
}

/** A value as copied text that pastes back as the same value: labels for choices, ISO dates, raw numbers. */
export const copiedText = (property: Property, value: Value, locale: string | undefined): string => {
	if (value === null) return ""
	const label = (v: string) => property.options?.find((o) => o.value === v)?.label ?? v
	const flat = (text: string) => text.replaceAll(/[\t\r\n]+/gu, " ")
	switch (property.kind) {
		case "select":
		case "person":
			return typeof value === "string" ? flat(label(value)) : ""
		case "multiSelect":
		case "relation":
			return Array.isArray(value) ? value.map((v) => flat(label(v))).join(", ") : ""
		case "attachment":
			return Array.isArray(value) ? value.join(" ") : ""
		case "checkbox":
			return value === true ? "true" : "false"
		case "rollup":
		case "formula":
			return flat(formatValue(property, value, locale))
		default:
			return Array.isArray(value) ? value.join(", ") : flat(String(value))
	}
}

/** Reads pasted text as a value of the property's kind: choices by label or value, lists by comma. */
export const pastedValue = (property: Property, text: string): Value => {
	const trimmed = text.trim()
	if (trimmed === "") return property.kind === "attachment" ? [] : null
	const choice = (t: string) =>
		property.options?.find((o) => o.value === t || o.label.toLowerCase() === t.toLowerCase())?.value ?? t
	switch (property.kind) {
		case "select":
		case "person":
			return choice(trimmed)
		case "multiSelect":
		case "relation":
			return trimmed
				.split(",")
				.map((t) => t.trim())
				.filter((t) => t !== "")
				.map(choice)
		case "rating": {
			const stars = [...trimmed].filter((c) => c === "★").length
			return stars > 0 ? stars : parseInput(property, text)
		}
		case "checkbox":
			return ["true", "yes", "1", "✓", "x", "checked"].includes(trimmed.toLowerCase())
		default:
			return parseInput(property, text)
	}
}

/** What a field takes, for a paste it couldn't: "Estimate takes a number." */
export const takesText = (property: Property): string => {
	const takes: Partial<Record<Property["kind"], string>> = {
		number: "a number",
		date: "a date, like 2026-12-04",
		select: "one of its choices",
		person: "one of its people",
		multiSelect: "its choices, separated by commas",
		relation: "records it can link, by title",
		rating: `a whole number from 0 to ${property.max ?? 5}`,
		checkbox: "true or false",
		email: "an email address",
		url: "a link",
		attachment: "file links",
	}
	return `${property.label} takes ${takes[property.kind] ?? "a different value"}.`
}

/** Whether a field's values read as numbers, so its cells sit right-aligned. */
export const numeric = (property: Property) => valueKind(property) === "number"
