import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { answersFor, WorkflowFormField } from "./domain/ChatWorkflow.ts"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// A workflow's form, with no view: the fields its builder set (a line of text, a paragraph, or a pick
// from options), filled out by the person the run waits on. Submit checks the answers and hands them
// up; Skip cancels the run; Later puts it away for now. The browser draws it in ./WorkflowForm.ts, a
// phone in ./native/WorkflowForm.ts.
//
//   WorkflowForm(h, { key: "form", props: { title: "Incident details", workflow: "Incident intake", fields },
//     onEmit: { RequestedSubmit: ({ answers }) => ..., RequestedSkip: () => ..., RequestedLater: () => ... } })

export const WorkflowFormProps = /* @__PURE__ */ Schema.Struct({
	title: Schema.String,
	/** the workflow's name: "Incident intake asks you to fill this out" */
	workflow: Schema.String,
	fields: Schema.Array(WorkflowFormField),
	/** the answers are on their way */
	busy: Schema.optional(Schema.Boolean),
	/** why the app refused them */
	problem: Schema.optional(Schema.NullOr(Schema.String)),
})
export type WorkflowFormProps = typeof WorkflowFormProps.Type

export const WorkflowFormModel = /* @__PURE__ */ Schema.Struct({
	values: Schema.Record(Schema.String, Schema.String),
	/** the first answer that can't be taken, after a Submit */
	problem: Schema.NullOr(Schema.Struct({ text: Schema.String, field: Schema.String })),
})
export type WorkflowFormModel = typeof WorkflowFormModel.Type

export const WorkflowFormMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ChangedValue: { name: Schema.String, value: Schema.String },
	PressedSubmit: {},
	PressedSkip: {},
	PressedLater: {},
})

export const WorkflowFormEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** the answers, checked against the fields */
	RequestedSubmit: { answers: Schema.Record(Schema.String, Schema.String) },
	/** don't fill it out: the run stops */
	RequestedSkip: {},
	/** put it away; it waits */
	RequestedLater: {},
})

/** A field's label, marked when it may be left empty. */
export const fieldLabel = (f: WorkflowFormField) => (f.required ? f.label : `${f.label} (optional)`)

const WorkflowFormDefinition = /* @__PURE__ */ Component.define({
	name: "WorkflowForm",
	props: WorkflowFormProps,
	model: WorkflowFormModel,
	message: WorkflowFormMessage,
	events: WorkflowFormEvents,
	reads: { locale: localeSource, theme: themeSource },
})

/** The form with no view: `Html.component(WorkflowFormLogic)` or `Native.component(WorkflowFormLogic)` draws it. */
export const WorkflowFormLogic = /* @__PURE__ */ WorkflowFormDefinition.logic({
	init: () => ({ values: {}, problem: null }),
	update: {
		ChangedValue: ($, { name, value }) =>
			$.evolve({ values: (v) => ({ ...v, [name]: value }), problem: (p) => (p?.field === name ? null : p) }),
		PressedSubmit: ($) => {
			if ($.props.busy === true) return $.model
			const checked = answersFor($.props.fields, $.model.values)
			return "problem" in checked
				? $.evolve({ problem: { text: checked.problem, field: checked.field } })
				: $.evolve({ problem: null }).emit(WorkflowFormEvents.RequestedSubmit({ answers: checked.answers }))
		},
		PressedSkip: ($) => $.emit(WorkflowFormEvents.RequestedSkip()),
		PressedLater: ($) => $.emit(WorkflowFormEvents.RequestedLater()),
	},
})
