import { defaultPolicy, failuresInARow, policyProblem, type RunPolicy, shouldLook, shouldPause } from "../../../domain/RunPolicy.ts"
import { Context, Effect, Layer, Ref } from "effect"
import type { ProposedChange } from "../../../domain/Proposal.ts"
import type { RunStep, RunSummary } from "../../../domain/Run.ts"
import type { Actor } from "../../../domain/Actor.ts"
import type { AuditEntry } from "../../../domain/Audit.ts"
import { sampleClock, sampleNow } from "../../shared/clock.ts"
import type { ConversationMessage } from "../../../Conversation.core.ts"
import { read, roundTrip, sampleFixture, sampleHuge, type Unreachable } from "../../shared/sample.ts"
import { hugeAudit, hugeRuns, hugeWorkflow } from "./huge.ts"
import { accountChoices, apps, appOf, type Connection, eventOf, fieldShown, kindOf } from "../domain/Apps.ts"
import { workspaceMap, type WorkspaceMapData } from "../workspaceMap.ts"
import { MemoryRefused, type WorkflowMemory } from "../domain/Memory.ts"
import { type AuditEntries, type AuditSearch, entriesPage, matchingEntries, newestFirst } from "../domain/AuditLog.ts"
import { type KnowledgeFile, KnowledgeRefused, keepProblem } from "../domain/Knowledge.ts"
import { type Mailbox, mailboxAddress, parsedPayload, MailboxRefused, MAX_EMAILS, MAX_MAILBOXES, seedMailboxes } from "../domain/Mailboxes.ts"
import { type ParserTemplate, templatesProblem } from "../../../domain/EmailParser.ts"
import { type ClientCall, ClientRefused, type ClientsView } from "../domain/Clients.ts"
import { type ClientGrant, type GrantRequest, grantStands } from "../../../domain/ClientGrant.ts"
import { type AdminChange, memberChangeWords, MembersRefused, membersSeed, type WorkspaceAdmin } from "../domain/Members.ts"
import { applyAdminChange, isAdmin } from "../../../domain/WorkspaceAdmin.ts"
import { answer, casesSummary, isQualityStep, runCases, stepsWithCases, styleOf } from "../domain/AiSteps.ts"
import { planAgentTools, toolSettingsOf, turnsOf } from "../../../domain/AgentTools.ts"
import { connectedTools, pickTools } from "../agentTools.ts"
import { shareRefusal, type SharingPolicy, sharingPolicies, visibleTo } from "../../../domain/ConnectionSharing.ts"
import {
	allPaths, type AssistantState, assistant, builder, changesBetween, changesNote, editSequence, editStep, emptyStep, flatten, type Folder, ApprovalGone, type ApprovalRequest, type HeldRun, type HistoryEntry, holds, needsLook, NeverPublished, NotReadyToPublish,
	handlerOf, isCallable, numbering, outputOf, triggerFields, problemOf, problemsOf, publishProblemsOf, resolve, resolveReadable, labeledValue, type RunFix, type RunRecord, type RunSettings, type Step, type StepTest, type TaskUsage, titleOf, type Version,
	type Workflow, WorkflowNotFound, type WorkflowSummary, type WorkflowTemplate, type TemplateInput, TemplateRefused, templateProblem,
	pausedReason, type TriggerEntry, type Workspace, triggerAddressOf, type RecordSend, SEND_AT_ONCE, sendInput, sendSummary,
	type Access, folderAccess, type FolderChange, mayShare, NotAllowed, personName, workflowAccess, callLoops, MAX_CALL_DEPTH,
} from "../domain/Workflow.ts"
import { runRoute, WorkflowRoute } from "../routes.ts"
import { ask, covering, grant, isActive, limitsOf, missingYes, revoke, type StandingApproval, type StandingRequest, use } from "../../../domain/StandingApproval.ts"
import { definitionDigest, keyOf, needsYes, ranUnderLine, yesesFrom } from "../standingApprovals.ts"
import {
	type SeedFailure, seedConnections, seedConversations, seedFolders, seedHeld, seedKnowledge, seedGrants, seedClientCalls, seedClientActivity, seedNotes, seedProposals, seedRuns, seedSettings, seedTemplates, seedVersions, seedWorkflows, seedYesAsks, seedYesLimits,
} from "./seed.ts"

// Every read and write the workflow builder makes goes through this service: workflows and their
// draft steps, publishing and versions, connected accounts, step tests, runs and replays, and the
// assistant beside the editor. Queries and Commands capture it; no page names it. To use your
// backend (your execution engine, its run log and your account vault), implement `Workflows` and
// point `WorkflowsLive` at your Layer.

/** A run's status as a link to it says it. */
const statusWord = { queued: "Queued", running: "Running", waiting: "Waiting", succeeded: "Succeeded", failed: "Failed", stopped: "Stopped", skipped: "Skipped", refused: "Refused" } as const

/** An agent step's test: the tools it's given (or picks), which of them ask first, and its answer. */
const agentTest = (step: Step, input: Readonly<Record<string, string>>, accounts: ReadonlyArray<Connection>, at: string): StepTest => {
	const settings = toolSettingsOf(step.fields)
	const available = connectedTools(accounts)
	const picked = settings.pick ? pickTools(input["task"] ?? "", available) : undefined
	const plan = planAgentTools(settings, available, picked?.ids)
	const label = (id: string) => `${available.find((t) => t.id === id)?.label ?? id}${plan.asks.includes(id) ? " (asks first)" : ""}`
	const sample = outputOf({ ...step, test: null })
	return {
		status: "succeeded", at, input, stale: false,
		output: {
			...sample,
			tools: plan.allowed.length === 0 ? "None" : plan.allowed.map(label).join(", "),
			why: picked?.why ?? (settings.detect ? "Every tool of your connected apps that works now." : "The tools chosen on the step."),
			// the sample agent calls each tool it has once, then answers
			turns: String(Math.min(turnsOf(step.fields["maxTurns"]), plan.allowed.length + 1)),
		},
	}
}

/** A New parsed email trigger's test: the newest email one of the mailbox's templates reads, as the trigger's data. */
const parsedTest = (box: Mailbox | undefined, input: Readonly<Record<string, string>>, at: string): StepTest => {
	if (box === undefined) return { status: "failed", at, input, output: {}, error: "That mailbox is gone. Pick another.", stale: false }
	const found = box.emails.map((e) => parsedPayload(box, e)).find((p) => p !== null)
	return found === undefined || found === null
		? { status: "failed", at, input, output: {}, error: `No email in ${box.name} is read by a template yet. Mark its fields on the Email parser page.`, stale: false }
		: { status: "succeeded", at, input, output: found, stale: false }
}

/** An AI step's test: its model's answer, asked again after bad replies as the step allows, then its test cases on each model. */
const aiTest = (step: Step, input: Readonly<Record<string, string>>, at: string): StepTest => {
	const got = answer(step, input["instructions"] ?? input["input"] ?? "")
	// what the step adds to its instructions shows with what it was given
	const style = styleOf(step)
	const given = style.length === 0 ? input : { ...input, "Also asked": style.join(" ") }
	if (got.problem !== undefined) {
		const asked = got.retried > 0 ? `It asked again ${got.retried === 1 ? "once" : `${got.retried} times`}.`
			: got.bad === "length" ? "Turn on Retry on a bad reply, or allow a longer reply." : "Turn on Retry on a bad reply, or make the schema easier to fill."
		const error = got.bad === "length" ? `${got.problem} ${asked}` : `The reply didn’t match the output schema: ${got.problem} ${asked}`
		return { status: "failed", at, input: given, output: {}, error, stale: false }
	}
	return { status: "succeeded", at, input: given, output: got.output, stale: false, retried: got.retried, cases: runCases(step) }
}

/**
 * The app step a request names, if any: "add a Task Board task" finds Task Board › Create task. Each
 * word of the request that names an app or an event counts; the best match wins.
 */
