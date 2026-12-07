import { Mount, type View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema, Stream } from "effect"
import { Glyph, GlyphView } from "./Glyph.ts"
import { sx } from "./Sx.ts"
import { color, corner, density, font, space, stroke } from "./tokens.stylex.ts"

// Typed properties, as the work-object kit shares them: List, Table, Board, Timeline and Detail
// describe their rows, columns and fields with these, so an app maps its own domain onto plain
// data once. A property is a typed field ("Status", a select); an item is one object with a value
// per property. Editing is a request: the component shows the new value at once, the app sends
// its command, and refuses with a sentence, or the value comes back through props.

import { Outcome } from "./domain/Outcome.ts"
import {
	CellState,
	isComputedKind,
	Item,
	OptionTone,
	Property,
	PropertyKind,
	PropertyOption,
	Provenance,
	Sort,
	Value,
} from "./domain/Record.ts"
import { labels, localeOf, localeSource } from "./Locale.ts"
import { propertyLabels } from "./locale/en/property.ts"
import { motionStyles } from "./Motion.ts"

const { t } = labels(propertyLabels)

// The schemas live in the domain; these names stay for code written against this module.
export { CellState, Item, OptionTone, Outcome, Property, PropertyKind, PropertyOption, Provenance, Sort, Value }

/** A change the person asked for, shown until it settles. */
export const Edit = Schema.Struct({ request: Schema.String, item: Schema.String, key: Schema.String, value: Value })
export type Edit = typeof Edit.Type

/** A button above the list for the selected items: "Archive", "Mark done". */
export const ItemAction = Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	tone: Schema.optional(Schema.Literals(["neutral", "accent", "danger"])),
	/** destructive or irreversible: an agent must name the items it applies to, and a person confirms */
	consequential: Schema.optional(Schema.Boolean),
	/**
	 * in a List: one key that runs it on the focused row, or on the selection when the focused row is
	 * in it, as `e` marks mail done
	 */
	key: Schema.optional(Schema.String),
})
export type ItemAction = typeof ItemAction.Type

// --- values ------------------------------------------------------------------------------------

export const sameValue = (a: Value | undefined, b: Value | undefined): boolean => {
	const x = a ?? null
	const y = b ?? null
	if (isList(x) && isList(y)) return x.length === y.length && x.every((v, i) => v === y[i])
	return x === y
}

export const isEmpty = (value: Value | undefined) =>
	value === null || value === undefined || value === "" || (Array.isArray(value) && value.length === 0)

/** Whether a value is a list (a multi-select's, a relation's, files'). A guard, because `Array.isArray` narrows a readonly list to `any[]`. */
export const isList = (value: Value | undefined): value is ReadonlyArray<string> => Array.isArray(value)

/** A value as a list of strings: a list as it is, nothing for empty, else the one value. */
export const listOf = (value: Value | undefined): ReadonlyArray<string> =>
	isList(value) ? value : value === null || value === undefined ? [] : [String(value)]

/** The key of an item's title, as a column, a sort key and an edit's key. */
export const TITLE = "title"

/** An item's value for a key: its title for `title`, else its `values` entry. */
export const readValue = (item: Item, key: string): Value => (key === TITLE ? item.title : (item.values[key] ?? null))

export const optionOf = (property: Property, value: string) => property.options?.find((o) => o.value === value)

const dateOnly = /^\d{4}-\d{2}-\d{2}$/u

/** Formats a date value with Intl; a date without a time is shown as that calendar day everywhere. */
export const formatDate = (value: string, locale: string | undefined, options?: Intl.DateTimeFormatOptions) => {
	const date = new Date(dateOnly.test(value) ? `${value}T00:00:00Z` : value)
	if (Number.isNaN(date.getTime())) return value
	return new Intl.DateTimeFormat(locale, {
		month: "short",
		day: "numeric",
		timeZone: dateOnly.test(value) ? "UTC" : undefined,
		...options,
	}).format(date)
}

/** The kind a field's values behave as: a rollup or formula behaves as its result; the rest as themselves. */
export const valueKind = (property: Property): PropertyKind =>
	isComputedKind(property.kind) ? (property.result ?? "text") : property.kind

/** A short mark for each kind, as a column header or a field list shows it. */
export const kindGlyph: Record<PropertyKind, string> = {
	text: "Aa",
	number: "#",
	date: "◷",
	select: "◉",
	multiSelect: "☰",
	person: "@",
	checkbox: "☑",
	url: "↗",
	email: "✉",
	phone: "☏",
	rating: "★",
	attachment: "⎘",
	relation: "⇄",
	rollup: "Σ",
	formula: "ƒ",
}

/** Each kind's name, as a field editor offers it. */
export const kindLabel: Record<PropertyKind, string> = {
	text: "Text",
	number: "Number",
	date: "Date",
	select: "Select",
	multiSelect: "Multi-select",
	person: "Person",
	checkbox: "Checkbox",
	url: "URL",
	email: "Email",
	phone: "Phone",
	rating: "Rating",
	attachment: "Files",
	relation: "Relation",
	rollup: "Rollup",
	formula: "Formula",
}

