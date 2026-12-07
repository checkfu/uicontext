import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Combobox } from "../../../../src/Picker.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"
import { people, priorities, statuses, unassigned } from "./options.ts"

const styles = stylex.create({
	// a properties panel: a label column and a picker column
	panel: {
		display: "grid",
		gridTemplateColumns: "6rem minmax(0, 1fr)",
		alignItems: "center",
		columnGap: space.md,
		rowGap: space.xs,
		inlineSize: "min(100%, 20rem)",
	},
	label: { fontSize: font.sm, color: color.muted },
})

const Message = UiSchema.TaggedEnum({
	PickedStatus: { value: Schema.String },
	PickedPriority: { value: Schema.String },
	PickedAssignee: { value: Schema.String },
})

export const IssueProperties = Html.component({
	name: "IssueProperties",
	model: Schema.Struct({ status: Schema.String, priority: Schema.String, assignee: Schema.NullOr(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ status: "doing", priority: "high", assignee: null }),
	update: {
		PickedStatus: ($, { value }) => $.evolve({ status: value }),
		PickedPriority: ($, { value }) => $.evolve({ priority: value }),
		PickedAssignee: ($, { value }) => $.evolve({ assignee: value }),
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.panel)).children(
			h.span.attrs(sx(styles.label)).children("Status"),
			Combobox(h, {
				key: "status",
				props: { agentId: "issue-eng-142-status", name: "Status", options: statuses, selected: model.status, empty: statuses[0]! },
				onEmit: { RequestedChange: ({ value }) => Message.PickedStatus({ value }) },
			}),
			h.span.attrs(sx(styles.label)).children("Priority"),
			Combobox(h, {
				key: "priority",
				props: { agentId: "issue-eng-142-priority", name: "Priority", options: priorities, selected: model.priority, empty: priorities[0]! },
				onEmit: { RequestedChange: ({ value }) => Message.PickedPriority({ value }) },
			}),
			h.span.attrs(sx(styles.label)).children("Assignee"),
			Combobox(h, {
				key: "assignee",
				props: { agentId: "issue-eng-142-assignee", name: "Assignee", options: people, selected: model.assignee, empty: unassigned },
				onEmit: { RequestedChange: ({ value }) => Message.PickedAssignee({ value }) },
			}),
		),
})

export const example = { title: "An issue's properties" }
