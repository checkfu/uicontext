import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { VirtualList } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import { type Style, sx } from "./Sx.ts"
import { color, font, motion, space, stroke, weight } from "./tokens.stylex.ts"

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
	// a long table scrolls in a box of its own, with its header kept in view
	long: { maxBlockSize: "70svh", overflowY: "auto", overscrollBehavior: "contain" },
	stuck: { position: "sticky", insetBlockStart: 0, zIndex: 1, backgroundColor: color.app },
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
	heading: { paddingBlock: space.md, color: color.muted, fontSize: font.sm, fontWeight: weight.medium },
	rowHeading: { fontWeight: weight.medium, color: color.fg },
	// a number stays on one line
	numeric: { textAlign: "end", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	nowrap: { whiteSpace: "nowrap" },
	empty: { textAlign: "center", color: color.muted, paddingBlock: space.xxl },
	compact: { paddingBlock: space.sm },
	// a table that holds optional columns measures itself, so they fold away when it's narrow
	frame: { containerType: "inline-size", inlineSize: "100%" },
	optional: { display: { default: null, "@container (max-width: 639px)": "none" } },
	hover: {
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		transitionProperty: "background-color",
		transitionDuration: motion.fast,
	},
})

interface Column<Row, M, R> {
	/** names the column among the others */
	readonly key: string
	/** the header cell's text */
	readonly heading: string
	/** what the row shows in this column */
	readonly cell: (row: Row) => View.Input<M, R>
	/** aligns to the end in tabular figures and stays on one line, for amounts and counts */
	readonly numeric?: boolean | undefined
	/** the cell names its row (a `th`), as an invoice's number does */
	readonly rowHeader?: boolean | undefined
	/** keeps the cell on one line, so an id such as INV-1004 never breaks at its hyphen */
	readonly nowrap?: boolean | undefined
	/** Folds away when the table is narrower than 40rem, rather than scroll sideways. */
	readonly optional?: boolean | undefined
	/** StyleX styles for the column's cells */
	readonly style?: Style | undefined
}

/** Past this many rows, a table draws only the rows in view, in a box that scrolls under its header. */
const LONG = 200

/**
 * A native table for read-only collections. Compose row actions inside cells. Past 200 rows it scrolls
 * in a box of its own under a header that stays put, and draws only the rows in view.
 */
export const Table = <M, Row, R = never>(
	h: Html.H<M>,
	options: {
		/** a title above the table that names what it lists, read first by screen readers */
		readonly caption?: string | undefined
		/** the rows to show, in order */
		readonly rows: ReadonlyArray<Row>
		/** a stable id for each row, so rows keep their place when the list changes */
		readonly rowKey: (row: Row) => string
		/** at least one column: its header, its cell, and whether it heads the row */
		readonly columns: readonly [Column<Row, M, R>, ...ReadonlyArray<Column<Row, M, R>>]
		/** what the table says when there are no rows */
		readonly empty: string
		/** names the table for screen readers when there's no caption, as when a heading above says it */
		readonly label?: string | undefined
		/** tighter rows, for a directory of people or accounts */
		readonly density?: "comfortable" | "compact" | undefined
		/** tints the row under the pointer, for rows that link to their record */
		readonly hover?: boolean | undefined
	},
): View.WithRequirements<Html.H<M>["div"], NoInfer<R>> => {
	const compact = options.density === "compact"
	const long = options.rows.length > LONG
	const header = h.thead.children(
		h.tr.children(options.columns.map(({ key, heading, numeric, optional }) =>
			h.th.key(key).attrs({ scope: "col", ...sx(styles.cell, styles.heading, compact && styles.compact, numeric && styles.numeric, optional && styles.optional, long && styles.stuck) })
				.children(heading),
		)),
	)
	const row = (item: Row, tr: ReturnType<Html.H<M>["tr"]["key"]>) =>
		tr.attrs(sx(options.hover && styles.hover)).children(
			options.columns.map(({ key, cell, numeric, rowHeader, nowrap, optional, style }) =>
				rowHeader
					? h.th.key(key).attrs({
						scope: "row",
						...sx(styles.cell, styles.rowHeading, compact && styles.compact, numeric && styles.numeric, nowrap && styles.nowrap, optional && styles.optional, style),
					}).children(cell(item))
					: h.td.key(key).attrs(sx(styles.cell, compact && styles.compact, numeric && styles.numeric, nowrap && styles.nowrap, optional && styles.optional, style)).children(cell(item)),
			),
		)
	const caption = options.caption === undefined ? null : h.caption.attrs(sx(styles.caption)).children(options.caption)
	const frame = sx(styles.viewport, options.columns.some((c) => c.optional === true) && styles.frame, long && styles.long)
	if (long) {
		const keys = options.rows.map(options.rowKey)
		return h.div.children(VirtualList(h, {
			key: `table:${options.label ?? options.caption ?? ""}`,
			props: {
				keys,
				itemSize: compact ? 37 : 45,
				initialCount: 40,
				overscan: 10,
				// the header row is the first row
				firstPosition: 2,
				setSize: keys.length + 1,
			},
			view: (list) =>
				list.viewport(h.div).attrs(frame).children(
					list.table(h.table).attrs({ "aria-label": options.label, ...sx(styles.table) }).children(
						caption,
						header,
						list.list(h.tbody).children(
							...list.items.map((index) => row(options.rows[index]!, list.item({ element: h.tr.key(keys[index]!), index }))),
						),
					),
				),
		}))
	}
	return h.div.attrs(frame).children(
		h.table.attrs({ "aria-label": options.label, ...sx(styles.table) }).children(
			caption,
			header,
			h.tbody.children(
				options.rows.length === 0
					? h.tr.children(
						h.td.attrs({ colspan: String(options.columns.length), ...sx(styles.cell, styles.empty) })
							.children(options.empty),
					)
					: options.rows.map((item) => row(item, h.tr.key(options.rowKey(item)))),
			),
		),
	)
}

/** @deprecated Renamed `Table`. */
export const DataTable = Table
