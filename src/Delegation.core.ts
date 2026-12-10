import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { Actor } from "./domain/Actor.ts"
import { Outcome, outcomeFor } from "./domain/Outcome.ts"
import { Can } from "./domain/Permission.ts"
import { isLive, RunStatus } from "./domain/Run.ts"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// The delegation's core: a record (an issue, a ticket, a lead) handed to an agent that works it for
// the person, who stays accountable. It holds the session the agent reports into (its plan, the
// steps it took, what it is doing now, its answer) and the person's three requests: hand it over,
// write to the agent while it works, and stop it. The app owns the session and answers each request
// through `outcome`. It runs on any host: the browser draws it as a panel (./Delegation.ts), native
// as a card with a field a thumb can reach (./native/Delegation.ts).

/** One item of the agent's plan: work to do, started or finished. */
export const DelegationPlanItem = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	status: Schema.Literals(["not-started", "in-progress", "done"]),
})
export type DelegationPlanItem = typeof DelegationPlanItem.Type

/** One thing the agent did (a tool call, a command), or a message the person sent it. */
export const DelegationStep = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** in the past tense once done: "Read the failing test" */
	title: Schema.String,
	status: RunStatus,
	/** a message from the person, shown as theirs rather than as the agent's step */
	fromPerson: Schema.optional(Schema.Boolean),
	/** already formatted: "1.2s" */
	duration: Schema.optional(Schema.String),
	/** for a failed or refused step: what went wrong, in a sentence */
	error: Schema.optional(Schema.String),
})
export type DelegationStep = typeof DelegationStep.Type

/** The agent's session on the record: the latest one, when it was handed over more than once. */
export const DelegationSession = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** queued while it starts, running, waiting on the person, then succeeded, failed or stopped */
	status: RunStatus,
	/** it hasn't reported in a while: the app decides how long that is */
	stale: Schema.optional(Schema.Boolean),
	/** a stop was asked for and the agent hasn't ended yet */
	stopping: Schema.optional(Schema.Boolean),
	/** what it is doing right now, while it runs: "Reading the checkout tests" */
	now: Schema.optional(Schema.String),
	plan: Schema.Array(DelegationPlanItem),
	steps: Schema.Array(DelegationStep),
	/** its final answer once it finished, or why it failed */
	answer: Schema.optional(Schema.String),
})
export type DelegationSession = typeof DelegationSession.Type

export const DelegationProps = /* @__PURE__ */ Schema.Struct({
	/** the record it works on: an issue, a ticket */
	id: Schema.String,
	/** the agent that takes it */
	agent: Actor,
	/** the latest session, or null before it was ever handed over */
	session: Schema.NullOr(DelegationSession),
	/** what the reader may ask for: hand it over, write to the agent, stop it */
	can: Can(["delegate", "prompt", "stop"]),
	/** the button that hands it over again once a session is over; "Delegate again" by default */
	againLabel: Schema.optional(Schema.String),
	/** the app's answers to the requests, by their `request` */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
})
export type DelegationProps = typeof DelegationProps.Type

export const DelegationModel = /* @__PURE__ */ Schema.Struct({
	draft: Schema.String,
	/** requests sent so far, for fresh request ids */
	seq: Schema.Number,
	/** the last request sent, and the message it carried, to hold while it travels and put back if refused */
	sent: Schema.NullOr(Schema.Struct({ request: Schema.String, kind: Schema.Literals(["delegate", "prompt", "stop"]), body: Schema.String })),
})
export type DelegationModel = typeof DelegationModel.Type

export const DelegationMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedDelegate: {},
	ChangedDraft: { draft: Schema.String },
	SubmittedPrompt: {},
	ClickedStop: {},
	/** a refused message goes back into the field */
	ClickedEditAgain: {},
})
export type DelegationMessage = typeof DelegationMessage.Type

