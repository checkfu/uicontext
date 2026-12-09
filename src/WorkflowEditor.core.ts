import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { draftProblem, editField, editStep, freshStep, MAX_STEPS, moved, WorkflowApp, WorkflowDraft, WorkflowStepKind, WorkflowTrigger } from "./domain/ChatWorkflow.ts"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// Building a chat workflow, with no view: its name, what starts it (a shortcut in the composer,
// someone joining a channel, a reaction, a schedule, a connected app), and its steps in order (post a
// message, ask for a form, call a connected app, ask the AI). Each step says which `{{variables}}` it
// can use. A new one can start from a sentence: "Draft with AI" asks the app, which passes the draft
// back by keying a fresh editor with it. Save checks the draft and hands it up, as a draft or
// published. The browser draws it in ./WorkflowEditor.ts, a phone in ./native/WorkflowEditor.ts.
//
//   WorkflowEditor(h, { key: `edit:${draft.id ?? "new"}`, props: { draft, channels, apps },
//     onEmit: { RequestedSave: ({ draft, publish }) => ..., RequestedCancel: () => ..., RequestedDesign: ({ description }) => ... } })

export const WorkflowEditorProps = /* @__PURE__ */ Schema.Struct({
	/** the workflow to start from: `blankDraft()` for a new one, `draftOf(workflow)` to edit */
	draft: WorkflowDraft,
	/** the channels a trigger can listen in and a message can go to */
	channels: Schema.Array(Schema.Struct({ id: Schema.String, label: Schema.String })),
	/** the connected apps an app step can call */
	apps: Schema.Array(WorkflowApp),
	/** what the person asked the AI for, kept when a drafted editor replaces this one */
	description: Schema.optional(Schema.String),
	/** a save is on its way */
	busy: Schema.optional(Schema.Boolean),
	/** the AI is drafting from the description */
	designing: Schema.optional(Schema.Boolean),
	/** why the app refused the save or the AI draft */
	problem: Schema.optional(Schema.NullOr(Schema.String)),
})
export type WorkflowEditorProps = typeof WorkflowEditorProps.Type

export const WorkflowEditorModel = /* @__PURE__ */ Schema.Struct({
	draft: WorkflowDraft,
	/** what the person asked the AI to build */
	description: Schema.String,
	/** a save was tried: problems show from then on */
	tried: Schema.Boolean,
})
export type WorkflowEditorModel = typeof WorkflowEditorModel.Type

export const WorkflowEditorMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ChangedName: { value: Schema.String },
	PickedTrigger: { value: Schema.String },
	PickedWhere: { value: Schema.String },
	ChangedShortcut: { value: Schema.String },
	ChangedEmoji: { value: Schema.String },
	PickedEvery: { value: Schema.String },
	PressedAddStep: { kind: WorkflowStepKind },
	PressedRemoveStep: { index: Schema.Number },
	PressedMoveStep: { index: Schema.Number, by: Schema.Number },
	ChangedStep: { index: Schema.Number, key: Schema.String, value: Schema.String },
	PressedAddField: { index: Schema.Number },
	PressedRemoveField: { index: Schema.Number, field: Schema.Number },
	ChangedField: { index: Schema.Number, field: Schema.Number, key: Schema.String, value: Schema.String },
	ChangedDescription: { value: Schema.String },
	PressedDesign: {},
	PressedSave: { publish: Schema.Boolean },
	PressedCancel: {},
})
export type WorkflowEditorMessage = typeof WorkflowEditorMessage.Type

export const WorkflowEditorEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** the draft, checked; `publish` turns it on as it saves */
	RequestedSave: { draft: WorkflowDraft, publish: Schema.Boolean },
	RequestedCancel: {},
	/** draft the workflow from this sentence; key a new editor with what comes back */
	RequestedDesign: { description: Schema.String },
})

/** The problem to show, once a save was tried. */
export const shownProblem = (model: WorkflowEditorModel): string | null => (model.tried ? draftProblem(model.draft) : null)

