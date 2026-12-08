import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../agent/Agent.ts"
import { AssistantMode, AssistantPanel } from "../../../../blocks/AssistantPanel.ts"
import { Button } from "../../../../Button.ts"
import { Toggle } from "../../../../Toggle.ts"
import { ConfirmDialog, Dialog } from "../../../../Dialog.ts"
import { accepted, Outcome } from "../../../../domain/Outcome.ts"
import { FormField, Input, Textarea } from "../../../../FormControls.ts"
import { type FlowPath, type FlowStep, FlowDiagram, handlesErrors, ROOT } from "../../../../FlowDiagram.ts"
import { type MapperData, type MapperField, StepPanel, type StepPanelProps } from "../../../../StepPanel.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { formatDateTime } from "../../../../domain/Time.ts"
import { StatusBadge } from "../../../../StatusBadge.ts"
import type { StepPickerApp } from "../../../../StepPicker.ts"
import { Sheet } from "../../../../Sheet.ts"
import { Switch } from "../../../../Switch.ts"
import { sx, liveRegion } from "../../../../Sx.ts"
import { color, corner, font, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { timeZone } from "../../../shared/clock.ts"
import { frame, PageBar, FrameIcon } from "../../../../AppFrame.ts"
import { WorkflowHeader } from "../../components/WorkflowHeader.ts"
import { accountChoices, appOf, type Connection, eventOf, kindOf, operators, apps } from "../../domain/Apps.ts"
import {
	allPaths, assistant, AssistantTag, builder, ConnectionsTag, copySteps, describeConditions, earlierSteps, editPath, editSequence, editStep,
	emptyConditions, emptyStep, ERROR_OUTPUT, triggerAddressOf, errorSample, findPath, findStep, flatten, handlerLabel, handlerOf, numbering, outputOf, type Path, pathProblem, placeOf, problemOf, publishProblemsOf, RunsTag, Step, testProblemOf,
	StepTest, titleOf, type Version, type Workflow, WorkflowsTag,
} from "../../domain/Workflow.ts"
import { GetAssistant } from "../../queries/GetAssistant.ts"
import { GetWorkflow } from "../../queries/GetWorkflow.ts"
import { ListConnections } from "../../queries/ListConnections.ts"
import { ListVersions } from "../../queries/ListVersions.ts"
import { ReloadWorkflows } from "../../queries/Reload.ts"
import { runRoute, SIDEBAR, WorkflowRoute } from "../../routes.ts"
import { Workflows, WorkflowsLive } from "../../services/Workflows.ts"
import { Callout } from "../../../../Callout.ts"
import { only } from "../../../../Emit.ts"
import { localeSource } from "../../../../Locale.ts"
import { NewTriggerAddress, SetWorkflowOn } from "../../writes.ts"
import { TriggerAddress } from "../../../../TriggerAddress.ts"

/** The catalog as the step picker reads it. */
const pickerApps: ReadonlyArray<StepPickerApp> = apps.map((a) => ({
	id: a.id,
	name: a.name,
	category: a.category,
	description: a.description,
	...(a.builtIn === undefined ? {} : { builtIn: true }),
	...(a.disabled === undefined ? {} : { disabled: a.disabled }),
	events: a.events.map((e) => ({ id: e.id, label: e.label, kind: e.kind, description: e.description })),
}))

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
	ToggledAssistant: {},
	PickedAssistantMode: { mode: AssistantMode },
	SentAssistant: { text: Schema.String },
	AnsweredAssistant: { answer: Schema.Literals(["accept", "undo", "dismiss"]), changes: Schema.Array(Schema.String), request: Schema.String },
	SucceededSaveSteps: {},
	SucceededTestStep: { step: Schema.String, result: StepTest },
	SucceededTestWorkflow: { run: Schema.String },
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

export class SaveSteps extends Command.Service<SaveSteps>()("automation-builder/SaveSteps", {
	args: { id: Schema.String, steps: Schema.Array(Step) },
	success: WorkflowPageMessage,
	mode: "queue",
	invalidates: () => [WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id, steps }) =>
		workflows.saveSteps(id, steps).pipe(Effect.orDie, Effect.as(WorkflowPageMessage.SucceededSaveSteps()))))
}

