import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Outcome } from "../../../../src/domain/Outcome.ts"
import { Detail } from "../../../../src/Detail.ts"
import { Item, Value } from "../../../../src/Property.ts"
import { sx } from "../../../../src/Sx.ts"
import { Toaster } from "../../../../src/Toast.ts"
import { color, leading } from "../../../../src/tokens.stylex.ts"
import { applyEdit, issueFields, issues } from "../_shared/issues.ts"
import { only } from "../../../../src/Emit.ts"

// Each edit shows a toast with Undo, which puts back the value the app had before it. Mod+Z in the
// record does the same, and Mod+Shift+Z redoes.

const styles = stylex.create({
	frame: { inlineSize: "100%" },
	body: { margin: 0, color: color.muted, lineHeight: leading.prose },
})

const Edited = Schema.Struct({ request: Schema.String, key: Schema.String, before: Value })

const Message = UiSchema.TaggedEnum({
	RequestedEditIssue: { request: Schema.String, item: Schema.String, key: Schema.String, value: Value },
	ClickedUndo: { request: Schema.String },
})

export const IssueDetail = Html.component({
	name: "IssueDetail",
	model: Schema.Struct({ record: Item, outcomes: Schema.Array(Outcome), edits: Schema.Array(Edited) }),
	message: Message,
}).make({
	init: () => ({ record: issues[0]!, outcomes: [], edits: [] }),
	update: {
		// the app keeps what each edit replaced, so a toast's Undo can put it back
		RequestedEditIssue: ($, { request, key, value }) =>
			$.evolve({
				edits: (edits) => [...edits.slice(-20), { request, key, before: $.model.record.values[key] ?? (key === "title" ? $.model.record.title : null) }],
				record: (record) => applyEdit(record, key, value),
				outcomes: (o) => [...o.slice(-10), { _tag: "Accepted", request }],
			}),
		ClickedUndo: ($, { request }) => {
			const edit = $.model.edits.find((e) => e.request === request)
			return edit === undefined
				? $.model
				: $.evolve({
						record: (record) => applyEdit(record, edit.key, edit.before),
						edits: (edits) => edits.filter((e) => e.request !== request),
					})
		},
	},
	view: (h, { record, outcomes }) =>
		Toaster(h, {
			action: (toast) =>
				toast.id.startsWith("edited:") ? { label: "Undo", message: Message.ClickedUndo({ request: toast.id.slice("edited:".length) }) } : undefined,
			children: [
				h.div.attrs(sx(styles.frame)).children(
					Detail(h, {
						props: {
							record,
							fields: issueFields,
							titleEditable: true,
							trail: ["Engineering", record.prefix ?? record.id],
							actions: [{ id: "archive", label: "Archive" }],
							more: [
								{ _tag: "Item", value: "copy", label: "Make a copy" },
								{ _tag: "Submenu", value: "remind", label: "Remind me", entries: [{ _tag: "Item", value: "remind:tomorrow", label: "Tomorrow" }, { _tag: "Item", value: "remind:monday", label: "Next week" }] },
								{ _tag: "Separator" },
								{ _tag: "Item", value: "delete", label: "Delete", tone: "danger" },
							],
							outcomes,
							undoToast: true,
						},
						onEmit: only({
							RequestedEdit: (edit) => Message.RequestedEditIssue(edit),
						}),
						slots: {
							body: h.p.attrs(sx(styles.body)).children(
								"Sign-in links last 10 minutes, but the mail queue can take up to 14 at peak. Raise the lifetime to 30 minutes and add a test for a slow queue.",
							),
						},
					}),
				),
			],
		}),
})

export const example = { title: "An issue", stage: "fill" }
