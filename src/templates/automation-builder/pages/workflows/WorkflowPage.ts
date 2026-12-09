import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html, HtmlFiles } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../agent/Agent.ts"
import { AssistantMode, AssistantPanelWithDiff } from "../../../../blocks/AssistantPanelDiff.ts"
import { Button } from "../../../../Button.ts"
import { Toggle } from "../../../../Toggle.ts"
import { ConfirmDialog, Dialog } from "../../../../Dialog.ts"
import { accepted, Outcome } from "../../../../domain/Outcome.ts"
import { FormField, Input, Textarea } from "../../../../FormControls.ts"
import { type FlowPath, type FlowStep, FlowDiagram, handlesErrors } from "../../../../FlowDiagram.ts"
import { StepPanel } from "../../../../StepPanel.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { formatDateTime } from "../../../../domain/Time.ts"
import { StatusBadge } from "../../../../StatusBadge.ts"
import { Sheet } from "../../../../Sheet.ts"
import { Switch } from "../../../../Switch.ts"
import { sx, liveRegion } from "../../../../Sx.ts"
import { color, corner, font, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { timeZone } from "../../../shared/clock.ts"
import { frame, PageBar, FrameIcon } from "../../../../AppFrame.ts"
import { WorkflowHeader } from "../../components/WorkflowHeader.ts"
import { markStale, pathSetupOf, pickStep, setupOf, stripNumber, withTest } from "../../stepSetup.ts"
import { addPath, addStep, duplicateStep, moveStep, removeStep, setDisabled } from "../../flowEdits.ts"
import { appOf, type Connection } from "../../domain/Apps.ts"
import {
	allPaths, assistant, builder, describeConditions, earlierSteps, editPath, editStep,
	emptyConditions, emptyStep, triggerAddressOf, findPath, findStep, flatten, handlerLabel, numbering, type Path, pathProblem, problemOf, publishProblemsOf, RunsTag, Step, testProblemOf,
	StepTest, titleOf, type Version, type Workflow, WorkflowsTag, changesBetween, changesNote, workflowFile,
	mayEdit, viewOnlyReason,
} from "../../domain/Workflow.ts"
import { GetAssistant } from "../../queries/GetAssistant.ts"
import { GetWorkflow } from "../../queries/GetWorkflow.ts"
import { GetWaitingYes } from "../../queries/Standings.ts"
import { waitingLines } from "../../standingApprovals.ts"
import { stepsWithCases } from "../../domain/AiSteps.ts"
import { ListFolders } from "../../queries/ListFolders.ts"
import { ListConnections } from "../../queries/ListConnections.ts"
import { ListWorkflows } from "../../queries/ListWorkflows.ts"
import { ListMailboxes } from "../../queries/Mailboxes.ts"
import { ListVersions } from "../../queries/ListVersions.ts"
import { ReloadWorkflows } from "../../queries/Reload.ts"
import { runRoute, SIDEBAR, WorkflowRoute } from "../../routes.ts"
import { Workflows, WorkflowsLive } from "../../services/Workflows.ts"
import { Callout } from "../../../../Callout.ts"
import { only } from "../../../../Emit.ts"
import { localeSource } from "../../../../Locale.ts"
import { AnswerAssistant, AskAssistant, ConnectApp, MakeWorkflow, NewTriggerAddress, PublishWorkflow, RestoreVersion, SaveAsTemplate, SaveSteps, SetWorkflowOn, TestStep } from "../../writes.ts"
import { SaveTemplate } from "./SaveTemplate.ts"
import { TriggerAddress } from "../../../../TriggerAddress.ts"
import { Menu } from "../../../../Menu.ts"

// `/workflows/:id`: the editor. The flow diagram holds the trigger and its steps, with paths and loops;
// "+" adds a step there and opens the catalog to choose what it does. The selected step's setup
// sits beside it (app and event, account, fields mapped from earlier steps, a test with sample
// data), or the assistant, whose proposals change the steps when accepted. Every change saves to the
// draft as it's made; Publish makes the draft the live version, and the switch turns it on and off.
// On a phone the diagram and the setup take turns: opening a step shows its setup, Back returns.

const Problem = Schema.Struct({ step: Schema.String, text: Schema.String })

export const WorkflowPageMessage = UiSchema.TaggedEnum({
	Selected: { step: Schema.String },
	SelectedPath: { path: Schema.String },
	ClickedBackToSteps: {},
	Added: { path: Schema.String, index: Schema.Number },
	AddedPath: { step: Schema.String },
	Moved: { path: Schema.String, from: Schema.Number, to: Schema.Number },
	Removed: { step: Schema.String },
	Duplicated: { step: Schema.String },
	Disabled: { step: Schema.String, disabled: Schema.Boolean },
	Handled: { step: Schema.String, on: Schema.Boolean },
	PickedMore: { value: Schema.String },
	SucceededDuplicate: { id: Schema.String },
	RequestedNewAddress: {},
	CompletedNewAddress: { error: Schema.NullOr(Schema.String) },
	PickedStep: { id: Schema.String, app: Schema.String, event: Schema.String },
	PickedAccount: { id: Schema.String, account: Schema.String },
	RequestedConnectAccount: { id: Schema.String, account: Schema.NullOr(Schema.String) },
	UpdatedField: { id: Schema.String, field: Schema.String, value: Schema.String },
	PickedSample: { id: Schema.String, sample: Schema.String },
	Renamed: { id: Schema.String, title: Schema.String },
	ClickedDeletePath: { path: Schema.String },
	TestedStep: { id: Schema.String },
	/** the step panel's Continue on its last stage: open the next step */
	ContinuedStep: { id: Schema.String },
	ClickedTestWorkflow: {},
	ClickedPublish: {},
	UpdatedPublishNote: { note: Schema.String },
	SubmittedPublish: {},
	ClosedPublish: {},
	ToggledOn: { on: Schema.Boolean },
	ClickedVersions: {},
	ClosedVersions: {},
	ClickedRestore: { version: Schema.Number },
	ConfirmedRestore: {},
	ClickedCancelRestore: {},
	ClickedRetry: {},
	ClickedDetails: {},
	UpdatedDetailsTitle: { title: Schema.String },
	UpdatedDetailsDescription: { description: Schema.String },
	SubmittedDetails: {},
	ClosedDetails: {},
	ClosedTemplate: {},
	SavedTemplate: { title: Schema.String },
	ToggledAssistant: {},
	PickedAssistantMode: { mode: AssistantMode },
	SentAssistant: { text: Schema.String },
	AnsweredAssistant: { answer: Schema.Literals(["accept", "undo", "dismiss"]), changes: Schema.Array(Schema.String), request: Schema.String },
	SucceededSaveSteps: {},
	SucceededTestStep: { step: Schema.String, result: StepTest },
	SucceededTestWorkflow: { run: Schema.String },
	ClickedRunCases: {},
	SucceededRunCases: { summary: Schema.String },
	SucceededConnectAccount: { step: Schema.String, account: Schema.String },
	SucceededPublish: { version: Schema.Number },
	FailedPublish: { problems: Schema.Array(Problem) },
	CompletedSetOn: { error: Schema.NullOr(Schema.String) },
	SucceededRestore: {},
	SucceededUpdateWorkflow: {},
	CompletedAskAssistant: {},
	SucceededAnswerAssistant: { request: Schema.String },
})
type WorkflowPageMessage = typeof WorkflowPageMessage.Type

export class TestWorkflow extends Command.Service<TestWorkflow>()("automation-builder/TestWorkflow", {
	args: { id: Schema.String, steps: Schema.Array(Step), at: Schema.String },
	success: WorkflowPageMessage,
	invalidates: () => [RunsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id, steps, at }) =>
		workflows.saveSteps(id, steps).pipe(Effect.andThen(workflows.test(id, at)), Effect.orDie,
			Effect.map((run) => WorkflowPageMessage.SucceededTestWorkflow({ run: run.id })))))
}

