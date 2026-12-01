import type { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Glyph, GlyphView } from "../Glyph.ts"
import { sx } from "../Sx.ts"
import { color, font, radius, space } from "../tokens.stylex.ts"

// Typed properties, as the work-object kit shares them: List, Table, Board, Timeline and Detail
// describe their rows, columns and fields with these, so an app maps its own domain onto plain
// data once. A property is a typed field ("Status", a select); an item is one object with a value
// per property. Editing is a request: the component shows the new value at once, the app sends
// its command, and refuses with a sentence, or the value comes back through props.

export const PropertyKind = Schema.Literals([
	"text",
	"number",
	"date",
	"select",
	"multiSelect",
	"person",
	"checkbox",
	"url",
])
export type PropertyKind = typeof PropertyKind.Type

/** One choice of a select, multi-select or person property, in the order the app wants them shown. */
/** A choice's color, as a database shows its pills. Semantic, so every theme and scheme has one. */
export const OptionTone = Schema.Literals(["gray", "red", "orange", "yellow", "green", "blue", "indigo", "purple"])
export type OptionTone = typeof OptionTone.Type

export const PropertyOption = Schema.Struct({
	value: Schema.String,
	label: Schema.String,
	glyph: Schema.optional(Glyph),
	/** shows the choice as a colored pill (a database's select) instead of a glyph and a label */
	tone: Schema.optional(OptionTone),
})
export type PropertyOption = typeof PropertyOption.Type

export const Property = Schema.Struct({
	/** the key into each item's `values`: "status" */
	key: Schema.String,
	label: Schema.String,
	kind: PropertyKind,
	/** for select, multiSelect and person: every choice, in order (a status workflow's order) */
	options: Schema.optional(Schema.Array(PropertyOption)),
	/** why nobody can edit it here ("Computed from Estimate"); absent means editable */
	readOnly: Schema.optional(Schema.String),
	/** what an empty value reads as: "No assignee" */
	empty: Schema.optional(Schema.String),
	/**
	 * how an empty value looks in a cell, a row or a card: nothing ("blank"), a faint ring where an
	 * avatar or status would be ("ring"), "–" ("dash"), or the `empty` words ("label"). Quiet by
	 * default: a ring for a person, nothing otherwise. A property panel always shows the words.
	 */
	emptyAs: Schema.optional(Schema.Literals(["blank", "ring", "dash", "label"])),
})
export type Property = typeof Property.Type

/**
 * A property's value. text, url: a string; number: a number; date: an ISO date or date-time
 * string; select, person: an option's value; multiSelect: option values; checkbox: a boolean.
 */
export const Value = Schema.Union([
	Schema.Null,
	Schema.String,
	Schema.Number,
	Schema.Boolean,
	Schema.Array(Schema.String),
])
export type Value = typeof Value.Type

/** Who or what set a value, when it wasn't the person typing: "Autofill", "Field agent, run by Ana". */
export const Provenance = Schema.Struct({ label: Schema.String, agent: Schema.Boolean })
export type Provenance = typeof Provenance.Type

/** What a cell says beyond its value. */
export const CellState = Schema.Struct({
	setBy: Schema.optional(Provenance),
	/** generating: an agent is filling it; outdated: its inputs changed; error: filling it failed */
	status: Schema.optional(Schema.Literals(["generating", "outdated", "error"])),
	/** a short reason for the status: "Inputs changed", "No credits left" */
	note: Schema.optional(Schema.String),
	/** why this person can't edit this cell: "Only Ana can edit" */
	locked: Schema.optional(Schema.String),
	/**
	 * a button in the cell: "Run agent" on a cell an agent never filled, "Retry" after an error, or a
	 * button field's press. Clicking it emits `RequestedCellAction` with this id.
	 */
	action: Schema.optional(Schema.Struct({ id: Schema.String, label: Schema.String })),
	/** someone else just changed it: "Ana", "the Weekly triage rule". The cell flashes once. */
	changed: Schema.optional(Schema.String),
})
export type CellState = typeof CellState.Type