/** A column's width by its field's kind, in pixels, until the view says otherwise. */
export const kindWidth: Record<PropertyKind, number> = {
	text: 220,
	number: 132,
	date: 130,
	select: 150,
	multiSelect: 200,
	person: 170,
	checkbox: 96,
	url: 200,
	email: 210,
	phone: 150,
	rating: 132,
	attachment: 200,
	relation: 200,
	rollup: 120,
	formula: 140,
}

/** A rating field's most stars. */
export const ratingMax = (property: Property) => Math.max(1, Math.min(10, Math.round(property.max ?? 5)))

/** A file's name from its URL: the last path segment, decoded. */
export const fileName = (url: string) => {
	const path = url.split(/[?#]/u)[0] ?? url
	const last = path.split("/").filter((part) => part !== "").at(-1) ?? url
	try {
		return decodeURIComponent(last)
	} catch {
		return last
	}
}

/** A number in the field's format: "1,234", "12.5%", "$1,200.00". */
export const formatNumber = (property: Property, value: number, locale?: string): string => {
	const format = property.format
	const digits =
		format?.decimals === undefined
			? {}
			: { minimumFractionDigits: format.decimals, maximumFractionDigits: format.decimals }
	try {
		switch (format?.style) {
			case "integer":
				return new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(value)
			case "percent":
				return new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1, ...digits }).format(value)
			case "currency":
				return new Intl.NumberFormat(locale, { style: "currency", currency: format.currency ?? "USD", ...digits }).format(
					value,
				)
			default:
				return new Intl.NumberFormat(locale, digits).format(value)
		}
	} catch {
		return String(value)
	}
}

/** A phone number as dialled: digits and a leading plus, for a tel: link. */
export const dialable = (phone: string) => phone.replace(/[^\d+]/gu, "")

