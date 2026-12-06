import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { type Style, sx } from "./Sx.ts"
import { color, font, motion, space, stroke } from "./tokens.stylex.ts"

// the table's end fades while more columns lie past it, and stops fading once scrolled there
const edgeFade = stylex.keyframes({ from: { maskPosition: "-32px 0" }, to: { maskPosition: "0 0" } })

const styles = stylex.create({
	viewport: {
		minInlineSize: 0,
		maxInlineSize: "100%",
		overflowX: "auto",
		maskImage: "linear-gradient(to right, black calc(100% - 32px), transparent)",
		maskSize: "calc(100% + 32px) 100%",
		maskRepeat: "no-repeat",
		maskPosition: "0 0",
		animationName: edgeFade,
		animationTimingFunction: "linear",
		animationFillMode: "both",
		animationTimeline: "scroll(self inline)",
	},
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
		// words stay whole, so a narrow table scrolls rather than break a name; a long url still wraps
		overflowWrap: "break-word",
		borderBlockEndWidth: stroke.hairline,
		borderBlockEndStyle: "solid",
		borderBlockEndColor: color.line,
		fontSize: font.sm,
	},
	heading: { paddingBlock: space.md, color: color.muted, fontSize: font.sm, fontWeight: 500 },
	rowHeading: { fontWeight: 500, color: color.fg },
	// a number stays on one line
	numeric: { textAlign: "end", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	empty: { textAlign: "center", color: color.muted, paddingBlock: space.xxl },
	compact: { paddingBlock: space.sm },
	// a table that holds optional columns measures itself, so they fold away when it's narrow
	frame: { containerType: "inline-size" },
	optional: { display: { default: null, "@container (max-width: 40rem)": "none" } },
	hover: {
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		transitionProperty: "background-color",
		transitionDuration: motion.fast,
	},
})

interface Column<Row, M, R> {
	readonly key: string
	readonly heading: string
	readonly cell: (row: Row) => View.Input<M, R>
	readonly numeric?: boolean
	readonly rowHeader?: boolean
	/** Folds away when the table is narrower than 40rem, rather than scroll sideways. */
	readonly optional?: boolean
	readonly style?: Style
}

/** A native table for read-only collections. Compose row actions inside cells. It renders every row: past a few hundred, use the data grid, which renders only the rows in view. */
export const Table = <M, Row, R = never>(
	h: Pick<Html.H<M>, "div" | "table" | "caption" | "thead" | "tbody" | "tr" | "th" | "td">,
	options: {
		/** a title above the table that names what it lists, read first by screen readers */
		readonly caption?: string
		/** the rows to show, in order */
		readonly rows: ReadonlyArray<Row>
		/** a stable id for each row, so rows keep their place when the list changes */
		readonly rowKey: (row: Row) => string
		/** at least one column: its header, its cell, and whether it heads the row */
		readonly columns: readonly [Column<Row, M, R>, ...ReadonlyArray<Column<Row, M, R>>]
		/** what the table says when there are no rows */
		readonly empty: string
		/** names the table for screen readers when there's no caption, as when a heading above says it */
		readonly label?: string
		/** tighter rows, for a directory of people or accounts */
		readonly density?: "comfortable" | "compact"
		/** tints the row under the pointer, for rows that link to their record */
		readonly hover?: boolean
	},
): View.WithRequirements<Html.H<M>["div"], NoInfer<R>> => {
	const compact = options.density === "compact"
	return h.div.attrs(sx(styles.viewport, options.columns.some((c) => c.optional === true) && styles.frame)).children(
	h.table.attrs({ "aria-label": options.label, ...sx(styles.table) }).children(
		options.caption === undefined ? null : h.caption.attrs(sx(styles.caption)).children(options.caption),
		h.thead.children(
			h.tr.children(options.columns.map(({ key, heading, numeric, optional }) =>
				h.th.key(key).attrs({ scope: "col", ...sx(styles.cell, styles.heading, compact && styles.compact, numeric && styles.numeric, optional && styles.optional) })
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
					h.tr.key(options.rowKey(row)).attrs(sx(options.hover && styles.hover)).children(
						options.columns.map(({ key, cell, numeric, rowHeader, optional, style }) =>
							rowHeader
								? h.th.key(key).attrs({
									scope: "row",
									...sx(styles.cell, styles.rowHeading, compact && styles.compact, numeric && styles.numeric, optional && styles.optional, style),
								}).children(cell(row))
								: h.td.key(key).attrs(sx(styles.cell, compact && styles.compact, numeric && styles.numeric, optional && styles.optional, style)).children(cell(row)),
						),
					),
				),
		),
	),
)
}

/** @deprecated Renamed `Table`. */
export const DataTable = Table
