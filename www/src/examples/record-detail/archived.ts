import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Detail } from "../../../../src/Detail.ts"
import { Item } from "../../../../src/Property.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, leading } from "../../../../src/tokens.stylex.ts"
import { issueFields, issues } from "../_shared/issues.ts"
import { only } from "../../../../src/Emit.ts"

// An archived issue: a banner says so and offers Restore, `readOnly` locks every field with the
// reason, and `panel` shows only the fields that matter here.

const styles = stylex.create({
	frame: { inlineSize: "100%" },
	body: { margin: 0, color: color.muted, lineHeight: leading.prose },
})

const Message = UiSchema.TaggedEnum({ RequestedRestore: {} })

export const ArchivedIssue = Html.component({
	name: "ArchivedIssue",
	model: Schema.Struct({ record: Item, archived: Schema.Boolean }),
	message: Message,
}).make({
	init: () => ({ record: issues.find((issue) => issue.id === "eng-118")!, archived: true }),
	update: { RequestedRestore: ($) => $.evolve({ archived: false }) },
	view: (h, { record, archived }) =>
		h.div.attrs(sx(styles.frame)).children(
			Detail(h, {
				props: {
					record,
					fields: issueFields,
					panel: ["status", "assignee", "labels", "due"],
					trail: ["Design", record.prefix ?? record.id],
					banner: archived
						? { tone: "warning", text: "This issue was archived on 24 November.", action: { id: "restore", label: "Restore" } }
						: null,
					...(archived ? { readOnly: "Restore the issue to edit it." } : {}),
				},
				onEmit: only({
					RequestedAction: () => Message.RequestedRestore(),
				}),
				slots: {
					body: h.p.attrs(sx(styles.body)).children("Badge text on the dark theme was 3.9:1. Raised it to 4.6:1 for every status color."),
				},
			}),
		),
})

export const example = {
	title: "Archived",
	description: "A banner with an action, every field locked with the reason, and a shorter properties panel.",
	order: 1,
	stage: "fill",
}
