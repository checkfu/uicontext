import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// AI Draft, with no view: what an AI wrote from a page (a spec, next steps, a summary) as a draft the
// person edits, then puts where they pick: a comment, an update, a document. Nothing changes until they
// confirm. The run is the app's: it streams `text` in while `status` is "writing", and this asks it to
// stop, to put the draft somewhere, or to throw it away. The browser draws it in ./AiDraft.ts, a phone
// in ./native/AiDraft.ts.
//
//   AiDraft(h, { key: draft.id, props: { id: draft.id, title: "Draft a spec", status: draft.status, text: draft.text,
//     destinations: [{ id: "comment", label: "Post as a comment" }, { id: "description", label: "Replace the description" }] },
//     onEmit: { RequestedConfirm: ({ destination, text }) => ..., RequestedDiscard: () => ..., RequestedStop: () => ... } })
//
// With `rating`, a thumb up and down sit beside the title once the text is written.

export const AiDraftStatus = /* @__PURE__ */ Schema.Literals([
	/** the AI is writing: `text` is what it wrote so far */
	"writing",
	/** a stop was asked for and hasn't landed */
	"stopping",
	/** written, and the person's to edit */
	"draft",
	/** a confirm or a discard is on its way */
	"settling",
	/** put where the person picked: `note` says where */
	"applied",
	/** the AI couldn't write it: `problem` says why */
	"failed",
])
export type AiDraftStatus = typeof AiDraftStatus.Type

/** The person's thumb on what the AI wrote. */
export const AiDraftRating = /* @__PURE__ */ Schema.Literals(["up", "down"])
export type AiDraftRating = typeof AiDraftRating.Type

export const AiDraftOption = /* @__PURE__ */ Schema.Struct({ id: Schema.String, label: Schema.String })
export type AiDraftOption = typeof AiDraftOption.Type

export const AiDraftProps = /* @__PURE__ */ Schema.Struct({
	/** the draft's id, sent back with each event */
	id: Schema.String,
	/** what was asked: "Draft a spec" */
	title: Schema.String,
	/** what it was written from, said over the box: "From ENG-12" */
	source: Schema.optional(Schema.String),
	status: AiDraftStatus,
	/** what the AI wrote, as Markdown: so far while writing, then the draft */
	text: Schema.String,
	/** said while nothing has arrived yet: "Drafting a spec…" */
	writingLabel: Schema.optional(Schema.String),
	/** where it may go, the first by default; its label names the confirm button */
	destinations: Schema.Array(AiDraftOption),
	/** one more pick that goes with some destinations, as an update's health goes with "Post as an update" */
	choice: Schema.optional(Schema.Struct({
		label: Schema.String,
		options: Schema.Array(AiDraftOption),
		/** the destinations it goes with */
		with: Schema.Array(Schema.String),
	})),
	/** for "applied": where it went, as a sentence */
	note: Schema.optional(Schema.String),
	/** for "failed", or a refused confirm: what went wrong, as a sentence */
	problem: Schema.optional(Schema.NullOr(Schema.String)),
	/** the most the draft may hold */
	max: Schema.optional(Schema.Number),
	/** the person's thumb on what was written; null for none. Left out, no thumbs show */
	rating: Schema.optional(Schema.NullOr(AiDraftRating)),
})
export type AiDraftProps = typeof AiDraftProps.Type

// `edits`: the person's text, or null while it's the AI's as written; `destination` and `choice` null
// until picked, so the first ones count
export const AiDraftModel = /* @__PURE__ */ Schema.Struct({
	edits: Schema.NullOr(Schema.String),
	destination: Schema.NullOr(Schema.String),
	choice: Schema.NullOr(Schema.String),
	/** a confirm with nothing in the box */
	empty: Schema.Boolean,
})
export type AiDraftModel = typeof AiDraftModel.Type

export const AiDraftMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	EditedText: { value: Schema.String },
	PickedDestination: { value: Schema.String },
	PickedChoice: { value: Schema.String },
	PressedConfirm: {},
	PressedDiscard: {},
	PressedStop: {},
	PressedClose: {},
	PressedRate: { rating: AiDraftRating },
})
export type AiDraftMessage = typeof AiDraftMessage.Type

