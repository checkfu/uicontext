import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { Actor } from "../domain/Actor.ts"
import { Outcome, outcomeFor } from "../domain/Outcome.ts"
import { ProposedChange } from "../domain/Proposal.ts"
import { ConversationMessage } from "../Conversation.core.ts"
import { localeSource } from "../locale/key.ts"
import { makeRequestNonce } from "../RequestNonce.ts"
import { themeSource } from "../theme/key.ts"

// The assistant panel's rules on any host: which changes can be accepted, undone or turned down, the
// request id each answer carries, and which are still waiting on the app. The browser draws it in
// ./AssistantPanel.ts, a phone in ../native/AssistantPanel.ts.

export const AssistantMode = /* @__PURE__ */ Schema.Literals(["ask", "build"])
export type AssistantMode = typeof AssistantMode.Type

export { ChangeTarget, ProposedChange } from "../domain/Proposal.ts"

export const AssistantPanelProps = /* @__PURE__ */ Schema.Struct({
	agentId: Schema.optional(Schema.String),
	/** the assistant */
	agent: Actor,
	/** the panel's heading; the agent's name when left out */
	title: Schema.optional(Schema.String),
	/** what it works on, under the heading: "New lead intake" */
	context: Schema.optional(Schema.String),
	mode: AssistantMode,
	messages: Schema.Array(ConversationMessage),
	/** the reader's id: their messages are bubbles */
	me: Schema.optional(Schema.String),
	changes: Schema.Array(ProposedChange),
	/** the app's answers to Accept, Undo and Accept all, by request id */
	outcomes: Schema.optional(Schema.Array(Outcome)),
	/** the assistant is working: "Thinking…" under the thread, and Stop in the composer */
	running: Schema.optional(Schema.Boolean),
	/** why the reader can't write to it now, or null */
	disabledReason: Schema.optional(Schema.NullOr(Schema.String)),
	placeholder: Schema.optional(Schema.String),
	/** who "@" offers in the composer */
	mentionables: Schema.optional(Schema.Array(Actor)),
	/** "apply" when the reader may accept and undo changes */
	can: Schema.optional(Schema.Array(Schema.Literal("apply"))),
	/** the modes offered; with one, the panel shows no switch. Ask and Build by default */
	modes: Schema.optional(Schema.Array(AssistantMode)),
	/**
	 * what it proposes: edits to what's open (Accept, Dismiss), or actions it would take for the reader,
	 * such as posting or setting a reminder (Confirm, Decline). Edits by default
	 */
	proposals: Schema.optional(Schema.Literals(["changes", "actions"])),
	/** what an empty panel says, in place of the mode's own words */
	empty: Schema.optional(Schema.Struct({ title: Schema.String, hint: Schema.String })),
})
export type AssistantPanelProps = typeof AssistantPanelProps.Type

const Pending = /* @__PURE__ */ Schema.Struct({ request: Schema.String, change: Schema.NullOr(Schema.String), action: Schema.Literals(["accept", "undo", "dismiss", "all"]) })

export const AssistantPanelModel = /* @__PURE__ */ Schema.Struct({
	nonce: Schema.String,
	sequence: Schema.Number,
	requests: Schema.Array(Pending),
})
export type AssistantPanelModel = typeof AssistantPanelModel.Type

export const AssistantPanelMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	PickedMode: { mode: Schema.String },
	SentComposer: { text: Schema.String, mentions: Schema.Array(Actor) },
	RequestedStopComposer: {},
	ClickedAccept: { change: Schema.String },
	ClickedUndo: { change: Schema.String },
	ClickedDismiss: { change: Schema.String },
	ClickedAcceptAll: {},
	ClickedTarget: { change: Schema.String },
})

export const AssistantPanelEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	RequestedMode: { mode: AssistantMode },
	RequestedSend: { text: Schema.String, mode: AssistantMode, mentions: Schema.Array(Actor) },
	RequestedStop: {},
	RequestedAccept: { change: Schema.String, request: Schema.String },
	RequestedUndo: { change: Schema.String, request: Schema.String },
	/** turn a proposed change down: it won't be applied */
	RequestedDismiss: { change: Schema.String, request: Schema.String },
	RequestedAcceptAll: { changes: Schema.Array(Schema.String), request: Schema.String },
	/** follow a change's link to what it targets */
	RequestedOpenTarget: { change: Schema.String, target: Schema.String },
})

/** The panel's words for what it proposes: edits are accepted or dismissed, actions confirmed or declined. */
export const proposalWords = (props: Pick<AssistantPanelProps, "proposals">) =>
	props.proposals === "actions"
		? { heading: "To confirm", accept: "Confirm", acceptAll: "Confirm all", dismiss: "Decline", applying: "Doing it…", dismissing: "Declining…", applied: "Done", undone: "Undone", dismissed: "Declined" }
		: { heading: "Proposed changes", accept: "Accept", acceptAll: "Accept all", dismiss: "Dismiss", applying: "Applying…", dismissing: "Dismissing…", applied: "Applied", undone: "Undone", dismissed: "Dismissed" }

