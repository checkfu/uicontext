import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Detail } from "../../../../src/Detail.ts"
import { Item, Value } from "../../../../src/Property.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, leading } from "../../../../src/tokens.stylex.ts"
import { applyEdit, issueFields, issues } from "../_shared/issues.ts"
import { only } from "../../../../src/Emit.ts"

// A calm page: the title, a row of round tools under it, the body, and the properties as values
// alone. The tools ask the app; it copies and answers.

const styles = stylex.create({
	frame: { inlineSize: "100%" },
	body: { margin: 0, color: color.fg, fontSize: font.prose, lineHeight: leading.prose },
})

const Message = UiSchema.TaggedEnum({
	RequestedEditIssue: { item: Schema.String, key: Schema.String, value: Value },
	RequestedTool: { action: Schema.String },
})

export const CompactIssue = Html.component({
	name: "CompactIssue",
	model: Schema.Struct({ record: Item }),
	message: Message,
}).make({
	init: () => ({ record: issues[1]! }),
	update: {
		RequestedEditIssue: ($, { key, value }) => $.evolve({ record: (record) => applyEdit(record, key, value) }),
		RequestedTool: ($) => $.model,
	},
	view: (h, { record }) =>
		h.div.attrs(sx(styles.frame)).children(
			Detail(h, {
				props: {
					record,
					fields: issueFields,
					look: "compact",
					titleEditable: true,
					tools: [
						{ id: "copy-link", label: "Copy link", icon: "link" },
						{ id: "copy-id", label: "Copy ID", icon: "copy" },
						{ id: "archive", label: "Archive", icon: "archive" },
					],
				},
				onEmit: only({
					RequestedEdit: ({ item, key, value }) => Message.RequestedEditIssue({ item, key, value }),
					RequestedAction: ({ action }) => Message.RequestedTool({ action }),
				}),
				slots: {
					body: h.p.attrs(sx(styles.body)).children("Offline edits queue on the device and sync when the connection returns. Conflicts keep both versions."),
				},
			}),
		),
})

export const example = {
	title: "Compact",
	description: "look: \"compact\" keeps the page calm: a narrow column, round tools under the title, and property rows that show only their values.",
	stage: "fill",
	order: 3,
}
