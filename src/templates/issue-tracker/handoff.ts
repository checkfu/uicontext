import { Command, Component, Subscription, UiSchema } from "effect/ui"
import { Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import { working } from "../../Delegation.core.ts"
import { HandoffAsk } from "../../domain/Handoff.ts"
import { accepted, Outcome, pending, refused } from "../../domain/Outcome.ts"
import { localeSource } from "../../locale/key.ts"
import { themeSource } from "../../theme/key.ts"
import { ChangeHandoff, GetHandoff, GetHandoffOptions, RefreshHandoff } from "./queries/Handoff.ts"

// Handing an issue to an agent in another app, the same in the browser (components/HandoffPanel.ts)
// and on a phone (native/HandoffPanel.ts): before it's handed, or when it's handed again, the kit's
// Handoff picks the agent and where it works; after, the kit's Delegation follows what that agent
// reports, takes more for it, and stops it. A coding agent's pull request links back to the issue.

export const HandoffPanelMessage = UiSchema.TaggedEnum({
	RequestedHand: { request: Schema.String, ask: HandoffAsk },
	RequestedChange: { request: Schema.String, change: Schema.Literals(["Prompt", "Stop"]), body: Schema.String },
	PressedAgain: {},
	PressedCancel: {},
	Answered: { request: Schema.String, reason: Schema.NullOr(Schema.String) },
	Ticked: {},
})
export type HandoffPanelMessage = typeof HandoffPanelMessage.Type

const HandoffPanelDefinition = Component.define({
	name: "TrackerHandoff",
	props: Schema.Struct({ issue: Schema.String }),
	model: Schema.Struct({
		outcome: Schema.NullOr(Outcome),
		/** handing it again: the form shows over the last hand-off */
		again: Schema.Boolean,
	}),
	message: HandoffPanelMessage,
	reads: { locale: localeSource, theme: themeSource },
	queries: {
		options: { query: GetHandoffOptions, args: () => ({}) },
		work: { query: GetHandoff, args: ({ props }) => ({ id: props.issue }) },
	},
})

const reasonOf = (error: { readonly _tag: string; readonly reason?: string }) =>
	error._tag === "IssueRefused" && error.reason !== undefined ? error.reason : "This issue no longer exists."

export const HandoffPanelLogic = HandoffPanelDefinition.logic({
	init: () => ({ outcome: null, again: false }),
	subscriptions: ({ props, queries }) => [
		// the other app reports as its agent works: read the hand-off every couple of seconds until it ends
		working(AsyncResult.getOrElse(queries.work, () => null)?.session ?? null) && Subscription.make("TrackerHandoff/poll", props.issue, () =>
			Stream.tick("2 seconds").pipe(Stream.drop(1), Stream.map(() => HandoffPanelMessage.Ticked()))),
	],
	update: ($, message) => {
		const answer = (request: string) => Command.match({
			onSuccess: () => HandoffPanelMessage.Answered({ request, reason: null }),
			onFailure: (error: { readonly _tag: string; readonly reason?: string }) => HandoffPanelMessage.Answered({ request, reason: reasonOf(error) }),
		})
		switch (message._tag) {
			case "RequestedHand":
				return $.evolve({ outcome: pending(message.request) })
					.run(ChangeHandoff.make({ issue: $.props.issue, change: { _tag: "Hand", ask: message.ask } }).pipe(answer(message.request)))
			case "RequestedChange":
				return $.evolve({ outcome: pending(message.request) })
					.run(ChangeHandoff.make({ issue: $.props.issue, change: message.change === "Prompt" ? { _tag: "Prompt", body: message.body } : { _tag: "Stop" } }).pipe(answer(message.request)))
			case "PressedAgain": return $.evolve({ again: true, outcome: null })
			case "PressedCancel": return $.evolve({ again: false, outcome: null })
			case "Answered":
				return message.reason === null
					? $.evolve({ outcome: accepted(message.request), again: message.request.startsWith("hand:") ? false : $.model.again })
					: $.evolve({ outcome: refused(message.request, message.reason) })
			case "Ticked": return $.run(RefreshHandoff.make({ id: $.props.issue }))
		}
	},
})
