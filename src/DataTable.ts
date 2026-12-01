import type { View } from "@effect/ui"
import type { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { type Style, sx } from "./Sx.ts"
import { color, font, space } from "./tokens.stylex.ts"

const styles = stylex.create({
	viewport: { minInlineSize: 0, maxInlineSize: "100%", overflowX: "auto" },
	table: { inlineSize: "100%", borderCollapse: "collapse", fontSize: font.base },
	caption: {
		textAlign: "start",
		color: color.muted,
		paddingBlock: space.sm,
		fontSize: font.sm,
	},
	cell: {
		paddingBlock: space.lg,
		paddingInline: space.lg,
		textAlign: "start",
		verticalAlign: "middle",
		overflowWrap: "anywhere",
		borderBlockEndWidth: 1,
		borderBlockEndStyle: "solid",
		borderBlockEndColor: color.line,
		fontSize: font.sm,
	},
	heading: { paddingBlock: space.md, color: color.muted, fontSize: font.sm, fontWeight: 500 },
	rowHeading: { fontWeight: 500, color: color.fg },
	numeric: { textAlign: "end", fontVariantNumeric: "tabular-nums" },
	empty: { textAlign: "center", color: color.muted, paddingBlock: space.xxl },
})

interface Column<Row, M, R> {
	readonly key: string
	readonly heading: string
	readonly cell: (row: Row) => View.Input<M, R>
	readonly numeric?: boolean
	readonly rowHeader?: boolean
	readonly style?: Style
}

/** A native table for read-only collections. Compose row actions inside cells. */
export const DataTable = <M, Row, R = never>(
	h: Pick<Html.H<M>, "div" | "table" | "caption" | "thead" | "tbody" | "tr" | "th" | "td">,
	options: {
		readonly caption?: string
		readonly rows: ReadonlyArray<Row>
		readonly rowKey: (row: Row) => string
		readonly columns: readonly [Column<Row, M, R>, ...ReadonlyArray<Column<Row, M, R>>]
		readonly empty: string
	},
) => h.div.attrs(sx(styles.viewport)).children(
	h.table.attrs(sx(styles.table)).children(
		options.caption === undefined ? null : h.caption.attrs(sx(styles.caption)).children(options.caption),
		h.thead.children(
			h.tr.children(options.columns.map(({ key, heading, numeric }) =>
				h.th.key(key).attrs({ scope: "col", ...sx(styles.cell, styles.heading, numeric && styles.numeric) })
					.children(heading),
			)),
		),
		h.tbody.children(
			options.rows.length === 0
				? h.tr.children(
					h.td.attrs({ colspan: String(options.columns.length), ...sx(styles.cell, styles.empty) })
						.children(options.empty),
				)
				: options.rows.map((row) =>
					h.tr.key(options.rowKey(row)).children(
						options.columns.map(({ key, cell, numeric, rowHeader, style }) =>
							rowHeader
								? h.th.key(key).attrs({
									scope: "row",
									...sx(styles.cell, styles.rowHeading, numeric && styles.numeric, style),
								}).children(cell(row))
								: h.td.key(key).attrs(sx(styles.cell, numeric && styles.numeric, style)).children(cell(row)),
						),
					),
				),
		),
	),
)
