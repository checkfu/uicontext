import * as Native from "@effect/ui-native/Native"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import { Pan } from "@effect/ui-native/kit/Pan"
import { Badge } from "../../../../native/Badge.ts"
import { Callout } from "../../../../native/Callout.ts"
import { Button } from "../../../../native/Button.ts"
import { Switch } from "../../../../native/Switch.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { alpha, themed, themeOf, themeSource, pressFeedback, holdDelay } from "../../../../native/Theme.ts"
import { BarButtons } from "../../../../native/BarActions.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { appOf } from "../../domain/Apps.ts"
import { assistant, changesBetween, findPath, findStep, flatten, handlerLabel, handlerOf, numbering, placeOf, triggerAddressOf, problemOf, type Step, titleOf } from "../../domain/Workflow.ts"
import { ROOT } from "../../../../domain/Flow.ts"
import { addPath, addStep, dropPlace, duplicateStep, freshId, moveStep, removeStep, setDisabled } from "../../flowEdits.ts"
import { editPath, heldReason } from "../../domain/Workflow.ts"
import { GroupedRow, GroupedSection } from "../../../../native/GroupedList.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { Icon } from "../../../../native/Icon.ts"
import { GetWorkflow } from "../../queries/GetWorkflow.ts"
import { GetWaitingYes } from "../../queries/Standings.ts"
import { waitingLines } from "../../standingApprovals.ts"
import { ListFolders } from "../../queries/ListFolders.ts"
import { mayEdit, viewOnlyReason } from "../../domain/Workflow.ts"
import { stepsWithCases } from "../../domain/AiSteps.ts"
import { ListConnections } from "../../queries/ListConnections.ts"
import { ListRuns } from "../../queries/ListRuns.ts"
import { assistantRoute, runRoute, stepRoute, WorkflowRoute } from "../../routes.ts"
import { RunCases, TestWorkflow } from "../commands.ts"
import { SaveTemplateSheet } from "./SaveTemplateSheet.ts"
import { Row, RunBadge, runMeta, runWords, styles as shared } from "../parts.ts"
import { ReloadWorkflows } from "../../queries/Reload.ts"
import { ListHeld } from "../../queries/ListHeld.ts"
import { HeldRuns } from "../../../../native/HeldRuns.ts"
import { relativeTime } from "../../../../domain/Time.ts"
import { DiscardHeld, MakeWorkflow, NewTriggerAddress, PublishWorkflow, RestoreVersion, RunHeld, SaveSteps, SetRunPolicy, SetWorkflowOn } from "../../writes.ts"
import { ListVersions } from "../../queries/ListVersions.ts"
import { TriggerAddress } from "../../../../native/TriggerAddress.ts"
import { RunPolicy as RunPolicyValue } from "../../../../domain/RunPolicy.ts"
import { RunPolicy } from "../../../../native/RunPolicy.ts"

// One workflow on a phone: whether it's on, a test run, its latest runs, and its steps in the order
// a run meets them, each with its app and anything it still needs. A step opens its setup
// (StepScreen), and its ⋯ moves, copies, turns off or deletes it; each sequence ends in Add a step,
// and a split in Add a path (../../flowEdits.ts, as in the browser). Publish makes the draft live,
// or lists the steps that aren't ready. Versions lists what each publish made; Edit from here
// replaces the draft with one, asking first when the draft has changes that aren't live.

const WorkflowMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	Toggled: { on: Schema.Boolean },
	SettledToggle: { on: Schema.Boolean },
	FailedToggle: { reason: Schema.String },
	PressedTest: {},
	Tested: { run: Schema.String },
	FailedTest: {},
	PressedRunCases: {},
	RanCases: { summary: Schema.String },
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
	PressedAddStep: { path: Schema.String, index: Schema.Number },
	PressedAddPath: { step: Schema.String },
	PressedActions: { target: Schema.String },
	MeasuredStep: { step: Schema.String, y: Schema.Number, height: Schema.Number },
	StartedDrag: { step: Schema.String },
	Dragged: { dy: Schema.Number },
	Dropped: {},
	CancelledDrag: {},
	ClosedActions: {},
	PressedMove: { by: Schema.Literals([-1, 1]) },
	PressedDuplicate: {},
	PressedTurnOff: { off: Schema.Boolean },
	PressedDelete: {},
	ConfirmedDelete: {},
	Saved: {},
	PressedVersions: {},
	PressedDuplicateWorkflow: {},
	PressedSaveTemplate: {},
	ClosedTemplate: {},
	SavedTemplate: { title: Schema.String },
	DuplicatedWorkflow: { id: Schema.String },
	PressedAssistant: {},
	PressedSend: {},
	ClosedVersions: {},
	PressedRestore: { version: Schema.Number },
	ConfirmedRestore: {},
	CanceledRestore: {},
	Restored: { version: Schema.Number },
	PressedPublish: {},
	Published: { version: Schema.Number },
	Refused: { problems: Schema.Array(Schema.Struct({ step: Schema.String, text: Schema.String })) },
})