export const AiDraftEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** put the draft at `destination`; `edited` when the person changed what the AI wrote */
	RequestedConfirm: { id: Schema.String, destination: Schema.String, text: Schema.String, edited: Schema.Boolean, choice: Schema.NullOr(Schema.String) },
	/** throw the draft away, or stop and throw away a run */
	RequestedDiscard: { id: Schema.String },
	/** stop writing: what's written so far becomes the draft */
	RequestedStop: { id: Schema.String },
	/** done with an applied or failed draft */
	RequestedClose: { id: Schema.String },
	/** a thumb on what was written; null takes it back */
	RequestedRate: { id: Schema.String, rating: Schema.NullOr(AiDraftRating) },
})
export type AiDraftEvents = typeof AiDraftEvents.Type

export const writing = (status: AiDraftStatus) => status === "writing" || status === "stopping"
/** Thumbs show once something is written, when the app keeps them. */
export const rates = (props: AiDraftProps) => props.rating !== undefined && (props.status === "draft" || props.status === "settling" || props.status === "applied")
/** The text in the box: the person's edits, else what the AI wrote. */
export const draftText = (props: AiDraftProps, model: AiDraftModel) => model.edits ?? props.text
export const destinationOf = (props: AiDraftProps, model: AiDraftModel) =>
	props.destinations.find((d) => d.id === model.destination) ?? props.destinations[0]
/** The extra pick, when it goes with the destination picked; its first option by default. */
export const choiceOf = (props: AiDraftProps, model: AiDraftModel) => {
	const choice = props.choice
	const destination = destinationOf(props, model)
	if (choice === undefined || destination === undefined || !choice.with.includes(destination.id)) return null
	return { ...choice, value: choice.options.find((o) => o.id === model.choice)?.id ?? choice.options[0]?.id ?? "" }
}

const AiDraftDefinition = /* @__PURE__ */ Component.define({
	name: "AiDraft",
	props: AiDraftProps,
	model: AiDraftModel,
	message: AiDraftMessage,
	events: AiDraftEvents,
	reads: { locale: localeSource, theme: themeSource },
})

/** The draft with no view: `Html.component(AiDraftLogic)` or `Native.component(AiDraftLogic)` draws it. */
export const AiDraftLogic = /* @__PURE__ */ AiDraftDefinition.logic({
	init: () => ({ edits: null, destination: null, choice: null, empty: false }),
	update: {
		EditedText: ($, { value }) => ($.props.status === "draft" ? $.evolve({ edits: value, empty: false }) : $.model),
		PickedDestination: ($, { value }) => ($.props.destinations.some((d) => d.id === value) ? $.evolve({ destination: value }) : $.model),
		PickedChoice: ($, { value }) => ($.props.choice?.options.some((o) => o.id === value) === true ? $.evolve({ choice: value }) : $.model),
		PressedConfirm: ($) => {
			const destination = destinationOf($.props, $.model)
			if ($.props.status !== "draft" || destination === undefined) return $.model
			const text = draftText($.props, $.model).trim()
			if (text === "") return $.evolve({ empty: true })
			return $.emit(AiDraftEvents.RequestedConfirm({
				id: $.props.id,
				destination: destination.id,
				text,
				edited: $.model.edits !== null && $.model.edits.trim() !== $.props.text.trim(),
				choice: choiceOf($.props, $.model)?.value ?? null,
			}))
		},
		PressedDiscard: ($) => ($.props.status === "settling" || $.props.status === "applied" ? $.model : $.emit(AiDraftEvents.RequestedDiscard({ id: $.props.id }))),
		PressedStop: ($) => ($.props.status === "writing" ? $.emit(AiDraftEvents.RequestedStop({ id: $.props.id })) : $.model),
		PressedClose: ($) => ($.props.status === "applied" || $.props.status === "failed" ? $.emit(AiDraftEvents.RequestedClose({ id: $.props.id })) : $.model),
		// pressing the thumb given takes it back
		PressedRate: ($, { rating }) => (rates($.props) ? $.emit(AiDraftEvents.RequestedRate({ id: $.props.id, rating: $.props.rating === rating ? null : rating })) : $.model),
	},
})
