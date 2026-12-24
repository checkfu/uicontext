import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { CopyButton } from "./CopyButton.ts"
import { type Style, sx } from "./Sx.ts"
import { color, corner, density, font, leading, space, stroke } from "./tokens.stylex.ts"
import { labels, localeSource } from "./Locale.ts"
import { descriptionListLabels } from "./locale/en/descriptionList.ts"

const { t } = labels(descriptionListLabels)

// DescriptionList: a record's facts as label and value pairs: an order's number, total and address,
// a server's region and IP, an invoice's dates. `rows` puts the label beside its value and stacks
// them when the box gets narrow; `columns` sets the pairs side by side in a grid, as a summary over a
// detail page. A value can carry a Copy button for an id or a key.
//
//   DescriptionList(h, { label: "Order", items: [
//     { term: "Order", value: "#10482", copy: "10482" },
//     { term: "Total", value: "$1,284.00" },
//   ] })
//
// It's a <dl>, so screen readers hear each term with its value.

export interface DescriptionItem<M> {
	/** The label: "Status", "Billing email". */
	readonly term: string
	/** What it is: text, a badge, a link, a person. */
	readonly value: string | View.Content<M>
	/** Adds a Copy button that puts this text on the clipboard. */
	readonly copy?: string | undefined
	/** A quieter line under the value: "Renews on 4 March". */
	readonly hint?: string | undefined
}

const styles = stylex.create({
	root: { containerType: "inline-size", inlineSize: "100%", minInlineSize: 0 },
	list: { margin: 0, display: "grid", minInlineSize: 0 },
	rows: { gridTemplateColumns: { default: "minmax(8rem, 30%) minmax(0, 1fr)", "@container (max-width: 480px)": "minmax(0, 1fr)" } },
	columns: { gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 11rem), 1fr))", columnGap: space.xl, rowGap: space.lg },
	boxed: { boxSizing: "border-box", borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel, paddingInline: space.lg },
	boxedColumns: { paddingBlock: space.lg },
	pair: { display: "contents" },
	columnPair: { display: "grid", gap: space.xs, alignContent: "start", minInlineSize: 0 },
	term: {
		margin: 0,
		paddingBlock: space.md,
		paddingInlineEnd: space.lg,
		fontSize: font.sm,
		color: color.muted,
		overflowWrap: "anywhere",
	},
	value: {
		margin: 0,
		display: "flex",
		alignItems: "flex-start",
		gap: space.sm,
		minInlineSize: 0,
		paddingBlock: space.md,
		fontSize: font.base,
		lineHeight: leading.label,
		color: color.fg,
		overflowWrap: "anywhere",
	},
	// a hairline between rows, on both cells so it spans the row
	ruled: { borderBlockStartWidth: stroke.hairline, borderBlockStartStyle: "solid", borderBlockStartColor: color.line },
	// stacked, the label sits tight on its value
	termStacked: { paddingBlockEnd: { default: null, "@container (max-width: 480px)": 0 } },
	valueStacked: { paddingBlockStart: { default: null, "@container (max-width: 480px)": space.xs } },
	// stacked, a rule over the value would split it from its label
	ruledValue: { borderBlockStartWidth: stroke.hairline, borderBlockStartStyle: { default: "solid", "@container (max-width: 480px)": "none" }, borderBlockStartColor: color.line },
	columnTerm: { paddingBlock: 0, paddingInlineEnd: 0 },
	columnValue: { paddingBlock: 0 },
	valueText: { display: "grid", gap: space.xxs, flexGrow: 1, minInlineSize: 0 },
	hint: { fontSize: font.sm, color: color.muted },
	// the button hangs on the first line of text, so the value lines up with its label
	copy: { flexShrink: 0, marginBlock: { default: `calc((1.4em - (${density.control} - 4px)) / 2)`, "@media (pointer: coarse)": `calc((1.4em - ${density.control}) / 2)` } },
})

export interface DescriptionListOptions<M> {
	readonly items: ReadonlyArray<DescriptionItem<M>>
	/** Label beside value (the default), or pairs in columns. */
	readonly layout?: "rows" | "columns" | undefined
	/** A border around the list, as a card. */
	readonly boxed?: boolean | undefined
	/** Names the list for screen readers when the heading above doesn't: "Order details". */
	readonly label?: string | undefined
	/** StyleX styles applied after the list's own. */
	readonly style?: Style | undefined
}

export const DescriptionList = <M>(h: Html.H<M>, options: DescriptionListOptions<M>) => {
	const columns = options.layout === "columns"
	return h.div.attrs(sx(styles.root, options.boxed && styles.boxed, options.boxed === true && columns && styles.boxedColumns, options.style)).children(
		h.dl.attrs({ "aria-label": options.label, ...sx(styles.list, columns ? styles.columns : styles.rows) }).children(
			options.items.map((item, index) => {
				const ruled = !columns && index > 0
				const value = h.span.attrs(sx(styles.valueText)).children(
					h.span.children(item.value),
					item.hint === undefined ? null : h.span.attrs(sx(styles.hint)).children(item.hint),
				)
				return h.div.key(`${index}:${item.term}`).attrs(sx(columns ? styles.columnPair : styles.pair)).children(
					h.dt.attrs(sx(styles.term, ruled && styles.ruled, !columns && styles.termStacked, columns && styles.columnTerm)).children(item.term),
					h.dd.attrs(sx(styles.value, ruled && styles.ruledValue, !columns && styles.valueStacked, columns && styles.columnValue)).children(
						value,
						item.copy === undefined
							? null
							: h.span.attrs(sx(styles.copy)).children(CopyButton(h, { key: `copy-${index}`, props: { value: item.copy, label: t(h, "descriptionList.copy"), accessibleName: `Copy ${item.term.toLowerCase()}` } })),
					),
				)
			}),
		),
	)
}
