import { Query } from "effect/ui"
import { Schema } from "effect"
import { ProposedChange } from "../../../domain/Proposal.ts"
import { Actor } from "../../../domain/Actor.ts"
import { ApprovalField, ApprovalState } from "../../../domain/Approval.ts"
import { FlowStepKind, handlesErrors } from "../../../domain/Flow.ts"
import { conditionsHold, conditionsOf, type MapperConditions, ruleGroups, ruleHolds } from "../../../domain/Conditions.ts"
import { RunStep, RunSummary } from "../../../domain/Run.ts"
import { RunPolicy } from "../../../domain/RunPolicy.ts"
import { ConversationMessage } from "../../../Conversation.core.ts"
import { ReplayField } from "../../../ReplayInput.core.ts"
import { SharingPolicy } from "../../../domain/ConnectionSharing.ts"
import { CaseResult } from "../../../domain/AiStepQuality.ts"
import { aiOutputs, aiProblem } from "./AiSteps.ts"
import { emailOutputs, emailProblem, emailValues } from "./EmailIn.ts"
import { turnsProblem } from "../../../domain/AgentTools.ts"
import { appOf, type Connection, eventOf, type OutputSpec, fieldShown, operatorLabel, requestOutput, requestProblem, scheduleOf } from "./Apps.ts"
import { parseClock, scheduleSentence } from "../../../domain/Schedule.ts"
import { formatMoney, formatNumber } from "../../../domain/Format.ts"
import { fieldKey } from "../../../domain/PastedRecords.ts"

// The workflow builder's nouns. A workflow is a trigger and the steps after it; a paths step
// carries its paths and a loop its body, each a sequence of steps. The steps here are the draft;
// publishing makes them a numbered version, and only a published workflow can be on. A run is one
// execution, made of steps with what each was given and returned.

/** What a step's test returned, and whether the step changed since. */
export const StepTest = /* @__PURE__ */ Schema.Struct({
	status: Schema.Literals(["succeeded", "failed"]),
	at: Schema.String,
	/** what it returned, by output path */
	output: Schema.Record(Schema.String, Schema.String),
	/** what it was given, by field id, with the samples in place */
	input: Schema.Record(Schema.String, Schema.String),
	error: Schema.optional(Schema.String),
	stale: Schema.Boolean,
	/** an AI step's test cases, each on each model it names */
	cases: Schema.optional(Schema.Array(CaseResult)),
	/** how many times an AI step asked its model again after a bad reply */
	retried: Schema.optional(Schema.Number),
})
export type StepTest = typeof StepTest.Type

export interface Step {
	readonly id: string
	readonly kind: FlowStepKind
	/** the app or tool, "" until chosen */
	readonly app: string
	/** what it does in the app, "" until chosen */
	readonly event: string
	readonly account: string | null
	/** a name the builder gave it; the event's name otherwise */
	readonly title: string | null
	/** each field's value, with `{{step.path}}` where it uses earlier data */
	readonly fields: Readonly<Record<string, string>>
	/** turned off: runs pass over it */
	readonly disabled: boolean
	readonly test: StepTest | null
	/** the trigger's sample record, which later steps map from */
	readonly sample: string | null
	/** a paths step's paths, a loop's one body, or the one error handler of a step that can fail */
	readonly paths: ReadonlyArray<Path>
}
export interface Path {
	readonly id: string
	readonly label: string
	/** the rules, as the conditions field writes them */
	readonly conditions: string
	readonly steps: ReadonlyArray<Step>
}
export const Step: Schema.Codec<Step> = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	kind: FlowStepKind,
	app: Schema.String,
	event: Schema.String,
	account: Schema.NullOr(Schema.String),
	title: Schema.NullOr(Schema.String),
	fields: Schema.Record(Schema.String, Schema.String),
	disabled: Schema.Boolean,
	test: Schema.NullOr(StepTest),
	sample: Schema.NullOr(Schema.String),
	paths: Schema.Array(Schema.suspend((): Schema.Codec<Path> => Path)),
})
export const Path: Schema.Codec<Path> = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	conditions: Schema.String,
	steps: Schema.Array(Schema.suspend((): Schema.Codec<Step> => Step)),
})

export const WorkflowStatus = /* @__PURE__ */ Schema.Literals(["draft", "on", "off"])
export type WorkflowStatus = typeof WorkflowStatus.Type
export const statusLabel: Readonly<Record<WorkflowStatus, string>> = { draft: "Draft", on: "On", off: "Off" }

/** What someone may do in a folder, or with a workflow: see it, change it, or also share it. */
export const Access = /* @__PURE__ */ Schema.Literals(["viewer", "editor", "owner"])
export type Access = typeof Access.Type

export const Version = /* @__PURE__ */ Schema.Struct({
	number: Schema.Number,
	at: Schema.String,
	by: Schema.String,
	note: Schema.String,
	steps: Schema.Array(Step),
})
export type Version = typeof Version.Type

export const Workflow = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	title: Schema.String,
	description: Schema.String,
	/** draft until it's first published; then on or off */
	status: WorkflowStatus,
	/** the draft being edited */
	steps: Schema.Array(Step),
	/** the live version's number, or null before the first publish */
	live: Schema.NullOr(Schema.Number),
	/** the draft differs from the live version */
	changed: Schema.Boolean,
	/** email the builder when a run fails */
	alerts: Schema.Boolean,
	/** what it does on its own when runs fail: retry, turn off, stop over a budget */
	policy: RunPolicy,
	/** why the policy turned it off, until someone turns it on again */
	paused: Schema.NullOr(Schema.String),
	/** which of its trigger addresses is current; a new address counts up, and the old one stops working */
	addressVersion: Schema.Number,
	/** the folder it's filed in */
	folder: Schema.String,
	/** what the person looking may do with it; set as it's read, and left out means they may change it */
	access: Schema.optional(Access),
	/** who built it and hears about it */
	owner: Schema.String,
})
export type Workflow = typeof Workflow.Type

