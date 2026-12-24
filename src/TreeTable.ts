import { UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import { VirtualList, VirtualListScrollTo } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { direction, inlineKey, mirrorInRtl } from "./Direction.ts"
import { formatMoney, formatNumber, formatPercent } from "./domain/Format.ts"
import { gridVars } from "./grid.stylex.ts"
import { iconStroke } from "./IconStroke.ts"
import { slot } from "./Slot.ts"
import { sx } from "./Sx.ts"
import { touchArea } from "./touch.stylex.ts"
import { Typeahead, typeTo } from "./Typeahead.core.ts"
import { color, corner, density, font, motion, space, stroke, weight, state } from "./tokens.stylex.ts"
import { currencyOf, labels, localeOf, localeSource } from "./Locale.ts"
import { treeTableLabels } from "./locale/en/treeTable.ts"
import { tabStopOf } from "./TabStop.ts"

const { t } = labels(treeTableLabels)

// TreeTable: rows with children that open in place under them, each column lined up across every
// level: a chart of accounts, a budget by team, a bill of materials, folders with their sizes. Rows
// come flat, each naming its parent, so the tree comes straight from a table or an API page:
//
//   TreeTable(h, { props: { label: "Accounts", columns: [{ key: "name", label: "Account" },
//     { key: "balance", label: "Balance", format: "currency" }], rows, expanded: model.open, selected: model.picked },
//     onEmit: { RequestedExpanded: ({ expanded }) => Msg.Opened({ expanded }), RequestedChange: ({ selected }) => Msg.Picked({ selected }) } })
//
// The first column holds the tree. The keys are a tree grid's: Up and Down move between rows, Right
// opens a row or steps into its cells, Left steps back out, closes it, or goes to its parent (both
// follow reading direction); Home and End jump, Enter opens, Space selects, * opens every row beside
// this one, and typing jumps to the next row that starts with it. Only one row is a Tab stop. It
// draws only the rows in view, so a tree of thousands scrolls as fast as one of ten. A row whose
// children aren't loaded yet sets `hasChildren`; opening it asks for them and shows a loading row
// until they come. `rollUp` fills a parent's numbers with its children's sums.

/** A cell's value: text, a number formatted by its column, or nothing. */
export const TreeTableValue = Schema.NullOr(Schema.Union([Schema.String, Schema.Number]))
export type TreeTableValue = typeof TreeTableValue.Type

export const TreeTableColumn = /* @__PURE__ */ Schema.Struct({
	key: Schema.String,
	label: Schema.String,
	/** How a number reads: plain, as money in `currency`, or a fraction as a percent. Numbers sit at the end. */
	format: Schema.optional(Schema.Literals(["text", "number", "currency", "percent"])),
	/** A CSS width: "8rem" (the default), "20%". The first column takes what's left, and never less than 12rem. */
	width: Schema.optional(Schema.String),
	/** Folds away when the table is narrower than 32rem, rather than scroll sideways. */
	optional: Schema.optional(Schema.Boolean),
})
export type TreeTableColumn = typeof TreeTableColumn.Type

export const TreeTableRow = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** The row it sits under, or null at the top. */
	parent: Schema.NullOr(Schema.String),
	/** Each column's value by its key. */
	cells: Schema.Record(Schema.String, TreeTableValue),
	/** Has children not loaded yet: it shows a chevron, and opening it asks for them. */
	hasChildren: Schema.optional(Schema.Boolean),
	disabled: Schema.optional(Schema.Boolean),
})
export type TreeTableRow = typeof TreeTableRow.Type

export const TreeTableProps = /* @__PURE__ */ Schema.Struct({
	/** What the table holds, for screen readers: "Accounts", "Budget". */
	label: Schema.String,
	/** At least one; the first holds the tree and names each row. */
	columns: Schema.Array(TreeTableColumn),
	/** Every row, flat, in order among its siblings. */
	rows: Schema.Array(TreeTableRow),
	/** The open rows. The caller keeps them and stores what `RequestedExpanded` asks for. */
	expanded: Schema.Array(Schema.String),
	/** The selected rows. The caller keeps them and stores what `RequestedChange` asks for. */
	selected: Schema.optional(Schema.Array(Schema.String)),
	/** `single` (the default) selects one row; `multiple` adds a checkbox to each; `none` selects nothing. */
	selection: Schema.optional(Schema.Literals(["none", "single", "multiple"])),
	/** How tall rows are: `compact` (32px, the default) or `comfortable` (40px). 44px on a touch screen either way. */
	density: Schema.optional(Schema.Literals(["compact", "comfortable"])),
	/** What it says with no rows, unless `slots.empty` is given. */
	empty: Schema.optional(Schema.String),
	/** The currency `currency` columns are in; the provider's, else USD. */
	currency: Schema.optional(Schema.String),
	locale: Schema.optional(Schema.String),
})
export type TreeTableProps = typeof TreeTableProps.Type

