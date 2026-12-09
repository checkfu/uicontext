import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { sx } from "../../../../Sx.ts"
import { color, font, space, weight } from "../../../../tokens.stylex.ts"
import { blankDraft, draftOf, WorkflowDraft } from "../../../../domain/ChatWorkflow.ts"
import { WorkflowEditor } from "../../../../WorkflowEditor.ts"
import { Conversation, conversationLabel } from "../../domain/Chat.ts"
import { workflowApps } from "../../domain/WorkflowDesign.ts"
import { DesignWorkflow, GetWorkflows, SaveWorkflow } from "../../queries/Workflows.ts"
import { ReloadChat } from "../../queries/ReloadChat.ts"
import { TeamChatRoute, workflowsHref } from "../../routes.ts"
import { ChatLive } from "../../services/Chat.ts"

// `/workflows/:id`: building one workflow, `new` for a new one. A sentence can draft it with AI;
// saving goes back to the list, where it shows on or as a draft.

export const WorkflowPageMessage = UiSchema.TaggedEnum({
	RequestedSave: { draft: WorkflowDraft, publish: Schema.Boolean },
	Saved: {},
	RequestedDesign: { description: Schema.String },
	Designed: { draft: WorkflowDraft },
	Refused: { reason: Schema.String },
	RequestedCancel: {},
	ClickedRetry: {},
})

const styles = stylex.create({
	page: { containerType: "inline-size", display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", backgroundColor: color.panel },
	inner: { display: "flex", flexDirection: "column", gap: space.md, inlineSize: "100%", maxInlineSize: 760, marginInline: "auto", paddingInline: { default: space.xl, "@container (max-width: 520px)": space.md }, paddingBlock: space.lg },
	back: { alignSelf: "flex-start", color: color.muted, fontSize: font.sm, fontWeight: weight.medium, textDecoration: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } } },
})

export const WorkflowPageNoDeps = Html.component({
	name: "WorkflowPage",
	props: Schema.Struct({ id: Schema.String, conversations: Schema.Array(Conversation) }),
	model: Schema.Struct({
		busy: Schema.Boolean,
		designing: Schema.Boolean,
		problem: Schema.NullOr(Schema.String),
		/** the sentence the AI is drafting from */
		asked: Schema.String,
		/** what the AI drafted, keyed so the editor starts over from it */
		design: Schema.NullOr(Schema.Struct({ version: Schema.Number, draft: WorkflowDraft, description: Schema.String })),
	}),
	message: WorkflowPageMessage,
	queries: { flows: { query: GetWorkflows, args: () => ({}) } },
}).make({
	init: () => ({ busy: false, designing: false, problem: null, design: null, asked: "" }),
	update: {
		RequestedSave: ($, { draft, publish }) => $.model.busy ? $.model : $.evolve({ busy: true, problem: null }).run(SaveWorkflow.make({ draft, publish }).pipe(Command.match({
			onSuccess: () => WorkflowPageMessage.Saved(),
			onFailure: ({ reason }) => WorkflowPageMessage.Refused({ reason }),
		}))),
		Saved: ($) => $.evolve({ busy: false }).run(Router.push(TeamChatRoute, TeamChatRoute.Workflows()).pipe(Command.asNoop)),
		RequestedDesign: ($, { description }) => $.evolve({ designing: true, problem: null, asked: description }).run(DesignWorkflow.make({ description }).pipe(Command.match({
			onSuccess: (draft) => WorkflowPageMessage.Designed({ draft }),
			onFailure: ({ reason }) => WorkflowPageMessage.Refused({ reason }),
		}))),
		Designed: ($, { draft }) => $.evolve({ designing: false, design: { version: ($.model.design?.version ?? 0) + 1, draft, description: $.model.asked } }),
		Refused: ($, { reason }) => $.evolve({ busy: false, designing: false, problem: reason }),
		RequestedCancel: ($) => $.run(Router.push(TeamChatRoute, TeamChatRoute.Workflows()).pipe(Command.asNoop)),
		ClickedRetry: ($) => $.run(ReloadChat.make()),
	},
	view: (h, model) => {
		const id = h.props.id
		const channels = h.props.conversations.filter((c) => (c.kind === "public" || c.kind === "private") && c.archived !== true).map((c) => ({ id: c.id, label: conversationLabel(c) }))
		const found = AsyncResult.getOrElse(h.queries.flows, () => []).find((w) => w.id === id)
		const editor = (draft: WorkflowDraft) => WorkflowEditor(h, {
			key: `workflow:${id}:${model.design?.version ?? 0}`,
			props: { draft: model.design?.draft ?? draft, description: model.design?.description ?? "", channels, apps: workflowApps, busy: model.busy, designing: model.designing, problem: model.problem },
			onEmit: {
				RequestedSave: ({ draft: d, publish }) => WorkflowPageMessage.RequestedSave({ draft: d, publish }),
				RequestedDesign: ({ description }) => WorkflowPageMessage.RequestedDesign({ description }),
				RequestedCancel: () => WorkflowPageMessage.RequestedCancel(),
			},
		})
		return h.div.attrs(sx(styles.page)).children(h.div.attrs(sx(styles.inner)).children(
			h.a.attrs({ href: workflowsHref(), ...sx(styles.back) }).children("← Workflows"),
			id === "new"
				? editor(blankDraft())
				: QueryView(h, h.queries.flows, {
					label: "Loading the workflow",
					loading: () => SkeletonList(h, { label: "Loading the workflow", shape: "rows", count: 4 }),
					isEmpty: () => found === undefined,
					empty: () => EmptyState(h, { headingLevel: 2, title: "That workflow is gone", hint: "It may have been deleted. The list has the rest." }),
					copy: { Unreachable: "Couldn’t load the workflow." },
					retry: WorkflowPageMessage.ClickedRetry(),
					ready: () => editor(found === undefined ? blankDraft() : draftOf(found)),
				}),
		))
	},
})

export const WorkflowPage = WorkflowPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(GetWorkflows.layer, SaveWorkflow.layer, DesignWorkflow.layer).pipe(Layer.provide(ChatLive)),
))
