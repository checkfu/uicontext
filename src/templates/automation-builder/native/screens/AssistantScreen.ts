import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { AssistantMode } from "../../../../blocks/AssistantPanel.core.ts"
import { accepted, Outcome } from "../../../../domain/Outcome.ts"
import { only } from "../../../../Emit.ts"
import { AssistantPanel } from "../../../../native/AssistantPanel.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { assistant, builder } from "../../domain/Workflow.ts"
import { GetAssistant } from "../../queries/GetAssistant.ts"
import { GetWorkflow } from "../../queries/GetWorkflow.ts"
import { stepRoute, WorkflowRoute } from "../../routes.ts"
import { AnswerAssistant, AskAssistant } from "../../writes.ts"

// A workflow's assistant on a phone: ask about the workflow, or have it propose changes to the steps,
// then accept, undo or turn each one down. A change's link opens the step it changes.

const AssistantMessage = UiSchema.TaggedEnum({
	PickedMode: { mode: AssistantMode },
	Sent: { text: Schema.String },
	Asked: {},
	Answered: { answer: Schema.Literals(["accept", "undo", "dismiss"]), changes: Schema.Array(Schema.String), request: Schema.String },
	Settled: { request: Schema.String },
	OpenedTarget: { target: Schema.String },
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
} as const))

export const AssistantScreen = Native.component({
	name: "AssistantScreen",
	props: Schema.Struct({ id: Schema.String, now: Schema.String }),
	model: Schema.Struct({ mode: AssistantMode, asking: Schema.Boolean, outcomes: Schema.Array(Outcome) }),
	message: AssistantMessage,
	reads: { theme: themeSource },
	queries: {
		workflow: { query: GetWorkflow, args: ({ props }) => ({ id: props.id }) },
		talk: { query: GetAssistant, args: ({ props }) => ({ id: props.id }) },
	},
}).make({
	init: () => ({ mode: "build" as const, asking: false, outcomes: [] }),
	update: {
		PickedMode: ($, { mode }) => $.evolve({ mode }),
		Sent: ($, { text }) =>
			$.evolve({ asking: true }).run(AskAssistant.make({ id: $.props.id, text, mode: $.model.mode, at: $.props.now }).pipe(Command.map(() => AssistantMessage.Asked()), Command.afterRefetch("3 seconds"))),
		Asked: ($) => $.evolve({ asking: false }),
		Answered: ($, { answer, changes, request }) =>
			$.run(AnswerAssistant.make({ id: $.props.id, answer, changes, request }).pipe(Command.map(() => AssistantMessage.Settled({ request })), Command.afterRefetch("3 seconds"))),
		Settled: ($, { request }) => $.evolve({ outcomes: (o) => [...o.slice(-40), accepted(request)] }),
		OpenedTarget: ($, { target }) => $.run(Router.push(WorkflowRoute, stepRoute($.props.id, target)).pipe(Command.asNoop)),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const talk = h.queries.talk
		const title = AsyncResult.isSuccess(h.queries.workflow) ? h.queries.workflow.value.title : undefined
		return h.view.style(s.screen).prop("testID", `assistant-${h.props.id}`).children(AssistantPanel(h, {
			key: "assistant",
			props: {
				agentId: `assistant:${h.props.id}`, agent: assistant, me: builder.id, mode: model.mode, ...(title === undefined ? {} : { context: title }),
				messages: AsyncResult.isSuccess(talk) ? talk.value.messages : [], changes: AsyncResult.isSuccess(talk) ? talk.value.changes : [],
				outcomes: model.outcomes, running: model.asking,
			},
			onEmit: only({
				RequestedMode: ({ mode }) => AssistantMessage.PickedMode({ mode }),
				RequestedSend: ({ text }) => AssistantMessage.Sent({ text }),
				RequestedAccept: ({ change, request }) => AssistantMessage.Answered({ answer: "accept", changes: [change], request }),
				RequestedAcceptAll: ({ changes, request }) => AssistantMessage.Answered({ answer: "accept", changes, request }),
				RequestedDismiss: ({ change, request }) => AssistantMessage.Answered({ answer: "dismiss", changes: [change], request }),
				RequestedUndo: ({ change, request }) => AssistantMessage.Answered({ answer: "undo", changes: [change], request }),
				RequestedOpenTarget: ({ target }) => AssistantMessage.OpenedTarget({ target }),
			}),
		}))
	},
})