/** The modes to switch between; none when there's one. */
export const modeOptions = (props: Pick<AssistantPanelProps, "modes">) => {
	const modes = props.modes ?? ["ask", "build"]
	return modes.length < 2 ? [] : modes.map((mode) => ({ value: mode, label: mode === "ask" ? "Ask" : "Build" }))
}

/** One line on each side: a field's value, shown inline rather than as a file diff. */
export const isValueChange = (before: string, after: string) => !before.trimEnd().includes("\n") && !after.trimEnd().includes("\n")
export const canApply = (props: AssistantPanelProps) => props.can === undefined || props.can.includes("apply")
export const proposed = (props: AssistantPanelProps) => props.changes.filter((c) => c.status === "proposed")
/** Requests the app hasn't answered yet. */
export const inFlight = (model: AssistantPanelModel, props: AssistantPanelProps) =>
	model.requests.filter((r) => {
		const outcome = outcomeFor(props.outcomes, r.request)
		return outcome === undefined || outcome._tag === "Pending"
	})
export const busyWith = (model: AssistantPanelModel, props: AssistantPanelProps, change: string) =>
	inFlight(model, props).some((r) => r.change === change || (r.action === "all" && proposed(props).some((c) => c.id === change)))
/** The latest refusal for a change (or for Accept all), while it's the newest request about it. */
export const refusalFor = (model: AssistantPanelModel, props: AssistantPanelProps, change: string | null) => {
	const latest = [...model.requests].reverse().find((r) => r.change === change)
	const outcome = latest === undefined ? undefined : outcomeFor(props.outcomes, latest.request)
	return outcome?._tag === "Refused" ? outcome.reason : null
}

const AssistantPanelDefinition = /* @__PURE__ */ Component.define({
	name: "AssistantPanel",
	props: AssistantPanelProps,
	model: AssistantPanelModel,
	message: AssistantPanelMessage,
	events: AssistantPanelEvents,
	reads: { locale: localeSource, theme: themeSource },
	restore: (model) => ({ ...model, nonce: makeRequestNonce(), requests: [] }),
})

/** The panel with no view: `Html.component(AssistantPanelLogic)` or `Native.component(AssistantPanelLogic)` draws it. */
export const AssistantPanelLogic = /* @__PURE__ */ AssistantPanelDefinition.logic({
	init: () => ({ nonce: makeRequestNonce(), sequence: 0, requests: [] }),
	update: ($, message) => {
		const { model, props } = $
		const request = `${model.nonce}.${model.sequence}`
		const track = (change: string | null, action: "accept" | "undo" | "dismiss" | "all") =>
			$.evolve({ sequence: model.sequence + 1, requests: (rs) => [...rs.slice(-30), { request, change, action }] })
		switch (message._tag) {
			case "PickedMode":
				return Schema.is(AssistantMode)(message.mode) && message.mode !== props.mode
					? $.emit(AssistantPanelEvents.RequestedMode({ mode: message.mode }))
					: model
			case "SentComposer":
				return $.emit(AssistantPanelEvents.RequestedSend({ text: message.text, mode: props.mode, mentions: message.mentions }))
			case "RequestedStopComposer":
				return props.running === true ? $.emit(AssistantPanelEvents.RequestedStop()) : model
			case "ClickedAccept":
				return !canApply(props) || busyWith(model, props, message.change) || !proposed(props).some((c) => c.id === message.change)
					? model
					: track(message.change, "accept").emit(AssistantPanelEvents.RequestedAccept({ change: message.change, request }))
			case "ClickedUndo":
				return !canApply(props) || busyWith(model, props, message.change) || !props.changes.some((c) => c.id === message.change && c.status === "accepted")
					? model
					: track(message.change, "undo").emit(AssistantPanelEvents.RequestedUndo({ change: message.change, request }))
			case "ClickedDismiss":
				return !canApply(props) || busyWith(model, props, message.change) || !proposed(props).some((c) => c.id === message.change)
					? model
					: track(message.change, "dismiss").emit(AssistantPanelEvents.RequestedDismiss({ change: message.change, request }))
			case "ClickedAcceptAll": {
				const open = proposed(props).filter((c) => !busyWith(model, props, c.id))
				return !canApply(props) || open.length === 0
					? model
					: track(null, "all").emit(AssistantPanelEvents.RequestedAcceptAll({ changes: open.map((c) => c.id), request }))
			}
			case "ClickedTarget": {
				const change = props.changes.find((c) => c.id === message.change)
				return change === undefined ? model : $.emit(AssistantPanelEvents.RequestedOpenTarget({ change: change.id, target: change.target.id }))
			}
		}
	},
})
