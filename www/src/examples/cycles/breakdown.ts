import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Breakdown } from "../../../../src/Cycles.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"
import { breakdowns } from "./data.ts"

// The split on its own, for work that isn't a cycle: a project's issues by person or label, under
// the page's own title. The page keeps which split shows.

const styles = stylex.create({
	side: { inlineSize: "100%", maxInlineSize: 420, padding: space.lg, boxSizing: "border-box" },
})

const Message = UiSchema.TaggedEnum({ PickedSplit: { id: Schema.String } })

export const BreakdownDemo = Html.component({ name: "BreakdownDemo", model: Schema.Struct({ split: Schema.String }), message: Message }).make({
	init: () => ({ split: "people" }),
	update: { PickedSplit: ($, { id }) => $.evolve({ split: id }) },
	view: (h, { split }) =>
		h.div.attrs(sx(styles.side)).children(
			Breakdown(h, { title: "Progress", breakdowns, breakdown: split, onBreakdown: (id) => Message.PickedSplit({ id }) }),
		),
})

export const example = { title: "A split on its own", description: "How a project or any other body of work divides: each person or label with how much of theirs is done.", order: 3 }
