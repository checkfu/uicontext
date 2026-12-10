import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { agentValue, findAgent, HandoffApp, HandoffAsk, HandoffOffer, handoffProblem } from "./domain/Handoff.ts"
import { Outcome } from "./domain/Outcome.ts"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// The hand-off's core: the agents the person's other apps offer, the one picked, and for a coding
// agent the repository, branch and base it works in, with what to tell it. Hand asks the app; the
// app answers through `outcome`. It runs on any host: the browser draws it as a list of agents over a
// small form (./Handoff.ts), a phone as rows a thumb can reach (./native/Handoff.ts). What the agent
// does once it has the record is the app's session (Delegation shows one).

export { agentValue, findAgent, HandoffAgent, HandoffApp, HandoffAsk, HandoffOffer, handoffProblem } from "./domain/Handoff.ts"

export const HandoffProps = /* @__PURE__ */ Schema.Struct({
	/** the record handed over: an issue, a ticket */
	id: Schema.String,
	/** what each connected app offers */
	offers: Schema.Array(HandoffOffer),
	/** apps the person could connect, named under the list */
	notConnected: Schema.optional(Schema.Array(HandoffApp)),
	/** the repositories a coding agent may work in; empty, the agent chooses */
	repositories: Schema.optional(Schema.Array(Schema.String)),
	/** the app's answer to the last `RequestedHand`, by its request */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
})
export type HandoffProps = typeof HandoffProps.Type

export const HandoffModel = /* @__PURE__ */ Schema.Struct({
	/** the picked agent, as `app/agent` */
	picked: Schema.NullOr(Schema.String),
	repository: Schema.String,
	branch: Schema.String,
	base: Schema.String,
	instructions: Schema.String,
	/** Hand was pressed: problems show from now on */
	tried: Schema.Boolean,
	/** hands asked so far, for request ids */
	sent: Schema.Number,
})
export type HandoffModel = typeof HandoffModel.Type

export const HandoffField = /* @__PURE__ */ Schema.Literals(["repository", "branch", "base", "instructions"])

export const HandoffMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	PickedAgent: { value: Schema.String },
	EditedField: { field: HandoffField, value: Schema.String },
	SubmittedHand: {},
})

export const HandoffEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** hand the record over as asked; settle `request` through `outcome` */
	RequestedHand: { request: Schema.String, ...HandoffAsk.fields },
})

/** The hand is on its way. */
export const handing = (props: HandoffProps) => props.outcome?._tag === "Pending"
/** Why the app refused the last hand, or null. */
export const handRefusal = (props: HandoffProps) => (props.outcome?._tag === "Refused" ? props.outcome.reason : null)
/** Ids for the fields, unique per record. */
export const fieldId = (props: HandoffProps, part: string) => `handoff-${props.id.replaceAll(/[^a-zA-Z0-9_-]/gu, "-")}-${part}`
/** The radio options: one per agent of a connected app that answered. */
export const agentOptions = (props: HandoffProps) =>
	props.offers.flatMap((o) => (o.state === "ok" ? o.agents.map((a) => ({ value: agentValue(o.app.id, a.id), label: `${a.name} · ${o.app.name}`, description: a.goodAt })) : []))
/** The picked agent and its app, once picked. */
export const pickedAgent = (props: HandoffProps, model: HandoffModel) => findAgent(props.offers, model.picked)

const HandoffDefinition = /* @__PURE__ */ Component.define({
	name: "Handoff",
	props: HandoffProps,
	model: HandoffModel,
	message: HandoffMessage,
	events: HandoffEvents,
	reads: { locale: localeSource, theme: themeSource },
})

/** The hand-off with no view: hosts finish it with `Html.component(HandoffLogic)` or `Native.component(HandoffLogic)`. */
export const HandoffLogic = /* @__PURE__ */ HandoffDefinition.logic({
	init: ($) => {
		// one agent offered: it's picked
		const agents = agentOptions($.props)
		return { picked: agents.length === 1 ? agents[0]!.value : null, repository: "", branch: "", base: "", instructions: "", tried: false, sent: 0 }
	},
	update: ($, message) =>
		HandoffMessage.match(message, {
			PickedAgent: ({ value }) => (handing($.props) ? $.model : $.evolve({ picked: value })),
			EditedField: ({ field, value }) => $.evolve({ [field]: value }),
			SubmittedHand: () => {
				if (handing($.props)) return $.model
				const found = pickedAgent($.props, $.model)
				if (found === undefined || handoffProblem($.props.offers, $.model.picked, $.model.instructions) !== null) return $.evolve({ tried: true })
				const coding = found.agent.coding
				const sent = $.model.sent + 1
				return $.evolve({ sent, tried: false }).emit(HandoffEvents.RequestedHand({
					request: `hand:${sent}`,
					app: found.app.id,
					agent: found.agent.id,
					repository: coding ? $.model.repository : "",
					branch: coding ? $.model.branch.trim() : "",
					base: coding ? $.model.base.trim() : "",
					instructions: $.model.instructions.trim(),
				}))
			},
		}),
})