/** A value as plain text, for screen readers, titles and agents. */
export const formatValue = (property: Property, value: Value | undefined, locale?: string): string => {
	if (isComputedKind(property.kind) && property.error !== undefined) return `Error: ${property.error}`
	if (isEmpty(value)) return property.empty ?? ""
	switch (valueKind(property)) {
		case "select":
		case "person":
			return optionOf(property, String(value))?.label ?? String(value)
		case "multiSelect":
		case "relation":
			return listOf(value).map((v) => optionOf(property, v)?.label ?? v).join(", ")
		case "attachment":
			return listOf(value).map(fileName).join(", ")
		case "checkbox":
			return value === true ? "Yes" : "No"
		case "number":
			return typeof value === "number" ? formatNumber(property, value, locale) : String(value)
		case "rating":
			return typeof value === "number" ? `${value} of ${ratingMax(property)}` : String(value)
		case "date":
			return formatDate(String(value), locale)
		default:
			return String(value)
	}
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u
const PHONE = /^\+?[\d\s().-]{5,}$/u

/** Checks a value an agent or a person sent against the property's kind and choices. */
export const invalidValue = (property: Property, value: Value): string | undefined => {
	if (isComputedKind(property.kind)) return `${property.label} is computed; it can't be set.`
	if (value === null) return undefined
	const known = (v: string) => property.options === undefined || property.options.some((o) => o.value === v)
	switch (property.kind) {
		case "select":
		case "person":
			return typeof value === "string" && known(value)
				? undefined
				: `${String(value)} isn't a choice for ${property.label}.`
		case "multiSelect":
			return isList(value) && value.every(known) ? undefined : `${property.label} takes a list of its choices.`
		case "relation":
			if (!isList(value) || !value.every(known)) return `${property.label} takes a list of record ids it can link.`
			return property.relation?.multiple === false && value.length > 1
				? `${property.label} links one record.`
				: undefined
		case "attachment":
			return isList(value) && value.every((v) => v.trim() !== "")
				? undefined
				: `${property.label} takes a list of file URLs.`
		case "checkbox":
			return typeof value === "boolean" ? undefined : `${property.label} is true or false.`
		case "number":
			return typeof value === "number" && Number.isFinite(value) ? undefined : `${property.label} is a number.`
		case "rating":
			return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= ratingMax(property)
				? undefined
				: `${property.label} is a whole number from 0 to ${ratingMax(property)}.`
		case "date":
			return typeof value === "string" && !Number.isNaN(new Date(value).getTime())
				? undefined
				: `${property.label} is an ISO date, such as 2026-01-31.`
		case "email":
			return typeof value === "string" && EMAIL.test(value) ? undefined : `${property.label} is an email address.`
		case "phone":
			return typeof value === "string" && PHONE.test(value) ? undefined : `${property.label} is a phone number.`
		default:
			return typeof value === "string" ? undefined : `${property.label} is text.`
	}
}

/** Reads what a native control holds back into a value of the property's kind. */
export const parseInput = (property: Property, text: string): Value => {
	const trimmed = text.trim()
	if (trimmed === "") return property.kind === "attachment" ? [] : null
	switch (property.kind) {
		case "number":
		case "rating": {
			const n = Number(property.format?.style === "percent" ? trimmed.replace(/%$/u, "") : trimmed.replace(/[,\s]/gu, ""))
			if (!Number.isFinite(n)) return trimmed
			return property.format?.style === "percent" && trimmed.endsWith("%") ? n / 100 : n
		}
		case "attachment":
			return trimmed.split(/[\s,]+/u).filter((part) => part !== "")
		case "text":
			return text
		default:
			return trimmed
	}
}

/** What a native input shows for a value. */
export const inputText = (value: Value | undefined) =>
	value === null || value === undefined || typeof value === "boolean"
		? ""
		: isList(value)
			? value.join(" ")
			: String(value)

/**
 * How a person changes a field in place: a menu of choices (select, person, multi-select,
 * relation, rating), a text input, a toggle (checkbox), or nothing (rollup, formula).
 */
export const editorOf = (property: Property): "menu" | "input" | "toggle" | "none" => {
	switch (property.kind) {
		case "select":
		case "person":
		case "multiSelect":
		case "relation":
		case "rating":
			return "menu"
		case "checkbox":
			return "toggle"
		case "rollup":
		case "formula":
			return "none"
		default:
			return "input"
	}
}

/** Whether a menu of this field picks several choices (it stays open between picks). */
export const picksMany = (property: Property) =>
	property.kind === "multiSelect" || (property.kind === "relation" && property.relation?.multiple !== false)

/** The input type for a field edited as text. */
export const inputType = (property: Property) => {
	switch (property.kind) {
		case "date":
			return "date"
		case "url":
			return "url"
		case "email":
			return "email"
		case "phone":
			return "tel"
		default:
			return "text"
	}
}

/** The choices a menu offers for a field: its options, or a rating's star counts. */
export const choicesOf = (property: Property): ReadonlyArray<PropertyOption> =>
	property.kind === "rating"
		? Array.from({ length: ratingMax(property) + 1 }, (_, n) => ({
				value: String(n),
				label: n === 0 ? "No rating" : `${"★".repeat(n)}${"☆".repeat(ratingMax(property) - n)}`,
			}))
		: (property.options ?? [])

/** A menu's picked value as the field's value: a rating's number, or the choice itself. */
export const choiceValue = (property: Property, choice: string): Value =>
	property.kind === "rating" ? Number(choice) : choice

/** Why nobody can edit a field here, or undefined: its `readOnly`, or that it's computed. */
export const fieldLocked = (property: Property): string | undefined =>
	property.readOnly ??
	(property.kind === "formula"
		? `${property.label} is a formula.`
		: property.kind === "rollup"
			? `${property.label} is a rollup.`
			: undefined)

// --- order and groups ----------------------------------------------------------------------------

const rank = (property: Property, value: Value | undefined): number => {
	if (property.options === undefined || isEmpty(value)) return Number.MAX_SAFE_INTEGER
	const first = isList(value) ? value[0] : value
	const index = property.options.findIndex((o) => o.value === first)
	return index < 0 ? Number.MAX_SAFE_INTEGER - 1 : index
}

/** Orders two values the way a person expects: choices in their order, text by the locale, empty last. */
export const compareValues = (
	property: Property,
	a: Value | undefined,
	b: Value | undefined,
	collator: Intl.Collator,
) => {
	const ea = isEmpty(a)
	const eb = isEmpty(b)
	if (ea || eb) return ea === eb ? 0 : ea ? 1 : -1
	switch (valueKind(property)) {
		case "select":
		case "multiSelect":
			return rank(property, a) - rank(property, b)
		case "person":
		case "relation":
			// linked records by their titles, then by how many
			return (
				collator.compare(formatValue(property, a), formatValue(property, b)) ||
				(isList(a) ? a.length : 1) - (isList(b) ? b.length : 1)
			)
		case "attachment":
			return (isList(a) ? a.length : 1) - (isList(b) ? b.length : 1)
		case "number":
		case "rating":
			return Number(a) - Number(b)
		case "date":
			return new Date(String(a)).getTime() - new Date(String(b)).getTime()
		case "checkbox":
			return Number(a === true) - Number(b === true)
		default:
			return collator.compare(String(a), String(b))
	}
}

const titleProperty: Property = { key: TITLE, label: "Title", kind: "text" }

/** The items in `sort` order (stable); without a sort, as the app gave them. */
export const sortItems = (
	items: ReadonlyArray<Item>,
	properties: ReadonlyArray<Property>,
	sort: Sort | ReadonlyArray<Sort> | null | undefined,
	locale: string | undefined,
): ReadonlyArray<Item> => {
	const sorts = (sort === null || sort === undefined ? [] : "key" in sort ? [sort] : sort).flatMap((s) => {
		const property = s.key === TITLE ? titleProperty : properties.find((p) => p.key === s.key)
		return property === undefined ? [] : [{ property, key: s.key, sign: s.direction === "asc" ? 1 : -1 }]
	})
	if (sorts.length === 0) return items
	const collator = new Intl.Collator(locale, { numeric: true, sensitivity: "base" })
	const order = (x: Item, y: Item) => {
		for (const s of sorts) {
			const d = compareValues(s.property, readValue(x, s.key), readValue(y, s.key), collator)
			// empty values stay last in either direction
			if (d !== 0) return isEmpty(readValue(x, s.key)) || isEmpty(readValue(y, s.key)) ? d : s.sign * d
		}
		return 0
	}
	return items
		.map((item, index) => ({ item, index }))
		.sort((x, y) => order(x.item, y.item) || x.index - y.index)
		.map((x) => x.item)
}

export interface Group {
	/** the group's value: an option's value, "" for empty, "true"/"false" for a checkbox */
	readonly value: string
	readonly label: string
	readonly glyph?: Glyph
	readonly items: ReadonlyArray<Item>
}

/** The group an item falls in: a multi-select groups by its first choice. */
export const groupValue = (value: Value | undefined): string =>
	isEmpty(value) ? "" : isList(value) ? (value[0] ?? "") : String(value)

/**
 * Items in groups by one property. Choices come in their own order and every choice gets a group,
 * even an empty one, when `all` is set (a board's columns); otherwise only groups with items.
 */
export const groupItems = (
	items: ReadonlyArray<Item>,
	property: Property,
	options: { readonly all?: boolean; readonly locale?: string | undefined },
): ReadonlyArray<Group> => {
	const buckets = new Map<string, Array<Item>>()
	for (const item of items) {
		const key = groupValue(item.values[property.key])
		const bucket = buckets.get(key)
		if (bucket === undefined) buckets.set(key, [item])
		else bucket.push(item)
	}
	const empty = property.empty ?? `No ${property.label.toLowerCase()}`
	const groups: Array<Group> = []
	const seen = new Set<string>()
	for (const option of property.options ?? []) {
		seen.add(option.value)
		const bucket = buckets.get(option.value)
		if (bucket === undefined && options.all !== true) continue
		const group = { value: option.value, label: option.label, items: bucket ?? [] }
		groups.push(option.glyph === undefined ? group : { ...group, glyph: option.glyph })
	}
	const rest = [...buckets.keys()].filter((k) => !seen.has(k) && k !== "")
	const collator = new Intl.Collator(options.locale, { numeric: true })
	for (const key of rest.sort((a, b) => collator.compare(a, b))) {
		groups.push({
			value: key,
			label:
				property.kind === "checkbox" ? (key === "true" ? property.label : `Not ${property.label.toLowerCase()}`) : key,
			items: buckets.get(key)!,
		})
	}
	const none = buckets.get("")
	if (none !== undefined || (options.all === true && property.kind !== "checkbox")) {
		groups.push({ value: "", label: empty, items: none ?? [] })
	}
	return groups
}

// --- requests ------------------------------------------------------------------------------------

export type Shown =
	| { readonly _tag: "Settled" }
	| { readonly _tag: "Pending"; readonly value: Value; readonly request: string }
	| { readonly _tag: "Refused"; readonly message: string; readonly request: string }

/** What a cell shows given the edits waiting on it: the asked-for value, a refusal, or the app's value. */
export const shownEdit = (
	pending: ReadonlyArray<Edit>,
	outcomes: ReadonlyArray<Outcome> | undefined,
	item: Item | undefined,
	key: string,
): Shown => {
	for (let i = pending.length - 1; i >= 0; i--) {
		const edit = pending[i]!
		if (edit.item !== item?.id || edit.key !== key) continue
		const outcome = outcomes?.find((o) => o.request === edit.request)
		if (outcome?._tag === "Accepted") return { _tag: "Settled" }
		if (outcome?._tag === "Refused") return { _tag: "Refused", message: outcome.reason, request: edit.request }
		if (item !== undefined && sameValue(readValue(item, key), edit.value)) return { _tag: "Settled" }
		return { _tag: "Pending", value: edit.value, request: edit.request }
	}
	return { _tag: "Settled" }
}

/**
 * Drops the edits that have settled, the refusals the person dismissed, and any edit an item no
 * longer exists for. Keeps the newest 50, so the Model stays small however long a page is open.
 */
export const prunePending = (
	pending: ReadonlyArray<Edit>,
	items: ReadonlyArray<Item>,
	outcomes: ReadonlyArray<Outcome> | undefined,
	dismissed: ReadonlyArray<string>,
): ReadonlyArray<Edit> => {
	const byId = new Map(items.map((i) => [i.id, i]))
	const kept = pending.filter((edit, index) => {
		if (dismissed.includes(edit.request)) return false
		const item = byId.get(edit.item)
		if (item === undefined) return false
		// a later edit of the same cell replaces this one
		if (pending.slice(index + 1).some((e) => e.item === edit.item && e.key === edit.key)) return false
		return shownEdit([edit], outcomes, item, edit.key)._tag !== "Settled"
	})
	return kept.slice(-50)
}

/** The refusals to show: one per cell, newest last. */
export const refusals = (
	pending: ReadonlyArray<Edit>,
	items: ReadonlyArray<Item>,
	outcomes: ReadonlyArray<Outcome> | undefined,
): ReadonlyArray<{
	readonly item: string
	readonly key: string
	readonly message: string
	readonly request: string
}> => {
	const byId = new Map(items.map((i) => [i.id, i]))
	return pending.flatMap((edit) => {
		const shown = shownEdit(pending, outcomes, byId.get(edit.item), edit.key)
		return shown._tag === "Refused" && shown.request === edit.request
			? [{ item: edit.item, key: edit.key, message: shown.message, request: edit.request }]
			: []
	})
}

// --- display -------------------------------------------------------------------------------------

const styles = stylex.create({
	value: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.sm,
		minWidth: 0,
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap",
	},
	empty: { color: color.faint },
	chips: { display: "inline-flex", alignItems: "center", gap: space.xs, minWidth: 0, maxWidth: "100%", overflow: "hidden" },
	// a fitted chip keeps its width; no display here, so `hidden` takes it out of the line
	fitItem: { flexShrink: 0 },
	chipWhole: { flexShrink: 0 },
	moreChip: { color: color.muted, fontVariantNumeric: "tabular-nums" },
	// a chip that doesn't fit shrinks and ends its label with an ellipsis, rather than being cut off
	chip: {
		display: "inline-flex",
		flexShrink: 1,
		minWidth: 0,
		alignItems: "center",
		gap: space.xs,
		paddingInline: space.sm,
		height: 20,
		boxSizing: "border-box",
		borderRadius: corner.pill,
		// a quiet fill, no outline: a row of labels reads as text, not as a row of buttons; a tint of the
		// ink, so it shows on a hovered or selected row too
		backgroundColor: `color-mix(in srgb, ${color.fg} 6%, transparent)`,
		fontSize: font.xs,
		fontWeight: 500,
		color: color.fg,
		whiteSpace: "nowrap",
	},
	number: { fontVariantNumeric: "tabular-nums" },
	// a long address ends in an ellipsis inside its cell; the title holds the whole of it
	link: {
		display: "inline-block", maxWidth: "100%", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", verticalAlign: "bottom",
		// an address, a number or a link in a field is a whole row to a finger
		lineHeight: { default: null, "@media (pointer: coarse)": density.control },
		color: color.accent, textDecoration: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } },
	},
	label: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	agent: { color: color.agent, fontSize: font.xs, flexShrink: 0 },
	spinner: {
		display: "inline-block",
		flexShrink: 0,
		width: 10,
		height: 10,
		borderRadius: corner.pill,
		borderWidth: 1.5,
		borderStyle: "solid",
		borderColor: color.lineStrong,
		borderTopColor: color.agent,
		animationName: { default: stylex.keyframes({ to: { transform: "rotate(360deg)" } }), "@media (prefers-reduced-motion: reduce)": "none" },
		animationDuration: "0.9s",
		animationIterationCount: "infinite",
		animationTimingFunction: "linear",
	},
	shimmer: {
		display: "inline-block",
		width: 64,
		height: 10,
		borderRadius: corner.tag,
	},
	outdated: { width: 6, height: 6, flexShrink: 0, borderRadius: corner.pill, backgroundColor: color.warning },
	error: { color: color.danger, fontSize: font.xs },
	ring: {
		display: "inline-block",
		boxSizing: "border-box",
		width: 16,
		height: 16,
		borderRadius: corner.pill,
		borderWidth: stroke.hairline,
		borderStyle: "dashed",
		borderColor: color.lineStrong,
	},
	pill: {
		display: "inline-flex",
		flexShrink: 0,
		alignItems: "center",
		gap: space.sm,
		maxWidth: "100%",
		height: 20,
		boxSizing: "border-box",
		paddingInline: space.sm,
		borderRadius: corner.pill,
		// a quiet fill, no outline: a row of labels reads as text, not as a row of buttons; a tint of the
		// ink, so it shows on a hovered or selected row too
		backgroundColor: `color-mix(in srgb, ${color.fg} 6%, transparent)`,
		fontSize: font.xs,
		fontWeight: 500,
		color: color.fg,
		whiteSpace: "nowrap",
		overflow: "hidden",
		textOverflow: "ellipsis",
	},
	dot: { width: 6, height: 6, flexShrink: 0, borderRadius: corner.pill },
	gray: { backgroundColor: color.neutral },
	red: { backgroundColor: color.danger },
	orange: { backgroundColor: color.warning },
	yellow: { backgroundColor: color.caution },
	green: { backgroundColor: color.success },
	blue: { backgroundColor: color.info },
	indigo: { backgroundColor: color.done },
	purple: { backgroundColor: color.agent },
	failed: { color: color.danger, fontSize: font.xs, fontWeight: 600, letterSpacing: "0.02em", fontVariantNumeric: "tabular-nums" },
	computed: { color: color.muted },
	stars: { display: "inline-flex", alignItems: "center", gap: 1, fontSize: font.sm, lineHeight: 1, letterSpacing: 0 },
	star: { color: color.lineStrong },
	starOn: { color: color.caution },
	record: { maxWidth: 180, color: color.fg },
	recordMark: { color: color.faint, fontSize: 10 },
	file: { maxWidth: 160, minBlockSize: { default: null, "@media (pointer: coarse)": density.control }, textDecoration: "none", color: color.fg, borderRadius: corner.tag },
	fileMark: {
		paddingInline: 3,
		borderRadius: `calc(${corner.tag} - 3px)`,
		backgroundColor: color.hover,
		color: color.muted,
		fontSize: 9,
		fontWeight: 600,
		letterSpacing: "0.04em",
	},
	more: { color: color.faint, fontSize: font.xs, fontVariantNumeric: "tabular-nums" },
	writer: { width: 5, height: 5, flexShrink: 0, borderRadius: corner.pill, backgroundColor: color.faint, opacity: 0.7 },
})

