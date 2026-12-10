import { Context, Duration, Effect, Layer, PubSub, Ref, Stream } from "effect"
import type { TrackerEvent } from "../domain/Events.ts"
import type { Actor } from "../../../domain/Actor.ts"
import type { Viewer } from "../../../domain/Viewers.ts"
import { type Team as KitTeam, teamProblem } from "../../../domain/Team.ts"
import { mayChange, standingOfRole } from "../../../domain/ChangePolicy.ts"
import type { Condition, Item, SavedView, Value } from "../../../domain/Record.ts"
import type { ActivityEntry, ActivityValue } from "../../../domain/Activity.ts"
import { type Block, fromMarkdown, toMarkdown } from "../../../Blocks.ts"
import { type SearchHit, snippetAround } from "../domain/Search.ts"
import type { Comment, CommentThread } from "../../../domain/Comment.ts"
import { toggleReaction } from "../../../Channel.core.ts"
import { normalizeUrl, type RecordLink, titleOf } from "../../../RecordLinks.core.ts"
import { read, roundTrip, sampleFixture, sampleTime, type Unreachable } from "../../shared/sample.ts"
import { formatCount } from "../../../domain/Format.ts"
import type { Notification } from "../domain/Inbox.ts"
import { changedSince, DOCUMENT_CHANGED, type DocumentCommentChange, type DocumentDetail, type DocumentHome, DocumentNotFound, type DocumentSummary, editsOf, titleProblem } from "../domain/Documents.ts"
import {
	inverseRelation,
	type IssueDetail,
	type IssueFile,
	type IssueEdit,
	IssueNotFound,
	IssueRefused,
	labelOptions,
	meActor,
	commentCount,
	type DiscussionSummary,
	type IssuePullRequest,
	summarizeDiscussion,
	members,
	mergeProblem,
	estimateOptions,
	type NewComment,
	type NewIssue,
	personOptions,
	priorityOptions,
	type RelationKey,
	relationKeys,
	slaValues,
	type TriageDecision,
	type ViewDraft,
} from "../domain/Issue.ts"
import type { SlaLength } from "../../../domain/Sla.ts"
import { changeTemplates, defaultSlaRules, defaultTemplates, slaRulesOf, type TemplateChange } from "../domain/Team.ts"
import { activeTeams, changeCycle, changeInitiative, people, type Cycle, type InitiativeChange, type CycleChange, cycleName, defaultStates, inTriage, isArchived, isClosed, liveProjects, liveTeams, type NewUpdate, type Project, type ProjectDraft, projectProblem, type ProjectUpdate, startingTeams, statusCategory, teamOf, defaultLabels, defaultProjectLabels, type ProjectStatus, type ProjectStatusDef, projectStatusProblem, seedProjectStatuses, type Workspace } from "../domain/Workspace.ts"
import { changeLabels, keepLabels, type Label, labelChoices, type LabelChange, labelTones } from "../../../domain/Labels.ts"
import { changeDrafts, type Draft, type DraftSave } from "../../../domain/Drafts.ts"
import { changeFavorites, type Favorite, type FavoriteChange } from "../../../domain/Favorites.ts"
import { changeReleases, type ReleaseChange, type Releases } from "../../../domain/Release.ts"
import { changeWorkflow, categoryOf, firstOf, isStartedCategory, stateOf, stateOptions, type StateCategory, type WorkflowChange, type WorkflowState } from "../../../domain/Workflow.ts"
import { sampleClock } from "../../shared/clock.ts"
import { type Customers, requestProblem } from "../domain/Customers.ts"
import {
	seedActivity,
	seedAiLog,
	seedLinks,
	seedPullRequests,
	seedCounters,
	seedCycles,
	seedDescriptions,
	seedCustomers,
	seedFavorites,
	seedReleases,
	seedDocuments,
	seedIssues,
	seedNotifications,
	seedInitiatives,
	seedProjects,
	seedSettings,
	seedThreads,
	seedViews,
	hugeCounters,
	hugeIssues,
	hugeLinks,
	hugeThreads,
} from "./seed.ts"
import { issueValues } from "../domain/IssueValues.ts"
import type { SettingsChange, WorkspaceSettings } from "../domain/Settings.ts"
import { agent, type SampleRun, sessionAt } from "../domain/Agent.ts"
import { handName, handoffNotConnected, handoffOffers, type HandoffOptions, handoffRepositories, type HandoffWork, handPullAt, handSessionAt, type SampleHand } from "../domain/Handoff.ts"
import type { HandoffAsk } from "../../../domain/Handoff.ts"
import { isLive } from "../../../domain/Run.ts"
import { type AiActivity, type AiChange, type AiLog, type Rating, revertSaid, sameValue } from "../domain/AiActivity.ts"
import { suggestFor, type TriageSuggestion } from "../domain/Suggestions.ts"
import type { DelegationSession } from "../../../Delegation.core.ts"
import { blockerChoices } from "../roadmap.ts"

/** Which sample the in-memory service starts from; tests provide `Layer.succeed(IssuesFixture, "huge")`. */
export const IssuesFixture: Context.Reference<"sample" | "huge"> = Context.Reference<"sample" | "huge">("issue-tracker/IssuesFixture", {
	defaultValue: () => (sampleFixture() === "huge" ? "huge" : "sample"),
})

// Every read and write the issue tracker makes goes through this service. Queries and Commands
// capture it; no page or component names it. To use your backend, implement `Issues` (over HTTP, a
// sync engine, a database client) and point `IssuesLive` at your Layer. The backend knows who is
// signed in, so writes don't say who made them; the sample service writes as `meActor`.

