import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { type Completion } from "../../../../src/domain/Completion.ts"
import { type Item, type Property, View, viewOf } from "../../../../src/domain/Record.ts"
import { Board } from "../../../../src/Board.ts"
import { ViewToolbar } from "../../../../src/Filter.ts"
import { RecordList } from "../../../../src/RecordList.ts"
import { issueFields, issues } from "../_shared/issues.ts"
import { only } from "../../../../src/Emit.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"

// One Display button holds the layout, grouping, ordering and fields. With `completion` it also
// picks which finished issues show (all, the past day, week or month, none) and can put the latest
// finished first. Grouped lists and boards can show or hide their empty groups. Change anything and
// Display gets a dot, with Reset and Make default at the bottom of the panel.

const styles = stylex.create({
	frame: { display: "flex", flexDirection: "column", gap: space.md, inlineSize: "100%" },
	body: { blockSize: 380 },
})

// when each finished issue was finished
const finishedOn: Record<string, string> = { "121": "2026-12-08", "118": "2026-11-20" }
const fields: ReadonlyArray<Property> = [...issueFields, { key: "finished", label: "Finished", kind: "date" }]
const records: ReadonlyArray<Item> = issues.map((issue) => {
	const day = finishedOn[issue.id.replace(/\D/g, "")]
	return day === undefined ? issue : { ...issue, values: { ...issue.values, finished: day } }
})
const completion: Completion = { key: "status", values: ["done"], at: "finished" }
const today = "2026-12-10"

const Message = UiSchema.TaggedEnum({ ChangedView: { view: View }, MadeDefault: { view: View } })

export const DisplayedIssues = Html.component({
	name: "DisplayedIssues",
	model: Schema.Struct({ view: View, standard: View }),
	message: Message,
}).make({
	init: () => {
		const view = viewOf({ groupBy: "status", completed: "week", hidden: ["finished", "customer", "impact", "due"] }, "list")
		return { view, standard: view }
	},
	update: {
		ChangedView: ($, { view }) => $.evolve({ view }),
		MadeDefault: ($, { view }) => $.evolve({ standard: view }),
	},
	view: (h, { view, standard }) => {
		const shared = { label: "Issues", records, fields, view, completion, today, noun: { one: "issue", other: "issues" } } as const
		return h.div.attrs(sx(styles.frame)).children(
			ViewToolbar(h, {
				props: { label: "Issues", agentId: "issues-display", fields, view, defaultView: standard, can: ["makeDefault"], layouts: ["list", "board"], completion, display: true },
				onEmit: only({
					RequestedView: ({ view }) => Message.ChangedView({ view }),
					RequestedMakeDefault: ({ view }) => Message.MadeDefault({ view }),
				}),
			}),
			h.div.attrs(sx(styles.body)).children(
				view.layout === "board"
					? Board(h, { props: { ...shared, card: [{ key: "assignee", at: "corner" }, { key: "labels" }] }, onEmit: only({ RequestedView: ({ view }) => Message.ChangedView({ view }) }) })
					: RecordList(h, { props: { ...shared, columns: [{ key: "priority", at: "start", iconOnly: true }, { key: "assignee", iconOnly: true }], selectable: false }, onEmit: only({ RequestedView: ({ view }) => Message.ChangedView({ view }) }) }),
			),
		)
	},
})

export const example = {
	title: "Display options",
	description: "One Display button for layout, grouping, ordering and fields. With `completion`, it also sets which finished records show and whether the latest come first. Lists and boards can show their empty groups. With `defaultView`, a changed display gets a dot, Reset and Make default.",
	order: 6,
	stage: "fill",
	uses: "board record-list",
}