const WorkflowEditorDefinition = /* @__PURE__ */ Component.define({
	name: "WorkflowEditor",
	props: WorkflowEditorProps,
	model: WorkflowEditorModel,
	message: WorkflowEditorMessage,
	events: WorkflowEditorEvents,
	reads: { locale: localeSource, theme: themeSource },
})

type Draft = WorkflowEditorModel["draft"]
const steps = (d: Draft, index: number, f: (step: Draft["steps"][number]) => Draft["steps"][number]): Draft =>
	({ ...d, steps: d.steps.map((s, i) => (i === index ? f(s) : s)) })

/** The editor with no view: `Html.component(WorkflowEditorLogic)` or `Native.component(WorkflowEditorLogic)` draws it. */
export const WorkflowEditorLogic = /* @__PURE__ */ WorkflowEditorDefinition.logic({
	init: ({ props }) => ({ draft: props.draft, description: props.description ?? "", tried: false }),
	update: {
		ChangedName: ($, { value }) => $.evolve({ draft: (d) => ({ ...d, name: value.slice(0, 80) }) }),
		PickedTrigger: ($, { value }) => Schema.is(WorkflowTrigger)(value) ? $.evolve({ draft: (d) => ({ ...d, trigger: value }) }) : $.model,
		PickedWhere: ($, { value }) => $.evolve({ draft: (d) => ({ ...d, conversation: value }) }),
		ChangedShortcut: ($, { value }) => $.evolve({ draft: (d) => ({ ...d, shortcut: value.slice(0, 60) }) }),
		ChangedEmoji: ($, { value }) => $.evolve({ draft: (d) => ({ ...d, emoji: value.replaceAll(":", "").trim().slice(0, 32) }) }),
		PickedEvery: ($, { value }) => {
			const every = Number(value)
			return Number.isFinite(every) && every > 0 ? $.evolve({ draft: (d) => ({ ...d, every }) }) : $.model
		},
		PressedAddStep: ($, { kind }) => $.model.draft.steps.length >= MAX_STEPS ? $.model : $.evolve({ draft: (d) => ({ ...d, steps: [...d.steps, freshStep(kind)] }) }),
		PressedRemoveStep: ($, { index }) => $.evolve({ draft: (d) => ({ ...d, steps: d.steps.filter((_, i) => i !== index) }) }),
		PressedMoveStep: ($, { index, by }) => $.evolve({ draft: (d) => ({ ...d, steps: moved(d.steps, index, by) }) }),
		ChangedStep: ($, { index, key, value }) => $.evolve({ draft: (d) => steps(d, index, (s) => editStep(s, key, value)) }),
		PressedAddField: ($, { index }) => $.evolve({
			draft: (d) => steps(d, index, (s) => s._tag !== "Form" || s.fields.length >= 12 ? s : { ...s, fields: [...s.fields, { name: `field_${s.fields.length + 1}`, label: "", kind: "text", options: [], required: false }] }),
		}),
		PressedRemoveField: ($, { index, field }) => $.evolve({
			draft: (d) => steps(d, index, (s) => s._tag !== "Form" ? s : { ...s, fields: s.fields.filter((_, i) => i !== field) }),
		}),
		ChangedField: ($, { index, field, key, value }) => $.evolve({
			draft: (d) => steps(d, index, (s) => s._tag !== "Form" ? s : { ...s, fields: s.fields.map((f, i) => (i === field ? editField(f, key, value, i) : f)) }),
		}),
		ChangedDescription: ($, { value }) => $.evolve({ description: value.slice(0, 2000) }),
		PressedDesign: ($) => $.props.designing === true || $.model.description.trim() === "" ? $.model : $.emit(WorkflowEditorEvents.RequestedDesign({ description: $.model.description.trim() })),
		PressedSave: ($, { publish }) => {
			if ($.props.busy === true) return $.model
			const draft = { ...$.model.draft, name: $.model.draft.name.trim(), shortcut: $.model.draft.shortcut.trim() }
			return draftProblem(draft) !== null ? $.evolve({ tried: true }) : $.evolve({ tried: true }).emit(WorkflowEditorEvents.RequestedSave({ draft, publish }))
		},
		PressedCancel: ($) => $.emit(WorkflowEditorEvents.RequestedCancel()),
	},
})
