import { Component, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { direction, inlineKey, mirrorInRtl } from "./Direction.ts"
import { GlyphView } from "./Glyph.ts"
import { pressRow, type TreeNode, TreeViewEvents, TreeViewProps, treeKey, visibleRows } from "./TreeView.core.ts"
import { Typeahead } from "./Typeahead.core.ts"
import { sx } from "./Sx.ts"
import { color, corner, density, font, motion, space, stroke } from "./tokens.stylex.ts"
import { iconStroke } from "./IconStroke.ts"
import { labels, localeSource } from "./Locale.ts"
import { treeViewLabels } from "./locale/en/treeView.ts"

const { t } = labels(treeViewLabels)

export { TreeNode, type TreeRow, TreeViewEvents, TreeViewProps, treeKey, visibleRows } from "./TreeView.core.ts"

// TreeView: nested items you open and close: a repository's folders, a drive, a product catalog's
// categories, an org's teams. Rows are given flat, each naming its parent, so the tree comes straight
// from a table or an API page:
//
//   TreeView(h, { props: { label: "Files", nodes, expanded: model.open, selected: model.file },
//     onEmit: { RequestedExpanded: ({ expanded }) => Msg.Opened({ expanded }), RequestedSelect: ({ id }) => Msg.Picked({ id }) } })
//
// The keys are a tree's: Up and Down move, Right opens a folder or steps into it, Left closes it or
// steps out to its parent (both follow reading direction), Home and End jump, Enter or Space selects,
// * opens every folder beside the focused one, and typing jumps to the next row that starts with it.
// Only one row is a Tab stop. A folder whose children aren't loaded yet sets `hasChildren`; opening it
// asks for them and shows a loading row until they come.

export const TreeViewMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedRow: { id: Schema.String },
	FocusedRow: { id: Schema.String },
	PressedKey: { id: Schema.String, key: Schema.String },
	PausedTyping: {},
})

const styles = stylex.create({
	tree: { margin: 0, padding: 0, listStyle: "none", display: "grid", gap: 1, minInlineSize: 0 },
	row: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		minInlineSize: 0,
		blockSize: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": 44 },
		paddingInlineEnd: space.sm,
		borderRadius: `calc(${corner.control} - 2px)`,
		fontSize: font.base,
		color: color.fg,
		cursor: "default",
		userSelect: "none",
		WebkitTapHighlightColor: "transparent",
		backgroundColor: {
			default: "transparent",
			":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover },
			":is([aria-selected=true])": color.selected,
		},
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	disabled: { color: color.faint, cursor: "not-allowed" },
	chevron: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		flexShrink: 0,
		inlineSize: 16,
		blockSize: 16,
		color: color.muted,
	},
	chevronIcon: {
		inlineSize: 12,
		blockSize: 12,
		transform: { default: "rotate(0deg)", ":is([aria-expanded=true] > * > *)": "rotate(90deg)" },
		transitionProperty: "transform",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.easeOut,
	},
	icon: { display: "inline-flex", flexShrink: 0, color: color.muted },
	// sized to its text, so a name in another script keeps its own direction at the row's start
	label: { minInlineSize: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	spacer: { flexGrow: 1 },
	meta: { flexShrink: 0, fontSize: font.sm, color: color.muted, fontVariantNumeric: "tabular-nums" },
	loading: { blockSize: `calc(${density.control} - 4px)`, display: "flex", alignItems: "center", fontSize: font.sm, color: color.muted },
	empty: { paddingBlock: space.md, paddingInline: space.sm, fontSize: font.sm, color: color.muted },
})

/** Each level steps in by the chevron's width, plus a little. */
const values = stylex.create({ indent: (padding: string) => ({ paddingInlineStart: padding }) })

const indent = (level: number) => values.indent(`${4 + (level - 1) * 18}px`)

const Row = /* @__PURE__ */ Html.ref("TreeView.row", "li")
const silent = () => Component.noop

