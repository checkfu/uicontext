import { Command, Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import type { AiDraftProps } from "../../AiDraft.core.ts"
import { localeSource } from "../../locale/key.ts"
import { themeSource } from "../../theme/key.ts"
import { CanvasDestination, canvasDestinationLabel, CanvasDraft, canvasDraftTitle, CANVAS_PROMPT_MAX } from "./domain/ChannelTools.ts"
import { AskCanvas, DiscardCanvasDraft, OpenCanvasDraft, ReadCanvasDraft, SettleCanvasDraft, StopCanvasDraft } from "./queries/ChannelAi.ts"

// Ask AI on a channel's canvas, for the browser and the phone: what to write and whether to read the
// conversation too, then the draft the AI writes, read again until it's all in, with Stop. The reader
// edits it, picks whether it adds to the canvas or replaces it, and confirms; their own save makes the
// change. A draft left open comes back when the canvas does. The hosts draw it:
// ./components/CanvasAi.ts and ./native/CanvasAi.ts.

export const CanvasAiMessage = UiSchema.TaggedEnum({
	ChangedPrompt: { value: Schema.String },
	ToggledFromConversation: { on: Schema.Boolean },
	SubmittedAsk: {},
	CancelledAsk: {},
	/** the draft the reader left here, if any */
	Opened: { draft: Schema.NullOr(CanvasDraft) },
	Asked: { draft: CanvasDraft },
	Read: { draft: CanvasDraft },
	Refused: { reason: Schema.String },
	PressedStop: {},
	Stopped: {},
	Confirmed: { destination: Schema.String, text: Schema.String },
	Settled: { note: Schema.String },
	Discarded: {},
	/** the draft was thrown away */
	Thrown: {},
	Closed: {},
	/** a phone's sheet put away while the draft stays, or brought back */
	ToggledSheet: { open: Schema.Boolean },
})
export type CanvasAiMessage = typeof CanvasAiMessage.Type

export const CanvasAiEvents = UiSchema.TaggedEnum({
	/** the prompt closed: asked, or cancelled */
	RequestedCloseAsk: {},
	/** a draft is open here (`on`), or not any more */
	ChangedDrafting: { on: Schema.Boolean },
	/** the draft went on the canvas: show the saved one */
	ChangedCanvas: {},
})

const CanvasAiDefinition = Component.define({
	name: "CanvasAi",
	props: Schema.Struct({
		conversation: Schema.String,
		/** the canvas's title */
		title: Schema.String,
		/** the prompt is open */
		asking: Schema.Boolean,
	}),
	model: Schema.Struct({
		prompt: Schema.String,
		fromConversation: Schema.Boolean,
		draft: Schema.NullOr(CanvasDraft),
		/** a confirm or a discard is on its way */
		settling: Schema.Boolean,
		stopping: Schema.Boolean,
		problem: Schema.NullOr(Schema.String),
		/** on a phone: the draft's sheet is put away */
		hidden: Schema.Boolean,
	}),
	message: CanvasAiMessage,
	events: CanvasAiEvents,
	reads: { locale: localeSource, theme: themeSource },
})

const read = (id: string) => ReadCanvasDraft.make({ id }).pipe(Command.match({
	onSuccess: (draft) => CanvasAiMessage.Read({ draft }),
	onFailure: ({ reason }) => CanvasAiMessage.Refused({ reason }),
}))

const live = (draft: CanvasDraft | null) => draft !== null && (draft.status === "writing" || draft.status === "draft")
/** What can be asked: something, and not too much. */
export const canAsk = (prompt: string) => prompt.trim() !== "" && prompt.length <= CANVAS_PROMPT_MAX

/** Ask AI with no view; the browser and the phone finish it with their own. */
export const CanvasAiLogic = CanvasAiDefinition.logic({
	init: ($) => $.set({ prompt: "", fromConversation: true, draft: null, settling: false, stopping: false, problem: null, hidden: false })
		.run(OpenCanvasDraft.make({ conversation: $.props.conversation }).pipe(Command.match({ onSuccess: (draft) => CanvasAiMessage.Opened({ draft }), onFailure: () => CanvasAiMessage.Opened({ draft: null }) }))),
	update: ($, message) => {
		switch (message._tag) {
			case "ChangedPrompt": return $.evolve({ prompt: message.value, problem: null })
			case "ToggledFromConversation": return $.evolve({ fromConversation: message.on })
			case "SubmittedAsk": {
				if (!canAsk($.model.prompt) || $.model.settling || $.model.draft?.status === "writing") return $.model
				return $.evolve({ draft: null, problem: null, stopping: false, hidden: false })
					.emit(CanvasAiEvents.RequestedCloseAsk())
					.run(AskCanvas.make({ conversation: $.props.conversation, prompt: $.model.prompt.trim(), fromConversation: $.model.fromConversation }).pipe(Command.match({
						onSuccess: (draft) => CanvasAiMessage.Asked({ draft }),
						onFailure: ({ reason }) => CanvasAiMessage.Refused({ reason }),
					})))
			}
			case "CancelledAsk": return $.evolve({ problem: null }).emit(CanvasAiEvents.RequestedCloseAsk())
			case "Opened": {
				const draft = message.draft
				if (draft === null || $.model.draft !== null) return $.model
				const next = $.evolve({ draft, prompt: draft.prompt, hidden: true }).emit(CanvasAiEvents.ChangedDrafting({ on: true }))
				return draft.status === "writing" ? next.run(read(draft.id)) : next
			}
			case "Asked": return $.evolve({ draft: message.draft, prompt: "" }).emit(CanvasAiEvents.ChangedDrafting({ on: true })).run(read(message.draft.id))
			case "Read": {
				// a look at a draft the reader has since left changes nothing
				if ($.model.draft?.id !== message.draft.id) return $.model
				const next = $.evolve({ draft: message.draft, stopping: message.draft.status === "writing" && $.model.stopping })
				return message.draft.status === "writing" ? next.run(read(message.draft.id)) : next
			}
			case "Refused": return $.evolve({ settling: false, stopping: false, problem: message.reason })
			case "PressedStop": {
				const draft = $.model.draft
				return draft === null || draft.status !== "writing" || $.model.stopping ? $.model
					: $.evolve({ stopping: true }).run(StopCanvasDraft.make({ id: draft.id }).pipe(Command.match({ onSuccess: () => CanvasAiMessage.Stopped(), onFailure: ({ reason }) => CanvasAiMessage.Refused({ reason }) })))
			}
			case "Stopped": return $.model
			case "Confirmed": {
				const draft = $.model.draft
				const destination = CanvasDestination.literals.find((d) => d === message.destination)
				if (draft === null || draft.status !== "draft" || $.model.settling || destination === undefined) return $.model
				return $.evolve({ settling: true, problem: null }).run(SettleCanvasDraft.make({ id: draft.id, destination, text: message.text }).pipe(Command.match({
					onSuccess: (note) => CanvasAiMessage.Settled({ note }),
					onFailure: ({ reason }) => CanvasAiMessage.Refused({ reason }),
				})))
			}
			case "Settled": {
				const draft = $.model.draft
				return draft === null ? $.model : $.evolve({ settling: false, hidden: false, draft: { ...draft, status: "applied", note: message.note } }).emit(CanvasAiEvents.ChangedCanvas())
			}
			case "Discarded": {
				const draft = $.model.draft
				return draft === null || $.model.settling ? $.model : $.evolve({ settling: true, problem: null }).run(DiscardCanvasDraft.make({ id: draft.id }).pipe(Command.match({
					onSuccess: () => CanvasAiMessage.Thrown(),
					onFailure: ({ reason }) => CanvasAiMessage.Refused({ reason }),
				})))
			}
			case "Closed": case "Thrown": return $.evolve({ draft: null, settling: false, stopping: false, problem: null, hidden: false }).emit(CanvasAiEvents.ChangedDrafting({ on: false }))
			// a draft that's done with closes with its sheet; one still to settle waits behind a row
			case "ToggledSheet": {
				if (!message.open && !live($.model.draft)) return $.evolve({ draft: null, problem: null, hidden: false }).emit(CanvasAiEvents.ChangedDrafting({ on: false }))
				return $.evolve({ hidden: !message.open })
			}
		}
	},
})

/** What the kit's AI Draft shows for a canvas draft. */
export const canvasDraftProps = (title: string, model: { readonly draft: CanvasDraft; readonly settling: boolean; readonly stopping: boolean; readonly problem: string | null }): AiDraftProps => {
	const { draft } = model
	return {
		id: draft.id,
		title: canvasDraftTitle(draft.prompt),
		source: draft.fromConversation ? `From ${title} and this conversation` : `From ${title}`,
		status: model.settling ? "settling" : model.stopping && draft.status === "writing" ? "stopping" : draft.status === "discarded" ? "applied" : draft.status,
		text: draft.text,
		writingLabel: "Writing…",
		destinations: CanvasDestination.literals.map((d) => ({ id: d, label: canvasDestinationLabel[d] })),
		...(draft.note === undefined ? {} : { note: draft.note }),
		problem: model.problem ?? draft.reason ?? null,
		max: 20_000,
	}
}

export const canvasAiLayers = [AskCanvas.layer, ReadCanvasDraft.layer, OpenCanvasDraft.layer, StopCanvasDraft.layer, SettleCanvasDraft.layer, DiscardCanvasDraft.layer] as const
