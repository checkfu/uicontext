import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// What replaying a run with changed input is, on any host: the fields its trigger received, each
// editable, how many differ from what arrived, and Replay with the edited values. The browser's view
// is ReplayInput.ts, the phone's native/ReplayInput.ts.

export const ReplayField = /* @__PURE__ */ Schema.Struct({
	/** where the value sits in the trigger's data: "email", "order.total" */
	path: Schema.String,
	label: Schema.String,
	/** what the run received */
	value: Schema.String,
	/** picks the keyboard and checks nothing: "text", "email", "number" */
	type: Schema.optional(Schema.String),
})
export type ReplayField = typeof ReplayField.Type

export const ReplayInputProps = /* @__PURE__ */ Schema.Struct({
	/** what it replays, for screen readers: "Run of Nov 30, 12:55" */
	label: Schema.String,
	fields: Schema.Array(ReplayField),
	/** a replay is on its way: Replay waits */
	busy: Schema.optional(Schema.Boolean),
})
export type ReplayInputProps = typeof ReplayInputProps.Type

/** Only the edited values, by path; the rest are what arrived. */
export const ReplayInputModel = /* @__PURE__ */ Schema.Struct({ edits: Schema.Record(Schema.String, Schema.String) })
export type ReplayInputModel = typeof ReplayInputModel.Type

export const ReplayInputMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ChangedValue: { path: Schema.String, value: Schema.String },
	ClickedResetField: { path: Schema.String },
	ClickedReset: {},
	ClickedReplay: {},
})

export const ReplayInputEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** every field's value, edited or as it arrived, by path */
	RequestedReplay: { values: Schema.Record(Schema.String, Schema.String) },
})

/** A field's value now: the edit, or what arrived. */
export const valueOf = (field: ReplayField, model: ReplayInputModel) => model.edits[field.path] ?? field.value

/** The fields whose value differs from what arrived. */
export const changedPaths = (props: ReplayInputProps, model: ReplayInputModel) =>
	props.fields.filter((f) => valueOf(f, model) !== f.value).map((f) => f.path)

/** Every field's value, by path. */
export const valuesOf = (props: ReplayInputProps, model: ReplayInputModel): Readonly<Record<string, string>> =>
	Object.fromEntries(props.fields.map((f) => [f.path, valueOf(f, model)]))

const ReplayInputDefinition = /* @__PURE__ */ Component.define({
	name: "ReplayInput",
	props: ReplayInputProps,
	model: ReplayInputModel,
	message: ReplayInputMessage,
	events: ReplayInputEvents,
	reads: { locale: localeSource, theme: themeSource },
})

export const ReplayInputLogic = /* @__PURE__ */ ReplayInputDefinition.logic({
	init: () => ({ edits: {} }),
	update: ($, message) =>
		ReplayInputMessage.match(message, {
			ChangedValue: ({ path, value }) => {
				const field = $.props.fields.find((f) => f.path === path)
				if (field === undefined) return $.model
				const { [path]: _was, ...rest } = $.model.edits
				return $.evolve({ edits: value === field.value ? rest : { ...rest, [path]: value } })
			},
			ClickedResetField: ({ path }) => {
				const { [path]: _was, ...rest } = $.model.edits
				return $.evolve({ edits: rest })
			},
			ClickedReset: () => $.evolve({ edits: {} }),
			ClickedReplay: () =>
				$.props.busy === true || $.props.fields.length === 0 ? $.model : $.emit(ReplayInputEvents.RequestedReplay({ values: valuesOf($.props, $.model) })),
		}),
})