/** A workflow in the list: what it is, and how its runs went. */
/** Whether a workflow starts when another calls it, so a Call a workflow step can choose it. */
export const isCallable = (steps: ReadonlyArray<Step>) => steps[0]?.app === "subflow" && steps[0].event === "called"

export const WorkflowSummary = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	title: Schema.String,
	description: Schema.String,
	status: WorkflowStatus,
	folder: Schema.String,
	owner: Schema.String,
	/** what the person looking may do with it */
	access: Schema.optional(Access),
	/** the live version, or null before the first publish; `changed` when the draft differs */
	live: Schema.NullOr(Schema.Number),
	changed: Schema.Boolean,
	steps: Schema.Number,
	runs: Schema.Number,
	lastRun: Schema.NullOr(Schema.Struct({ status: Schema.String, startedAt: Schema.String })),
	apps: Schema.Array(Schema.String),
	/** it starts when another workflow calls it */
	callable: Schema.optional(Schema.Boolean),
	/** steps that need setup before it can be published */
	problems: Schema.Number,
	/** failed runs nobody has replayed yet */
	failing: Schema.Number,
	/** tasks its runs used this month */
	tasks: Schema.Number,
})
export type WorkflowSummary = typeof WorkflowSummary.Type

/** A folder workflows are filed in. */
/** Someone the folder names, with their own access. */
export const FolderShare = /* @__PURE__ */ Schema.Struct({ member: Schema.String, role: Schema.Literals(["viewer", "editor"]) })
export type FolderShare = typeof FolderShare.Type

export const Folder = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	/** the member who owns it, and shares it */
	owner: Schema.String,
	/** what everyone else in the workspace may do in it */
	everyone: Schema.Literals(["viewer", "editor"]),
	/** people it names with their own access, over `everyone` */
	shares: Schema.Array(FolderShare),
	/** what the person looking may do in it; set as the folder is read */
	access: Schema.optional(Access),
})
export type Folder = typeof Folder.Type

/** The workspace's people, to share folders with. */
export const people: ReadonlyArray<Actor> = [
	{ id: "tariq", name: "Tariq Hassan", kind: "person" },
	{ id: "priya", name: "Priya Sethi", kind: "person" },
	{ id: "dev", name: "Dev Patel", kind: "person" },
	{ id: "jonah", name: "Jonah Okafor", kind: "person" },
	{ id: "amara", name: "Amara Nwosu", kind: "person" },
]
export const personName = (id: string) => people.find((p) => p.id === id)?.name ?? id

const rank: Readonly<Record<Access, number>> = { viewer: 1, editor: 2, owner: 3 }

/** What `member` may do in a folder: its owner everything, someone it names their role, anyone else what everyone gets. */
export const folderAccess = (folder: Pick<Folder, "owner" | "everyone" | "shares">, member: string): Access =>
	folder.owner === member ? "owner" : (folder.shares.find((s) => s.member === member)?.role ?? folder.everyone)

/** What someone may do with a workflow: its owner may change it wherever it's filed; anyone else, what the folder allows. */
export const workflowAccess = (inFolder: Access, ownsIt: boolean): Access => (ownsIt ? "owner" : inFolder)
export const mayEdit = (access: Access | undefined) => access === undefined || rank[access] >= rank.editor
export const mayShare = (access: Access | undefined) => access === "owner"

/** Why someone can only look, to show where the controls would be. */
export const viewOnlyReason = (folder: Pick<Folder, "owner" | "name"> | undefined) =>
	folder === undefined ? "View only." : `View only. ${personName(folder.owner)} shares ${folder.name}; ask them for edit access.`

/** The change can't be made by the person asking. */
export class NotAllowed extends Schema.TaggedError<NotAllowed>()("NotAllowed", { reason: Schema.String }) {}

/** A change to who a folder is shared with. */
export const FolderChange = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Add", { member: Schema.String, role: Schema.Literals(["viewer", "editor"]) }),
	Schema.TaggedStruct("Role", { member: Schema.String, role: Schema.Literals(["viewer", "editor"]) }),
	Schema.TaggedStruct("Remove", { member: Schema.String }),
	Schema.TaggedStruct("Everyone", { role: Schema.Literals(["viewer", "editor"]) }),
])
export type FolderChange = typeof FolderChange.Type

/** How failed runs are handled across the workspace. */
export const RunSettings = /* @__PURE__ */ Schema.Struct({
	/** replay a run once, 5 minutes later, when it failed for a reason that passes: a time-out, a rate limit */
	autoreplay: Schema.Boolean,
	/** email the workflow's owner about each failed run, once a day, or not at all */
	notify: Schema.Literals(["each", "daily", "off"]),
	/** also post failed runs in Team Chat's #automation-alerts */
	chatAlerts: Schema.Boolean,
})
export type RunSettings = typeof RunSettings.Type

/** Every workflow paused at once: nothing new starts until someone resumes them. Each workflow keeps its own on or off. */
export const WorkspacePause = /* @__PURE__ */ Schema.Struct({ by: Actor, at: Schema.String, reason: Schema.String })
export type WorkspacePause = typeof WorkspacePause.Type

export const Workspace = /* @__PURE__ */ Schema.Struct({
	paused: Schema.NullOr(WorkspacePause),
	/** apps an admin turned off: no step that uses one runs, in any workflow */
	blocked: Schema.optional(Schema.Array(Schema.String)),
	/** who may share a connection with the workspace */
	sharing: SharingPolicy,
})
export type Workspace = typeof Workspace.Type

/** The refusal a run gets while every workflow is paused. */
export const pausedReason = (pause: WorkspacePause) => `Every workflow is paused: ${pause.reason}`

/** What can start a workflow: its trigger, where it listens, and when it last fired. */
export const TriggerEntry = /* @__PURE__ */ Schema.Struct({
	workflow: Schema.String,
	title: Schema.String,
	status: WorkflowStatus,
	/** the trigger's app id, for its mark */
	app: Schema.String,
	/** the trigger in words: "New form response", "Every weekday at 9:00 AM" */
	summary: Schema.String,
	/** the webhook URL or email address it listens at, if it has one */
	address: Schema.NullOr(Schema.Struct({ kind: Schema.Literals(["webhook", "email"]), address: Schema.String })),
	/** its newest run that wasn't a test */
	lastFired: Schema.NullOr(Schema.String),
	/** why the run policy turned it off, until someone turns it on */
	paused: Schema.NullOr(Schema.String),
})
export type TriggerEntry = typeof TriggerEntry.Type