/**
 * A value as it reads in a cell: a choice's glyph and label, chips for a multi-select, a short
 * date, a number in the locale's format. `iconOnly` keeps only the glyph (a row's status ring).
 */
/** A choice as a colored pill, with its glyph when it has one. */
/**
 * Fits a line of chips to the room it has: chips that fit whole show, the rest fold into the "+N"
 * chip, whose tooltip and accessible name list them. It measures on mount, when the cell resizes and
 * when the chips change, so a chip is never cut mid-word at any width.
 *
 * Every line on the page fits in one pass a frame: show everything, read every width, then hide what
 * doesn't fit. Reading after each write would lay the page out once per chip, which a grid of tagged
 * rows turns into seconds.
 */
const waitingLines = new Set<HTMLElement>()
let fitFrame = 0

const fitLines = () => {
	fitFrame = 0
	const lines = [...waitingLines].filter((node) => node.isConnected)
	waitingLines.clear()
	const jobs = lines.flatMap((node) => {
		const more = node.querySelector<HTMLElement>(":scope > [data-chip-more]")
		return more === null ? [] : [{ node, more, label: more.firstElementChild as HTMLElement | null, items: [...node.querySelectorAll<HTMLElement>(":scope > [data-chip]")] }]
	})
	// write: everything in, and "+N" at its widest
	for (const { items, more, label } of jobs) {
		for (const item of items) item.hidden = false
		more.hidden = false
		if (label !== null) label.textContent = `+${items.length}`
	}
	// read, once for every line; widths in layout pixels, whatever transform scales the page
	const measured = jobs.map((job) => {
		const { node, items, more } = job
		const style = getComputedStyle(node)
		const box = node.getBoundingClientRect()
		const scale = node.offsetWidth > 0 && box.width > 0 ? box.width / node.offsetWidth : 1
		const width = (element: Element) => element.getBoundingClientRect().width / scale
		return {
			...job,
			fits: node.scrollWidth <= node.clientWidth + 1,
			room: node.clientWidth - (parseFloat(style.paddingInlineStart) || 0) - (parseFloat(style.paddingInlineEnd) || 0),
			gap: parseFloat(style.columnGap) || 0,
			widths: items.map(width),
			moreWidth: width(more),
		}
	})
	// write: hide what doesn't fit
	for (const { items, more, label, fits, room, gap, widths, moreWidth } of measured) {
		const all = widths.reduce((sum, w) => sum + w, 0) + gap * Math.max(0, items.length - 1)
		let shown = items.length
		if (!fits && all > room + 1) {
			shown = 0
			let used = moreWidth
			for (const w of widths) {
				if (used + w + gap > room + 1) break
				used += w + gap
				shown++
			}
			if (shown === items.length) shown--
		}
		items.forEach((item, index) => { item.hidden = index >= shown })
		more.hidden = shown === items.length
		if (shown === items.length) {
			more.removeAttribute("title")
			more.removeAttribute("aria-label")
			continue
		}
		if (label !== null) label.textContent = `+${items.length - shown}`
		const rest = items.slice(shown).map((item) => item.dataset["chip"] ?? "")
		more.title = rest.join(", ")
		more.setAttribute("aria-label", `and ${rest.length} more: ${rest.join(", ")}`)
	}
}

