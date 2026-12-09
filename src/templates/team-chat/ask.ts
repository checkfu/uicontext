import { Command, Component, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import type { AssistantPanelProps } from "../../blocks/AssistantPanel.core.ts"
import { accepted, Outcome, refused } from "../../domain/Outcome.ts"
import { localeSource } from "../../locale/key.ts"
import { themeSource } from "../../theme/key.ts"
import { AnswerAsk, AskAbout, GetAsk } from "./queries/Ask.ts"
import { TeamChatRoute } from "./routes.ts"
import { me, scout } from "./services/seed.ts"

// Asking the assistant beside a conversation, for the browser's side panel and the phone's Ask
// screen: a question goes to the assistant with the thread that's open; what it offers to do (post,
// remind, track) waits for Confirm or Decline, and a confirmed one can be undone. Only the reader
// sees any of it. Hosts draw it with the kit's AssistantPanel.

export const AskMessage = UiSchema.TaggedEnum({
	Sent: { text: Schema.String },
	Answered: { answer: Schema.Literals(["accept", "dismiss", "undo"]), changes: Schema.Array(Schema.String), request: Schema.String },
	Asked: {},
	FailedAsk: { reason: Schema.String },
	Settled: { request: Schema.String },
	Refused: { request: Schema.String, reason: Schema.String },
	OpenedTarget: { target: Schema.String },
})

const AskModel = Schema.Struct({ asking: Schema.Boolean, problem: Schema.NullOr(Schema.String), outcomes: Schema.Array(Outcome) })
type AskModel = typeof AskModel.Type

const AskDefinition = Component.define({
	name: "Ask",
	props: Schema.Struct({
		conversation: Schema.String,
		/** what the header names: "#launch-q3" */
		name: Schema.String,
		/** the thread open beside it, or null */
		parent: Schema.NullOr(Schema.String),
		now: Schema.String,
	}),
	model: AskModel,
	message: AskMessage,
	reads: { locale: localeSource, theme: themeSource },
	queries: { thread: { query: GetAsk, args: ({ props }) => ({ conversation: props.conversation }) } },
})

export const AskLogic = AskDefinition.logic({
	init: () => ({ asking: false, problem: null, outcomes: [] }),
	update: ($, message) =>
		AskMessage.match(message, {
			Sent: ({ text }) =>
				$.evolve({ asking: true, problem: null }).run(AskAbout.make({ conversation: $.props.conversation, parent: $.props.parent, question: text, at: $.props.now }).pipe(
					Command.match({ onSuccess: () => AskMessage.Asked(), onFailure: ({ reason }) => AskMessage.FailedAsk({ reason }) }),
				)),
			Asked: () => $.evolve({ asking: false }),
			FailedAsk: ({ reason }) => $.evolve({ asking: false, problem: reason }),
			Answered: ({ answer, changes, request }) =>
				$.run(AnswerAsk.make({ conversation: $.props.conversation, changes, answer, at: $.props.now }).pipe(
					Command.match({ onSuccess: () => AskMessage.Settled({ request }), onFailure: ({ reason }) => AskMessage.Refused({ request, reason }) }),
				)),
			Settled: ({ request }) => $.evolve({ outcomes: (o) => [...o.slice(-40), accepted(request)] }),
			Refused: ({ request, reason }) => $.evolve({ outcomes: (o) => [...o.slice(-40), refused(request, reason)] }),
			// an offer names where it acts: the conversation, or "conversation/thread"
			OpenedTarget: ({ target }) => {
				const [id, thread] = target.split("/")
				return $.run(Router.push(TeamChatRoute, thread === undefined ? TeamChatRoute.Conversation({ params: { id: id! } }) : TeamChatRoute.Thread({ params: { id: id!, thread } })).pipe(Command.asNoop))
			},
		}),
})

/** The kit panel's props for what's been asked here: questions and answers, and the offers under them. */
export const askPanelProps = (props: { readonly conversation: string; readonly name: string; readonly parent: string | null }, model: AskModel, thread: AsyncResult.AsyncResult<{ readonly messages: AssistantPanelProps["messages"]; readonly changes: AssistantPanelProps["changes"] }, unknown>): AssistantPanelProps => {
	const loaded = AsyncResult.isSuccess(thread) ? thread.value : { messages: [], changes: [] }
	return {
		agentId: `team-chat-ask:${props.conversation}`,
		agent: { id: scout.id, name: scout.name, kind: "agent" },
		title: `Ask ${scout.name}`,
		context: props.parent === null ? `About ${props.name}` : `About this thread in ${props.name}`,
		mode: "ask",
		modes: ["ask"],
		proposals: "actions",
		messages: loaded.messages,
		changes: loaded.changes,
		me: me.id,
		outcomes: model.outcomes,
		running: model.asking,
		disabledReason: AsyncResult.isFailure(thread) ? "Couldn't load this conversation." : null,
		placeholder: `Ask about ${props.name}`,
		empty: {
			title: `Ask about ${props.name}`,
			hint: `${scout.name} reads what you can read here. Ask for a summary or a decision, or to post, remind you or track a follow-up: nothing happens until you confirm.`,
		},
	}
}

export const askEvents = {
	RequestedSend: ({ text }: { readonly text: string }) => AskMessage.Sent({ text }),
	RequestedAccept: ({ change, request }: { readonly change: string; readonly request: string }) => AskMessage.Answered({ answer: "accept", changes: [change], request }),
	RequestedAcceptAll: ({ changes, request }: { readonly changes: ReadonlyArray<string>; readonly request: string }) => AskMessage.Answered({ answer: "accept", changes, request }),
	RequestedDismiss: ({ change, request }: { readonly change: string; readonly request: string }) => AskMessage.Answered({ answer: "dismiss", changes: [change], request }),
	RequestedUndo: ({ change, request }: { readonly change: string; readonly request: string }) => AskMessage.Answered({ answer: "undo", changes: [change], request }),
	RequestedOpenTarget: ({ target }: { readonly target: string }) => AskMessage.OpenedTarget({ target }),
}
