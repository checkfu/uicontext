import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../../agent/Agent.ts"
import { Button } from "../../../../../Button.ts"
import { RunDetail, RunHistory } from "../../../../../Runs.ts"
import { QueryView } from "../../../../../QueryView.ts"
import { EmptyState } from "../../../../../States.ts"
import { SkeletonList } from "../../../../../Skeleton.ts"

import { Switch } from "../../../../../Switch.ts"
import { sx, liveRegion } from "../../../../../Sx.ts"
import { color, font, space, stroke } from "../../../../../tokens.stylex.ts"
import { timeZone } from "../../../../shared/clock.ts"
import { frame, PageBar, FrameIcon } from "../../../../../AppFrame.ts"
import { WorkflowHeader } from "../../../components/WorkflowHeader.ts"
import { assistant, ConnectionsTag, findStep, heldReason, RunsTag, WorkflowsTag } from "../../../domain/Workflow.ts"
import { RunFix } from "../../../components/RunFix.ts"
import { GetAssistant } from "../../../queries/GetAssistant.ts"
import { GetRun } from "../../../queries/GetRun.ts"
import { GetWorkflow } from "../../../queries/GetWorkflow.ts"
import { ListRuns } from "../../../queries/ListRuns.ts"
import { ReloadWorkflows } from "../../../queries/Reload.ts"
import { runRoute, SIDEBAR, stepRoute, workflowHref, WorkflowRoute } from "../../../routes.ts"
import { Workflows, WorkflowsLive } from "../../../services/Workflows.ts"
import { Callout } from "../../../../../Callout.ts"
import { RunPolicy as RunPolicyValue } from "../../../../../domain/RunPolicy.ts"
import { Popover, PopoverTrigger } from "../../../../../Popover.ts"
import { RunPolicy } from "../../../../../RunPolicy.ts"
import { AnswerFix, DiscardHeld, ReplayWithChanges, RunHeld, SetRunPolicy, SetWorkflowOn } from "../../../writes.ts"
import { ListHeld } from "../../../queries/ListHeld.ts"
import { HeldRuns } from "../../../../../HeldRuns.ts"
import { relativeTime } from "../../../../../domain/Time.ts"
import { ReplayInput } from "../../../../../ReplayInput.ts"
import { only } from "../../../../../Emit.ts"
import { localeSource } from "../../../../../Locale.ts"

// `/workflows/:id/runs` and `/workflows/:id/runs/:run`: a workflow's runs, newest first, filtered by
// outcome, with the selected run's steps, inputs and outputs beside them. Replay runs one again with
// the current steps, from the step that failed, from the start or from any step; the new run opens.
// A failed step offers its fix: reconnect the account, or open the step in the editor. When the run
// policy has the assistant watch, a failed run shows its explanation and proposed fix, to accept or
// dismiss. The switch beside the tabs emails the builder when a run fails.

export const RunsPageMessage = UiSchema.TaggedEnum({
	OpenedRun: { id: Schema.String },
	RequestedReplay: { ids: Schema.Array(Schema.String), from: Schema.Literals(["failed", "start"]) },
	RequestedReplayFromStep: { run: Schema.String, step: Schema.String },
	RequestedReplayWith: { run: Schema.String, values: Schema.Record(Schema.String, Schema.String) },
	RequestedFix: { run: Schema.String, step: Schema.String },
	RequestedDeleteRuns: { ids: Schema.Array(Schema.String) },
	ClickedTestWorkflow: {},
	ToggledAlerts: { on: Schema.Boolean },
	ToggledPolicy: { open: Schema.Boolean },
	UpdatedPolicy: { policy: RunPolicyValue },
	ClickedTurnOn: {},
	ClickedWatch: {},
	AnsweredFix: { fix: Schema.String, run: Schema.String, answer: Schema.Literals(["accept", "dismiss"]) },
	SettledFix: { run: Schema.NullOr(Schema.String) },
	RequestedRunHeld: {},
	RequestedDiscardHeld: {},
	CompletedHeld: { opened: Schema.NullOr(Schema.String) },
	SucceededSetPolicy: {},
	SucceededReplayRuns: { run: Schema.NullOr(Schema.String) },
	SucceededDeleteRuns: {},
	SucceededReconnect: {},
	SucceededSetAlerts: {},
	ClickedRetry: {},
})