/** A run in the workspace's history, with the workflow it belongs to. */
export const HistoryEntry = /* @__PURE__ */ Schema.Struct({
	workflow: Schema.String,
	run: RunSummary,
	/** what its trigger received, as text, so a search finds a run by its data: "Halcyon Health · finance@halcyon.example" */
	data: Schema.optional(Schema.String),
})

/**
 * A run that waits for someone: it failed or was refused, it wasn't a test, and nobody has replayed
 * it. The sidebar's count, the status bar and the history's Failed filter all count these.
 */
export const needsLook = (run: { readonly status: string; readonly test?: boolean | undefined; readonly replayCount?: number | undefined }) =>
	(run.status === "failed" || run.status === "refused") && run.test !== true && (run.replayCount ?? 0) === 0
export type HistoryEntry = typeof HistoryEntry.Type

/** Tasks used this month against the plan's limit, and by workflow. */
export const TaskUsage = /* @__PURE__ */ Schema.Struct({
	used: Schema.Number,
	limit: Schema.Number,
	plan: Schema.String,
	byWorkflow: Schema.Array(Schema.Struct({ id: Schema.String, title: Schema.String, tasks: Schema.Number, runs: Schema.Number })),
})
export type TaskUsage = typeof TaskUsage.Type

/** A workflow to start from, in the templates gallery. */
export const WorkflowTemplate = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	title: Schema.String,
	description: Schema.String,
	category: Schema.String,
	/** the apps its steps use, by name */
	apps: Schema.Array(Schema.String),
	steps: Schema.Number,
	/** how many teams use it: a hint at what's proven */
	uses: Schema.Number,
	/** a team template was saved from one of this workspace's workflows; a starter ships with the app */
	team: Schema.optional(Schema.Struct({ author: Schema.String, at: Schema.String, canRemove: Schema.Boolean })),
})
export type WorkflowTemplate = typeof WorkflowTemplate.Type

/** The categories a team template can go in. */
export const TEMPLATE_CATEGORIES = ["Sales", "Support", "Finance", "Operations", "AI"] as const

/** What a team template is saved with. */
export const TemplateInput = /* @__PURE__ */ Schema.Struct({ title: Schema.String, description: Schema.String, category: Schema.String })
export type TemplateInput = typeof TemplateInput.Type

/** A workflow that can't be saved as a template, or a template that can't be removed, and why. */
export class TemplateRefused extends Schema.TaggedError<TemplateRefused>()("TemplateRefused", { reason: Schema.String }) {}

/** The templates gallery: it refreshes when a team template is saved or removed. */
export const TemplatesTag = Query.Tag("automation-builder/templates")

/** Why a team template can't be saved with this name, against the templates there are. */
export const templateProblem = (input: TemplateInput, templates: ReadonlyArray<WorkflowTemplate>): string | undefined => {
	const title = input.title.trim()
	if (title === "") return "Give the template a name."
	if (title.length > 80) return "Keep the name under 80 characters."
	if (templates.some((t) => t.team !== undefined && t.title.toLowerCase() === title.toLowerCase())) return "Your team already has a template with that name."
	return undefined
}

/** One run with its steps, for the run's detail. */
/** A run, its steps, and what its trigger received, field by field, to replay with changes. */
export const RunRecord = /* @__PURE__ */ Schema.Struct({ run: RunSummary, steps: Schema.Array(RunStep), input: Schema.Array(ReplayField) })
export type RunRecord = typeof RunRecord.Type

/**
 * What the assistant found when it looked at a failed run: why it failed, and the fix. Runs that fail
 * the same way (the same `reason`) share it. The fix is a change to a step's field in the draft (also
 * proposed in the assistant's thread), a replay for a failure that passes, reconnecting an account,
 * or something to do outside the workflow.
 */
export const RunFix = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** the run it looked at */
	run: Schema.String,
	/** the run's failure, word for word */
	reason: Schema.String,
	at: Schema.String,
	/** the fix in a line: "Choose “Event sign-ups (archive)” in step 2" */
	title: Schema.String,
	/** what went wrong, and what the fix does */
	why: Schema.String,
	remedy: Schema.Union([
		Schema.TaggedStruct("Change", {
			/** the proposed change in the assistant's thread */
			change: Schema.String,
			step: Schema.String,
			/** the field's label, and its value before and after, as people read them */
			field: Schema.String,
			before: Schema.String,
			after: Schema.String,
		}),
		Schema.TaggedStruct("Replay", {}),
		Schema.TaggedStruct("Reconnect", { step: Schema.String }),
		Schema.TaggedStruct("Elsewhere", {}),
	]),
	status: Schema.Literals(["pending", "accepted", "dismissed"]),
})
export type RunFix = typeof RunFix.Type

/** The fix for this failed run: the newest one for its failure. */
export const fixFor = (fixes: ReadonlyArray<RunFix>, run: { readonly status: string; readonly reason?: string | undefined }) =>
	run.status === "failed" && run.reason !== undefined ? fixes.find((f) => f.reason === run.reason) : undefined

/** The assistant beside a workflow: what was said, the changes it proposes to the steps, and its fixes for failed runs, newest first. */
export const AssistantState = /* @__PURE__ */ Schema.Struct({ messages: Schema.Array(ConversationMessage), changes: Schema.Array(ProposedChange), fixes: Schema.Array(RunFix) })
export type AssistantState = typeof AssistantState.Type