export const DelegationEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** hand the record to the agent, or again after its last session ended */
	RequestedDelegate: { request: Schema.String },
	/** a message to the agent while it works: more to go on, or a change of course */
	RequestedPrompt: { request: Schema.String, body: Schema.String },
	RequestedStop: { request: Schema.String },
})
export type DelegationEvents = typeof DelegationEvents.Type

/** The session is still going: the agent may report without anyone acting. */
export const working = (session: DelegationSession | null) => session !== null && isLive(session.status)

/** The request in flight, if the app hasn't answered it yet. */
export const inFlight = (props: DelegationProps, model: DelegationModel) => {
	if (model.sent === null) return null
	const outcome = outcomeFor(props.outcome == null ? [] : [props.outcome], model.sent.request)
	return outcome === undefined || outcome._tag === "Pending" ? model.sent : null
}

/** Why the last request was refused, if it was. */
export const refusal = (props: DelegationProps, model: DelegationModel) => {
	if (model.sent === null) return null
	const outcome = outcomeFor(props.outcome == null ? [] : [props.outcome], model.sent.request)
	return outcome?._tag === "Refused" ? outcome.reason : null
}

/** The label key of the line under the heading: what the session is doing, or what to do. */
export const statusKey = (session: DelegationSession | null) => {
	if (session === null) return "delegation.handItOver" as const
	if (session.stopping === true && working(session)) return "delegation.stopping" as const
	if (session.stale === true && working(session)) return "delegation.stale" as const
	switch (session.status) {
		case "queued": return "delegation.starting" as const
		case "running": return "delegation.working" as const
		case "waiting": return "delegation.waiting" as const
		case "succeeded": return "delegation.finished" as const
		case "stopped": return "delegation.stopped" as const
		case "skipped": return "delegation.stopped" as const
		case "failed": return "delegation.failed" as const
		case "refused": return "delegation.refused" as const
	}
}

const DelegationDefinition = /* @__PURE__ */ Component.define({
	name: "Delegation",
	props: DelegationProps,
	model: DelegationModel,
	message: DelegationMessage,
	events: DelegationEvents,
	reads: { locale: localeSource, theme: themeSource },
})

/**
 * The delegation with no view: hosts finish it with `Html.component(DelegationLogic)` or
 * `Native.component(DelegationLogic)`.
 */
export const DelegationLogic = DelegationDefinition.logic({
	init: () => ({ draft: "", seq: 0, sent: null }),
	update: ($, message) => {
		const { props, model } = $
		const may = (action: "delegate" | "prompt" | "stop") => props.can.includes(action)
		const send = (kind: "delegate" | "prompt" | "stop", body: string, draft: string) => {
			const request = `${props.id}:${kind}:${model.seq + 1}`
			return $.evolve({ seq: model.seq + 1, draft, sent: { request, kind, body } }).emit(
				kind === "delegate"
					? DelegationEvents.RequestedDelegate({ request })
					: kind === "stop"
						? DelegationEvents.RequestedStop({ request })
						: DelegationEvents.RequestedPrompt({ request, body }),
			)
		}
		return DelegationMessage.match(message, {
			// a second press while the first travels does nothing
			ClickedDelegate: () =>
				may("delegate") && !working(props.session) && inFlight(props, model) === null ? send("delegate", "", model.draft) : $.model,
			ChangedDraft: ({ draft }) => $.evolve({ draft }),
			SubmittedPrompt: () => {
				const body = model.draft.trim()
				if (body === "" || !may("prompt") || !working(props.session) || inFlight(props, model) !== null) return $.model
				// the field empties at once; a refusal offers the text back
				return send("prompt", body, "")
			},
			ClickedStop: () =>
				may("stop") && working(props.session) && props.session?.stopping !== true && inFlight(props, model)?.kind !== "stop"
					? send("stop", "", model.draft)
					: $.model,
			ClickedEditAgain: () =>
				model.sent?.kind === "prompt" && refusal(props, model) !== null
					? $.evolve({ draft: model.draft === "" ? model.sent.body : model.draft, sent: null })
					: $.model,
		})
	},
})
