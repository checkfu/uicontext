import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { View, viewOf } from "../../../../src/domain/Record.ts"
import { Board } from "../../../../src/Board.ts"
import { sx } from "../../../../src/Sx.ts"
import { issueFields, issues } from "../_shared/issues.ts"
import { only } from "../../../../src/Emit.ts"

// Only Grace's and Alan's work. Each column says how many of its cards show ("1 / 3"), and a line
// under the columns says how many the filter hides. Clear filters asks for the view without it.

const styles = stylex.create({
	frame: { blockSize: 420, inlineSize: "100%" },
})

const Message = UiSchema.TaggedEnum({ ChangedView: { view: View } })

export const TwoPeopleBoard = Html.component({
	name: "TwoPeopleBoard",
	model: Schema.Struct({ view: View }),
	message: Message,
}).make({
	init: () => ({
		view: viewOf({ groupBy: "status", filter: { match: "all", conditions: [{ key: "assignee", op: "is", value: ["grace", "alan"] }] } }, "board"),
	}),
	update: { ChangedView: ($, { view }) => $.evolve({ view }) },
	view: (h, { view }) =>
		h.div.attrs(sx(styles.frame)).children(
			Board(h, {
				props: {
					label: "Issues",
					records: issues,
					fields: issueFields,
					view,
					card: [{ key: "assignee", at: "corner" }, { key: "labels" }],
					noun: { one: "issue", other: "issues" },
				},
				onEmit: only({ RequestedView: ({ view }) => Message.ChangedView({ view }) }),
			}),
		),
})

export const example = {
	title: "Filtered",
	description: "While a filter hides cards, each column shows how many of its cards are visible, and a line under the board offers Clear filters.",
	order: 3.5,
	stage: "fill",
}