export class WorkflowNotFound extends Schema.TaggedError<WorkflowNotFound>()("WorkflowNotFound", { id: Schema.String }) {}
/** The approval was already answered, or its run is gone. */
export class ApprovalGone extends Schema.TaggedError<ApprovalGone>()("ApprovalGone", { id: Schema.String }) {}
/** Publishing was refused: these steps need setup first. */
export class NotReadyToPublish extends Schema.TaggedError<NotReadyToPublish>()("NotReadyToPublish", {
	problems: Schema.Array(Schema.Struct({ step: Schema.String, text: Schema.String })),
}) {}
/** A workflow that was never published can't be turned on. */
export class NeverPublished extends Schema.TaggedError<NeverPublished>()("NeverPublished", {}) {}

export const WorkflowsTag = Query.Tag("automation-builder/workflows")
export const RunsTag = Query.Tag("automation-builder/runs")
export const ApprovalsTag = Query.Tag("automation-builder/approvals")

/** A run waiting on a person: an approval step asked, and the run continues when they answer. */
export const ApprovalRequest = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	workflow: Schema.String,
	workflowTitle: Schema.String,
	run: Schema.String,
	step: Schema.String,
	/** what to approve, with the run's data in place: "Invoice Halcyon Health for $28,800" */
	title: Schema.String,
	fields: Schema.Array(ApprovalField),
	approver: Actor,
	/** when the run asked, ISO 8601 */
	at: Schema.String,
	state: ApprovalState,
})
export type ApprovalRequest = typeof ApprovalRequest.Type

/** An event the workflow kept instead of running: it was off when the event arrived, or it came in a send of more records than run at once. */
export const HeldRun = /* @__PURE__ */ Schema.Struct({ id: Schema.String, at: Schema.String, label: Schema.String, cause: Schema.Literals(["off", "send"]) })
export type HeldRun = typeof HeldRun.Type

/** Why a workflow's held events wait, in a sentence. */
export const heldReason = (held: ReadonlyArray<HeldRun>): string =>
	held.every((e) => e.cause === "send") ? "Sent with more records than run at once."
		: held.every((e) => e.cause === "off") ? "They arrived while the workflow was off."
			: "Some arrived while the workflow was off; some were sent with more records than run at once."

/** How many records of one send run at once; the rest wait as held runs, for a person to run or discard. */
export const SEND_AT_ONCE = 25
/** The most records one send takes. */
export const SEND_MAX = 500

/** Records a person sent through a workflow, one run each, as if its trigger had just seen them. */
export const RecordSend = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	workflow: Schema.String,
	title: Schema.String,
	at: Schema.String,
	by: Schema.String,
	total: Schema.Number,
	started: Schema.Number,
	held: Schema.Number,
})
export type RecordSend = typeof RecordSend.Type

/** What became of a send's records, in a sentence. */
export const sendSummary = (send: Pick<RecordSend, "total" | "started" | "held">): string => {
	const parts = [`${formatNumber(send.started)} started`, ...(send.held > 0 ? [`${formatNumber(send.held)} held for you to run`] : [])]
	return `${formatNumber(send.total)} ${send.total === 1 ? "record" : "records"}: ${parts.join(", ")}.`
}
export const AssistantTag = Query.Tag("automation-builder/assistant")
export const ConnectionsTag = Query.Tag("automation-builder/connections")
export const FoldersTag = Query.Tag("automation-builder/folders")
export const SettingsTag = Query.Tag("automation-builder/settings")
export const WorkspaceTag = Query.Tag("automation-builder/workspace")

/** The person building, and the builder's assistant. With sign-in, `builder` comes from the session. */
export const builder: Actor = { id: "tariq", name: "Tariq Hassan", kind: "person" }
export const assistant: Actor = { id: "relay-assistant", name: "Relay", kind: "agent" }

// ---------------------------------------------------------------------------
// Steps as a tree
// ---------------------------------------------------------------------------

/** A new step: nothing chosen yet. */
export const emptyStep = (id: string, kind: "trigger" | "action" = "action"): Step => ({
	id, kind, app: "", event: "", account: null, title: null, fields: {}, disabled: false, test: null, sample: null, paths: [],
})
export const emptyConditions = JSON.stringify({ match: "all", rules: [{ left: "", op: "", right: "" }] } satisfies MapperConditions)

/** Every step, depth first, in the order a run meets them. */
/** How deep workflows may call each other in one run; a run stops there, as a loop would never end. */
export const MAX_CALL_DEPTH = 5

/** The Call a workflow steps that run: each step and the workflow it calls. */
export const callsOf = (steps: ReadonlyArray<Step>): ReadonlyArray<{ readonly step: string; readonly target: string }> =>
	flatten(steps).filter((s) => s.app === "subflow" && s.event === "call" && !s.disabled && (s.fields["workflow"] ?? "") !== "").map((s) => ({ step: s.id, target: s.fields["workflow"]! }))

/** The workflows from `from` to `to` through their calls ("b", "c", "a"), or null when its calls never reach it. */
export const callPath = (from: string, to: string, calls: (id: string) => ReadonlyArray<string>): ReadonlyArray<string> | null => {
	const seen = new Set([from])
	const walk = (at: string, path: ReadonlyArray<string>): ReadonlyArray<string> | null => {
		if (at === to) return path
		for (const next of calls(at)) {
			if (seen.has(next)) continue
			seen.add(next)
			const found = walk(next, [...path, next])
			if (found !== null) return found
		}
		return null
	}
	return walk(from, [from])
}

/**
 * Call steps that would loop: each one whose workflow calls back to `id`, directly or through others,
 * with the loop in words ("Escalate urgent tickets → Page the on-call → Escalate urgent tickets").
 */
export const callLoops = (id: string, steps: ReadonlyArray<Step>, others: ReadonlyArray<{ readonly id: string; readonly title: string; readonly steps: ReadonlyArray<Step> }>, title: string) => {
	const titleOf = (w: string) => (w === id ? title : (others.find((o) => o.id === w)?.title ?? w))
	const calls = (w: string) => (w === id ? callsOf(steps) : callsOf(others.find((o) => o.id === w)?.steps ?? [])).map((c) => c.target)
	return callsOf(steps).flatMap((c) => {
		const path = callPath(c.target, id, calls)
		return path === null ? [] : [{ step: c.step, text: `Loops: ${[id, ...path].map(titleOf).join(" → ")}. Call a workflow that doesn’t call this one back.` }]
	})
}