/** The step number's column, before each title. */
const NUMBER_WIDTH = 36

const styles = themed((t) => ({
	head: { padding: t.space.xl, gap: t.space.md, backgroundColor: t.color.panel, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	description: { ...t.type.body, color: t.color.muted },
	line: { flexDirection: "row", alignItems: "center", paddingEnd: t.space.md },
	lineBody: { flex: 1, minWidth: 0 },
	stepLine: { backgroundColor: t.color.panel, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	// a step picked up by a long press rides above the others; a line says where it lands
	lifted: { ...t.shadow.raised, zIndex: 10, opacity: 0.96 },
	drop: { height: 3, borderRadius: t.corner.pill, backgroundColor: alpha(t.color.accent, 0.6), marginHorizontal: t.space.sm },
	step: { flex: 1, minWidth: 0, flexDirection: "row", gap: t.space.md, paddingVertical: t.space.md },
	add: { paddingVertical: t.space.xs, alignItems: "flex-start" },
	versionsRow: { marginTop: t.space.lg },
	versions: { gap: t.space.sm },
	version: { flexDirection: "row", alignItems: "center", gap: t.space.md, paddingVertical: t.space.sm },
	versionText: { flex: 1, minWidth: 0, gap: t.space.xxs },
	number: { ...t.type.meta, width: NUMBER_WIDTH, color: t.color.muted, fontVariant: ["tabular-nums"], textAlign: "right" },
	stepText: { flex: 1, minWidth: 0, gap: t.space.xxs },
	path: { ...t.type.meta, color: t.color.fg, fontWeight: t.weight.semibold, paddingVertical: t.space.sm, paddingEnd: t.space.xl },
	handler: { color: t.color.danger },
	off: { opacity: 0.5 },
	policy: { paddingHorizontal: t.space.xl, paddingBottom: t.space.md },
} as const))

/** Every step and path, depth first, with how deep it sits; each sequence ends in a place to add a step, and a split in one to add a path. */
type Line =
	| { readonly kind: "step"; readonly step: Step; readonly depth: number }
	| { readonly kind: "path"; readonly id: string; readonly label: string; readonly depth: number; readonly handler: boolean }
	| { readonly kind: "add"; readonly path: string; readonly index: number; readonly depth: number }
	| { readonly kind: "addPath"; readonly step: string; readonly depth: number }
const lines = (steps: ReadonlyArray<Step>, depth = 0, path: string = ROOT): ReadonlyArray<Line> => [
	...steps.flatMap((step): ReadonlyArray<Line> => [
		{ kind: "step", step, depth },
		...step.paths.flatMap((p): ReadonlyArray<Line> => [
			...(step.kind === "loop" ? [] : [{ kind: "path" as const, id: p.id, label: handlerOf(step) === p ? handlerLabel : p.label, depth: depth + 1, handler: handlerOf(step) === p }]),
			...lines(p.steps, depth + 1, p.id),
		]),
		...(step.kind === "paths" ? [{ kind: "addPath" as const, step: step.id, depth: depth + 1 }] : []),
	]),
	{ kind: "add", path, index: steps.length, depth },
]

/** Changes as lines under a version: the first three, and how many more. */
const changeLines = (changes: ReadonlyArray<string>) =>
	changes.length === 0 ? "No changes to the steps" : [...changes.slice(0, 3), ...(changes.length > 3 ? [`and ${changes.length - 3} more`] : [])].join("\n")

const restore = (id: string, version: number) =>
	RestoreVersion.make({ id, version }).pipe(Command.map(() => WorkflowMessage.Restored({ version })), Command.afterRefetch("3 seconds"))
const stepsOf = (result: AsyncResult.AsyncResult<{ readonly steps: ReadonlyArray<Step> }, unknown>) => (AsyncResult.isSuccess(result) ? result.value.steps : undefined)
const save = (id: string, steps: ReadonlyArray<Step>) => SaveSteps.make({ id, steps }).pipe(Command.map(() => WorkflowMessage.Saved()))
/** What a step's ⋯ sheet can do with it: move within its sequence, copy, turn off, delete. */
const actionsFor = (steps: ReadonlyArray<Step>, id: string) => {
	const step = findStep(steps, id)
	const place = placeOf(steps, id)
	if (step === undefined || place === undefined) return undefined
	const trigger = step.kind === "trigger"
	const length = place.path === ROOT ? steps.length : (findPath(steps, place.path)?.steps.length ?? 0)
	const first = place.path === ROOT && steps[0]?.kind === "trigger" ? 1 : 0
	const under = flatten(step.paths.flatMap((p) => p.steps)).length
	return { step, trigger, up: !trigger && place.index > first, down: !trigger && place.index < length - 1, under }
}

type Lines = Readonly<Record<string, { readonly y: number; readonly height: number }>>
/** Where the step being dragged would land, from the measured lines. */
const landingOf = (steps: ReadonlyArray<Step>, model: { readonly drag: { readonly step: string; readonly dy: number } | null; readonly lines: Lines }) => {
	const { drag, lines } = model
	const line = drag === null ? undefined : lines[drag.step]
	if (drag === null || line === undefined) return undefined
	const middle = (id: string) => { const l = lines[id]; return l === undefined ? undefined : l.y + l.height / 2 }
	return dropPlace(steps, drag.step, middle, line.y + line.height / 2 + drag.dy)
}

export const WorkflowScreen = Native.component({
	name: "WorkflowScreen",
	props: Schema.Struct({ id: Schema.String, now: Schema.String }),
	// `actions`: the step or path whose ⋯ sheet is open; `confirming`: it asks before deleting
	// `versions`: the versions sheet is open; `restoring`: the version it asks before editing from
	model: Schema.Struct({
		busy: Schema.Boolean, problems: Schema.Array(Schema.Struct({ step: Schema.String, text: Schema.String })), actions: Schema.NullOr(Schema.String), confirming: Schema.Boolean,
		versions: Schema.Boolean, restoring: Schema.NullOr(Schema.Number),
		/** Save as template is open, and the name of the last template saved from here */
		templating: Schema.Boolean, saved: Schema.NullOr(Schema.String),
		/** each step line's place in the list, measured; a drag finds where it lands from them */
		lines: Schema.Record(Schema.String, Schema.Struct({ y: Schema.Number, height: Schema.Number })),
		drag: Schema.NullOr(Schema.Struct({ step: Schema.String, dy: Schema.Number })),
	}),
	message: WorkflowMessage,
	reads: { theme: themeSource },
	queries: {
		workflow: { query: GetWorkflow, args: ({ props }) => ({ id: props.id }) },
		runs: { query: ListRuns, args: ({ props }) => ({ id: props.id }) },
		held: { query: ListHeld, args: ({ props }) => ({ id: props.id }) },
		waiting: { query: GetWaitingYes, args: ({ props }) => ({ id: props.id }) },
		connections: { query: ListConnections, args: () => ({}) },
		folders: { query: ListFolders, args: () => ({}) },
		versions: { query: ListVersions, args: ({ props, model }) => (model.versions ? { id: props.id } : undefined) },
	},
}).make({
	init: () => ({ busy: false, problems: [], actions: null, confirming: false, versions: false, restoring: null, templating: false, saved: null, lines: {}, drag: null }),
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
		PressedRunCases: ($) =>
			$.model.busy ? $.model : $.evolve({ busy: true }).run(RunCases.make({ id: $.props.id, at: $.props.now }).pipe(Command.match({
				onSuccess: (summary) => WorkflowMessage.RanCases({ summary }),
				onFailure: () => WorkflowMessage.FailedTest(),
			}))),
		RanCases: ($, { summary }) => $.evolve({ busy: false }).send(ToastProvider, showToast({ id: `cases:${$.props.id}:${summary}`, title: "Test cases", description: summary.replace(/^Test cases: /u, ""), variant: summary.includes(" fails ") ? "danger" : "success" })),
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
		PressedAddStep: ($, { path, index }) => {
			const steps = stepsOf($.queries.workflow)
			if (steps === undefined) return $.model
			const added = addStep(steps, path, index, freshId(steps, "step"))
			return $.run(save($.props.id, added.steps)).run(Router.push(WorkflowRoute, stepRoute($.props.id, added.step.id)).pipe(Command.asNoop))
		},
		PressedAddPath: ($, { step }) => {
			const steps = stepsOf($.queries.workflow)
			const added = steps === undefined ? undefined : addPath(steps, step, freshId(steps, "path"))
			return added === undefined ? $.model : $.run(save($.props.id, added.steps)).run(Router.push(WorkflowRoute, stepRoute($.props.id, added.path.id)).pipe(Command.asNoop))
		},
		PressedActions: ($, { target }) => $.evolve({ actions: target, confirming: false }),
		MeasuredStep: ($, { step, y, height }) => $.evolve({ lines: (l) => ({ ...l, [step]: { y, height } }) }),
		StartedDrag: ($, { step }) => (findStep(stepsOf($.queries.workflow) ?? [], step)?.kind === "trigger" ? $.model : $.evolve({ drag: { step, dy: 0 } })),
		Dragged: ($, { dy }) => ($.model.drag === null ? $.model : $.evolve({ drag: (d) => (d === null ? d : { ...d, dy }) })),
		CancelledDrag: ($) => $.evolve({ drag: null }),
		Dropped: ($) => {
			const steps = stepsOf($.queries.workflow)
			const landing = steps === undefined ? undefined : landingOf(steps, $.model)
			return landing === undefined || landing.to === landing.from ? $.evolve({ drag: null })
				: $.evolve({ drag: null }).run(save($.props.id, moveStep(steps!, landing.path, landing.from, landing.to)))
		},
		ClosedActions: ($) => $.evolve({ actions: null, confirming: false }),
		PressedMove: ($, { by }) => {
			const steps = stepsOf($.queries.workflow)
			const place = steps === undefined || $.model.actions === null ? undefined : placeOf(steps, $.model.actions)
			return steps === undefined || place === undefined ? $.model : $.run(save($.props.id, moveStep(steps, place.path, place.index, place.index + by)))
		},
		PressedDuplicate: ($) => {
			const steps = stepsOf($.queries.workflow)
			if (steps === undefined || $.model.actions === null) return $.model
			let n = 1
			const copied = duplicateStep(steps, $.model.actions, (old) => freshId(steps, `${old}-copy`, n++))
			return copied === undefined ? $.model : $.evolve({ actions: null }).run(save($.props.id, copied.steps))
		},
		PressedTurnOff: ($, { off }) => {
			const steps = stepsOf($.queries.workflow)
			return steps === undefined || $.model.actions === null ? $.model : $.evolve({ actions: null }).run(save($.props.id, setDisabled(steps, $.model.actions, off)))
		},
		PressedDelete: ($) => $.evolve({ confirming: true }),
		ConfirmedDelete: ($) => {
			const steps = stepsOf($.queries.workflow)
			const target = $.model.actions
			if (steps === undefined || target === null) return $.model
			const next = findPath(steps, target) !== undefined ? editPath(steps, target, () => null) : removeStep(steps, target)?.steps
			return next === undefined ? $.model : $.evolve({ actions: null, confirming: false }).run(save($.props.id, next))
		},
		Saved: ($) => $.model,
		PressedSaveTemplate: ($) => $.evolve({ templating: true }),
		ClosedTemplate: ($) => $.evolve({ templating: false }),
		SavedTemplate: ($, { title }) => $.evolve({ templating: false, saved: title }),
		PressedVersions: ($) => $.evolve({ versions: true, restoring: null }),
		PressedDuplicateWorkflow: ($) => {
			const workflow = AsyncResult.isSuccess($.queries.workflow) ? $.queries.workflow.value : undefined
			return workflow === undefined || $.model.busy ? $.model
				: $.evolve({ busy: true }).run(MakeWorkflow.make({ title: `${workflow.title} copy`, description: workflow.description, folder: workflow.folder, steps: workflow.steps })
					.pipe(Command.map((w) => WorkflowMessage.DuplicatedWorkflow({ id: w.id }))))
		},
		DuplicatedWorkflow: ($, { id }) => $.evolve({ busy: false }).run(Router.push(WorkflowRoute, WorkflowRoute.Workflow({ params: { id } })).pipe(Command.asNoop)),
		PressedAssistant: ($) => $.run(Router.push(WorkflowRoute, assistantRoute($.props.id)).pipe(Command.asNoop)),
		PressedSend: ($) => $.run(Router.push(WorkflowRoute, WorkflowRoute.Send({ search: { workflow: $.props.id } })).pipe(Command.asNoop)),
		ClosedVersions: ($) => $.evolve({ versions: false, restoring: null }),
		PressedRestore: ($, { version }) => {
			const workflow = AsyncResult.isSuccess($.queries.workflow) ? $.queries.workflow.value : undefined
			// a draft with changes that aren't live loses them, so that asks first
			return workflow?.changed === true && workflow.live !== null ? $.evolve({ restoring: version }) : $.evolve({ versions: false, restoring: null }).run(restore($.props.id, version))
		},
		ConfirmedRestore: ($) => ($.model.restoring === null ? $.model : $.evolve({ versions: false, restoring: null }).run(restore($.props.id, $.model.restoring))),
		CanceledRestore: ($) => $.evolve({ restoring: null }),
		Restored: ($, { version }) => $.send(ToastProvider, showToast({ id: `restored:${$.props.id}:${version}`, title: `The draft now matches version ${version}`, variant: "success" })),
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
		const viewOnly = !mayEdit(workflow.access)
		const indent = (depth: number) => ({ paddingStart: depth * 16 })
		// where a step's title starts: past its number's column and the gap after it; paths and adds line up there
		const titleStart = (depth: number) => NUMBER_WIDTH + theme.space.md + depth * 16
		const more = (target: string, name: string) => Button(h, {
			label: `More for ${name}`, iconOnly: true, emphasis: "ghost", size: "sm",
			icon: Icon(h, "more", { size: 18, color: theme.color.muted }), onPress: WorkflowMessage.PressedActions({ target }), testID: `more-${target}`,
		})
		const listed = lines(workflow.steps)
		const drawn = listed.map((line) => {
			if (line.kind === "add" || line.kind === "addPath") {
				const key = line.kind === "add" ? `add-${line.path}` : `add-path-${line.step}`
				// a small ghost button pads its label by space.md; pull it back so the plus sits under the titles
				return h.view.key(key).style({ ...s.add, paddingStart: titleStart(line.depth) - theme.space.md }).children(Button(h, {
					label: line.kind === "add" ? "Add a step" : "Add a path", size: "sm", emphasis: "ghost",
					icon: Icon(h, "plus", { size: 16, color: theme.color.accent }),
					onPress: line.kind === "add" ? WorkflowMessage.PressedAddStep({ path: line.path, index: line.index }) : WorkflowMessage.PressedAddPath({ step: line.step }),
					testID: key,
				}))
			}
			if (line.kind === "path") {
				const label = h.text.style({ ...s.path, ...(line.handler ? s.handler : {}), paddingStart: titleStart(line.depth) }).children(`${numbers.get(line.id) ?? ""} ${line.label}`)
				// a split's path opens its name and rules; an error path has none to set
				return line.handler ? label.key(line.id).prop("role", "heading")
					: h.view.key(line.id).style(s.line).children(
						Pressable(h, { onPress: WorkflowMessage.PressedStep({ step: line.id }), props: { ...pressFeedback(s.rowPressed) } }).style(s.lineBody)
							.prop("role", "button").prop("accessibilityHint", "Opens its rules").prop("accessibilityLabel", `Path ${numbers.get(line.id) ?? ""}, ${line.label}`).prop("testID", `path-${line.id}`)
							.children(label),
						more(line.id, `path ${line.label}`),
					)
			}
			const step = line.step
			const app = appOf(step.app)
			const problem = problemOf(step, workflow.steps, connections)
			const meta = [app?.name, step.disabled ? "Off" : undefined].filter((x) => x !== undefined).join(" · ")
			const movable = step.kind !== "trigger"
			const dragging = model.drag?.step === step.id
			const row = h.view.style({ ...s.line, ...s.stepLine, ...(dragging ? { ...s.lifted, transform: [{ translateY: model.drag!.dy }, { scale: 1.02 }] } : {}) })
				.on("layout", ({ layout: box }) => WorkflowMessage.MeasuredStep({ step: step.id, y: box.y, height: box.height })).children(
				Pressable(h, {
					onPress: WorkflowMessage.PressedStep({ step: step.id }),
					...(movable ? { onLongPress: WorkflowMessage.StartedDrag({ step: step.id }) } : {}),
					props: { ...pressFeedback(s.rowPressed), delayLongPress: holdDelay },
				}).style({ ...s.step, ...(step.disabled ? s.off : {}) })
					.prop("role", "button")
					.prop("accessibilityHint", movable ? "Opens its setup. Hold to drag it to another place." : "Opens its setup")
					.prop("accessibilityLabel", [`Step ${numbers.get(step.id) ?? ""}`, titleOf(step, workflow.steps), meta, problem].filter((x) => x !== undefined && x !== "").join(". "))
					.prop("testID", `step-${step.id}`)
					.children(
						h.text.style({ ...s.number, ...indent(line.depth), width: NUMBER_WIDTH + line.depth * 16 }).children(numbers.get(step.id) ?? ""),
						h.view.style(s.stepText).children(
							h.text.style(s.title).children(titleOf(step, workflow.steps)),
							meta === "" ? null : h.text.style(s.meta).children(meta),
							problem === undefined ? null : h.text.style(s.danger).children(problem),
						),
					),
				more(step.id, titleOf(step, workflow.steps)),
			)
			// the pan answers only once a long press has picked the step up; until then the list scrolls
			const carried = movable ? Pan(h, {
				element: row,
				props: { threshold: dragging ? 0 : 10_000, capture: dragging },
				onMove: (g) => (dragging ? WorkflowMessage.Dragged({ dy: g.dy }) : undefined),
				onEnd: () => (dragging ? WorkflowMessage.Dropped() : undefined),
				onCancel: () => (dragging ? WorkflowMessage.CancelledDrag() : undefined),
			}) : row
			return carried.key(step.id).prop("testID", `line-${step.id}`)
		})
		// a line where the carried step would land, before the sibling it lands before or the sequence's Add a step
		const landing = landingOf(workflow.steps, model)
		const dropAt = landing === undefined || landing.to === landing.from ? undefined : landing.before ?? `add-${landing.path}`
		const shown = dropAt === undefined ? drawn : drawn.flatMap((line, i) => {
			const key = listed[i]
			const id = key === undefined ? undefined : key.kind === "step" ? key.step.id : key.kind === "add" ? `add-${key.path}` : undefined
			return id === dropAt ? [h.view.key("drop").style(s.drop).prop("importantForAccessibility", "no"), line] : [line]
		})
		const target = model.actions
		const acting = target === null ? undefined : actionsFor(workflow.steps, target)
		const actingPath = target === null ? undefined : findPath(workflow.steps, target)
		const targetName = acting !== undefined ? titleOf(acting.step, workflow.steps) : (actingPath?.label ?? "")
		const moves = [
			acting?.up === true && GroupedRow(h, { key: "up", label: "Move up", role: "button", onPress: WorkflowMessage.PressedMove({ by: -1 }), testID: "action-up" }),
			acting?.down === true && GroupedRow(h, { key: "down", label: "Move down", role: "button", onPress: WorkflowMessage.PressedMove({ by: 1 }), testID: "action-down" }),
			acting !== undefined && !acting.trigger && GroupedRow(h, { key: "duplicate", label: "Duplicate", role: "button", onPress: WorkflowMessage.PressedDuplicate(), testID: "action-duplicate" }),
			acting !== undefined && !acting.trigger && GroupedRow(h, { key: "off", label: acting.step.disabled ? "Turn on" : "Turn off", role: "button", onPress: WorkflowMessage.PressedTurnOff({ off: !acting.step.disabled }), testID: "action-off" }),
		].filter((row) => row !== false)
		const sheet = Sheet(h, {
			key: "actions",
			...(model.confirming ? {} : { ground: "grouped" as const }),
			open: acting !== undefined || actingPath !== undefined,
			title: model.confirming ? `Delete ${targetName}?` : targetName,
			onOpenChange: (open) => (open ? undefined : WorkflowMessage.ClosedActions()),
			children: model.confirming
				? [h.view.children(h.text.style(s.note).children(
					actingPath !== undefined ? `Its rules go, and the ${actingPath.steps.length === 1 ? "step" : `${actingPath.steps.length} steps`} on it.`
						: acting !== undefined && acting.under > 0 ? `The ${acting.under === 1 ? "step" : `${acting.under} steps`} on its paths go too.` : "Runs no longer take this step.",
				))]
				// the step's actions in an inset group, and Delete alone in red, as the system's action sheets are
				: [
					moves.length > 0 && GroupedSection(h, { key: "step", rows: moves }),
					acting?.trigger === true && h.text.style(s.note).children("The trigger starts each run, so it stays first. Change what it listens for in its setup."),
					acting?.trigger !== true && GroupedSection(h, { key: "delete", rows: [
						GroupedRow(h, { label: actingPath !== undefined ? "Delete path" : "Delete step", tone: "danger", role: "button", onPress: WorkflowMessage.PressedDelete(), testID: "action-delete" }),
					] }),
				],
			...(model.confirming ? { footer: [Button(h, { label: "Delete", tone: "danger", onPress: WorkflowMessage.ConfirmedDelete(), testID: "action-confirm-delete" })] } : {}),
		})
		// Publish is the bar's button while the draft differs from what's live
		const publishable = !viewOnly && (!published || workflow.changed)
		return BarButtons(h, {
			key: "bar",
			props: { actions: publishable ? [{ id: "publish", label: "Publish", tone: "primary", disabled: model.busy }] : [] },
			onEmit: { Pressed: () => WorkflowMessage.PressedPublish() },
			view: () => h.scroll.style(s.screen).contentContainerStyle(s.content).children(
				// the bar above names the workflow, and holds Publish
				h.view.style(s.head).children(
					workflow.description === "" ? null : h.text.style(s.description).children(workflow.description),
					viewOnly && h.view.prop("testID", "view-only").children(Callout(h, { tone: "neutral" }, viewOnlyReason(AsyncResult.getOrElse(h.queries.folders, () => []).find((f) => f.id === workflow.folder)))),
					viewOnly ? null : published
						? Switch(h, { label: "Active", description: workflow.status === "on" ? "Runs each time its trigger fires." : "Its trigger is ignored while off.", checked: workflow.status === "on", onToggle: (on) => WorkflowMessage.Toggled({ on }), testID: "workflow-on" })
						: h.view.style(s.actions).children(Badge(h, { label: "Draft", tone: "info", size: "sm" }), h.text.style({ ...s.note, flexShrink: 1 }).children("Set up and test each step, then publish it to turn it on.")),
					h.view.style(s.actions).children(
						!viewOnly && Button(h, { label: "Run a test", busy: model.busy, busyLabel: "Testing…", onPress: WorkflowMessage.PressedTest(), testID: "run-test" }),
						!viewOnly && stepsWithCases(flatten(workflow.steps)).length > 0 && Button(h, { label: "Run test cases", disabled: model.busy, onPress: WorkflowMessage.PressedRunCases(), testID: "run-cases" }),
					),
					(() => {
						const waiting = waitingLines(AsyncResult.getOrElse(h.queries.waiting, () => []), workflow.steps, numbers)
						return waiting === null ? null : h.view.prop("testID", "waiting-yes").children(Callout(h, { tone: "warning", title: waiting.title }, h.view.children(...waiting.lines.map((line) => h.text.key(line).style(s.note).children(line)))))
					})(),
					model.problems.length > 0 && h.view.prop("testID", "publish-problems").children(Callout(h, { tone: "warning", title: `${model.problems.length} ${model.problems.length === 1 ? "step isn’t" : "steps aren’t"} ready` },
						h.view.children(...model.problems.map((p) => {
							const step = findStep(workflow.steps, p.step)
							const line = step === undefined ? p.text : `${numbers.get(p.step) ?? ""}. ${titleOf(step, workflow.steps)} · ${p.text}`
							return step === undefined ? h.text.key(p.step).style(s.note).children(line)
								: Pressable(h, { onPress: WorkflowMessage.PressedStep({ step: p.step }), props: { ...pressFeedback(s.rowPressed) } }).key(p.step).prop("role", "button").prop("accessibilityLabel", line)
									.children(h.text.style({ ...s.note, color: theme.color.accent }).children(line))
						})))),
				),
				held.length > 0 && h.view.style(s.policy).children(HeldRuns(h, {
					key: "held",
					props: { count: held.length, reason: heldReason(held), oldest: relativeTime(held[0]!.at, h.props.now), busy: model.busy },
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
					props: { label: `${workflow.title}’s runs`, policy: workflow.policy, paused: workflow.paused, assistant: assistant.name, editable: !viewOnly },
					onEmit: { RequestedPolicy: ({ policy }) => WorkflowMessage.UpdatedPolicy({ policy }), RequestedTurnOn: () => WorkflowMessage.Toggled({ on: true }) },
				})),
				h.text.style(s.section).prop("role", "heading").children("Latest runs"),
				runs.length === 0
					? EmptyState(h, { title: "No runs yet", hint: "Runs show here as the trigger fires.", density: "compact" })
					: h.view.children(...runs.slice(0, 3).map((run) => h.view.key(run.id).children(Row(h, { title: runMeta(run, h.props.now), end: RunBadge(h, run), onPress: WorkflowMessage.PressedRun({ run: run.id }), label: `${run.statusLabel ?? runWords[run.status]}. ${runMeta(run, h.props.now)}` })))),
				runs.length > 3 ? Row(h, { title: `All runs (${runs.length})`, onPress: WorkflowMessage.PressedRuns(), testID: "all-runs" }) : null,
				h.text.style(s.section).prop("role", "heading").children("Steps"),
				h.view.children(...shown),
				h.view.style(s.versionsRow).children(Row(h, {
					title: "Versions",
					meta: workflow.live === null ? "Never published" : `Version ${workflow.live} is live${workflow.changed ? " · the draft has changes" : ""}`,
					onPress: WorkflowMessage.PressedVersions(),
					testID: "versions",
				}), Row(h, {
					title: "Assistant",
					meta: "Ask about this workflow, or have it propose changes",
					onPress: WorkflowMessage.PressedAssistant(),
					testID: "assistant",
				}), Row(h, {
					title: "Duplicate",
					meta: "A draft copy, to try changes on",
					onPress: WorkflowMessage.PressedDuplicateWorkflow(),
					testID: "duplicate",
				}), Row(h, {
					title: "Save as template",
					meta: model.saved === null ? "For your team to start from" : `Saved “${model.saved}”. Find it under Templates.`,
					onPress: WorkflowMessage.PressedSaveTemplate(),
					testID: "save-as-template",
				}), workflow.status === "on" ? Row(h, {
					title: "Send records",
					meta: "Run it once for each record you paste",
					onPress: WorkflowMessage.PressedSend(),
					testID: "send-records-row",
				}) : null),
				sheet,
				model.templating && SaveTemplateSheet(h, {
					key: "save-template",
					props: { workflow: workflow.id, title: workflow.title, description: workflow.description, now: h.props.now },
					onEmit: { Closed: () => WorkflowMessage.ClosedTemplate(), Saved: ({ title }) => WorkflowMessage.SavedTemplate({ title }) },
				}),
				Sheet(h, {
					key: "versions",
					open: model.versions,
					title: model.restoring === null ? "Versions" : `Replace the draft with version ${model.restoring}?`,
					onOpenChange: (open) => (open ? undefined : WorkflowMessage.ClosedVersions()),
					children: model.restoring !== null
						? [h.view.children(h.text.style(s.note).children("The draft’s unpublished changes are lost. The live version keeps running until you publish."))]
						: [
							h.view.children(h.text.style(s.note).children("Each publish makes a version. Edit from one to replace the draft with its steps.")),
							h.view.children(QueryView(h, h.queries.versions, {
								label: "Loading versions",
								retry: WorkflowMessage.PressedRetry(),
								ready: (versions) => versions.length === 0
									? EmptyState(h, { title: "No versions yet", hint: "Publish the workflow to make its first version.", density: "compact" })
									: h.view.style(s.versions).children(
										// what the draft would publish, then each version's changes from the one before
										workflow.changed && (() => {
											const live = versions.find((v) => v.number === workflow.live)
											const pending = live === undefined ? [] : changesBetween(live.steps, workflow.steps)
											return h.view.key("draft").style(s.version).children(h.view.style(s.versionText).children(
												h.text.style(s.title).children("Draft"),
												h.text.style(s.meta).children(live === undefined ? "Not published yet" : changeLines(pending)),
											), RowSeparator(h, { inset: 0 }))
										})(),
										...versions.map((v, i) => h.view.key(String(v.number)).style(s.version).prop("testID", `version-${v.number}`).children(
										h.view.style(s.versionText).children(
											h.view.style(s.actions).children(h.text.style(s.title).children(`Version ${v.number}`), v.number === workflow.live && Badge(h, { label: "Live", tone: "success", size: "sm" })),
											h.text.style(s.meta).children(`${v.by} · ${relativeTime(v.at, h.props.now)}`),
											v.note !== "" && h.text.style(s.note).children(v.note),
											i + 1 < versions.length && h.text.style(s.meta).children(changeLines(changesBetween(versions[i + 1]!.steps, v.steps))),
										),
										Button(h, { label: "Edit from here", size: "sm", emphasis: "soft", onPress: WorkflowMessage.PressedRestore({ version: v.number }), testID: `restore-${v.number}` }),
										i < versions.length - 1 && RowSeparator(h, { inset: 0 }),
									))),
							})),
						],
					footer: model.restoring === null ? [] : [
						Button(h, { label: "Cancel", emphasis: "ghost", onPress: WorkflowMessage.CanceledRestore() }),
						Button(h, { label: "Replace draft", tone: "primary", onPress: WorkflowMessage.ConfirmedRestore(), testID: "restore-confirm" }),
					],
				}),
			),
		})
	},
})
