import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { Button } from "../../../../native/Button.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themeSource } from "../../../../native/Theme.ts"
import { MakeWorkflow } from "../../writes.ts"

// A new workflow, in a sheet: its name and what it does. It starts as a draft with a trigger to
// set up, in the folder on show, and opens.

const NewWorkflowMessage = UiSchema.TaggedEnum({
	ChangedTitle: { value: Schema.String },
	ChangedDescription: { value: Schema.String },
	PressedCreate: {},
	SucceededCreate: { id: Schema.String },
	FailedCreate: {},
	RequestedClose: {},
})

export const NewWorkflowEvents = UiSchema.TaggedEnum({
	Created: { id: Schema.String },
	Closed: {},
})

export const NewWorkflow = Native.component({
	name: "NewWorkflow",
	props: Schema.Struct({ folder: Schema.optional(Schema.String) }),
	model: Schema.Struct({ title: Schema.String, description: Schema.String, error: Schema.NullOr(Schema.String), creating: Schema.Boolean }),
	message: NewWorkflowMessage,
	events: NewWorkflowEvents,
	reads: { theme: themeSource },
}).make({
	init: () => ({ title: "", description: "", error: null, creating: false }),
	update: {
		ChangedTitle: ($, { value }) => $.evolve({ title: value, error: null }),
		ChangedDescription: ($, { value }) => $.evolve({ description: value }),
		PressedCreate: ($) => {
			const title = $.model.title.trim()
			if ($.model.creating) return $.model
			if (title === "") return $.evolve({ error: "Give the workflow a name." })
			return $.evolve({ creating: true, error: null }).run(
				MakeWorkflow.make({ title, description: $.model.description.trim(), ...($.props.folder === undefined ? {} : { folder: $.props.folder }) }).pipe(Command.match({
					onSuccess: (w) => NewWorkflowMessage.SucceededCreate({ id: w.id }),
					onFailure: () => NewWorkflowMessage.FailedCreate(),
				})),
			)
		},
		SucceededCreate: ($, { id }) => $.emit(NewWorkflowEvents.Created({ id })),
		FailedCreate: ($) => $.evolve({ creating: false, error: "Couldn’t create it. Try again." }),
		RequestedClose: ($) => $.emit(NewWorkflowEvents.Closed()),
	},
	view: (h, model) =>
		h.view.children(Sheet(h, {
			open: true,
			title: "New workflow",
			onOpenChange: (open) => (open ? undefined : NewWorkflowMessage.RequestedClose()),
			children: [
				TextField(h, {
					key: "title", label: "Name", value: model.title, autoFocus: true, returnKey: "next", testID: "new-workflow-title",
					onChange: (value) => NewWorkflowMessage.ChangedTitle({ value }), ...(model.error === null ? {} : { error: model.error }),
				}),
				TextField(h, {
					key: "description", label: "What it does", value: model.description, optional: true, multiline: true, testID: "new-workflow-description",
					onChange: (value) => NewWorkflowMessage.ChangedDescription({ value }),
				}),
			],
			footer: [Button(h, { label: "Create", tone: "primary", busy: model.creating, busyLabel: "Creating…", onPress: NewWorkflowMessage.PressedCreate(), testID: "new-workflow-create" })],
		})),
})