export const flatten = (steps: ReadonlyArray<Step>): ReadonlyArray<Step> =>
	steps.flatMap((s) => [s, ...s.paths.flatMap((p) => flatten(p.steps))])
export const allPaths = (steps: ReadonlyArray<Step>): ReadonlyArray<Path> =>
	steps.flatMap((s) => s.paths.flatMap((p) => [p, ...allPaths(p.steps)]))
export const findStep = (steps: ReadonlyArray<Step>, id: string) => flatten(steps).find((s) => s.id === id)
export const findPath = (steps: ReadonlyArray<Step>, id: string) => allPaths(steps).find((p) => p.id === id)

/** Change one sequence, the root (`"root"`) or a path by id, wherever it is. */
export const editSequence = (
	steps: ReadonlyArray<Step>,
	path: string,
	change: (steps: ReadonlyArray<Step>) => ReadonlyArray<Step>,
): ReadonlyArray<Step> =>
	path === "root"
		? change(steps)
		: steps.map((s) =>
				s.paths.length === 0
					? s
					: { ...s, paths: s.paths.map((p) => (p.id === path ? { ...p, steps: change(p.steps) } : { ...p, steps: editSequence(p.steps, path, change) })) },
			)
/** Change one step, wherever it is. */
export const editStep = (steps: ReadonlyArray<Step>, id: string, change: (step: Step) => Step): ReadonlyArray<Step> =>
	steps.map((s) => (s.id === id ? change(s) : s.paths.length === 0 ? s : { ...s, paths: s.paths.map((p) => ({ ...p, steps: editStep(p.steps, id, change) })) }))
/** Change one path, wherever it is. */
export const editPath = (steps: ReadonlyArray<Step>, id: string, change: (path: Path) => Path | null): ReadonlyArray<Step> =>
	steps.map((s) =>
		s.paths.length === 0
			? s
			: {
					...s,
					paths: s.paths.flatMap((p) => {
						if (p.id !== id) return [{ ...p, steps: editPath(p.steps, id, change) }]
						const next = change(p)
						return next === null ? [] : [next]
					}),
				},
	)
/** The sequence holding a step, and where. */
export const placeOf = (steps: ReadonlyArray<Step>, id: string, path = "root"): { readonly path: string; readonly index: number } | undefined => {
	const index = steps.findIndex((s) => s.id === id)
	if (index !== -1) return { path, index }
	for (const s of steps) {
		for (const p of s.paths) {
			const found = placeOf(p.steps, id, p.id)
			if (found !== undefined) return found
		}
	}
	return undefined
}

const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
/** Each step's and path's number as the flow diagram shows it: 1, 2, 3A.1, 3B.1, 4.1 inside a loop. */
export const numbering = (steps: ReadonlyArray<Step>, prefix = ""): ReadonlyMap<string, string> => {
	const out = new Map<string, string>()
	steps.forEach((s, i) => {
		const n = `${prefix}${i + 1}`
		out.set(s.id, n)
		s.paths.forEach((p, k) => {
			const mark = handlesErrors(s.kind) ? "E" : (letters[k] ?? String(k + 1))
			const at = s.kind === "loop" ? `${n}.` : `${n}${mark}.`
			out.set(p.id, s.kind === "loop" ? n : `${n}${mark}`)
			for (const [id, num] of numbering(p.steps, at)) out.set(id, num)
		})
	})
	return out
}

/** Where a webhook or email trigger listens, or null for any other trigger. */
export const triggerAddressOf = (workflow: { readonly id: string; readonly addressVersion: number }, trigger: Step | undefined): { readonly kind: "webhook" | "email"; readonly address: string } | null => {
	const at = workflow.addressVersion > 1 ? `${workflow.id}-${workflow.addressVersion}` : workflow.id
	if (trigger?.app === "webhook" && trigger.event === "catch") return { kind: "webhook", address: `https://hooks.relay.example/w/${at}` }
	if (trigger?.app === "email-in") return { kind: "email", address: `${at}@in.relay.example` }
	return null
}

/** A step's error handler: the path that runs when it fails, in place of the steps after it. */
export const handlerOf = (step: Step): Path | undefined => (handlesErrors(step.kind) ? step.paths[0] : undefined)
export const handlerLabel = "If it fails"
/** What a handler maps from the step that failed: its error. */
export const ERROR_OUTPUT = "error"
export const errorSample = "The app refused the request: rate limit reached."

/** The step's name: what the builder called it, or what it does. */
/** A step's title. Given the workflow's steps, a filter says its rule: "Only continue if Stage is Won". */
export const titleOf = (step: Step, all?: ReadonlyArray<Step>) =>
	step.title ?? setupTitle(step, all) ?? eventOf(step.app, step.event)?.label ?? (step.kind === "trigger" ? "Choose a trigger" : "Choose an app and event")

/** A title from a step's setup, where it says more than its event: "Every Monday at 9:00 AM", "Wait 5 minutes". */
const setupTitle = (step: Step, all: ReadonlyArray<Step> | undefined): string | undefined => {
	if (step.app === "filter" && all !== undefined) {
		const rule = describeConditions(step.fields["conditions"] ?? "", flatten(all))
		if (rule !== undefined) return `Only continue if ${rule}`
	}
	const schedule = scheduleOf(step)
	const time = schedule === undefined ? undefined : parseClock(schedule.time)
	if (schedule !== undefined && time !== undefined) return scheduleSentence({ ...schedule, time })
	if (step.app === "delay" && step.event === "for") {
		const amount = Number(step.fields["amount"])
		const unit = step.fields["unit"] ?? ""
		if (Number.isFinite(amount) && amount > 0 && unit !== "") return `Wait ${amount} ${amount === 1 ? unit.replace(/s$/u, "") : unit}`
	}
	return undefined
}

