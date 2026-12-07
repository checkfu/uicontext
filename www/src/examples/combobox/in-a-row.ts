import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Combobox } from "../../../../src/Picker.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, font, space } from "../../../../src/tokens.stylex.ts"
import { priorities, statuses } from "./options.ts"

const styles = stylex.create({
	list: { display: "grid", inlineSize: "min(100%, 30rem)", borderWidth: 1, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card },
	row: {
		display: "flex",
		// a grid item sizes to its nowrap title unless told it may be narrower
		minInlineSize: 0,
		alignItems: "center",
		gap: space.xs,
		paddingInline: space.md,
		minBlockSize: 40,
		borderTopWidth: { default: 1, ":first-child": 0 },
		borderTopStyle: "solid",
		borderTopColor: color.line,
	},
	id: { flexShrink: 0, inlineSize: "4.5rem", fontSize: font.sm, color: color.faint },
	title: { flexGrow: 1, minInlineSize: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: font.base },
})

const Issue = Schema.Struct({ id: Schema.String, title: Schema.String, status: Schema.String, priority: Schema.String })
type Issue = typeof Issue.Type

const issues: ReadonlyArray<Issue> = [
	{ id: "ENG-142", title: "Sign-in link expires before the email arrives", status: "doing", priority: "urgent" },
	{ id: "ENG-139", title: "Export to CSV drops the last row", status: "todo", priority: "medium" },
	{ id: "ENG-131", title: "Webhook retries ignore the backoff setting", status: "review", priority: "low" },
]

const Message = UiSchema.TaggedEnum({
	PickedStatus: { id: Schema.String, value: Schema.String },
	PickedPriority: { id: Schema.String, value: Schema.String },
})

export const IssueRows = Html.component({
	name: "IssueRows",
	model: Schema.Struct({ issues: Schema.Array(Issue) }),
	message: Message,
}).make({
	init: () => ({ issues }),
	update: {
		PickedStatus: ($, { id, value }) => $.evolve({ issues: (list) => list.map((i) => (i.id === id ? { ...i, status: value } : i)) }),
		PickedPriority: ($, { id, value }) => $.evolve({ issues: (list) => list.map((i) => (i.id === id ? { ...i, priority: value } : i)) }),
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.list)).children(
			model.issues.map((issue) =>
				h.div.key(issue.id).attrs(sx(styles.row)).children(
					// iconOnly: only the glyph shows; the name and value are its accessible name
					Combobox(h, {
						key: `priority:${issue.id}`,
						props: { agentId: `priority:${issue.id}`, name: "Priority", options: priorities, selected: issue.priority, empty: priorities[0]!, iconOnly: true },
						onEmit: { RequestedChange: ({ value }) => Message.PickedPriority({ id: issue.id, value }) },
					}),
					h.span.attrs(sx(styles.id)).children(issue.id),
					Combobox(h, {
						key: `status:${issue.id}`,
						props: { agentId: `status:${issue.id}`, name: "Status", options: statuses, selected: issue.status, empty: statuses[0]!, iconOnly: true },
						onEmit: { RequestedChange: ({ value }) => Message.PickedStatus({ id: issue.id, value }) },
					}),
					h.span.attrs(sx(styles.title)).children(issue.title),
				)),
		),
})

export const example = {
	title: "Compact, in a list",
	description: "With `iconOnly` only the glyph shows, for a row's status or priority. Its accessible name still says the property and its value.",
	order: 1,
}
