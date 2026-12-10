import { Component, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { iconStroke } from "./IconStroke.ts"
import { sx, visuallyHidden } from "./Sx.ts"
import { tint } from "./tints.stylex.ts"
import { color, corner, density, font, leading, motion, space, stroke, family } from "./tokens.stylex.ts"
import { type TreeNode, treeKey, visibleRows } from "./TreeView.ts"
import { Typeahead } from "./Typeahead.core.ts"
import { countLabel, labels, localeSource } from "./Locale.ts"
import { jsonViewerLabels } from "./locale/en/jsonViewer.ts"

const { t } = labels(jsonViewerLabels)

// JsonViewer: a JSON value as a tree you open and close: a tool call's input and result, an API
// response, a webhook's payload, a record's raw fields. Each row is a key and its value, colored by
// type; a closed object or array says how big it is and what it starts with ({ id, name, … }). An
// array longer than 100 folds into ranges of 100, so a page of 10,000 rows opens at once.
//
//   JsonViewer(h, { props: { label: "Response", value: run.response, depth: 2 } })
//
// It's a tree for the keyboard: Up and Down move, Right opens or steps in, Left closes or steps out
// (the tree reads left to right on any page, like the code it is), Home and End jump, Enter opens and closes, * opens everything
// beside the focused row, and typing a key's first letters jumps to it. With `searchable`, a field
// filters by key or value: the matches' parents open, the matches are marked, and the count is read
// out. Expand all and Collapse all sit beside it.

const CHUNK = 100

type Kind = "object" | "array" | "range" | "string" | "number" | "boolean" | "null"

/** One row's facts: its key, its value's kind and, for a container, its size and preview. */
export interface JsonEntry {
	readonly id: string
	readonly parent: string | null
	readonly key: string
	/** an array's index, drawn quieter than an object's key */
	readonly index: boolean
	readonly kind: Kind
	/** the value as it's drawn: a string with its quotes, a number, true, null; empty for a container */
	readonly text: string
	/** a container's child count */
	readonly size: number
	/** a closed container's start: `{ id, name, … }` */
	readonly preview: string
	/** what search matches: the key, and a primitive's raw value */
	readonly haystack: string
}

const kindOf = (value: unknown): Kind =>
	value === null || value === undefined ? "null" : Array.isArray(value) ? "array" : typeof value === "object" ? "object" : typeof value === "string" ? "string" : typeof value === "number" || typeof value === "bigint" ? "number" : typeof value === "boolean" ? "boolean" : "string"

const primitive = (value: unknown): string =>
	typeof value === "string" ? JSON.stringify(value) : value === null || value === undefined ? "null" : String(value)

const previewOf = (value: unknown): string => {
	if (Array.isArray(value)) {
		const parts = value.slice(0, 3).map((v) => (kindOf(v) === "object" ? "{…}" : kindOf(v) === "array" ? "[…]" : primitive(v).slice(0, 24)))
		return `[${parts.join(", ")}${value.length > 3 ? ", …" : ""}]`
	}
	const keys = Object.keys(value as object)
	return `{ ${keys.slice(0, 3).join(", ")}${keys.length > 3 ? ", …" : ""} }`
}

/** Every row a JSON value draws, flat and in order, each naming its parent. */
export const jsonEntries = (value: unknown): ReadonlyArray<JsonEntry> => {
	const out: Array<JsonEntry> = []
	const add = (v: unknown, key: string, index: boolean, id: string, parent: string | null) => {
		const kind = kindOf(v)
		if (kind === "array" || kind === "object") {
			const pairs: ReadonlyArray<readonly [string, unknown]> = kind === "array" ? (v as ReadonlyArray<unknown>).map((x, i) => [String(i), x] as const) : Object.entries(v as object)
			out.push({ id, parent, key, index, kind, text: "", size: pairs.length, preview: previewOf(v), haystack: key.toLowerCase() })
			const child = (k: string) => (kind === "array" ? `${id}[${k}]` : `${id}.${k}`)
			if (kind === "array" && pairs.length > CHUNK) {
				// a long array opens into ranges of a hundred
				for (let start = 0; start < pairs.length; start += CHUNK) {
					const end = Math.min(pairs.length, start + CHUNK) - 1
					const range = `${id}[${start}…${end}]`
					out.push({ id: range, parent: id, key: `[${start} … ${end}]`, index: true, kind: "range", text: "", size: end - start + 1, preview: "", haystack: "" })
					for (const [k, x] of pairs.slice(start, end + 1)) add(x, k, true, child(k), range)
				}
			} else for (const [k, x] of pairs) add(x, k, kind === "array", child(k), id)
			return
		}
		const text = primitive(v)
		out.push({ id, parent, key, index, kind, text, size: 0, preview: "", haystack: `${key}\u0000${typeof v === "string" ? v : text}`.toLowerCase() })
	}
	add(value, "", false, "$", null)
	return out
}

/** The containers open at `depth`: 1 opens the top, 0 none. */
export const openToDepth = (entries: ReadonlyArray<JsonEntry>, depth: number): ReadonlyArray<string> => {
	const levels = new Map<string, number>([["$", 0]])
	const open: Array<string> = []
	for (const e of entries) {
		const level = e.parent === null ? 0 : (levels.get(e.parent) ?? 0) + (e.kind === "range" ? 0 : 1)
		levels.set(e.id, level)
		if ((e.kind === "object" || e.kind === "array" || e.kind === "range") && level < depth) open.push(e.id)
	}
	return open
}

/** The rows search finds, and every container above them, which opens to show them. */
export const searchJson = (entries: ReadonlyArray<JsonEntry>, query: string): { readonly matches: ReadonlySet<string>; readonly reveal: ReadonlyArray<string> } => {
	const q = query.trim().toLowerCase()
	if (q === "") return { matches: new Set(), reveal: [] }
	const parents = new Map(entries.map((e) => [e.id, e.parent]))
	const matches = new Set<string>()
	const reveal = new Set<string>()
	for (const e of entries) {
		if (e.haystack === "" || !e.haystack.includes(q)) continue
		matches.add(e.id)
		for (let p = e.parent; p !== null && p !== undefined; p = parents.get(p) ?? null) reveal.add(p)
	}
	return { matches, reveal: [...reveal] }
}

export const JsonViewerProps = /* @__PURE__ */ Schema.Struct({
	/** What the value is, for screen readers: "Response body". */
	label: Schema.String,
	/** Any JSON value: an object, an array, or a single string, number, boolean or null. */
	value: Schema.Unknown,
	/** How many levels start open; 1 by default. */
	depth: Schema.optional(Schema.Number),
	/** A search field and Expand all and Collapse all above the tree. */
	searchable: Schema.optional(Schema.Boolean),
	/** The tree's tallest, in px, before it scrolls; 360 by default. */
	maxHeight: Schema.optional(Schema.Number),
})
export type JsonViewerProps = typeof JsonViewerProps.Type

const JsonViewerMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedRow: { id: Schema.String },
	FocusedRow: { id: Schema.String },
	PressedKey: { id: Schema.String, key: Schema.String },
	PausedTyping: {},
	UpdatedQuery: { query: Schema.String },
	ClickedExpandAll: {},
	ClickedCollapseAll: {},
})

