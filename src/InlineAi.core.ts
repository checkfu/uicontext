import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { Can } from "./domain/Permission.ts"
import { formatTime } from "./domain/Time.ts"
import { AttributionData } from "./domain/Actor.ts"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// Inline AI: generate, rewrite or summarize in place, with keep, try again and discard. The run is
// the app's: this component asks (`RequestedGenerate` with the prompt), shows what streams back, and
// asks again to keep it, retry or discard it. Nothing lands in the document until it's kept.
//
// Two variants:
// - `block`: a prompt box with quick actions, the streamed answer (as a word diff against the
//   selection when `original` is given), and keep options ("Replace selection", "Insert below").
//   It sits in Editor's `aside` slot under the selected text, or stands alone as an AI block.
// - `cell`: one table cell or property an AI fills: run, generating, generated (marked as AI), out of
//   date when its inputs changed, failed, refused, or edited by a person.

// Where a status describes the run that writes the answer, it uses the RunStatus words (waiting,
// succeeded, failed, refused); the rest are the answer's own life in the document (proposed, kept,
// discarded, stale, edited) and streaming, which is running with words arriving.
export const InlineAiStatus = /* @__PURE__ */ Schema.Literals([
	/** nothing asked yet: the prompt is open (block), or a run button (cell) */
	"idle",
	"waiting",
	"streaming",
	/** an answer to keep or discard (block) */
	"proposed",
	/** generated and in place (cell, or an AI block's content) */
	"succeeded",
	"kept",
	"discarded",
	"failed",
	/** not allowed: no credits, AI switched off, a plan without it; `notice` says which */
	"refused",
	/** its inputs changed since it was generated */
	"stale",
	/** a person typed over it: no AI mark, and automatic runs skip it */
	"edited",
])
export type InlineAiStatus = typeof InlineAiStatus.Type

export const InlineAiPreset = /* @__PURE__ */ Schema.Struct({ id: Schema.String, label: Schema.String, prompt: Schema.String, group: Schema.optional(Schema.String) })
export type InlineAiPreset = typeof InlineAiPreset.Type

export const KeepOption = /* @__PURE__ */ Schema.Struct({ id: Schema.String, label: Schema.String })

export const InlineAiProps = /* @__PURE__ */ Schema.Struct({
	/** the id agents see this by; `inline-ai:<id>` when left out */
	agentId: Schema.optional(Schema.String),
	/** identifies the run in the events it sends */
	id: Schema.String,
	/** a prompt and answer under a selection, or a table cell that generates its value; "block" by default */
	variant: Schema.optional(Schema.Literals(["block", "cell"])),
	/** where the run stands: idle, waiting, streaming, proposed, succeeded, kept, discarded, failed or refused */
	status: InlineAiStatus,
	/** the answer so far, as Markdown */
	result: Schema.String,
	/** the text being rewritten: the answer shows as a diff against it */
	original: Schema.optional(Schema.String),
	/** the prompt this answer came from */
	prompt: Schema.optional(Schema.String),
	/** quick actions offered before anything is typed: "Improve writing", "Make shorter" */
	presets: Schema.optional(Schema.Array(InlineAiPreset)),
	/** how to keep it; the first is the main one (default: "Keep") */
	keepOptions: Schema.optional(Schema.Array(KeepOption)),
	/** hint text in the empty prompt; "Ask AI to edit or write…" when left out */
	placeholder: Schema.optional(Schema.String),
	/** for failed and refused: what went wrong and what to do, as a sentence */
	notice: Schema.optional(Schema.String),
	/** what a run costs, said before it runs: "Uses 1 credit" */
	usage: Schema.optional(Schema.String),
	/** when it was generated, as an ISO timestamp: "Generated Nov 29, 10:00 AM" */
	generatedAt: Schema.optional(Schema.String),
	/** formats `generatedAt`; the reader's own when left out */
	locale: Schema.optional(Schema.String),
	/** the time zone for `generatedAt`; the reader's own when left out */
	timeZone: Schema.optional(Schema.String),
	/** who made it, for whom, and how */
	attribution: Schema.optional(AttributionData),
	/** what the viewer may do; without "run" it shows the answer but can't run, keep or retry (a viewer, a read-only cell). Everything when left out. */
	can: Schema.optional(Can(["run"])),
	/** the cell's field, for its accessible name */
	label: Schema.optional(Schema.String),
})
export type InlineAiProps = typeof InlineAiProps.Type

// `usageTip`: the cell's Generate button shows what a run costs in a tooltip.
// `keeping`: the fingerprint of the answer a Keep was sent for, so a second press of the same answer
// sends nothing, while a new answer (a refinement, or the app refusing and proposing again) can be kept.
export const InlineAiModel = /* @__PURE__ */ Schema.Struct({
	draft: Schema.String,
	showDiff: Schema.Boolean,
	keeping: Schema.NullOr(Schema.String),
	usageTip: Schema.Boolean,
})
export type InlineAiModel = typeof InlineAiModel.Type

export const InlineAiMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	UpdatedDraft: { value: Schema.String },
	Asked: { prompt: Schema.String },
	SubmittedDraft: {},
	ClickedPreset: { preset: Schema.String },
	ClickedKeep: { option: Schema.String },
	PressedKeep: {},
	ClickedRetry: {},
	ClickedDiscard: {},
	ClickedStop: {},
	ClickedRun: {},
	ToggledDiff: {},
	PressedEscape: {},
	RequestedOpenUsageTip: {},
	RequestedCloseUsageTip: {},
})

export type InlineAiMessage = typeof InlineAiMessage.Type