/** One object: a row in a list or table, a card on a board, a bar on a timeline. */
export const Item = Schema.Struct({
	id: Schema.String,
	title: Schema.String,
	/** a real link to the item's page */
	href: Schema.optional(Schema.String),
	/** a short identifier shown before the title: "ENG-12" */
	prefix: Schema.optional(Schema.String),
	values: Schema.Record(Schema.String, Value),
	cells: Schema.optional(Schema.Record(Schema.String, CellState)),
	/** a muted line after the title: "Waiting for review", "Changed by the rule Weekly triage" */
	note: Schema.optional(Schema.String),
	/** something is working on it (a spinner mark): "Suggestions processing" */
	busy: Schema.optional(Schema.String),
	/** draws attention: rows that need the person */
	attention: Schema.optional(Schema.Boolean),
	/** why the whole item is read-only here: "This is a duplicate" */
	locked: Schema.optional(Schema.String),
	/** nesting under the item above it, for child items: 0 at the top */
	depth: Schema.optional(Schema.Number),
})
export type Item = typeof Item.Type

/**
 * The app's answer to one request: `refused` is the sentence to show ("This status isn't in the
 * team's workflow"), or null once it's accepted. Without an answer a request is settled when its
 * value comes back through props.
 */
export const Outcome = Schema.Struct({ request: Schema.String, refused: Schema.NullOr(Schema.String) })
export type Outcome = typeof Outcome.Type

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
})
export type ItemAction = typeof ItemAction.Type

/** How a list or table is ordered: by a property's key, or "title". */
export const Sort = Schema.Struct({ key: Schema.String, direction: Schema.Literals(["asc", "desc"]) })
export type Sort = typeof Sort.Type

// --- values ------------------------------------------------------------------------------------

export const sameValue = (a: Value | undefined, b: Value | undefined): boolean => {
	const x = a ?? null
	const y = b ?? null
	if (Array.isArray(x) && Array.isArray(y)) return x.length === y.length && x.every((v, i) => v === y[i])
	return x === y
}

export const isEmpty = (value: Value | undefined) =>
	value === null || value === undefined || value === "" || (Array.isArray(value) && value.length === 0)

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

/** A value as plain text, for screen readers, titles and agents. */
export const formatValue = (property: Property, value: Value | undefined, locale?: string): string => {
	if (isEmpty(value)) return property.empty ?? ""
	switch (property.kind) {
		case "select":
		case "person":
			return optionOf(property, String(value))?.label ?? String(value)
		case "multiSelect":
			return (value as ReadonlyArray<string>).map((v) => optionOf(property, v)?.label ?? v).join(", ")
		case "checkbox":
			return value === true ? "Yes" : "No"
		case "number":
			return typeof value === "number" ? new Intl.NumberFormat(locale).format(value) : String(value)
		case "date":
			return formatDate(String(value), locale)
		default:
			return String(value)
	}
}

/** Checks a value an agent or a person sent against the property's kind and choices. */
export const invalidValue = (property: Property, value: Value): string | undefined => {
	if (value === null) return undefined
	const known = (v: string) => property.options === undefined || property.options.some((o) => o.value === v)
	switch (property.kind) {
		case "select":
		case "person":
			return typeof value === "string" && known(value)
				? undefined
				: `${String(value)} isn't a choice for ${property.label}.`
		case "multiSelect":
			return Array.isArray(value) && value.every(known) ? undefined : `${property.label} takes a list of its choices.`
		case "checkbox":
			return typeof value === "boolean" ? undefined : `${property.label} is true or false.`
		case "number":
			return typeof value === "number" && Number.isFinite(value) ? undefined : `${property.label} is a number.`
		case "date":
			return typeof value === "string" && !Number.isNaN(new Date(value).getTime())
				? undefined
				: `${property.label} is an ISO date, such as 2026-01-31.`
		default:
			return typeof value === "string" ? undefined : `${property.label} is text.`
	}
}

