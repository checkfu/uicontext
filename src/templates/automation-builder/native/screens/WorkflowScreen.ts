import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import { Badge } from "../../../../native/Badge.ts"
import { Callout } from "../../../../native/Callout.ts"
import { Button } from "../../../../native/Button.ts"
import { Switch } from "../../../../native/Switch.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { appOf } from "../../domain/Apps.ts"
import { findStep, handlerLabel, handlerOf, numbering, triggerAddressOf, problemOf, type Step, titleOf } from "../../domain/Workflow.ts"
import { GetWorkflow } from "../../queries/GetWorkflow.ts"
import { ListConnections } from "../../queries/ListConnections.ts"
import { ListRuns } from "../../queries/ListRuns.ts"
import { runRoute, stepRoute, WorkflowRoute } from "../../routes.ts"
import { TestWorkflow } from "../commands.ts"
import { Row, RunBadge, runMeta, runWords, styles as shared } from "../parts.ts"
import { ReloadWorkflows } from "../../queries/Reload.ts"
import { ListHeld } from "../../queries/ListHeld.ts"
import { HeldRuns } from "../../../../native/HeldRuns.ts"
import { relativeTime } from "../../../../domain/Time.ts"
import { DiscardHeld, NewTriggerAddress, PublishWorkflow, RunHeld, SetRunPolicy, SetWorkflowOn } from "../../writes.ts"
import { TriggerAddress } from "../../../../native/TriggerAddress.ts"
import { RunPolicy as RunPolicyValue } from "../../../../domain/RunPolicy.ts"
import { RunPolicy } from "../../../../native/RunPolicy.ts"

// One workflow on a phone: whether it's on, a test run, its latest runs, and its steps in the order
// a run meets them, each with its app and anything it still needs. A step opens its setup
// (StepScreen); Publish makes the draft live, or lists the steps that aren't ready.

const WorkflowMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	Toggled: { on: Schema.Boolean },
	SettledToggle: { on: Schema.Boolean },
	FailedToggle: { reason: Schema.String },
	PressedTest: {},
	Tested: { run: Schema.String },
	FailedTest: {},
	PressedRuns: {},
	PressedRun: { run: Schema.String },
	UpdatedPolicy: { policy: RunPolicyValue },
	SettledPolicy: {},
	PressedRunHeld: {},
	PressedDiscardHeld: {},
	SettledHeld: {},
	FailedHeld: {},
	RequestedNewAddress: {},
	FailedPolicy: {},
	PressedStep: { step: Schema.String },
	PressedPublish: {},
	Published: { version: Schema.Number },
	Refused: { problems: Schema.Array(Schema.Struct({ step: Schema.String, text: Schema.String })) },
})