const fitSoon = (node: HTMLElement) => {
	waitingLines.add(node)
	if (fitFrame === 0) fitFrame = requestAnimationFrame(fitLines)
}

export const FitChips = Mount.makeStream("Property.FitChips", {}, (node: HTMLElement) =>
	Stream.callback<never>(() =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const schedule = () => fitSoon(node)
				schedule()
				const resize = new ResizeObserver(schedule)
				if (node.parentElement !== null) resize.observe(node.parentElement)
				// the chips themselves changing; the "+N" text is a grandchild, so writing it doesn't come back here
				const mutation = new MutationObserver(schedule)
				mutation.observe(node, { childList: true })
				return () => {
					waitingLines.delete(node)
					resize.disconnect()
					mutation.disconnect()
				}
			}),
			(cleanup) => Effect.sync(cleanup),
		),
	),
)

export const Pill = <M>(h: Html.H<M>, option: PropertyOption) =>
	h.span
		.attrs({ title: option.label, "data-tone": option.tone, ...sx(styles.pill) })
		.children(
			option.glyph !== undefined && option.glyph._tag !== "Swatch"
				? GlyphView(h, option.glyph)
				: option.tone !== undefined && h.span.attrs({ "aria-hidden": "true", ...sx(styles.dot, styles[option.tone]) }),
			option.label,
		)