/**
 * The steps whose data this one can use: every step a run has finished before it reaches this one.
 * Inside a path or a loop, that's the steps before the paths or loop step, and the loop itself. An
 * error handler reads the step that failed too, for its error.
 */
export const earlierSteps = (steps: ReadonlyArray<Step>, id: string): ReadonlyArray<Step> | undefined => {
	for (let i = 0; i < steps.length; i++) {
		const s = steps[i]!
		if (s.id === id) return steps.slice(0, i)
		for (const p of s.paths) {
			const inner = earlierSteps(p.steps, id)
			if (inner !== undefined) return [...steps.slice(0, i), ...(s.kind === "loop" || handlesErrors(s.kind) ? [s] : []), ...inner]
		}
	}
	// a path's own conditions read the steps before its paths step
	for (let i = 0; i < steps.length; i++) {
		const s = steps[i]!
		if (s.paths.some((p) => p.id === id)) return steps.slice(0, i)
		for (const p of s.paths) {
			const inner = earlierSteps(p.steps, id)
			if (inner !== undefined) return [...steps.slice(0, i), ...(s.kind === "loop" || handlesErrors(s.kind) ? [s] : []), ...inner]
		}
	}
	return undefined
}

/** A trigger's output as fields to edit: its catalog outputs, labelled, with these values. */
export const triggerFields = (trigger: Step | undefined, values: Readonly<Record<string, string>>): ReadonlyArray<ReplayField> =>
	(eventOf(trigger?.app ?? "", trigger?.event ?? "")?.outputs ?? [])
		.filter((o) => values[o.path] !== undefined)
		.map((o) => ({ path: o.path, label: o.label, value: values[o.path]!, type: o.type }))

/**
 * How a sent record's fields meet a trigger's: each name, as data names it, matches an output's path
 * or label ("First name" fills `first_name`). `matched` are the trigger's fields the records fill,
 * `extra` the records' names it doesn't have; those still reach later steps under their own names.
 */
export const sendFields = (trigger: Step | undefined, names: ReadonlyArray<string>) => {
	const outputs = eventOf(trigger?.app ?? "", trigger?.event ?? "")?.outputs ?? []
	const pathOf = (name: string) => outputs.find((o) => fieldKey(o.path) === fieldKey(name) || fieldKey(o.label) === fieldKey(name))?.path
	const matched = outputs.filter((o) => names.some((n) => pathOf(n) === o.path)).map((o) => ({ path: o.path, label: o.label }))
	return { matched, extra: names.filter((n) => pathOf(n) === undefined), pathOf: (name: string) => pathOf(name) ?? fieldKey(name) }
}

/** A sent record as its trigger's data: each field under the trigger's path for it. */
export const sendInput = (trigger: Step | undefined, record: Readonly<Record<string, string>>): Readonly<Record<string, string>> => {
	const { pathOf } = sendFields(trigger, Object.keys(record))
	return Object.fromEntries(Object.entries(record).map(([name, value]) => [pathOf(name), value]))
}

/** What a step gives later steps: its event's outputs, or an AI step's schema properties. */
export const outputsOf = (step: Step): ReadonlyArray<OutputSpec> => emailOutputs(step) ?? aiOutputs(step) ?? eventOf(step.app, step.event)?.outputs ?? []

/** What a step returns, by path: its last test's output, or the trigger's chosen sample, or the catalog's samples. */
export const outputOf = (step: Step): Readonly<Record<string, string>> => {
	const event = eventOf(step.app, step.event)
	if (event === undefined) return {}
	const sample = event.samples?.find((r) => r.id === step.sample)
	const base = step.app === "api" ? requestOutput(step.fields) : Object.fromEntries(outputsOf(step).map((o) => [o.path, o.sample]))
	// the record the person chose wins over whatever the last test happened to find
	return { ...base, ...(step.test?.status === "succeeded" ? step.test.output : {}), ...(sample?.values ?? {}), ...(sample === undefined ? {} : emailValues(step, sample.values)) }
}

const TOKEN = /\{\{([^{}.]+)\.([^{}]+)\}\}/gu
/** A value with every `{{step.path}}` replaced by that step's sample output. */
export const resolve = (value: string, steps: ReadonlyArray<Step>) =>
	value.replaceAll(TOKEN, (_all, step: string, path: string) => {
		const found = steps.find((s) => s.id === step)
		return found === undefined ? "" : path === ERROR_OUTPUT ? (found.test?.error ?? errorSample) : (outputOf(found)[path] ?? "")
	})
/** A sample value as a person reads it: a number output keeps its separators, 7,200. */
export const readableValue = (step: Step, path: string, value: string) =>
	outputsOf(step).find((o) => o.path === path)?.type === "number" && value.trim() !== "" && Number.isFinite(Number(value))
		? formatNumber(Number(value), "en-US") : value
/** A sample value standing on its own, under its label: money also says its currency, $7,200. */
export const labeledValue = (step: Step, path: string, value: string) => {
	const currency = eventOf(step.app, step.event)?.outputs.find((o) => o.path === path)?.currency
	const n = Number(value)
	return currency !== undefined && value.trim() !== "" && Number.isFinite(n)
		? formatMoney(n, currency, Number.isInteger(n) ? { maximumFractionDigits: 0 } : {}, "en-US")
		: readableValue(step, path, value)
}
/** {@link resolve}, for text people read: "Invoice Acme for $7,200". */
export const resolveReadable = (value: string, steps: ReadonlyArray<Step>) =>
	value.replaceAll(TOKEN, (all, step: string, path: string) => {
		const found = steps.find((s) => s.id === step)
		return found === undefined || path === ERROR_OUTPUT ? resolve(all, steps) : readableValue(found, path, outputOf(found)[path] ?? "")
	})
const tokensIn = (value: string) => [...value.matchAll(TOKEN)].map((m) => ({ step: m[1]!, path: m[2]! }))

/** A rule counts once it has data to check and a comparison. */
const written = (r: { readonly left: string; readonly op: string }) => r.left !== "" && r.op !== ""
/** Conditions with at least one written rule. */
export const hasRules = (conditions: string) => ruleGroups(conditionsOf(conditions)).some((g) => g.some(written))