export const TreeTableEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** The open rows asked for: store them and pass them back as `expanded`. */
	RequestedExpanded: { expanded: Schema.Array(Schema.String) },
	/** The selection asked for: store it and pass it back as `selected`. */
	RequestedChange: { selected: Schema.Array(Schema.String) },
	/** Enter or a double click on a row with no children: open what it stands for. */
	RequestedOpen: { id: Schema.String },
})

const TreeTableMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedRow: { id: Schema.String, shift: Schema.Boolean, mod: Schema.Boolean },
	DoubleClickedRow: { id: Schema.String },
	ClickedChevron: { id: Schema.String },
	ClickedCheck: { id: Schema.String },
	ClickedCheckAll: {},
	FocusedCell: { id: Schema.String, column: Schema.Number },
	PressedKey: { key: Schema.String, shift: Schema.Boolean, mod: Schema.Boolean },
	PausedTyping: {},
	CompletedFocus: { found: Schema.Boolean, id: Schema.String, column: Schema.Number, retry: Schema.Number },
	CompletedWaitForPaint: { id: Schema.String, column: Schema.Number, retry: Schema.Number },
})

/** One drawn row: the row, how deep it sits, where it is among its siblings, and whether it's open. */
export interface TreeTableEntry {
	readonly row: TreeTableRow
	readonly level: number
	readonly position: number
	readonly siblings: number
	/** null for a row with no children */
	readonly open: boolean | null
	/** open, with children still to come */
	readonly loading: boolean
}

const childrenOf = (rows: ReadonlyArray<TreeTableRow>) => {
	const index = new Map<string | null, Array<TreeTableRow>>()
	for (const row of rows) {
		const list = index.get(row.parent) ?? []
		list.push(row)
		index.set(row.parent, list)
	}
	return index
}

/** The rows shown for `expanded`, in order: each open row's children under it. */
export const visibleEntries = (rows: ReadonlyArray<TreeTableRow>, expanded: ReadonlyArray<string>): ReadonlyArray<TreeTableEntry> => {
	const index = childrenOf(rows)
	const open = new Set(expanded)
	const out: Array<TreeTableEntry> = []
	const walk = (parent: string | null, level: number, seen: ReadonlySet<string>) => {
		const kids = index.get(parent) ?? []
		kids.forEach((row, i) => {
			// a row listed as its own ancestor would loop forever: draw it once, with no children
			if (seen.has(row.id)) return
			const hasKids = (index.get(row.id)?.length ?? 0) > 0
			const parentish = hasKids || row.hasChildren === true
			const isOpen = parentish && open.has(row.id)
			out.push({ row, level, position: i + 1, siblings: kids.length, open: parentish ? isOpen : null, loading: isOpen && !hasKids })
			if (isOpen && hasKids) walk(row.id, level + 1, new Set([...seen, row.id]))
		})
	}
	walk(null, 1, new Set())
	return out
}

/** Every row under `id`, however deep. */
export const descendantsOf = (rows: ReadonlyArray<TreeTableRow>, id: string): ReadonlyArray<string> => {
	const index = childrenOf(rows)
	const out: Array<string> = []
	const seen = new Set([id])
	const walk = (parent: string) => {
		for (const kid of index.get(parent) ?? []) {
			if (seen.has(kid.id)) continue
			seen.add(kid.id)
			out.push(kid.id)
			walk(kid.id)
		}
	}
	walk(id)
	return out
}

/**
 * The rows with each parent's `keys` set to the sum of its children's, from the bottom up: a folder's
 * size, a team's budget. A parent's own number is kept where its children have none.
 */
export const rollUp = (rows: ReadonlyArray<TreeTableRow>, keys: ReadonlyArray<string>): ReadonlyArray<TreeTableRow> => {
	const index = childrenOf(rows)
	const done = new Map<string, TreeTableRow>()
	const visit = (row: TreeTableRow, seen: ReadonlySet<string>): TreeTableRow => {
		const cached = done.get(row.id)
		if (cached !== undefined) return cached
		const kids = (index.get(row.id) ?? []).filter((k) => !seen.has(k.id)).map((k) => visit(k, new Set([...seen, k.id])))
		if (kids.length === 0) {
			done.set(row.id, row)
			return row
		}
		const cells = { ...row.cells }
		for (const key of keys) {
			const numbers = kids.map((k) => k.cells[key]).filter((v): v is number => typeof v === "number")
			if (numbers.length > 0) cells[key] = numbers.reduce((a, b) => a + b, 0)
		}
		const next = { ...row, cells }
		done.set(row.id, next)
		return next
	}
	return rows.map((row) => visit(row, new Set([row.id])))
}