const styles = stylex.create({
	root: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: space.sm, minInlineSize: 0 },
	bar: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm },
	search: {
		flexGrow: 1,
		minInlineSize: "10rem",
		blockSize: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		paddingInline: space.md,
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: color.controlLine,
		borderRadius: corner.control,
		backgroundColor: color.panel,
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	tool: {
		blockSize: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.muted,
		fontFamily: "inherit",
		fontSize: font.sm,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "background-color, transform",
		transitionDuration: motion.fast,
	},
	count: { fontSize: font.xs, color: color.muted, fontVariantNumeric: "tabular-nums" },
	frame: {
		overflow: "auto",
		overscrollBehavior: "contain",
		paddingBlock: space.xs,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.control,
		backgroundColor: color.panel,
	},
	tree: { margin: 0, padding: 0, listStyle: "none", minInlineSize: "max-content", fontFamily: family.mono, fontSize: font.sm, lineHeight: leading.body },
	row: {
		display: "flex",
		alignItems: "center",
		gap: space.xxs,
		minBlockSize: { default: 24, "@media (pointer: coarse)": 44 },
		paddingInlineEnd: space.md,
		whiteSpace: "nowrap",
		cursor: "default",
		color: color.fg,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	container: { cursor: "pointer" },
	chevron: { display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0, inlineSize: 16, blockSize: 16, color: color.muted },
	chevronIcon: {
		inlineSize: 10,
		blockSize: 10,
		transform: { default: "rotate(0deg)", ":is([aria-expanded=true] > * > *)": "rotate(90deg)" },
		transitionProperty: "transform",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.easeOut,
	},
	key: { color: color.fg },
	index: { color: color.muted },
	colon: { color: color.muted, marginInlineStart: `calc(-1 * ${space.xxs})`, marginInlineEnd: space.xs },
	string: { color: color.success },
	number: { color: color.info },
	boolean: { color: color.warning },
	null: { color: color.muted, fontStyle: "italic" },
	summary: { color: color.muted },
	mark: { backgroundColor: tint.warningStrong, color: "inherit", borderRadius: `calc(${corner.tag} / 2)` },
	empty: { margin: 0, paddingBlock: space.sm, paddingInline: space.md, fontSize: font.sm, color: color.muted },
	// keys and values are code: they read left to right in any page
	ltr: { direction: "ltr", unicodeBidi: "isolate" },
})

