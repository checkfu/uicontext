import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Button } from "../../../../Button.ts"
import { Dialog } from "../../../../Dialog.ts"
import { FormField, Input, Select, Textarea } from "../../../../FormControls.ts"
import { sx } from "../../../../Sx.ts"
import { space } from "../../../../tokens.stylex.ts"
import { TEMPLATE_CATEGORIES } from "../../domain/Workflow.ts"
import { SaveAsTemplate } from "../../writes.ts"

// Save as template, from a workflow's More menu: a name, what it does and a category. The team
// finds it under Templates; accounts and test results stay behind.

export const SaveTemplateEvents = UiSchema.TaggedEnum({
	Closed: {},
	Saved: { title: Schema.String },
})

const SaveTemplateMessage = UiSchema.TaggedEnum({
	UpdatedTitle: { title: Schema.String },
	UpdatedDescription: { description: Schema.String },
	PickedCategory: { category: Schema.String },
	Submitted: {},
	Refused: { reason: Schema.String },
	Saved: { title: Schema.String },
	Closed: {},
})

export const SaveTemplate = Html.component({
	name: "SaveTemplate",
	props: Schema.Struct({ workflow: Schema.String, title: Schema.String, description: Schema.String, now: Schema.String }),
	model: Schema.Struct({ title: Schema.String, description: Schema.String, category: Schema.String, error: Schema.NullOr(Schema.String), saving: Schema.Boolean, tried: Schema.Boolean }),
	message: SaveTemplateMessage,
	events: SaveTemplateEvents,
}).make({
	init: ($) => ({ title: $.props.title, description: $.props.description, category: TEMPLATE_CATEGORIES[0], error: null, saving: false, tried: false }),
	update: {
		UpdatedTitle: ($, { title }) => $.evolve({ title, error: null }),
		UpdatedDescription: ($, { description }) => $.evolve({ description }),
		PickedCategory: ($, { category }) => $.evolve({ category }),
		Submitted: ($) =>
			$.model.saving ? $.model
				: $.model.title.trim() === "" ? $.evolve({ tried: true })
				: $.evolve({ saving: true, error: null }).run(SaveAsTemplate.make({ id: $.props.workflow, at: $.props.now, input: { title: $.model.title, description: $.model.description, category: $.model.category } }).pipe(Command.match({
					onSuccess: (t) => SaveTemplateMessage.Saved({ title: t.title }),
					onFailure: ({ reason }) => SaveTemplateMessage.Refused({ reason }),
				}))),
		Refused: ($, { reason }) => $.evolve({ saving: false, error: reason }),
		Saved: ($, { title }) => $.evolve({ saving: false }).emit(SaveTemplateEvents.Saved({ title })),
		Closed: ($) => $.emit(SaveTemplateEvents.Closed()),
	},
	view: (h, model) => {
		const error = model.error ?? (model.tried && model.title.trim() === "" ? "Give the template a name." : undefined)
		return Dialog(h, {
			key: "save-template", open: true, title: "Save as template", size: "sm",
			onSubmit: SaveTemplateMessage.Submitted(),
			onOpenChange: () => SaveTemplateMessage.Closed(),
			children: [h.div.attrs(sx(styles.stack)).children(
				FormField(h, { id: "template-title", label: "Name", description: "Teammates start from these steps. Accounts and test results stay here; they choose their own.", ...(error === undefined ? {} : { error }) }, (attrs) =>
					Input(h).attrs({ ...attrs, required: "", autofocus: "", maxlength: "80" }).value(model.title).on("input", ({ value }) => SaveTemplateMessage.UpdatedTitle({ title: value }))),
				FormField(h, { id: "template-description", label: "What it does" }, (attrs) =>
					Textarea(h).attrs({ ...attrs, rows: "3" }).value(model.description).on("input", ({ value }) => SaveTemplateMessage.UpdatedDescription({ description: value }))),
				FormField(h, { id: "template-category", label: "Category" }, (attrs) =>
					Select(h).attrs(attrs).value(model.category).on("change", ({ value }) => SaveTemplateMessage.PickedCategory({ category: value }))
						.children(TEMPLATE_CATEGORIES.map((c) => h.option.key(c).attrs({ value: c }).children(c)))),
			)],
			footer: [
				Button(h).on("click", SaveTemplateMessage.Closed()).children("Cancel"),
				Button(h, { tone: "primary" }).attrs({ type: "submit", disabled: model.saving ? "" : undefined }).children(model.saving ? "Saving…" : "Save template"),
			],
		})
	},
})

const styles = stylex.create({ stack: { display: "grid", gap: space.lg, paddingInline: space.xxl, paddingBlock: space.xl } })
