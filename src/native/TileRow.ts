import type * as Native from "@effect/ui-native/Native"
import { themeOf } from "./Theme.ts"

// A row of key-number tiles that wraps into even rows: as many columns as fit at `min` points, then
// as few as keep the rows balanced, so four tiles go four across or two and two, never three and a
// lone one stretched across the screen.
//
//   TileRow(h, { label: "Key numbers", width: pageWidth, tiles: [StatTile(h, ...), ...] })

/** How many columns `count` tiles take in a row `width` points wide: all that fit, balanced. */
export const tileColumns = (count: number, width: number, min: number, gap: number): number => {
	if (count <= 0) return 1
	const fit = Math.max(1, Math.min(count, Math.floor((width + gap) / (min + gap))))
	return Math.ceil(count / Math.ceil(count / fit))
}

export interface TileRowOptions<M, R = never> {
	/** what the tiles are, for a screen reader: "Key numbers" */
	readonly label: string
	/** about the row's width in points, the page's less its padding: it picks the columns */
	readonly width: number
	/** a tile's narrowest width; 150 by default */
	readonly min?: number | undefined
	/** the tiles, each a view; the row sizes them */
	readonly tiles: ReadonlyArray<Native.ViewElement<M, R, Native.ViewEvents, "view">>
}

export const TileRow = <M, R = never>(h: Native.H<M>, options: TileRowOptions<M, R>) => {
	const gap = themeOf(h).space.md
	const columns = tileColumns(options.tiles.length, options.width, options.min ?? 150, gap)
	// each tile sits in a cell a share of the row wide, so the row fills its parent exactly; the cells'
	// padding makes the gap, and the row's negative margin takes it back at the ends
	return h.view
		.style({ flexDirection: "row", flexWrap: "wrap", rowGap: gap, marginHorizontal: -gap / 2 })
		.prop("accessibilityLabel", options.label)
		.children(...options.tiles.map((tile, i) => h.view.key(`tile-${i}`).style({ width: `${100 / columns}%`, paddingHorizontal: gap / 2 }).children(tile.style({ flex: 1 }))))
}
