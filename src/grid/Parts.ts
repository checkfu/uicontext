import * as stylex from "@stylexjs/stylex"
import { Html } from "effect/ui/html"
import { tint } from "../tints.stylex.ts"
import { color, corner, density, elevation, font, icon, motion, space, stroke, tracking, weight } from "../tokens.stylex.ts"
import { isComputedKind, type Item, type Property, type Value } from "../domain/Record.ts"
import { TITLE, type ItemAction, BusyMark, ValueView } from "../Property.ts"
import { buttonStyle } from "../Button.ts"
import { sx, liveRegion } from "../Sx.ts"
import { labels } from "../Locale.ts"
import { tableLabels } from "../locale/en/table.ts"
import { formatNumber } from "../domain/Format.ts"
import type { Nesting } from "./Layout.ts"
import { DataGridMessage } from "./Message.ts"

const { t } = labels(tableLabels)

// The Data Grid's smaller views, each a plain view function of what it needs: the toolbar of the
// selected rows' actions, the bar over the rows, what a cell shows when it isn't being edited, New
// row, and two glyphs. DataGrid.ts's view composes them. The styles only they use are here too, one
// `stylex.create` with the order they had there.

const styles = stylex.create({
	// the selection's actions float over the rows' foot, so choosing a row never pushes the rows down
	// and the next tap lands where the person aimed
	floatingBar: {
		position: "absolute",
		insetInline: 0,
		bottom: space.lg,
		zIndex: 4,
		boxSizing: "border-box",
		width: "max-content",
		maxWidth: `calc(100% - ${space.xl} - ${space.xl})`,
		marginInline: "auto",
		display: "flex",
		alignItems: "center",
		flexWrap: "wrap",
		gap: space.sm,
		minHeight: `calc(${density.header} - 12px)`,
		paddingInline: space.md,
		paddingBlock: space.xs,
		borderRadius: corner.popover,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.overlay,
		boxShadow: elevation.menu,
		fontSize: font.sm,
		color: color.muted,
		opacity: { default: 1, "@starting-style": 0 },
		translate: { default: "0 0", "@starting-style": { default: "0 8px", "@media (prefers-reduced-motion: reduce)": "0 0" } },
		transitionProperty: "opacity, translate",
		transitionDuration: motion.enter,
		transitionTimingFunction: motion.easeOut,
	},
	bar: {
		display: "flex",
		alignItems: "center",
		flexWrap: "wrap",
		gap: space.sm,
		minHeight: 36,
		paddingInline: space.lg,
		paddingBlock: space.xs,
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		fontSize: font.sm,
		color: color.muted,
	},
	barCount: { fontWeight: weight.medium, color: color.fg, marginInlineEnd: space.sm, fontVariantNumeric: "tabular-nums" },
	notice: { color: color.danger, fontSize: font.sm },
	refusal: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		paddingInline: space.sm,
		paddingBlock: space.xxs,
		borderRadius: corner.pill,
		backgroundColor: tint.dangerSoft,
		color: color.danger,
		fontSize: font.sm,
	},
	dismiss: {
		borderWidth: 0,
		padding: 0,
		backgroundColor: "transparent",
		color: "inherit",
		cursor: "pointer",
		fontSize: font.sm,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	titleText: { fontWeight: weight.medium, overflow: "hidden", textOverflow: "ellipsis", minWidth: 0 },
	// a level is narrower on a phone, so a nested title keeps its words
	indent: (depth: number) => ({ flexShrink: 0, width: { default: `${depth * 20}px`, "@container (max-width: 559px)": `${depth * 12}px` } }),
	// a parent's fold button, or the room it takes beside a row with none, so nested titles line up
	fold: {
		flexShrink: 0,
		display: "inline-grid",
		placeItems: "center",
		width: 20,
		height: 20,
		marginInlineStart: `calc(-1 * ${space.xs})`,
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.muted,
		cursor: "pointer",
		transitionProperty: "rotate",
		transitionDuration: motion.fast,
	},
	foldClosed: { rotate: { default: "-90deg", ":dir(rtl)": "90deg" } },
	foldSpace: { flexShrink: 0, width: 16 },
	foldGlyph: { fill: "none", stroke: "currentColor", strokeWidth: 1.75, strokeLinecap: "round", strokeLinejoin: "round" },
	prefix: { flexShrink: 0, color: color.faint, fontSize: font.sm, fontVariantNumeric: "tabular-nums" },
	peekGlyph: { fill: "none", stroke: "currentColor", strokeWidth: `calc(${icon.stroke} * 1.4 / 1.5)`, strokeLinejoin: "round" },
	failed: { color: color.danger, fontSize: font.xs, fontWeight: weight.semibold, letterSpacing: tracking.label },
	addRow: {
		position: "sticky",
		insetInlineStart: 0,
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		width: "max-content",
		height: { default: `calc(${density.row} - 4px)`, "@media (pointer: coarse)": density.row },
		paddingInline: space.lg,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontFamily: "inherit",
		fontSize: font.sm,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
})

/** The toolbar over the selected rows: how many are selected, the table's actions on them, and Clear. */
export const ActionBar = (h: Html.H<DataGridMessage>, options: {
	/** rows can be selected */
	readonly selectable: boolean
	/** how many rows are selected; none hides the toolbar */
	readonly count: number
	/** the table's name, which the toolbar is labelled by */
	readonly label: string
	/** the table's actions, offered on the selected rows */
	readonly actions: ReadonlyArray<ItemAction> | undefined
	/** the locale numbers and dates are formatted in; the browser's by default */
	readonly locale: string | undefined
}) => {
	const { selectable, count, label, actions, locale } = options
	return selectable && count > 0
		? h.div.attrs({ role: "toolbar", "aria-label": t(h, "table.labelSelectedRows", { label }), ...sx(styles.floatingBar) }).children(
				h.span.attrs(sx(styles.barCount)).children(t(h, "table.sizeSelected", { size: formatNumber(count, locale) })),
				...(actions ?? []).map((a) =>
					h.button
						.key(a.id)
						.attrs({
							type: "button",
							...sx(
								...buttonStyle({
									size: "sm",
									tone: a.tone ?? "neutral",
									emphasis: a.tone === "danger" ? "soft" : "outline",
								}),
							),
						})
						.on("click", DataGridMessage.ClickedAction({ action: a.id }))
						.children(a.label),
				),
				h.button
					.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
					.on("click", DataGridMessage.ClickedClearSelection())
					.children(t(h, "table.clear")),
			)
		: null
}

/**
 * The bar over the rows: the app's notice, what the last paste or fill couldn't do until the next
 * change, and the refused edits not dismissed yet, the last three of them.
 */
export const NoticeBar = (h: Html.H<DataGridMessage>, options: {
	/** a sentence about the last bulk action or a table-level refusal */
	readonly notice: string | null | undefined
	/** what the last paste or fill couldn't do */
	readonly said: string
	/** the refused edits not dismissed yet, each as the words it's shown in */
	readonly refused: ReadonlyArray<{ readonly request: string; readonly text: string }>
}) => {
	const { notice, said, refused } = options
	return (notice !== null && notice !== undefined) || refused.length > 0 || said !== ""
		? h.div.attrs(sx(styles.bar)).children(
				said !== "" &&
					h.span.attrs(sx(styles.refusal)).children(
						said,
						h.button
							.attrs({ type: "button", "aria-label": t(h, "table.dismiss"), ...sx(styles.dismiss) })
							.on("click", DataGridMessage.ClickedDismissNotice())
							.children("×"),
					),
				h.span.attrs({ role: "status", ...sx(liveRegion.quiet, styles.notice) }).children((notice !== null &&
					notice !== undefined) ? notice : null),
				...refused.slice(-3).map((r) =>
					h.span
						.key(r.request)
						.attrs(sx(styles.refusal))
						.children(
							r.text,
							h.button
								.attrs({ type: "button", "aria-label": t(h, "table.dismiss"), ...sx(styles.dismiss) })
								.on("click", DataGridMessage.ClickedDismissRefusal({ request: r.request }))
								.children("×"),
						),
				),
			)
		: null
}

/** What a cell shows when it isn't being edited: a title with its place among sub-items, a computed field's error, or its value. */
export const CellDisplay = (h: Html.H<DataGridMessage>, options: {
	/** the row the cell is on */
	readonly item: Item
	/** the cell's field: the title's, in the title column */
	readonly property: Property
	/** what the cell shows */
	readonly value: Value
	/** each shown row's place among sub-items, when the view nests them */
	readonly nested: ReadonlyMap<string, Nesting> | undefined
	/** the locale numbers and dates are formatted in; the browser's by default */
	readonly locale: string | undefined
}) => {
	const { item, property, value, nested, locale } = options
	const state = item.cells?.[property.key]
	if (property.key === TITLE) {
		const nest = nested?.get(item.id)
		return [
			nest !== undefined && nest.depth > 0 && h.span.attrs({ "aria-hidden": "true", ...sx(styles.indent(Math.min(5, nest.depth))) }),
			nest !== undefined &&
				(nest.children === 0
					? h.span.attrs({ "aria-hidden": "true", ...sx(styles.foldSpace) })
					: h.button
							.key("fold")
							.attrs({
								type: "button",
								tabindex: "-1",
								"aria-label": t(h, nest.folded ? "table.showSubItems" : "table.hideSubItems", { count: String(nest.children) }),
								...sx(styles.fold, nest.folded && styles.foldClosed),
							})
							.on("click", DataGridMessage.ToggledGroup({ group: `r:${item.id}` }))
							.children(FoldGlyph(h))),
			item.prefix !== undefined && h.span.attrs(sx(styles.prefix)).children(item.prefix),
			h.span
				.attrs({ dir: "auto", ...sx(styles.titleText) })
				.children(String(value ?? "") === "" ? (property.empty ?? "") : String(value)),
			item.busy !== undefined && BusyMark(h, item.busy),
		]
	}
	if (isComputedKind(property.kind) && property.error === undefined && state?.status === "error") {
		return [
			h.span
				.attrs({ title: state.note, "aria-label": t(h, "table.errorNote", { note: (state.note ?? t(h, "table.couldnTCompute")) }), ...sx(styles.failed) })
				.children(t(h, "table.error")),
		]
	}
	return [ValueView(h, { property, value, locale })]
}

/** The chevron of a parent's fold button, beside a nested title. */
const FoldGlyph = <M>(h: Html.H<M>) =>
	h.svg
		.attrs({ viewBox: "0 0 16 16", width: "12", height: "12", "aria-hidden": "true", ...sx(styles.foldGlyph) })
		.children(h.path.attrs({ d: "M4 6l4 4 4-4" }))

/** An eye, for a row's Peek button. */
export const PeekGlyph = <M>(h: Html.H<M>) =>
	h.svg
		.attrs({ viewBox: "0 0 16 16", width: "14", height: "14", "aria-hidden": "true", ...sx(styles.peekGlyph) })
		.children(
			h.path.attrs({ d: "M1.75 8s2.25-4.25 6.25-4.25S14.25 8 14.25 8 12 12.25 8 12.25 1.75 8 1.75 8Z" }),
			h.circle.attrs({ cx: "8", cy: "8", r: "1.9" }),
		)

/** New row, which the grid focuses while it waits for the row it asked for. */
export const CreateButton = /* @__PURE__ */ Html.ref("DataGrid.create", "button")

/** New row: asks for a record, and holds the keys typed on it until its row arrives. */
export const AddRow = (h: Html.H<DataGridMessage>, options: {
	/** the button's label */
	readonly label: string
	/** keys are being held for a row that hasn't arrived, so the button takes them */
	readonly held: boolean
}) => {
	const { label, held } = options
	return h.button
		.ref(CreateButton)
		.attrs({ type: "button", ...sx(styles.addRow) })
		.on("click", DataGridMessage.ClickedCreate({}))
		// until its row is here, what is typed is that row's name, not a page's shortcut
		.on(
			"keydown",
			({ key, ctrl, meta, alt }) =>
				held &&
				!ctrl &&
				!meta &&
				!alt &&
				(key.length === 1 || key === "Enter" || key === "Backspace" || key === "Escape")
					? DataGridMessage.HeldCreateKey({ key })
					: undefined,
			{ preventDefault: true },
		)
		// focus left New row: nothing more is held for its row
		.on("blur", DataGridMessage.LeftCreate())
		// the plus is its own flex item (so the gap shows) and decoration: the name is the label
		.children(h.span.attrs({ "aria-hidden": "true" }).children("+"), h.span.children(label))
}
