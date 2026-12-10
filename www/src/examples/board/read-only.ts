import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { viewOf } from "../../../../src/domain/Record.ts"
import { Board } from "../../../../src/Board.ts"
import { sx } from "../../../../src/Sx.ts"
import { issueFields, issues } from "../_shared/issues.ts"

// A shared board for people who can look but not change: `readOnly` turns off dragging and editing
// and says why, and `hiddenColumns` leaves the finished work out.

const styles = stylex.create({
	frame: { blockSize: 400, inlineSize: "100%" },
})

export const SharedBoard = Html.component({
	name: "SharedBoard",
	model: Schema.Struct({}),
	message: Schema.Never,
}).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) =>
		h.div.attrs(sx(styles.frame)).children(
			Board(h, {
				props: {
					label: "Roadmap",
					records: issues,
					fields: issueFields,
					view: viewOf({ groupBy: "status" }, "board"),
					card: [{ key: "assignee", at: "corner" }, { key: "labels" }],
					hiddenColumns: ["done"],
					readOnly: "You can view this board, not edit it.",
				},
			}),
		),
})

export const example = {
	title: "Read only",
	description: "A board people can view but not change, with the Done column left out.",
	order: 3,
	stage: "fill",
}
