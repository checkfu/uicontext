import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { SankeyChart, type SankeyLink, type SankeyNode } from "../../../../src/charts/Sankey.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	wrap: { display: "grid", gap: space.md, inlineSize: "min(100%, 52rem)" },
	said: { margin: 0, minBlockSize: "1.5em", fontSize: font.xs, color: color.muted },
})

// where October's trials came from, and where they went
export const nodes: ReadonlyArray<SankeyNode> = [
	{ id: "search", label: "Search", color: 1 },
	{ id: "referral", label: "Referral", color: 2 },
	{ id: "social", label: "Social", color: 3 },
	{ id: "direct", label: "Direct", color: 4 },
	{ id: "activated", label: "Activated", color: 5 },
	{ id: "idle", label: "Never set up", color: "quiet" },
	{ id: "paid", label: "Paid", color: 6 },
	{ id: "churned", label: "Trial ended", color: "quiet" },
]

export const links: ReadonlyArray<SankeyLink> = [
	{ from: "search", to: "activated", value: 1840 },
	{ from: "search", to: "idle", value: 1260 },
	{ from: "referral", to: "activated", value: 910 },
	{ from: "referral", to: "idle", value: 240 },
	{ from: "social", to: "activated", value: 420 },
	{ from: "social", to: "idle", value: 780 },
	{ from: "direct", to: "activated", value: 650 },
	{ from: "direct", to: "idle", value: 330 },
	{ from: "activated", to: "paid", value: 1310 },
	{ from: "activated", to: "churned", value: 2510 },
	{ from: "idle", to: "churned", value: 2610 },
]

const Message = UiSchema.TaggedEnum({ Opened: { id: Schema.String } })

export const Trials = Html.component({
	name: "Trials",
	model: Schema.Struct({ said: Schema.String }),
	message: Message,
}).make({
	init: () => ({ said: "" }),
	update: { Opened: ($, { id }) => $.evolve({ said: `Opening the ${nodes.find((n) => n.id === id)?.label.toLowerCase()} trials.` }) },
	view: (h, model) =>
		h.div.attrs(sx(styles.wrap)).children(
			SankeyChart(h, {
				key: "trials",
				props: { label: "Trials in October, by source and outcome", nodes, links, stages: ["Source", "First week", "End of trial"], locale: "en-US" },
				onEmit: { RequestedOpen: ({ id }) => Message.Opened({ id }) },
			}),
			h.p.attrs({ "aria-live": "polite", ...sx(styles.said) }).children(model.said),
		),
})

export const example = { title: "Trials by source", description: "Point at or Tab to a bar to draw out its flows and read what share goes where. Show as table lists every flow." }