const namedStep = (text: string) => {
	const words = text.toLowerCase().split(/[^a-z0-9#]+/u).filter((w) => w.length > 2)
	const score = (label: string) => label.toLowerCase().split(/\s+/u).filter((w) => words.some((x) => x === w || x === `${w}s` || w === `${x}s`)).length
	let best: { readonly app: string; readonly event: string; readonly score: number } | undefined
	for (const app of apps) {
		if (app.disabled !== undefined || app.builtIn !== undefined) continue
		for (const event of app.events) {
			if (event.kind === "trigger") continue
			const total = score(app.name) * 2 + score(event.label)
			if (total >= 2 && (best === undefined || total > best.score)) best = { app: app.id, event: event.id, score: total }
		}
	}
	return best
}

/** What a run cost: each app step that did its work is a task. */
/** An approval step's answer: approved or declined, by whom and when. */
type Decision = { readonly choice: "approved" | "declined"; readonly actor: Actor; readonly at: string }
/** Who an approval step asks, from its Approver field. */
const approverOf = (step: Step): Actor => {
	const id = step.fields.approver ?? ""
	const label = eventOf(step.app, step.event)?.fields.find((f) => f.id === "approver")?.options?.find((o) => o.value === id)?.label
	return { id, name: label ?? "the approver", kind: "person" }
}

const tasks = (value: number) => ({ value, unit: value === 1 ? "task" : "tasks" })

const edgeWord = "Benachrichtigungseinstellungssynchronisierungsdienstkonfigurationsüberprüfung"
/** The edge fixture's titles: far longer than a row, one unbroken word, emoji built from several, Arabic and Hebrew. */
const edgeTitles: ReadonlyArray<{ readonly title: string; readonly description: string }> = [
	{ title: "When a wholesale order over $5,000 arrives from any of the three cities, check stock, reserve it, and tell the account manager in their own channel", description: `Runs ${edgeWord} first. https://wholesale.northfield-coffee-roasters.example/orders/2026/12/export?format=csv&include=line-items` },
	{ title: edgeWord, description: edgeWord },
	{ title: "👩‍👩‍👧‍👦 Family pack orders 🏳️‍🌈 → 📦", description: "Emoji in the title 👋🏽 and here ✅" },
	{ title: "طلبات الجملة إلى جدول البيانات", description: "يرسل كل طلب جديد إلى الجدول ويخبر الفريق." },
	{ title: "הזמנות חדשות לגיליון", description: "כל הזמנה חדשה נכנסת לגיליון." },
]

export class Workflows extends Context.Service<Workflows, {
	readonly list: Effect.Effect<ReadonlyArray<WorkflowSummary>, Unreachable>
	readonly get: (id: string) => Effect.Effect<Workflow, WorkflowNotFound | Unreachable>
	/** a draft: empty but for its trigger, or with `steps` (a copy, or a workflow from a file) */
	readonly create: (draft: { readonly title: string; readonly folder?: string | undefined; readonly description?: string | undefined; readonly steps?: ReadonlyArray<Step> | undefined }) => Effect.Effect<Workflow>
	readonly folders: Effect.Effect<ReadonlyArray<Folder>, Unreachable>
	readonly createFolder: (name: string) => Effect.Effect<Folder>
	/** shares a folder, changes someone's access, or what everyone gets; only its owner may */
	readonly shareFolder: (id: string, change: FolderChange) => Effect.Effect<Folder, NotAllowed>
	/** files a workflow in another folder */
	readonly move: (id: string, folder: string) => Effect.Effect<Workflow, WorkflowNotFound>
	readonly templates: Effect.Effect<ReadonlyArray<WorkflowTemplate>, Unreachable>
	/** a draft with the template's steps, untested, each on the first working account for its app */
	readonly useTemplate: (template: string, folder: string) => Effect.Effect<Workflow, WorkflowNotFound>
	/** the workflow's draft steps, without accounts or test results, saved for the team to start from */
	readonly saveAsTemplate: (id: string, input: TemplateInput, at: string) => Effect.Effect<WorkflowTemplate, TemplateRefused>
	/** removes a team template: its author or an admin */
	readonly removeTemplate: (template: string) => Effect.Effect<void, TemplateRefused>
	/** every run of every workflow, newest first */
	readonly history: Effect.Effect<ReadonlyArray<HistoryEntry>, Unreachable>
	readonly settings: Effect.Effect<RunSettings, Unreachable>
	readonly updateSettings: (change: Partial<RunSettings>) => Effect.Effect<RunSettings>
	/** tasks used this month, against the plan's limit */
	readonly usage: Effect.Effect<TaskUsage, Unreachable>
	/** signs out of an account; steps that used it need another */
	readonly disconnect: (account: string) => Effect.Effect<void, NotAllowed>
	/** renames it, describes it, or turns failure alerts on or off */
	readonly update: (id: string, change: { readonly title?: string; readonly description?: string; readonly alerts?: boolean; readonly policy?: RunPolicy }) => Effect.Effect<Workflow, WorkflowNotFound>
	readonly saveSteps: (id: string, steps: ReadonlyArray<Step>) => Effect.Effect<Workflow, WorkflowNotFound>
	/** runs one step with the samples of the steps before it; a trigger finds its sample records */
	readonly testStep: (id: string, step: string, at: string) => Effect.Effect<StepTest, WorkflowNotFound>
	/** makes the draft the next live version; the first publish turns the workflow on */
	readonly publish: (id: string, note: string, at: string) => Effect.Effect<Workflow, WorkflowNotFound | NotReadyToPublish>
	/** replaces its trigger's address; the old one stops working */
	readonly newAddress: (id: string) => Effect.Effect<Workflow, WorkflowNotFound>
	readonly setOn: (id: string, on: boolean) => Effect.Effect<Workflow, WorkflowNotFound | NeverPublished>
	readonly versions: (id: string) => Effect.Effect<ReadonlyArray<Version>, WorkflowNotFound | Unreachable>
	/** replaces the draft with an earlier version's steps */
	readonly restore: (id: string, version: number) => Effect.Effect<Workflow, WorkflowNotFound>
	readonly connections: Effect.Effect<ReadonlyArray<Connection>, Unreachable>
	/** signs in to an app: a new account, or `account` again when its sign-in expired */
	readonly connect: (app: string, account: string | null) => Effect.Effect<Connection>
	/** shares one of your connections with the workspace, or takes it back; the workspace's policy says who may share */
	readonly shareConnection: (account: string, shared: boolean) => Effect.Effect<Connection, NotAllowed>
	/** the yeses you gave others' workflows (and your own) to change things through your accounts, newest first */
	readonly standings: Effect.Effect<ReadonlyArray<StandingApproval>, Unreachable>
	/** takes a yes back, or gives it again; only the account's owner may */
	readonly setStanding: (key: string, on: boolean) => Effect.Effect<void, NotAllowed>
	/** gives a yes again, fresh, limited to so many runs or days (or neither); only the account's owner may */
	readonly limitStanding: (key: string, uses: number | undefined, days: number | undefined) => Effect.Effect<void, NotAllowed>
	/** the yeses others' published versions ask of you, newest first */
	readonly yesRequests: Effect.Effect<ReadonlyArray<StandingRequest>, Unreachable>
	/** answers a request for your yes; saying yes lets the step run without asking */
	readonly answerYes: (id: string, choice: "approved" | "declined", at: string, days?: number) => Effect.Effect<StandingRequest, ApprovalGone>
	/** the live version's steps that stop for want of someone's yes, and why */
	readonly waitingYes: (id: string) => Effect.Effect<ReadonlyArray<{ readonly step: string; readonly text: string }>, WorkflowNotFound | Unreachable>
	/** tests every AI step that has test cases, on each model it names, and says how they did */
	readonly runCases: (id: string, at: string) => Effect.Effect<string, WorkflowNotFound>
	/** runs the whole workflow as a test, at `at`; the new run */
	readonly test: (id: string, at: string) => Effect.Effect<RunSummary, WorkflowNotFound>
	readonly runs: (id: string) => Effect.Effect<ReadonlyArray<RunSummary>, WorkflowNotFound | Unreachable>
	readonly run: (id: string, run: string) => Effect.Effect<RunRecord | null, Unreachable>
	/** runs these again with the current steps: from the failed step, or from the start */
	readonly replay: (id: string, runs: ReadonlyArray<string>, from: "failed" | "start", at: string) => Effect.Effect<ReadonlyArray<RunSummary>, WorkflowNotFound>
	/** runs one again from the start with its trigger's data changed: these values, by output path */
	readonly replayWith: (id: string, run: string, values: Readonly<Record<string, string>>, at: string) => Effect.Effect<RunSummary, WorkflowNotFound>
	/** what runs are waiting on people to approve, and what was answered, newest first */
	readonly approvals: Effect.Effect<ReadonlyArray<ApprovalRequest>, Unreachable>
	/** answers an approval; the run continues from it, or stops when declined */
	readonly decide: (id: string, choice: "approved" | "declined", at: string) => Effect.Effect<ApprovalRequest, ApprovalGone | WorkflowNotFound>
	/** events it kept while it was off, oldest first */
	readonly held: (id: string) => Effect.Effect<ReadonlyArray<HeldRun>, WorkflowNotFound | Unreachable>
	/** runs every held event now, oldest first, with the live steps; the new runs */
	readonly runHeld: (id: string, at: string) => Effect.Effect<ReadonlyArray<RunSummary>, WorkflowNotFound>
	/** drops the held events; they won't run */
	readonly discardHeld: (id: string) => Effect.Effect<void, WorkflowNotFound>
	/**
	 * runs a published workflow once for each record, as if its trigger had just seen it: the first
	 * `SEND_AT_ONCE` now, the rest held for a person to run or discard; what became of them
	 */
	readonly send: (id: string, records: ReadonlyArray<Readonly<Record<string, string>>>, at: string) => Effect.Effect<RecordSend, WorkflowNotFound | NeverPublished>
	/** every send, newest first */
	readonly sends: Effect.Effect<ReadonlyArray<RecordSend>, Unreachable>
	/** runs one again from a step, reusing what the steps before it returned */
	readonly replayFromStep: (id: string, run: string, step: string, at: string) => Effect.Effect<RunSummary, WorkflowNotFound>
	readonly deleteRuns: (id: string, runs: ReadonlyArray<string>) => Effect.Effect<void>
	/** whether every workflow is paused, by whom and why */
	readonly workspace: Effect.Effect<Workspace, Unreachable>
	/** pause every workflow: nothing new starts; runs that arrive are refused, to replay later */
	readonly pauseAll: (reason: string, at: string) => Effect.Effect<Workspace>
	/** turns an app off for every workflow, or back on; only owners and admins may */
	readonly setAppBlocked: (app: string, blocked: boolean) => Effect.Effect<Workspace, NotAllowed>
	/** who may share a connection with the workspace; only owners and admins choose */
	readonly setSharing: (sharing: SharingPolicy) => Effect.Effect<Workspace, NotAllowed>
	/** resume them: each workflow goes back to its own on or off */
	readonly resumeAll: (at: string) => Effect.Effect<Workspace>
	/** every published workflow's trigger, where it listens and when it last fired */
	readonly triggers: Effect.Effect<ReadonlyArray<TriggerEntry>, Unreachable>
	/** who changed what in the workspace, newest first, a page at a time: `after` is the `next` of the page before. Never a trigger's data */
	readonly audit: (search: AuditSearch, after?: string) => Effect.Effect<AuditEntries, Unreachable>
	/** every entry that matches, for an export */
	readonly auditExport: (search: AuditSearch) => Effect.Effect<ReadonlyArray<AuditEntry>, Unreachable>
	/** who's in the workspace, who's invited, and the email domain anyone may join from */
	readonly members: Effect.Effect<WorkspaceAdmin, Unreachable>
	/** the builder's knowledge files, newest first */
	readonly knowledge: Effect.Effect<ReadonlyArray<KnowledgeFile>, Unreachable>
	/** keeps a file, within the library's limits; a refusal says why */
	readonly addKnowledge: (file: { readonly name: string; readonly size: number }) => Effect.Effect<void, KnowledgeRefused>
	/** removes a file; an AI step that picked only it fails until another is picked */
	readonly removeKnowledge: (id: string) => Effect.Effect<void, KnowledgeRefused>
	/** email parser mailboxes, each with its templates and the emails it kept */
	readonly mailboxes: Effect.Effect<ReadonlyArray<Mailbox>, Unreachable>
	/** a new mailbox with an address of its own; its id */
	readonly createMailbox: (name: string) => Effect.Effect<string, MailboxRefused>
	/** deletes a mailbox; workflows that start from it fail until another is picked */
	readonly deleteMailbox: (id: string) => Effect.Effect<void, MailboxRefused>
	/** replaces a mailbox's templates, checked as a whole */
	readonly saveTemplates: (id: string, templates: ReadonlyArray<ParserTemplate>) => Effect.Effect<void, MailboxRefused>
	/** keeps a pasted sample email in a mailbox */
	readonly pasteEmail: (id: string, email: { readonly from: string; readonly subject: string; readonly body: string }) => Effect.Effect<void, MailboxRefused>
	/** grants for outside AI clients, and the calls that wait for the builder's yes */
	readonly clients: Effect.Effect<ClientsView, Unreachable>
	/** what AI clients did for the builder, call by call, newest first */
	readonly clientActivity: Effect.Effect<ReadonlyArray<AuditEntry>, Unreachable>
	/** makes a grant; its token is in this answer and nowhere after */
	readonly makeGrant: (request: GrantRequest) => Effect.Effect<{ readonly grant: string; readonly token: string }, ClientRefused>
	/** revokes a grant: its token stops working, and its waiting calls are declined */
	readonly revokeGrant: (id: string) => Effect.Effect<void, ClientRefused>
	/** answers a client's waiting call; an approved one runs as the builder */
	readonly answerCall: (id: string, choice: "approved" | "declined") => Effect.Effect<void, ClientRefused>
	/** what agent steps remember, one set of notes per workflow with an agent step that remembers */
	readonly memory: Effect.Effect<ReadonlyArray<WorkflowMemory>, Unreachable>
	/** deletes one note, or every note of a workflow when `note` is left out */
	readonly forgetNotes: (workflow: string, note?: string) => Effect.Effect<void, MemoryRefused>
	/** a change to who's here; a refusal says why. Each change goes in the audit log. */
	readonly changeMembers: (change: AdminChange) => Effect.Effect<void, MembersRefused>
	/** how the workspace connects: forms, workflows, sheets and apps, read from every workflow's steps */
	readonly map: Effect.Effect<WorkspaceMapData, Unreachable>
	readonly assistant: (id: string) => Effect.Effect<AssistantState, Unreachable>
	readonly ask: (id: string, ask: { readonly text: string; readonly mode: "build" | "ask"; readonly at: string }) => Effect.Effect<void, WorkflowNotFound>
	/** accepts, undoes or dismisses proposals; accepting and undoing change the steps */
	readonly answer: (id: string, answer: "accept" | "undo" | "dismiss", changes: ReadonlyArray<string>) => Effect.Effect<void, WorkflowNotFound>
	/**
	 * accepts or dismisses the assistant's fix for a failed run: accepting changes the draft, replays
	 * `run` from its failed step (the new run comes back) or reconnects the step's account
	 */
	readonly answerFix: (id: string, fix: string, answer: "accept" | "dismiss", run: string, at: string) => Effect.Effect<{ readonly fix: RunFix; readonly run: string | null }, WorkflowNotFound>
}>()("automation-builder/Workflows") {
	/** In-memory workflows with sample runs, a short delay on every call, and a runner that plays the steps against their sample data. */
	static readonly sample = Layer.effect(Workflows, Effect.gen(function* () {
		const workflows = yield* Ref.make(seedWorkflows)
		const versions = yield* Ref.make(seedVersions)
		const connections = yield* Ref.make(seedConnections)
		// each live version's steps on an account run under that account owner's yes, given when it was published
		const standings = yield* Ref.make(seedWorkflows.reduce((all: ReadonlyArray<StandingApproval>, w) => {
			const version = (seedVersions[w.id] ?? []).find((v) => v.number === w.live)
			if (w.live === null) return all
			const grantee = membersSeed.members.find((m) => m.name === w.owner)?.id ?? builder.id
			return [...new Set(seedConnections.map((c) => c.owner))].reduce((mine, by) => yesesFrom({
				standings: mine, workflow: w.id, steps: version?.steps ?? w.steps, connections: seedConnections, grantee, by, at: version?.at ?? "2026-11-01T09:00:00Z",
			}), all)
		}, []))
		yield* Ref.update(standings, (all) => all.map((s) => {
			const { workflow: _w, account: _a, ...limits } = seedYesLimits.find((l) => l.workflow === s.automation && l.account === s.connection) ?? { workflow: "", account: "" }
			return { ...s, ...limits }
		}))
		// a version still waiting on an owner's yes: they said yes to the version before it, and are asked again
		const asks = yield* Ref.make<ReadonlyArray<StandingRequest>>([])
		for (const [i, a] of seedYesAsks.entries()) {
			const w = seedWorkflows.find((x) => x.id === a.workflow)
			const [live, before] = (seedVersions[a.workflow] ?? []).filter((v) => v.number <= (w?.live ?? 0))
			const step = live === undefined ? undefined : flatten(live.steps).find((s) => s.id === a.step)
			const owner = seedConnections.find((c) => c.id === step?.account)?.owner
			if (w === undefined || live === undefined || step === undefined || owner === undefined) continue
			const key = keyOf(w.id, definitionDigest(live.steps), step)
			const grantee = membersSeed.members.find((m) => m.name === w.owner)?.id ?? builder.id
			yield* Ref.update(standings, (all) => {
				const rest = all.filter((s) => s.key !== key)
				if (before === undefined) return rest
				const digest = definitionDigest(before.steps)
				return grant(rest, { key: keyOf(w.id, digest, step), automation: w.id, digest, connection: step.account ?? "", tool: step.event, grantee, grantedBy: owner, at: before.at })
			})
			yield* Ref.update(asks, (all) => ask(all, { id: `yes-seed-${i}`, key, automation: w.id, digest: definitionDigest(live.steps), connection: step.account ?? "", tool: step.event, grantee, owner, askedBy: a.askedBy, at: a.at, state: { _tag: "Pending" } }))
		}
		const folders = yield* Ref.make(seedFolders)
		const settings = yield* Ref.make(seedSettings)
		const runs =yield* Ref.make<Readonly<Record<string, ReadonlyArray<RunSummary>>>>({})
		const runSteps = yield* Ref.make<Readonly<Record<string, ReadonlyArray<RunStep>>>>({})
		const held = yield* Ref.make(seedHeld)
		const sendLog = yield* Ref.make<ReadonlyArray<RecordSend>>([])
		const approvals = yield* Ref.make<ReadonlyArray<ApprovalRequest>>([])
		const runDecisions = yield* Ref.make<Readonly<Record<string, Readonly<Record<string, Decision>>>>>({})
		// what each run's trigger received, by output path
		const runInputs = yield* Ref.make<Readonly<Record<string, Readonly<Record<string, string>>>>>({})
		const talk = yield* Ref.make<Readonly<Record<string, AssistantState>>>(Object.fromEntries(seedWorkflows.map(({ id }) => [id, {
			messages: seedConversations[id] ?? [], changes: (seedProposals[id] ?? []).map(({ change }) => change), fixes: [],
		}])))
		// the failure the assistant looked at last, by workflow, and why each failed run failed
		const lastLook = yield* Ref.make<Readonly<Record<string, string>>>({})
		const causes = yield* Ref.make<Readonly<Record<string, Cause>>>({})
		// a proposed change to a step's field, by change id: the value it sets, and the one undo restores
		const fieldEdits = yield* Ref.make<Readonly<Record<string, { readonly step: string; readonly field: string; readonly before: string; readonly after: string }>>>(
			Object.fromEntries(Object.values(seedProposals).flat().flatMap(({ field, change }) => change.change._tag === "Diff" ? [[change.id, { step: change.target.id, field, before: change.change.before, after: change.change.after }]] : [])))
		const next = yield* Ref.make(1)
		const templates = yield* Ref.make(seedTemplates)
		const workspace = yield* Ref.make<Workspace>({ paused: null, sharing: "builders" })
		// what people did in the workspace, newest first; publishing is read from the versions
		const log = yield* Ref.make<ReadonlyArray<AuditEntry>>([])
		const people = yield* Ref.make(membersSeed)
		const notes = yield* Ref.make(seedNotes)
		const library = yield* Ref.make<ReadonlyArray<KnowledgeFile>>(seedKnowledge)
		const boxes = yield* Ref.make<ReadonlyArray<Mailbox>>(seedMailboxes)
		const grants = yield* Ref.make<ReadonlyArray<ClientGrant>>(seedGrants)
		const calls = yield* Ref.make<ReadonlyArray<ClientCall>>(seedClientCalls)
		const activity = yield* Ref.make<ReadonlyArray<AuditEntry>>(seedClientActivity)
		const logged = yield* Ref.make(0)
		const record = Effect.fnUntraced(function* (entry: Omit<AuditEntry, "id" | "at" | "actor" | "result"> & { readonly at?: string; readonly actor?: Actor; readonly result?: AuditEntry["result"] }) {
			const n = yield* Ref.getAndUpdate(logged, (x) => x + 1)
			// writes that don't say when happen a minute apart after the sample's now
			const at = entry.at ?? new Date(Date.parse(sampleNow) + (n + 1) * 60_000).toISOString()
			// padded, so ids sort in the order they were given
			yield* Ref.update(log, (all) => [{ ...entry, id: `audit-${String(n).padStart(8, "0")}`, at, actor: entry.actor ?? builder, result: entry.result ?? { status: "succeeded" } }, ...all])
		})
		const targetOf = (w: { readonly id: string; readonly title: string }) => ({ label: w.title, href: `/workflows/${w.id}` })
		const wholeLog = Effect.gen(function* () {
			const titles = new Map((yield* Ref.get(workflows)).map((w) => [w.id, w.title]))
			const published = Object.entries(yield* Ref.get(versions)).flatMap(([id, list]) => list.map((v): AuditEntry => ({
				id: `version-${id}-${v.number}`, at: v.at,
				actor: v.by === builder.name ? builder : { id: v.by.toLowerCase().replace(/\W+/gu, "-"), name: v.by, kind: "person" },
				action: `Published v${v.number}`, kind: "workflow", target: targetOf({ id, title: titles.get(id) ?? id }), detail: v.note, result: { status: "succeeded" },
			})))
			return [...(yield* Ref.get(log)), ...published].toSorted(newestFirst)
		})
		// the steps the assistant proposed to add, by change id, and where
		const adds = yield* Ref.make<Readonly<Record<string, { readonly path: string; readonly step: Step }>>>({})
		const find = (id: string) => Effect.flatMap(Ref.get(workflows), (all) => {
			const workflow = all.find((w) => w.id === id)
			return workflow === undefined ? Effect.fail(new WorkflowNotFound({ id })) : Effect.succeed(workflow)
		})
		const setWorkflow = (id: string, f: (w: Workflow) => Workflow) => Ref.update(workflows, (all) => all.map((w) => (w.id === id ? f(w) : w)))
		/** A version with steps on others' accounts asks each owner for their yes, unless they gave it already. */
		const askYes = Effect.fnUntraced(function* (workflow: Workflow, steps: ReadonlyArray<Step>, at: string) {
			const grantee = (yield* Ref.get(people)).members.find((m) => m.name === workflow.owner)?.id ?? builder.id
			const accounts = yield* Ref.get(connections)
			const given = yield* Ref.get(standings)
			const digest = definitionDigest(steps)
			for (const s of flatten(steps).filter(needsYes)) {
				const owner = accounts.find((c) => c.id === s.account)?.owner
				const key = keyOf(workflow.id, digest, s)
				if (owner === undefined || owner === builder.id || covering(given, key, at) !== undefined) continue
				const n = yield* Ref.getAndUpdate(next, (x) => x + 1)
				yield* Ref.update(asks, (all) => ask(all, { id: `yes-${n}`, key, automation: workflow.id, digest, connection: s.account ?? "", tool: s.event, grantee, owner, askedBy: builder.id, at, state: { _tag: "Pending" } }))
			}
		})
		/** Publishing or testing is your yes for the steps on your own accounts, for the workflow owner's runs. */
		const giveYes = Effect.fnUntraced(function* (workflow: Workflow, steps: ReadonlyArray<Step>, at: string) {
			const grantee = (yield* Ref.get(people)).members.find((m) => m.name === workflow.owner)?.id ?? builder.id
			const accounts = yield* Ref.get(connections)
			yield* Ref.update(standings, (all) => yesesFrom({ standings: all, workflow: workflow.id, steps, connections: accounts, grantee, by: builder.id, at }))
		})
		const liveSteps = (id: string, live: number | null) =>
			Effect.map(Ref.get(versions), (all) => (all[id] ?? []).find((v) => v.number === live)?.steps)
		const changedFrom = (steps: ReadonlyArray<Step>, live: ReadonlyArray<Step> | undefined) =>
			live === undefined || JSON.stringify(strip(steps)) !== JSON.stringify(strip(live))
		/** A failure that lasts until the step changes, as a renamed sheet does until it's chosen again. */
		const stuckAt = (workflow: string, step: Step) =>
			seedRuns.find((r) => r.workflow === workflow && r.fail?.step === step.id && r.fail.while !== undefined && step.fields[r.fail.while.field] === r.fail.while.value)?.fail

		/**
		 * The assistant looks at a failed run when the workflow's policy has it watch and the rules let
		 * it (../../../domain/RunPolicy.ts): it says what went wrong in the thread and proposes a fix. A
		 * change to a step's field is also a proposed change, so the editor's panel can apply it.
		 */
		const look = Effect.fnUntraced(function* (id: string, run: RunSummary, steps: ReadonlyArray<Step>) {
			const reason = run.reason ?? ""
			const cause = (yield* Ref.get(causes))[run.id]
			const policy = (yield* Ref.get(workflows)).find((w) => w.id === id)?.policy
			const current = (yield* Ref.get(talk))[id] ?? { messages: [], changes: [], fixes: [] }
			const watch = { waiting: current.fixes.some((f) => f.status === "pending"), last: (yield* Ref.get(lastLook))[id] ?? null }
			if (cause === undefined || policy === undefined || !shouldLook(policy, watch, reason)) return
			yield* Ref.update(lastLook, (all) => ({ ...all, [id]: reason }))
			const n = yield* Ref.getAndUpdate(next, (x) => x + 1)
			const step = findIn(steps, cause.step)
			const number = numbering(steps).get(cause.step) ?? ""
			const where = `step ${number}${step === undefined ? "" : `, ${titleOf(step, steps)}`}`
			const app = appOf(step?.app ?? "")?.name ?? "the app"
			const remedy = cause.fail?.remedy
			const field = remedy === undefined || step === undefined ? undefined : eventOf(step.app, step.event)?.fields.find((f) => f.id === remedy.field)
			const label = (value: string) => accountChoices[`${step?.app ?? ""}.${remedy?.field ?? ""}`]?.find((o) => o.value === value)?.label ?? field?.options?.find((o) => o.value === value)?.label ?? value
			const made = { id: `fix-${n}`, run: run.id, reason, at: run.startedAt, status: "pending" } as const
			const fix: RunFix = remedy !== undefined && step !== undefined && field !== undefined
				? { ...made, title: `Choose “${label(remedy.value)}” as the ${field.label.toLowerCase()} in step ${number}`, why: cause.fail?.look ?? cause.fail?.why ?? reason,
					remedy: { _tag: "Change", change: made.id, step: step.id, field: field.label, before: remedy.was, after: label(remedy.value) } }
				: cause.problem === "Reconnect the account"
					? { ...made, title: `Reconnect ${app}`, why: `${app} signed the account out, so ${where} can’t run. Reconnect it, then replay the run.`, remedy: { _tag: "Reconnect", step: cause.step } }
					: cause.fail?.passing === true
						? { ...made, title: "Replay the run", why: cause.fail.look ?? cause.fail.why, remedy: { _tag: "Replay" } }
						: { ...made, title: cause.problem === undefined ? "Fix the data, then replay" : `Finish setting up step ${number}`,
							why: cause.fail?.look ?? cause.fail?.why ?? `The step isn’t set up: ${(cause.problem ?? "").toLowerCase()}. Finish it in the editor, publish, then replay.`,
							remedy: { _tag: "Elsewhere" } }
			const proposed: ReadonlyArray<ProposedChange> = fix.remedy._tag === "Change" && step !== undefined
				? [{ id: fix.remedy.change, title: fix.title, status: "proposed", target: { id: step.id, label: `Step ${number} · ${titleOf(step, steps)}` },
					change: { _tag: "Diff", kind: "text", before: fix.remedy.before, after: fix.remedy.after } }]
				: []
			if (step !== undefined && remedy !== undefined && fix.remedy._tag === "Change") {
				yield* Ref.update(fieldEdits, (all) => ({ ...all, [made.id]: { step: step.id, field: remedy.field, before: step.fields[remedy.field] ?? "", after: remedy.value } }))
			}
			const body = `A run failed at ${where}. ${fix.why}${fix.remedy._tag === "Change" ? ` I’d ${fix.title.charAt(0).toLowerCase()}${fix.title.slice(1)}; accept it below.` : ""}`
			yield* Ref.update(talk, (all) => {
				const was = all[id] ?? { messages: [], changes: [], fixes: [] }
				return { ...all, [id]: {
					messages: [...was.messages, { id: `look-${n}`, actor: assistant, at: run.startedAt, body }],
					changes: [...was.changes, ...proposed],
					fixes: [fix, ...was.fixes],
				} }
			})
		})

		/**
		 * Plays the steps against their samples: a filter stops the run when its rules don't hold, paths
		 * follow the first path whose rules hold (the last is the fallback), and a step that isn't set up
		 * fails, with what would fix it. `reuseBefore` marks the steps before it as reused.
		 */
		const execute = (workflow: Workflow, at: string, trigger: string, options: { readonly test: boolean; readonly reuseBefore?: string; readonly fail?: SeedFailure | undefined; readonly seeded?: boolean; readonly input?: Readonly<Record<string, string>>
			/** approval steps answered so far, by step id; a seeded run approves at once unless it waits */
			readonly decisions?: Readonly<Record<string, Decision>>; readonly waits?: boolean
			/** the run this one continues, after an approval: it keeps that run's id and place */
			readonly continues?: string
			/** the workflows that called their way here, outermost first */
			readonly chain?: ReadonlyArray<{ readonly id: string; readonly title: string }>
			/** the run and step that called this one */
			readonly startedBy?: { readonly label: string; readonly href: string } }): Effect.Effect<RunSummary> => Effect.gen(function* () {
			const id = options.continues ?? `run-${workflow.id}-${yield* Ref.getAndUpdate(next, (x) => x + 1)}`
			// while every workflow is paused, nothing new runs: the run is refused, to replay later
			const stopped = (yield* Ref.get(workspace)).paused
			const blockedApps = (yield* Ref.get(workspace)).blocked ?? []
			if (stopped !== null && !options.test && options.seeded !== true) {
				const refused: RunSummary = {
					id, title: workflow.title, trigger, startedAt: at, durationMs: 0, status: "refused", statusLabel: "Paused", reason: pausedReason(stopped),
					...(workflow.live === null ? {} : { version: `v${workflow.live}` }), cost: tasks(0), can: ["replay", "delete"],
				}
				yield* Ref.update(runs, (r) => ({ ...r, [workflow.id]: [refused, ...(r[workflow.id] ?? []).filter((x) => x.id !== id)] }))
				yield* Ref.update(runSteps, (r) => ({ ...r, [id]: [] }))
				return refused
			}
			const accounts = yield* Ref.get(connections)
			const yeses = yield* Ref.get(standings)
			const members = (yield* Ref.get(people)).members
			// a real run's steps on an account run under their owner's yes for the live version
			const digest = options.test === true ? null : definitionDigest((yield* liveSteps(workflow.id, workflow.live)) ?? workflow.steps)
			const first = workflow.steps[0]
			const ranUnder = new Map<string, string>()
			const used: Array<string> = []
			// data the trigger received in place of its sample: a replay with changes, or a held event
			const all = options.input === undefined || first === undefined ? workflow.steps : editStep(workflow.steps, first.id, (s) => ({
				...s, sample: null, test: { status: "succeeded", at, output: { ...outputOf(s), ...options.input }, input: {}, stale: false },
			}))
			const numbers = numbering(all)
			const order = flatten(all).map((s) => s.id)
			const reuseAt = options.reuseBefore === undefined ? -1 : order.indexOf(options.reuseBefore)
			const out: Array<RunStep> = []
			// Call a workflow steps start their workflow once the run's own steps are played
			const calls: Array<{ readonly at: number; readonly step: Step; readonly callee: Workflow; readonly input: string }> = []
			const chain = options.chain ?? []
			// a call is admitted at its own step: a called workflow that's off or gone fails that step there
			const callable = yield* Ref.get(workflows)
			const state: { halted: "failed" | "filtered" | "handled" | "waiting" | "declined" | null; failure: string | undefined; asked: Array<ApprovalRequest>; cause: Cause | undefined } = { halted: null, failure: undefined, asked: [], cause: undefined }
			const halts = { filtered: "the filter stopped the run", failed: "an earlier step failed", handled: "the error handler ran instead", waiting: "waits for the approval", declined: "the approver declined" } as const
			const name = (s: Step) => `${numbers.get(s.id) ?? ""}. ${titleOf(s, all)}`
			// a step's error handler runs in place of the steps after it; the run ends there, handled
			const failed = (s: Step, failure: string) => {
				state.failure = failure
				const handler = handlerOf(s)
				if (handler === undefined || handler.steps.length === 0) {
					state.halted = "failed"
					return
				}
				play(handler.steps)
				if (state.halted === null) state.halted = "handled"
			}
			const passOver = (s: Step) => {
				for (const x of flatten(handlerOf(s)?.steps ?? [])) out.push({ id: x.id, title: name(x), status: "skipped", reason: "the step didn’t fail" })
			}
			const play = (sequence: ReadonlyArray<Step>): void => {
				for (const s of sequence) {
					if (state.halted !== null) {
						out.push({ id: s.id, title: name(s), status: state.halted === "waiting" ? "queued" : "skipped", reason: halts[state.halted] })
						continue
					}
					if (s.disabled) {
						out.push({ id: s.id, title: name(s), status: "skipped", reason: "turned off" })
						continue
					}
					const app = appOf(s.app)
					const event = eventOf(s.app, s.event)
					// what the step was given, shown for a failed step too, so its input can be checked
					const input = Object.fromEntries((event?.fields ?? []).filter((f) => f.kind !== "conditions" && fieldShown(f, s.fields)).map((f) => [f.label, resolve(s.fields[f.id] ?? "", all)]))
					const problem = problemOf(s, all, accounts, blockedApps)
					if (problem !== undefined) {
						const account = accounts.find((c) => c.id === s.account)
						const expired = problem === "Reconnect the account"
						const off = problem === "App turned off"
						const reason = expired
							? `${app?.name ?? "The app"} refused the request: ${account?.reason ?? "the account’s sign-in expired."}`
							: off ? `${app?.name ?? "The app"} is turned off for this workspace.` : `${problem} before this step can run.`
						const why = expired
							? `${app?.name ?? "The app"} signs an account out when its password changes or after 90 days unused, and every step that uses ${account?.label ?? "it"} stops. Reconnect it, then replay from this step.`
							: off ? "An owner or admin turned it off under Allowed apps, so no step that uses it runs. Once it’s allowed again, replay from this step."
							: "The step isn’t set up, so the run couldn’t do it. Finish it in the editor, publish, then replay."
						out.push({ id: s.id, title: name(s), status: "failed", reason, why, ...(Object.keys(input).length === 0 ? {} : { input: JSON.stringify(input, null, 2) }), fix: { label: expired ? `Reconnect ${app?.name ?? "the account"}` : "Open the step" } })
						state.cause = { step: s.id, problem }
						failed(s, `Step ${numbers.get(s.id) ?? ""}, ${titleOf(s, all)}: ${problem.toLowerCase()}.`)
						continue
					}
					const unapproved = digest === null || options.seeded === true || !needsYes(s) ? undefined : (() => {
						const account = accounts.find((c) => c.id === s.account)
						const owner = account?.owner ?? ""
						return account === undefined ? undefined : missingYes({
							standings: yeses, key: keyOf(workflow.id, digest, s), mine: owner === builder.id, now: at,
							owner: members.find((m) => m.id === owner)?.name ?? "its owner", account: account.label,
						})
					})()
					if (unapproved !== undefined) {
						const mine = accounts.find((c) => c.id === s.account)?.owner === builder.id
						out.push({
							id: s.id, title: name(s), status: "failed", reason: unapproved,
							why: `A step that changes something through an account runs only under its owner’s yes for this exact version. Publishing or testing gives that yes; any change to the steps needs it again. ${mine ? "Give it under Connections" : "Once they say yes"}, then replay from this step.`,
							...(mine ? { reasonHref: "/connections" } : {}),
							...(Object.keys(input).length === 0 ? {} : { input: JSON.stringify(input, null, 2) }),
						})
						state.cause = { step: s.id, problem: unapproved }
						failed(s, `Step ${numbers.get(s.id) ?? ""}, ${titleOf(s, all)}: ${unapproved}`)
						continue
					}
					// the yes it ran under, named on the step
					const yes = digest === null || options.seeded === true || !needsYes(s) ? undefined : covering(yeses, keyOf(workflow.id, digest, s), at)
					if (yes !== undefined) used.push(yes.key)
					if (yes !== undefined) ranUnder.set(s.id, ranUnderLine(yes, members.find((m) => m.id === yes.grantedBy)?.name ?? "its owner"))
					const fail = options.fail?.step === s.id ? options.fail : options.seeded === true ? undefined : stuckAt(workflow.id, s)
					if (fail !== undefined) {
						out.push({
							id: s.id, title: name(s), status: "failed", reason: fail.reason, why: fail.why, durationMs: fail.passing === true ? 30_000 : 380,
							...(Object.keys(input).length === 0 ? {} : { input: JSON.stringify(input, null, 2) }),
							...(fail.fix === undefined ? {} : { fix: { label: fail.fix } }),
						})
						state.cause = { step: s.id, fail }
						failed(s, `Step ${numbers.get(s.id) ?? ""}, ${titleOf(s, all)}: ${fail.reason}`)
						continue
					}
					const reused = flatten(all).findIndex((x) => x.id === s.id) < reuseAt
					const base = {
						id: s.id, title: name(s), durationMs: app?.builtIn === undefined ? 420 : 12,
						...(Object.keys(input).length === 0 ? {} : { input: JSON.stringify(input, null, 2) }),
						...(reused ? { reused: true } : {}),
					}
					if (s.kind === "filter") {
						const passed = holds(s.fields.conditions ?? "", all)
						out.push({ ...base, status: "succeeded", output: JSON.stringify({ passed }, null, 2) })
						if (!passed) state.halted = "filtered"
						continue
					}
					if (s.kind === "paths") {
						const chosen = s.paths.find((p, i) => i === s.paths.length - 1 || holds(p.conditions, all))
						out.push({ ...base, status: "succeeded", output: JSON.stringify({ path: chosen?.label ?? null }, null, 2) })
						if (chosen !== undefined) play(chosen.steps)
						continue
					}
					// an approval step waits for its approver on a real run; tests approve at once
					if (s.app === "approval" && !options.test) {
						const approver = approverOf(s)
						const decision = options.decisions?.[s.id] ?? (options.seeded === true && options.waits !== true ? { choice: "approved", actor: approver, at } : undefined)
						if (decision === undefined) {
							const request = resolveReadable(s.fields.request ?? "", all)
							const title = request === "" ? titleOf(s) : request
							const { durationMs: _unfinished, ...asking } = base
							out.push({ ...asking, status: "waiting", reason: `Waiting for ${approver.name}` })
							state.asked.push({
								id: `approval-${id}-${s.id}`, workflow: workflow.id, workflowTitle: workflow.title, run: id, step: s.id, title, approver, at,
								fields: Object.entries(outputOf(all[0]!)).slice(0, 4).map(([path, value]) => ({
									label: eventOf(all[0]!.app, all[0]!.event)?.outputs.find((o) => o.path === path)?.label ?? path,
									value: labeledValue(all[0]!, path, value),
								})),
								state: { _tag: "Pending" },
							})
							state.halted = "waiting"
							continue
						}
						out.push({ ...base, status: "succeeded", output: JSON.stringify({ decision: decision.choice, decided_by: decision.actor.name }, null, 2) })
						if (decision.choice === "declined") {
							state.halted = "declined"
							state.failure = `${decision.actor.name} declined.`
						}
						continue
					}
					// a real run's call starts the other workflow; past the depth limit, the run stops there
					if (s.app === "subflow" && s.event === "call" && !options.test) {
						if (chain.length + 1 >= MAX_CALL_DEPTH) {
							const loop = [...chain.map((c) => c.title), workflow.title, "…"]
							out.push({ ...base, status: "failed", reason: `Stopped: workflows called each other ${MAX_CALL_DEPTH} deep.`, why: `${loop.join(" → ")}. A workflow that calls itself, directly or through another, never ends. Change a Call a workflow step so the calls stop.`, fix: { label: "Open the step" } })
							failed(s, `Step ${numbers.get(s.id) ?? ""}, ${titleOf(s, all)}: workflows called each other ${MAX_CALL_DEPTH} deep.`)
							continue
						}
						const callee = callable.find((w) => w.id === s.fields["workflow"])
						if (callee === undefined || (callee.status !== "on" && options.seeded !== true)) {
							const reason = callee === undefined ? "The workflow it calls is gone." : `${callee.title} is off, so it didn’t start.`
							out.push({ ...base, status: "failed", reason, why: callee === undefined ? "Pick another workflow in the step, publish, then replay." : `Turn ${callee.title} on, then replay from this step.`, fix: { label: "Open the step" } })
							failed(s, `Step ${numbers.get(s.id) ?? ""}, ${titleOf(s, all)}: ${reason}`)
							continue
						}
						// it starts here and runs on its own; this run goes on without waiting for it
						out.push({ ...base, status: "succeeded" })
						calls.push({ at: out.length - 1, step: s, callee, input: resolve(s.fields["input"] ?? "", all) })
						continue
					}
					const output = outputOf(s)
					out.push({
						...base, status: "succeeded",
						...(Object.keys(output).length === 0 ? {} : { output: JSON.stringify(output, null, 2) }),
						...(s.kind === "delay" && options.test ? { reason: "Tests skip the wait" } : {}),
					})
					if (s.kind === "loop") play(s.paths[0]?.steps ?? [])
					passOver(s)
				}
			}
			play(all)
			for (const call of calls) {
				const callee = call.callee
				const was = out[call.at]!
				const steps = options.seeded === true ? callee.steps : ((yield* liveSteps(callee.id, callee.live)) ?? callee.steps)
				const child = yield* execute({ ...callee, steps }, at, `Called by ${workflow.title}`, {
					test: false, ...(options.seeded === true ? { seeded: true } : {}),
					input: { input: call.input, caller: workflow.title },
					chain: [...chain, { id: workflow.id, title: workflow.title }],
					startedBy: { label: `${workflow.title} › ${name(call.step)}`, href: WorkflowRoute.print(runRoute(workflow.id, id)) },
				})
				out[call.at] = { ...was, output: JSON.stringify({ run: child.id }, null, 2), started: { label: `${callee.title} · ${child.statusLabel ?? statusWord[child.status]}`, href: WorkflowRoute.print(runRoute(callee.id, child.id)) } }
			}
			const sideEffects = out.some((r) => r.status === "succeeded" && appOf(findIn(all, r.id)?.app ?? "")?.builtIn === undefined && findIn(all, r.id)?.kind !== "trigger")
			const run: RunSummary = {
				id, title: workflow.title, trigger, startedAt: at, durationMs: out.reduce((t, s) => t + (s.durationMs ?? 0), 180),
				status: state.halted === "failed" ? "failed" : state.halted === "filtered" ? "skipped" : state.halted === "waiting" ? "waiting" : state.halted === "declined" ? "stopped" : "succeeded",
				...(state.halted === "filtered" ? { statusLabel: "Filtered", reason: "The filter’s conditions weren’t met." } : {}),
				...(state.halted === "waiting" ? { statusLabel: "Needs approval", reason: `Waiting for ${state.asked[0]?.approver.name ?? "an approver"}.` } : {}),
				...(state.halted === "declined" ? { statusLabel: "Declined" } : {}),
				...(state.halted === "handled" ? { statusLabel: "Handled" } : {}),
				...(state.failure === undefined ? {} : { reason: state.failure }),
				...(options.test ? { test: true } : {}),
				...(options.startedBy === undefined ? {} : { startedBy: options.startedBy }),
				...(workflow.live === null ? {} : { version: `v${workflow.live}` }),
				...(sideEffects ? { sideEffects: true } : {}),
				cost: tasks(out.filter((r) => r.status === "succeeded" && r.reused !== true && appOf(findIn(all, r.id)?.app ?? "")?.builtIn === undefined).length),
				can: state.halted === "failed" ? ["replay", "replayFromStart", "replayFromStep", "delete"] : state.halted === "waiting" ? ["delete"] : ["replayFromStart", "replayFromStep", "delete"],
			}
			const kept = options.continues === undefined ? undefined : ((yield* Ref.get(runs))[workflow.id] ?? []).find((r) => r.id === options.continues)
			yield* Ref.update(runs, (r) => ({ ...r, [workflow.id]: kept === undefined
				? [run, ...(r[workflow.id] ?? [])]
				: (r[workflow.id] ?? []).map((x) => (x.id === kept.id ? { ...run, trigger: kept.trigger, startedAt: kept.startedAt, ...(kept.replayCount === undefined ? {} : { replayCount: kept.replayCount }) } : x)) }))
			yield* Ref.update(approvals, (all) => [...state.asked, ...all])
			yield* Ref.update(runDecisions, (r) => ({ ...r, [id]: options.decisions ?? {} }))
			// a yes for so many runs counts each run that called through it
			yield* Ref.update(standings, (all) => [...new Set(used)].reduce(use, all))
			yield* Ref.update(runSteps, (r) => ({ ...r, [id]: out.map((x) => (x.status === "succeeded" && ranUnder.has(x.id) ? { ...x, ranUnder: ranUnder.get(x.id)! } : x)) }))
			yield* Ref.update(runInputs, (r) => ({ ...r, [id]: first === undefined ? {} : outputOf(all[0]!) }))
			// the policy turns a live workflow off after too many failed runs in a row; tests don't count
			if (!options.test && options.seeded !== true && workflow.status === "on") {
				const statuses = ((yield* Ref.get(runs))[workflow.id] ?? []).filter((r) => r.test !== true).map((r) => r.status)
				if (shouldPause(workflow.policy, statuses)) {
					yield* setWorkflow(workflow.id, (w) => ({ ...w, status: "off", paused: `Turned off after ${failuresInARow(statuses)} failed runs in a row. Fix the step, then turn it on.` }))
				}
			}
			if (!options.test && run.status === "failed" && state.cause !== undefined) {
				const cause = state.cause
				yield* Ref.update(causes, (all) => ({ ...all, [id]: cause }))
				yield* look(workflow.id, run, all)
			}
			return run
		})

		// the seed runs are played from the seed steps, so their steps match what the runner does
		for (const seed of [...seedRuns].reverse()) {
			const workflow = seedWorkflows.find((w) => w.id === seed.workflow)
			if (workflow === undefined) continue
			const steps = seed.sample === undefined ? workflow.steps : editStep(workflow.steps, workflow.steps[0]!.id, (s) => ({ ...s, sample: seed.sample ?? null, test: null }))
			const run = yield* execute({ ...workflow, steps }, seed.at, seed.trigger, { test: seed.test, fail: seed.fail, seeded: true, ...(seed.waits === true ? { waits: true } : {}) })
			// autoreplay tries a run that failed for a passing reason once more, five minutes later
			if (seed.autoreplay !== undefined && run.status === "failed") {
				const later = new Date(Date.parse(seed.at) + 5 * 60_000).toISOString()
				yield* execute({ ...workflow, steps }, later, "Autoreplay", { test: false, fail: seed.autoreplay === "failed" ? seed.fail : undefined, seeded: true })
				yield* Ref.update(runs, (all) => ({ ...all, [workflow.id]: (all[workflow.id] ?? []).map((r) => (r.id === run.id ? { ...r, replayCount: 1 } : r)) }))
			}
		}

		// the size case: a 200-step workflow, 10,000 runs of event sign-ups and 5,000 audit entries
		if (sampleHuge()) {
			yield* Ref.update(workflows, (all) => [...all, hugeWorkflow])
			yield* Ref.update(talk, (all) => ({ ...all, [hugeWorkflow.id]: { messages: [], changes: [], fixes: [] } }))
			const played = (yield* Ref.get(runs))["event-signups"] ?? []
			const big = hugeRuns("event-signups", "Event sign-ups to a sheet", Date.parse(sampleNow), (yield* Ref.get(runSteps))[played[0]?.id ?? ""] ?? [])
			yield* Ref.update(runs, (all) => ({ ...all, "event-signups": [...played, ...big.runs], [hugeWorkflow.id]: [] }))
			yield* Ref.update(runSteps, (all) => ({ ...all, ...big.steps }))
			yield* Ref.set(log, hugeAudit(Date.parse(sampleNow), seedWorkflows))
			yield* Ref.set(logged, 5000)
		}

		// the edge cases: long, emoji and right-to-left titles; or nothing built yet
		const fixture = sampleFixture()
		if (fixture === "worst") yield* Ref.update(workflows, (all) => all.map((w, i) => ({ ...w, ...edgeTitles[i % edgeTitles.length]! })))
		if (fixture === "empty") {
			yield* Ref.set(workflows, [])
			yield* Ref.set(runs, {})
			yield* Ref.set(held, {})
		}

		const thisMonth = (history: ReadonlyArray<RunSummary>) => history.filter((r) => r.test !== true)
		const taskCount = (history: ReadonlyArray<RunSummary>) => thisMonth(history).reduce((n, r) => n + (r.cost?.value ?? 0), 0)
		// what the person looking may do: the folder's say, unless they own the workflow
		const accessIn = (all: ReadonlyArray<Folder>, folder: string): Access => {
			const found = all.find((f) => f.id === folder)
			return found === undefined ? "editor" : folderAccess(found, builder.id)
		}
		const withAccess = (workflow: Workflow, all: ReadonlyArray<Folder>): Workflow => ({ ...workflow, access: workflowAccess(accessIn(all, workflow.folder), workflow.owner === builder.name) })
		const summary = (workflow: Workflow, all: Readonly<Record<string, ReadonlyArray<RunSummary>>>, accounts: ReadonlyArray<Connection>, filed: ReadonlyArray<Folder>): WorkflowSummary => {
			const history = all[workflow.id] ?? []
			const last = history[0]
			return {
				id: workflow.id, title: workflow.title, description: workflow.description, status: workflow.status, folder: workflow.folder, owner: workflow.owner,
				access: workflowAccess(accessIn(filed, workflow.folder), workflow.owner === builder.name),
				live: workflow.live, changed: workflow.changed, steps: flatten(workflow.steps).length,
				runs: history.length, lastRun: last === undefined ? null : { status: last.status, startedAt: last.startedAt },
				apps: [...new Set(flatten(workflow.steps).flatMap((step) => appOf(step.app)?.name ?? []))],
				problems: problemsOf(workflow.steps, accounts).length,
				failing: history.filter(needsLook).length,
				tasks: taskCount(history),
				...(isCallable(workflow.steps) ? { callable: true } : {}),
			}
		}
		const blankWorkflow = (n: number, title: string, folder: string, steps: ReadonlyArray<Step>): Workflow => ({
			id: `workflow-${n}`, title: title.trim() || "Untitled workflow", description: "", status: "draft", live: null, changed: true, alerts: true, policy: { ...defaultPolicy, watch: false }, paused: null, addressVersion: 1,
			folder, owner: builder.name, steps,
		})
		const add = Effect.fnUntraced(function* (workflow: Workflow) {
			yield* Ref.update(workflows, (all) => [...all, workflow])
			yield* Ref.update(runs, (all) => ({ ...all, [workflow.id]: [] }))
			yield* Ref.update(talk, (all) => ({ ...all, [workflow.id]: { messages: [], changes: [], fixes: [] } }))
			return workflow
		})
		// a fix's change and the fix move together: answering one answers the other
		const setChange = (id: string, change: string, status: ProposedChange["status"]) => {
			const fixStatus: RunFix["status"] = status === "accepted" ? "accepted" : status === "dismissed" ? "dismissed" : "pending"
			return Ref.update(talk, (all): Readonly<Record<string, AssistantState>> => ({ ...all, [id]: { ...all[id]!,
				changes: all[id]!.changes.map((c): ProposedChange => (c.id === change ? { ...c, status } : c)),
				fixes: all[id]!.fixes.map((f): RunFix => (f.remedy._tag === "Change" && f.remedy.change === change ? { ...f, status: fixStatus } : f)),
			} }))
		}
		const saveSteps = Effect.fnUntraced(function* (id: string, steps: ReadonlyArray<Step>) {
			const workflow = yield* find(id)
			const live = yield* liveSteps(id, workflow.live)
			yield* setWorkflow(id, (w) => ({ ...w, steps, changed: changedFrom(steps, live) }))
			return yield* find(id)
		})

		const service: Workflows["Service"] = Workflows.of({
			list: read(Effect.gen(function* () {
				const all = yield* Ref.get(runs)
				const accounts = yield* Ref.get(connections)
				const filed = yield* Ref.get(folders)
				return (yield* Ref.get(workflows)).map((w) => summary(w, all, accounts, filed))
			})),
			get: (id) => read(Effect.gen(function* () {
				return withAccess(yield* find(id), yield* Ref.get(folders))
			})),
			create: ({ title, folder, description, steps }) => roundTrip(Effect.gen(function* () {
				const n = yield* Ref.getAndUpdate(next, (x) => x + 1)
				const first = (yield* Ref.get(folders))[0]?.id ?? ""
				const made = blankWorkflow(n, title, folder ?? first, steps ?? [emptyStep(`trigger-${n}`, "trigger")])
				return yield* add(description === undefined ? made : { ...made, description })
			})),
			folders: read(Effect.map(Ref.get(folders), (all) => all.map((f) => ({ ...f, access: folderAccess(f, builder.id) })))),
			shareFolder: (id, change) => roundTrip(Effect.gen(function* () {
				const folder = (yield* Ref.get(folders)).find((f) => f.id === id)
				if (folder === undefined) return yield* Effect.fail(new NotAllowed({ reason: "That folder is gone." }))
				if (!mayShare(folderAccess(folder, builder.id))) return yield* Effect.fail(new NotAllowed({ reason: `Only ${personName(folder.owner)} can share ${folder.name}.` }))
				const others = folder.shares.filter((s) => s.member !== (change._tag === "Everyone" ? "" : change.member))
				const next: Folder = change._tag === "Everyone" ? { ...folder, everyone: change.role }
					: change._tag === "Remove" ? { ...folder, shares: others }
					: change.member === folder.owner ? folder
					: { ...folder, shares: [...others, { member: change.member, role: change.role }] }
				yield* Ref.update(folders, (all) => all.map((f) => (f.id === id ? next : f)))
				const role = (r: "viewer" | "editor") => (r === "editor" ? "can edit" : "can view")
				yield* record({
					action: change._tag === "Everyone" ? `Everyone ${role(change.role)} ${folder.name}`
						: change._tag === "Remove" ? `Removed ${personName(change.member)} from ${folder.name}`
						: `${personName(change.member)} ${role(change.role)} ${folder.name}`,
					kind: "workspace", place: folder.name,
				})
				return { ...next, access: folderAccess(next, builder.id) }
			})),
			createFolder: (name) => roundTrip(Effect.gen(function* () {
				const n = yield* Ref.getAndUpdate(next, (x) => x + 1)
				const folder: Folder = { id: `folder-${n}`, name: name.trim() || "New folder", owner: builder.id, everyone: "editor", shares: [] }
				yield* Ref.update(folders, (all) => [...all, folder])
				return folder
			})),
			move: (id, folder) => roundTrip(Effect.gen(function* () {
				yield* find(id)
				yield* setWorkflow(id, (w) => ({ ...w, folder }))
				return yield* find(id)
			})),
			templates: read(Effect.map(Ref.get(templates), (all) => all.map((t) => t.template))),
			saveAsTemplate: (id, input, at) => roundTrip(Effect.gen(function* () {
				const workflow = yield* Effect.mapError(find(id), () => new TemplateRefused({ reason: "This workflow no longer exists." }))
				const all = yield* Ref.get(templates)
				const problem = templateProblem(input, all.map((t) => t.template))
				if (problem !== undefined) return yield* Effect.fail(new TemplateRefused({ reason: problem }))
				if (flatten(workflow.steps).every((s) => s.app === "")) return yield* Effect.fail(new TemplateRefused({ reason: "Add a step first: an empty workflow makes an empty template." }))
				// no accounts, tests or chosen samples: a teammate picks their own
				const clean = (steps: ReadonlyArray<Step>): ReadonlyArray<Step> => steps.map((s) => ({ ...s, test: null, sample: null, account: null, paths: s.paths.map((p) => ({ ...p, steps: clean(p.steps) })) }))
				const n = yield* Ref.getAndUpdate(next, (x) => x + 1)
				const template: WorkflowTemplate = {
					id: `team-${n}`, title: input.title.trim(), description: input.description.trim(), category: input.category,
					// the apps a teammate connects; built-in tools need no account
					apps: [...new Set(flatten(workflow.steps).flatMap((s) => { const app = appOf(s.app); return app === undefined || (app.builtIn !== undefined && app.builtIn !== "trigger") ? [] : [app.name] }))],
					steps: flatten(workflow.steps).length, uses: 0,
					team: { author: personName(builder.id), at, canRemove: true },
				}
				yield* Ref.update(templates, (list) => [{ template, steps: clean(workflow.steps) }, ...list])
				yield* record({ at, action: "Saved a workflow as a team template", kind: "workflow", target: { label: template.title } })
				return template
			})),
			removeTemplate: (template) => roundTrip(Effect.gen(function* () {
				const found = (yield* Ref.get(templates)).find((t) => t.template.id === template)
				if (found === undefined) return yield* Effect.fail(new TemplateRefused({ reason: "That template is already gone." }))
				if (found.template.team === undefined) return yield* Effect.fail(new TemplateRefused({ reason: "Starter templates come with the app and stay." }))
				if (!found.template.team.canRemove) return yield* Effect.fail(new TemplateRefused({ reason: "Only its author or an admin can remove it." }))
				yield* Ref.update(templates, (list) => list.filter((t) => t.template.id !== template))
				yield* record({ action: "Removed a team template", kind: "workflow", target: { label: found.template.title } })
			})),
			useTemplate: (template, folder) => roundTrip(Effect.gen(function* () {
				const found = (yield* Ref.get(templates)).find((t) => t.template.id === template)
				if (found === undefined) return yield* Effect.fail(new WorkflowNotFound({ id: template }))
				const n = yield* Ref.getAndUpdate(next, (x) => x + 1)
				const accounts = yield* Ref.get(connections)
				// the same step ids, so the data each step maps from still points at the right step
				const untested = (steps: ReadonlyArray<Step>): ReadonlyArray<Step> => steps.map((s) => ({
					...s, test: null, sample: null,
					account: appOf(s.app)?.auth === true ? (accounts.find((c) => c.app === s.app && c.status === "connected")?.id ?? null) : null,
					paths: s.paths.map((p) => ({ ...p, steps: untested(p.steps) })),
				}))
				const made = { ...blankWorkflow(n, found.template.title, folder, untested(found.steps)), description: found.template.description }
				return yield* add(made)
			})),
			history: read(Effect.gen(function* () {
				const all = yield* Ref.get(runs)
				const inputs = yield* Ref.get(runInputs)
				return Object.entries(all)
					.flatMap(([workflow, list]) => list.map((run) => {
						const data = Object.values(inputs[run.id] ?? {}).filter((v) => v.trim() !== "").join(" · ")
						return data === "" ? { workflow, run } : { workflow, run, data }
					}))
					.toSorted((a, b) => b.run.startedAt.localeCompare(a.run.startedAt))
			})),
			settings: read(Ref.get(settings)),
			updateSettings: (change) => roundTrip(Ref.updateAndGet(settings, (s) => ({ ...s, ...change }))),
			usage: read(Effect.gen(function* () {
				const all = yield* Ref.get(runs)
				const byWorkflow = (yield* Ref.get(workflows))
					.map((w) => ({ id: w.id, title: w.title, tasks: taskCount(all[w.id] ?? []), runs: thisMonth(all[w.id] ?? []).length }))
					.filter((w) => w.runs > 0)
					.toSorted((a, b) => b.tasks - a.tasks)
				return { used: byWorkflow.reduce((n, w) => n + w.tasks, 0), limit: 100, plan: "Free plan", byWorkflow }
			})),
			disconnect: (account) => roundTrip(Effect.gen(function* () {
				const gone = (yield* Ref.get(connections)).find((c) => c.id === account)
				if (gone !== undefined && gone.owner !== builder.id) {
					const owner = (yield* Ref.get(people)).members.find((m) => m.id === gone.owner)?.name ?? "its owner"
					return yield* Effect.fail(new NotAllowed({ reason: `Only ${owner} can disconnect it.` }))
				}
				yield* Ref.update(connections, (all) => all.filter((c) => c.id !== account))
				if (gone !== undefined) yield* record({ action: `Disconnected ${appOf(gone.app)?.name ?? gone.app}`, kind: "connection", place: gone.label })
			})),
			update: (id, change) => roundTrip(Effect.gen(function* () {
				const before = yield* find(id)
				yield* setWorkflow(id, (w) => ({
					...w,
					...(change.title === undefined ? {} : { title: change.title.trim() || w.title }),
					...(change.description === undefined ? {} : { description: change.description.trim() }),
					...(change.alerts === undefined ? {} : { alerts: change.alerts }),
					...(change.policy === undefined || policyProblem(change.policy) !== undefined ? {} : { policy: change.policy }),
				}))
				const after = yield* find(id)
				if (change.policy !== undefined && JSON.stringify(before.policy) !== JSON.stringify(after.policy)) yield* record({ action: "Changed what happens when runs fail", kind: "workflow", target: targetOf(after) })
				// turned on, it looks at the newest failed run nobody has replayed
				if (before.policy.watch !== true && after.policy.watch === true) {
					const newest = ((yield* Ref.get(runs))[id] ?? []).find(needsLook)
					if (newest !== undefined) yield* look(id, newest, after.steps)
				}
				return after
			})),
			saveSteps: (id, steps) => roundTrip(saveSteps(id, steps)),
			// each AI step with cases is tested as its own Test would, so its results show on the step too
			runCases: Effect.fnUntraced(function* (id, at) {
				const workflow = yield* find(id)
				const numbers = numbering(workflow.steps)
				const results = yield* Effect.forEach(stepsWithCases(flatten(workflow.steps)), (s) =>
					Effect.map(service.testStep(id, s.id, at), (test) => ({ step: `${numbers.get(s.id) ?? ""}. ${titleOf(s, workflow.steps)}`, results: test.cases ?? [] })))
				return casesSummary(results)
			}),
			testStep: (id, stepId, at) => roundTrip(Effect.gen(function* () {
				const workflow = yield* find(id)
				const step = flatten(workflow.steps).find((s) => s.id === stepId)
				const accounts = yield* Ref.get(connections)
				const problem = step === undefined ? "The step was removed" : problemOf(step, workflow.steps, accounts)
				const event = step === undefined ? undefined : eventOf(step.app, step.event)
				const input = step === undefined ? {} : Object.fromEntries((event?.fields ?? []).filter((f) => f.kind !== "conditions" && fieldShown(f, step.fields)).map((f) => [f.id, resolve(step.fields[f.id] ?? "", workflow.steps)]))
				const result: StepTest = problem !== undefined || step === undefined
					? { status: "failed", at, input, output: {}, error: problem === "Reconnect the account" ? `${appOf(step?.app ?? "")?.name ?? "The app"} refused the request: the account’s sign-in expired. Reconnect it and test again.` : `${problem ?? "Set up the step"} before testing it.`, stale: false }
					: stuckAt(id, step) !== undefined
						? { status: "failed", at, input, output: {}, error: `${stuckAt(id, step)?.reason ?? ""} ${stuckAt(id, step)?.why ?? ""}`.trim(), stale: false }
						: isQualityStep(step) ? aiTest(step, input, at)
						: step.app === "ai" && step.event === "agent" ? agentTest(step, input, accounts.filter((c) => visibleTo(c, builder.id)), at)
						: step.app === "email-in" && step.event === "parsed" ? parsedTest((yield* Ref.get(boxes)).find((b) => b.id === step.fields["mailbox"]), input, at)
						: { status: "succeeded", at, input, output: outputOf({ ...step, test: null }), stale: false }
				if (step !== undefined) {
					yield* saveSteps(id, editStep(workflow.steps, stepId, (s) => ({
						...s, test: result,
						// a trigger's test finds records; keep the chosen one, or take the newest
						sample: event?.samples === undefined ? s.sample : (event.samples.some((r) => r.id === s.sample) ? s.sample : (event.samples[0]?.id ?? null)),
					})))
				}
				return result
			})),
			publish: (id, note, at) => roundTrip(Effect.gen(function* () {
				const workflow = yield* find(id)
				const problems = [...publishProblemsOf(workflow.steps, yield* Ref.get(connections)), ...callLoops(id, workflow.steps, (yield* Ref.get(workflows)).filter((w) => w.id !== id), workflow.title)]
				if (problems.length > 0) return yield* Effect.fail(new NotReadyToPublish({ problems }))
				const number = (workflow.live ?? 0) + 1
				const before = ((yield* Ref.get(versions))[id] ?? []).find((v) => v.number === workflow.live)?.steps
				// without a note, the version says what changed
				const said = note.trim() !== "" ? note.trim() : before === undefined ? "First version" : changesNote(changesBetween(before, workflow.steps))
				const version: Version = { number, at, by: builder.name, note: said, steps: workflow.steps }
				yield* Ref.update(versions, (all) => ({ ...all, [id]: [version, ...(all[id] ?? [])] }))
				yield* setWorkflow(id, (w) => ({ ...w, live: number, changed: false, status: w.status === "off" ? "off" : "on" }))
				yield* giveYes(workflow, workflow.steps, at)
				yield* askYes(workflow, workflow.steps, at)
				return yield* find(id)
			})),
			newAddress: (id) => roundTrip(Effect.gen(function* () {
				yield* find(id)
				yield* setWorkflow(id, (w) => ({ ...w, addressVersion: w.addressVersion + 1 }))
				return yield* find(id)
			})),
			setOn: (id, on) => roundTrip(Effect.gen(function* () {
				const workflow = yield* find(id)
				if (workflow.live === null) return yield* Effect.fail(new NeverPublished())
				yield* setWorkflow(id, (w) => ({ ...w, status: on ? "on" : "off", paused: null }))
				yield* record({ action: on ? "Turned on" : "Turned off", kind: "workflow", target: targetOf(workflow) })
				return yield* find(id)
			})),
			versions: (id) => read(Effect.gen(function* () {
				yield* find(id)
				return (yield* Ref.get(versions))[id] ?? []
			})),
			restore: (id, number) => roundTrip(Effect.gen(function* () {
				const version = ((yield* Ref.get(versions))[id] ?? []).find((v) => v.number === number)
				if (version === undefined) return yield* find(id)
				const restored = yield* saveSteps(id, version.steps)
				yield* record({ action: `Restored v${number} to the draft`, kind: "workflow", target: targetOf(restored) })
				return restored
			})),
			connections: read(Effect.gen(function* () {
				const all = yield* Ref.get(workflows)
				// yours and the ones shared with the workspace; someone else's own stay theirs
				return (yield* Ref.get(connections)).filter((c) => visibleTo(c, builder.id)).map((c) => ({ ...c, usedIn: all.filter((w) => flatten(w.steps).some((s) => s.account === c.id)).length }))
			})),
			connect: (app, account) => roundTrip(Effect.gen(function* () {
				const existing = (yield* Ref.get(connections)).find((c) => c.id === account)
				if (existing !== undefined) {
					const fresh: Connection = { id: existing.id, app: existing.app, label: existing.label, status: "connected", owner: existing.owner, shared: existing.shared }
					yield* Ref.update(connections, (all) => all.map((c) => (c.id === existing.id ? fresh : c)))
					yield* record({ action: `Reconnected ${appOf(existing.app)?.name ?? existing.app}`, kind: "connection", place: existing.label })
					return fresh
				}
				const n = yield* Ref.getAndUpdate(next, (x) => x + 1)
				const made: Connection = { id: `${app}-${n}`, app, label: `${appOf(app)?.name ?? app} · tariq@northwind.example`, status: "connected", owner: builder.id, shared: false }
				yield* Ref.update(connections, (all) => [...all, made])
				yield* record({ action: `Connected ${appOf(app)?.name ?? app}`, kind: "connection", place: made.label })
				return made
			})),
			shareConnection: (account, shared) => roundTrip(Effect.gen(function* () {
				const found = (yield* Ref.get(connections)).find((c) => c.id === account && visibleTo(c, builder.id))
				if (found === undefined) return yield* Effect.fail(new NotAllowed({ reason: "That connection is gone." }))
				const admin = yield* Ref.get(people)
				const refusal = shareRefusal({
					connection: found, shared, me: builder.id, policy: (yield* Ref.get(workspace)).sharing,
					role: admin.members.find((m) => m.id === builder.id)?.role ?? "viewer",
					ownerName: admin.members.find((m) => m.id === found.owner)?.name ?? "its owner",
				})
				if (refusal !== undefined) return yield* Effect.fail(new NotAllowed({ reason: refusal }))
				const changed: Connection = { ...found, shared }
				if (found.shared === shared) return changed
				yield* Ref.update(connections, (all) => all.map((c) => (c.id === account ? changed : c)))
				yield* record({ action: shared ? "Shared a connection with the workspace" : "Stopped sharing a connection", kind: "connection", place: found.label })
				return changed
			})),
			standings: read(Effect.map(Ref.get(standings), (all) => all.filter((s) => s.grantedBy === builder.id))),
			setStanding: (key, on) => roundTrip(Effect.gen(function* () {
				const at = new Date(yield* sampleClock).toISOString()
				const found = (yield* Ref.get(standings)).find((s) => s.key === key)
				if (found === undefined) return yield* Effect.fail(new NotAllowed({ reason: "That yes is gone: the workflow changed since." }))
				if (found.grantedBy !== builder.id) return yield* Effect.fail(new NotAllowed({ reason: "Only the account’s owner gives or takes back this yes." }))
				if (isActive(found, at) === on) return
				const { revokedAt: _taken, usesLeft: _left, usesGranted: _granted, expiresAt: _ends, ...given } = found
				yield* Ref.update(standings, (all) => on ? all.map((s) => (s.key === key ? { ...given, at } : s)) : revoke(all, key, at))
				const title = (yield* Ref.get(workflows)).find((w) => w.id === found.automation)?.title ?? found.automation
				yield* record({ action: on ? "Gave a standing yes" : "Took back a standing yes", kind: "connection", place: (yield* Ref.get(connections)).find((c) => c.id === found.connection)?.label ?? found.connection, target: targetOf({ id: found.automation, title }) })
			})),
			limitStanding: (key, uses, days) => roundTrip(Effect.gen(function* () {
				const at = new Date(yield* sampleClock).toISOString()
				const found = (yield* Ref.get(standings)).find((s) => s.key === key)
				if (found === undefined) return yield* Effect.fail(new NotAllowed({ reason: "That yes is gone: the workflow changed since." }))
				if (found.grantedBy !== builder.id) return yield* Effect.fail(new NotAllowed({ reason: "Only the account’s owner gives or takes back this yes." }))
				const { revokedAt: _taken, usesLeft: _left, usesGranted: _granted, expiresAt: _ends, ...given } = found
				yield* Ref.update(standings, (all) => grant(all, { ...given, at, ...limitsOf({ uses, days, at }) }))
				const title = (yield* Ref.get(workflows)).find((w) => w.id === found.automation)?.title ?? found.automation
				yield* record({ action: "Gave a standing yes", kind: "connection", place: (yield* Ref.get(connections)).find((c) => c.id === found.connection)?.label ?? found.connection, target: targetOf({ id: found.automation, title }) })
			})),
			yesRequests: read(Effect.map(Ref.get(asks), (all) => all.filter((r) => r.owner === builder.id))),
			answerYes: (id, choice, at, days) => roundTrip(Effect.gen(function* () {
				const asked = (yield* Ref.get(asks)).find((r) => r.id === id && r.owner === builder.id)
				if (asked === undefined || asked.state._tag !== "Pending") return yield* Effect.fail(new ApprovalGone({ id }))
				const answered: StandingRequest = { ...asked, state: { _tag: "Answered", choice: choice === "approved" ? "approve" : "decline", actor: builder, at } }
				yield* Ref.update(asks, (all) => all.map((r) => (r.id === id ? answered : r)))
				if (choice === "approved") yield* Ref.update(standings, (all) => grant(all, { key: asked.key, automation: asked.automation, digest: asked.digest, connection: asked.connection, tool: asked.tool, grantee: asked.grantee, grantedBy: builder.id, at, ...limitsOf({ days, at }) }))
				const title = (yield* Ref.get(workflows)).find((w) => w.id === asked.automation)?.title ?? asked.automation
				yield* record({ action: choice === "approved" ? "Gave a standing yes" : "Declined a standing yes", kind: "connection", place: (yield* Ref.get(connections)).find((c) => c.id === asked.connection)?.label ?? asked.connection, target: targetOf({ id: asked.automation, title }) })
				return answered
			})),
			waitingYes: (id) => read(Effect.gen(function* () {
				const workflow = yield* find(id)
				const live = yield* liveSteps(id, workflow.live)
				if (live === undefined) return []
				const accounts = yield* Ref.get(connections)
				const given = yield* Ref.get(standings)
				const members = (yield* Ref.get(people)).members
				const digest = definitionDigest(live)
				const now = new Date(yield* sampleClock).toISOString()
				return flatten(live).filter(needsYes).flatMap((s) => {
					const account = accounts.find((c) => c.id === s.account)
					if (account === undefined) return []
					const text = missingYes({ standings: given, key: keyOf(id, digest, s), now, mine: account.owner === builder.id, owner: members.find((m) => m.id === account.owner)?.name ?? "its owner", account: account.label })
					return text === undefined ? [] : [{ step: s.id, text }]
				})
			})),
			test: (id, at) => roundTrip(Effect.gen(function* () {
				const workflow = yield* find(id)
				yield* giveYes(workflow, workflow.steps, at)
				return yield* execute(workflow, at, "Test", { test: true })
			})),
			runs: (id) => read(Effect.gen(function* () {
				yield* find(id)
				return (yield* Ref.get(runs))[id] ?? []
			})),
			run: (id, run) => read(Effect.gen(function* () {
				const found = ((yield* Ref.get(runs))[id] ?? []).find((r) => r.id === run)
				if (found === undefined) return null
				const workflow = (yield* Ref.get(workflows)).find((w) => w.id === id)
				return { run: found, steps: (yield* Ref.get(runSteps))[run] ?? [], input: triggerFields(workflow?.steps[0], (yield* Ref.get(runInputs))[run] ?? {}) }
			})),
			replay: (id, ids, from, at) => roundTrip(Effect.gen(function* () {
				const workflow = yield* find(id)
				const history = (yield* Ref.get(runs))[id] ?? []
				const stepsOf = yield* Ref.get(runSteps)
				const replayed = yield* Effect.forEach(ids, (runId) => {
					const failedAt = (stepsOf[runId] ?? []).find((s) => s.status === "failed")?.id
					return execute(workflow, at, from === "failed" ? "Replay from the failed step" : "Replay", {
						test: history.find((r) => r.id === runId)?.test === true,
						...(from === "failed" && failedAt !== undefined ? { reuseBefore: failedAt } : {}),
					})
				})
				yield* Ref.update(runs, (all) => ({ ...all, [id]: (all[id] ?? []).map((r) => (ids.includes(r.id) ? { ...r, replayCount: (r.replayCount ?? 0) + 1 } : r)) }))
				return replayed
			})),
			replayWith: (id, runId, values, at) => roundTrip(Effect.gen(function* () {
				const workflow = yield* find(id)
				const original = ((yield* Ref.get(runs))[id] ?? []).find((r) => r.id === runId)
				const replayed = yield* execute(workflow, at, "Replay with changes", { test: original?.test === true, input: values })
				yield* Ref.update(runs, (all) => ({ ...all, [id]: (all[id] ?? []).map((r) => (r.id === runId ? { ...r, replayCount: (r.replayCount ?? 0) + 1 } : r)) }))
				return replayed
			})),
			approvals: read(Ref.get(approvals)),
			decide: (approvalId, choice, at) => roundTrip(Effect.gen(function* () {
				const asked = (yield* Ref.get(approvals)).find((a) => a.id === approvalId)
				if (asked === undefined || asked.state._tag !== "Pending") return yield* Effect.fail(new ApprovalGone({ id: approvalId }))
				const workflow = yield* find(asked.workflow)
				const answered: ApprovalRequest = { ...asked, state: { _tag: "Answered", choice: choice === "approved" ? "approve" : "decline", actor: builder, at } }
				yield* Ref.update(approvals, (all) => all.map((a) => (a.id === approvalId ? answered : a)))
				const earlier = (yield* Ref.get(runDecisions))[asked.run] ?? {}
				const kept = ((yield* Ref.get(runs))[asked.workflow] ?? []).find((r) => r.id === asked.run)
				yield* execute(workflow, at, kept?.trigger ?? "Approval", {
					test: false, continues: asked.run, input: (yield* Ref.get(runInputs))[asked.run] ?? {},
					decisions: { ...earlier, [asked.step]: { choice, actor: builder, at } },
				})
				return answered
			})),
			held: (id) => read(Effect.gen(function* () {
				yield* find(id)
				return ((yield* Ref.get(held))[id] ?? []).map(({ id, at, label, cause }) => ({ id, at, label, cause }))
			})),
			runHeld: (id, at) => roundTrip(Effect.gen(function* () {
				const workflow = yield* find(id)
				const waiting = (yield* Ref.get(held))[id] ?? []
				yield* Ref.update(held, (all) => ({ ...all, [id]: [] }))
				return yield* Effect.forEach(waiting, (event) => execute(workflow, at, "Held while off", { test: false, input: event.values }))
			})),
			send: (id, records, at) => roundTrip(Effect.gen(function* () {
				const workflow = yield* find(id)
				if (workflow.live === null) return yield* Effect.fail(new NeverPublished())
				const n = yield* Ref.getAndUpdate(next, (x) => x + 1)
				const trigger = workflow.steps[0]
				const inputs = records.map((r) => sendInput(trigger, r))
				// an off workflow runs nothing: every record waits on its runs until it's on
				const atOnce = workflow.status === "on" ? SEND_AT_ONCE : 0
				const now = inputs.slice(0, atOnce)
				const later = inputs.slice(atOnce)
				yield* Effect.forEach(now, (input) => execute(workflow, at, "Sent records", { test: false, input }))
				yield* Ref.update(held, (all) => ({ ...all, [id]: [...(all[id] ?? []), ...later.map((values, i) => ({
					id: `held-send-${n}-${i}`, at, cause: atOnce === 0 ? "off" as const : "send" as const, values, label: Object.values(values).find((v) => v.trim() !== "") ?? `Record ${atOnce + i + 1}`,
				}))] }))
				const sent: RecordSend = { id: `send-${n}`, workflow: id, title: workflow.title, at, by: builder.name, total: records.length, started: now.length, held: later.length }
				yield* Ref.update(sendLog, (all) => [sent, ...all])
				yield* record({ at, action: `Sent ${records.length === 1 ? "a record" : `${records.length} records`}`, kind: "workflow", target: targetOf(workflow), result: { status: "info" }, detail: sendSummary(sent) })
				return sent
			})),
			sends: read(Ref.get(sendLog)),
			discardHeld: (id) => roundTrip(Effect.gen(function* () {
				yield* find(id)
				yield* Ref.update(held, (all) => ({ ...all, [id]: [] }))
			})),
			replayFromStep: (id, runId, step, at) => roundTrip(Effect.gen(function* () {
				const workflow = yield* find(id)
				const original = ((yield* Ref.get(runs))[id] ?? []).find((r) => r.id === runId)
				const replayed = yield* execute(workflow, at, `Replay from step ${numbering(workflow.steps).get(step) ?? ""}`, { test: original?.test === true, reuseBefore: step })
				yield* Ref.update(runs, (all) => ({ ...all, [id]: (all[id] ?? []).map((r) => (r.id === runId ? { ...r, replayCount: (r.replayCount ?? 0) + 1 } : r)) }))
				return replayed
			})),
			deleteRuns: (id, ids) => roundTrip(Effect.gen(function* () {
				yield* Ref.update(runs, (all) => ({ ...all, [id]: (all[id] ?? []).filter((r) => !ids.includes(r.id)) }))
				const workflow = (yield* Ref.get(workflows)).find((w) => w.id === id)
				yield* record({ action: ids.length === 1 ? "Deleted a run" : `Deleted ${ids.length} runs`, kind: "run", ...(workflow === undefined ? {} : { target: targetOf(workflow) }) })
			})),
			workspace: read(Ref.get(workspace)),
			pauseAll: (reason, at) => roundTrip(Effect.gen(function* () {
				const said = reason.trim() === "" ? "No reason given." : reason.trim()
				yield* Ref.update(workspace, (w) => ({ ...w, paused: { by: builder, at, reason: said } }))
				yield* record({ at, action: "Paused every workflow", kind: "workspace", result: { status: "info" }, detail: said })
				return yield* Ref.get(workspace)
			})),
			setAppBlocked: (app, blocked) => roundTrip(Effect.gen(function* () {
				const admin = yield* Ref.get(people)
				if (!isAdmin(admin, builder.id)) return yield* Effect.fail(new NotAllowed({ reason: "Only owners and admins choose which apps workflows may use." }))
				const name = appOf(app)?.name ?? app
				yield* Ref.update(workspace, (w) => {
					const rest = (w.blocked ?? []).filter((a) => a !== app)
					return { ...w, blocked: blocked ? [...rest, app] : rest }
				})
				yield* record({ action: blocked ? "Turned off an app" : "Allowed an app", kind: "workspace", target: { label: name }, result: { status: "info" } })
				return yield* Ref.get(workspace)
			})),
			setSharing: (sharing) => roundTrip(Effect.gen(function* () {
				if (!isAdmin(yield* Ref.get(people), builder.id)) return yield* Effect.fail(new NotAllowed({ reason: "Only owners and admins choose who may share connections." }))
				const before = (yield* Ref.get(workspace)).sharing
				yield* Ref.update(workspace, (w) => ({ ...w, sharing }))
				if (before !== sharing) yield* record({ action: "Changed who may share connections", kind: "workspace", target: { label: sharingPolicies.find((p) => p.value === sharing)?.label ?? sharing }, result: { status: "info" } })
				return yield* Ref.get(workspace)
			})),
			resumeAll: (at) => roundTrip(Effect.gen(function* () {
				yield* Ref.update(workspace, (w) => ({ ...w, paused: null }))
				yield* record({ at, action: "Resumed every workflow", kind: "workspace", result: { status: "info" } })
				return yield* Ref.get(workspace)
			})),
			triggers: read(Effect.gen(function* () {
				const all = yield* Ref.get(runs)
				return (yield* Ref.get(workflows)).flatMap((w): ReadonlyArray<TriggerEntry> => {
					const trigger = w.steps[0]
					if (trigger === undefined || trigger.app === "") return []
					const last = (all[w.id] ?? []).find((r) => r.test !== true)
					return [{
						workflow: w.id, title: w.title, status: w.status, app: trigger.app, summary: titleOf(trigger, w.steps),
						address: triggerAddressOf(w, trigger), lastFired: last?.startedAt ?? null, paused: w.paused,
					}]
				})
			})),
			map: read(Effect.gen(function* () {
				return workspaceMap(yield* Ref.get(workflows), (yield* Ref.get(connections)).filter((c) => visibleTo(c, builder.id)))
			})),
			members: read(Ref.get(people)),
			knowledge: read(Effect.map(Ref.get(library), (files) => files.toSorted((a, b) => b.added.localeCompare(a.added)))),
			addKnowledge: (file) => roundTrip(Effect.gen(function* () {
				const shelf = yield* Ref.get(library)
				const problem = keepProblem(shelf, file)
				if (problem !== undefined) return yield* Effect.fail(new KnowledgeRefused({ reason: problem }))
				const n = yield* Ref.getAndUpdate(next, (x) => x + 1)
				const added = new Date(yield* sampleClock).toISOString()
				yield* Ref.set(library, [...shelf, { id: `kf-new-${n}`, name: file.name, size: file.size, added, reads: 0 }])
				yield* record({ action: "Added a knowledge file", kind: "knowledge", target: { label: file.name }, result: { status: "info" } })
			})),
			mailboxes: read(Ref.get(boxes)),
			createMailbox: (name) => roundTrip(Effect.gen(function* () {
				const all = yield* Ref.get(boxes)
				const title = name.trim()
				if (title === "") return yield* Effect.fail(new MailboxRefused({ reason: "Name the mailbox." }))
				if (all.length >= MAX_MAILBOXES) return yield* Effect.fail(new MailboxRefused({ reason: `You have ${MAX_MAILBOXES} mailboxes, the most there’s room for.` }))
				if (all.some((b) => b.name.toLowerCase() === title.toLowerCase())) return yield* Effect.fail(new MailboxRefused({ reason: `You already have ${title}.` }))
				const n = yield* Ref.getAndUpdate(next, (x) => x + 1)
				const id = `mb-new-${n}`
				yield* Ref.set(boxes, [...all, { id, name: title, address: mailboxAddress(title, n + 10), templates: [], emails: [] }])
				yield* record({ action: "Made a mailbox", kind: "parser", target: { label: title }, result: { status: "info" } })
				return id
			})),
			deleteMailbox: (id) => roundTrip(Effect.gen(function* () {
				const box = (yield* Ref.get(boxes)).find((b) => b.id === id)
				if (box === undefined) return yield* Effect.fail(new MailboxRefused({ reason: "That mailbox is already gone." }))
				yield* Ref.update(boxes, (all) => all.filter((b) => b.id !== id))
				yield* record({ action: "Deleted a mailbox", kind: "parser", target: { label: box.name }, result: { status: "info" } })
			})),
			saveTemplates: (id, templates) => roundTrip(Effect.gen(function* () {
				const box = (yield* Ref.get(boxes)).find((b) => b.id === id)
				if (box === undefined) return yield* Effect.fail(new MailboxRefused({ reason: "That mailbox is gone." }))
				const problem = templatesProblem(templates)
				if (problem !== undefined) return yield* Effect.fail(new MailboxRefused({ reason: problem }))
				yield* Ref.update(boxes, (all) => all.map((b) => (b.id === id ? { ...b, templates } : b)))
				yield* record({ action: "Saved parser templates", kind: "parser", target: { label: box.name }, result: { status: "info" } })
			})),
			pasteEmail: (id, email) => roundTrip(Effect.gen(function* () {
				const box = (yield* Ref.get(boxes)).find((b) => b.id === id)
				if (box === undefined) return yield* Effect.fail(new MailboxRefused({ reason: "That mailbox is gone." }))
				if (email.subject.trim() === "" && email.body.trim() === "") return yield* Effect.fail(new MailboxRefused({ reason: "Paste the email’s subject or body." }))
				const n = yield* Ref.getAndUpdate(next, (x) => x + 1)
				const received = new Date(yield* sampleClock).toISOString()
				const kept = { id: `e-new-${n}`, from: email.from.trim(), subject: email.subject.trim(), body: email.body.replaceAll("\r\n", "\n"), received, pasted: true }
				yield* Ref.update(boxes, (all) => all.map((b) => (b.id === id ? { ...b, emails: [kept, ...b.emails].slice(0, MAX_EMAILS) } : b)))
			})),
			removeKnowledge: (id) => roundTrip(Effect.gen(function* () {
				const shelf = yield* Ref.get(library)
				const file = shelf.find((f) => f.id === id)
				if (file === undefined) return yield* Effect.fail(new KnowledgeRefused({ reason: "That file is already gone." }))
				yield* Ref.set(library, shelf.filter((f) => f.id !== id))
				yield* record({ action: "Removed a knowledge file", kind: "knowledge", target: { label: file.name }, result: { status: "info" } })
			})),
			memory: read(Effect.gen(function* () {
				const all = yield* Ref.get(workflows)
				const kept = yield* Ref.get(notes)
				return all.flatMap((w): ReadonlyArray<WorkflowMemory> => {
					const agents = flatten(w.steps).filter((s) => s.app === "ai" && s.event === "agent" && s.fields["remember"] === "true")
					const own = kept.filter((n) => n.workflow === w.id).toSorted((a, b) => b.at.localeCompare(a.at))
					if (agents.length === 0 && own.length === 0) return []
					return [{ workflow: w.id, title: w.title, steps: flatten(w.steps).filter((s) => s.app === "ai").map((s) => ({ id: s.id, title: titleOf(s, w.steps) })), notes: own.map(({ workflow: _workflow, ...n }) => n) }]
				})
			})),
			forgetNotes: (workflow, note) => roundTrip(Effect.gen(function* () {
				const all = yield* Ref.get(notes)
				const gone = all.filter((n) => n.workflow === workflow && (note === undefined || n.id === note))
				if (gone.length === 0) return yield* Effect.fail(new MemoryRefused({ reason: note === undefined ? "There are no notes to delete." : "That note is already gone." }))
				yield* Ref.set(notes, all.filter((n) => !gone.includes(n)))
				const title = (yield* Ref.get(workflows)).find((w) => w.id === workflow)?.title ?? workflow
				yield* record({ action: note === undefined ? `Deleted every agent note (${gone.length})` : "Deleted an agent note", kind: "memory", target: targetOf({ id: workflow, title }), result: { status: "info" } })
			})),
			changeMembers: (change) => roundTrip(Effect.gen(function* () {
				const n = yield* Ref.getAndUpdate(next, (x) => x + 1)
				const before = yield* Ref.get(people)
				const result = applyAdminChange(before, change, { me: builder.id, fresh: `invite-${n}` })
				if (result._tag === "Refused") return yield* Effect.fail(new MembersRefused({ reason: result.reason }))
				yield* Ref.set(people, result.admin)
				const said = memberChangeWords(before, change)
				if (said !== undefined) yield* record({ action: said.action, kind: "member", ...(said.target === undefined ? {} : { target: { label: said.target } }), result: { status: "info" } })
			})),
			audit: (search, after) => read(Effect.map(wholeLog, (all) => entriesPage(all, search, after))),
			auditExport: (search) => read(Effect.map(wholeLog, (all) => matchingEntries(all, search))),
			assistant: (id) => read(Effect.map(Ref.get(talk), (all) => all[id] ?? { messages: [], changes: [], fixes: [] })),
			ask: (id, { text, mode, at }) => roundTrip(Effect.gen(function* () {
				const workflow = yield* find(id)
				const problems = problemsOf(workflow.steps, yield* Ref.get(connections))
				const named = mode === "build" ? namedStep(text) : undefined
				const open = (yield* Ref.get(talk))[id]?.changes.some((c) => c.status === "proposed") === true
				let reply: string
				if (named !== undefined) {
					// a request that names an app step becomes a proposal to add it: on a path the request
					// points at ("big companies" → "Large company"), or at the end
					const n = yield* Ref.getAndUpdate(next, (x) => x + 1)
					const app = appOf(named.app)!
					const event = eventOf(named.app, named.event)!
					const lower = text.toLowerCase()
					const path = allPaths(workflow.steps).find((p) => p.label.toLowerCase().split(/\s+/u).some((w) => w.length > 3 && lower.includes(w))
						|| (/\b(big|large)\b/u.test(lower) && /large|big/iu.test(p.label)))
					const where = path?.label ?? "the end"
					const change: ProposedChange = {
						id: `add-${n}`, title: `Add “${event.label}” in ${app.name}`, status: "proposed",
						target: path === undefined ? { id: "root", label: "At the end" } : { id: path.id, label: `Path · ${path.label}` },
						change: { _tag: "Suggestion", field: "New step", value: { value: `${named.app}/${named.event}`, label: `${app.name} › ${event.label}` }, reason: event.description },
					}
					yield* Ref.update(adds, (all) => ({ ...all, [change.id]: { path: path?.id ?? "root", step: { ...emptyStep(`step-ai-${n}`), kind: kindOf(named.app, named.event), app: named.app, event: named.event } } }))
					yield* Ref.update(talk, (all) => ({ ...all, [id]: { ...(all[id] ?? { messages: [], changes: [], fixes: [] }), changes: [...(all[id]?.changes ?? []), change] } }))
					reply = `I’d add “${event.label}” in ${app.name} at ${path === undefined ? where : `the ${where} path`}. Accept it below, then choose its account and fill in its fields.`
				} else {
					reply = mode === "build"
						? (open
							? "The proposals below cover that. Accept them one by one, or all at once."
							: "I couldn’t match that to an app. Name the app and what it should do, like “create a Task Board task”.")
						: problems.length === 0
							? `All ${flatten(workflow.steps).length} steps are set up. Test the workflow, then publish it.`
							: `${problems.length} ${problems.length === 1 ? "step needs" : "steps need"} setup: ${problems.map((p) => p.text.toLowerCase()).join("; ")}.`
				}
				yield* Ref.update(talk, (all) => {
					const current = all[id] ?? { messages: [], changes: [], fixes: [] }
					const messages: ReadonlyArray<ConversationMessage> = [...current.messages,
						{ id: `ask-${current.messages.length}`, actor: builder, at, body: text },
						{ id: `answer-${current.messages.length}`, actor: assistant, at, body: reply }]
					return { ...all, [id]: { ...current, messages } }
				})
			})),
			answer: (id, answer, changes) => roundTrip(Effect.gen(function* () {
				const workflow = yield* find(id)
				const accounts = yield* Ref.get(connections)
				let steps = workflow.steps
				for (const change of (yield* Ref.get(talk))[id]?.changes ?? []) {
					if (!changes.includes(change.id)) continue
					const wanted = answer === "undo" ? "accepted" : "proposed"
					if (change.status !== wanted) continue
					const edit = (yield* Ref.get(fieldEdits))[change.id]
					const add = (yield* Ref.get(adds))[change.id]
					if (answer === "accept" && add !== undefined) {
						const fresh = add.step
						steps = editSequence(steps, add.path, (seq) => [...seq, { ...fresh, account: (accounts.find((c) => c.app === fresh.app && c.status === "connected")?.id ?? null) }])
					}
					if (answer === "undo" && add !== undefined) {
						steps = editSequence(steps, add.path, (seq) => seq.filter((x) => x.id !== add.step.id))
					}
					if (answer !== "dismiss" && edit !== undefined) {
						const value = answer === "accept" ? edit.after : edit.before
						steps = editStep(steps, edit.step, (s) => ({ ...s, fields: { ...s.fields, [edit.field]: value }, test: s.test === null ? null : { ...s.test, stale: true } }))
					}
					yield* setChange(id, change.id, answer === "accept" ? "accepted" : answer === "undo" ? "undone" : "dismissed")
				}
				if (steps !== workflow.steps) yield* saveSteps(id, steps)
			})),
			answerFix: (id, fixId, answer, runId, at) => roundTrip(Effect.gen(function* () {
				const workflow = yield* find(id)
				const fix = (yield* Ref.get(talk))[id]?.fixes.find((f) => f.id === fixId)
				if (fix === undefined || fix.status !== "pending") return { fix: fix ?? goneFix(fixId), run: null }
				let replayed: string | null = null
				if (fix.remedy._tag === "Change") {
					const edit = (yield* Ref.get(fieldEdits))[fix.remedy.change]
					if (answer === "accept" && edit !== undefined) {
						yield* saveSteps(id, editStep(workflow.steps, edit.step, (s) => ({ ...s, fields: { ...s.fields, [edit.field]: edit.after }, test: s.test === null ? null : { ...s.test, stale: true } })))
					}
				} else if (answer === "accept" && fix.remedy._tag === "Replay") {
					const failedAt = ((yield* Ref.get(runSteps))[runId] ?? []).find((s) => s.status === "failed")?.id
					replayed = (yield* execute(workflow, at, "Replay from the failed step", { test: false, ...(failedAt === undefined ? {} : { reuseBefore: failedAt }) })).id
					yield* Ref.update(runs, (all) => ({ ...all, [id]: (all[id] ?? []).map((r) => (r.id === runId ? { ...r, replayCount: (r.replayCount ?? 0) + 1 } : r)) }))
				} else if (answer === "accept" && fix.remedy._tag === "Reconnect") {
					const account = findIn(workflow.steps, fix.remedy.step)?.account ?? null
					yield* Ref.update(connections, (all) => all.map((c) => (c.id === account ? { id: c.id, app: c.app, label: c.label, status: "connected", owner: c.owner, shared: c.shared } : c)))
				}
				const status: RunFix["status"] = answer === "accept" && fix.remedy._tag !== "Elsewhere" ? "accepted" : "dismissed"
				const changeStatus: ProposedChange["status"] = status === "accepted" ? "accepted" : "dismissed"
				yield* Ref.update(talk, (all): Readonly<Record<string, AssistantState>> => ({ ...all, [id]: { ...all[id]!,
					fixes: all[id]!.fixes.map((f): RunFix => (f.id === fixId ? { ...f, status } : f)),
					changes: all[id]!.changes.map((c): ProposedChange => (fix.remedy._tag === "Change" && c.id === fix.remedy.change ? { ...c, status: changeStatus } : c)),
				} }))
				return { fix: { ...fix, status }, run: replayed }
			})),
			clientActivity: read(Ref.get(activity)),
			clients: read(Effect.map(Effect.all([Ref.get(grants), Ref.get(calls)]), ([g, c]) => ({ grants: g, calls: c }))),
			makeGrant: (request) => roundTrip(Effect.gen(function* () {
				const now = yield* sampleClock
				const n = yield* Ref.getAndUpdate(next, (x) => x + 1)
				const id = `grant-new-${n}`
				const grant: ClientGrant = { id, client: request.client, level: request.level, reach: request.reach, issuedAt: new Date(now).toISOString(), expiresAt: new Date(now + request.lifetime).toISOString(), calls: 0 }
				yield* Ref.update(grants, (all) => [grant, ...all])
				yield* record({ action: "Made a grant for an AI client", kind: "clients", target: { label: request.client }, result: { status: "info" } })
				// the sample's token; a backend makes a random one and keeps only its digest
				return { grant: id, token: `wf_${id.replaceAll("-", "")}_${n.toString(36).padStart(6, "0")}k9Xq` }
			})),
			revokeGrant: (id) => roundTrip(Effect.gen(function* () {
				const grant = (yield* Ref.get(grants)).find((g) => g.id === id)
				const now = new Date(yield* sampleClock).toISOString()
				if (grant === undefined || !grantStands(grant, now)) return yield* Effect.fail(new ClientRefused({ reason: "That grant has already ended." }))
				yield* Ref.update(grants, (all) => all.map((g) => (g.id === id ? { ...g, expiresAt: now } : g)))
				yield* Ref.update(calls, (all) => all.map((c) => (c.grant === id && c.state._tag === "Pending" ? { ...c, state: { _tag: "Answered", choice: "decline", actor: builder, at: now } } : c)))
				yield* record({ action: "Revoked an AI client’s grant", kind: "clients", target: { label: grant.client }, result: { status: "info" } })
			})),
			answerCall: (id, choice) => roundTrip(Effect.gen(function* () {
				const call = (yield* Ref.get(calls)).find((c) => c.id === id)
				if (call === undefined || call.state._tag !== "Pending") return yield* Effect.fail(new ClientRefused({ reason: "That call was already answered." }))
				const at = new Date(yield* sampleClock).toISOString()
				if (choice === "approved" && call.workflow !== undefined) {
					const done: Effect.Effect<unknown, { readonly _tag: string }> = call.tool === "set_workflow_on"
						? service.setOn(call.workflow, false)
						: service.publish(call.workflow, `Approved for ${call.client}`, at)
					yield* done.pipe(Effect.mapError((e) => new ClientRefused({
						reason: e._tag === "NotReadyToPublish" ? "Some steps aren’t ready, so it can’t be published yet." : e._tag === "NeverPublished" ? "It was never published, so it can’t be turned off." : "That workflow is gone.",
					})))
				}
				yield* Ref.update(calls, (all) => all.map((c) => (c.id === id ? { ...c, state: { _tag: "Answered", choice: choice === "approved" ? "approve" : "decline", actor: builder, at } } : c)))
				// the call's line in the activity says how it ended, and who said so
				const line: AuditEntry = {
					id: `client-call-${call.id}-${choice}`, at, actor: { id: call.grant, name: call.client, kind: "agent" as const }, onBehalfOf: builder, via: "MCP",
					action: call.title, kind: call.tool === "publish_workflow" ? "publish" : "edit", target: { label: call.fields.find((f) => f.label === "Workflow")?.value ?? call.title },
					result: choice === "approved" ? { status: "succeeded", label: "Approved by you" } : { status: "refused", label: "Declined by you" },
				}
				yield* Ref.update(activity, (all) => [line, ...all])
				yield* record({ action: choice === "approved" ? "Approved an AI client’s call" : "Declined an AI client’s call", kind: "clients", via: "MCP", target: { label: call.title }, place: call.client, result: { status: choice === "approved" ? "succeeded" : "refused" } })
			})),
		})
		return service
	}))
}

/** Why a run failed, for the assistant to look at: the step, and what was wrong with it. */
type Cause = { readonly step: string; readonly problem?: string; readonly fail?: SeedFailure }
/** A fix that's gone answers as dismissed, so a late click changes nothing. */
const goneFix = (id: string): RunFix => ({ id, run: "", reason: "", at: "", title: "", why: "", remedy: { _tag: "Elsewhere" }, status: "dismissed" })

/** The steps without their tests, to tell a draft from its live version. */
const strip = (steps: ReadonlyArray<Step>): ReadonlyArray<unknown> =>
	steps.map((s) => ({ ...s, test: null, paths: s.paths.map((p) => ({ ...p, steps: strip(p.steps) })) }))
const findIn = (steps: ReadonlyArray<Step>, id: string) => flatten(steps).find((s) => s.id === id)

/** The implementation the app runs. Swap in your backend's Layer here. */
export const WorkflowsLive = Workflows.sample