export class TestStep extends Command.Service<TestStep>()("automation-builder/TestStep", {
	args: { id: Schema.String, step: Schema.String, steps: Schema.Array(Step), at: Schema.String },
	success: WorkflowPageMessage,
	mode: "queue",
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id, step, steps, at }) =>
		workflows.saveSteps(id, steps).pipe(Effect.andThen(workflows.testStep(id, step, at)), Effect.orDie,
			Effect.map((result) => WorkflowPageMessage.SucceededTestStep({ step, result })))))
}

export class TestWorkflow extends Command.Service<TestWorkflow>()("automation-builder/TestWorkflow", {
	args: { id: Schema.String, steps: Schema.Array(Step), at: Schema.String },
	success: WorkflowPageMessage,
	invalidates: () => [RunsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id, steps, at }) =>
		workflows.saveSteps(id, steps).pipe(Effect.andThen(workflows.test(id, at)), Effect.orDie,
			Effect.map((run) => WorkflowPageMessage.SucceededTestWorkflow({ run: run.id })))))
}

export class ConnectAccount extends Command.Service<ConnectAccount>()("automation-builder/ConnectAccount", {
	args: { step: Schema.String, app: Schema.String, account: Schema.NullOr(Schema.String) },
	success: WorkflowPageMessage,
	invalidates: () => [ConnectionsTag, WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ step, app, account }) =>
		Effect.map(workflows.connect(app, account), (made) => WorkflowPageMessage.SucceededConnectAccount({ step, account: made.id }))))
}

export class PublishWorkflow extends Command.Service<PublishWorkflow>()("automation-builder/PublishWorkflow", {
	args: { id: Schema.String, steps: Schema.Array(Step), note: Schema.String, at: Schema.String },
	success: WorkflowPageMessage,
	invalidates: () => [WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id, steps, note, at }) =>
		workflows.saveSteps(id, steps).pipe(
			Effect.andThen(workflows.publish(id, note, at)),
			Effect.match({
				onSuccess: (w) => WorkflowPageMessage.SucceededPublish({ version: w.live ?? 0 }),
				onFailure: (error) => WorkflowPageMessage.FailedPublish({ problems: error._tag === "NotReadyToPublish" ? error.problems : [] }),
			}),
		)))
}

export class RestoreVersion extends Command.Service<RestoreVersion>()("automation-builder/RestoreVersion", {
	args: { id: Schema.String, version: Schema.Number },
	success: WorkflowPageMessage,
	invalidates: () => [WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id, version }) =>
		workflows.restore(id, version).pipe(Effect.orDie, Effect.as(WorkflowPageMessage.SucceededRestore()))))
}

export class UpdateWorkflow extends Command.Service<UpdateWorkflow>()("automation-builder/UpdateWorkflow", {
	args: { id: Schema.String, title: Schema.String, description: Schema.String },
	success: WorkflowPageMessage,
	invalidates: () => [WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id, title, description }) =>
		workflows.update(id, { title, description }).pipe(Effect.orDie, Effect.as(WorkflowPageMessage.SucceededUpdateWorkflow()))))
}

export class AskAssistant extends Command.Service<AskAssistant>()("automation-builder/AskAssistant", {
	args: { id: Schema.String, text: Schema.String, mode: AssistantMode, at: Schema.String },
	success: WorkflowPageMessage,
	invalidates: () => [AssistantTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id, ...ask }) =>
		workflows.ask(id, ask).pipe(Effect.orDie, Effect.as(WorkflowPageMessage.CompletedAskAssistant()))))
}