/** Reads what a native control holds back into a value of the property's kind. */
export const parseInput = (property: Property, text: string): Value => {
	const trimmed = text.trim()
	if (trimmed === "") return null
	if (property.kind === "number") {
		const n = Number(trimmed)
		return Number.isFinite(n) ? n : trimmed
	}
	return property.kind === "text" ? text : trimmed
}

/** What a native input shows for a value. */
export const inputText = (value: Value | undefined) =>
	value === null || value === undefined || typeof value === "boolean" || Array.isArray(value) ? "" : String(value)

// --- order and groups ----------------------------------------------------------------------------

const rank = (property: Property, value: Value | undefined): number => {
	if (property.options === undefined || isEmpty(value)) return Number.MAX_SAFE_INTEGER
	const first = Array.isArray(value) ? value[0] : value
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
	switch (property.kind) {
		case "select":
		case "multiSelect":
			return rank(property, a) - rank(property, b)
		case "person":
			return collator.compare(formatValue(property, a), formatValue(property, b))
		case "number":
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
	sort: Sort | null | undefined,
	locale: string | undefined,
): ReadonlyArray<Item> => {
	if (sort === null || sort === undefined) return items
	const property = sort.key === TITLE ? titleProperty : properties.find((p) => p.key === sort.key)
	if (property === undefined) return items
	const collator = new Intl.Collator(locale, { numeric: true, sensitivity: "base" })
	const sign = sort.direction === "asc" ? 1 : -1
	const read = (item: Item) => readValue(item, sort.key)
	return items
		.map((item, index) => ({ item, index }))
		.sort((x, y) => sign * compareValues(property, read(x.item), read(y.item), collator) || x.index - y.index)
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
	isEmpty(value) ? "" : Array.isArray(value) ? (value[0] ?? "") : String(value)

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
		if (outcome !== undefined) {
			return outcome.refused === null
				? { _tag: "Settled" }
				: { _tag: "Refused", message: outcome.refused, request: edit.request }
		}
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
	chips: { display: "inline-flex", alignItems: "center", gap: space.xs, minWidth: 0, overflow: "hidden" },
	chip: {
		display: "inline-flex",
		flexShrink: 0,
		alignItems: "center",
		gap: space.xs,
		paddingInline: space.sm,
		height: 20,
		boxSizing: "border-box",
		borderRadius: radius.full,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		fontSize: font.xs,
		fontWeight: 500,
		color: color.fg,
		whiteSpace: "nowrap",
	},
	number: { fontVariantNumeric: "tabular-nums" },
	link: { color: color.accent, textDecoration: "none", ":hover": { textDecoration: "underline" } },
	label: { overflow: "hidden", textOverflow: "ellipsis" },
	agent: { color: color.agent, fontSize: font.xs, flexShrink: 0 },
	spinner: {
		display: "inline-block",
		flexShrink: 0,
		width: 10,
		height: 10,
		borderRadius: radius.full,
		borderWidth: 1.5,
		borderStyle: "solid",
		borderColor: color.lineStrong,
		borderTopColor: color.agent,
		animationName: stylex.keyframes({ to: { transform: "rotate(360deg)" } }),
		animationDuration: "0.9s",
		animationIterationCount: "infinite",
		animationTimingFunction: "linear",
		"@media (prefers-reduced-motion: reduce)": { animationName: "none" },
	},
	shimmer: {
		display: "inline-block",
		width: 64,
		height: 10,
		borderRadius: radius.sm,
		backgroundImage: `linear-gradient(90deg, ${color.hover}, ${color.selected}, ${color.hover})`,
		backgroundSize: "200% 100%",
		animationName: stylex.keyframes({ from: { backgroundPosition: "100% 0" }, to: { backgroundPosition: "-100% 0" } }),
		animationDuration: "1.4s",
		animationIterationCount: "infinite",
		"@media (prefers-reduced-motion: reduce)": { animationName: "none" },
	},
	outdated: { width: 6, height: 6, flexShrink: 0, borderRadius: radius.full, backgroundColor: color.warning },
	error: { color: color.danger, fontSize: font.xs },
	ring: {
		display: "inline-block",
		boxSizing: "border-box",
		width: 16,
		height: 16,
		borderRadius: radius.full,
		borderWidth: 1,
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
		borderRadius: radius.full,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		fontSize: font.xs,
		fontWeight: 500,
		color: color.fg,
		whiteSpace: "nowrap",
		overflow: "hidden",
		textOverflow: "ellipsis",
	},
	dot: { width: 6, height: 6, flexShrink: 0, borderRadius: radius.full },
	gray: { backgroundColor: color.neutral },
	red: { backgroundColor: color.danger },
	orange: { backgroundColor: color.warning },
	yellow: { backgroundColor: color.caution },
	green: { backgroundColor: color.success },
	blue: { backgroundColor: color.info },
	indigo: { backgroundColor: color.done },
	purple: { backgroundColor: color.agent },
	writer: { width: 5, height: 5, flexShrink: 0, borderRadius: radius.full, backgroundColor: color.faint, opacity: 0.7 },
})