const styles = themed((t) => ({
	head: { padding: t.space.xl, gap: t.space.md, backgroundColor: t.color.panel, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	description: { ...t.type.body, color: t.color.muted },
	step: { flexDirection: "row", gap: t.space.md, paddingVertical: t.space.md, paddingEnd: t.space.xl, backgroundColor: t.color.panel, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	number: { ...t.type.meta, width: 36, color: t.color.muted, fontVariant: ["tabular-nums"], textAlign: "right" },
	stepText: { flex: 1, minWidth: 0, gap: 2 },
	path: { ...t.type.meta, color: t.color.fg, fontWeight: t.weight.semibold, paddingVertical: t.space.sm, paddingEnd: t.space.xl },
	handler: { color: t.color.danger },
	off: { opacity: 0.5 },
	policy: { paddingHorizontal: t.space.xl, paddingBottom: t.space.md },
} as const))

/** Every step and path, depth first, with how deep it sits. */
type Line = { readonly kind: "step"; readonly step: Step; readonly depth: number } | { readonly kind: "path"; readonly id: string; readonly label: string; readonly depth: number; readonly handler: boolean }
const lines = (steps: ReadonlyArray<Step>, depth = 0): ReadonlyArray<Line> =>
	steps.flatMap((step): ReadonlyArray<Line> => [
		{ kind: "step", step, depth },
		...step.paths.flatMap((p): ReadonlyArray<Line> => [
			...(step.kind === "loop" ? [] : [{ kind: "path" as const, id: p.id, label: handlerOf(step) === p ? handlerLabel : p.label, depth: depth + 1, handler: handlerOf(step) === p }]),
			...lines(p.steps, depth + 1),
		]),
	])

export const WorkflowScreen = Native.component({
	name: "WorkflowScreen",
	props: Schema.Struct({ id: Schema.String, now: Schema.String }),
	model: Schema.Struct({ busy: Schema.Boolean, problems: Schema.Array(Schema.Struct({ step: Schema.String, text: Schema.String })) }),
	message: WorkflowMessage,
	reads: { theme: themeSource },
	queries: {
		workflow: { query: GetWorkflow, args: ({ props }) => ({ id: props.id }) },
		runs: { query: ListRuns, args: ({ props }) => ({ id: props.id }) },
		held: { query: ListHeld, args: ({ props }) => ({ id: props.id }) },
		connections: { query: ListConnections, args: () => ({}) },
	},
}).make({
	init: () => ({ busy: false, problems: [] }),
	update: {
		PressedRetry: ($) => $.run(ReloadWorkflows.make()),
		Toggled: ($, { on }) =>
			$.run(SetWorkflowOn.make({ id: $.props.id, on }).pipe(Command.match({
				onSuccess: () => WorkflowMessage.SettledToggle({ on }),
				onFailure: (e) => WorkflowMessage.FailedToggle({ reason: e._tag === "NeverPublished" ? "Publish it first." : "This workflow no longer exists." }),
			}))),
		SettledToggle: ($, { on }) => $.send(ToastProvider, showToast({ id: `on:${$.props.id}:${on}`, title: on ? "Workflow on" : "Workflow off", variant: "success" })),
		FailedToggle: ($, { reason }) => $.send(ToastProvider, showToast({ id: `on-failed:${$.props.id}`, title: "Couldn't change it", description: reason, variant: "danger" })),
		PressedTest: ($) =>
			$.evolve({ busy: true }).run(TestWorkflow.make({ id: $.props.id, at: $.props.now }).pipe(Command.match({
				onSuccess: (run) => WorkflowMessage.Tested({ run: run.id }),
				onFailure: () => WorkflowMessage.FailedTest(),
			}))),
		Tested: ($, { run }) => $.evolve({ busy: false }).run(Router.push(WorkflowRoute, runRoute($.props.id, run)).pipe(Command.asNoop)),
		FailedTest: ($) => $.evolve({ busy: false }).send(ToastProvider, showToast({ id: `test-failed:${$.props.id}`, title: "Couldn't run the test", variant: "danger" })),
		PressedRuns: ($) => $.run(Router.push(WorkflowRoute, WorkflowRoute.Runs({ params: { id: $.props.id } })).pipe(Command.asNoop)),
		PressedRun: ($, { run }) => $.run(Router.push(WorkflowRoute, runRoute($.props.id, run)).pipe(Command.asNoop)),
		UpdatedPolicy: ($, { policy }) =>
			$.run(SetRunPolicy.make({ id: $.props.id, policy }).pipe(Command.match({ onSuccess: () => WorkflowMessage.SettledPolicy(), onFailure: () => WorkflowMessage.FailedPolicy() }))),
		SettledPolicy: ($) => $.model,
		PressedRunHeld: ($) => ($.model.busy ? $.model : $.evolve({ busy: true }).run(RunHeld.make({ id: $.props.id, at: $.props.now }).pipe(Command.match({ onSuccess: () => WorkflowMessage.SettledHeld(), onFailure: () => WorkflowMessage.FailedHeld() })))),
		PressedDiscardHeld: ($) => ($.model.busy ? $.model : $.evolve({ busy: true }).run(DiscardHeld.make({ id: $.props.id }).pipe(Command.match({ onSuccess: () => WorkflowMessage.SettledHeld(), onFailure: () => WorkflowMessage.FailedHeld() })))),
		SettledHeld: ($) => $.evolve({ busy: false }),
		FailedHeld: ($) => $.evolve({ busy: false }).send(ToastProvider, showToast({ id: `held-failed:${$.props.id}`, title: "Couldn't change the held runs", variant: "danger" })),
		RequestedNewAddress: ($) =>
			$.run(NewTriggerAddress.make({ id: $.props.id }).pipe(Command.match({ onSuccess: () => WorkflowMessage.SettledPolicy(), onFailure: () => WorkflowMessage.FailedPolicy() }))),
		PressedStep: ($, { step }) => $.run(Router.push(WorkflowRoute, stepRoute($.props.id, step)).pipe(Command.asNoop)),
		PressedPublish: ($) => {
			const workflow = AsyncResult.isSuccess($.queries.workflow) ? $.queries.workflow.value : undefined
			return workflow === undefined || $.model.busy ? $.model
				: $.evolve({ busy: true, problems: [] }).run(PublishWorkflow.make({ id: $.props.id, steps: workflow.steps, note: "", at: $.props.now }).pipe(Command.match({
					onSuccess: (w) => WorkflowMessage.Published({ version: w.live ?? 0 }),
					onFailure: (e) => WorkflowMessage.Refused({ problems: e.problems }),
				})))
		},
		Published: ($, { version }) => $.evolve({ busy: false }).send(ToastProvider, showToast({ id: `published:${$.props.id}:${version}`, title: `Published version ${version}`, variant: "success" })),
		Refused: ($, { problems }) => $.evolve({ busy: false, problems }),
		FailedPolicy: ($) => $.send(ToastProvider, showToast({ id: `policy-failed:${$.props.id}`, title: "Couldn't keep the policy", variant: "danger" })),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = { ...shared(theme), ...styles(theme) }
		const result = h.queries.workflow
		if (!AsyncResult.isSuccess(result)) {
			return h.view.style(s.screen).children(
				QueryView(h, result, { label: "Loading the workflow", fill: true, retry: WorkflowMessage.PressedRetry(), copy: { WorkflowNotFound: { sentence: "This workflow is gone.", nextStep: "It may have been deleted." } }, ready: () => null }),
			)
		}
		const workflow = result.value
		const runs = AsyncResult.getOrElse(h.queries.runs, () => [])
		const held = AsyncResult.getOrElse(h.queries.held, () => [])
		const connections = AsyncResult.getOrElse(h.queries.connections, () => [])
		const numbers = numbering(workflow.steps)
		const trigger = workflow.steps[0]
		const address = triggerAddressOf(workflow, trigger)
		const published = workflow.live !== null
		const indent = (depth: number) => ({ paddingStart: depth * 16 })
		const drawn = lines(workflow.steps).map((line) => {
			if (line.kind === "path") {
				const label = h.text.style({ ...s.path, ...(line.handler ? s.handler : {}), paddingStart: 52 + line.depth * 16 }).children(`${numbers.get(line.id) ?? ""} ${line.label}`)
				// a split's path opens its name and rules; an error path has none to set
				return line.handler ? label.key(line.id).prop("role", "heading")
					: Pressable(h, { onPress: WorkflowMessage.PressedStep({ step: line.id }), props: { pressedStyle: s.rowPressed } }).key(line.id)
						.prop("role", "button").prop("accessibilityHint", "Opens its rules").prop("accessibilityLabel", `Path ${numbers.get(line.id) ?? ""}, ${line.label}`).prop("testID", `path-${line.id}`)
						.children(label)
			}
			const step = line.step
			const app = appOf(step.app)
			const problem = problemOf(step, workflow.steps, connections)
			const meta = [app?.name, step.disabled ? "Off" : undefined].filter((x) => x !== undefined).join(" · ")
			return Pressable(h, { onPress: WorkflowMessage.PressedStep({ step: step.id }), props: { pressedStyle: s.rowPressed } }).key(step.id).style({ ...s.step, ...(step.disabled ? s.off : {}) })
				.prop("role", "button")
				.prop("accessibilityHint", "Opens its setup")
				.prop("accessibilityLabel", [`Step ${numbers.get(step.id) ?? ""}`, titleOf(step), meta, problem].filter((x) => x !== undefined && x !== "").join(". "))
				.prop("testID", `step-${step.id}`)
				.children(
					h.text.style({ ...s.number, ...indent(line.depth), width: 36 + line.depth * 16 }).children(numbers.get(step.id) ?? ""),
					h.view.style(s.stepText).children(
						h.text.style(s.title).children(titleOf(step)),
						meta === "" ? null : h.text.style(s.meta).children(meta),
						problem === undefined ? null : h.text.style(s.danger).children(problem),
					),
				)
		})
		return h.scroll.style(s.screen).contentContainerStyle(s.content).children(
			h.view.style(s.head).children(
				h.text.style(s.heading).prop("role", "heading").children(workflow.title),
				workflow.description === "" ? null : h.text.style(s.description).children(workflow.description),
				published
					? Switch(h, { label: "On", description: workflow.status === "on" ? "Runs each time its trigger fires." : "Its trigger is ignored while off.", checked: workflow.status === "on", onToggle: (on) => WorkflowMessage.Toggled({ on }), testID: "workflow-on" })
					: h.view.style(s.actions).children(Badge(h, { label: "Draft", tone: "info", size: "sm" }), h.text.style({ ...s.note, flexShrink: 1 }).children("Set up and test each step, then publish it to turn it on.")),
				h.view.style(s.actions).children(
					Button(h, { label: "Run a test", busy: model.busy, busyLabel: "Testing…", onPress: WorkflowMessage.PressedTest(), testID: "run-test" }),
					(!published || workflow.changed) && Button(h, { label: published ? `Publish version ${(workflow.live ?? 0) + 1}` : "Publish", tone: "accent", disabled: model.busy, onPress: WorkflowMessage.PressedPublish(), testID: "publish" }),
				),
				model.problems.length > 0 && h.view.prop("testID", "publish-problems").children(Callout(h, { tone: "warning", title: `${model.problems.length} ${model.problems.length === 1 ? "step isn’t" : "steps aren’t"} ready` },
					h.view.children(...model.problems.map((p) => {
						const step = findStep(workflow.steps, p.step)
						const line = step === undefined ? p.text : `${numbers.get(p.step) ?? ""}. ${titleOf(step)} · ${p.text}`
						return step === undefined ? h.text.key(p.step).style(s.note).children(line)
							: Pressable(h, { onPress: WorkflowMessage.PressedStep({ step: p.step }), props: { pressedStyle: s.rowPressed } }).key(p.step).prop("role", "button").prop("accessibilityLabel", line)
								.children(h.text.style({ ...s.note, color: theme.color.accent }).children(line))
					})))),
			),
			held.length > 0 && h.view.style(s.policy).children(HeldRuns(h, {
				key: "held",
				props: { count: held.length, reason: "They arrived while the workflow was off.", oldest: relativeTime(held[0]!.at, h.props.now), busy: model.busy },
				onEmit: { RequestedRun: () => WorkflowMessage.PressedRunHeld(), RequestedDiscard: () => WorkflowMessage.PressedDiscardHeld() },
			})),
			address !== null && h.view.style(s.policy).children(TriggerAddress(h, {
				key: `address-${workflow.addressVersion}`,
				props: { ...address, rotatable: true, waiting: trigger?.sample === null && trigger.test === null },
				onEmit: { RequestedNewAddress: () => WorkflowMessage.RequestedNewAddress() },
			})),
			h.text.style(s.section).prop("role", "heading").children("When runs fail"),
			h.view.style(s.policy).children(RunPolicy(h, {
				key: "policy",
				props: { label: `${workflow.title}’s runs`, policy: workflow.policy, paused: workflow.paused },
				onEmit: { RequestedPolicy: ({ policy }) => WorkflowMessage.UpdatedPolicy({ policy }), RequestedTurnOn: () => WorkflowMessage.Toggled({ on: true }) },
			})),
			h.text.style(s.section).prop("role", "heading").children("Latest runs"),
			runs.length === 0
				? h.text.style({ ...s.note, paddingHorizontal: 20 }).children("No runs yet.")
				: h.view.children(...runs.slice(0, 3).map((run) => h.view.key(run.id).children(Row(h, { title: runMeta(run, h.props.now), end: RunBadge(h, run), onPress: WorkflowMessage.PressedRun({ run: run.id }), label: `${run.statusLabel ?? runWords[run.status]}. ${runMeta(run, h.props.now)}` })))),
			runs.length > 3 ? Row(h, { title: `All runs (${runs.length})`, onPress: WorkflowMessage.PressedRuns(), testID: "all-runs" }) : null,
			h.text.style(s.section).prop("role", "heading").children("Steps"),
			h.view.children(...drawn),
		)
	},
})