export const ValueView = <M>(
	h: Html.H<M>,
	options: {
		/** the field the value belongs to, which decides how it's drawn */
		readonly property: Property
		/** the value to show; undefined shows it empty */
		readonly value: Value | undefined
		/** for dense rows: a choice with a glyph or a tone shows only the glyph or its colored dot, and fewer attachments show */
		readonly iconOnly?: boolean
		/** @deprecated Use `iconOnly`. */
		readonly compact?: boolean
		/** the locale numbers and dates are formatted in; the browser's by default */
		readonly locale?: string | undefined
		/** an empty value shows its words ("No assignee"), as a property panel does */
		readonly labelEmpty?: boolean
	},
): View.Content<M, never> => {
	const { property, value } = options
	const compact = options.iconOnly ?? options.compact
	const locale = localeOf(h, options.locale)
	if (isComputedKind(property.kind) && property.error !== undefined) {
		return h.span
			.attrs({ title: property.error, "aria-label": t(h, "property.errorError", { error: property.error }), ...sx(styles.value, styles.failed) })
			.children(t(h, "property.error"))
	}
	if (property.kind === "rating") {
		const max = ratingMax(property)
		const n = typeof value === "number" ? Math.max(0, Math.min(max, Math.round(value))) : 0
		return h.span
			.attrs({ role: "img", "aria-label": formatValue(property, value, locale) || t(h, "property.noRating"), ...sx(styles.stars) })
			.children(
				...Array.from({ length: max }, (_, i) =>
					h.span.key(String(i)).attrs(sx(styles.star, i < n && styles.starOn)).children("★"),
				),
			)
	}
	if (isEmpty(value) && property.kind !== "checkbox") {
		const words = property.empty ?? `No ${property.label.toLowerCase()}`
		const look =
			options.labelEmpty === true ? "label" : (property.emptyAs ?? (property.kind === "person" ? "ring" : "blank"))
		switch (look) {
			case "label":
				return h.span.attrs(sx(styles.value, styles.empty)).children(words)
			case "dash":
				return h.span.attrs({ title: words, ...sx(styles.value, styles.empty) }).children("–")
			case "ring":
				return h.span
					.attrs({ title: words, ...sx(styles.value) })
					.children(h.span.attrs({ role: "img", "aria-label": words, ...sx(styles.ring) }))
			default:
				return h.span.attrs({ title: words, ...sx(styles.value) })
		}
	}
	switch (valueKind(property)) {
		case "select":
		case "person": {
			const option = optionOf(property, String(value))
			const label = option?.label ?? String(value)
			// a toned choice in a tight spot keeps its color and gives the room to the title
			if (option?.tone !== undefined && compact === true && (option.glyph === undefined || option.glyph._tag === "Swatch")) {
				return h.span.attrs({ title: label, ...sx(styles.value) }).children(h.span.attrs({ role: "img", "aria-label": label, ...sx(styles.dot, styles[option.tone]) }))
			}
			if (option?.tone !== undefined) return Pill(h, option)
			if (option?.glyph !== undefined && compact === true) {
				return h.span.attrs({ title: label, ...sx(styles.value) }).children(GlyphView(h, option.glyph))
			}
			return h.span
				.attrs(sx(styles.value))
				.children(
					option?.glyph !== undefined && GlyphView(h, option.glyph),
					h.span.attrs(sx(styles.label)).children(label),
				)
		}
		case "multiSelect":
			// one line of whole chips: the ones that fit, then "+N" with the rest in its tooltip
			return h.span.attrs(sx(styles.chips)).onMount(FitChips()).children(
				...(value as ReadonlyArray<string>).map((v) => {
					const option = optionOf(property, v)
					const label = option?.label ?? v
					const chip = option?.tone !== undefined
						? Pill(h, option)
						: compact === true && option?.glyph !== undefined
							? h.span.attrs({ title: option.label }).children(GlyphView(h, option.glyph))
							: h.span.attrs(sx(styles.chip, styles.chipWhole)).children(option?.glyph !== undefined && GlyphView(h, option.glyph), label)
					return h.span.key(v).attrs({ "data-chip": label, ...sx(styles.fitItem) }).children(chip)
				}),
				h.span.key(":more").attrs({ "data-chip-more": "", hidden: "", ...sx(styles.fitItem) }).children(h.span.attrs(sx(styles.chip, styles.chipWhole, styles.moreChip))),
			)
		case "checkbox":
			return h.span.attrs(sx(styles.value)).children(value === true ? "✓" : "")
		case "number":
			return h.span.attrs(sx(styles.value, styles.number)).children(formatValue(property, value, locale))
		case "url":
			return h.a
				.attrs({
					href: String(value),
					rel: "noopener noreferrer",
					target: "_blank",
					tabindex: "-1",
					title: String(value),
					...sx(styles.link),
				})
				.children(String(value).replace(/^https?:\/\//u, ""))
		case "email":
			return h.a
				.attrs({ href: `mailto:${String(value)}`, tabindex: "-1", title: String(value), ...sx(styles.link) })
				.children(String(value))
		case "phone":
			return h.a
				.attrs({ href: `tel:${dialable(String(value))}`, tabindex: "-1", ...sx(styles.link, styles.number) })
				.children(String(value))
		case "relation":
			return h.span.attrs(sx(styles.chips)).children(
				...listOf(value).map((id) =>
					h.span
						.key(id)
						.attrs({ title: optionOf(property, id)?.label ?? id, ...sx(styles.chip, styles.record) })
						.children(
							h.span.attrs({ "aria-hidden": "true", ...sx(styles.recordMark) }).children("↗"),
							h.span.attrs(sx(styles.label)).children(optionOf(property, id)?.label ?? id),
						),
				),
			)
		case "attachment": {
			const files = listOf(value)
			return h.span.attrs(sx(styles.chips)).children(
				...files.slice(0, compact === true ? 1 : 3).map((url) =>
					h.a
						.key(url)
						.attrs({
							href: url,
							rel: "noopener noreferrer",
							target: "_blank",
							tabindex: "-1",
							title: fileName(url),
							...sx(styles.chip, styles.file),
						})
						.children(
							h.span.attrs({ "aria-hidden": "true", ...sx(styles.fileMark) }).children(fileExtension(url)),
							h.span.attrs(sx(styles.label)).children(fileName(url)),
						),
				),
				files.length > (compact === true ? 1 : 3) &&
					h.span.attrs(sx(styles.more)).children(`+${files.length - (compact === true ? 1 : 3)}`),
			)
		}
		default:
			return h.span
				.attrs(sx(styles.value, isComputedKind(property.kind) && styles.computed))
				.children(formatValue(property, value, locale))
	}
}

/** A file's extension, upper case and short, as its chip's mark: "PDF", "PNG". */
export const fileExtension = (url: string) => {
	const name = fileName(url)
	const dot = name.lastIndexOf(".")
	return dot < 0 ? "FILE" : name.slice(dot + 1, dot + 5).toUpperCase()
}

/** The marks around a cell's value: who filled it, whether it's being filled, stale, or failed. */
export const CellMarks = <M>(h: Html.H<M>, state: CellState | undefined) =>
	state === undefined
		? null
		: [
				state.status === "generating" &&
					h.span.attrs({ role: "img", "aria-label": t(h, "property.beingFilled"), ...sx(motionStyles.shimmer, styles.shimmer) }),
				state.status === "outdated" &&
					h.span.attrs({
						role: "img",
						"aria-label": state.note ?? t(h, "property.inputsChanged"),
						title: state.note,
						...sx(styles.outdated),
					}),
				state.status === "error" &&
					h.span.attrs({ title: state.note, ...sx(styles.error) }).children(state.note ?? t(h, "property.failed")),
				state.setBy?.agent === false &&
					h.span.attrs({
						role: "img",
						"aria-label": t(h, "property.setByLabel", { label: state.setBy.label }),
						title: state.setBy.label,
						...sx(styles.writer),
					}),
				state.setBy?.agent === true &&
					h.span
						.attrs({
							role: "img",
							"aria-label": t(h, "property.filledByLabel", { label: state.setBy.label }),
							title: state.setBy.label,
							...sx(styles.agent),
						})
						.children("✦"),
			]

/** A small spinner, for an item that something is working on. */
export const BusyMark = <M>(h: Html.H<M>, label: string) =>
	h.span.attrs({ role: "img", "aria-label": label, title: label, ...sx(styles.spinner) })
