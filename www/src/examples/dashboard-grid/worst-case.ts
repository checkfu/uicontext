import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Stat } from "../../../../src/charts/Stat.ts"
import { DashboardGrid } from "../../../../src/DashboardGrid.ts"
import { type GridLayout, GridPlace } from "../../../../src/DashboardGrid.core.ts"
import { ReadingDirectionProvider } from "../../../../src/Direction.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, font, space, stroke } from "../../../../src/tokens.stylex.ts"
import { germanLabel, longFile, longTitle } from "../_shared/worst-data.ts"

const styles = stylex.create({
	card: { display: "grid", alignContent: "start", padding: space.xl, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel, fontSize: font.sm, overflowWrap: "anywhere" },
})

// saved badly: two cards on one spot, one wider than the grid and past its end, a card that's gone,
// and none for the last card
const saved: GridLayout = [
	{ id: "german", column: 0, row: 0, width: 1, height: 1 },
	{ id: "title", column: 0, row: 0, width: 2, height: 1 },
	{ id: "file", column: 5, row: 9, width: 12, height: 1 },
	{ id: "gone", column: 0, row: 3, width: 1, height: 4 },
]

const Message = UiSchema.TaggedEnum({ ArrangedCards: { layout: Schema.Array(GridPlace) } })

// read right to left, with the handles showing
export const DashboardGridWorstCase = Html.component({
	name: "DashboardGridWorstCase",
	model: Schema.Struct({ layout: Schema.Array(GridPlace) }),
	message: Message,
}).make({
	init: () => ({ layout: saved }),
	update: { ArrangedCards: ($, { layout }) => $.evolve({ layout }) },
	view: (h, { layout }) =>
		ReadingDirectionProvider(h, {
			props: { direction: "rtl" },
			view: (dir) =>
				h.div.attrs({ dir, lang: "ar" }).children(
					DashboardGrid(h, {
						label: "لوحة المتابعة",
						editing: true,
						layout,
						onChange: (layout) => Message.ArrangedCards({ layout }),
						cards: [
							{ id: "german", label: germanLabel, content: () => Stat(h, { label: germanLabel, value: 1_284_000_000, change: { value: 12.4, period: "مقارنة بالأسبوع الماضي" } }) },
							{ id: "title", label: longTitle, content: () => Stat(h, { label: longTitle, value: null }) },
							{ id: "file", label: longFile, content: () => h.div.attrs(sx(styles.card)).children(h.span.attrs({ dir: "auto" }).children(longFile)) },
							{ id: "new", label: "J", content: () => Stat(h, { label: "J", value: 0 }) },
						],
					}),
				),
		}),
})

export const example = { title: "Worst case", stage: "fill", uses: "stat" }
