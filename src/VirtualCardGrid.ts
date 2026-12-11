import { Mount, type View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { VirtualGrid } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import { MeasureBox } from "./charts/Frame.ts"
import { type Style, sx } from "./Sx.ts"
import { color, corner, space, stroke } from "./tokens.stylex.ts"

// VirtualCardGrid: thousands of cards in a grid that scrolls, drawing only the ones near the view:
// a photo library, a product catalog, a team directory, an asset picker. As many columns fit as the
// width allows at `minWidth` each, and the rows are a fixed height, so the scrollbar is right from
// the start and a jump to row 900 lands at once.
//
//   VirtualCardGrid(h, { label: "Photos", count: photos.length, width: model.width,
//     onResize: (width) => Msg.Resized({ width }), item: (i) => PhotoCard(h, photos[i]) })
//
// The caller keeps the measured width in its model, so the column count is part of its state and a
// server render draws a sensible first screen. The cards are a table's cells: a screen reader says
// the row and column of each out of the whole set, and a focused card stays drawn as the grid scrolls.

/** How many columns of at least `minWidth` fit in `width` with `gap` between them; at least one. */
export const columnsFor = (width: number, minWidth: number, gap: number) => Math.max(1, Math.floor((width + gap) / (minWidth + gap)))

const styles = stylex.create({
	viewport: {
		overflowY: "auto",
		overflowX: "hidden",
		scrollbarGutter: "stable",
		overscrollBehavior: "contain",
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.panel,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
	height: (height: string) => ({ blockSize: height }),
	grid: { paddingBlock: space.sm },
	cell: { paddingInline: space.sm, paddingBlock: space.sm, boxSizing: "border-box", minInlineSize: 0 },
	measure: { inlineSize: "100%", minInlineSize: 0 },
})

export interface VirtualCardGridOptions<M> {
	/** Names the instance among others in the same view; needed for more than one. */
	readonly key?: string | undefined
	/** What the cards are: "Photos". */
	readonly label: string
	readonly count: number
	/** The grid's measured width; 0 before it's measured, which draws for `fallbackWidth`. */
	readonly width: number
	readonly onResize: (width: number) => M
	/** Draws the card at an index. */
	readonly item: (index: number) => View.Content<M>
	/** The narrowest a column gets, in pixels; 200 by default. */
	readonly minWidth?: number | undefined
	/** A row's height, card and gap together, in pixels; 240 by default. */
	readonly rowHeight?: number | undefined
	/** The scrolling box's height; "480px" by default. */
	readonly height?: string | undefined
	/** The width to lay out for before the first measure; 960 by default. */
	readonly fallbackWidth?: number | undefined
	/** Scrolls to the row holding this card. */
	readonly scrollToIndex?: number | undefined
	readonly style?: Style | undefined
}

/** A scrolling grid of many cards that draws only the ones in view. */
export const VirtualCardGrid = <M>(h: Html.H<M>, options: VirtualCardGridOptions<M>) => {
	const gap = 12
	const width = options.width > 0 ? options.width : (options.fallbackWidth ?? 960)
	// the borders, and room for a scrollbar that takes space (it stays reserved, so the columns never jump)
	const inner = Math.max(0, width - 2 - 16)
	const columns = columnsFor(inner, options.minWidth ?? 200, gap)
	const columnWidth = Math.floor(inner / columns)
	const rows = Math.ceil(options.count / columns)
	const total = options.count.toLocaleString("en-US")
	return h.div.attrs(sx(styles.measure)).onMount(MeasureBox({}).pipe(Mount.map((w) => options.onResize(w)))).children(
		VirtualGrid(h, {
			...(options.key === undefined ? {} : { key: options.key }),
			props: {
				rows: { count: rows, size: options.rowHeight ?? 240, initialCount: 3, ...(options.scrollToIndex === undefined ? {} : { scrollTo: { target: { _tag: "Index", index: Math.floor(options.scrollToIndex / columns) }, align: "start", id: options.scrollToIndex } }) },
				columns: { count: columns, size: columnWidth, initialCount: columns, overscan: columns },
			},
			view: (grid) =>
				grid.viewport(h.div).attrs({ "aria-label": options.label, ...sx(styles.viewport, styles.height(options.height ?? "480px"), options.style) }).children(
					grid.grid(h.div).attrs({ "aria-label": `${options.label}, ${total}`, ...sx(styles.grid) }).children(
						grid.body(h.div).children(
							grid.rows.map((row) =>
								grid.row({ element: h.div.key(String(row)), index: row }).children(
									grid.columns.map((column) => {
										const index = row * columns + column
										if (index >= options.count) return grid.cell({ element: h.div.key(String(column)).attrs(sx(styles.cell)), index: column })
										return grid.cell({
											element: h.div.key(String(column)).attrs({ "data-card": String(index + 1), ...sx(styles.cell) }),
											index: column,
										}).children(options.item(index))
									}),
								)
							),
						),
					),
				),
		}),
	)
}
