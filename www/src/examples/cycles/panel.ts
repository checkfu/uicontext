import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { CyclePanel } from "../../../../src/Cycles.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, space, stroke } from "../../../../src/tokens.stylex.ts"
import { breakdowns, cycles, days, now } from "./data.ts"

// One cycle beside its issues: its state and days, the burn-up, and the work split by person, label
// or priority. The page keeps which split shows.

const styles = stylex.create({
	side: { inlineSize: "100%", maxInlineSize: 420, padding: space.lg, boxSizing: "border-box", borderRadius: corner.card, boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`, backgroundColor: color.panel },
})

const Message = UiSchema.TaggedEnum({ PickedSplit: { id: Schema.String } })

export const CyclePanelDemo = Html.component({ name: "CyclePanelDemo", model: Schema.Struct({ split: Schema.String }), message: Message }).make({
	init: () => ({ split: "people" }),
	update: { PickedSplit: ($, { id }) => $.evolve({ split: id }) },
	view: (h, { split }) =>
		h.aside.attrs(sx(styles.side)).children(
			CyclePanel(h, { cycle: cycles[2]!, now, days, breakdowns, breakdown: split, onBreakdown: (id) => Message.PickedSplit({ id }), headingLevel: 3 }),
		),
})

export const example = { title: "One cycle", description: "The panel beside a cycle's issues. Before a cycle starts it shows the plan: capacity, days to start and scope.", order: 1 }