/** Saves the draft, then tests every AI step that has test cases and says how each model did. */
export class RunCases extends Command.Service<RunCases>()("automation-builder/RunCases", {
	args: { id: Schema.String, steps: Schema.Array(Step), at: Schema.String },
	success: WorkflowPageMessage,
	invalidates: () => [WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id, steps, at }) =>
		workflows.saveSteps(id, steps).pipe(Effect.andThen(workflows.runCases(id, at)), Effect.orDie,
			Effect.map((summary) => WorkflowPageMessage.SucceededRunCases({ summary })))))
}

export class UpdateWorkflow extends Command.Service<UpdateWorkflow>()("automation-builder/UpdateWorkflow", {
	args: { id: Schema.String, title: Schema.String, description: Schema.String },
	success: WorkflowPageMessage,
	invalidates: () => [WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id, title, description }) =>
		workflows.update(id, { title, description }).pipe(Effect.orDie, Effect.as(WorkflowPageMessage.SucceededUpdateWorkflow()))))
}

const stacked = "@container (max-width: 880px)"
// the split's children ask the split, by name: the setup panel is a container of its own
const split = "@container editor (max-width: 880px)"
const narrow = "@container (max-width: 639px)"
const styles = stylex.create({
	split: {
		display: "grid",
		gridTemplateColumns: { default: "minmax(0, 1fr) minmax(22rem, 34rem)", [stacked]: "minmax(0, 1fr)" },
		gridTemplateRows: "minmax(0, 1fr)",
		flexGrow: 1, minWidth: 0, minHeight: 0, overflow: "hidden", containerType: "inline-size", containerName: "editor",
	},
	// on a narrow page the diagram and the setup take turns
	// the board lines up with the name above it
	canvas: { display: "block", minWidth: 0, minHeight: 0, paddingBlock: { default: space.lg, [narrow]: space.sm }, paddingInline: { default: space.xl, [narrow]: space.lg }, overflow: "auto", overscrollBehavior: "contain", backgroundColor: color.app },
	canvasAway: { display: { default: "block", [split]: "none" } },
	inspector: {
		display: { default: "flex", [split]: "none" }, flexDirection: "column", gap: space.md, minWidth: 0, minHeight: 0, overflowY: "auto",
		overscrollBehavior: "contain",
		padding: { default: space.xl, [narrow]: space.lg }, containerType: "inline-size",
		borderInlineStartWidth: { default: 1, [split]: 0 }, borderInlineStartStyle: "solid", borderInlineStartColor: color.line,
	},
	inspectorHere: { display: "flex" },
	back: { display: { default: "none", [split]: "block" } },
	assistant: {
		display: { default: "flex", [split]: "none" }, flexDirection: "column", minWidth: 0, minHeight: 0,
		borderInlineStartWidth: { default: 1, [split]: 0 }, borderInlineStartStyle: "solid", borderInlineStartColor: color.line,
	},
	assistantBack: { paddingInline: space.lg, paddingTop: space.md },
	loading: { padding: space.xl },
	label: { display: { default: "inline", [narrow]: "none" } },
	saved: { display: { default: "inline-flex", [narrow]: "none" }, fontVariantNumeric: "tabular-nums" },
	onSwitch: { display: "inline-flex", alignItems: "center", gap: space.sm, fontSize: font.sm, color: color.muted },
	hint: { margin: 0, fontSize: font.sm, color: color.muted },
	stack: { display: "grid", gap: space.lg },
	// the dialog body's inset, here so its children can carry events
	dialogBody: { paddingInline: space.xxl, paddingBlock: space.xl },
	problems: { display: "flex", flexDirection: "column", gap: space.xs, margin: 0, padding: 0, listStyle: "none" },
	problem: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md, paddingBlock: space.xs, fontSize: font.sm,
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	versions: { display: "flex", flexDirection: "column", margin: 0, padding: 0, listStyle: "none" },
	version: { display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", alignItems: "start", gap: space.sm, paddingBlock: space.lg,
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	versionHead: { display: "flex", alignItems: "center", gap: space.sm, fontWeight: weight.semibold },
	versionMeta: { fontSize: font.sm, color: color.muted },
	versionNote: { margin: 0, marginTop: space.xs, fontSize: font.sm },
	changes: { display: "flex", flexDirection: "column", gap: space.xxs, margin: 0, paddingInlineStart: space.lg, listStyleType: "disc", fontSize: font.sm, color: color.fg, overflowWrap: "anywhere" },
	draftRow: { padding: space.md, borderRadius: corner.control, backgroundColor: color.raised, fontSize: font.sm },
	deletePath: { alignSelf: "flex-start" },
})

const WorkflowPageProps = Schema.Struct({
	id: Schema.String,
	now: Schema.String,
	/** the step to open first, from a run's "Open the step" */
	step: Schema.optional(Schema.String),
	/** opens with the assistant showing */
	assistant: Schema.optional(Schema.Boolean),
})
type WorkflowPageProps = typeof WorkflowPageProps.Type

const WorkflowPageModel = Schema.Struct({
	/** the step or path whose setup is open */
	selected: Schema.NullOr(Schema.String),
	/** on a narrow page, the setup shows instead of the diagram */
	detail: Schema.Boolean,
	/** the steps as edited here, saved as they change; null shows the stored steps */
	draft: Schema.NullOr(Schema.Array(Step)),
	nextId: Schema.Number,
	saving: Schema.Number,
	testingWorkflow: Schema.Boolean,
	runningCases: Schema.Boolean,
	/** steps whose test is running */
	testing: Schema.Array(Schema.String),
	/** the step whose account is being connected */
	connecting: Schema.NullOr(Schema.String),
	publish: Schema.Struct({
		state: Schema.Literals(["closed", "open", "sending"]),
		note: Schema.String,
		problems: Schema.Array(Problem),
	}),
	settingOn: Schema.Boolean,
	notice: Schema.NullOr(Schema.String),
	versions: Schema.Struct({ open: Schema.Boolean, restoring: Schema.NullOr(Schema.Number) }),
	details: Schema.NullOr(Schema.Struct({ title: Schema.String, description: Schema.String })),
	/** Save as template is open */
	templating: Schema.optional(Schema.Boolean),
	/** apps used here lately, newest first, for the catalog's top row */
	recent: Schema.Array(Schema.String),
	assistant: Schema.Struct({ open: Schema.Boolean, mode: AssistantMode, asking: Schema.Boolean, outcomes: Schema.Array(Outcome) }),
})
type WorkflowPageModel = typeof WorkflowPageModel.Type

const WorkflowPageAgent = Agent.contract({
	component: "WorkflowPage",
	message: WorkflowPageMessage,
	id: () => "workflow-editor",
	label: (_model: WorkflowPageModel, props: WorkflowPageProps) => `Workflow ${props.id}`,
	snapshot: {
		schema: Schema.Struct({
			workflow: Schema.String,
			selected: Schema.NullOr(Schema.String),
			saving: Schema.Boolean,
			publishing: Schema.String,
			problems: Schema.Array(Problem),
		}),
		from: (model, props) => ({
			workflow: props.id,
			selected: model.selected ?? props.step ?? null,
			saving: model.saving > 0,
			publishing: model.publish.state,
			problems: model.publish.problems,
		}),
	},
	actions: {
		Selected: { description: "Open a step's setup by its id" },
		Added: { description: 'Add an empty step to a sequence ("root" or a path id) at an index; then PickedStep chooses what it does' },
		PickedStep: { description: "Choose what a step does by app and event id (the step setup's choices list them)" },
		UpdatedField: { description: "Set a step's field; map data with {{step.path}} tokens" },
		TestedStep: { description: "Test one step with the sample data before it" },
		ClickedTestWorkflow: { description: "Run the whole workflow as a test and open the run" },
		ClickedRunCases: { description: "Test every AI step that has test cases, on each model it names, and say which pass" },
		ClickedPublish: { description: "Open the publish dialog, which lists any steps that need setup" },
		SubmittedPublish: { description: "Publish the draft as the next live version", enabled: (model) => model.publish.state === "open" && model.publish.problems.length === 0 },
		ToggledOn: { description: "Turn the published workflow on or off" },
		ToggledAssistant: { description: "Show or hide the assistant" },
		SentAssistant: { description: "Ask the assistant to change the workflow, or about it" },
	},
})

/** The flow diagram's view of the steps: numbers, names, and what needs setup. */
const toCanvas = (steps: ReadonlyArray<Step>, all: ReadonlyArray<Step>, numbers: ReadonlyMap<string, string>, connections: ReadonlyArray<Connection>): ReadonlyArray<FlowStep> =>
	steps.map((s) => {
		const setup = problemOf(s, all, connections)
		const problem = setup ?? testProblemOf(s)
		const app = appOf(s.app)
		return {
			id: s.id, kind: s.kind, number: numbers.get(s.id), title: titleOf(s, all), app: app?.name, disabled: s.disabled,
						status: problem === undefined ? "ready" as const : setup === "Reconnect the account" || setup === "App not allowed" || problem === "Its last test failed" ? "error" as const : "attention" as const,
			...(problem === undefined ? {} : { statusText: problem }),
			...(setup === undefined && problem !== undefined ? { statusLabel: problem === "Its last test failed" ? "Test failed" : problem === "A test case fails" ? "Case fails" : "Not tested" } : {}),
			...(s.paths.length === 0 ? {} : {
				paths: s.paths.map((p, i): FlowPath => {
					const condition = describeConditions(p.conditions, earlierSteps(all, p.id) ?? [])
					return {
						id: p.id, label: s.kind === "loop" ? "For each item" : handlesErrors(s.kind) ? handlerLabel : p.label, steps: toCanvas(p.steps, all, numbers, connections),
						...(s.kind !== "paths" ? {} : {
							condition: condition ?? (i === s.paths.length - 1 ? "When no other path matches" : "No rules yet"),
							status: pathProblem(p, s.paths) === undefined ? "ready" : "attention",
						}),
					}
				}),
			}),
		}
	})

/** Saves a workflow as a file the browser downloads. */
const DownloadWorkflow = Command.make("automation-builder/DownloadWorkflow", { args: { name: Schema.String, text: Schema.String } }, ({ name, text }) =>
	HtmlFiles.download(new File([text], name, { type: "application/json" })).pipe(Effect.as(Component.noop)))

/** "weekly-pipeline-digest.workflow.json" */
const fileName = (title: string) => `${title.toLowerCase().replace(/[^a-z0-9]+/gu, "-").replace(/^-|-$/gu, "") || "workflow"}.workflow.json`

/** What changed between two versions, as a list; the first few, folded, in the versions list. */
const ChangeList = <M>(h: Html.H<M>, changes: ReadonlyArray<string>, label: string, folded = false) =>
	changes.length === 0
		? h.p.attrs(sx(styles.hint)).children(folded ? "No changes to the steps." : "No changes to the steps since then.")
		: h.ul.attrs({ "aria-label": label, ...sx(styles.changes) }).children(
			...(folded ? changes.slice(0, 3) : changes.slice(0, 8)).map((c, i) => h.li.key(String(i)).children(c)),
			changes.length > (folded ? 3 : 8) && h.li.key("more").attrs(sx(styles.hint)).children(`and ${changes.length - (folded ? 3 : 8)} more`),
		)

export const WorkflowPageNoDeps = Html.component({
	name: "WorkflowPage",
	props: WorkflowPageProps,
	model: WorkflowPageModel,
	message: WorkflowPageMessage,
	reads: { locale: localeSource },
	queries: {
		workflow: { query: GetWorkflow, args: ({ props }) => ({ id: props.id }) },
		assistant: { query: GetAssistant, args: ({ props }) => ({ id: props.id }) },
		connections: { query: ListConnections, args: () => ({}) },
		folders: { query: ListFolders, args: () => ({}) },
		// a Call a workflow step chooses among them
		workflows: { query: ListWorkflows, args: () => ({}) },
		mailboxes: { query: ListMailboxes, args: () => ({}) },
		waiting: { query: GetWaitingYes, args: ({ props }) => ({ id: props.id }) },
		// the publish dialog reads the live version too, to say what changes
		versions: { query: ListVersions, args: ({ props, model }) => (model.versions.open || model.publish.state !== "closed" ? { id: props.id } : undefined) },
	},
	restore: (model) => ({
		...model, draft: null, saving: 0, testingWorkflow: false, runningCases: false, testing: [], connecting: null, settingOn: false, notice: null,
		publish: { state: "closed" as const, note: "", problems: [] }, versions: { open: false, restoring: null }, details: null, templating: false,
		assistant: { ...model.assistant, asking: false, outcomes: [] },
	}),
}).make({
	init: ($) => ({
		selected: $.props.step ?? null, detail: $.props.step !== undefined || $.props.assistant === true, draft: null, nextId: 1, saving: 0, testingWorkflow: false, runningCases: false, testing: [],
		connecting: null, publish: { state: "closed", note: "", problems: [] }, settingOn: false, notice: null,
		versions: { open: false, restoring: null }, details: null, recent: [], assistant: { open: $.props.step === undefined && $.props.assistant === true, mode: "build", asking: false, outcomes: [] },
	}),
	subscriptions: ($) => [WorkflowPageAgent($)],
	update: ($, message: WorkflowPageMessage) => {
		const workflow: Workflow | undefined = AsyncResult.isSuccess($.queries.workflow) ? $.queries.workflow.value : undefined
		const stored: ReadonlyArray<Step> = workflow?.steps ?? []
		const steps = $.model.draft ?? stored
		const connections = AsyncResult.getOrElse($.queries.connections, () => [] as ReadonlyArray<Connection>)
		const { id } = $.props
		const m = $.model
		/** Change the steps here, and save them. */
		const edit = (next: ReadonlyArray<Step>, extra: Partial<WorkflowPageModel> = {}) =>
			$.evolve({ ...extra, draft: next, saving: (n) => n + 1 }).run(SaveSteps.make({ id, steps: next }).pipe(Command.map(() => WorkflowPageMessage.SucceededSaveSteps())))
		const fresh = (prefix: string, n: number) => `${prefix}-${n}`
		switch (message._tag) {
			case "Selected":
				return findStep(steps, message.step) === undefined ? m : $.evolve({ selected: message.step, detail: true, publish: { state: "closed", note: "", problems: [] }, assistant: (a) => ({ ...a, open: false }) })
			case "SelectedPath":
				return findPath(steps, message.path) === undefined ? m : $.evolve({ selected: message.path, detail: true, publish: { state: "closed", note: "", problems: [] }, assistant: (a) => ({ ...a, open: false }) })
			case "ClickedBackToSteps":
				return $.evolve({ detail: false })
			case "Added": {
				const added = addStep(steps, message.path, message.index, fresh("step", m.nextId))
				return edit(added.steps, { selected: added.step.id, detail: true, nextId: m.nextId + 1, assistant: { ...m.assistant, open: false } })
			}
			case "AddedPath": {
				const added = addPath(steps, message.step, fresh("path", m.nextId))
				return added === undefined ? m : edit(added.steps, { selected: added.path.id, detail: true, nextId: m.nextId + 1 })
			}
			case "Moved":
				return edit(moveStep(steps, message.path, message.from, message.to))
			case "Removed": {
				const removed = removeStep(steps, message.step)
				if (removed === undefined) return m
				const gone = m.selected !== null && removed.gone.has(m.selected)
				return edit(removed.steps, { selected: gone ? null : m.selected, detail: gone ? false : m.detail })
			}
			case "Duplicated": {
				let n = m.nextId
				const copied = duplicateStep(steps, message.step, (old) => `${old}-copy-${n++}`)
				return copied === undefined ? m : edit(copied.steps, { nextId: n, selected: copied.copy.id, detail: true })
			}
			case "Disabled":
				return edit(setDisabled(steps, message.step, message.disabled))
			case "RequestedNewAddress":
				return $.run(NewTriggerAddress.make({ id }).pipe(
					Command.match({
						onSuccess: () => WorkflowPageMessage.CompletedNewAddress({ error: null }),
						onFailure: () => WorkflowPageMessage.CompletedNewAddress({ error: "This workflow no longer exists." }),
					}),
					Command.afterRefetch("3 seconds"),
				))
			case "CompletedNewAddress":
				return $.evolve({ notice: message.error ?? "Made a new address. The old one no longer works." })
			case "Handled": {
				const step = findStep(steps, message.step)
				if (step === undefined || !handlesErrors(step.kind) || (step.paths.length > 0) === message.on) return m
				const handler: Path = { id: fresh("path", m.nextId), label: handlerLabel, conditions: emptyConditions, steps: [] }
				return edit(editStep(steps, step.id, (s) => ({ ...s, paths: message.on ? [handler] : [] })), message.on ? { nextId: m.nextId + 1 }
					: flatten(step.paths.flatMap((p) => p.steps)).some((x) => x.id === m.selected) ? { selected: null, detail: false } : {})
			}
			case "PickedStep": {
				const picked = pickStep(steps, message, connections, (k) => fresh("path", m.nextId + k))
				return picked === null ? m : edit(picked, { nextId: m.nextId + 2, recent: [message.app, ...m.recent.filter((r) => r !== message.app)].slice(0, 4) })
			}
			case "PickedAccount":
				return edit(editStep(steps, message.id, (s) => markStale({ ...s, account: message.account })))
			case "RequestedConnectAccount": {
				const step = findStep(steps, message.id)
				return step === undefined || m.connecting !== null ? m
					: $.evolve({ connecting: step.id }).run(ConnectApp.make({ app: step.app, account: message.account }).pipe(
						Command.map((made) => WorkflowPageMessage.SucceededConnectAccount({ step: step.id, account: made.id })),
						Command.afterRefetch("3 seconds"),
					))
			}
			case "SucceededConnectAccount":
				return edit(editStep(steps, message.step, (s) => ({ ...s, account: message.account })), { connecting: null })
			case "UpdatedField": {
				if (findPath(steps, message.id) !== undefined) return edit(editPath(steps, message.id, (p) => ({ ...p, conditions: message.value })))
				return edit(editStep(steps, message.id, (s) => markStale({ ...s, fields: { ...s.fields, [message.field]: message.value } })))
			}
			case "PickedSample":
				return edit(editStep(steps, message.id, (s) => ({ ...s, sample: message.sample })))
			case "Renamed": {
				const title = stripNumber(message.title).trim()
				if (title === "") return m
				if (findPath(steps, message.id) !== undefined) return edit(editPath(steps, message.id, (p) => ({ ...p, label: title })))
				return edit(editStep(steps, message.id, (s) => ({ ...s, title })))
			}
			case "ClickedDeletePath":
				return findPath(steps, message.path) === undefined ? m : edit(editPath(steps, message.path, () => null), { selected: null, detail: false })
			case "TestedStep": {
				const step = findStep(steps, message.id)
				return step === undefined || m.testing.includes(step.id) ? m
					: $.evolve({ testing: (t) => [...t, step.id] }).run(TestStep.make({ id, step: step.id, steps, at: $.props.now }).pipe(Command.map((result) => WorkflowPageMessage.SucceededTestStep({ step: step.id, result }))))
			}
			case "ContinuedStep": {
				// the next step or path in the order the editor lists them; after the last, publishing
				const order: ReadonlyArray<string> = steps.flatMap(function walk(s): ReadonlyArray<string> {
					return [s.id, ...s.paths.flatMap((p) => [...(s.kind === "paths" ? [p.id] : []), ...p.steps.flatMap(walk)])]
				})
				const next = order[order.indexOf(message.id) + 1]
				if (next !== undefined) return $.evolve({ selected: next, detail: true })
				// a trigger on its own: Continue adds the first action and opens the catalog for it
				if (steps.length === 1) {
					const step = emptyStep(fresh("step", m.nextId))
					return edit([...steps, step], { selected: step.id, detail: true, nextId: m.nextId + 1 })
				}
				return workflow === undefined ? m : $.evolve({ publish: { state: "open", note: "", problems: publishProblemsOf(steps, connections) } })
			}
			case "SucceededTestStep":
				return $.evolve({ testing: (t) => t.filter((x) => x !== message.step), draft: withTest(steps, message.step, message.result) })
			case "ClickedTestWorkflow":
				return m.testingWorkflow || workflow === undefined ? m
					: $.evolve({ testingWorkflow: true }).run(TestWorkflow.make({ id, steps, at: $.props.now }).pipe(Command.afterRefetch("3 seconds")))
			case "ClickedRunCases":
				return m.runningCases || workflow === undefined ? m
					: $.evolve({ runningCases: true, notice: null }).run(RunCases.make({ id, steps, at: $.props.now }))
			case "SucceededRunCases":
				return $.evolve({ runningCases: false, notice: message.summary })
			case "SucceededTestWorkflow":
				return $.evolve({ testingWorkflow: false }).run(Router.push(WorkflowRoute, runRoute(id, message.run)).pipe(Command.asNoop))
			case "PickedMore":
				if (workflow === undefined) return m
				return message.value === "duplicate"
					? $.run(MakeWorkflow.make({ title: `${workflow.title} copy`, description: workflow.description, folder: workflow.folder, steps }).pipe(Command.map((w) => WorkflowPageMessage.SucceededDuplicate({ id: w.id }))))
					: message.value === "export" ? $.run(DownloadWorkflow.make({ name: fileName(workflow.title), text: workflowFile({ ...workflow, steps }) }))
						: message.value === "template" ? $.evolve({ templating: true, notice: null })
						: message.value === "send" ? $.run(Router.push(WorkflowRoute, WorkflowRoute.Send({ search: { workflow: id } })).pipe(Command.asNoop)) : m
			case "ClosedTemplate":
				return $.evolve({ templating: false })
			case "SavedTemplate":
				return $.evolve({ templating: false, notice: `Saved “${message.title}” as a template. Your team finds it under Templates.` })
			case "SucceededDuplicate":
				return $.run(Router.push(WorkflowRoute, WorkflowRoute.Workflow({ params: { id: message.id } })).pipe(Command.asNoop))
			case "ClickedPublish":
				return workflow === undefined || (workflow.live !== null && !workflow.changed && m.saving === 0) ? m : $.evolve({ publish: { state: "open", note: "", problems: publishProblemsOf(steps, connections) } })
			case "UpdatedPublishNote":
				return $.evolve({ publish: (p) => ({ ...p, note: message.note }) })
			case "SubmittedPublish":
				return m.publish.state !== "open" || m.publish.problems.length > 0 ? m
					: $.evolve({ publish: (p) => ({ ...p, state: "sending" }) }).run(PublishWorkflow.make({ id, steps, note: m.publish.note, at: $.props.now }).pipe(
						Command.match({
							onSuccess: (w) => WorkflowPageMessage.SucceededPublish({ version: w.live ?? 0 }),
							onFailure: (error) => WorkflowPageMessage.FailedPublish({ problems: error.problems }),
						}),
						Command.afterRefetch("3 seconds"),
					))
			case "SucceededPublish":
				return $.evolve({ publish: { state: "closed", note: "", problems: [] }, notice: `Published version ${message.version}.` })
			case "FailedPublish":
				return $.evolve({ publish: (p) => ({ ...p, state: "open", problems: message.problems }) })
			case "ClosedPublish":
				return m.publish.state === "sending" ? m : $.evolve({ publish: { state: "closed", note: "", problems: [] } })
			case "ToggledOn":
				return m.settingOn || workflow?.live === null ? m : $.evolve({ settingOn: true, notice: null }).run(SetWorkflowOn.make({ id, on: message.on }).pipe(
					Command.match({
						onSuccess: () => WorkflowPageMessage.CompletedSetOn({ error: null }),
						onFailure: (error) => WorkflowPageMessage.CompletedSetOn({ error: error._tag === "NeverPublished" ? "Publish the workflow before you turn it on." : "This workflow no longer exists." }),
					}),
					Command.afterRefetch("3 seconds"),
				))
			case "CompletedSetOn":
				return $.evolve({ settingOn: false, notice: message.error })
			case "ClickedVersions":
				return $.evolve({ versions: { open: true, restoring: null } })
			case "ClosedVersions":
				return $.evolve({ versions: { open: false, restoring: null } })
			case "ClickedRestore":
				return workflow?.changed === true && workflow.live !== null
					? $.evolve({ versions: (v) => ({ ...v, restoring: message.version }) })
					: $.evolve({ versions: { open: false, restoring: null }, draft: null, saving: (n) => n + 1 }).run(RestoreVersion.make({ id, version: message.version }).pipe(Command.map(() => WorkflowPageMessage.SucceededRestore()), Command.afterRefetch("3 seconds")))
			case "ConfirmedRestore":
				return m.versions.restoring === null ? m
					: $.evolve({ versions: { open: false, restoring: null }, draft: null, saving: (n) => n + 1, selected: null })
						.run(RestoreVersion.make({ id, version: m.versions.restoring }).pipe(Command.map(() => WorkflowPageMessage.SucceededRestore()), Command.afterRefetch("3 seconds")))
			case "ClickedRetry": return $.run(ReloadWorkflows.make())
			case "ClickedCancelRestore":
				return $.evolve({ versions: (v) => ({ ...v, restoring: null }) })
			case "SucceededRestore":
				return $.evolve({ saving: (n) => Math.max(0, n - 1), notice: "The draft now matches that version." })
			case "ClickedDetails":
				return workflow === undefined ? m : $.evolve({ details: { title: workflow.title, description: workflow.description } })
			case "UpdatedDetailsTitle":
				return m.details === null ? m : $.evolve({ details: { ...m.details, title: message.title } })
			case "UpdatedDetailsDescription":
				return m.details === null ? m : $.evolve({ details: { ...m.details, description: message.description } })
			case "SubmittedDetails":
				return m.details === null || m.details.title.trim() === "" ? m
					: $.evolve({ details: null }).run(UpdateWorkflow.make({ id, title: m.details.title, description: m.details.description }).pipe(Command.afterRefetch("3 seconds")))
			case "ClosedDetails":
				return $.evolve({ details: null })
			case "SucceededUpdateWorkflow":
				return m
			case "SucceededSaveSteps":
				return $.evolve({ saving: (n) => Math.max(0, n - 1) })
			case "ToggledAssistant":
				return $.evolve({ assistant: (a) => ({ ...a, open: !a.open }), detail: !m.assistant.open })
			case "PickedAssistantMode":
				return $.evolve({ assistant: (a) => ({ ...a, mode: message.mode }) })
			case "SentAssistant":
				return $.evolve({ assistant: (a) => ({ ...a, asking: true }) })
					.run(AskAssistant.make({ id, text: message.text, mode: m.assistant.mode, at: $.props.now }).pipe(Command.map(() => WorkflowPageMessage.CompletedAskAssistant()), Command.afterRefetch("3 seconds")))
			case "CompletedAskAssistant":
				return $.evolve({ assistant: (a) => ({ ...a, asking: false }) })
			// the service applies an accepted change to the stored steps; show those once they're back
			case "AnsweredAssistant":
				return $.run(AnswerAssistant.make({ id, answer: message.answer, changes: message.changes, request: message.request }).pipe(Command.map(() => WorkflowPageMessage.SucceededAnswerAssistant({ request: message.request })), Command.afterRefetch("3 seconds")))
			case "SucceededAnswerAssistant":
				return $.evolve({ draft: null, assistant: (a) => ({ ...a, outcomes: [...a.outcomes.slice(-40), accepted(message.request)] }) })
		}
	},
	view: (h, model) => {
		const result = h.queries.workflow
		const talk = h.queries.assistant
		const connections = AsyncResult.getOrElse(h.queries.connections, () => [] as ReadonlyArray<Connection>)
		const home = WorkflowRoute.print(WorkflowRoute.Workflows())
		if (AsyncResult.isFailure(result) && Option.exists(AsyncResult.error(result), (e) => e._tag === "WorkflowNotFound")) {
			return h.div.attrs(sx(frame.page)).children(
				PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Workflows", href: home }, { label: "Not found" }] }),
				EmptyState(h, { headingLevel: 2, title: "This workflow doesn’t exist", hint: "It may have been deleted, or the link is mistyped.",
					actions: [h.a.attrs({ href: home }).children("All workflows")] }),
			)
		}
		const workflow: Workflow | undefined = AsyncResult.isSuccess(result) ? result.value : undefined
		const steps = model.draft ?? workflow?.steps ?? []
		const numbers = numbering(steps)
		// a workflow opens on its trigger, where it starts; "Open next" walks to what needs setup
		const fallback = steps[0]?.id ?? null
		const selected = model.selected ?? fallback
		const step = selected === null ? undefined : findStep(steps, selected)
		const path = selected === null ? undefined : findPath(steps, selected)
		const pathOwner = path === undefined ? undefined : allPaths(steps).length === 0 ? undefined : steps.flatMap(function find(s): ReadonlyArray<Step> {
			return [...(s.paths.some((p) => p.id === path.id) ? [s] : []), ...s.paths.flatMap((p) => p.steps.flatMap(find))]
		})[0]
		const panel = model.assistant
		const live = workflow?.live ?? null
		const saving = model.saving > 0
		const upToDate = workflow !== undefined && live !== null && !workflow.changed && !saving
		const savedText = saving ? "Saving…" : workflow === undefined ? "" : live === null ? "Draft saved" : workflow.changed ? `Draft saved · v${live} is live` : `v${live} is live`
		const publishing = model.publish
		// someone who may only look sees the steps and their setup without controls
		const viewOnly = workflow !== undefined && !mayEdit(workflow.access)
		const folders = AsyncResult.getOrElse(h.queries.folders, () => [])
		const lock = { tone: "neutral" as const, text: viewOnlyReason(folders.find((f) => f.id === workflow?.folder)) }
		const versions = AsyncResult.getOrElse(h.queries.versions, () => [] as ReadonlyArray<Version>)
		const liveSteps = versions.find((v) => v.number === live)?.steps
		const backButton = h.div.attrs(sx(styles.back)).children(Button(h, { size: "sm", emphasis: "ghost" }).on("click", WorkflowPageMessage.ClickedBackToSteps())
			.children(h.span.attrs({ "aria-hidden": "true" }).children("‹ "), "Back to steps"))

		return h.div.attrs(sx(frame.page)).children(
			// the header below names the workflow, as its heading
			PageBar(h, { sidebarId: SIDEBAR, heading: false, titleBelow: true,
				trail: [{ label: "Workflows", href: home }, { label: workflow?.title ?? "Workflow" }],
				actions: [
					h.span.attrs({ role: "status", ...sx(frame.pill, styles.saved) }).children(savedText),
					Menu(h, {
						key: "more",
						props: { label: "More", iconOnly: true, size: "sm", emphasis: "ghost", align: "end", disabled: workflow === undefined, entries: [
							{ _tag: "Item", value: "duplicate", label: "Duplicate" },
							{ _tag: "Item", value: "export", label: "Export as a file" },
							{ _tag: "Item", value: "template", label: "Save as template…" },
							...(workflow?.status === "on" ? [{ _tag: "Item" as const, value: "send", label: "Send records…" }] : []),
						] },
						onEmit: only({ RequestedPick: ({ value }) => WorkflowPageMessage.PickedMore({ value }) }),
					}),
					Toggle(h, { pressed: panel.open, size: "sm" }).attrs({ "aria-label": "Assistant" }).on("click", WorkflowPageMessage.ToggledAssistant())
						.children(FrameIcon(h, "chat"), h.span.attrs(sx(styles.label)).children("Assistant")),
					!viewOnly && Button(h, { size: "sm" }).attrs({ "aria-label": "Test workflow", disabled: model.testingWorkflow || workflow === undefined ? "" : undefined })
						.on("click", WorkflowPageMessage.ClickedTestWorkflow()).children(FrameIcon(h, "pulse"), h.span.attrs(sx(styles.label)).children(model.testingWorkflow ? "Testing…" : "Test")),
					!viewOnly && stepsWithCases(flatten(steps)).length > 0 && Button(h, { size: "sm" }).attrs({ "aria-label": "Run test cases", disabled: model.runningCases || workflow === undefined ? "" : undefined })
						.on("click", WorkflowPageMessage.ClickedRunCases()).children(FrameIcon(h, "check"), h.span.attrs(sx(styles.label)).children(model.runningCases ? "Running cases…" : "Test cases")),
					// once the draft matches the live version there's nothing to publish
					!viewOnly && Button(h, { tone: "primary", size: "sm" }).attrs({ disabled: workflow === undefined || publishing.state === "sending" || upToDate ? "" : undefined })
						.on("click", WorkflowPageMessage.ClickedPublish()).children(live === null ? "Publish" : upToDate ? "Published" : "Publish changes"),
				],
			}),
			QueryView(h, result, {
				label: "Loading workflow",
				fill: true,
				loading: () => h.div.attrs(sx(styles.loading)).children(SkeletonList(h, { label: "Loading workflow", shape: "block" })),
				copy: { Unreachable: "Couldn’t load this workflow." },
				retry: WorkflowPageMessage.ClickedRetry(),
				ready: (workflow) => {
					const addressOf = (s: Step) => (s.kind === "trigger" ? triggerAddressOf(workflow, s) : null)
					return [
					WorkflowHeader(h, {
						id: workflow.id, title: workflow.title, description: workflow.description, status: workflow.status, tab: "editor",
						live, changed: workflow.changed, onEdit: WorkflowPageMessage.ClickedDetails(), switched: true,
						aside: [
							h.span.attrs(sx(styles.onSwitch)).children(
								Switch(h, {
									checked: workflow.status === "on", size: "sm", disabled: live === null || model.settingOn || viewOnly,
									label: live === null ? "Off until published" : workflow.status === "on" ? "On" : "Off",
									onToggle: (on) => WorkflowPageMessage.ToggledOn({ on }),
								}),
							),
							Button(h, { size: "sm", emphasis: "ghost" }).attrs({ "aria-label": "Versions" }).on("click", WorkflowPageMessage.ClickedVersions()).children(FrameIcon(h, "clock"), h.span.attrs(sx(styles.label)).children("Versions")),
						],
					}),
					h.div.key("notice").attrs({ ...sx(liveRegion.quiet), role: "status" }).children(model.notice !== null ? Callout(h, { tone: "neutral" }, model.notice) : null),
					...(() => {
						const waiting = waitingLines(AsyncResult.getOrElse(h.queries.waiting, () => []), steps, numbers)
						return waiting === null ? [] : [h.div.key("waiting-yes").children(Callout(h, { tone: "warning", title: waiting.title }, h.div.children(...waiting.lines.map((line) => h.div.children(line)))))]
					})(),
					h.div.attrs(sx(styles.split)).children(
						h.div.attrs(sx(styles.canvas, model.detail && styles.canvasAway)).children(FlowDiagram(h, { key: "canvas", props: {
							id: workflow.id, agentId: `canvas:${workflow.id}`, label: "Workflow steps", selected: model.detail || model.selected !== null ? selected : null,
							can: ["add", "move", "remove", "duplicate", "disable"], maxSteps: 60, ...(viewOnly ? { readOnly: { notice: lock } } : {}),
							steps: toCanvas(steps, steps, numbers, connections),
						}, onEmit: only({
							RequestedSelect: ({ step }) => WorkflowPageMessage.Selected({ step }),
							RequestedSelectPath: ({ path }) => WorkflowPageMessage.SelectedPath({ path }),
							RequestedAdd: ({ path, index }) => WorkflowPageMessage.Added({ path, index }),
							RequestedAddPath: ({ step }) => WorkflowPageMessage.AddedPath({ step }),
							RequestedMove: ({ path, from, to }) => WorkflowPageMessage.Moved({ path, from, to }),
							RequestedDuplicate: ({ step }) => WorkflowPageMessage.Duplicated({ step }),
							RequestedDisable: ({ step, disabled }) => WorkflowPageMessage.Disabled({ step, disabled }),
							RequestedHandler: ({ step, on }) => WorkflowPageMessage.Handled({ step, on }),
							RequestedRemove: ({ step }) => WorkflowPageMessage.Removed({ step }),
						}) })),
						// the assistant docks where step setup sits; following a change's link selects its step
						panel.open
							? h.div.key("assistant").attrs(sx(styles.assistant, model.detail && styles.inspectorHere)).children(
								h.div.attrs(sx(styles.assistantBack)).children(backButton),
								AssistantPanelWithDiff(h, {
									key: "assistant",
									props: { agentId: `assistant:${workflow.id}`, agent: assistant, me: builder.id, mode: panel.mode, context: workflow.title,
										messages: AsyncResult.isSuccess(talk) ? talk.value.messages : [], changes: AsyncResult.isSuccess(talk) ? talk.value.changes : [],
										outcomes: panel.outcomes, running: panel.asking },
									onEmit: only({
										RequestedMode: ({ mode }) => WorkflowPageMessage.PickedAssistantMode({ mode }),
										RequestedSend: ({ text }) => WorkflowPageMessage.SentAssistant({ text }),
										RequestedAccept: ({ change, request }) => WorkflowPageMessage.AnsweredAssistant({ answer: "accept", changes: [change], request }),
										RequestedAcceptAll: ({ changes, request }) => WorkflowPageMessage.AnsweredAssistant({ answer: "accept", changes, request }),
										RequestedDismiss: ({ change, request }) => WorkflowPageMessage.AnsweredAssistant({ answer: "dismiss", changes: [change], request }),
										RequestedUndo: ({ change, request }) => WorkflowPageMessage.AnsweredAssistant({ answer: "undo", changes: [change], request }),
										RequestedOpenTarget: ({ target }) => (findPath(steps, target) === undefined ? WorkflowPageMessage.Selected({ step: target }) : WorkflowPageMessage.SelectedPath({ path: target })),
									}),
								}),
							)
							: h.aside.key("setup").attrs({ "aria-label": "Step setup", ...sx(styles.inspector, model.detail && styles.inspectorHere) }).children(
								backButton,
								step !== undefined
									? [
										addressOf(step) !== null && TriggerAddress(h, {
											key: `address-${workflow.addressVersion}`,
											props: { ...addressOf(step)!, rotatable: true, waiting: step.sample === null && step.test === null },
											onEmit: only({ RequestedNewAddress: () => WorkflowPageMessage.RequestedNewAddress() }),
										}),
										StepPanel(h, {
										key: step.id,
										props: { ...setupOf(step, steps, numbers, connections, { ...model, now: h.props.now, workflows: AsyncResult.isSuccess(h.queries.workflows) ? h.queries.workflows.value : [], mailboxes: AsyncResult.isSuccess(h.queries.mailboxes) ? h.queries.mailboxes.value : [] }, workflow.id), ...(viewOnly ? { readOnly: lock } : {}) },
										onEmit: only({
											RequestedAppEvent: ({ id, app, event }) => WorkflowPageMessage.PickedStep({ id, app, event }),
											RequestedAccount: ({ id, account }) => WorkflowPageMessage.PickedAccount({ id, account }),
											RequestedConnect: ({ id, account }) => WorkflowPageMessage.RequestedConnectAccount({ id, account: account ?? null }),
											RequestedField: ({ id, field, value }) => WorkflowPageMessage.UpdatedField({ id, field, value }),
											RequestedSample: ({ id, sample }) => WorkflowPageMessage.PickedSample({ id, sample }),
											RequestedRename: ({ id, title }) => WorkflowPageMessage.Renamed({ id, title }),
											RequestedTest: ({ id }) => WorkflowPageMessage.TestedStep({ id }),
											RequestedContinue: ({ id }) => WorkflowPageMessage.ContinuedStep({ id }),
										}),
									}),
									]
									: path !== undefined && pathOwner !== undefined
										? [
											StepPanel(h, {
												key: path.id,
												props: { ...pathSetupOf(path, pathOwner, steps, numbers, workflow.id), ...(viewOnly ? { readOnly: lock } : {}) },
												onEmit: only({
													RequestedField: ({ id, field, value }) => WorkflowPageMessage.UpdatedField({ id, field, value }),
													RequestedRename: ({ id, title }) => WorkflowPageMessage.Renamed({ id, title }),
													RequestedContinue: ({ id }) => WorkflowPageMessage.ContinuedStep({ id }),
												}),
											}),
											!viewOnly && pathOwner.paths.length > 2 &&
												Button(h, { size: "sm", tone: "danger", emphasis: "ghost", style: styles.deletePath })
													.on("click", WorkflowPageMessage.ClickedDeletePath({ path: path.id })).children(`Delete ${path.label}`),
										]
										: h.p.attrs(sx(styles.hint)).children("Choose a step to set it up."),
							),
					),
				]
				},
			}),
			Dialog(h, {
				key: "publish", open: publishing.state !== "closed", title: publishing.problems.length > 0 ? "Finish these steps to publish" : live === null ? "Publish and turn on" : `Publish version ${live + 1}`, onSubmit: WorkflowPageMessage.SubmittedPublish(), size: "sm", onOpenChange: () => WorkflowPageMessage.ClosedPublish(),
				children: publishing.problems.length > 0
							? [
								h.div.attrs(sx(styles.stack, styles.dialogBody)).children(h.p.attrs(sx(styles.hint)).children(`${publishing.problems.length} ${publishing.problems.length === 1 ? "step isn’t" : "steps aren’t"} ready. Every step is set up and tested before it can run for real.`),
								h.ul.attrs({ "aria-label": "Steps to finish", ...sx(styles.problems) }).children(
									...publishing.problems.map((p) => {
										const s = findStep(steps, p.step)
										const label = s !== undefined ? `${numbers.get(s.id) ?? ""}. ${titleOf(s, steps)}` : (findPath(steps, p.step)?.label ?? p.step)
										return h.li.key(p.step).attrs(sx(styles.problem)).children(
											h.span.children(h.strong.children(label), ` · ${p.text}`),
											Button(h, { size: "sm" }).on("click", s === undefined ? WorkflowPageMessage.SelectedPath({ path: p.step }) : WorkflowPageMessage.Selected({ step: p.step })).children("Open"),
										)
									}),
								)),
							]
							: [
								h.div.attrs(sx(styles.stack, styles.dialogBody)).children(h.p.attrs(sx(styles.hint)).children(live === null
									? "The workflow starts running on its trigger as soon as it’s published."
									: `Runs that start after this use the new version. Version ${live} stays in the history.`),
								liveSteps !== undefined && ChangeList(h, changesBetween(liveSteps, steps), `Changes since version ${live}`),
								FormField(h, { id: "publish-note", label: "What changed (optional)" }, (attrs) =>
									Textarea(h).attrs({ ...attrs, rows: "3", placeholder: liveSteps === undefined ? "Post big leads in #new-accounts" : changesNote(changesBetween(liveSteps, steps)) || "What this version does differently" }).value(publishing.note)
										.on("input", ({ value }) => WorkflowPageMessage.UpdatedPublishNote({ note: value })))),
							],
				footer: publishing.problems.length > 0
					? [Button(h).on("click", WorkflowPageMessage.ClosedPublish()).children("Close")]
					: [
							Button(h).on("click", WorkflowPageMessage.ClosedPublish()).children("Cancel"),
							Button(h, { tone: "primary" }).attrs({ type: "submit", disabled: publishing.state === "sending" ? "" : undefined })
								.children(publishing.state === "sending" ? "Publishing…" : live === null ? "Publish and turn on" : "Publish"),
						],
			}),
			Dialog(h, {
				key: "details", open: model.details !== null, title: "Workflow details", onSubmit: WorkflowPageMessage.SubmittedDetails(), size: "sm", onOpenChange: () => WorkflowPageMessage.ClosedDetails(),
				children: [
					h.div.attrs(sx(styles.stack, styles.dialogBody)).children(FormField(h, { id: "workflow-title", label: "Name", ...(model.details?.title.trim() === "" ? { error: "Give the workflow a name." } : {}) }, (attrs) =>
							Input(h).attrs({ ...attrs, required: "", autofocus: "" }).value(model.details?.title ?? "")
								.on("input", ({ value }) => WorkflowPageMessage.UpdatedDetailsTitle({ title: value }))),
						FormField(h, { id: "workflow-description", label: "Description", description: "Say what it does, so teammates know before they open it." }, (attrs) =>
							Textarea(h).attrs({ ...attrs, rows: "3" }).value(model.details?.description ?? "")
								.on("input", ({ value }) => WorkflowPageMessage.UpdatedDetailsDescription({ description: value })))),
				],
				footer: [
						Button(h).on("click", WorkflowPageMessage.ClosedDetails()).children("Cancel"),
						Button(h, { tone: "primary" }).attr("type", "submit").children("Save"),
					],
			}),
			Sheet(h, {
				key: "versions", open: model.versions.open, title: "Versions", size: "sm",
				description: "Each publish makes a version. Edit from one to replace the draft with its steps.",
				onOpenChange: () => WorkflowPageMessage.ClosedVersions(),
				children: [
					workflow !== undefined && workflow.changed && h.p.attrs(sx(styles.draftRow)).children(live === null ? "Draft · never published" : "Draft · has changes that aren’t live yet"),
					h.div.children(QueryView(h, h.queries.versions, {
						label: "Loading versions",
						fill: true,
						loading: () => SkeletonList(h, { label: "Loading versions", shape: "rows", count: 3 }),
						isEmpty: (list) => list.length === 0,
						empty: () => EmptyState(h, { title: "No versions yet", hint: "Publish the workflow to make its first version." }),
						copy: { Unreachable: "Couldn’t load versions." },
						retry: WorkflowPageMessage.ClickedRetry(),
						ready: () => h.ul.attrs({ "aria-label": "Versions", ...sx(styles.versions) }).children(
							...versions.map((v, i) =>
								h.li.key(String(v.number)).attrs(sx(styles.version)).children(
									h.div.children(
										h.div.attrs(sx(styles.versionHead)).children(`Version ${v.number}`, v.number === live && StatusBadge(h, { tone: "success", label: "Live" })),
										h.div.attrs(sx(styles.versionMeta)).children(`${v.by} · `, h.time.attrs({ datetime: v.at }).children(formatDateTime(v.at, { timeZone }))),
										v.note !== "" && h.p.attrs(sx(styles.versionNote)).children(v.note),
										i + 1 < versions.length && ChangeList(h, changesBetween(versions[i + 1]!.steps, v.steps), `Changes in version ${v.number}`, true),
									),
									Button(h, { size: "sm" }).attrs({ "aria-label": `Edit from version ${v.number}` })
										.on("click", WorkflowPageMessage.ClickedRestore({ version: v.number })).children("Edit from here"),
								),
							),
						),
					})),
				],
			}),
			model.templating === true && workflow !== undefined && SaveTemplate(h, {
				key: "save-template",
				props: { workflow: workflow.id, title: workflow.title, description: workflow.description, now: h.props.now },
				onEmit: { Closed: () => WorkflowPageMessage.ClosedTemplate(), Saved: ({ title }) => WorkflowPageMessage.SavedTemplate({ title }) },
			}),
			ConfirmDialog(h, {
				open: model.versions.restoring !== null,
				title: `Replace the draft with version ${model.versions.restoring ?? ""}?`,
				description: "Your draft’s unpublished changes are lost. The live version keeps running until you publish.",
				confirmLabel: "Replace draft",
				onCancel: WorkflowPageMessage.ClickedCancelRestore(),
				onConfirm: WorkflowPageMessage.ConfirmedRestore(),
			}),
		)
	},
})

export const WorkflowPage = WorkflowPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(GetWorkflow.layer, GetWaitingYes.layer, GetAssistant.layer, ListConnections.layer, ListFolders.layer, ListVersions.layer, SaveSteps.layer, TestStep.layer, TestWorkflow.layer, RunCases.layer,
		ConnectApp.layer, MakeWorkflow.layer, SaveAsTemplate.layer, PublishWorkflow.layer, SetWorkflowOn.layer, NewTriggerAddress.layer, RestoreVersion.layer, UpdateWorkflow.layer, AskAssistant.layer, AnswerAssistant.layer)
		.pipe(Layer.provide(WorkflowsLive)),
))
