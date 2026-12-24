import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { BarList } from "../../../../src/BarList.ts"
import { Button } from "../../../../src/Button.ts"
import { Chart } from "../../../../src/charts/Chart.ts"
import { Stat } from "../../../../src/charts/Stat.ts"
import { DashboardGrid } from "../../../../src/DashboardGrid.ts"
import { type GridLayout, GridPlace } from "../../../../src/DashboardGrid.core.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, font, space, stroke, weight } from "../../../../src/tokens.stylex.ts"
import { revenueVsLastYear } from "../_shared/metrics.ts"

const styles = stylex.create({
	root: { display: "grid", gap: space.lg, inlineSize: "100%" },
	head: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.lg },
	title: { margin: 0, fontSize: font.lg, fontWeight: weight.semibold },
	card: { display: "grid", alignContent: "start", gap: space.md, minInlineSize: 0, padding: space.xl, overflow: "hidden", borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel },
	cardTitle: { margin: 0, fontSize: font.sm, fontWeight: weight.medium, color: color.muted },
})

const places: GridLayout = [
	{ id: "revenue", column: 0, row: 0, width: 1, height: 1 },
	{ id: "signups", column: 1, row: 0, width: 1, height: 1 },
	{ id: "latency", column: 2, row: 0, width: 1, height: 1 },
	{ id: "tickets", column: 3, row: 0, width: 1, height: 1 },
	{ id: "year", column: 0, row: 1, width: 3, height: 2 },
	{ id: "pages", column: 3, row: 1, width: 1, height: 2 },
]

const pages = [["/", 18_420], ["/pricing", 6_210], ["/docs", 4_985], ["/changelog", 1_302], ["/careers", 418]] as const
const period = "vs last week"

const Message = UiSchema.TaggedEnum({ PressedArrange: {}, ArrangedCards: { layout: Schema.Array(GridPlace) } })

export const TeamDashboard = Html.component({
	name: "TeamDashboard",
	model: Schema.Struct({ editing: Schema.Boolean, layout: Schema.Array(GridPlace) }),
	message: Message,
}).make({
	init: () => ({ editing: false, layout: places }),
	update: {
		PressedArrange: ($) => $.evolve({ editing: !$.model.editing }),
		// an app also saves it, so the page comes back as it was left
		ArrangedCards: ($, { layout }) => $.evolve({ layout }),
	},
	view: (h, { editing, layout }) =>
		h.div.attrs(sx(styles.root)).children(
			h.div.attrs(sx(styles.head)).children(
				h.h3.attrs(sx(styles.title)).children("This week"),
				Button(h, { size: "sm" }).on("click", Message.PressedArrange()).children(editing ? "Done" : "Arrange"),
			),
			DashboardGrid(h, {
				label: "This week",
				editing,
				layout,
				onChange: (layout) => Message.ArrangedCards({ layout }),
				cards: [
					{ id: "revenue", label: "Revenue", content: () => Stat(h, { label: "Revenue", value: 48_120, format: { style: "currency", currency: "USD" }, change: { value: 0.084, period } }) },
					{ id: "signups", label: "Signups", content: () => Stat(h, { label: "Signups", value: 1_284, change: { value: 0.12, period } }) },
					{ id: "latency", label: "p95 latency", content: () => Stat(h, { label: "p95 latency", value: 212, format: { style: "unit", unit: "millisecond" }, change: { value: -0.06, period }, good: "down" }) },
					{ id: "tickets", label: "Open tickets", content: () => Stat(h, { label: "Open tickets", value: 37, change: { value: 5, period, as: "absolute" }, good: "down" }) },
					{
						id: "year", label: "Revenue by month", minWidth: 2, minHeight: 2,
						// a chart is as tall as it's told: the card's rows, less its title and padding
						content: ({ height }) =>
							h.section.attrs(sx(styles.card)).children(
								h.h4.attrs(sx(styles.cardTitle)).children("Revenue by month"),
								Chart(h, { key: "year", props: { type: "line", label: "Revenue by month", series: revenueVsLastYear, x: { kind: "time", unit: "month" }, format: { style: "currency", currency: "USD", digits: 0 }, height: height * 164 - 110 } }),
							),
					},
					{
						id: "pages", label: "Top pages", minHeight: 2,
						content: () =>
							h.section.attrs(sx(styles.card)).children(
								h.h4.attrs(sx(styles.cardTitle)).children("Top pages"),
								BarList(h, { label: "Top pages", items: pages.map(([label, value]) => ({ id: label, label, value })) }),
							),
					},
				],
			}),
		),
})

export const example = { title: "A team's numbers", description: "Press Arrange, then drag a card by its top edge or its corner, or use the arrow keys on either handle.", stage: "fill", uses: "button stat line-chart bar-list" }