export class Issues extends Context.Service<Issues, {
	readonly list: Effect.Effect<ReadonlyArray<Item>, Unreachable>
	readonly get: (id: string) => Effect.Effect<IssueDetail, IssueNotFound | Unreachable>
	readonly create: (issue: NewIssue) => Effect.Effect<Item, IssueRefused>
	readonly update: (edit: IssueEdit) => Effect.Effect<Item, IssueRefused | IssueNotFound>
	/**
	 * Calls `listener` after each new issue (`before` null) and each change to one, inside the write:
	 * what hangs off an edit, as loops that start when an issue matches, sees it before the write returns.
	 */
	readonly afterWrite: (listener: (issue: Item, before: Item | null) => Effect.Effect<void>) => Effect.Effect<void>
	/** puts an issue just above `before` in the workspace's own order (last for null): the order a view keeps among equals */
	readonly reorder: (id: string, before: string | null) => Effect.Effect<void, IssueNotFound>
	/** accept, decline or merge an issue waiting in triage */
	readonly triage: (id: string, decision: TriageDecision) => Effect.Effect<Item, IssueRefused | IssueNotFound>
	/** moves every unfinished issue of cycle `from` to cycle `to`; answers how many moved */
	readonly rollover: (from: string, to: string) => Effect.Effect<number, IssueRefused>
	/** replaces the issue's description */
	readonly describe: (id: string, blocks: ReadonlyArray<Block>) => Effect.Effect<void, IssueNotFound>
	/** saves the description as the person leaves: it can't wait for an answer, so a real service sends it with `keepalive` */
	readonly keepDescription: (id: string, blocks: ReadonlyArray<Block>) => Effect.Effect<void>
	readonly comment: (comment: NewComment) => Effect.Effect<Comment, IssueRefused | IssueNotFound>
	readonly editComment: (issue: string, comment: string, body: string) => Effect.Effect<void, IssueRefused | IssueNotFound>
	readonly deleteComment: (issue: string, comment: string) => Effect.Effect<void, IssueNotFound>
	/** adds the signed-in person's reaction to a comment (`on`), or takes it back */
	/** attaches a link (an http(s) address, and a title that may be empty) to an issue */
	/** merges an open, approved pull request whose required checks passed; the issue is Done once none is left open */
	readonly mergePullRequest: (issue: string, pr: string) => Effect.Effect<void, IssueRefused | IssueNotFound>
	/** runs a failed check again */
	readonly rerunCheck: (issue: string, pr: string, check: string) => Effect.Effect<void, IssueRefused | IssueNotFound>
	/** issues whose title, description or comments say `query`, best first: titles, then descriptions, then comments */
	readonly search: (query: string) => Effect.Effect<ReadonlyArray<SearchHit>, Unreachable>
	/** writes the discussion's summary again, from the comments as they are now */
	readonly summarize: (issue: string) => Effect.Effect<void, IssueRefused | IssueNotFound>
	/** asks for a review */
	readonly requestReview: (issue: string, pr: string) => Effect.Effect<void, IssueRefused | IssueNotFound>
	readonly attachLink: (issue: string, link: { readonly url: string; readonly title: string }) => Effect.Effect<void, IssueRefused | IssueNotFound>
	readonly detachLink: (issue: string, link: string) => Effect.Effect<void, IssueNotFound>
	/** stores files on an issue: what someone chose, dropped or pasted onto it */
	readonly addFiles: (issue: string, files: ReadonlyArray<Omit<IssueFile, "by" | "at">>) => Effect.Effect<void, IssueRefused | IssueNotFound>
	readonly removeFile: (issue: string, file: string) => Effect.Effect<void, IssueNotFound>
	readonly reactToComment: (issue: string, comment: string, emoji: string, on: boolean) => Effect.Effect<void, IssueNotFound>
	readonly views: Effect.Effect<ReadonlyArray<SavedView>, Unreachable>
	readonly saveView: (draft: ViewDraft) => Effect.Effect<SavedView>
	readonly deleteView: (id: string) => Effect.Effect<void>
	/** share a saved view with everyone, or make it private again */
	readonly shareView: (id: string, shared: boolean) => Effect.Effect<void>
	/** the cycles and projects */
	readonly workspace: Effect.Effect<Workspace, Unreachable>
	readonly postUpdate: (update: NewUpdate) => Effect.Effect<ProjectUpdate, IssueRefused>
	/** posts an update on an initiative, reacts to one, or moves it under another, by `changeInitiative`'s rules */
	readonly changeInitiative: (id: string, change: InitiativeChange) => Effect.Effect<void, IssueRefused>
	/** renames a cycle, moves its dates or capacity, or starts or ends it today, by `changeCycle`'s rules */
	readonly changeCycle: (id: string, change: CycleChange) => Effect.Effect<Cycle, IssueRefused>
	/** creates a project (`id` null) or changes one, by `projectProblem`'s rules */
	readonly saveProject: (save: { readonly id: string | null; readonly draft: ProjectDraft }) => Effect.Effect<Project, IssueRefused>
	/** names a new project status, a kind of planned, in progress, paused or completed */
	readonly defineProjectStatus: (status: { readonly name: string; readonly category: ProjectStatus }) => Effect.Effect<ProjectStatusDef, IssueRefused>
	/** makes a project label, its color the next in turn */
	readonly addProjectLabel: (name: string) => Effect.Effect<Label, IssueRefused>
	/** moves a project to the trash, or back out; its issues keep it, so restoring brings them back */
	readonly trashProject: (trash: { readonly id: string; readonly trashed: boolean }) => Effect.Effect<void, IssueRefused>
	/** moves a project's dates: a bar dragged on the roadmap */
	readonly scheduleProject: (id: string, start: string, target: string) => Effect.Effect<void, IssueRefused>
	/** the projects that have to finish before this one starts; a loop is refused */
	readonly setBlockers: (id: string, blockedBy: ReadonlyArray<string>) => Effect.Effect<void, IssueRefused>
	/** the signed-in person's notifications, newest first */
	readonly notifications: Effect.Effect<ReadonlyArray<Notification>, Unreachable>
	/** what others do while the reader looks */
	readonly events: Stream.Stream<TrackerEvent>
	/** who else has an issue open, as they come and go; never the reader */
	readonly presence: (issue: string) => Stream.Stream<ReadonlyArray<Viewer>>
	readonly markRead: (ids: ReadonlyArray<string>, read: boolean) => Effect.Effect<void>
	/** until an ISO time, or null to wake it now */
	readonly snooze: (id: string, until: string | null) => Effect.Effect<void>
	/** clears it from the inbox */
	readonly archive: (id: string) => Effect.Effect<void>
	/** the agent's latest session on the issue, or null when it was never delegated */
	readonly agentWork: (id: string) => Effect.Effect<DelegationSession | null, IssueNotFound>
	/** hands the issue to the agent; the assignee stays who it was */
	readonly delegate: (id: string) => Effect.Effect<void, IssueRefused | IssueNotFound>
	/** a message to the agent while it works */
	readonly promptAgent: (id: string, body: string) => Effect.Effect<void, IssueRefused>
	readonly stopAgent: (id: string) => Effect.Effect<void, IssueRefused>
	/** what the workspace's other apps offer to hand an issue to, and where a coding agent may work */
	readonly handoffOptions: Effect.Effect<HandoffOptions, Unreachable>
	/** the latest hand-off of the issue to another app's agent, or null when it was never handed */
	readonly handoff: (id: string) => Effect.Effect<HandoffWork | null, IssueNotFound>
	readonly handOff: (id: string, ask: HandoffAsk) => Effect.Effect<void, IssueRefused | IssueNotFound>
	/** more for the other app's agent while it works, or stops it */
	readonly changeHandoff: (id: string, change: { readonly _tag: "Prompt"; readonly body: string } | { readonly _tag: "Stop" }) => Effect.Effect<void, IssueRefused>
	/** what the model suggests for the issues waiting in triage */
	readonly suggestions: Effect.Effect<ReadonlyArray<TriageSuggestion>, Unreachable>
	/** accepts a suggestion, with its value or another the model considered, or dismisses it */
	readonly decideSuggestion: (id: string, decision: { readonly accept: boolean; readonly value: string }) => Effect.Effect<void, IssueRefused>
	/** every document, without its content: the lists filter by where each lives */
	readonly documents: Effect.Effect<ReadonlyArray<DocumentSummary>, Unreachable>
	readonly document: (id: string) => Effect.Effect<DocumentDetail, DocumentNotFound | Unreachable>
	/** a new, empty document in `home`; answers its id */
	readonly createDocument: (create: { readonly home: DocumentHome; readonly title: string }) => Effect.Effect<string, IssueRefused>
	/** replaces a document's title, icon and content; a document in the trash can't change */
	/** saves a document; with `base`, the saves it started from, it refuses when someone saved since */
	readonly saveDocument: (save: { readonly id: string; readonly title: string; readonly icon: string; readonly blocks: ReadonlyArray<Block>; readonly base?: number | undefined }) => Effect.Effect<void, IssueRefused>
	/** moves a document to the trash, or brings it back */
	readonly trashDocument: (trash: { readonly id: string; readonly trashed: boolean }) => Effect.Effect<void, IssueRefused>
	readonly changeDocumentComment: (id: string, change: DocumentCommentChange) => Effect.Effect<void, IssueRefused>
	/** the release pipelines and every release, with the issues that ship in each */
	readonly releases: Effect.Effect<Releases, Unreachable>
	/** creates, moves, schedules or fills a release, by `changeReleases`'s rules; a new one's id comes back */
	readonly changeRelease: (change: ReleaseChange) => Effect.Effect<string, IssueRefused>
	/** the new issues the signed-in person closed before creating, newest first */
	readonly issueDrafts: Effect.Effect<ReadonlyArray<Draft>, Unreachable>
	/** keeps a draft, or replaces the one `save.id` names; answers it as saved */
	readonly saveIssueDraft: (save: DraftSave) => Effect.Effect<Draft>
	/** throws drafts away: these, or (null) every one */
	readonly discardIssueDrafts: (ids: ReadonlyArray<string> | null) => Effect.Effect<void>
	/** what the signed-in person starred, in the order they chose */
	readonly favorites: Effect.Effect<ReadonlyArray<Favorite>, Unreachable>
	/** stars, unstars or moves one, by `changeFavorites`'s rules */
	readonly changeFavorites: (change: FavoriteChange) => Effect.Effect<void, IssueRefused>
	/** the customers and every request they made */
	readonly customers: Effect.Effect<Customers, Unreachable>
	/** logs what a customer asked for against an issue */
	readonly addRequest: (add: { readonly issue: string; readonly customer: string; readonly body: string }) => Effect.Effect<void, IssueRefused>
	readonly removeRequest: (id: string) => Effect.Effect<void>
	/** members, invitations, API keys and the reader's notification choices */
	readonly settings: Effect.Effect<WorkspaceSettings, Unreachable>
	/** changes one of them; a new API key's value comes back, once */
	readonly changeSettings: (change: SettingsChange) => Effect.Effect<string | null, IssueRefused>
	/** adds, renames, recolors, reorders or removes a workflow state, by `changeWorkflow`'s rules; a removed state's issues move to `into` */
	readonly changeWorkflow: (change: WorkflowChange) => Effect.Effect<void, IssueRefused>
	/** adds, renames, recolors, moves or removes a label or a label group, by `changeLabels`'s rules; a removed label leaves every issue */
	readonly changeLabels: (change: LabelChange) => Effect.Effect<void, IssueRefused>
	/** sets how long a priority gives, or (null) clears its SLA; issues already on a clock keep theirs */
	readonly changeSla: (team: string, priority: string, length: SlaLength | null) => Effect.Effect<void, IssueRefused>
	/** saves or removes an issue template */
	readonly changeTemplates: (change: TemplateChange) => Effect.Effect<void, IssueRefused>
	/** what the AI changed, by run, with the writes that wait for a person */
	readonly aiActivity: Effect.Effect<AiActivity, Unreachable>
	/** puts back one change (`change`) or every change of a run that nobody edited since; says what it came to */
	readonly revertAi: (revert: { readonly run: string; readonly change: string | null }) => Effect.Effect<string, IssueRefused>
	/** runs a held write, or declines it */
	readonly answerHeld: (answer: { readonly id: string; readonly approve: boolean }) => Effect.Effect<string, IssueRefused>
	/** a thumbs up or down on a run, or (null) takes it back */
	readonly rateAi: (rate: { readonly run: string; readonly rating: Rating | null }) => Effect.Effect<void, IssueRefused>
}>()("issue-tracker/Issues") {
	/**
	 * An in-memory workspace with sample issues and a short delay on every call. It enforces the
	 * rules a backend would: an issue can't be Done without an estimate, a triaged issue can't be
	 * triaged twice, and an issue can't be its own parent or block itself.
	 */
	static readonly sample = Layer.effect(Issues, Effect.gen(function* () {
		const time = yield* sampleTime
		const huge = (yield* Effect.service(IssuesFixture)) === "huge"
		const issues = yield* Ref.make(huge ? hugeIssues(time) : seedIssues(time))
		const descriptions = yield* Ref.make<Readonly<Record<string, ReadonlyArray<Block>>>>(seedDescriptions)
		const threads = yield* Ref.make(huge ? { ...seedThreads(time), ...hugeThreads(time) } : seedThreads(time))
		const activity = yield* Ref.make(seedActivity(time))
		const aiLog = yield* Ref.make<AiLog>(seedAiLog(yield* Ref.get(issues), time))
		const links = yield* Ref.make<Readonly<Record<string, ReadonlyArray<RecordLink>>>>(huge ? { ...seedLinks, ...hugeLinks } : seedLinks)
		const summaries = yield* Ref.make<Readonly<Record<string, DiscussionSummary>>>({})
		const files = yield* Ref.make<Readonly<Record<string, ReadonlyArray<IssueFile>>>>({})
		const pulls = yield* Ref.make<Readonly<Record<string, ReadonlyArray<IssuePullRequest>>>>(seedPullRequests)
		const pullOf = (issue: string, pr: string) => Effect.gen(function* () {
			const found = ((yield* Ref.get(pulls))[issue] ?? []).find((p) => p.id === pr)
			return found === undefined ? yield* new IssueRefused({ reason: "That pull request isn’t on this issue." }) : found
		})
		const changePull = (issue: string, pr: string, f: (p: IssuePullRequest) => IssuePullRequest) =>
			Ref.update(pulls, (all) => ({ ...all, [issue]: (all[issue] ?? []).map((p) => (p.id === pr ? f(p) : p)) }))
		const views = yield* Ref.make(seedViews)
		const workspace = yield* Ref.make<Workspace>({ teams: startingTeams, states: defaultStates, slaRules: defaultSlaRules, templates: defaultTemplates, cycles: seedCycles(time), projects: seedProjects(time), initiatives: seedInitiatives(time), labels: defaultLabels, projectStatuses: seedProjectStatuses, projectLabels: defaultProjectLabels })
		const states = Effect.map(Ref.get(workspace), (w) => w.states)
		/** the first state of a category: where accepted, finished or declined issues go */
		const stateFor = (category: StateCategory) => Effect.map(states, (all) => firstOf(all, category)?.id ?? null)
		const inbox = yield* Ref.make(seedNotifications(time))
		const hub = yield* PubSub.unbounded<TrackerEvent>()
		const listeners = yield* Ref.make<ReadonlyArray<(issue: Item, before: Item | null) => Effect.Effect<void>>>([])
		const written = (issue: Item, before: Item | null) => Effect.flatMap(Ref.get(listeners), (all) => Effect.forEach(all, (l) => l(issue, before), { discard: true }))
		const tell = (event: TrackerEvent) => Effect.asVoid(PubSub.publish(hub, event))
		const counters = yield* Ref.make(huge ? hugeCounters : seedCounters)
		const ids = yield* Ref.make(0)
		const documents = yield* Ref.make(seedDocuments(time))
		const customers = yield* Ref.make(seedCustomers(time))
		const favorites = yield* Ref.make<ReadonlyArray<Favorite>>(seedFavorites)
		const issueDrafts = yield* Ref.make<ReadonlyArray<Draft>>([])
		const releases = yield* Ref.make<Releases>(seedReleases(time))
		const settings = yield* Ref.make(seedSettings)
		// WEB-40 was handed to the agent as the workspace opened, so its page shows the agent at work
		const runs = yield* Ref.make<Readonly<Record<string, SampleRun>>>({
			"WEB-40": { session: "run-web40", startedAt: yield* sampleClock, said: [], stoppedAt: null, pull: 312 },
		})
		// the suggestions people answered, as they were answered; the rest are worked out afresh
		const decided = yield* Ref.make<ReadonlyArray<TriageSuggestion>>([])
		const currentSuggestions = Effect.gen(function* () {
			const all = yield* Ref.get(issues)
			const answered = yield* Ref.get(decided)
			const flow = yield* states
			const fresh = all.flatMap((issue) => suggestFor(issue, all, flow)).filter((s) => !answered.some((a) => a.id === s.id))
			// an answered one shows while its issue is still in triage
			const kept = answered.filter((a) => all.some((i) => i.id === a.issue && inTriage(flow, i)))
			return [...kept, ...fresh]
		})
		const hands = yield* Ref.make<Readonly<Record<string, SampleHand>>>({})
		// a coding agent's pull request links back here once it opens one
		const pullsOf = (issue: { readonly id: string; readonly title: string }) => Effect.gen(function* () {
			const own = (yield* Ref.get(pulls))[issue.id] ?? []
			const hand = (yield* Ref.get(hands))[issue.id]
			const opened = hand === undefined ? null : handPullAt(issue.id, issue.title, hand, yield* sampleClock)
			return opened === null || own.some((p) => p.id === opened.id) ? own : [...own, opened]
		})
		const working = (id: string, at: number) => Effect.map(Ref.get(runs), (all) => {
			const run = all[id]
			if (run === undefined) return false
			const status = sessionAt(id, run, at).status
			return status === "queued" || status === "running" || status === "waiting"
		})
		const now = Effect.map(sampleClock, (ms) => new Date(ms).toISOString())
		const freshId = (prefix: string) => Effect.map(Ref.updateAndGet(ids, (n) => n + 1), (n) => `${prefix}-${n}`)
		const find = (id: string) => Effect.flatMap(Ref.get(issues), (all) => {
			const issue = all.find((i) => i.id.toUpperCase() === id.toUpperCase())
			return issue === undefined ? Effect.fail(new IssueNotFound({ id })) : Effect.succeed(issue)
		})
		const record = (issue: string, entry: Omit<ActivityEntry, "id" | "actor" | "at">) => Effect.gen(function* () {
			const id = yield* freshId("activity")
			const at = yield* now
			yield* Ref.update(activity, (all) => ({ ...all, [issue]: [...(all[issue] ?? []), { id, actor: meActor, at, ...entry }] }))
		})
		const changeDocument = (id: string, f: (d: DocumentDetail) => DocumentDetail) =>
			Ref.update(documents, (all) => all.map((d) => (d.id === id ? f(d) : d)))
		const changeComments = (id: string, f: (c: Comment) => Comment) =>
			changeDocument(id, (d) => ({ ...d, threads: d.threads.map((t) => ({ ...t, comments: t.comments.map(f) })) }))
		/** a document that can change: one that exists and isn't in the trash */
		const liveDocument = (id: string) => Effect.flatMap(Ref.get(documents), (all) => {
			const doc = all.find((d) => d.id === id)
			return doc === undefined ? Effect.fail(new IssueRefused({ reason: "This document no longer exists." }))
				: doc.trashed ? Effect.fail(new IssueRefused({ reason: "Restore the document to change it." }))
				: Effect.succeed(doc)
		})
		const changeThreads = (issue: string, change: (threads: ReadonlyArray<CommentThread>) => ReadonlyArray<CommentThread>) =>
			Ref.update(threads, (all) => ({ ...all, [issue]: change(all[issue] ?? []) }))
		const setValues = (id: string, values: Readonly<Record<string, Value>>) =>
			Ref.update(issues, (all) => all.map((i) => (i.id === id ? { ...i, values: { ...i.values, ...values } } : i)))
		/** A teammate the reader mentioned answers in the thread, as a backend would push it: the reply, then a notification. */
		const answerMention = (issue: string, thread: string, who: Actor) => Effect.gen(function* () {
			yield* Effect.sleep(Duration.seconds(2))
			const at = yield* now
			const reply: Comment = { id: yield* freshId("comment"), actor: who, at, body: "On it. I'll post what I find here.", mine: false }
			yield* changeThreads(issue, (all) => all.map((t) => (t.id === thread ? { ...t, comments: [...t.comments, reply] } : t)))
			yield* tell({ _tag: "Commented", issue, actor: who.id })
			const notification: Notification = { id: yield* freshId("note"), issue, kind: "commented", actor: who.id, text: `${who.name.split(" ")[0]} replied to your comment`, at, read: false }
			yield* Ref.update(inbox, (all) => [notification, ...all])
			yield* tell({ _tag: "Notified", notification: notification.id })
		})

		/** Everything a status change sets beside the status: when work started and finished. */
		const statusSideEffects = (issue: Item, status: Value, at: string, flow: ReadonlyArray<WorkflowState>): Record<string, Value> => {
			const out: Record<string, Value> = {}
			const category = categoryOf(flow, status)
			if (isStartedCategory(category) && issue.values["startedAt"] == null) out["startedAt"] = at
			out["completedAt"] = category === "completed" ? (issue.values["completedAt"] ?? at) : null
			return out
		}

		/** A relation's other side follows it: blocking WEB-3 makes WEB-3 blocked by this issue. */
		const relate = (id: string, key: RelationKey, before: Value, after: Value) => Effect.gen(function* () {
			const inverse = inverseRelation[key]
			if (inverse === null) return
			const list = (v: Value) => (Array.isArray(v) ? v : typeof v === "string" ? [v] : [])
			const added = list(after).filter((t) => !list(before).includes(t))
			const removed = list(before).filter((t) => !list(after).includes(t))
			yield* Ref.update(issues, (all) => all.map((i) => {
				const current = list(i.values[inverse] ?? null)
				if (added.includes(i.id)) return { ...i, values: { ...i.values, [inverse]: [...current.filter((x) => x !== id), id] } }
				if (removed.includes(i.id)) return { ...i, values: { ...i.values, [inverse]: current.filter((x) => x !== id) } }
				return i
			}))
		})

		return Issues.of({
			afterWrite: (listener) => Ref.update(listeners, (all) => [...all, listener]),
			// an archived issue leaves the lists; its page and search still find it
			list: read(Effect.map(Ref.get(issues), (all) => all.filter((i) => !isArchived(i)))),
			get: (id) => read(Effect.gen(function* () {
				const issue = yield* find(id)
				return {
					issue,
					description: (yield* Ref.get(descriptions))[issue.id] ?? [],
					threads: (yield* Ref.get(threads))[issue.id] ?? [],
					activity: (yield* Ref.get(activity))[issue.id] ?? [],
					links: (yield* Ref.get(links))[issue.id] ?? [],
					pullRequests: yield* pullsOf(issue),
					summary: (yield* Ref.get(summaries))[issue.id] ?? null,
					files: (yield* Ref.get(files))[issue.id] ?? [],
				}
			})),
			create: ({ title, values, description, files: started }) => roundTrip(Effect.gen(function* () {
				const trimmed = title.trim()
				if (trimmed === "") return yield* new IssueRefused({ reason: "An issue needs a title." })
				// numbered with the team's key, a team made in the settings too; an archived team takes no new work
				const live = activeTeams({ teams: liveTeams((yield* Ref.get(settings)).teams) })
				const team = live.find((t) => t.id === values["team"]) ?? live.find((t) => t.id === "web") ?? live[0]
				if (team === undefined) return yield* new IssueRefused({ reason: "There's no team to file this under." })
				const number = (yield* Ref.get(counters))[team.key] ?? 1
				yield* Ref.update(counters, (all) => ({ ...all, [team.key]: number + 1 }))
				const at = yield* now
				const id = `${team.key}-${number}`
				const flow = yield* states
				if (values["status"] != null && stateOf(flow, values["status"]) === undefined) return yield* new IssueRefused({ reason: "That status isn’t in the workflow anymore." })
				const base: Record<string, Value> = {
					status: firstOf(flow, "unstarted")?.id ?? null, priority: null, assignee: null, estimate: null, labels: [], cycle: null, project: null, milestone: null,
					due: null, start: null, creator: meActor.id, subscribers: [meActor.id], startedAt: null, completedAt: null, added: null,
					parent: null, blocks: [], blockedBy: [], duplicateOf: null, related: [],
				}
				// no status means the workflow's first unstarted state
				const merged: Record<string, Value> = { ...base, ...values, status: values["status"] ?? base["status"] ?? null, team: team.id, created: at }
				const issue: Item = { id, prefix: id, title: trimmed, values: { ...merged, ...statusSideEffects({ id, title: trimmed, values: merged }, merged["status"] ?? null, at, flow), added: merged["cycle"] == null ? null : at, ...slaValues(id, merged["priority"] ?? null, at, slaRulesOf((yield* Ref.get(workspace)).slaRules, team.id)) } }
				yield* Ref.update(issues, (all) => [issue, ...all])
				if (description !== undefined && description.trim() !== "") {
					let n = 0
					const blocks = fromMarkdown(description.trim(), () => `${id.toLowerCase()}-b${n++}`)
					yield* Ref.update(descriptions, (all) => ({ ...all, [id]: blocks }))
				}
				if (started !== undefined && started.length > 0) yield* Ref.update(files, (all) => ({ ...all, [id]: started.map((f) => ({ ...f, by: meActor.id, at })) }))
				yield* record(id, { action: "created the issue" })
				for (const key of relationKeys) if (issue.values[key] != null) yield* relate(id, key, null, issue.values[key]!)
				yield* written(issue, null)
				return issue
			})),
			reorder: (id, before) => roundTrip(Effect.gen(function* () {
				const issue = yield* find(id)
				yield* Ref.update(issues, (all) => {
					const rest = all.filter((i) => i.id !== id)
					const at = before === null ? -1 : rest.findIndex((i) => i.id === before)
					return at < 0 ? [...rest, issue] : [...rest.slice(0, at), issue, ...rest.slice(at)]
				})
			})),
			update: ({ id, key, value }) => roundTrip(Effect.gen(function* () {
				const issue = yield* find(id)
				const flow = yield* states
				if (key === "status" && stateOf(flow, value) === undefined) return yield* new IssueRefused({ reason: "That status isn’t in the workflow anymore." })
				if (key === "status" && categoryOf(flow, value) === "completed" && issue.values["estimate"] == null) {
					return yield* new IssueRefused({ reason: `Estimate ${issue.id} before marking it ${stateOf(flow, value)!.name}.` })
				}
				if (key === "title" && String(value ?? "").trim() === "") return yield* new IssueRefused({ reason: "An issue needs a title." })
				if (key === "archivedAt" && value !== null && !isClosed(flow, issue)) return yield* new IssueRefused({ reason: `Finish or cancel ${issue.id} before archiving it.` })
				const targets = Array.isArray(value) ? value : typeof value === "string" ? [value] : []
				if ((relationKeys as ReadonlyArray<string>).includes(key) && targets.includes(issue.id)) {
					return yield* new IssueRefused({ reason: `${issue.id} can’t be related to itself.` })
				}
				const at = yield* now
				// a new priority keeps the SLA's start and takes its own length
				const slaStart = typeof issue.values["slaStart"] === "string" ? issue.values["slaStart"] : at
				const extra = key === "status" ? statusSideEffects(issue, value, at, flow) : key === "cycle" ? { added: value === null ? null : at } : key === "priority" ? slaValues(issue.id, value, slaStart, slaRulesOf((yield* Ref.get(workspace)).slaRules, issue.values["team"])) : {}
				// marking an open issue a duplicate closes it, as merging it from triage does
				const closing = key === "duplicateOf" && typeof value === "string" && !isClosed(flow, issue) ? { status: yield* stateFor("canceled"), completedAt: at } : {}
				// in a single-select label group the new label takes its sibling's place
				const kept: Value = key === "labels" && Array.isArray(value)
					? keepLabels((yield* Ref.get(workspace)).labels, Array.isArray(issue.values["labels"]) ? issue.values["labels"] : [], value)
					: value
				const changed: Item = key === "title"
					? { ...issue, title: String(value ?? "").trim() }
					: { ...issue, values: { ...issue.values, [key]: kept, ...extra, ...closing } }
				yield* Ref.update(issues, (all) => all.map((i) => (i.id === issue.id ? changed : i)))
				if ((relationKeys as ReadonlyArray<string>).includes(key)) yield* relate(issue.id, key as RelationKey, issue.values[key] ?? null, value)
				const before = key === "title" ? issue.title : (issue.values[key] ?? null)
				yield* record(issue.id, changeEntry(key, before, kept, yield* Ref.get(workspace)))
				yield* written(changed, issue)
				return changed
			})),
			triage: (id, decision) => roundTrip(Effect.gen(function* () {
				const issue = yield* find(id)
				const w = yield* Ref.get(workspace)
				if (!inTriage(w.states, issue)) return yield* new IssueRefused({ reason: `${issue.id} was already triaged.` })
				const at = yield* now
				const canceled = yield* stateFor("canceled")
				switch (decision._tag) {
					case "Accept": {
						const todo = yield* stateFor("unstarted")
						yield* setValues(issue.id, { status: todo })
						yield* record(issue.id, { action: "accepted the issue", from: shown("status", issueValues(issue).status ?? null, w), to: shown("status", todo, w) })
						break
					}
					case "Decline":
						yield* setValues(issue.id, { status: canceled, completedAt: at })
						yield* record(issue.id, { action: "declined the issue" })
						break
					case "Merge": {
						const into = yield* find(decision.into).pipe(Effect.mapError(() => new IssueRefused({ reason: `There’s no issue ${decision.into} to merge into.` })))
						if (into.id === issue.id) return yield* new IssueRefused({ reason: "An issue can’t be a duplicate of itself." })
						yield* setValues(issue.id, { status: canceled, duplicateOf: into.id, completedAt: at })
						yield* record(issue.id, { action: `marked it a duplicate of ${into.id}` })
						yield* record(into.id, { action: `merged ${issue.id} into this issue` })
						break
					}
				}
				const after = yield* find(issue.id)
				yield* written(after, issue)
				return after
			})),
			rollover: (from, to) => roundTrip(Effect.gen(function* () {
				const { cycles } = yield* Ref.get(workspace)
				const source = cycles.find((c) => c.id === from)
				const target = cycles.find((c) => c.id === to)
				if (source === undefined || target === undefined) return yield* new IssueRefused({ reason: "That cycle no longer exists." })
				const at = yield* now
				const flow = yield* states
				const moving = (yield* Ref.get(issues)).filter((i) => issueValues(i).cycle === from && !isClosed(flow, i))
				yield* Ref.update(issues, (all) => all.map((i) => (moving.some((m) => m.id === i.id) ? { ...i, values: { ...i.values, cycle: to, added: at } } : i)))
				for (const issue of moving) yield* record(issue.id, { action: "moved it to the next cycle", from: { label: cycleName(source) }, to: { label: cycleName(target) } })
				return moving.length
			})),
			describe: (id, blocks) => roundTrip(Effect.gen(function* () {
				const issue = yield* find(id)
				yield* Ref.update(descriptions, (all) => ({ ...all, [issue.id]: blocks }))
			})),
			// no round trip: the page that sends it may be gone before an answer would come
			keepDescription: (id, blocks) => Effect.ignore(Effect.gen(function* () {
				const issue = yield* find(id)
				yield* Ref.update(descriptions, (all) => ({ ...all, [issue.id]: blocks }))
			})),
			comment: ({ issue, thread, body, mentions = [] }) => roundTrip(Effect.gen(function* () {
				const found = yield* find(issue)
				if (body.trim() === "") return yield* new IssueRefused({ reason: "Write something before you post." })
				const comment: Comment = { id: yield* freshId("comment"), actor: meActor, at: yield* now, body: body.trim(), mine: true }
				const threadId = thread ?? (yield* freshId("thread"))
				yield* changeThreads(found.id, (all) => thread === null
					? [...all, { id: threadId, comments: [comment] }]
					: all.map((t) => (t.id === thread ? { ...t, comments: [...t.comments, comment] } : t)))
				// whoever the comment mentions follows the issue from now on
				const subscribers = issueValues(found).subscribers ?? []
				const added = mentions.filter((id) => !subscribers.includes(id) && members.some((m) => m.id === id))
				if (added.length > 0) yield* setValues(found.id, { subscribers: [...subscribers, ...added] })
				// in the sample, the first person mentioned answers in the thread a moment later
				const asked = members.find((m) => m.id === mentions[0] && m.id !== meActor.id)
				if (asked !== undefined) yield* Effect.forkDetach(answerMention(found.id, threadId, asked))
				return comment
			})),
			editComment: (issue, comment, body) => roundTrip(Effect.gen(function* () {
				const found = yield* find(issue)
				if (body.trim() === "") return yield* new IssueRefused({ reason: "A comment can’t be empty. Delete it instead." })
				yield* changeThreads(found.id, (all) => all.map((t) => ({
					...t, comments: t.comments.map((c) => (c.id === comment ? { ...c, body: body.trim(), edited: true } : c)),
				})))
			})),
			search: (query) => read(Effect.gen(function* () {
				if (query.trim().length < 2) return []
				const all = yield* Ref.get(issues)
				const texts = yield* Ref.get(descriptions)
				const discussions = yield* Ref.get(threads)
				const hits: Array<SearchHit> = []
				for (const where of ["title", "description", "comment"] as const) {
					for (const issue of all) {
						if (hits.some((h) => h.issue === issue.id)) continue
						const bodies = where === "title" ? [issue.title] : where === "description" ? [toMarkdown(texts[issue.id] ?? [])] : (discussions[issue.id] ?? []).flatMap((t) => t.comments.map((c) => c.body))
						const snippet = bodies.map((b) => snippetAround(b, query)).find((s) => s !== null)
						if (snippet !== undefined && snippet !== null) hits.push({ issue: issue.id, title: issue.title, where, snippet })
					}
				}
				return hits.slice(0, 50)
			})),
			summarize: (issue) => roundTrip(Effect.gen(function* () {
				const found = yield* find(issue)
				const discussion = (yield* Ref.get(threads))[found.id] ?? []
				if (commentCount(discussion) === 0) return yield* new IssueRefused({ reason: "There’s no discussion to summarize yet." })
				const summary = summarizeDiscussion(discussion, yield* now)
				yield* Ref.update(summaries, (all) => ({ ...all, [found.id]: summary }))
			})),
			mergePullRequest: (issue, pr) => roundTrip(Effect.gen(function* () {
				const found = yield* find(issue)
				const pull = yield* pullOf(found.id, pr)
				const problem = mergeProblem(pull)
				if (problem !== null) return yield* new IssueRefused({ reason: problem })
				yield* changePull(found.id, pr, (p) => ({ ...p, state: "merged" }))
				yield* record(found.id, { action: `merged ${pull.number}` })
				const open = ((yield* Ref.get(pulls))[found.id] ?? []).some((p) => p.state === "open" || p.state === "draft")
				const flow = yield* states
				const done = firstOf(flow, "completed")
				if (!open && done !== undefined && statusCategory(flow, found) !== "completed") {
					yield* setValues(found.id, { status: done.id, completedAt: yield* now })
					yield* record(found.id, { action: `moved to ${done.name} when its pull requests merged` })
				}
			})),
			rerunCheck: (issue, pr, check) => roundTrip(Effect.gen(function* () {
				const found = yield* find(issue)
				const pull = yield* pullOf(found.id, pr)
				if (!pull.checks.some((c) => c.name === check && c.status === "failed")) return yield* new IssueRefused({ reason: `${check} hasn’t failed.` })
				// the sample's runner is quick and the flaky test passes the second time
				yield* changePull(found.id, pr, (p) => ({ ...p, checks: p.checks.map((c) => (c.name === check ? { name: c.name, status: "passed", ...(c.required === undefined ? {} : { required: c.required }) } : c)) }))
			})),
			requestReview: (issue, pr) => roundTrip(Effect.gen(function* () {
				const found = yield* find(issue)
				const pull = yield* pullOf(found.id, pr)
				if (pull.state !== "open" && pull.state !== "draft") return yield* new IssueRefused({ reason: `It’s already ${pull.state}.` })
				yield* changePull(found.id, pr, (p) => ({ ...p, review: { state: "requested", text: "Review requested" } }))
			})),
			attachLink: (issue, { url, title }) => roundTrip(Effect.gen(function* () {
				const found = yield* find(issue)
				const mine = (yield* Ref.get(links))[found.id] ?? []
				if (normalizeUrl(url) === null) return yield* new IssueRefused({ reason: "That isn’t a web address." })
				if (mine.some((l) => l.url === url)) return yield* new IssueRefused({ reason: `That link is already on ${found.id}.` })
				const link: RecordLink = { id: yield* freshId("link"), url, ...(title.trim() === "" ? {} : { title: title.trim() }) }
				yield* Ref.update(links, (all) => ({ ...all, [found.id]: [...mine, link] }))
				yield* record(found.id, { action: `linked ${titleOf(link)}` })
			})),
			addFiles: (issue, added) => roundTrip(Effect.gen(function* () {
				const found = yield* find(issue)
				if (added.length === 0) return
				const at = yield* now
				yield* Ref.update(files, (all) => ({ ...all, [found.id]: [...(all[found.id] ?? []), ...added.map((f) => ({ ...f, by: meActor.id, at }))] }))
				yield* record(found.id, { action: added.length === 1 ? `added ${added[0]!.name}` : `added ${formatCount(added.length, "file")}` })
			})),
			removeFile: (issue, file) => roundTrip(Effect.gen(function* () {
				const found = yield* find(issue)
				const gone = ((yield* Ref.get(files))[found.id] ?? []).find((f) => f.id === file)
				if (gone === undefined) return
				yield* Ref.update(files, (all) => ({ ...all, [found.id]: (all[found.id] ?? []).filter((f) => f.id !== file) }))
				yield* record(found.id, { action: `removed ${gone.name}` })
			})),
			detachLink: (issue, link) => roundTrip(Effect.gen(function* () {
				const found = yield* find(issue)
				const gone = ((yield* Ref.get(links))[found.id] ?? []).find((l) => l.id === link)
				yield* Ref.update(links, (all) => ({ ...all, [found.id]: (all[found.id] ?? []).filter((l) => l.id !== link) }))
				if (gone !== undefined) yield* record(found.id, { action: `removed the link ${titleOf(gone)}` })
			})),
			reactToComment: (issue, comment, emoji, on) => roundTrip(Effect.gen(function* () {
				const found = yield* find(issue)
				yield* changeThreads(found.id, (all) => all.map((t) => ({
					...t, comments: t.comments.map((c) => (c.id === comment ? { ...c, reactions: toggleReaction(c.reactions ?? [], emoji, on, meActor.name) } : c)),
				})))
			})),
			deleteComment: (issue, comment) => roundTrip(Effect.gen(function* () {
				const found = yield* find(issue)
				yield* changeThreads(found.id, (all) => all
					.map((t) => ({ ...t, comments: t.comments.filter((c) => c.id !== comment) }))
					.filter((t) => t.comments.length > 0))
			})),
			views: read(Ref.get(views)),
			saveView: ({ id, label, view }) => roundTrip(Effect.gen(function* () {
				const all = yield* Ref.get(views)
				const existing = id === null ? undefined : all.find((v) => v.id === id)
				if (existing !== undefined) {
					const saved = { ...existing, label: label.trim() || existing.label, view }
					yield* Ref.set(views, all.map((v) => (v.id === existing.id ? saved : v)))
					return saved
				}
				const slug = label.toLowerCase().replace(/[^a-z0-9]+/gu, "-").replace(/^-|-$/gu, "") || "view"
				const fresh = { id: all.some((v) => v.id === slug) ? `${slug}-${all.length + 1}` : slug, label, view }
				yield* Ref.set(views, [...all, fresh])
				return fresh
			})),
			deleteView: (id) => roundTrip(Ref.update(views, (all) => all.filter((v) => v.id !== id))),
			shareView: (id, shared) => roundTrip(Ref.update(views, (all) => all.map((v) => (v.id !== id ? v : shared ? { ...v, shared: true } : (({ shared: _, ...rest }) => rest)(v))))),
			workspace: read(Effect.gen(function* () {
				const w = yield* Ref.get(workspace)
				const { teams: kept } = yield* Ref.get(settings)
				// names and archiving come from the settings; a team made there gets a key and a grey dot
				return { ...w, teams: liveTeams(kept), projects: liveProjects(w.projects) }
			})),
			postUpdate: ({ project, health, body }) => roundTrip(Effect.gen(function* () {
				if (body.trim() === "") return yield* new IssueRefused({ reason: "Say how the project is going before you post." })
				const { projects } = yield* Ref.get(workspace)
				if (!projects.some((p) => p.id === project)) return yield* new IssueRefused({ reason: "This project no longer exists." })
				const update: ProjectUpdate = { id: yield* freshId("update"), health, body: body.trim(), author: meActor.id, at: yield* now }
				yield* Ref.update(workspace, (w) => ({ ...w, projects: w.projects.map((p) => (p.id === project ? { ...p, updates: [...p.updates, update] } : p)) }))
				return update
			})),
			changeInitiative: (id, change) => roundTrip(Effect.gen(function* () {
				const { initiatives } = yield* Ref.get(workspace)
				const result = changeInitiative(initiatives, id, change, { id: yield* freshId("update"), author: meActor.id, at: yield* now })
				if ("problem" in result) return yield* new IssueRefused({ reason: result.problem })
				yield* Ref.update(workspace, (w) => ({ ...w, initiatives: w.initiatives.map((i) => (i.id === id ? result.initiative : i)) }))
			})),
			changeCycle: (id, change) => roundTrip(Effect.gen(function* () {
				const { cycles } = yield* Ref.get(workspace)
				const result = changeCycle(cycles, id, change, yield* now)
				if ("problem" in result) return yield* new IssueRefused({ reason: result.problem })
				yield* Ref.update(workspace, (w) => ({ ...w, cycles: w.cycles.map((c) => (c.id === id ? result.cycle : c)) }))
				return result.cycle
			})),
			saveProject: ({ id, draft }) => roundTrip(Effect.gen(function* () {
				const { projects, projectStatuses, projectLabels } = yield* Ref.get(workspace)
				const problem = projectProblem(draft, projects, id)
				if (problem !== null) return yield* new IssueRefused({ reason: problem })
				// the kind follows the named status; a draft whose kind moved on without it takes the kind's own
				const named = projectStatuses.find((s) => s.id === draft.statusId)
				const status = named !== undefined && named.category === draft.status ? named : projectStatuses.find((s) => s.id === draft.status)
				if (status === undefined) return yield* new IssueRefused({ reason: "That status isn't available any more." })
				if (draft.labels?.some((l) => !projectLabels.labels.some((x) => x.id === l)) === true) return yield* new IssueRefused({ reason: "That label isn't available any more." })
				const fields = { ...draft, name: draft.name.trim(), summary: draft.summary.trim(), status: status.category, statusId: status.id, labels: draft.labels ?? [] }
				const existing = id === null ? undefined : projects.find((p) => p.id === id && p.trashed !== true)
				if (id !== null && existing === undefined) return yield* new IssueRefused({ reason: "This project no longer exists." })
				const project: Project = existing === undefined
					? { id: yield* freshId("project"), color: teamOf(draft.teams[0] ?? "")?.color ?? "#6366f1", members: [draft.lead], milestones: [], updates: [], ...fields }
					: { ...existing, ...fields, members: existing.members.includes(draft.lead) ? existing.members : [...existing.members, draft.lead] }
				yield* Ref.update(workspace, (w) => ({ ...w, projects: existing === undefined ? [...w.projects, project] : w.projects.map((p) => (p.id === project.id ? project : p)) }))
				return project
			})),
			defineProjectStatus: ({ name, category }) => roundTrip(Effect.gen(function* () {
				const w = yield* Ref.get(workspace)
				const problem = projectStatusProblem(w.projectStatuses, name)
				if (problem !== null) return yield* new IssueRefused({ reason: problem })
				const status: ProjectStatusDef = { id: yield* freshId("pstatus"), name: name.trim(), category }
				// after the last of its kind, so the kinds stay in order
				const at = w.projectStatuses.findLastIndex((s) => s.category === category) + 1
				yield* Ref.set(workspace, { ...w, projectStatuses: [...w.projectStatuses.slice(0, at), status, ...w.projectStatuses.slice(at)] })
				return status
			})),
			addProjectLabel: (name) => roundTrip(Effect.gen(function* () {
				const w = yield* Ref.get(workspace)
				const id = yield* freshId("plabel")
				const tone = labelTones[w.projectLabels.labels.length % labelTones.length] ?? "gray"
				const result = changeLabels(w.projectLabels, { _tag: "Add", name, tone, group: null }, id)
				if ("problem" in result) return yield* new IssueRefused({ reason: result.problem })
				yield* Ref.set(workspace, { ...w, projectLabels: result.set })
				return result.set.labels.find((l) => l.id === id)!
			})),
			scheduleProject: (id, start, target) => roundTrip(Effect.gen(function* () {
				const { projects } = yield* Ref.get(workspace)
				if (!projects.some((p) => p.id === id && p.trashed !== true)) return yield* new IssueRefused({ reason: "This project no longer exists." })
				if (target < start) return yield* new IssueRefused({ reason: "The target has to come after the start." })
				yield* Ref.update(workspace, (w) => ({ ...w, projects: w.projects.map((p) => (p.id === id ? { ...p, start, target } : p)) }))
			})),
			setBlockers: (id, blockedBy) => roundTrip(Effect.gen(function* () {
				const { projects } = yield* Ref.get(workspace)
				const project = projects.find((p) => p.id === id && p.trashed !== true)
				if (project === undefined) return yield* new IssueRefused({ reason: "This project no longer exists." })
				const allowed = new Set([...blockerChoices(projects, id).map((p) => p.id), ...(project.blockedBy ?? [])])
				const loop = blockedBy.find((b) => !allowed.has(b))
				if (loop !== undefined) return yield* new IssueRefused({ reason: `${projects.find((p) => p.id === loop)?.name ?? "That project"} already waits on this one.` })
				yield* Ref.update(workspace, (w) => ({ ...w, projects: w.projects.map((p) => (p.id === id ? { ...p, blockedBy } : p)) }))
			})),
			trashProject: ({ id, trashed }) => roundTrip(Effect.gen(function* () {
				const { projects } = yield* Ref.get(workspace)
				if (!projects.some((p) => p.id === id)) return yield* new IssueRefused({ reason: "This project no longer exists." })
				yield* Ref.update(workspace, (w) => ({ ...w, projects: w.projects.map((p) => (p.id !== id ? p : trashed ? { ...p, trashed: true } : (({ trashed: _, ...rest }) => rest)(p))) }))
			})),
			events: Stream.fromPubSub(hub),
			presence: (issue) => {
				// a teammate or two on some issues: one comments for a while, then only looks, then leaves
				const others = people.filter((p) => p.id !== meActor.id)
				const seed = [...issue].reduce((n, c) => n + c.charCodeAt(0), 0)
				const here = others.slice(seed % others.length, (seed % others.length) + (seed % 3)).map((p): Viewer => ({ id: p.id, name: p.name }))
				if (here.length === 0) return Stream.succeed<ReadonlyArray<Viewer>>([])
				const busy = here.map((v, i): Viewer => (i === 0 ? { ...v, doing: "commenting" } : v))
				return Stream.succeed<ReadonlyArray<Viewer>>(busy).pipe(
					Stream.concat(Stream.fromEffect(Effect.as(Effect.sleep(Duration.seconds(30)), here))),
					Stream.concat(Stream.fromEffect(Effect.as(Effect.sleep(Duration.seconds(60)), here.slice(1)))),
				)
			},
			notifications: read(Effect.map(Ref.get(inbox), (all) => [...all].sort((a, b) => b.at.localeCompare(a.at)))),
			markRead: (ids, read) => roundTrip(Ref.update(inbox, (all) => all.map((n) => (ids.includes(n.id) ? { ...n, read } : n)))),
			snooze: (id, until) => roundTrip(Ref.update(inbox, (all) => all.map((n) => {
				if (n.id !== id) return n
				const { snoozedUntil: _, ...rest } = n
				return until === null ? rest : { ...rest, snoozedUntil: until }
			}))),
			archive: (id) => roundTrip(Ref.update(inbox, (all) => all.filter((n) => n.id !== id))),
			suggestions: read(currentSuggestions),
			decideSuggestion: (id, { accept, value }) => roundTrip(Effect.gen(function* () {
				const suggestion = (yield* currentSuggestions).find((s) => s.id === id)
				if (suggestion === undefined || suggestion.status !== "pending") return yield* new IssueRefused({ reason: "This suggestion no longer applies." })
				if (accept) {
					const issue = yield* find(suggestion.issue).pipe(Effect.mapError(() => new IssueRefused({ reason: "This issue no longer exists." })))
					switch (suggestion.key) {
						case "duplicateOf": {
							yield* setValues(issue.id, { status: yield* stateFor("canceled"), duplicateOf: value, completedAt: yield* now })
							yield* record(issue.id, { action: `marked it a duplicate of ${value}` })
							yield* record(value, { action: `merged ${issue.id} into this issue` })
							break
						}
						case "labels": {
							const labels = Array.isArray(issue.values["labels"]) ? issue.values["labels"] : []
							const w = yield* Ref.get(workspace)
							yield* setValues(issue.id, { labels: keepLabels(w.labels, labels, [...labels.filter((l) => l !== value), value]) })
							yield* record(issue.id, { action: "added the label", to: shown("labels", value, w) })
							break
						}
						default:
							yield* setValues(issue.id, { [suggestion.key]: value })
							yield* record(issue.id, changeEntry(suggestion.key, issue.values[suggestion.key] ?? null, value, yield* Ref.get(workspace)))
					}
				}
				const answered: TriageSuggestion = { ...suggestion, status: accept ? "accepted" : "dismissed" }
				yield* Ref.update(decided, (all) => [...all, answered])
			})),
			documents: read(Effect.map(Ref.get(documents), (all) => all.map(({ blocks: _, threads: _t, createdAt: _c, ...summary }) => summary))),
			document: (id) => read(Effect.flatMap(Ref.get(documents), (all) => {
				const found = all.find((d) => d.id === id)
				return found === undefined ? Effect.fail(new DocumentNotFound({ id })) : Effect.succeed(found)
			})),
			createDocument: ({ home, title }) => roundTrip(Effect.gen(function* () {
				const problem = titleProblem(title)
				if (problem !== null) return yield* new IssueRefused({ reason: problem })
				const id = yield* freshId("doc")
				const at = yield* now
				yield* Ref.update(documents, (all) => [...all, {
					id, title: title.trim(), icon: "", home, author: meActor.id, updatedBy: meActor.id, createdAt: at, updatedAt: at, trashed: false, blocks: [], threads: [],
				}])
				return id
			})),
			saveDocument: ({ id, title, icon, blocks, base }) => roundTrip(Effect.gen(function* () {
				const doc = yield* liveDocument(id)
				const problem = titleProblem(title)
				if (problem !== null) return yield* new IssueRefused({ reason: problem })
				if (base !== undefined && changedSince(doc, base)) return yield* new IssueRefused({ reason: DOCUMENT_CHANGED })
				const at = yield* now
				yield* changeDocument(doc.id, (d) => ({ ...d, title: title.trim(), icon, blocks, updatedBy: meActor.id, updatedAt: at, edits: editsOf(d) + 1 }))
			})),
			trashDocument: ({ id, trashed }) => roundTrip(Effect.gen(function* () {
				const doc = (yield* Ref.get(documents)).find((d) => d.id === id)
				if (doc === undefined) return yield* new IssueRefused({ reason: "This document no longer exists." })
				yield* changeDocument(doc.id, (d) => ({ ...d, trashed }))
			})),
			changeDocumentComment: (id, change) => roundTrip(Effect.gen(function* () {
				const doc = yield* liveDocument(id)
				const at = yield* now
				switch (change._tag) {
					case "Post": {
						if (change.body.trim() === "") return yield* new IssueRefused({ reason: "Write something before you post." })
						const comment: Comment = { id: yield* freshId("comment"), actor: meActor, at, body: change.body.trim(), mine: true }
						const thread = change.thread ?? (yield* freshId("thread"))
						return yield* changeDocument(doc.id, (d) => ({ ...d, threads: change.thread === null
							? [...d.threads, { id: thread, comments: [comment] }]
							: d.threads.map((t) => (t.id === thread ? { ...t, comments: [...t.comments, comment] } : t)) }))
					}
					case "Edit":
						if (change.body.trim() === "") return yield* new IssueRefused({ reason: "A comment can’t be empty. Delete it instead." })
						return yield* changeComments(doc.id, (c) => (c.id === change.comment ? { ...c, body: change.body.trim(), edited: true } : c))
					case "React":
						return yield* changeComments(doc.id, (c) => (c.id === change.comment ? { ...c, reactions: toggleReaction(c.reactions ?? [], change.emoji, change.on, meActor.name) } : c))
					case "Delete":
						return yield* changeDocument(doc.id, (d) => ({ ...d, threads: d.threads.map((t) => ({ ...t, comments: t.comments.filter((c) => c.id !== change.comment) })).filter((t) => t.comments.length > 0) }))
				}
			})),
			agentWork: (id) => roundTrip(Effect.gen(function* () {
				const issue = yield* find(id)
				const run = (yield* Ref.get(runs))[issue.id]
				return run === undefined ? null : sessionAt(issue.id, run, yield* sampleClock)
			})),
			delegate: (id) => roundTrip(Effect.gen(function* () {
				const issue = yield* find(id)
				const at = yield* sampleClock
				if (yield* working(issue.id, at)) return yield* Effect.fail(new IssueRefused({ reason: `${agent.name} is already working on ${issue.id}.` }))
				const pull = 313 + Object.keys(yield* Ref.get(runs)).length
				const session = yield* freshId("run")
				yield* Ref.update(runs, (all) => ({ ...all, [issue.id]: { session, startedAt: at, said: [], stoppedAt: null, pull } }))
				yield* record(issue.id, { action: "delegated the issue to", to: { label: agent.name } })
			})),
			promptAgent: (id, body) => roundTrip(Effect.gen(function* () {
				const at = yield* sampleClock
				if (!(yield* working(id, at))) return yield* Effect.fail(new IssueRefused({ reason: `${agent.name} has finished. Delegate again to give it more.` }))
				yield* Ref.update(runs, (all) => ({ ...all, [id]: { ...all[id]!, said: [...all[id]!.said, { at, body }] } }))
			})),
			handoffOptions: read(Effect.succeed({ offers: handoffOffers, notConnected: handoffNotConnected, repositories: handoffRepositories })),
			handoff: (id) => roundTrip(Effect.gen(function* () {
				const issue = yield* find(id)
				const hand = (yield* Ref.get(hands))[issue.id]
				return hand === undefined ? null : { agent: { id: `${hand.ask.app}/${hand.ask.agent}`, name: handName(hand), kind: "agent" as const }, session: handSessionAt(issue.id, hand, yield* sampleClock) }
			})),
			handOff: (id, ask) => roundTrip(Effect.gen(function* () {
				const issue = yield* find(id)
				const at = yield* sampleClock
				const offer = handoffOffers.find((o) => o.app.id === ask.app)
				const agent = offer?.state === "ok" ? offer.agents.find((a) => a.id === ask.agent) : undefined
				if (offer === undefined || agent === undefined) return yield* Effect.fail(new IssueRefused({ reason: "That agent isn't offered any more." }))
				if (!agent.coding && ask.instructions.trim() === "") return yield* Effect.fail(new IssueRefused({ reason: `Tell ${agent.name} what to do.` }))
				if (ask.repository !== "" && !handoffRepositories.includes(ask.repository)) return yield* Effect.fail(new IssueRefused({ reason: `${ask.repository} isn't connected to this workspace.` }))
				const current = (yield* Ref.get(hands))[issue.id]
				if (current !== undefined && isLive(handSessionAt(issue.id, current, at).status)) return yield* Effect.fail(new IssueRefused({ reason: `${handName(current)} is still working on ${issue.id}.` }))
				const hand = yield* freshId("hand")
				const pull = 520 + Object.keys(yield* Ref.get(hands)).length
				yield* Ref.update(hands, (all) => ({ ...all, [issue.id]: { hand, ask, agentName: agent.name, appName: offer.app.name, coding: agent.coding, startedAt: at, said: ask.instructions.trim() === "" ? [] : [{ at, body: ask.instructions.trim() }], stoppedAt: null, pull } }))
				yield* record(issue.id, { action: "handed the issue to", to: { label: `${agent.name} at ${offer.app.name}` } })
			})),
			changeHandoff: (id, change) => roundTrip(Effect.gen(function* () {
				const at = yield* sampleClock
				const hand = (yield* Ref.get(hands))[id]
				if (hand === undefined || !isLive(handSessionAt(id, hand, at).status)) return yield* Effect.fail(new IssueRefused({ reason: "It has already finished. Hand it again to give it more." }))
				yield* Ref.update(hands, (all) => ({ ...all, [id]: change._tag === "Stop" ? { ...hand, stoppedAt: at } : { ...hand, said: [...hand.said, { at, body: change.body }] } }))
				if (change._tag === "Stop") yield* record(id, { action: "stopped", to: { label: handName(hand) } })
			})),
			stopAgent: (id) => roundTrip(Effect.gen(function* () {
				const at = yield* sampleClock
				if (!(yield* working(id, at))) return yield* Effect.fail(new IssueRefused({ reason: `${agent.name} has already finished.` }))
				yield* Ref.update(runs, (all) => ({ ...all, [id]: { ...all[id]!, stoppedAt: at } }))
				yield* record(id, { action: "stopped", to: { label: agent.name } })
			})),
			releases: read(Ref.get(releases)),
			changeRelease: (change) => roundTrip(Effect.gen(function* () {
				const today = (yield* now).slice(0, 10)
				// an issue by its key, however it was typed
				const issue = change._tag === "Attach" ? (yield* Ref.get(issues)).find((i) => i.id.toUpperCase() === change.issue.trim().toUpperCase()) : undefined
				if (change._tag === "Attach" && issue === undefined) return yield* new IssueRefused({ reason: `There's no issue ${change.issue.trim() || "with that key"}.` })
				const ask = change._tag === "Create" ? { ...change, id: yield* freshId("release") } : change._tag === "Attach" ? { ...change, issue: issue!.id } : change
				const next = changeReleases(yield* Ref.get(releases), ask, today)
				if (typeof next === "string") return yield* new IssueRefused({ reason: next })
				yield* Ref.set(releases, next)
				return "release" in ask ? ask.release : ask.id
			})),
			issueDrafts: read(Ref.get(issueDrafts)),
			saveIssueDraft: (save) => roundTrip(Effect.gen(function* () {
				const id = save.id ?? (yield* freshId("draft"))
				const kept = changeDrafts(yield* Ref.get(issueDrafts), { _tag: "Keep", id, save, at: yield* now })
				yield* Ref.set(issueDrafts, kept)
				return kept[0]!
			})),
			discardIssueDrafts: (ids) => roundTrip(Ref.update(issueDrafts, (all) => changeDrafts(all, { _tag: "Discard", ids }))),
			favorites: read(Ref.get(favorites)),
			changeFavorites: (change) => roundTrip(Ref.update(favorites, (all) => changeFavorites(all, change))),
			customers: read(Ref.get(customers)),
			addRequest: ({ issue, customer, body }) => roundTrip(Effect.gen(function* () {
				const problem = requestProblem(customer, body)
				if (problem !== null) return yield* new IssueRefused({ reason: problem })
				if (!(yield* Ref.get(issues)).some((i) => i.id === issue)) return yield* new IssueRefused({ reason: "This issue no longer exists." })
				if (!(yield* Ref.get(customers)).customers.some((c) => c.id === customer)) return yield* new IssueRefused({ reason: "That customer isn’t in the workspace." })
				const id = yield* freshId("request")
				const at = yield* now
				yield* Ref.update(customers, (all) => ({ ...all, requests: [...all.requests, { id, customer, issue, body: body.trim(), author: meActor.id, at }] }))
			})),
			removeRequest: (id) => roundTrip(Ref.update(customers, (all) => ({ ...all, requests: all.requests.filter((r) => r.id !== id) }))),
			settings: read(Ref.get(settings)),
			changeSettings: (change) => roundTrip(Effect.gen(function* () {
				const current = yield* Ref.get(settings)
				const refuse = (reason: string) => Effect.fail(new IssueRefused({ reason }))
				const set = (next: Partial<WorkspaceSettings>) => Ref.set(settings, { ...current, ...next })
				// who's here is for owners and admins to change
				const manager = mayChange("managers", standingOfRole(current.members.find((m) => m.id === meActor.id)?.role ?? "member"))
				if (!manager && ["Invite", "Role", "Remove", "Suspend", "Resend", "Revoke"].includes(change._tag)) return yield* refuse("Only owners and admins can change who's here.")
				if (!manager && ["CreateTeam", "RenameTeam", "ArchiveTeam", "TeamMember"].includes(change._tag)) return yield* refuse("Only owners and admins manage teams.")
				const editTeam = (id: string, f: (t: KitTeam) => KitTeam) =>
					current.teams.some((t) => t.id === id) ? set({ teams: current.teams.map((t) => (t.id === id ? f(t) : t)) }) : refuse("This team no longer exists.")
				switch (change._tag) {
					case "Invite": {
						const email = change.email.trim().toLowerCase()
						if (email !== "" && current.members.some((m) => m.email === email)) return yield* refuse(`${email} is already in the workspace.`)
						if (email !== "" && current.invitations.some((i) => i.email === email)) return yield* refuse(`${email} is already invited. Resend it from the list.`)
						const id = yield* freshId("invite")
						yield* set({ invitations: [...current.invitations, { id, role: change.role, sent: "Sent just now by you", ...(email === "" ? {} : { email }) }] })
						return null
					}
					case "Role": {
						const owners = current.members.filter((m) => m.role === "owner")
						if (change.role !== "owner" && owners.length === 1 && owners[0]?.id === change.person) return yield* refuse("The workspace needs an owner. Make someone else owner first.")
						yield* set({ members: current.members.map((m) => (m.id === change.person ? { ...m, role: change.role } : m)) })
						return null
					}
					case "Remove":
						if (change.person === meActor.id) return yield* refuse("You can't remove yourself. Ask another admin.")
						yield* set({ members: current.members.filter((m) => m.id !== change.person) })
						return null
					case "Suspend": {
						if (change.person === meActor.id) return yield* refuse("You can't suspend yourself.")
						const owners = current.members.filter((m) => m.role === "owner" && m.suspended !== true)
						if (change.suspended && owners.length === 1 && owners[0]?.id === change.person) return yield* refuse("The workspace needs an owner who can sign in.")
						yield* set({ members: current.members.map((m) => (m.id !== change.person ? m : change.suspended ? { ...m, suspended: true } : (({ suspended: _, ...rest }) => rest)(m))) })
						return null
					}
					case "Resend":
						yield* set({ invitations: current.invitations.map((i) => (i.id === change.id ? { ...i, expired: false, sent: "Sent just now by you" } : i)) })
						return null
					case "Revoke":
						yield* set({ invitations: current.invitations.filter((i) => i.id !== change.id) })
						return null
					case "CreateKey": {
						const name = change.name.trim()
						if (name === "") return yield* refuse("Name the key, so you know what uses it.")
						const n = yield* Ref.updateAndGet(ids, (x) => x + 1)
						const value = `nst_${String(n).padStart(4, "0")}${"k7Qm2x9Xpw4ZtR8vLb3N".slice(0, 20)}`
						const expires = change.expires === "never" ? {} : { expires: `Expires in ${change.expires} days` }
						yield* set({ keys: [...current.keys, { id: `key-${n}`, name, prefix: value.slice(0, 8), access: change.access, created: "Created just now by you", lastUsed: "Never used", ...expires }] })
						return value
					}
					case "RevokeKey":
						yield* set({ keys: current.keys.filter((k) => k.id !== change.id) })
						return null
					case "Notify":
						yield* set({ notify: { value: change.value, cadence: change.cadence } })
						return null
					case "Appearance": {
						const role = current.members.find((m) => m.id === meActor.id)?.role ?? "member"
						if (!mayChange("managers", standingOfRole(role))) return yield* refuse("Only owners and admins can change the workspace's look.")
						yield* set({ appearance: change.appearance })
						return null
					}
					case "PersonalAppearance":
						yield* set({ personal: change.personal })
						return null
					case "CreateTeam": {
						const problem = teamProblem(current.teams, change.name)
						if (problem !== undefined) return yield* refuse(problem)
						const id = yield* freshId("team")
						yield* set({ teams: [...current.teams, { id, name: change.name.trim(), members: [meActor.id] }] })
						return null
					}
					case "RenameTeam": {
						const problem = teamProblem(current.teams, change.name, change.team)
						if (problem !== undefined) return yield* refuse(problem)
						yield* editTeam(change.team, (t) => ({ ...t, name: change.name.trim() }))
						return null
					}
					case "ArchiveTeam":
						yield* editTeam(change.team, (t) => (change.archived ? { ...t, archived: true } : (({ archived: _, ...rest }) => rest)(t)))
						return null
					case "TeamMember":
						yield* editTeam(change.team, (t) => ({ ...t, members: change.member ? [...t.members.filter((p) => p !== change.person), change.person] : t.members.filter((p) => p !== change.person) }))
						return null
				}
			})),
			changeSla: (team, priority, length) => roundTrip(Effect.gen(function* () {
				if (!(yield* Ref.get(settings)).teams.some((t) => t.id === team)) return yield* new IssueRefused({ reason: "That team doesn’t exist." })
				if (!priorityOptions.some((p) => p.value === priority)) return yield* new IssueRefused({ reason: "That priority doesn’t exist." })
				if (length !== null && (!Number.isInteger(length.amount) || length.amount < 1)) return yield* new IssueRefused({ reason: "An SLA needs at least 1 hour or day." })
				yield* Ref.update(workspace, (w) => {
					const { [priority]: _, ...rest } = slaRulesOf(w.slaRules, team)
					return { ...w, slaRules: { ...w.slaRules, [team]: length === null ? rest : { ...rest, [priority]: length } } }
				})
			})),
			aiActivity: read(Effect.gen(function* () {
				const log = yield* Ref.get(aiLog)
				const all = yield* Ref.get(issues)
				const w = yield* Ref.get(workspace)
				const said = (key: string, value: Value) => (key === "title" ? String(value ?? "") : shown(key, value, w)?.label ?? "None")
				return {
					runs: log.runs.map((run) => ({
						...run,
						changes: log.changes.filter((c) => c.run === run.id).map((c) => {
							const issue = all.find((i) => i.id === c.issue)
							const current = issue === undefined ? undefined : c.field === "title" ? issue.title : (issue.values[c.field] ?? null)
							// someone changed the field since: it stays theirs
							const stage = c.stage === "applied" && !sameValue(current, c.after) ? "edited" as const : c.stage
							return { ...c, stage, title: issue?.title ?? c.issue, label: keyLabels[c.field] ?? c.field, from: said(c.field, c.before), to: said(c.field, c.after) }
						}),
					})),
					held: log.held,
				}
			})),
			revertAi: ({ run, change }) => roundTrip(Effect.gen(function* () {
				const log = yield* Ref.get(aiLog)
				const targets = log.changes.filter((c) => c.run === run && (change === null || c.id === change) && c.stage === "applied")
				if (targets.length === 0) return yield* new IssueRefused({ reason: "Nothing here can be put back." })
				const flow = yield* states
				const at = yield* now
				let put = 0
				let kept = 0
				for (const c of targets) {
					const issue = (yield* Ref.get(issues)).find((i) => i.id === c.issue)
					const current = issue === undefined ? undefined : c.field === "title" ? issue.title : (issue.values[c.field] ?? null)
					// a revert never undoes a person's newer edit
					if (issue === undefined || !sameValue(current, c.after)) {
						kept++
						yield* Ref.update(aiLog, (l) => ({ ...l, changes: l.changes.map((x) => (x.id === c.id ? { ...x, stage: "edited" as const } : x)) }))
						continue
					}
					const extra = c.field === "status" ? statusSideEffects(issue, c.before, at, flow) : {}
					yield* Ref.update(issues, (all) => all.map((i) => (i.id !== issue.id ? i : c.field === "title" ? { ...i, title: String(c.before ?? "") } : { ...i, values: { ...i.values, [c.field]: c.before, ...extra } })))
					yield* record(issue.id, { action: `put back the AI’s change to the ${keyLabels[c.field] ?? c.field}` })
					yield* Ref.update(aiLog, (l) => ({ ...l, changes: l.changes.map((x) => (x.id === c.id ? { ...x, stage: "reverted" as const, by: meActor.name } : x)) }))
					put++
				}
				if (put === 0) return yield* new IssueRefused({ reason: revertSaid(put, kept) })
				return revertSaid(put, kept)
			})),
			answerHeld: ({ id, approve }) => roundTrip(Effect.gen(function* () {
				const held = (yield* Ref.get(aiLog)).held.find((x) => x.id === id)
				if (held === undefined || held.stage !== "waiting") return yield* new IssueRefused({ reason: "That write was already answered." })
				yield* Ref.update(aiLog, (l) => ({ ...l, held: l.held.map((x) => (x.id === id ? { ...x, stage: approve ? "approved" as const : "declined" as const, by: meActor.name } : x)) }))
				if (!approve) return "Declined. Nothing changed."
				// approved, it runs as its own run, so each change can still be put back
				const at = yield* now
				const flow = yield* states
				const run = yield* freshId("ai-run")
				const made: Array<AiChange> = []
				for (const issueId of held.issues) {
					const issue = (yield* Ref.get(issues)).find((i) => i.id === issueId)
					if (issue === undefined) continue
					const before = issue.values[held.field] ?? null
					if (sameValue(before, held.value)) continue
					const extra = held.field === "status" ? statusSideEffects(issue, held.value, at, flow) : {}
					yield* setValues(issue.id, { [held.field]: held.value, ...extra })
					yield* record(issue.id, changeEntry(held.field, before, held.value, yield* Ref.get(workspace)))
					made.push({ id: yield* freshId("ai-change"), run, issue: issue.id, field: held.field, before, after: held.value, stage: "applied" })
				}
				yield* Ref.update(aiLog, (l) => ({ ...l, runs: [...l.runs, { id: run, feature: held.feature, asker: held.asker, client: held.client, summary: held.summary, at }], changes: [...l.changes, ...made] }))
				return made.length === 1 ? "Approved. It changed 1 issue." : `Approved. It changed ${made.length} issues.`
			})),
			rateAi: ({ run, rating }) => roundTrip(Effect.gen(function* () {
				if (!(yield* Ref.get(aiLog)).runs.some((r) => r.id === run)) return yield* new IssueRefused({ reason: "That run is gone." })
				yield* Ref.update(aiLog, (l) => ({ ...l, runs: l.runs.map((r) => (r.id !== run ? r : rating === null ? (({ rating: _, ...rest }) => rest)(r) : { ...r, rating })) }))
			})),
			changeTemplates: (change) => roundTrip(Effect.gen(function* () {
				const w = yield* Ref.get(workspace)
				const result = changeTemplates(w.templates, change, yield* freshId("template"))
				if ("problem" in result) return yield* new IssueRefused({ reason: result.problem })
				if (change._tag === "Save" && change.status !== null && stateOf(w.states, change.status) === undefined) return yield* new IssueRefused({ reason: "That status isn’t in the workflow anymore." })
				if (change._tag === "Save" && change.team !== null && !(yield* Ref.get(settings)).teams.some((t) => t.id === change.team)) return yield* new IssueRefused({ reason: "That team doesn’t exist." })
				if (change._tag === "Save" && change.estimate !== null && !estimateOptions.some((o) => o.value === change.estimate)) return yield* new IssueRefused({ reason: "Pick an estimate from the list." })
				yield* Ref.set(workspace, { ...w, templates: result.templates })
			})),
			changeLabels: (change) => roundTrip(Effect.gen(function* () {
				const w = yield* Ref.get(workspace)
				const result = changeLabels(w.labels, change, yield* freshId(change._tag === "AddGroup" ? "group" : "label"))
				if ("problem" in result) return yield* new IssueRefused({ reason: result.problem })
				yield* Ref.set(workspace, { ...w, labels: result.set, templates: w.templates.map((t) => ({ ...t, labels: keepLabels(result.set, t.labels, t.labels) })) })
				// a removed label leaves every issue; a label moved into a single-select group leaves issues that hold one of it already
				if (change._tag !== "Remove" && change._tag !== "Move") return
				const all = yield* Ref.get(issues)
				for (const issue of all) {
					const held = Array.isArray(issue.values["labels"]) ? issue.values["labels"] : []
					const moved = change._tag === "Move" ? [...held.filter((l) => l !== change.label), ...held.filter((l) => l === change.label)] : held
					const next = keepLabels(result.set, held, moved)
					if (next.length !== held.length) yield* setValues(issue.id, { labels: next })
				}
			})),
			changeWorkflow: (change) => roundTrip(Effect.gen(function* () {
				const w = yield* Ref.get(workspace)
				const result = changeWorkflow(w.states, change, yield* freshId("state"))
				if ("problem" in result) return yield* new IssueRefused({ reason: result.problem })
				// templates that set the removed state set where its issues go
				const templates = change._tag !== "Remove" ? w.templates : w.templates.map((t) => (t.status === change.state ? { ...t, status: change.into } : t))
				yield* Ref.set(workspace, { ...w, states: result.states, templates })
				if (change._tag !== "Remove") return
				// what was in the removed state moves, as if each issue's status were changed by hand
				const at = yield* now
				const gone = stateOf(w.states, change.state)!
				const into = stateOf(result.states, change.into)!
				const moving = (yield* Ref.get(issues)).filter((i) => issueValues(i).status === gone.id)
				for (const issue of moving) {
					yield* setValues(issue.id, { status: into.id, ...statusSideEffects(issue, into.id, at, result.states) })
					yield* record(issue.id, { action: `moved it to ${into.name} when ${gone.name} was removed`, from: shown("status", gone.id, w), to: shown("status", into.id, { ...w, states: result.states }) })
				}
				// saved views that filtered by it filter by where its issues went
				const swap = (c: Condition): Condition => {
					if (c.key !== "status" || !Array.isArray(c.value) || !c.value.includes(gone.id)) return c
					return { ...c, value: [...new Set(c.value.map((v) => (v === gone.id ? into.id : v)))] }
				}
				yield* Ref.update(views, (all) => all.map((v) => ({ ...v, view: { ...v.view, filter: {
					...v.view.filter,
					conditions: v.view.filter.conditions.map(swap),
					...(v.view.filter.groups === undefined ? {} : { groups: v.view.filter.groups.map((g) => ({ ...g, conditions: g.conditions.map(swap) })) }),
				} } })))
			})),
		})
	}))
}

