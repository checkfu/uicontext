import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { type ChatWorkflow, isRunLive, stageLabel, stageTone, stepLine, triggerLine, type WorkflowRun } from "../../../../domain/ChatWorkflow.ts"
import { localeSource } from "../../../../locale/key.ts"
import { localeRead } from "../../../../locale/labels.ts"
import { Button } from "../../../../native/Button.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { StatusBadge } from "../../../../native/StatusBadge.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { whenLabel, whenPhrase } from "../../domain/Schedule.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ReloadChat } from "../../queries/ReloadChat.ts"
import { CancelWorkflowRun, GetWorkflowRuns, GetWorkflows, SetWorkflowStage } from "../../queries/Workflows.ts"
import { TeamChatRoute } from "../../routes.ts"
import { Loaded } from "../Loaded.ts"
import { conversationTitle } from "./ConversationScreen.ts"
import { formatCount } from "../../../../domain/Format.ts"

// Workflows on a phone: one card each, with what starts it, its steps, Publish or Pause, and its last
// runs; a run that's waiting can be canceled. New workflow and Edit open the builder. The same list as
// the browser's /workflows.

export const WorkflowsScreenMessage = UiSchema.TaggedEnum({
	PressedStage: { id: Schema.String, stage: Schema.Literals(["published", "paused"]) },
	PressedCancelRun: { run: Schema.String },
	Settled: { problem: Schema.NullOr(Schema.String) },
	PressedRetry: {},
	/** build a workflow: null for a new one */
	PressedEdit: { id: Schema.NullOr(Schema.String) },
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	list: { padding: t.space.lg, gap: t.space.lg },
	card: { gap: t.space.sm, padding: t.space.lg, borderRadius: t.corner.card, borderCurve: "continuous", borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	top: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	name: { ...t.type.body, flex: 1, color: t.color.fg, fontWeight: t.weight.semibold },
	meta: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	step: { ...t.type.body, color: t.color.fg },
	runs: { gap: t.space.sm, paddingTop: t.space.sm, borderTopWidth: t.stroke.hairline, borderTopColor: t.color.line },
	run: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	runText: { ...t.type.meta, flex: 1, color: t.color.muted },
	error: { ...t.type.meta, color: t.color.danger, paddingHorizontal: t.space.lg, paddingTop: t.space.md },
	buttons: { flexDirection: "row", gap: t.space.sm },
	half: { flex: 1 },
} as const))