const values = stylex.create({
	indent: (padding: string) => ({ paddingInlineStart: padding }),
	maxHeight: (height: string) => ({ maxBlockSize: height }),
})

const indent = (level: number) => values.indent(`${4 + (level - 1) * 16}px`)

const Row = /* @__PURE__ */ Html.ref("JsonViewer.row", "li")
const silent = () => Component.noop
const MAX_TEXT = 160

const asNode = (e: JsonEntry): TreeNode => ({
	id: e.id,
	parent: e.parent === "$" ? null : e.parent,
	label: e.key,
	...(e.kind === "object" || e.kind === "array" || e.kind === "range" ? { hasChildren: e.size > 0 } : {}),
})

// Flattening a large value is the costly step: do it once per value, not on every key and render.
interface Flat {
	readonly entries: ReadonlyArray<JsonEntry>
	readonly nodes: ReadonlyArray<TreeNode>
}
const flats = new WeakMap<object, Flat>()
const flatOf = (value: unknown): Flat => {
	const cached = typeof value === "object" && value !== null ? flats.get(value) : undefined
	if (cached !== undefined) return cached
	const entries = jsonEntries(value)
	const flat = { entries, nodes: entries.filter((e) => e.id !== "$").map(asNode) }
	if (typeof value === "object" && value !== null) flats.set(value, flat)
	return flat
}

/** The text in parts, the ones that match the query marked. */
const highlight = <M>(h: Html.H<M>, text: string, query: string) => {
	const q = query.trim().toLowerCase()
	const parts: Array<{ readonly text: string; readonly hit: boolean }> = []
	const lower = text.toLowerCase()
	let at = 0
	if (q !== "") {
		for (let hit = lower.indexOf(q); hit !== -1; hit = lower.indexOf(q, at)) {
			if (hit > at) parts.push({ text: text.slice(at, hit), hit: false })
			parts.push({ text: text.slice(hit, hit + q.length), hit: true })
			at = hit + q.length
		}
	}
	if (at < text.length || parts.length === 0) parts.push({ text: text.slice(at), hit: false })
	return parts.map((part) => (part.hit ? h.mark.attrs(sx(styles.mark)) : h.span).children(part.text))
}