const choices: Readonly<Record<string, ReadonlyArray<{ readonly value: string; readonly label: string; readonly glyph?: ActivityValue["glyph"] }>>> = {
	priority: priorityOptions, labels: labelOptions, assignee: personOptions,
}

/** One field's value as the activity feed shows it: the choice's label and glyph, or the value. */
const shown = (key: string, value: Value, workspace?: Workspace): ActivityValue | null => {
	if (value === null || value === "" || (Array.isArray(value) && value.length === 0)) return null
	if (key === "cycle") return { label: cycleName(workspace?.cycles.find((c) => c.id === value) ?? { number: 0 }) }
	if (key === "project") return { label: workspace?.projects.find((p) => p.id === value)?.name ?? String(value) }
	if (key === "estimate") return { label: value === "1" ? "1 point" : `${String(value)} points` }
	const options = key === "status" ? stateOptions(workspace?.states ?? defaultStates) : key === "labels" ? labelChoices(workspace?.labels ?? defaultLabels) : (choices[key] ?? [])
	const labels = (Array.isArray(value) ? value : [String(value)]).map((v) => options.find((o) => o.value === v))
	const option = labels[0]
	if (!Array.isArray(value) && option !== undefined) return option.glyph === undefined ? { label: option.label } : { label: option.label, glyph: option.glyph }
	return { label: (Array.isArray(value) ? value : [String(value)]).map((v, i) => labels[i]?.label ?? v).join(", ") }
}

