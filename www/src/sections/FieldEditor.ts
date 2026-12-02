import { Command, UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import { buttonStyle } from "../../../src/Button.ts"
import { accepted, Outcome, pending, refused } from "../../../src/domain/Outcome.ts"
import { FieldEditor } from "../../../src/kit/FieldEditor.ts"
import { kindGlyph, kindLabel, Property } from "../../../src/kit/Property.ts"
import { sx } from "../../../src/Sx.ts"
import { Switch } from "../../../src/Switch.ts"
import { color, font, radius, space } from "../../../src/tokens.stylex.ts"
import { gallery, Section } from "../Section.ts"
import { companyTargets, dealFields, fieldsAfter } from "./ViewToolbar.ts"

// Field Editor over the deals of a CRM base: open it on the Stage select, on any other field, or on
// a new one. The app here takes a moment to answer each save; turn on "Refuse the next save" to see
// a refusal shown inline, with the draft kept for another try.

const Message = UiSchema.TaggedEnum({
	ClickedEditField: { key: Schema.NullOr(Schema.String) },
	ToggledRefuseNext: { on: Schema.Boolean },
	RequestedSaveFieldEditor: { request: Schema.String, field: Property },
	RequestedDeleteFieldEditor: { request: Schema.String, key: Schema.String },
	RequestedCloseFieldEditor: {},
	CompletedAnswerField: { request: Schema.String, refused: Schema.NullOr(Schema.String) },
})

const AnswerField = Command.make(
	"AnswerField",
	{ args: { request: Schema.String, refused: Schema.NullOr(Schema.String) } },
	(args) => Effect.sleep("700 millis").pipe(Effect.as(Message.CompletedAnswerField(args))),
)

const styles = stylex.create({
	list: {
		display: "flex",
		flexDirection: "column",
		margin: 0,
		padding: space.xs,
		listStyle: "none",
		maxWidth: 520,
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
	},
	item: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		height: 36,
		paddingInline: space.md,
		borderRadius: radius.md,
		backgroundColor: { default: "transparent", ":hover": color.hover },
	},
	glyph: { width: 18, flexShrink: 0, color: color.faint, fontSize: font.xs, textAlign: "center" },
	name: { flexGrow: 1, flexShrink: 1, flexBasis: "auto", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: font.sm },
	kind: { color: color.faint, fontSize: font.xs },
})

export const FieldEditorSection = Html.component({
	name: "FieldEditorSection",
	model: Schema.Struct({
		fields: Schema.Array(Property),
		/** the field being edited: its key, "" for a new one, null when closed */
		editing: Schema.NullOr(Schema.String),
		outcome: Schema.NullOr(Outcome),
		save: Schema.NullOr(Property),
		remove: Schema.NullOr(Schema.String),
		refuseNext: Schema.Boolean,
		said: Schema.String,
	}),
	message: Message,
}).make({
	init: () => ({ fields: dealFields, editing: null, outcome: null, save: null, remove: null, refuseNext: false, said: "" }),
	update: {
		ClickedEditField: ($, { key }) => $.evolve({ editing: key ?? "", outcome: null }),
		ToggledRefuseNext: ($, { on }) => $.evolve({ refuseNext: on }),
		RequestedSaveFieldEditor: ($, { request, field }) =>
			$.evolve({ outcome: pending(request), save: field, remove: null, refuseNext: false }).run(
				AnswerField.make({
					request,
					refused: $.model.refuseNext ? `Someone just added a field named ${field.label}. Pick another name.` : null,
				}),
			),
		RequestedDeleteFieldEditor: ($, { request, key }) =>
			$.evolve({ outcome: pending(request), save: null, remove: key, refuseNext: false }).run(
				AnswerField.make({
					request,
					refused: $.model.refuseNext ? "Two automations use this field. Remove them from it first." : null,
				}),
			),
		RequestedCloseFieldEditor: ($) => $.evolve({ editing: null }),
		CompletedAnswerField: ($, { request, refused: reason }) =>
			$.model.outcome?.request !== request
				? $.model
				: reason !== null
					? $.evolve({ outcome: refused(request, reason), save: null, remove: null, said: "The app refused the change" })
					: $.evolve({
							fields: fieldsAfter($.model.fields, $.model),
							outcome: accepted(request),
							save: null,
							remove: null,
							said: $.model.save !== null ? `Saved ${$.model.save.label}` : "Deleted the field",
						}),
	},
	view: (h, model) => {
		const field = model.editing === null || model.editing === "" ? null : (model.fields.find((f) => f.key === model.editing) ?? null)
		return Section(h, {
			title: "Field editor",
			children: [
				h.div.attrs(sx(gallery.row)).children(
					h.button
						.attrs({ type: "button", ...sx(...buttonStyle({ tone: "primary" })) })
						.on("click", Message.ClickedEditField({ key: null }))
						.children("+ New field"),
					Switch(h, {
						checked: model.refuseNext,
						label: "Refuse the next save",
						size: "sm",
						onToggle: (on) => Message.ToggledRefuseNext({ on }),
					}),
				),
				h.ul.attrs({ "aria-label": "Deal fields", ...sx(styles.list) }).children(
					...model.fields.map((f) =>
						h.li.key(f.key).attrs(sx(styles.item)).children(
							h.span.attrs({ "aria-hidden": "true", ...sx(styles.glyph) }).children(kindGlyph[f.kind]),
							h.span.attrs(sx(styles.name)).children(f.label),
							h.span.attrs(sx(styles.kind)).children(kindLabel[f.kind]),
							h.button
								.attrs({ type: "button", "aria-label": `Edit ${f.label}`, ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
								.on("click", Message.ClickedEditField({ key: f.key }))
								.children("Edit"),
						),
					),
				),
				model.said !== "" && h.p.attrs({ role: "status", ...sx(gallery.note) }).children(model.said),
				FieldEditor(h, {
					props: {
						open: model.editing !== null,
						field,
						fields: model.fields,
						targets: companyTargets,
						outcome: model.outcome,
						can: ["delete"],
						locale: "en-US",
						agentId: "gallery-field-editor",
					},
					onEmit: {
						RequestedSaveField: (e) => Message.RequestedSaveFieldEditor(e),
						RequestedDeleteField: (e) => Message.RequestedDeleteFieldEditor(e),
						RequestedClose: () => Message.RequestedCloseFieldEditor(),
					},
				}),
			],
		})
	},
})
