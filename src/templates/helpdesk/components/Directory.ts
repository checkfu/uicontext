import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Table } from "../../../Table.ts"
import { sx } from "../../../Sx.ts"
import { color, corner, density, font, space, stroke, weight } from "../../../tokens.stylex.ts"

// The customers and organizations lists: the kit's table, whose first cell links to the record, on a
// page with a search. On a phone the table keeps its first column and the one that matters most,
// and the optional ones fold away rather than scroll sideways.

const narrow = "@container (max-width: 639px)"
export const directory = stylex.create({
	body: { width: "100%", maxWidth: 1120, marginInline: "auto", boxSizing: "border-box", paddingBlock: space.xl, paddingInline: { default: space.xl, [narrow]: space.md }, display: "grid", gap: space.lg },
	head: { display: "flex", alignItems: "end", justifyContent: "space-between", gap: space.md, flexWrap: "wrap" },
	title: { margin: 0, fontSize: font.xl, fontWeight: weight.semibold, letterSpacing: "-0.01em" },
	sub: { margin: 0, color: color.muted, fontSize: font.sm },
	search: { width: { default: "16rem", [narrow]: "100%" } },
	card: { borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel, overflow: "hidden" },
	link: { display: "flex", alignItems: "center", gap: space.md, minWidth: 0, minHeight: density.control, color: color.fg, fontWeight: weight.medium, textDecoration: "none",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, borderRadius: `calc(${corner.control} - 2px)` },
	linkText: { display: "grid", minWidth: 0 },
	ellipsis: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "28ch" },
	quiet: { color: color.muted, fontWeight: weight.regular, fontSize: font.xs },
	empty: { padding: space.xl },
})

export interface Column {
	readonly label: string
	/** numbers line up on the end side */
	readonly end?: boolean
	/** folds away on a phone */
	readonly optional?: boolean
}

type Row<M> = { readonly key: string; readonly cells: ReadonlyArray<View.Input<M, unknown>> }

export const DirectoryTable = <M>(h: Html.H<M>, options: {
	readonly label: string
	readonly columns: readonly [Column, ...ReadonlyArray<Column>]
	readonly rows: ReadonlyArray<Row<M>>
}) => {
	const column = (c: Column, i: number) => ({
		key: c.label, heading: c.label, numeric: c.end === true, optional: c.optional === true, rowHeader: i === 0,
		cell: (row: Row<M>): View.Input<M, never> => row.cells[i] as View.Input<M, never>,
	})
	const [first, ...rest] = options.columns
	return h.div.attrs(sx(directory.card)).children(Table(h, {
		label: options.label,
		density: "compact",
		hover: true,
		empty: "Nothing here yet.",
		rows: options.rows,
		rowKey: (row) => row.key,
		columns: [column(first, 0), ...rest.map((c, i) => column(c, i + 1))],
	}))
}