export class ReplayRuns extends Command.Service<ReplayRuns>()("automation-builder/ReplayRuns", {
	args: { id: Schema.String, runs: Schema.Array(Schema.String), from: Schema.Literals(["failed", "start"]), at: Schema.String },
	success: RunsPageMessage,
	invalidates: () => [RunsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id, runs, from, at }) =>
		workflows.replay(id, runs, from, at).pipe(Effect.orDie, Effect.map((replayed) => RunsPageMessage.SucceededReplayRuns({ run: replayed[0]?.id ?? null })))))
}

export class RunWorkflowTest extends Command.Service<RunWorkflowTest>()("automation-builder/RunWorkflowTest", {
	args: { id: Schema.String, at: Schema.String },
	success: RunsPageMessage,
	invalidates: () => [RunsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id, at }) =>
		workflows.test(id, at).pipe(Effect.orDie, Effect.map((run) => RunsPageMessage.SucceededReplayRuns({ run: run.id })))))
}

export class ReplayFromStep extends Command.Service<ReplayFromStep>()("automation-builder/ReplayFromStep", {
	args: { id: Schema.String, run: Schema.String, step: Schema.String, at: Schema.String },
	success: RunsPageMessage,
	invalidates: () => [RunsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id, run, step, at }) =>
		workflows.replayFromStep(id, run, step, at).pipe(Effect.orDie, Effect.map((replayed) => RunsPageMessage.SucceededReplayRuns({ run: replayed.id })))))
}

export class Reconnect extends Command.Service<Reconnect>()("automation-builder/Reconnect", {
	args: { app: Schema.String, account: Schema.String },
	success: RunsPageMessage,
	invalidates: () => [ConnectionsTag, WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ app, account }) =>
		Effect.as(workflows.connect(app, account), RunsPageMessage.SucceededReconnect())))
}

export class SetAlerts extends Command.Service<SetAlerts>()("automation-builder/SetAlerts", {
	args: { id: Schema.String, on: Schema.Boolean },
	success: RunsPageMessage,
	invalidates: () => [WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id, on }) =>
		workflows.update(id, { alerts: on }).pipe(Effect.orDie, Effect.as(RunsPageMessage.SucceededSetAlerts()))))
}

export class DeleteRuns extends Command.Service<DeleteRuns>()("automation-builder/DeleteRuns", {
	args: { id: Schema.String, runs: Schema.Array(Schema.String) },
	success: RunsPageMessage,
	invalidates: () => [RunsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id, runs }) => Effect.as(workflows.deleteRuns(id, runs), RunsPageMessage.SucceededDeleteRuns())))
}