export class AnswerAssistant extends Command.Service<AnswerAssistant>()("automation-builder/AnswerAssistant", {
	args: { id: Schema.String, answer: Schema.Literals(["accept", "undo", "dismiss"]), changes: Schema.Array(Schema.String), request: Schema.String },
	success: WorkflowPageMessage,
	mode: "queue",
	invalidates: () => [AssistantTag, WorkflowsTag],
}) {
	static readonly layer = this.toLayer(Workflows.useSync((workflows) => ({ id, answer, changes, request }) =>
		workflows.answer(id, answer, changes).pipe(Effect.orDie, Effect.as(WorkflowPageMessage.SucceededAnswerAssistant({ request })))))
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
	canvas: { display: "block", minWidth: 0, minHeight: 0, padding: { default: space.lg, [narrow]: space.sm }, overflow: "auto", overscrollBehavior: "contain", backgroundColor: color.app },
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
	draftRow: { padding: space.md, borderRadius: corner.control, backgroundColor: color.raised, fontSize: font.sm },
	deletePath: { alignSelf: "flex-start" },
})

const WorkflowPageProps = Schema.Struct({
	id: Schema.String,
	now: Schema.String,
	/** the step to open first, from a run's "Open the step" */
	step: Schema.optional(Schema.String),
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
		ClickedPublish: { description: "Open the publish dialog, which lists any steps that need setup" },
		SubmittedPublish: { description: "Publish the draft as the next live version", enabled: (model) => model.publish.state === "open" && model.publish.problems.length === 0 },
		ToggledOn: { description: "Turn the published workflow on or off" },
		ToggledAssistant: { description: "Show or hide the assistant" },
		SentAssistant: { description: "Ask the assistant to change the workflow, or about it" },
	},
})

const pathApp: StepPickerApp = { id: "path", name: "Path", category: "Built-in tools", builtIn: true, picture: { emoji: "⑂" }, events: [{ id: "rule", label: "Path rules", kind: "action" }] }
const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
const stripNumber = (title: string) => title.replace(/^[\w.]+\.\s+/u, "")

/** A filter says its rule: "Only continue if Email exists". */
const canvasTitle = (s: Step, all: ReadonlyArray<Step>) => {
	if (s.kind !== "filter" || s.title !== null) return titleOf(s)
	const rule = describeConditions(s.fields.conditions ?? "", earlierSteps(all, s.id) ?? [])
	return rule === undefined ? titleOf(s) : `Only continue if ${rule}`
}

