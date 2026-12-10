import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Item, type Property } from "../../../../src/Property.ts"
import { Timeline, TimelineDependency } from "../../../../src/Timeline.ts"
import { sx } from "../../../../src/Sx.ts"
import { only } from "../../../../src/Emit.ts"

// A launch plan. Drag the dot past a bar's end onto the bar it blocks, or focus a bar and press L,
// then Up or Down and Enter. The app adds the dependency, so the line appears; red means the
// blocked work starts before the blocker ends.

const fields: ReadonlyArray<Property> = [
	{ key: "start", label: "Start", kind: "date" },
	{ key: "end", label: "End", kind: "date" },
]

const step = (id: string, title: string, start: string, end: string): Item => ({ id, title, values: { start, end } })

const plan: ReadonlyArray<Item> = [
	step("api", "Billing API", "2026-11-30", "2026-12-11"),
	step("ui", "Checkout screens", "2026-12-07", "2026-12-18"),
	step("docs", "Pricing docs", "2026-12-14", "2026-12-23"),
	step("beta", "Private beta", "2026-12-21", "2027-01-08"),
]

const styles = stylex.create({ frame: { blockSize: 200, inlineSize: "100%" } })

const Message = UiSchema.TaggedEnum({ Linked: { from: Schema.String, to: Schema.String } })

export const LaunchPlan = Html.component({
	name: "LaunchPlan",
	model: Schema.Struct({ dependencies: Schema.Array(TimelineDependency) }),
	message: Message,
}).make({
	init: () => ({ dependencies: [{ from: "api", to: "ui" }] }),
	update: { Linked: ($, { from, to }) => $.evolve({ dependencies: (all) => [...all, { from, to }] }) },
	view: (h, { dependencies }) =>
		h.div.attrs(sx(styles.frame)).children(
			Timeline(h, {
				props: { label: "Launch plan", records: plan, fields, from: "2026-11-30", to: "2027-01-10", scale: "day", today: "2026-12-08", dependencies, linkable: true, controls: false, locale: "en-US" },
				onEmit: only({ RequestedDependency: ({ from, to }) => Message.Linked({ from, to }) }),
			}),
		),
})

export const example = { title: "Drawing dependencies", order: 2, stage: "fill" }