const stacked = "@container (max-width: 880px)"
const styles = stylex.create({
	policy: { borderWidth: 0, backgroundColor: "transparent", color: color.muted, fontFamily: "inherit", fontSize: font.sm, cursor: "pointer", paddingInline: space.sm,
		textDecoration: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } }, outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` } },
	policyPanel: { inlineSize: 300, padding: space.md },
	paused: { marginInline: { default: space.xl, "@container (max-width: 639px)": space.lg } },
	split: { display: "grid", gridTemplateColumns: { default: "minmax(0, 1fr) minmax(18rem, 26rem)", [stacked]: "minmax(0, 1fr)" },
		flexGrow: 1, minHeight: 0, overflowY: { default: "hidden", [stacked]: "auto" }, overscrollBehavior: "contain" },
	list: { display: "grid", alignContent: "start", minWidth: 0, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", padding: { default: space.xl, "@container (max-width: 639px)": space.lg } },
	detail: { display: "grid", alignContent: "start", gap: space.md, minWidth: 0, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", padding: space.xl,
		borderInlineStartWidth: { default: 1, [stacked]: 0 }, borderInlineStartStyle: "solid", borderInlineStartColor: color.line,
		borderBlockStartWidth: { default: 0, [stacked]: 1 }, borderBlockStartStyle: "solid", borderBlockStartColor: color.line },
	none: { margin: 0, color: color.muted, fontSize: font.sm },
	replayWith: { paddingBlockStart: space.md, borderBlockStartWidth: 1, borderBlockStartStyle: "solid", borderBlockStartColor: color.line },
	loading: { padding: space.xl },
	label: { display: { default: "inline", "@container (max-width: 639px)": "none" } },
})

const RunsPageProps = Schema.Struct({ id: Schema.String, run: Schema.NullOr(Schema.String), now: Schema.String })
type RunsPageProps = typeof RunsPageProps.Type
const RunsPageModel = Schema.Struct({ busy: Schema.Boolean, reconnected: Schema.Boolean, policy: Schema.Boolean })

const RunsPageAgent = Agent.contract({
	component: "RunsPage",
	message: RunsPageMessage,
	id: (props: RunsPageProps) => `runs-page:${props.id}`,
	label: (_model: typeof RunsPageModel.Type, props) => `Runs of ${props.id}`,
	snapshot: {
		schema: Schema.Struct({ workflow: Schema.String, run: Schema.NullOr(Schema.String) }),
		from: (_model, props) => ({ workflow: props.id, run: props.run }),
	},
	actions: {
		OpenedRun: { description: "Open a run by its id to see its steps" },
		RequestedReplay: { description: "Run these again with the current steps, from the failed step or from the start" },
		RequestedReplayFromStep: { description: "Run a run again from one of its steps, by run and step id" },
		RequestedReplayWith: { description: "Run a run again from the start with its trigger's data changed: every field's value, by output path" },
		RequestedFix: { description: "Open the fix for a failed step: reconnect its account, or open it in the editor" },
		ClickedTestWorkflow: { description: "Run the workflow as a test" },
		ToggledAlerts: { description: "Email the builder when a run fails, or stop" },
		UpdatedPolicy: { description: "Keep a new run policy: retries (0 to 3), pauseAfter (failed runs in a row, or null), budget per run (or null)" },
		ClickedTurnOn: { description: "Turn the workflow back on after its run policy turned it off" },
		ClickedWatch: { description: "Have the assistant explain each failed run and propose a fix" },
		AnsweredFix: { description: "Accept or dismiss the assistant's fix for a failed run, by fix and run id" },
		RequestedRunHeld: { description: "Run every event the workflow held while it was off, oldest first" },
		RequestedDiscardHeld: { description: "Drop the events the workflow held while it was off; they won't run" },
	},
})

const open = (id: string, run: string) => Router.push(WorkflowRoute, runRoute(id, run)).pipe(Command.asNoop)

export const RunsPageNoDeps = Html.component({
	name: "RunsPage",
	props: RunsPageProps,
	model: RunsPageModel,
	message: RunsPageMessage,
	reads: { locale: localeSource },
	queries: {
		workflow: { query: GetWorkflow, args: ({ props }) => ({ id: props.id }) },
		runs: { query: ListRuns, args: ({ props }) => ({ id: props.id }) },
		held: { query: ListHeld, args: ({ props }) => ({ id: props.id }) },
		assistant: { query: GetAssistant, args: ({ props }) => ({ id: props.id }) },
		run: { query: GetRun, args: ({ props, queries }) => {
			const run = props.run ?? (AsyncResult.isSuccess(queries.runs) ? queries.runs.value[0]?.id : undefined)
			return run === undefined ? undefined : { id: props.id, run }
		} },
	},
	restore: () => ({ busy: false, reconnected: false, policy: false }),
}).make({
	init: () => ({ busy: false, reconnected: false, policy: false }),
	subscriptions: ($) => [RunsPageAgent($)],
	update: {
		OpenedRun: ($, { id }) => $.run(open($.props.id, id)),
		RequestedReplay: ($, { ids, from }) => $.evolve({ busy: true }).run(ReplayRuns.make({ id: $.props.id, runs: ids, from, at: $.props.now }).pipe(Command.afterRefetch("3 seconds"))),
		RequestedReplayFromStep: ($, { run, step }) =>
			$.evolve({ busy: true }).run(ReplayFromStep.make({ id: $.props.id, run, step, at: $.props.now }).pipe(Command.afterRefetch("3 seconds"))),
		RequestedReplayWith: ($, { run, values }) => ($.model.busy ? $.model : $.evolve({ busy: true }).run(ReplayWithChanges.make({ id: $.props.id, run, values, at: $.props.now }).pipe(
			Command.match({ onSuccess: (replayed) => RunsPageMessage.SucceededReplayRuns({ run: replayed.id }), onFailure: () => RunsPageMessage.SucceededReplayRuns({ run: null }) }),
			Command.afterRefetch("3 seconds"),
		))),
		RequestedFix: ($, { run, step }) => {
			// an expired account is fixed here; anything else is fixed in the step's setup
			const record = AsyncResult.isSuccess($.queries.run) ? $.queries.run.value : null
			const workflowSteps = AsyncResult.isSuccess($.queries.workflow) ? $.queries.workflow.value.steps : []
			const found = findStep(workflowSteps, step)
			const failed = record?.run.id === run ? record.steps.find((s) => s.id === step) : undefined
			return found !== undefined && found.account !== null && failed?.fix?.label.startsWith("Reconnect") === true
				? $.evolve({ reconnected: false }).run(Reconnect.make({ app: found.app, account: found.account }).pipe(Command.afterRefetch("3 seconds")))
				: $.run(Router.push(WorkflowRoute, stepRoute($.props.id, step)).pipe(Command.asNoop))
		},
		SucceededReconnect: ($) => $.evolve({ reconnected: true }),
		ToggledAlerts: ($, { on }) => $.run(SetAlerts.make({ id: $.props.id, on }).pipe(Command.afterRefetch("3 seconds"))),
		SucceededSetAlerts: ($) => $.model,
		ToggledPolicy: ($, { open }) => $.evolve({ policy: open }),
		UpdatedPolicy: ($, { policy }) => $.run(SetRunPolicy.make({ id: $.props.id, policy }).pipe(
			Command.match({ onSuccess: () => RunsPageMessage.SucceededSetPolicy(), onFailure: () => RunsPageMessage.ClickedRetry() }),
			Command.afterRefetch("3 seconds"),
		)),
		SucceededSetPolicy: ($) => $.model,
		ClickedTurnOn: ($) => $.run(SetWorkflowOn.make({ id: $.props.id, on: true }).pipe(
			Command.match({ onSuccess: () => RunsPageMessage.SucceededSetPolicy(), onFailure: () => RunsPageMessage.ClickedRetry() }),
			Command.afterRefetch("3 seconds"),
		)),
		ClickedWatch: ($) => {
			const policy = AsyncResult.isSuccess($.queries.workflow) ? $.queries.workflow.value.policy : null
			return policy === null || policy.watch === true ? $.model : $.run(SetRunPolicy.make({ id: $.props.id, policy: { ...policy, watch: true } }).pipe(
				Command.match({ onSuccess: () => RunsPageMessage.SucceededSetPolicy(), onFailure: () => RunsPageMessage.ClickedRetry() }),
			))
		},
		AnsweredFix: ($, { fix, run, answer }) => ($.model.busy ? $.model : $.evolve({ busy: true }).run(AnswerFix.make({ id: $.props.id, fix, answer, run, at: $.props.now }).pipe(
			Command.match({ onSuccess: (answered) => RunsPageMessage.SettledFix({ run: answered.run }), onFailure: () => RunsPageMessage.SettledFix({ run: null }) }),
		))),
		SettledFix: ($, { run }) => (run === null ? $.evolve({ busy: false }) : $.evolve({ busy: false }).run(open($.props.id, run))),
		RequestedRunHeld: ($) => ($.model.busy ? $.model : $.evolve({ busy: true }).run(RunHeld.make({ id: $.props.id, at: $.props.now }).pipe(
			Command.match({ onSuccess: (runs) => RunsPageMessage.CompletedHeld({ opened: runs.at(-1)?.id ?? null }), onFailure: () => RunsPageMessage.CompletedHeld({ opened: null }) }),
			Command.afterRefetch("3 seconds"),
		))),
		RequestedDiscardHeld: ($) => ($.model.busy ? $.model : $.evolve({ busy: true }).run(DiscardHeld.make({ id: $.props.id }).pipe(
			Command.match({ onSuccess: () => RunsPageMessage.CompletedHeld({ opened: null }), onFailure: () => RunsPageMessage.CompletedHeld({ opened: null }) }),
			Command.afterRefetch("3 seconds"),
		))),
		CompletedHeld: ($, { opened }) => (opened === null ? $.evolve({ busy: false }) : $.evolve({ busy: false }).run(open($.props.id, opened))),
		RequestedDeleteRuns: ($, { ids }) => $.run(DeleteRuns.make({ id: $.props.id, runs: ids }).pipe(Command.afterRefetch("3 seconds"))),
		ClickedTestWorkflow: ($) => ($.model.busy ? $.model : $.evolve({ busy: true }).run(RunWorkflowTest.make({ id: $.props.id, at: $.props.now }).pipe(Command.afterRefetch("3 seconds")))),
		SucceededReplayRuns: ($, { run }) => (run === null ? $.evolve({ busy: false }) : $.evolve({ busy: false }).run(open($.props.id, run))),
		ClickedRetry: ($) => $.run(ReloadWorkflows.make()),
		SucceededDeleteRuns: ($) => ($.props.run !== null ? $.run(Router.push(WorkflowRoute, WorkflowRoute.Runs({ params: { id: $.props.id } })).pipe(Command.asNoop)) : $.model),
	},
	view: (h, { busy, reconnected, policy }) => {
		const home = WorkflowRoute.print(WorkflowRoute.Workflows())
		const workflow = h.queries.workflow
		const runs = AsyncResult.getOrElse(h.queries.runs, () => [])
		const held = AsyncResult.getOrElse(h.queries.held, () => [])
		const selected = h.queries.run
		if (AsyncResult.isFailure(workflow) && Option.exists(AsyncResult.error(workflow), (e) => e._tag === "WorkflowNotFound")) {
			return h.div.attrs(sx(frame.page)).children(
				PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Workflows", href: home }, { label: "Not found" }] }),
				EmptyState(h, { headingLevel: 2, title: "This workflow doesn’t exist", hint: "It may have been deleted, or the link is mistyped.",
					actions: [h.a.attrs({ href: home }).children("All workflows")] }),
			)
		}
		const title = AsyncResult.isSuccess(workflow) ? workflow.value.title : "Workflow"
		const selectedId = h.props.run ?? runs[0]?.id ?? ""
		const retry = RunsPageMessage.ClickedRetry()
		const policyId = h.id("run-policy")
		const history = (status: "loading" | "ready") => RunHistory(h, { props: { label: "Runs", agentId: `runs:${h.props.id}`, runs, selected: selectedId, selectable: true, status, timeZone }, onEmit: only({
			RequestedOpen: ({ id }) => RunsPageMessage.OpenedRun({ id }),
			RequestedReplay: ({ ids, from }) => RunsPageMessage.RequestedReplay({ ids, from }),
			RequestedDelete: ({ ids }) => RunsPageMessage.RequestedDeleteRuns({ ids }),
		}) })
		const fixes = AsyncResult.getOrElse(h.queries.assistant, () => null)?.fixes ?? []
		const none = () => h.p.attrs(sx(styles.none)).children(h.props.run === null ? "Pick a run to see its steps." : "This run isn’t in the history any more.")
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR,
				trail: [{ label: "Workflows", href: home }, { label: title, href: workflowHref(h.props.id) }, { label: "Run history" }],
				actions: [Button(h, { tone: "primary", size: "sm" }).attrs({ "aria-label": "Test workflow", disabled: busy ? "" : undefined })
					.on("click", RunsPageMessage.ClickedTestWorkflow()).children(FrameIcon(h, "pulse"), h.span.attrs(sx(styles.label)).children(busy ? "Running…" : "Test workflow"))],
			}),
			QueryView(h, workflow, {
				label: "Loading runs",
				fill: true,
				loading: () => h.div.attrs(sx(styles.loading)).children(SkeletonList(h, { label: "Loading runs", shape: "rows", count: 5 })),
				copy: { Unreachable: "Couldn’t load this workflow." },
				retry,
				ready: (found) => [
					WorkflowHeader(h, {
						id: h.props.id, title, description: found.description, status: found.status, tab: "runs", runs: runs.length,
						live: found.live, changed: found.changed,
						aside: [
							Switch(h, { checked: found.alerts, size: "sm", label: "Email me when a run fails", onToggle: (on) => RunsPageMessage.ToggledAlerts({ on }) }),
							PopoverTrigger(h, { target: policyId, style: styles.policy }).attrs({ "aria-haspopup": "dialog", "aria-expanded": `${policy}` }).children("When runs fail"),
							Popover(h, {
								id: policyId, open: policy, side: "bottom", align: "end", label: "When runs fail",
								onOpenChange: (open) => RunsPageMessage.ToggledPolicy({ open }),
								children: h.div.attrs(sx(styles.policyPanel)).children(RunPolicy(h, {
									props: { label: `${title}’s runs`, policy: found.policy, assistant: assistant.name },
									onEmit: only({ RequestedPolicy: ({ policy: next }) => RunsPageMessage.UpdatedPolicy({ policy: next }) }),
								})),
							}),
						],
					}),
					found.paused !== null &&
						Callout(h, { tone: "warning", style: styles.paused }, h.span.children(found.paused, " ",
							Button(h, { size: "sm" }).on("click", RunsPageMessage.ClickedTurnOn()).children("Turn on"))),
					held.length > 0 && h.div.attrs(sx(styles.paused)).children(HeldRuns(h, {
						key: "held",
						props: { count: held.length, reason: heldReason(held), oldest: relativeTime(held[0]!.at, h.props.now), busy },
						onEmit: only({ RequestedRun: () => RunsPageMessage.RequestedRunHeld(), RequestedDiscard: () => RunsPageMessage.RequestedDiscardHeld() }),
					})),
					h.div.attrs({ ...sx(liveRegion.quiet), role: "status" }).children(reconnected ? Callout(h, { tone: "success" }, "Reconnected. Replay the run to try the step again.") : null),
					h.div.attrs(sx(styles.split)).children(
						h.div.attrs(sx(styles.list)).children(QueryView(h, h.queries.runs, {
							label: "Loading runs",
							fill: true,
							loading: () => history("loading"),
							isEmpty: (list) => list.length === 0,
							empty: () => EmptyState(h, { title: "No runs yet", hint: "Test the workflow to see each step’s output here.",
								actions: [Button(h, { size: "sm" }).on("click", RunsPageMessage.ClickedTestWorkflow()).children("Test workflow")] }),
							copy: { Unreachable: "Couldn’t load runs." },
							retry,
							ready: () => history("ready"),
						})),
						h.aside.attrs({ "aria-label": "Run detail", ...sx(styles.detail) }).children(QueryView(h, selected, {
							label: "Loading run",
							fill: true,
							loading: () => (runs.length === 0 ? none() : SkeletonList(h, { label: "Loading run", shape: "text", count: 5 })),
							copy: { Unreachable: "Couldn’t load this run." },
							retry,
							ready: (record) => record === null ? none() : [
								RunFix(h, {
									run: record.run, fixes, steps: found.steps, watching: found.policy.watch === true,
									onAnswer: (fix, answer) => RunsPageMessage.AnsweredFix({ fix, run: record.run.id, answer }),
									onWatch: RunsPageMessage.ClickedWatch(),
								}),
								RunDetail(h, { key: record.run.id, props: { run: record.run, steps: record.steps, timeZone }, onEmit: only({
									RequestedReplay: ({ ids, from }) => RunsPageMessage.RequestedReplay({ ids, from }),
									RequestedReplayFromStep: ({ id, step }) => RunsPageMessage.RequestedReplayFromStep({ run: id, step }),
									RequestedFix: ({ id, step }) => RunsPageMessage.RequestedFix({ run: id, step }),
								}) }),
								record.input.length > 0 && h.div.key(`with-${record.run.id}`).attrs(sx(styles.replayWith)).children(ReplayInput(h, {
									key: `replay-${record.run.id}`,
									props: { label: `Replay ${record.run.title} with changes`, fields: record.input, busy },
									onEmit: only({ RequestedReplay: ({ values }) => RunsPageMessage.RequestedReplayWith({ run: record.run.id, values }) }),
								})),
							],
						})),
					),
				],
			}),
		)
	},
})

export const RunsPage = RunsPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(GetWorkflow.layer, GetAssistant.layer, AnswerFix.layer, ListRuns.layer, ListHeld.layer, RunHeld.layer, DiscardHeld.layer, GetRun.layer, ReplayRuns.layer, ReplayFromStep.layer, Reconnect.layer, SetAlerts.layer, SetRunPolicy.layer, SetWorkflowOn.layer, ReplayWithChanges.layer, RunWorkflowTest.layer, DeleteRuns.layer)
		.pipe(Layer.provide(WorkflowsLive)),
))
