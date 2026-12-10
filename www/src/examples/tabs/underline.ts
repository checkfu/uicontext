import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Tabs } from "../../../../src/Tabs.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	frame: { inlineSize: "min(100%, 34rem)" },
	note: { margin: 0, paddingBlock: space.md, color: color.muted, fontSize: font.sm },
})

const Section = Schema.Literals(["runs", "failed", "usage"])
type Section = typeof Section.Type
const Message = UiSchema.TaggedEnum({ SelectedSection: { section: Section } })

const notes: Record<Section, string> = {
	runs: "Every run in the last 30 days, newest first.",
	failed: "Runs that stopped on an error and haven't been replayed.",
	usage: "Tasks used this month, by workflow.",
}

// a page's sections along a rule, with a count where one matters
export const RunHistory = Html.component({
	name: "RunHistory",
	model: Schema.Struct({ section: Section }),
	message: Message,
}).make({
	init: () => ({ section: "runs" }),
	update: { SelectedSection: ($, { section }) => $.evolve({ section }) },
	view: (h, { section }) =>
		h.div.attrs(sx(styles.frame)).children(
			Tabs(h, {
				label: "Run history",
				variant: "underline",
				value: section,
				items: [
					{ value: "runs", label: "Runs", count: 128 },
					{ value: "failed", label: "Failed", count: 3 },
					{ value: "usage", label: "Task usage" },
				],
				onChange: (section) => Message.SelectedSection({ section }),
				panel: (section) => h.p.attrs(sx(styles.note)).children(notes[section]),
			}),
		),
})

export const example = {
	title: "Underline, with counts",
	description: "Pills are the default, for a page's views. `variant: \"underline\"` sets the tabs along a rule, for steps inside a panel; `\"segmented\"` puts them on a well. A `count` follows the label.",
	order: 3,
}