/**
 * A value as it reads in a cell: a choice's glyph and label, chips for a multi-select, a short
 * date, a number in the locale's format. `compact` keeps only the glyph (a row's status ring).
 */
/** A choice as a colored pill, with its glyph when it has one. */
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
		readonly property: Property
		readonly value: Value | undefined
		readonly compact?: boolean
		readonly locale?: string | undefined
		/** an empty value shows its words ("No assignee"), as a property panel does */
		readonly labelEmpty?: boolean
	},
) => {
	const { property, value, compact, locale } = options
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
	switch (property.kind) {
		case "select":
		case "person": {
			const option = optionOf(property, String(value))
			const label = option?.label ?? String(value)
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
			return h.span.attrs(sx(styles.chips)).children(
				...(value as ReadonlyArray<string>).map((v) => {
					const option = optionOf(property, v)
					if (option?.tone !== undefined) return Pill(h, option).key(v)
					return compact === true && option?.glyph !== undefined
						? h.span.key(v).attrs({ title: option.label }).children(GlyphView(h, option.glyph))
						: h.span
								.key(v)
								.attrs(sx(styles.chip))
								.children(option?.glyph !== undefined && GlyphView(h, option.glyph), option?.label ?? v)
				}),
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
					...sx(styles.link),
				})
				.children(String(value).replace(/^https?:\/\//u, ""))
		default:
			return h.span.attrs(sx(styles.value)).children(formatValue(property, value, locale))
	}
}

/** The marks around a cell's value: who filled it, whether it's being filled, stale, or failed. */
export const CellMarks = <M>(h: Html.H<M>, state: CellState | undefined) =>
	state === undefined
		? null
		: [
				state.status === "generating" &&
					h.span.attrs({ role: "img", "aria-label": "Being filled", ...sx(styles.shimmer) }),
				state.status === "outdated" &&
					h.span.attrs({
						role: "img",
						"aria-label": state.note ?? "Inputs changed",
						title: state.note,
						...sx(styles.outdated),
					}),
				state.status === "error" &&
					h.span.attrs({ title: state.note, ...sx(styles.error) }).children(state.note ?? "Failed"),
				state.setBy?.agent === false &&
					h.span.attrs({
						role: "img",
						"aria-label": `Set by ${state.setBy.label}`,
						title: state.setBy.label,
						...sx(styles.writer),
					}),
				state.setBy?.agent === true &&
					h.span
						.attrs({
							role: "img",
							"aria-label": `Filled by ${state.setBy.label}`,
							title: state.setBy.label,
							...sx(styles.agent),
						})
						.children("✦"),
			]

/** A small spinner, for an item that something is working on. */
export const BusyMark = <M>(h: Html.H<M>, label: string) =>
	h.span.attrs({ role: "img", "aria-label": label, title: label, ...sx(styles.spinner) })