export const InlineAiEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** a new run; on a proposal, the prompt refines it */
	RequestedGenerate: { id: Schema.String, prompt: Schema.String, preset: Schema.NullOr(Schema.String) },
	/** the person kept the answer, with one of `keepOptions` */
	RequestedKeep: { id: Schema.String, option: Schema.String },
	/** a new run with the same prompt */
	RequestedRetry: { id: Schema.String, prompt: Schema.String },
	/** the person discarded the answer */
	RequestedDiscard: { id: Schema.String },
	/** the person stopped the run */
	RequestedStop: { id: Schema.String },
})

export const running = (s: InlineAiStatus) => s === "waiting" || s === "streaming"
export const allowed = (p: InlineAiProps) => p.can === undefined || p.can.includes("run")
export const generatedText = (p: InlineAiProps) =>
	p.generatedAt === undefined ? undefined : `Generated ${formatTime(p.generatedAt, p)}`
export const keepOptions = (p: InlineAiProps) => (p.keepOptions !== undefined && p.keepOptions.length > 0 ? p.keepOptions : [{ id: "keep", label: "Keep" }])
export const retryable = (p: InlineAiProps) =>
	allowed(p) && (p.status === "proposed" || p.status === "failed" || p.status === "succeeded" || p.status === "stale" || p.status === "refused")
export const excerpt = (text: string, max: number) => (text.length > max ? `${text.slice(0, max)}…` : text)
export const fingerprint = (text: string) => {
	let hash = 5381
	for (let i = 0; i < text.length; i += 1) hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0
	return (hash >>> 0).toString(36)
}

/** A proposal waiting for an answer, not already sent to be kept. */
export const keepable = (p: InlineAiProps, model: InlineAiModel) =>
	allowed(p) && p.status === "proposed" && model.keeping !== fingerprint(p.result)
/** There's an answer or a run to throw away. */
export const discardable = (p: InlineAiProps) =>
	p.variant !== "cell" && (p.status === "proposed" || p.status === "idle" || p.status === "failed" || running(p.status))


export const send = (preset: InlineAiPreset | undefined, prompt: string, id: string) =>
	InlineAiEvents.RequestedGenerate({ id, prompt, preset: preset?.id ?? null })

const InlineAiDefinition = /* @__PURE__ */ Component.define({
	name: "InlineAi",
	props: InlineAiProps,
	model: InlineAiModel,
	message: InlineAiMessage,
	events: InlineAiEvents,
	// the browser's styles come from the cascade; native reads the theme its provider shares
	reads: { locale: localeSource, theme: themeSource },
	restore: (model) => ({ ...model, usageTip: false }),
})

/** Inline AI with no view: hosts finish it with `Html.component(InlineAiLogic)` or `Native.component(InlineAiLogic)`. */
export const InlineAiLogic = /* @__PURE__ */ InlineAiDefinition.logic({
	init: () => ({ draft: "", showDiff: true, keeping: null, usageTip: false }),
	update: ($, message) =>
		InlineAiMessage.match(message, {
			UpdatedDraft: ({ value }) => $.evolve({ draft: value }),
			Asked: ({ prompt }) =>
				allowed($.props) && !running($.props.status) && prompt.trim() !== ""
					? $.evolve({ draft: "", keeping: null }).emit(send(undefined, prompt.trim(), $.props.id))
					: $.model,
			SubmittedDraft: () =>
				allowed($.props) && !running($.props.status) && $.model.draft.trim() !== ""
					? $.evolve({ draft: "", keeping: null }).emit(send(undefined, $.model.draft.trim(), $.props.id))
					: $.model,
			ClickedPreset: ({ preset }) => {
				const found = ($.props.presets ?? []).find((p) => p.id === preset)
				return found !== undefined && allowed($.props) && !running($.props.status)
					? $.evolve({ draft: "", keeping: null }).emit(send(found, found.prompt, $.props.id))
					: $.model
			},
			ClickedRun: () =>
				allowed($.props) && !running($.props.status)
					? $.evolve({ keeping: null }).emit(send(undefined, $.props.prompt ?? "", $.props.id))
					: $.model,
			ClickedKeep: ({ option }) =>
				keepable($.props, $.model) && keepOptions($.props).some((k) => k.id === option)
					? $.evolve({ keeping: fingerprint($.props.result) }).emit(InlineAiEvents.RequestedKeep({ id: $.props.id, option }))
					: $.model,
			// Ctrl or Cmd+Enter keeps with the main option, from anywhere in the card
			PressedKeep: () => {
				const main = keepOptions($.props)[0]
				return main !== undefined && keepable($.props, $.model)
					? $.evolve({ keeping: fingerprint($.props.result) }).emit(InlineAiEvents.RequestedKeep({ id: $.props.id, option: main.id }))
					: $.model
			},
			ClickedRetry: () =>
				retryable($.props)
					? $.evolve({ keeping: null }).emit(InlineAiEvents.RequestedRetry({ id: $.props.id, prompt: $.props.prompt ?? "" }))
					: $.model,
			ClickedDiscard: () => (discardable($.props) ? $.emit(InlineAiEvents.RequestedDiscard({ id: $.props.id })) : $.model),
			// Escape stops a run, then discards what's left; once kept or discarded there's nothing to throw away
			PressedEscape: () =>
				running($.props.status)
					? $.emit(InlineAiEvents.RequestedStop({ id: $.props.id }))
					: discardable($.props)
						? $.emit(InlineAiEvents.RequestedDiscard({ id: $.props.id }))
						: $.model,
			ClickedStop: () => (running($.props.status) ? $.emit(InlineAiEvents.RequestedStop({ id: $.props.id })) : $.model),
			ToggledDiff: () => $.evolve({ showDiff: (s) => !s }),
			RequestedOpenUsageTip: () => $.evolve({ usageTip: true }),
			RequestedCloseUsageTip: () => $.evolve({ usageTip: false }),
		}),
})