/** A row's name: its first column's value, as text. */
const nameOf = (entry: TreeTableEntry, first: string) => String(entry.row.cells[first] ?? "")

/** Where focus sits: a row, and -1 for the row itself or a column's index for one of its cells. */
interface At {
	readonly id: string
	readonly column: number
}

/** Where a key moves focus and what it asks for, from `at`. Left and Right are in reading order. */
export const treeTableKey = (
	entries: ReadonlyArray<TreeTableEntry>,
	expanded: ReadonlyArray<string>,
	at: At,
	key: string,
	options: { readonly columns: number; readonly first: string; readonly mod?: boolean; readonly typeahead?: Typeahead.State },
): { readonly focus?: At; readonly expanded?: ReadonlyArray<string>; readonly typeahead?: Typeahead.State; readonly select?: true; readonly open?: true } => {
	const index = entries.findIndex((e) => e.row.id === at.id)
	const entry = entries[index]
	if (entry === undefined) return {}
	const enabled = (e: TreeTableEntry | undefined) => e !== undefined && e.row.disabled !== true
	const to = (e: TreeTableEntry | undefined) => ({ focus: { id: e?.row.id ?? at.id, column: at.column } })
	const onRow = at.column < 0
	switch (key) {
		case "ArrowDown":
			return to(entries.slice(index + 1).find(enabled))
		case "ArrowUp":
			return to(entries.slice(0, index).findLast(enabled))
		case "PageDown":
			return to(entries.slice(index + 1, index + 11).findLast(enabled))
		case "PageUp":
			return to(entries.slice(Math.max(0, index - 10), index).find(enabled))
		case "Home":
			return onRow || options.mod === true ? { focus: { id: entries.find(enabled)?.row.id ?? at.id, column: at.column } } : { focus: { id: at.id, column: 0 } }
		case "End":
			return onRow || options.mod === true ? { focus: { id: entries.findLast(enabled)?.row.id ?? at.id, column: at.column } } : { focus: { id: at.id, column: options.columns - 1 } }
		case "ArrowRight":
			if (!onRow) return { focus: { id: at.id, column: Math.min(options.columns - 1, at.column + 1) } }
			if (entry.open === false) return { expanded: [...expanded, at.id] }
			return { focus: { id: at.id, column: 0 } }
		case "ArrowLeft":
			if (!onRow) return { focus: { id: at.id, column: at.column - 1 } }
			if (entry.open === true) return { expanded: expanded.filter((e) => e !== at.id) }
			return entry.row.parent === null || !entries.some((e) => e.row.id === entry.row.parent) ? {} : { focus: { id: entry.row.parent, column: -1 } }
		case "Enter":
			if (entry.row.disabled === true) return {}
			if (entry.open === null) return { open: true }
			return { expanded: entry.open ? expanded.filter((e) => e !== at.id) : [...expanded, at.id] }
		case " ":
			return entry.row.disabled === true ? {} : { select: true }
		case "*": {
			const closed = entries.filter((e) => e.row.parent === entry.row.parent && e.open === false).map((e) => e.row.id)
			return closed.length === 0 ? {} : { expanded: [...expanded, ...closed] }
		}
		default: {
			if (key.length !== 1) return {}
			// type to jump: the next row that starts with what's been typed
			const { state, hit } = typeTo(options.typeahead ?? Typeahead.initial, key, entries, index, (e) => ({ label: nameOf(e, options.first), disabled: e.row.disabled }))
			return hit === undefined ? { typeahead: state } : { focus: { id: hit.row.id, column: -1 }, typeahead: state }
		}
	}
}