export const WorkflowsScreen = Native.component({
	name: "WorkflowsScreen",
	props: Schema.Struct({ now: Schema.String }),
	model: Schema.Struct({ error: Schema.NullOr(Schema.String) }),
	message: WorkflowsScreenMessage,
	reads: { theme: themeSource, locale: localeSource },
	queries: {
		flows: { query: GetWorkflows, args: () => ({}) },
		runs: { query: GetWorkflowRuns, args: () => ({}) },
		workspace: { query: GetWorkspace, args: () => ({}) },
	},
}).make({
	init: () => ({ error: null }),
	update: {
		PressedStage: ($, { id, stage }) => $.evolve({ error: null }).run(SetWorkflowStage.make({ id, stage }).pipe(Command.match({
			onSuccess: () => WorkflowsScreenMessage.Settled({ problem: null }),
			onFailure: ({ reason }) => WorkflowsScreenMessage.Settled({ problem: reason }),
		}))),
		PressedCancelRun: ($, { run }) => $.evolve({ error: null }).run(CancelWorkflowRun.make({ run, at: $.props.now }).pipe(Command.match({
			onSuccess: () => WorkflowsScreenMessage.Settled({ problem: null }),
			onFailure: ({ reason }) => WorkflowsScreenMessage.Settled({ problem: reason }),
		}))),
		Settled: ($, { problem }) => $.evolve({ error: problem }),
		PressedRetry: ($) => $.run(ReloadChat.make()),
		PressedEdit: ($, { id }) => $.run(Router.push(TeamChatRoute, TeamChatRoute.Workflow({ params: { id: id ?? "new" } })).pipe(Command.asNoop)),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const locale = localeRead(h)?.locale
		const conversations = AsyncResult.isSuccess(h.queries.workspace) ? h.queries.workspace.value.conversations : []
		const where = (id: string) => {
			const found = conversations.find((c) => c.id === id)
			return found === undefined ? id : conversationTitle(found)
		}
		const runs = AsyncResult.getOrElse(h.queries.runs, () => [])
		const runRow = (run: WorkflowRun) => h.view.key(run.id).style(s.run).children(
			StatusBadge(h, { tone: stageTone(run.stage), label: stageLabel[run.stage] }),
			h.text.style(s.runText).prop("numberOfLines", 2).children(`${where(run.conversation)} · ${whenLabel(run.at, h.props.now, locale)}${run.note === "" ? "" : ` · ${run.note}`}`),
			isRunLive(run.stage) && Button(h, { label: "Cancel run", size: "sm", emphasis: "ghost", onPress: WorkflowsScreenMessage.PressedCancelRun({ run: run.id }), testID: `cancel-run-${run.id}` }),
		)
		const card = (w: ChatWorkflow) => {
			const recent = runs.filter((r) => r.workflow === w.id).slice(0, 3)
			const starts = `${triggerLine(w, where)}${w.stage === "published" && w.nextAt != null ? `, next ${whenPhrase(w.nextAt, h.props.now, locale)}` : ""}`
			return h.view.key(w.id).style(s.card).prop("testID", `workflow-${w.id}`).children(
				h.view.style(s.top).children(
					h.text.style(s.name).prop("role", "heading").prop("numberOfLines", 2).children(w.name),
					StatusBadge(h, { tone: stageTone(w.stage), label: stageLabel[w.stage] }),
				),
				h.text.style(s.meta).children(starts),
				...w.steps.map((step, i) => h.text.key(String(i)).style(s.step).children(`${i + 1}. ${stepLine(step, where)}`)),
				h.text.style(s.meta).children(w.runs === 0 ? `${w.ownerName} · Hasn’t run yet` : `${w.ownerName} · ${formatCount(w.runs, "run")}`),
				recent.length > 0 && h.view.style(s.runs).children(...recent.map(runRow)),
				h.view.style(s.buttons).children(
					h.view.style(s.half).children(Button(h, { label: "Edit", emphasis: "ghost", onPress: WorkflowsScreenMessage.PressedEdit({ id: w.id }), testID: `edit-${w.id}` })),
					h.view.style(s.half).children(w.stage === "published"
						? Button(h, { label: "Pause", emphasis: "outline", onPress: WorkflowsScreenMessage.PressedStage({ id: w.id, stage: "paused" }), testID: `pause-${w.id}` })
						: Button(h, { label: "Publish", emphasis: "outline", onPress: WorkflowsScreenMessage.PressedStage({ id: w.id, stage: "published" }), testID: `publish-${w.id}` })),
				),
			)
		}
		return h.view.style(s.screen).prop("testID", "workflows").children(
			model.error !== null && h.text.style(s.error).prop("role", "alert").children(model.error),
			Loaded(h, h.queries.flows, {
				label: "Loading workflows",
				failed: "Couldn't load workflows.",
				retry: WorkflowsScreenMessage.PressedRetry(),
				ready: (flows) => flows.length === 0
					? h.view.style(s.screen).children(
						EmptyState(h, { title: "No workflows yet", hint: "A workflow posts, asks and acts for you." }),
						h.view.style(s.list).children(Button(h, { label: "New workflow", tone: "primary", onPress: WorkflowsScreenMessage.PressedEdit({ id: null }), testID: "new-workflow" })),
					)
					: h.scroll.contentContainerStyle(s.list).children(
						Button(h, { label: "New workflow", tone: "primary", onPress: WorkflowsScreenMessage.PressedEdit({ id: null }), testID: "new-workflow" }),
						...flows.map(card),
					),
			}),
		)
	},
})