/** A JSON value as a tree of keys and typed values, for reading by mouse or keyboard. */
export const JsonViewer = /* @__PURE__ */ Html.component({
	name: "JsonViewer",
	props: JsonViewerProps,
	model: Schema.Struct({ open: Schema.NullOr(Schema.Array(Schema.String)), focus: Schema.NullOr(Schema.String), typeahead: Typeahead.State, query: Schema.String }),
	message: JsonViewerMessage,
	reads: { locale: localeSource },
}).make({
	// open is null until someone opens or closes a row: until then `depth` decides
	init: () => ({ open: null, focus: null, typeahead: Typeahead.initial, query: "" }),
	update: {
		ClickedRow: ($, { id }) => {
			const { entries } = flatOf($.props.value)
			const open = $.model.open ?? openToDepth(entries, $.props.depth ?? 1)
			const entry = entries.find((e) => e.id === id)
			if (entry === undefined || entry.size === 0) return $.evolve({ focus: id })
			return $.evolve({ focus: id, open: open.includes(id) ? open.filter((x) => x !== id) : [...open, id] })
		},
		FocusedRow: ($, { id }) => ($.model.focus === id ? $.model : $.evolve({ focus: id })),
		PausedTyping: ($) => $.evolve({ typeahead: Typeahead.reset($.model.typeahead) }),
		PressedKey: ($, { id, key }) => {
			const { entries, nodes } = flatOf($.props.value)
			const open = $.model.open ?? openToDepth(entries, $.props.depth ?? 1)
			const shown = [...open, ...searchJson(entries, $.model.query).reveal]
			const rows = visibleRows(nodes, shown)
			// Enter and Space open and close; the tree's other keys move and open as a tree's do
			const turned = key === "Enter" || key === " " ? (rows.find((r) => r.node.id === id)?.open === null ? "" : open.includes(id) ? "ArrowLeft" : "ArrowRight") : key
			if (turned === "") return $.model
			// physical arrows: the tree is always drawn left to right, so Right opens on any page
			const result = treeKey(rows, open, id, turned, $.model.typeahead)
			let step = $.evolve({ typeahead: result.typeahead ?? Typeahead.reset($.model.typeahead), focus: result.focus ?? $.model.focus, open: result.expanded ?? open })
			// what was typed clears after a pause
			if (result.typeahead !== undefined && Typeahead.isTyping(result.typeahead)) step = step.run(Typeahead.waitReset(JsonViewerMessage.PausedTyping))
			if (result.focus !== undefined && result.focus !== id) step = step.run(HtmlCommand.focus(Row.at(result.focus), silent))
			return step
		},
		UpdatedQuery: ($, { query }) => {
			// bring the first match into the frame, without taking focus from the search field
			const first = [...searchJson(flatOf($.props.value).entries, query).matches][0]
			const step = $.evolve({ query })
			return first === undefined ? step : step.run(HtmlCommand.scrollIntoView(Row.at(first), silent, { block: "nearest" }))
		},
		ClickedExpandAll: ($) => $.evolve({ open: flatOf($.props.value).entries.filter((e) => e.size > 0).map((e) => e.id) }),
		ClickedCollapseAll: ($) => $.evolve({ open: [] }),
	},
	view: (h, model) => {
		const props = h.props
		const { entries, nodes } = flatOf(props.value)
		const byId = new Map(entries.map((e) => [e.id, e]))
		const open = model.open ?? openToDepth(entries, props.depth ?? 1)
		const found = searchJson(entries, model.query)
		const rows = visibleRows(nodes, [...open, ...found.reveal])
		const root = entries[0]!
		const stop = rows.find((r) => r.node.id === model.focus)?.node.id ?? rows[0]?.node.id
		const bar = props.searchable !== true
			? null
			: h.div.attrs(sx(styles.bar)).children(
				h.input
					.attrs({ type: "search", value: model.query, placeholder: t(h, "jsonViewer.filterKeysAndValues"), "aria-label": t(h, "jsonViewer.filterLabel", { label: props.label }), autocomplete: "off", spellcheck: "false", ...sx(styles.search) })
					.on("input", ({ value }) => JsonViewerMessage.UpdatedQuery({ query: value }))
					.on("keydown", ({ key }) => (key === "Escape" && model.query !== "" ? JsonViewerMessage.UpdatedQuery({ query: "" }) : undefined)),
				h.span.attrs({ role: "status", ...sx(styles.count) }).children(model.query.trim() === "" ? "" : (found.matches.size === 0 ? t(h, "jsonViewer.noMatches") : countLabel(h, found.matches.size, "match"))),
				h.button.attrs({ type: "button", ...sx(styles.tool) }).on("click", JsonViewerMessage.ClickedExpandAll()).children(t(h, "jsonViewer.expandAll")),
				h.button.attrs({ type: "button", ...sx(styles.tool) }).on("click", JsonViewerMessage.ClickedCollapseAll()).children(t(h, "jsonViewer.collapseAll")),
			)
		const frame = sx(styles.frame, values.maxHeight(`${props.maxHeight ?? 360}px`))
		// a lone string, number, boolean or null draws as one line
		if (root.size === 0 && root.kind !== "object" && root.kind !== "array") {
			return h.div.attrs(sx(styles.root)).children(
				h.div.attrs(frame).children(h.p.attrs({ "aria-label": props.label, ...sx(styles.empty, styles.ltr, styles[root.kind as "string"]) }).children(root.text)),
			)
		}
		if (rows.length === 0) {
			return h.div.attrs(sx(styles.root)).children(h.div.attrs(frame).children(h.p.attrs(sx(styles.empty, styles.ltr)).children(root.kind === "array" ? t(h, "jsonViewer.empty") : t(h, "jsonViewer.empty2"))))
		}
		return h.div.attrs(sx(styles.root)).children(
			bar,
			h.div.attrs(frame).children(
				h.ul.attrs({ role: "tree", "aria-label": props.label, ...sx(styles.tree, styles.ltr) }).children(
					rows.map((row) => {
						const e = byId.get(row.node.id)!
						const isContainer = row.open !== null
						const matched = found.matches.has(e.id)
						const long = e.text.length > MAX_TEXT
						const shown = long ? `${e.text.slice(0, MAX_TEXT)}…` : e.text
						const sizeText = e.kind === "array" ? `[${e.size}]` : e.kind === "object" ? `{${e.size}}` : ""
						return h.li
							.key(e.id)
							.ref(Row.at(e.id))
							.attrs({
								role: "treeitem",
								"aria-level": String(row.level),
								"aria-setsize": String(row.siblings),
								"aria-posinset": String(row.position),
								"aria-expanded": isContainer ? (row.open ? "true" : "false") : undefined,
								tabindex: e.id === stop ? "0" : "-1",
								...(long ? { title: e.text } : {}),
								...sx(styles.row, isContainer && styles.container, indent(row.level)),
							})
							.on("click", JsonViewerMessage.ClickedRow({ id: e.id }))
							.on("focus", JsonViewerMessage.FocusedRow({ id: e.id }))
							.on("keydown", ({ key, ctrl, meta, alt }) => {
								if (ctrl || meta || alt || key === "Tab" || key === "Escape") return undefined
								return JsonViewerMessage.PressedKey({ id: e.id, key })
							}, { preventDefault: true })
							.children(
								h.span.attrs({ "aria-hidden": "true", ...sx(styles.chevron) }).children(
									isContainer
										? h.svg.attrs({ viewBox: "0 0 12 12", fill: "none", ...sx(styles.chevronIcon) }).children(
											h.path.attrs({ d: "M4.5 2.5L8 6l-3.5 3.5", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w150) }),
										)
										: null,
								),
								h.span.attrs(sx(e.index ? styles.index : styles.key)).children(...highlight(h, e.key, matched ? model.query : "")),
								e.kind === "range" ? null : h.span.attrs(sx(styles.colon)).children(":"),
								isContainer || e.kind === "object" || e.kind === "array"
									? h.span.attrs(sx(styles.summary)).children(
										h.span.attrs({ "aria-hidden": "true" }).children(e.kind === "range" ? "" : row.open === true ? sizeText : `${sizeText} ${e.size === 0 ? "" : e.preview}`.trimEnd()),
										e.kind === "range" ? null : h.span.attrs(sx(visuallyHidden)).children(e.kind === "array" ? countLabel(h, e.size, "item") : countLabel(h, e.size, "key")),
									)
									: h.span.attrs(sx(styles[e.kind as "string" | "number" | "boolean" | "null"])).children(...highlight(h, shown, matched ? model.query : "")),
							)
					}),
				),
			),
		)
	},
})