const HANDLED = new Set(["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "Home", "End", "PageUp", "PageDown", "Enter", " ", "*"])

const styles = stylex.create({
	// measures itself, so optional columns fold away when it's narrow
	frame: { containerType: "inline-size", inlineSize: "100%", minInlineSize: 0 },
	viewport: { maxBlockSize: "70svh", overflow: "auto", overscrollBehavior: "contain", minInlineSize: 0 },
	table: { inlineSize: "100%", borderCollapse: "separate", borderSpacing: 0, tableLayout: "fixed", fontSize: font.sm, color: color.fg },
	th: {
		position: "sticky",
		insetBlockStart: 0,
		zIndex: 1,
		boxSizing: "border-box",
		blockSize: { default: 32, "@media (pointer: coarse)": 45 },
		paddingInline: space.md,
		paddingBlock: 0,
		textAlign: "start",
		fontWeight: weight.medium,
		fontSize: font.sm,
		color: stylex.firstThatWorks(gridVars.headerText, color.muted),
		whiteSpace: "nowrap",
		overflow: "hidden",
		textOverflow: "ellipsis",
		backgroundColor: stylex.firstThatWorks(gridVars.headerBackground, color.panel),
		borderBlockEndWidth: stroke.hairline,
		borderBlockEndStyle: "solid",
		borderBlockEndColor: stylex.firstThatWorks(gridVars.line, color.line),
	},
	row: {
		backgroundColor: {
			default: color.panel,
			":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover },
			":is([aria-selected=true])": color.selected,
		},
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
		cursor: "default",
	},
	disabled: { color: color.faint, cursor: "not-allowed" },
	td: {
		boxSizing: "border-box",
		paddingInline: space.md,
		paddingBlock: 0,
		whiteSpace: "nowrap",
		overflow: "hidden",
		textOverflow: "ellipsis",
		borderBlockEndWidth: stroke.hairline,
		borderBlockEndStyle: "solid",
		borderBlockEndColor: stylex.firstThatWorks(gridVars.line, color.line),
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	// a touch row is 44px inside its rule, so the cells that clip still hold a 44px target
	compact: { blockSize: { default: 32, "@media (pointer: coarse)": 45 } },
	comfortable: { blockSize: { default: `calc(${density.control} + 8px)`, "@media (pointer: coarse)": 45 } },
	numeric: { textAlign: "end", fontVariantNumeric: "tabular-nums" },
	// the tree's cell holds a finger-sized chevron, so it doesn't clip; its name ellipsizes instead
	treeCell: { overflow: "visible" },
	// on a narrow screen the table scrolls sideways under its names, which stay put
	pinned: { position: "sticky", insetInlineStart: 0, zIndex: 1, backgroundColor: "inherit" },
	pinnedAfterCheck: { insetInlineStart: { default: 36, "@media (pointer: coarse)": 44 } },
	pinnedHead: { zIndex: 3, backgroundColor: stylex.firstThatWorks(gridVars.headerBackground, color.panel) },
	treeInner: { display: "flex", alignItems: "center", gap: space.xs, minInlineSize: 0 },
	name: { minInlineSize: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	parentName: { fontWeight: weight.medium },
	chevron: {
		position: "relative",
		display: "inline-grid",
		placeItems: "center",
		flexShrink: 0,
		inlineSize: 16,
		blockSize: 16,
		borderRadius: corner.tag,
		color: color.muted,
		cursor: "pointer",
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
	},
	chevronOpen: { transform: "rotate(90deg)" },
	leaf: { flexShrink: 0, inlineSize: 16 },
	chevronIcon: {
		inlineSize: 12,
		blockSize: 12,
		transform: "rotate(0deg)",
		transitionProperty: "transform",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.easeOut,
	},
	check: { inlineSize: { default: 36, "@media (pointer: coarse)": 44 }, paddingInline: 0, textAlign: "center" },
	box: {
		position: "relative",
		boxSizing: "border-box",
		display: "inline-grid",
		placeItems: "center",
		verticalAlign: "middle",
		inlineSize: 16,
		blockSize: 16,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.controlLine,
		borderRadius: `calc(${corner.tag} - 2px)`,
		backgroundColor: color.panel,
		color: color.accentFg,
		cursor: "pointer",
		// a press just beside the small box still lands on it; a finger gets 44px
		"::after": { content: '""', position: "absolute", inset: `min(-6px, ${touchArea.reach})` },
	},
	boxOn: { borderColor: color.accent, backgroundColor: color.accent },
	boxOff: { opacity: state.disabled, cursor: "not-allowed" },
	mark: { inlineSize: 12, blockSize: 12, overflow: "visible" },
	markStroke: { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" },
	// a folded column keeps its place at no width, hidden from sight and from screen readers; a
	// fixed table with a cell taken out would split the room it leaves between the auto columns
	optional: {
		paddingInline: { default: null, "@container (max-width: 32rem)": 0 },
		visibility: { default: null, "@container (max-width: 32rem)": "hidden" },
	},
	loading: { color: color.muted },
	empty: { paddingBlock: space.xxl, paddingInline: space.lg, textAlign: "center", color: color.muted, fontSize: font.sm },
})

const values = stylex.create({
	// each level steps in by the chevron's width and a little; a touch screen starts further in, so
	// the first level's chevron has room for a fingertip
	indent: (level: number) => ({ paddingInlineStart: { default: `calc(${space.md} + ${level - 1} * 20px)`, "@media (pointer: coarse)": `calc(14px + ${level - 1} * 20px)` } }),
	width: (width: string) => ({ inlineSize: width }),
	// a folded column keeps no width, or the fixed layout would still save it room
	foldingWidth: (width: string) => ({ inlineSize: { default: width, "@container (max-width: 32rem)": "0px" } }),
	// the names keep 12rem however many columns there are; past that the table scrolls sideways
	least: (width: string) => ({ minInlineSize: width }),
})

const RowRef = /* @__PURE__ */ Html.ref("TreeTable.row", "tr")
const CellRef = /* @__PURE__ */ Html.ref("TreeTable.cell", "td")

const focusAt = (id: string, column: number, retry = 0) => {
	const done = ({ found }: { readonly found: boolean }) => TreeTableMessage.CompletedFocus({ found, id, column, retry })
	return column < 0 ? HtmlCommand.focus(RowRef.at(id), done) : HtmlCommand.focus(CellRef.at(`${id}\u0001${column}`), done)
}

/**
 * A row's checkbox. Focus stays on the row, so it's a `checkbox` the pointer presses and Space reaches
 * through the row; it can say "mixed" when only some rows under it are ticked.
 */
const Tick = <M>(h: Html.H<M>, checked: "true" | "false" | "mixed", label: string, disabled: boolean) =>
	h.span
		.attrs({ role: "checkbox", "aria-checked": checked, "aria-label": label, "aria-disabled": disabled ? "true" : undefined, ...sx(styles.box, checked !== "false" && styles.boxOn, disabled && styles.boxOff) })
		.children(
			checked === "false"
				? null
				: h.svg.attrs({ viewBox: "0 0 12 12", "aria-hidden": "true", ...sx(styles.mark) }).children(
					h.path.attrs({ d: checked === "mixed" ? "M2.5 6h7" : "M2.25 6.25l2.5 2.5 5-5.5", ...sx(styles.markStroke) }),
				),
		)

const formatted = (value: TreeTableValue | undefined, column: TreeTableColumn, locale: string | undefined, currency: string) => {
	if (value === null || value === undefined) return ""
	if (typeof value === "string") return value
	switch (column.format) {
		case "currency":
			// whole amounts read without cents
			return formatMoney(value, currency, Number.isInteger(value) ? { maximumFractionDigits: 0 } : {}, locale)
		case "percent":
			return formatPercent(value, 1, {}, locale)
		default:
			return formatNumber(value, locale)
	}
}

const numericColumn = (column: TreeTableColumn, rows: ReadonlyArray<TreeTableRow>) =>
	column.format === undefined ? rows.some((r) => typeof r.cells[column.key] === "number") : column.format !== "text"

const enabledRow = (props: TreeTableProps, id: string) => props.rows.some((r) => r.id === id && r.disabled !== true)

/** The selection with a row and everything under it ticked, or all of them unticked. */
const toggled = (props: TreeTableProps, id: string): ReadonlyArray<string> => {
	const selected = props.selected ?? []
	const group = [id, ...descendantsOf(props.rows, id)].filter((r) => enabledRow(props, r))
	if (!selected.includes(id)) return [...new Set([...selected, ...group])]
	// unticked, the rows above it no longer hold everything under them
	const above = new Set<string>()
	for (let at = props.rows.find((r) => r.id === id)?.parent ?? null; at !== null && !above.has(at); at = props.rows.find((r) => r.id === at)?.parent ?? null) above.add(at)
	return selected.filter((s) => !group.includes(s) && !above.has(s))
}

/** The rows in view from one to the other, both included. */
const rangeOf = (props: TreeTableProps, from: string, to: string): ReadonlyArray<string> => {
	const list = visibleEntries(props.rows, props.expanded).filter((e) => e.row.disabled !== true).map((e) => e.row.id)
	const a = list.indexOf(from)
	const b = list.indexOf(to)
	return a < 0 || b < 0 ? [to] : list.slice(Math.min(a, b), Math.max(a, b) + 1)
}

/** Rows with children that open in place, in columns: a tree grid. */
export const TreeTable = /* @__PURE__ */ Html.component({
	name: "TreeTable",
	props: TreeTableProps,
	model: Schema.Struct({
		focus: Schema.NullOr(Schema.Struct({ id: Schema.String, column: Schema.Number })),
		anchor: Schema.NullOr(Schema.String),
		typeahead: Typeahead.State,
		scroll: Schema.NullOr(VirtualListScrollTo),
		seq: Schema.Number,
	}),
	message: TreeTableMessage,
	events: TreeTableEvents,
	reads: { locale: localeSource, direction },
	slots: ["empty"],
}).make({
	init: () => ({ focus: null, anchor: null, typeahead: Typeahead.initial, scroll: null, seq: 0 }),
	update: {
		ClickedRow: ($, { id, shift, mod }) => {
			const { props } = $
			if (!enabledRow(props, id)) return $.model
			const mode = props.selection ?? "single"
			// a click puts focus on the row, as the keys start there
			const step = $.evolve({ focus: { id, column: -1 } }).run(focusAt(id, -1))
			if (mode === "none") return step
			if (mode === "multiple" && shift && $.model.anchor !== null) return step.emit(TreeTableEvents.RequestedChange({ selected: rangeOf(props, $.model.anchor, id) }))
			const selected = mode === "multiple" && mod ? toggled(props, id) : [id]
			return step.evolve({ anchor: id }).emit(TreeTableEvents.RequestedChange({ selected }))
		},
		DoubleClickedRow: ($, { id }) => {
			const entry = visibleEntries($.props.rows, $.props.expanded).find((e) => e.row.id === id)
			return entry === undefined || entry.row.disabled === true || entry.open !== null ? $.model : $.emit(TreeTableEvents.RequestedOpen({ id }))
		},
		ClickedChevron: ($, { id }) =>
			$.emit(TreeTableEvents.RequestedExpanded({ expanded: $.props.expanded.includes(id) ? $.props.expanded.filter((e) => e !== id) : [...$.props.expanded, id] })),
		ClickedCheck: ($, { id }) =>
			enabledRow($.props, id) ? $.evolve({ anchor: id, focus: { id, column: -1 } }).emit(TreeTableEvents.RequestedChange({ selected: toggled($.props, id) })) : $.model,
		ClickedCheckAll: ($) => {
			const all = $.props.rows.filter((r) => r.disabled !== true).map((r) => r.id)
			const selected = $.props.selected ?? []
			const every = all.length > 0 && all.every((id) => selected.includes(id))
			return $.emit(TreeTableEvents.RequestedChange({ selected: every ? [] : all }))
		},
		FocusedCell: ($, { id, column }) => ($.model.focus?.id === id && $.model.focus.column === column ? $.model : $.evolve({ focus: { id, column } })),
		PressedKey: ($, { key, shift, mod }) => {
			const { props } = $
			const mode = props.selection ?? "single"
			const list = visibleEntries(props.rows, props.expanded)
			const at = $.model.focus ?? (list[0] === undefined ? null : { id: list[0].row.id, column: -1 })
			if (at === null) return $.model
			// Mod+A selects every row in view
			if (mod && key.toLowerCase() === "a") {
				return mode === "multiple" ? $.emit(TreeTableEvents.RequestedChange({ selected: list.filter((e) => e.row.disabled !== true).map((e) => e.row.id) })) : $.model
			}
			const result = treeTableKey(list, props.expanded, at, inlineKey(key, $.reads.direction), { columns: props.columns.length, first: props.columns[0]?.key ?? "", mod, typeahead: $.model.typeahead })
			let step = $.evolve({ typeahead: result.typeahead ?? Typeahead.reset($.model.typeahead) })
			// what was typed clears after a pause
			if (result.typeahead !== undefined && Typeahead.isTyping(result.typeahead)) step = step.run(Typeahead.waitReset(TreeTableMessage.PausedTyping))
			const focus = result.focus
			if (focus !== undefined && (focus.id !== at.id || focus.column !== at.column)) {
				step = step
					.evolve({ focus, scroll: { target: { _tag: "Key", key: focus.id }, align: "nearest", id: $.model.seq }, seq: $.model.seq + 1 })
					.run(focusAt(focus.id, focus.column))
				// Shift+Up and Shift+Down stretch the selection from where it started
				if (shift && mode === "multiple" && focus.id !== at.id && (key === "ArrowDown" || key === "ArrowUp")) {
					const anchor = $.model.anchor ?? at.id
					step = step.evolve({ anchor }).emit(TreeTableEvents.RequestedChange({ selected: rangeOf(props, anchor, focus.id) }))
				}
			}
			if (result.expanded !== undefined) step = step.emit(TreeTableEvents.RequestedExpanded({ expanded: result.expanded }))
			if (result.open === true) step = step.emit(TreeTableEvents.RequestedOpen({ id: at.id }))
			if (result.select === true && mode !== "none") {
				step = step.evolve({ anchor: at.id }).emit(TreeTableEvents.RequestedChange({ selected: mode === "single" ? [at.id] : toggled(props, at.id) }))
			}
			return step
		},
		PausedTyping: ($) => $.evolve({ typeahead: Typeahead.reset($.model.typeahead) }),
		CompletedFocus: ($, { found, id, column, retry }) =>
			found || retry >= 3 ? $.model : $.run(HtmlCommand.waitForPaint(() => TreeTableMessage.CompletedWaitForPaint({ id, column, retry: retry + 1 }))),
		CompletedWaitForPaint: ($, { id, column, retry }) => $.run(focusAt(id, column, retry)),
	},
	view: (h, model) => {
		const props = h.props
		const locale = localeOf(h, props.locale)
		const currency = currencyOf(h, props.currency) ?? "USD"
		const mode = props.selection ?? "single"
		const selected = new Set(props.selected ?? [])
		const entries = visibleEntries(props.rows, props.expanded)
		const columns = props.columns
		const first = columns[0]
		const numeric = columns.map((c) => numericColumn(c, props.rows))
		const multiple = mode === "multiple"
		const rowSize = props.density === "comfortable" ? styles.comfortable : styles.compact
		// the Tab stop: the row last focused, else the first selected, else the first
		const stop = entries.find((e) => e.row.id === model.focus?.id)?.row.id
			?? entries.find((e) => selected.has(e.row.id))?.row.id
			?? entries.find((e) => e.row.disabled !== true)?.row.id
		const stopColumn = model.focus !== null && model.focus.id === stop ? model.focus.column : -1
		const enabledIds = props.rows.filter((r) => r.disabled !== true).map((r) => r.id)
		const allTicked = enabledIds.length > 0 && enabledIds.every((id) => selected.has(id))
		const someTicked = !allTicked && enabledIds.some((id) => selected.has(id))
		// the rows drawn: each entry, and a loading row under an open row whose children are on their way
		const drawn = entries.flatMap((entry) => (entry.loading ? [{ entry, loading: false }, { entry, loading: true }] : [{ entry, loading: false }]))
		const keys = drawn.map((d) => (d.loading ? `${d.entry.row.id}\u0001loading` : d.entry.row.id))
		const span = columns.length + (multiple ? 1 : 0)
		const least = `calc(12rem${multiple ? " + 44px" : ""}${columns.slice(1).filter((c) => c.optional !== true).map((c) => ` + ${c.width ?? "8rem"}`).join("")})`

		const header = h.tr.attrs({ role: "row" }).children(
			multiple &&
				h.th.attrs({ role: "columnheader", ...sx(styles.th, styles.check, styles.pinned, styles.pinnedHead) }).children(
					Tick(h, allTicked ? "true" : someTicked ? "mixed" : "false", t(h, "treeTable.selectAll"), false).on("click", TreeTableMessage.ClickedCheckAll()),
				),
			...columns.map((column, i) =>
				h.th
					.key(column.key)
					.attrs({ role: "columnheader", title: column.label, ...sx(styles.th, numeric[i] && styles.numeric, column.optional && styles.optional, i > 0 && (column.optional === true ? values.foldingWidth(column.width ?? "8rem") : values.width(column.width ?? "8rem")), i === 0 && styles.pinned, i === 0 && styles.pinnedHead, i === 0 && multiple && styles.pinnedAfterCheck) })
					.children(column.label),
			),
		)

		const descendantTicked = (id: string) => !selected.has(id) && descendantsOf(props.rows, id).some((d) => selected.has(d))

		const rowView = (entry: TreeTableEntry, tr: ReturnType<Html.H<typeof TreeTableMessage.Type>["tr"]["key"]>, isStop: boolean) => {
			const { row } = entry
			const name = first === undefined ? "" : formatted(row.cells[first.key], first, locale, currency)
			const isSelected = selected.has(row.id)
			const click = ({ shift, ctrl, meta }: Html.PointerPayload) => TreeTableMessage.ClickedRow({ id: row.id, shift, mod: ctrl || meta })
			return tr
				.ref(RowRef.at(row.id))
				.attrs({
					role: "row",
					"aria-level": String(entry.level),
					"aria-posinset": String(entry.position),
					"aria-setsize": String(entry.siblings),
					"aria-expanded": entry.open === null ? undefined : entry.open ? "true" : "false",
					"aria-selected": mode === "none" ? undefined : isSelected ? "true" : "false",
					"aria-disabled": row.disabled === true ? "true" : undefined,
					"aria-busy": entry.loading ? "true" : undefined,
					tabindex: isStop && stopColumn < 0 ? "0" : "-1",
					...sx(styles.row, row.disabled && styles.disabled),
				})
				.on("focus", TreeTableMessage.FocusedCell({ id: row.id, column: -1 }))
				.on("dblclick", TreeTableMessage.DoubleClickedRow({ id: row.id }))
				.children(
					multiple &&
						h.td.attrs({ role: "gridcell", ...sx(styles.td, rowSize, styles.check, styles.pinned) }).children(
							Tick(h, isSelected ? "true" : descendantTicked(row.id) ? "mixed" : "false", t(h, "treeTable.selectRow", { name }), row.disabled === true)
								.on("click", TreeTableMessage.ClickedCheck({ id: row.id })),
						),
					...columns.map((column, i) => {
						const cell = h.td
							.key(column.key)
							.ref(CellRef.at(`${row.id}\u0001${i}`))
							.attrs({
								role: i === 0 ? "rowheader" : "gridcell",
								tabindex: isStop && stopColumn === i ? "0" : "-1",
								...sx(styles.td, rowSize, numeric[i] && styles.numeric, column.optional && styles.optional, i === 0 && styles.treeCell, i === 0 && styles.pinned, i === 0 && multiple && styles.pinnedAfterCheck, i === 0 && values.indent(entry.level)),
							})
							.on("focus", TreeTableMessage.FocusedCell({ id: row.id, column: i }))
							.on("click", click)
						if (i > 0) return cell.attrs({ dir: "auto" }).children(formatted(row.cells[column.key], column, locale, currency))
						return cell.children(
							h.span.attrs(sx(styles.treeInner)).children(
								entry.open === null
									? h.span.attrs({ "aria-hidden": "true", ...sx(styles.leaf) })
									: h.span
										.attrs({ "aria-hidden": "true", ...sx(styles.chevron) })
										.on("click", TreeTableMessage.ClickedChevron({ id: row.id }))
										.children(
											h.svg.attrs({ viewBox: "0 0 12 12", fill: "none", ...sx(styles.chevronIcon, entry.open === true && styles.chevronOpen, mirrorInRtl) }).children(
												h.path.attrs({ d: "M4.5 2.5L8 6l-3.5 3.5", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w150) }),
											),
										),
								h.span.attrs({ title: name, dir: "auto", ...sx(styles.name, entry.open !== null && styles.parentName) }).children(name),
							),
						)
					}),
				)
		}

		const loadingView = (entry: TreeTableEntry, tr: ReturnType<Html.H<typeof TreeTableMessage.Type>["tr"]["key"]>) =>
			tr.attrs({ role: "row", "aria-level": String(entry.level + 1) }).children(
				h.td.attrs({ role: "gridcell", colspan: String(span), "aria-live": "polite", ...sx(styles.td, rowSize, styles.loading, values.indent(entry.level + 1 + (multiple ? 2 : 0))) }).children(t(h, "treeTable.loading")),
			)

		const sized = { keys, itemSize: props.density === "comfortable" ? 40 : 32, initialCount: 40, overscan: 10, firstPosition: 2, setSize: keys.length + 1 }
		return h.div.attrs(sx(styles.frame)).children(
			VirtualList(h, {
				key: "tree-table",
				props: model.scroll === null ? sized : { ...sized, scrollTo: model.scroll },
				view: (list) => {
					const tabStop = tabStopOf(list.items.filter((at) => drawn[at]?.loading === false), drawn.findIndex((d) => !d.loading && d.entry.row.id === stop))
					return list.viewport(h.div).attrs(sx(styles.viewport)).children(
						list
							.table(h.table)
							.attrs({
								role: "treegrid",
								"aria-label": props.label,
								"aria-colcount": String(span),
								"aria-multiselectable": multiple ? "true" : undefined,
								...sx(styles.table, values.least(least)),
							})
							.on("keydown", ({ key, shift, ctrl, meta, alt, editable }) =>
								!editable && !alt && (HANDLED.has(key) || (key.length === 1 && key !== " " && !(ctrl || meta)) || ((ctrl || meta) && key.toLowerCase() === "a" && multiple))
									? TreeTableMessage.PressedKey({ key, shift, mod: ctrl || meta })
									: undefined, { preventDefault: true })
							.children(
								h.thead.children(header),
								list.list(h.tbody).children(
									...list.items.map((index) => {
										const d = drawn[index]!
										const element = list.item({ element: h.tr.key(keys[index]!), index })
										return d.loading ? loadingView(d.entry, element) : rowView(d.entry, element, index === tabStop)
									}),
								),
							),
						// the caller's own empty state, when it passes `slots.empty`, replaces this one
						entries.length === 0 && h.div.attrs(sx(slot.box)).children(h.slots.empty),
						entries.length === 0 && h.div.attrs(sx(slot.fallback)).children(h.p.attrs(sx(styles.empty)).children(props.empty ?? t(h, "treeTable.noRows"))),
					)
				},
			}),
		)
	},
})