/** A path's or filter's rules in plain words: "Company size is more than 200, or Plan is Enterprise". */
export const describeConditions = (conditions: string, steps: ReadonlyArray<Step>) => {
	const side = (value: string) => value.replaceAll(TOKEN, (_all, step: string, path: string) => {
		const found = steps.find((s) => s.id === step)
		return (found === undefined ? undefined : outputsOf(found).find((o) => o.path === path)?.label) ?? path
	})
	const groups = ruleGroups(conditionsOf(conditions))
		.map((g) => g.filter(written).map((r) => `${side(r.left)} ${operatorLabel(r.op)}${r.right === "" ? "" : ` ${side(r.right)}`}`.trim()))
		.filter((g) => g.length > 0)
	return groups.length === 0 ? undefined : groups.map((g) => g.join(" and ")).join(", or ")
}

/** Whether conditions hold for the sample data. A comparison the kit can't judge counts as holding. */
export const holds = (conditions: string, steps: ReadonlyArray<Step>) =>
	conditionsHold(conditionsOf(conditions), (r) => ruleHolds(r.op, resolve(r.left, steps), resolve(r.right, steps)) ?? true) !== false

/** Why a step can't run yet, in a few words, or undefined when it's ready. */
export const problemOf = (step: Step, all: ReadonlyArray<Step>, connections: ReadonlyArray<Connection>, blocked: ReadonlyArray<string> = []): string | undefined => {
	if (step.disabled) return undefined
	const app = appOf(step.app)
	if (app === undefined) return step.kind === "trigger" ? "Choose a trigger" : "Choose an app"
	const event = app.events.find((e) => e.id === step.event)
	if (event === undefined) return "Choose an event"
	if (app.disabled !== undefined) return "App not allowed"
	if (blocked.includes(app.id)) return "App turned off"
	if (app.auth) {
		const account = connections.find((c) => c.id === step.account)
		if (account === undefined) return "Choose an account"
		if (account.status === "expired") return "Reconnect the account"
	}
	const empty = event.fields.find((f) => f.required === true && fieldShown(f, step.fields) && (f.kind === "conditions" ? !hasRules(step.fields[f.id] ?? "") : (step.fields[f.id] ?? "").trim() === ""))
	if (empty !== undefined) return `Fill in ${empty.label}`
	const request = app.id === "api" ? requestProblem(step.fields) : app.id === "email-in" ? emailProblem(step) : app.id === "ai" ? (aiProblem(step) ?? (step.event === "agent" && turnsProblem(step.fields["maxTurns"]) !== undefined ? "Fix the most turns" : undefined)) : undefined
	if (request !== undefined) return request
	const schedule = scheduleOf(step)
	if (schedule !== undefined && parseClock(schedule.time) === undefined) return "Fix the time"
	const earlier = earlierSteps(all, step.id) ?? []
	const known = new Set(earlier.map((s) => s.id))
	const used = Object.values(step.fields).flatMap(tokensIn)
	if (used.some((t) => !known.has(t.step))) return "Uses data that’s gone"
	if (step.kind === "paths" && step.paths.length < 2) return "Add a second path"
	return undefined
}
/** Why a path can't run yet: it has no rule, and it isn't the last (the fallback). */
export const pathProblem = (path: Path, siblings: ReadonlyArray<Path>) => {
	return hasRules(path.conditions) || siblings.at(-1)?.id === path.id ? undefined : "Add a rule"
}
/** Steps that run and report something are tested before they're published; paths and loops aren't. */
export const needsTest = (step: Step) => !step.disabled && step.kind !== "paths" && step.kind !== "loop" && eventOf(step.app, step.event) !== undefined
/** Why a set-up step can't be published yet: it was never tested, its test failed, or it changed since. */
export const testProblemOf = (step: Step): string | undefined =>
	!needsTest(step) ? undefined
		: step.test === null ? "Test this step"
			: step.test.status === "failed" ? "Its last test failed"
				: step.test.stale ? "Changed since its test"
					: step.test.cases?.some((c) => !c.passed) === true ? "A test case fails"
						: undefined
/** What stands between the draft and a publish: setup first, then each untested step. */
export const publishProblemsOf = (steps: ReadonlyArray<Step>, connections: ReadonlyArray<Connection>) => {
	const setup = problemsOf(steps, connections)
	const blocked = new Set(setup.map((p) => p.step))
	const untested = flatten(steps).flatMap((s) => {
		const text = blocked.has(s.id) ? undefined : testProblemOf(s)
		return text === undefined ? [] : [{ step: s.id, text }]
	})
	const lonely = steps.length === 1 && steps[0] !== undefined ? [{ step: steps[0].id, text: "Add a step after the trigger" }] : []
	return [...setup, ...untested, ...lonely]
}
/** Every step and path that needs setup, in order, with why. */
export const problemsOf = (steps: ReadonlyArray<Step>, connections: ReadonlyArray<Connection>, blocked: ReadonlyArray<string> = []) => {
	const out: Array<{ readonly step: string; readonly text: string }> = []
	const walk = (sequence: ReadonlyArray<Step>) => {
		for (const s of sequence) {
			const problem = problemOf(s, steps, connections, blocked)
			if (problem !== undefined) out.push({ step: s.id, text: problem })
			if (s.disabled) continue
			for (const p of s.paths) {
				const pp = s.kind === "paths" ? pathProblem(p, s.paths) : undefined
				if (pp !== undefined) out.push({ step: p.id, text: pp })
				walk(p.steps)
			}
		}
	}
	walk(steps)
	return out
}

/** The steps with fresh ids, for a copy: `make` is called once per id. */
export const copySteps = (steps: ReadonlyArray<Step>, make: (old: string) => string): ReadonlyArray<Step> =>
	steps.map((s) => ({ ...s, id: make(s.id), test: null, paths: s.paths.map((p) => ({ ...p, id: make(p.id), steps: copySteps(p.steps, make) })) }))

