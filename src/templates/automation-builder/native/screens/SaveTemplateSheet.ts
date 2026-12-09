import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { Button } from "../../../../native/Button.ts"
import { Chip } from "../../../../native/Chip.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { TEMPLATE_CATEGORIES } from "../../domain/Workflow.ts"
import { SaveAsTemplate } from "../../writes.ts"

// Save as template on a phone: the browser's dialog (../../pages/workflows/SaveTemplate.ts) as a sheet.

export const SaveTemplateSheetEvents = UiSchema.TaggedEnum({ Closed: {}, Saved: { title: Schema.String } })

const SheetMessage = UiSchema.TaggedEnum({
	UpdatedTitle: { title: Schema.String },
	UpdatedDescription: { description: Schema.String },
	PickedCategory: { category: Schema.String },
	PressedSave: {},
	Refused: { reason: Schema.String },
	Saved: { title: Schema.String },
	Closed: {},
})

const styles = themed((t) => ({
	body: { gap: t.space.lg },
	chips: { flexDirection: "row", flexWrap: "wrap", gap: t.space.xs },
	label: { ...t.type.meta, fontWeight: t.weight.medium, color: t.color.fg },
} as const))

export const SaveTemplateSheet = Native.component({
	name: "SaveTemplateSheet",
	props: Schema.Struct({ workflow: Schema.String, title: Schema.String, description: Schema.String, now: Schema.String }),
	model: Schema.Struct({ title: Schema.String, description: Schema.String, category: Schema.String, error: Schema.NullOr(Schema.String), saving: Schema.Boolean, tried: Schema.Boolean }),
	message: SheetMessage,
	events: SaveTemplateSheetEvents,
	reads: { theme: themeSource },
}).make({
	init: ($) => ({ title: $.props.title, description: $.props.description, category: TEMPLATE_CATEGORIES[0], error: null, saving: false, tried: false }),
	update: {
		UpdatedTitle: ($, { title }) => $.evolve({ title, error: null }),
		UpdatedDescription: ($, { description }) => $.evolve({ description }),
		PickedCategory: ($, { category }) => $.evolve({ category }),
		PressedSave: ($) =>
			$.model.saving ? $.model
				: $.model.title.trim() === "" ? $.evolve({ tried: true })
				: $.evolve({ saving: true, error: null }).run(SaveAsTemplate.make({ id: $.props.workflow, at: $.props.now, input: { title: $.model.title, description: $.model.description, category: $.model.category } }).pipe(Command.match({
					onSuccess: (t) => SheetMessage.Saved({ title: t.title }),
					onFailure: ({ reason }) => SheetMessage.Refused({ reason }),
				}))),
		Refused: ($, { reason }) => $.evolve({ saving: false, error: reason }),
		Saved: ($, { title }) => $.evolve({ saving: false }).emit(SaveTemplateSheetEvents.Saved({ title })),
		Closed: ($) => $.emit(SaveTemplateSheetEvents.Closed()),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const error = model.error ?? (model.tried && model.title.trim() === "" ? "Give the template a name." : undefined)
		// a component's view is never empty: the sheet is a modal, so the wrapper takes no room
		return h.view.children(Sheet(h, {
			key: "save-template", open: true, title: "Save as template",
			description: "Teammates start from these steps. Accounts and test results stay here.",
			onOpenChange: (open) => (open ? undefined : SheetMessage.Closed()),
			children: [h.view.style(s.body).children(
				TextField(h, { key: "title", label: "Name", value: model.title, required: true, autoCapitalize: "sentences", onChange: (title) => SheetMessage.UpdatedTitle({ title }), testID: "template-title", ...(error === undefined ? {} : { error }) }),
				TextField(h, { key: "description", label: "What it does", value: model.description, multiline: true, optional: true, onChange: (description) => SheetMessage.UpdatedDescription({ description }) }),
				h.text.style(s.label).children("Category"),
				h.view.style(s.chips).prop("role", "radiogroup").prop("accessibilityLabel", "Category").children(...TEMPLATE_CATEGORIES.map((c) =>
					Chip(h, { label: c, selected: model.category === c, onPress: SheetMessage.PickedCategory({ category: c }) }).key(c))),
			)],
			footer: Button(h, { label: "Save template", tone: "primary", busy: model.saving, busyLabel: "Saving…", testID: "save-template", onPress: SheetMessage.PressedSave() }),
		}))
	},
})