const keyLabels: Readonly<Record<string, string>> = {
	title: "title", status: "status", priority: "priority", estimate: "estimate", labels: "labels", cycle: "cycle", project: "project",
	milestone: "milestone", due: "due date", start: "start date", parent: "parent issue", blocks: "blocking issues", blockedBy: "blockers",
	duplicateOf: "duplicate", related: "related issues", team: "team", subscribers: "subscribers",
}

const changeEntry = (key: string, before: Value, after: Value, workspace: Workspace): Omit<ActivityEntry, "id" | "actor" | "at"> => {
	if (key === "assignee") return after === null ? { action: "removed the assignee", from: shown(key, before) } : { action: "assigned", to: shown(key, after) }
	if (key === "archivedAt") return { action: after === null ? "unarchived the issue" : "archived the issue" }
	// a relation names what was added or taken out, not the whole list before and after
	if ((relationKeys as ReadonlyArray<string>).includes(key)) {
		const list = (v: Value) => (Array.isArray(v) ? v : typeof v === "string" ? [v] : [])
		const gone = list(before).filter((x) => !list(after).includes(x))
		const added = list(after).filter((x) => !list(before).includes(x))
		const label = keyLabels[key] ?? key
		if (after === null && gone.length > 0) return { action: key === "parent" ? `removed the parent issue ${gone[0]}` : `unmarked it as a duplicate of ${gone[0]}` }
		if (added.length === 0 && gone.length > 0) return { action: `removed ${gone.join(", ")} from the ${label}` }
		if (gone.length === 0 && added.length > 0) return { action: `added ${added.join(", ")} to the ${label}` }
	}
	return { action: `changed the ${keyLabels[key] ?? key}`, from: shown(key, before, workspace), to: shown(key, after, workspace) }
}

/** The implementation the app runs. Swap in your backend's Layer here. */
export const IssuesLive = Issues.sample