/**
 * What changed from one version's steps to another's, in plain words, in step order: "Added 3. Wait
 * 5 minutes", "Changed Message in 4. Send channel message", "Removed Send email". Steps are matched by
 * id, so a renamed or moved step is one change, not a removal and an addition.
 */
export const changesBetween = (before: ReadonlyArray<Step>, after: ReadonlyArray<Step>): ReadonlyArray<string> => {
	const old = new Map(flatten(before).map((s) => [s.id, s]))
	const oldPaths = new Map(allPaths(before).map((p) => [p.id, p]))
	// in each sequence, the steps that kept their order relative to the most others stayed; the rest moved
	const moved = new Set<string>()
	const sequences = (steps: ReadonlyArray<Step>): ReadonlyArray<ReadonlyArray<Step>> => [steps, ...allPaths(steps).map((p) => p.steps)]
	const oldSequence = new Map(sequences(before).flatMap((seq) => seq.map((x, k) => [x.id, [placeOf(before, x.id)?.path ?? "", k] as const])))
	for (const seq of sequences(after)) {
		const path = seq.length === 0 ? "" : (placeOf(after, seq[0]!.id)?.path ?? "")
		const kept = seq.filter((x) => oldSequence.get(x.id)?.[0] === path)
		for (const x of seq) if (old.has(x.id) && oldSequence.get(x.id)?.[0] !== path) moved.add(x.id)
		// the longest run of kept steps still in their old order
		const ranks = kept.map((x) => oldSequence.get(x.id)![1])
		const best = ranks.map(() => 1)
		const prev = ranks.map(() => -1)
		ranks.forEach((r, i) => { for (let j = 0; j < i; j++) if (ranks[j]! < r && best[j]! + 1 > best[i]!) { best[i] = best[j]! + 1; prev[i] = j } })
		let at = best.indexOf(Math.max(0, ...best))
		const stayed = new Set<number>()
		while (at !== -1) { stayed.add(at); at = prev[at]! }
		kept.forEach((x, i) => { if (!stayed.has(i)) moved.add(x.id) })
	}
	const numbers = numbering(after)
	const now = flatten(after)
	const named = (s: Step, n: ReadonlyMap<string, string>) => `${n.get(s.id) ?? ""}. ${titleOf(s, n === numbers ? after : before)}`
	const out: Array<string> = []
	for (const s of now) {
		const was = old.get(s.id)
		const name = named(s, numbers)
		if (was === undefined) {
			out.push(`Added ${name}`)
			continue
		}
		if (was.app !== s.app || was.event !== s.event) out.push(`Changed what ${name} does`)
		else {
			const fields = eventOf(s.app, s.event)?.fields ?? []
			const keys = [...new Set([...Object.keys(was.fields), ...Object.keys(s.fields)])]
			const edited = keys.filter((k) => (was.fields[k] ?? "") !== (s.fields[k] ?? "")).map((k) => fields.find((f) => f.id === k)?.label ?? k)
			if (edited.length > 0) out.push(`Changed ${edited.join(", ")} in ${name}`)
		}
		if (was.account !== s.account && was.app === s.app) out.push(`Changed the account of ${name}`)
		if (was.title !== s.title && was.title !== null && s.title !== null) out.push(`Renamed ${titleOf(was)} to ${titleOf(s)}`)
		if (was.disabled !== s.disabled) out.push(`${s.disabled ? "Turned off" : "Turned on"} ${name}`)
		if (moved.has(s.id)) out.push(`Moved ${name}`)
		for (const p of s.paths) {
			const wasPath = oldPaths.get(p.id)
			if (wasPath === undefined) out.push(`Added the path ${p.label} to ${name}`)
			else if (wasPath.conditions !== p.conditions) out.push(`Changed the rules of ${p.label}`)
		}
		for (const p of was.paths) if (!s.paths.some((x) => x.id === p.id)) out.push(`Removed the path ${p.label} from ${name}`)
	}
	const kept = new Set(now.map((s) => s.id))
	for (const s of flatten(before)) if (!kept.has(s.id)) out.push(`Removed ${titleOf(s)}`)
	return out
}

/** Changes as a version's note: the first, and how many more. */
export const changesNote = (changes: ReadonlyArray<string>): string =>
	changes.length === 0 ? "" : changes.length === 1 ? changes[0]! : `${changes[0]}, and ${changes.length - 1} more ${changes.length === 2 ? "change" : "changes"}`

/** A workflow as a file to keep or share: its name, what it does and its steps, without its accounts. */
export const WorkflowFile = /* @__PURE__ */ Schema.Struct({
	kind: Schema.Literal("workflow"),
	title: Schema.String,
	description: Schema.String,
	steps: Schema.Array(Step),
})
export type WorkflowFile = typeof WorkflowFile.Type

const withoutAccounts = (steps: ReadonlyArray<Step>): ReadonlyArray<Step> =>
	steps.map((s) => ({ ...s, account: null, test: null, paths: s.paths.map((p) => ({ ...p, steps: withoutAccounts(p.steps) })) }))

/** The file's text: accounts and tests stay behind, so whoever opens it picks their own and tests again. */
export const workflowFile = (workflow: { readonly title: string; readonly description: string; readonly steps: ReadonlyArray<Step> }): string =>
	JSON.stringify({ kind: "workflow", title: workflow.title, description: workflow.description, steps: withoutAccounts(workflow.steps) } satisfies WorkflowFile, null, "\t")

const decodeFile = /* @__PURE__ */ Schema.decodeUnknownOption(WorkflowFile)

/** A workflow read from a file's text, or why it can't be. */
export const readWorkflowFile = (text: string): { readonly file: WorkflowFile } | { readonly error: string } => {
	let raw: unknown
	try {
		raw = JSON.parse(text)
	} catch {
		return { error: "This file isn’t a workflow. Export one from a workflow’s menu." }
	}
	const file = decodeFile(raw)
	if (file._tag === "None") return { error: "This file isn’t a workflow. Export one from a workflow’s menu." }
	if (file.value.steps[0]?.kind !== "trigger") return { error: "The workflow in this file has no trigger." }
	return { file: file.value }
}