const FolderIcon = <M>(h: Html.H<M>, open: boolean) =>
	h.svg.attrs({ width: "16", height: "16", viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true" }).children(
		h.path.attrs({
			d: open ? "M2 4.5V12a1 1 0 0 0 1 1h9.6a1 1 0 0 0 .95-.7L15 7.5H5.2a1 1 0 0 0-.95.7L2.5 13M2 4.5a1 1 0 0 1 1-1h3l1.5 1.5H12a1 1 0 0 1 1 1v1.5" : "M2 4.5a1 1 0 0 1 1-1h3l1.5 1.5H13a1 1 0 0 1 1 1V12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1z",
			stroke: "currentColor",
			"stroke-width": "1.5",
			"stroke-linejoin": "round",
			...sx(iconStroke.w150),
		}),
	)

const FileIcon = <M>(h: Html.H<M>) =>
	h.svg.attrs({ width: "16", height: "16", viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true" }).children(
		h.path.attrs({ d: "M4 2h5l3 3v8a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1zM9 2v3h3", stroke: "currentColor", "stroke-width": "1.5", "stroke-linejoin": "round", ...sx(iconStroke.w150) }),
	)

/**
 * One row, built again only when what it shows changes: `h.lazy` compares these arguments, so moving
 * focus through thousands of rows patches the two that changed rather than every row.
 */
const treeRow = (
	h: Html.H<typeof TreeViewMessage.Type>,
	node: TreeNode,
	level: number,
	position: number,
	siblings: number,
	open: boolean | null,
	loading: boolean,
	selected: boolean,
	stop: boolean,
	plain: boolean,
) =>
	h.li
		.key(node.id)
		.ref(Row.at(node.id))
		.attrs({
			role: "treeitem",
			"aria-level": String(level),
			"aria-setsize": String(siblings),
			"aria-posinset": String(position),
			"aria-expanded": open === null ? undefined : open ? "true" : "false",
			"aria-selected": selected ? "true" : "false",
			"aria-disabled": node.disabled === true ? "true" : undefined,
			"aria-busy": loading ? "true" : undefined,
			tabindex: stop ? "0" : "-1",
			...sx(styles.row, node.disabled && styles.disabled, indent(level)),
		})
		.on("click", TreeViewMessage.ClickedRow({ id: node.id }))
		.on("focus", TreeViewMessage.FocusedRow({ id: node.id }))
		.on("keydown", ({ key, ctrl, meta, alt }) => {
			if (ctrl || meta || alt || key === "Tab" || key === "Escape") return undefined
			return TreeViewMessage.PressedKey({ id: node.id, key })
		}, { preventDefault: true })
		.children(
			open === null
				? h.span.attrs({ "aria-hidden": "true", ...sx(styles.chevron) })
				: h.span
						.attrs({ "aria-hidden": "true", ...sx(styles.chevron) })
						.children(
							h.svg.attrs({ viewBox: "0 0 12 12", fill: "none", ...sx(styles.chevronIcon, mirrorInRtl) }).children(
								h.path.attrs({ d: "M4.5 2.5L8 6l-3.5 3.5", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w150) }),
							),
						),
			plain
				? null
				: h.span.attrs({ "aria-hidden": "true", ...sx(styles.icon) }).children(
						node.glyph !== undefined ? GlyphView(h, node.glyph) : open === null ? FileIcon(h) : FolderIcon(h, open),
					),
			h.span.attrs({ title: node.label, dir: "auto", ...sx(styles.label) }).children(node.label),
			h.span.attrs({ "aria-hidden": "true", ...sx(styles.spacer) }),
			node.meta === undefined ? null : h.span.attrs({ dir: "auto", ...sx(styles.meta) }).children(node.meta),
		)

export const TreeView = /* @__PURE__ */ Html.component({
	name: "TreeView",
	props: TreeViewProps,
	model: Schema.Struct({ focus: Schema.NullOr(Schema.String), typeahead: Typeahead.State }),
	message: TreeViewMessage,
	events: TreeViewEvents,
	reads: { locale: localeSource, direction },
}).make({
	init: () => ({ focus: null, typeahead: Typeahead.initial }),
	update: {
		// a click selects the row, and opens or closes a folder
		ClickedRow: ($, { id }) => {
			const asks = pressRow($.props, id)
			return asks.length === 0 ? $.model : $.evolve({ focus: id }).emit(...asks)
		},
		FocusedRow: ($, { id }) => ($.model.focus === id ? $.model : $.evolve({ focus: id })),
		PausedTyping: ($) => $.evolve({ typeahead: Typeahead.reset($.model.typeahead) }),
		PressedKey: ($, { id, key }) => {
			const rows = visibleRows($.props.nodes, $.props.expanded)
			const result = treeKey(rows, $.props.expanded, id, inlineKey(key, $.reads.direction), $.model.typeahead)
			let step = $.evolve({ typeahead: result.typeahead ?? Typeahead.reset($.model.typeahead), focus: result.focus ?? $.model.focus })
			// what was typed clears after a pause
			if (result.typeahead !== undefined && Typeahead.isTyping(result.typeahead)) step = step.run(Typeahead.waitReset(TreeViewMessage.PausedTyping))
			if (result.focus !== undefined && result.focus !== id) step = step.run(HtmlCommand.focus(Row.at(result.focus), silent))
			if (result.expanded !== undefined) step = step.emit(TreeViewEvents.RequestedExpanded({ expanded: result.expanded }))
			if (result.select !== undefined) step = step.emit(TreeViewEvents.RequestedSelect({ id: result.select }))
			return step
		},
	},
	view: (h, model) => {
		const props = h.props
		const rows = visibleRows(props.nodes, props.expanded)
		// the Tab stop: the row last focused, else the selected one, else the first
		const stop = rows.find((r) => r.node.id === model.focus)?.node.id ?? rows.find((r) => r.node.id === props.selected)?.node.id ?? rows.find((r) => r.node.disabled !== true)?.node.id
		if (rows.length === 0) return h.p.attrs(sx(styles.empty)).children(t(h, "treeView.nothingHereYet"))
		return h.ul.attrs({ role: "tree", "aria-label": props.label, ...sx(styles.tree) }).children(
			rows.flatMap((row) => {
				const { node } = row
				const item = h.lazy(treeRow, node, row.level, row.position, row.siblings, row.open, row.loading, node.id === props.selected, node.id === stop, props.plain === true)
				return row.loading
					? [item, h.li.key(`${node.id}:loading`).attrs({ role: "none", "aria-live": "polite", ...sx(styles.loading, indent(row.level + 1)) }).children(t(h, "treeView.loading"))]
					: [item]
			}),
		)
	},
})
