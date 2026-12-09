import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { blankDraft, draftOf, WorkflowDraft } from "../../../../domain/ChatWorkflow.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { WorkflowEditor } from "../../../../native/WorkflowEditor.ts"
import { workflowApps } from "../../domain/WorkflowDesign.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ReloadChat } from "../../queries/ReloadChat.ts"
import { DesignWorkflow, GetWorkflows, SaveWorkflow } from "../../queries/Workflows.ts"
import { Loaded } from "../Loaded.ts"
import { conversationTitle } from "./ConversationScreen.ts"

// Building a workflow on a phone: the same builder as the browser's /workflows/:id, on a screen of its
// own so its pickers can open sheets. Saving goes back to the list.

export const WorkflowScreenMessage = UiSchema.TaggedEnum({
	RequestedSave: { draft: WorkflowDraft, publish: Schema.Boolean },
	Saved: {},
	RequestedDesign: { description: Schema.String },
	Designed: { draft: WorkflowDraft },
	Refused: { reason: Schema.String },
	RequestedCancel: {},
	PressedRetry: {},
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { padding: t.space.lg, paddingBottom: t.space.xxl },
} as const))

const back = Router.Back.make().pipe(Command.asNoop)

export const WorkflowScreen = Native.component({
	name: "WorkflowScreen",
	props: Schema.Struct({ id: Schema.String }),
	model: Schema.Struct({
		busy: Schema.Boolean,
		designing: Schema.Boolean,
		problem: Schema.NullOr(Schema.String),
		asked: Schema.String,
		design: Schema.NullOr(Schema.Struct({ version: Schema.Number, draft: WorkflowDraft, description: Schema.String })),
	}),
	message: WorkflowScreenMessage,
	reads: { theme: themeSource },
	queries: {
		flows: { query: GetWorkflows, args: () => ({}) },
		workspace: { query: GetWorkspace, args: () => ({}) },
	},
}).make({
	init: () => ({ busy: false, designing: false, problem: null, design: null, asked: "" }),
	update: {
		RequestedSave: ($, { draft, publish }) => $.model.busy ? $.model : $.evolve({ busy: true, problem: null }).run(SaveWorkflow.make({ draft, publish }).pipe(Command.match({
			onSuccess: () => WorkflowScreenMessage.Saved(),
			onFailure: ({ reason }) => WorkflowScreenMessage.Refused({ reason }),
		}))),
		Saved: ($) => $.evolve({ busy: false }).run(back),
		RequestedDesign: ($, { description }) => $.evolve({ designing: true, problem: null, asked: description }).run(DesignWorkflow.make({ description }).pipe(Command.match({
			onSuccess: (draft) => WorkflowScreenMessage.Designed({ draft }),
			onFailure: ({ reason }) => WorkflowScreenMessage.Refused({ reason }),
		}))),
		Designed: ($, { draft }) => $.evolve({ designing: false, design: { version: ($.model.design?.version ?? 0) + 1, draft, description: $.model.asked } }),
		Refused: ($, { reason }) => $.evolve({ busy: false, designing: false, problem: reason }),
		RequestedCancel: ($) => $.run(back),
		PressedRetry: ($) => $.run(ReloadChat.make()),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const id = h.props.id
		const conversations = AsyncResult.isSuccess(h.queries.workspace) ? h.queries.workspace.value.conversations : []
		const channels = conversations.filter((c) => (c.kind === "public" || c.kind === "private") && c.archived !== true).map((c) => ({ id: c.id, label: conversationTitle(c) }))
		const editor = (draft: WorkflowDraft) => h.scroll.style(s.screen).contentContainerStyle(s.content).keyboardShouldPersistTaps("handled").children(WorkflowEditor(h, {
			key: `workflow:${id}:${model.design?.version ?? 0}`,
			props: { draft: model.design?.draft ?? draft, description: model.design?.description ?? "", channels, apps: workflowApps, busy: model.busy, designing: model.designing, problem: model.problem },
			onEmit: {
				RequestedSave: ({ draft: d, publish }) => WorkflowScreenMessage.RequestedSave({ draft: d, publish }),
				RequestedDesign: ({ description }) => WorkflowScreenMessage.RequestedDesign({ description }),
				RequestedCancel: () => WorkflowScreenMessage.RequestedCancel(),
			},
		}))
		if (id === "new") return h.view.style(s.screen).prop("testID", "workflow").children(editor(blankDraft()))
		return h.view.style(s.screen).prop("testID", "workflow").children(Loaded(h, h.queries.flows, {
			label: "Loading the workflow",
			failed: "Couldn't load the workflow.",
			retry: WorkflowScreenMessage.PressedRetry(),
			ready: (flows) => {
				const found = flows.find((w) => w.id === id)
				return found === undefined
					? EmptyState(h, { title: "That workflow is gone", hint: "It may have been deleted." })
					: editor(draftOf(found))
			},
		}))
	},
})