/** The flow diagram's view of the steps: numbers, names, and what needs setup. */
const toCanvas = (steps: ReadonlyArray<Step>, all: ReadonlyArray<Step>, numbers: ReadonlyMap<string, string>, connections: ReadonlyArray<Connection>): ReadonlyArray<FlowStep> =>
	steps.map((s) => {
		const setup = problemOf(s, all, connections)
		const problem = setup ?? testProblemOf(s)
		const app = appOf(s.app)
		return {
			id: s.id, kind: s.kind, number: numbers.get(s.id), title: canvasTitle(s, all), app: app?.name, disabled: s.disabled,
						status: problem === undefined ? "ready" as const : setup === "Reconnect the account" || setup === "App not allowed" || problem === "Its last test failed" ? "error" as const : "attention" as const,
			...(problem === undefined ? {} : { statusText: problem }),
			...(setup === undefined && problem !== undefined ? { statusLabel: problem === "Its last test failed" ? "Test failed" : "Not tested" } : {}),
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

/** The data a step can map: each earlier step's outputs, with samples. */
const dataFor = (steps: ReadonlyArray<Step>, id: string, numbers: ReadonlyMap<string, string>): ReadonlyArray<MapperData> =>
	(earlierSteps(steps, id) ?? []).flatMap((s) => {
		const event = eventOf(s.app, s.event)
		const app = appOf(s.app)
		// inside its error handler, the step that failed gives its error, not its outputs
		if (flatten(handlerOf(s)?.steps ?? []).some((x) => x.id === id)) {
			return [{ step: s.id, label: `${numbers.get(s.id) ?? ""}. ${titleOf(s)}`, app: app?.name, fields: [{ path: ERROR_OUTPUT, label: "Error", type: "text" as const, sample: s.test?.error ?? errorSample }] }]
		}
		if (event === undefined || event.outputs.length === 0) return []
		const output = outputOf(s)
		return [{
			step: s.id, label: `${numbers.get(s.id) ?? ""}. ${titleOf(s)}`, app: app?.name,
						fields: event.outputs.map((o) => ({ path: o.path, label: o.label, type: o.type, sample: output[o.path] ?? o.sample })),
		}]
	})

/** The step setup's props for one step. */
const setupOf = (step: Step, steps: ReadonlyArray<Step>, numbers: ReadonlyMap<string, string>, connections: ReadonlyArray<Connection>, model: WorkflowPageModel, workflowId: string): StepPanelProps => {
	const app = appOf(step.app)
	const event = eventOf(step.app, step.event)
	const accounts = connections.filter((c) => c.app === step.app)
	const account = accounts.find((c) => c.id === step.account)
	const fields: ReadonlyArray<MapperField> = (event?.fields ?? []).map((f) => {
		const fromAccount = f.fromAccount === true
		const options = fromAccount ? (account === undefined ? [] : (accountChoices[`${step.app}.${f.id}`] ?? [])) : (f.options ?? [])
		return {
			id: f.id, label: f.label, kind: f.kind, value: step.fields[f.id] ?? (f.kind === "boolean" ? "false" : f.kind === "conditions" ? emptyConditions : ""),
			...(f.required === true ? { required: true } : {}),
			...(f.type === undefined ? {} : { type: f.type }),
			...(f.placeholder === undefined ? {} : { placeholder: f.placeholder }),
			...(f.mappable === true ? { mappable: true } : {}),
			...(f.kind === "select" ? { options } : {}),
			...(f.kind === "conditions" ? { operators } : {}),
			...(fromAccount && account === undefined ? { hint: "Choose an account to see its choices." } : f.hint === undefined ? {} : { hint: f.hint }),
		}
	})
	const testing = model.testing.includes(step.id)
	const isTrigger = event?.kind === "trigger"
	return {
		id: step.id,
		agentId: `step:${workflowId}:${step.id}`,
		title: `${numbers.get(step.id) ?? ""}. ${titleOf(step)}`,
		app: { value: step.app === "" ? null : step.app, options: [] },
		event: { value: step.event === "" ? null : step.event, options: [] },
		catalog: { apps: pickerApps, for: step.kind === "trigger" ? "trigger" : "action", recent: model.recent },
		...(app?.auth === true && event !== undefined ? {
			account: {
				label: `${app.name} account`,
				value: account?.id ?? null,
				placeholder: accounts.length === 0 ? `No ${app.name} account yet. Connect one to use this step.` : "Choose an account…",
				options: accounts.map((c) => ({ value: c.id, label: c.label, ...(c.status === "expired" ? { note: "Sign-in expired" } : {}) })),
				connectLabel: model.connecting === step.id ? "Connecting…" : accounts.length === 0 ? `Connect ${app.name}` : `Connect another ${app.name} account`,
				...(account?.status === "expired" ? { reconnect: `This ${app.name} account can’t be used: ${account.reason ?? "its sign-in expired."}` } : {}),
			},
		} : {}),
		fields,
		data: dataFor(steps, step.id, numbers),
		...(event === undefined ? {} : {
			test: {
				...(testing ? { status: "running" as const } : step.test === null ? {} : { status: step.test.status }),
				note: event.testNote ?? (isTrigger ? "Finds recent records to use as sample data for later steps." : "Runs with the sample data shown in the fields."),
				...(step.test?.stale === true ? { stale: true } : {}),
				...(step.test?.error === undefined ? {} : { error: step.test.error }),
				// a trigger finds records to choose from; until its first test there are none to show
				...(isTrigger && event.samples !== undefined
					? { samples: { value: step.sample, options: step.test === null ? [] : event.samples.map((r) => ({ id: r.id, label: r.label, detail: r.detail })) } }
					: {}),
				// the chosen record, as data later steps map from
				...(isTrigger && step.test?.status === "succeeded" && event.outputs.length > 0
					? { fields: event.outputs.map((o) => ({ label: o.label, value: outputOf(step)[o.path] ?? o.sample })) }
					: {}),
				...(!isTrigger && step.test?.status === "succeeded"
					? {
							fields: event.outputs.map((o) => ({ label: o.label, value: step.test?.output[o.path] ?? o.sample })),
							output: JSON.stringify(step.test.output, null, 2),
						}
					: {}),
			},
		}),
		can: ["test", "connect", "rename", "change"],
		// a step just added opens on the catalog, ready to type
		...(step.app === "" ? { autoFocus: true } : {}),
		outcome: model.connecting === step.id ? { _tag: "Pending", request: "connect" } : null,
	}
}

/** The setup of a path: its name and its rules. */
const pathSetupOf = (path: Path, owner: Step, steps: ReadonlyArray<Step>, numbers: ReadonlyMap<string, string>, workflowId: string): StepPanelProps => {
	const last = owner.paths.at(-1)?.id === path.id
	return {
		id: path.id,
		agentId: `path:${workflowId}:${path.id}`,
		title: path.label,
		app: { value: "path", options: [] },
		event: { value: "rule", options: [] },
		catalog: { apps: [pathApp], for: "action" },
		fields: [{
			id: "conditions", label: "Run this path if", kind: "conditions", value: path.conditions, operators,
			...(last ? { hint: "The last path is the fallback: with no rules, it runs when no other path matches." } : { required: true }),
		}],
		data: dataFor(steps, path.id, numbers),
		can: ["rename"],
	}
}

const markStale = (s: Step): Step => (s.test === null ? s : { ...s, test: { ...s.test, stale: true } })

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
		versions: { query: ListVersions, args: ({ props, model }) => (model.versions.open ? { id: props.id } : undefined) },
	},
	restore: (model) => ({
		...model, draft: null, saving: 0, testingWorkflow: false, testing: [], connecting: null, settingOn: false, notice: null,
		publish: { state: "closed" as const, note: "", problems: [] }, versions: { open: false, restoring: null }, details: null,
		assistant: { ...model.assistant, asking: false, outcomes: [] },
	}),
}).make({
	init: ($) => ({
		selected: $.props.step ?? null, detail: $.props.step !== undefined, draft: null, nextId: 1, saving: 0, testingWorkflow: false, testing: [],
		connecting: null, publish: { state: "closed", note: "", problems: [] }, settingOn: false, notice: null,
		versions: { open: false, restoring: null }, details: null, recent: [], assistant: { open: false, mode: "build", asking: false, outcomes: [] },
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
			$.evolve({ ...extra, draft: next, saving: (n) => n + 1 }).run(SaveSteps.make({ id, steps: next }))
		const fresh = (prefix: string, n: number) => `${prefix}-${n}`
		switch (message._tag) {
			case "Selected":
				return findStep(steps, message.step) === undefined ? m : $.evolve({ selected: message.step, detail: true, publish: { state: "closed", note: "", problems: [] }, assistant: (a) => ({ ...a, open: false }) })
			case "SelectedPath":
				return findPath(steps, message.path) === undefined ? m : $.evolve({ selected: message.path, detail: true, publish: { state: "closed", note: "", problems: [] }, assistant: (a) => ({ ...a, open: false }) })
			case "ClickedBackToSteps":
				return $.evolve({ detail: false })
			case "Added": {
				const step = emptyStep(fresh("step", m.nextId), message.path === ROOT && message.index === 0 ? "trigger" : "action")
				return edit(editSequence(steps, message.path, (seq) => [...seq.slice(0, message.index), step, ...seq.slice(message.index)]), {
					selected: step.id, detail: true, nextId: m.nextId + 1, assistant: { ...m.assistant, open: false },
				})
			}
			case "AddedPath": {
				const owner = findStep(steps, message.step)
				if (owner === undefined) return m
				const path: Path = { id: fresh("path", m.nextId), label: `Path ${letters[owner.paths.length] ?? owner.paths.length + 1}`, conditions: emptyConditions, steps: [] }
				// a new path goes before the fallback, which stays last
				const paths = owner.paths.length >= 2 ? [...owner.paths.slice(0, -1), path, owner.paths.at(-1)!] : [...owner.paths, path]
				return edit(editStep(steps, owner.id, (s) => ({ ...s, paths })), { selected: path.id, detail: true, nextId: m.nextId + 1 })
			}
			case "Moved":
				return edit(editSequence(steps, message.path, (seq) => {
					const next = [...seq]
					next.splice(message.to, 0, ...next.splice(message.from, 1))
					return next[0]?.kind !== "trigger" && message.path === ROOT && seq[0]?.kind === "trigger" ? seq : next
				}))
			case "Removed": {
				const place = placeOf(steps, message.step)
				if (place === undefined || findStep(steps, message.step)?.kind === "trigger") return m
				const removed = findStep(steps, message.step)
				const gone = new Set([message.step, ...(removed === undefined ? [] : allPaths([removed]).map((p) => p.id))])
				return edit(editSequence(steps, place.path, (seq) => seq.filter((s) => s.id !== message.step)), {
					selected: m.selected !== null && gone.has(m.selected) ? null : m.selected,
					detail: m.selected !== null && gone.has(m.selected) ? false : m.detail,
				})
			}
			case "Duplicated": {
				const place = placeOf(steps, message.step)
				const original = findStep(steps, message.step)
				if (place === undefined || original === undefined || original.kind === "trigger") return m
				let n = m.nextId
				const [copy] = copySteps([original], (old) => `${old}-copy-${n++}`)
				return edit(editSequence(steps, place.path, (seq) => [...seq.slice(0, place.index + 1), { ...copy!, title: `${titleOf(original)} (copy)` }, ...seq.slice(place.index + 1)]), {
					nextId: n, selected: copy!.id, detail: true,
				})
			}
			case "Disabled":
				return edit(editStep(steps, message.step, (s) => ({ ...s, disabled: message.disabled })))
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
				const app = appOf(message.app)
				const event = eventOf(message.app, message.event)
				if (app === undefined || event === undefined) return m
				const kind = kindOf(message.app, message.event)
				const account = app.auth ? (connections.find((c) => c.app === app.id && c.status === "connected")?.id ?? null) : null
				const n = m.nextId
				// Paths end their sequence: the steps that followed move into the first path, so nothing
				// hangs below the branches with no way to tell which path reaches it
				const place = placeOf(steps, message.id)
				const splitting = kind === "paths" && (findStep(steps, message.id)?.paths.length ?? 0) < 2 && place !== undefined
				const after = splitting ? (findPath(steps, place.path)?.steps ?? (place.path === ROOT ? steps : [])).slice(place.index + 1) : []
				const trimmed = after.length === 0 ? steps : editSequence(steps, place!.path, (seq) => seq.slice(0, place!.index + 1))
				return edit(editStep(trimmed, message.id, (s) => ({
					...s, kind, app: app.id, event: event.id, account, title: null, test: null, sample: null,
					fields: Object.fromEntries(event.fields.flatMap((f) => (f.kind === "boolean" ? [[f.id, "false"]] : f.kind === "conditions" ? [[f.id, emptyConditions]] : []))),
					paths: kind === "paths"
						? (s.paths.length >= 2 ? s.paths : [
							{ id: fresh("path", n), label: "Path A", conditions: emptyConditions, steps: after },
							{ id: fresh("path", n + 1), label: "Everything else", conditions: emptyConditions, steps: [] },
						])
						: kind === "loop"
							? (s.paths.length === 1 ? s.paths : [{ id: fresh("path", n), label: "For each item", conditions: emptyConditions, steps: s.paths.flatMap((p) => p.steps) }])
							// a new app or event keeps the step's error handler
							: handlesErrors(kind) && handlesErrors(s.kind) ? s.paths : [],
				})), { nextId: n + 2, recent: [app.id, ...m.recent.filter((r) => r !== app.id)].slice(0, 4) })
			}
			case "PickedAccount":
				return edit(editStep(steps, message.id, (s) => markStale({ ...s, account: message.account })))
			case "RequestedConnectAccount": {
				const step = findStep(steps, message.id)
				return step === undefined || m.connecting !== null ? m
					: $.evolve({ connecting: step.id }).run(ConnectAccount.make({ step: step.id, app: step.app, account: message.account }).pipe(Command.afterRefetch("3 seconds")))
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
					: $.evolve({ testing: (t) => [...t, step.id] }).run(TestStep.make({ id, step: step.id, steps, at: $.props.now }))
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
			case "SucceededTestStep": {
				const event = (() => {
					const s = findStep(steps, message.step)
					return s === undefined ? undefined : eventOf(s.app, s.event)
				})()
				return $.evolve({
					testing: (t) => t.filter((x) => x !== message.step),
					draft: editStep(steps, message.step, (s) => ({
						...s, test: message.result,
						sample: event?.samples === undefined ? s.sample : event.samples.some((r) => r.id === s.sample) ? s.sample : (event.samples[0]?.id ?? null),
					})),
				})
			}
			case "ClickedTestWorkflow":
				return m.testingWorkflow || workflow === undefined ? m
					: $.evolve({ testingWorkflow: true }).run(TestWorkflow.make({ id, steps, at: $.props.now }).pipe(Command.afterRefetch("3 seconds")))
			case "SucceededTestWorkflow":
				return $.evolve({ testingWorkflow: false }).run(Router.push(WorkflowRoute, runRoute(id, message.run)).pipe(Command.asNoop))
			case "ClickedPublish":
				return workflow === undefined ? m : $.evolve({ publish: { state: "open", note: "", problems: publishProblemsOf(steps, connections) } })
			case "UpdatedPublishNote":
				return $.evolve({ publish: (p) => ({ ...p, note: message.note }) })
			case "SubmittedPublish":
				return m.publish.state !== "open" || m.publish.problems.length > 0 ? m
					: $.evolve({ publish: (p) => ({ ...p, state: "sending" }) }).run(PublishWorkflow.make({ id, steps, note: m.publish.note, at: $.props.now }).pipe(Command.afterRefetch("3 seconds")))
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
					: $.evolve({ versions: { open: false, restoring: null }, draft: null, saving: (n) => n + 1 }).run(RestoreVersion.make({ id, version: message.version }).pipe(Command.afterRefetch("3 seconds")))
			case "ConfirmedRestore":
				return m.versions.restoring === null ? m
					: $.evolve({ versions: { open: false, restoring: null }, draft: null, saving: (n) => n + 1, selected: null })
						.run(RestoreVersion.make({ id, version: m.versions.restoring }).pipe(Command.afterRefetch("3 seconds")))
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
					.run(AskAssistant.make({ id, text: message.text, mode: m.assistant.mode, at: $.props.now }).pipe(Command.afterRefetch("3 seconds")))
			case "CompletedAskAssistant":
				return $.evolve({ assistant: (a) => ({ ...a, asking: false }) })
			// the service applies an accepted change to the stored steps; show those once they're back
			case "AnsweredAssistant":
				return $.run(AnswerAssistant.make({ id, answer: message.answer, changes: message.changes, request: message.request }).pipe(Command.afterRefetch("3 seconds")))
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
		const savedText = saving ? "Saving…" : workflow === undefined ? "" : live === null ? "Draft saved" : workflow.changed ? `Draft saved · v${live} is live` : `v${live} is live`
		const publishing = model.publish
		const versions = AsyncResult.getOrElse(h.queries.versions, () => [] as ReadonlyArray<Version>)
		const backButton = h.div.attrs(sx(styles.back)).children(Button(h, { size: "sm", emphasis: "ghost" }).on("click", WorkflowPageMessage.ClickedBackToSteps())
			.children(h.span.attrs({ "aria-hidden": "true" }).children("‹ "), "Back to steps"))

		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR,
				trail: [{ label: "Workflows", href: home }, { label: workflow?.title ?? "Workflow" }],
				actions: [
					h.span.attrs({ role: "status", ...sx(frame.pill, styles.saved) }).children(savedText),
					Toggle(h, { pressed: panel.open, size: "sm" }).attrs({ "aria-label": "Assistant" }).on("click", WorkflowPageMessage.ToggledAssistant())
						.children(FrameIcon(h, "chat"), h.span.attrs(sx(styles.label)).children("Assistant")),
					Button(h, { size: "sm" }).attrs({ "aria-label": "Test workflow", disabled: model.testingWorkflow || workflow === undefined ? "" : undefined })
						.on("click", WorkflowPageMessage.ClickedTestWorkflow()).children(FrameIcon(h, "pulse"), h.span.attrs(sx(styles.label)).children(model.testingWorkflow ? "Testing…" : "Test")),
					Button(h, { tone: "primary", size: "sm" }).attrs({ disabled: workflow === undefined || publishing.state === "sending" ? "" : undefined })
						.on("click", WorkflowPageMessage.ClickedPublish()).children(live === null ? "Publish" : workflow?.changed === true ? "Publish changes" : "Publish"),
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
						live, changed: workflow.changed, onEdit: WorkflowPageMessage.ClickedDetails(),
						aside: [
							h.span.attrs(sx(styles.onSwitch)).children(
								Switch(h, {
									checked: workflow.status === "on", size: "sm", disabled: live === null || model.settingOn,
									label: live === null ? "Off until published" : workflow.status === "on" ? "On" : "Off",
									onToggle: (on) => WorkflowPageMessage.ToggledOn({ on }),
								}),
							),
							Button(h, { size: "sm", emphasis: "ghost" }).attrs({ "aria-label": "Versions" }).on("click", WorkflowPageMessage.ClickedVersions()).children(FrameIcon(h, "clock"), h.span.attrs(sx(styles.label)).children("Versions")),
						],
					}),
					h.div.key("notice").attrs({ ...sx(liveRegion.quiet), role: "status" }).children(model.notice !== null ? Callout(h, { tone: "neutral" }, model.notice) : null),
					h.div.attrs(sx(styles.split)).children(
						h.div.attrs(sx(styles.canvas, model.detail && styles.canvasAway)).children(FlowDiagram(h, { key: "canvas", props: {
							id: workflow.id, agentId: `canvas:${workflow.id}`, label: "Workflow steps", selected: model.detail || model.selected !== null ? selected : null,
							can: ["add", "move", "remove", "duplicate", "disable"], maxSteps: 60,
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
								AssistantPanel(h, {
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
										props: setupOf(step, steps, numbers, connections, model, workflow.id),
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
												props: pathSetupOf(path, pathOwner, steps, numbers, workflow.id),
												onEmit: only({
													RequestedField: ({ id, field, value }) => WorkflowPageMessage.UpdatedField({ id, field, value }),
													RequestedRename: ({ id, title }) => WorkflowPageMessage.Renamed({ id, title }),
													RequestedContinue: ({ id }) => WorkflowPageMessage.ContinuedStep({ id }),
												}),
											}),
											pathOwner.paths.length > 2 &&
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
										const label = s !== undefined ? `${numbers.get(s.id) ?? ""}. ${titleOf(s)}` : (findPath(steps, p.step)?.label ?? p.step)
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
								FormField(h, { id: "publish-note", label: "What changed (optional)" }, (attrs) =>
									Textarea(h).attrs({ ...attrs, rows: "3", placeholder: "Post big leads in #new-accounts" }).value(publishing.note)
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
							...versions.map((v) =>
								h.li.key(String(v.number)).attrs(sx(styles.version)).children(
									h.div.children(
										h.div.attrs(sx(styles.versionHead)).children(`Version ${v.number}`, v.number === live && StatusBadge(h, { tone: "success", label: "Live" })),
										h.div.attrs(sx(styles.versionMeta)).children(`${v.by} · `, h.time.attrs({ datetime: v.at }).children(formatDateTime(v.at, { timeZone }))),
										v.note !== "" && h.p.attrs(sx(styles.versionNote)).children(v.note),
									),
									Button(h, { size: "sm" }).attrs({ "aria-label": `Edit from version ${v.number}` })
										.on("click", WorkflowPageMessage.ClickedRestore({ version: v.number })).children("Edit from here"),
								),
							),
						),
					})),
				],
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
	Layer.mergeAll(GetWorkflow.layer, GetAssistant.layer, ListConnections.layer, ListVersions.layer, SaveSteps.layer, TestStep.layer, TestWorkflow.layer,
		ConnectAccount.layer, PublishWorkflow.layer, SetWorkflowOn.layer, NewTriggerAddress.layer, RestoreVersion.layer, UpdateWorkflow.layer, AskAssistant.layer, AnswerAssistant.layer)
		.pipe(Layer.provide(WorkflowsLive)),
))
