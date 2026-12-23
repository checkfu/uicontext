import { Context, Duration, Effect, Fiber, Layer, Redacted, Stream, SubscriptionRef } from "effect"
import { checksSummary } from "../../../domain/Checks.ts"
import { changeCount, type DiffSide, textFingerprint } from "../../../domain/Diff.ts"
import { actionsProblem, draftOfAction, liveRun, type RepoAction, type Run, RUN_TABS } from "../domain/Run.ts"
import type { Checkpoint } from "../../../domain/Checkpoint.ts"
import type { ToolCall } from "../../../domain/ToolCall.ts"
import { type BackgroundTask, endTasks } from "../../../domain/BackgroundTask.ts"
import { arrange, type Arrangement, type ArrangementChange, emptyArrangement } from "../../../domain/Arrangement.ts"
import { read, roundTrip, sampleFixture, sampleHuge, SampleLatency, sampleTime, type Unreachable } from "../../shared/sample.ts"
import {
	AI_REVIEWER, type Attachment, type HostRepo, type Budget, changedFiles, CHOSEN_STATUSES, type Chat, chatsOf, EDITED_MARK, chatRunning, harnesses, lockOf, planWaiting, type Effort, type Gate, MAIN_CHAT, me, type Mode, type Model, models, type PullRequest, type PullRequestLink, pullRequestUrl, ISSUES_APP, NO_TRACKER, type TrackerIssue, type Relay, type Repo, running, sampleBudget, type Turn, type Workspace, type WorkspaceFile,
	withLock, WorkspaceNotFound, WorkspaceRefused,
	settingAsked,
	type TurnSetting,
} from "../domain/Workspace.ts"
import type { ChangePolicy } from "../../../domain/ChangePolicy.ts"
import { runScript } from "./runs.ts"
import { aiReviewOf, answerFor, sampleIssues, sampleRoutines, squashMessageFor, branchFor, configMerged, configResolved, newChecks, prefsAfter, prefsText, previewOf, pullRequestBody, replyTo, hostRepos as sampleHostRepos, repos as sampleRepos, sampleArrangement, sampleSettings, segmentedText, servedPreview, seedWorkspaces, settingsAfter, settingsBefore, tableFixed, taskEdit, textOf, titleFor, treeOf } from "./seed.ts"
import { worstRepos, worstRoutines, worstWorkspaces } from "./worst.ts"
import { hugeWorkspaces, streamHuge } from "./huge.ts"
import { sampleClock } from "../../shared/clock.ts"
import { type SharedWorkspace, sharedOf } from "../domain/Share.ts"
import { type CatchUp, writeCatchUp } from "../domain/CatchUp.ts"
import { type Artifact, type ArtifactAct, commentProblem, latestOf, looksSecret, publishProblem, revisedPage } from "../domain/Artifact.ts"
import { afterRun, draftProblem, eventNote, eventWords, type HostEvent, mayChange, mayStop, type Routine, type RoutineAct, type RoutineDraft, type RoutineRun, runningOf, type RunCause, takes, triggerOf } from "../domain/Routine.ts"
import { nextCron } from "../../../domain/Cron.ts"
import { type AccessChange, accessProblem, applyAccess } from "../domain/Access.ts"
import { alertsProblem } from "../domain/Usage.ts"
import { ACTIONS_ADMIN_ONLY, type Connection, decide, DEFAULTS_ADMIN_ONLY, holdProblem, type Permission, PERMISSIONS_ADMIN_ONLY, ruleProblem, editsActions, grantProblem, promptNameProblem, type RepoSettings, type SavedPrompt, type StudioSettings, withPrompts } from "../domain/Settings.ts"
import { type AgentChoice, choiceProblem, hasFast, withDefault } from "../../../domain/AgentDefault.ts"

// Every read and write the agent studio makes goes through this service: your runner (worktrees on
// this computer, cloud sandboxes, a hosted agent API) and your code host behind one interface.
// Workspaces are live: `list` and `watch` stream every change, so rows, turns and panes move as the
// agents work. To use your backend, implement `Workspaces` and provide its Layer as `WorkspacesBackend`.

export interface NewWorkspace {
	readonly repo: string
	readonly base: string
	readonly task: string
	readonly model: Model
	readonly effort: Effort
	readonly mode: Mode
	/** the agent to run, from `harnesses`; the first when left out. It can't change after the first turn. */
	readonly harness?: string | undefined
	/** work on this existing branch of the repository, not a new one (picked in the branch search) */
	readonly branch?: string | undefined
	/** open the pull request this workspace makes as a draft; the runner remembers it for `createPullRequest` */
	readonly draft?: boolean | undefined
	/** run the model in its fast mode, where it has one */
	readonly fast?: boolean | undefined
}

/** A branch the New workspace search lists. */
export interface BranchChoice {
	readonly name: string
	/** the repository's default branch: a workspace works on a branch of its own, started from it */
	readonly default: boolean
	/** the live workspace that already holds the branch */
	readonly workspace: string | null
	/** the open pull request from the branch, if any */
	readonly pullRequest: number | null
}

/** The branches whose name holds the query (all when empty), at most as many as the runner caps. */
export interface BranchSearch {
	readonly branches: ReadonlyArray<BranchChoice>
	readonly truncated: boolean
}

/** A slash command the composer offers: a saved prompt, or one the runner handles itself. */
export interface SlashCommand {
	/** typed after the slash: "review" */
	readonly name: string
	readonly description?: string | undefined
}

/** A message to an agent. */
export interface SendInput {
	readonly id: string
	readonly text: string
	readonly mode: Mode
	readonly model: Model
	readonly effort: Effort
	/** the chat it goes to; the workspace's first (`MAIN_CHAT`) when left out */
	readonly chat?: string | undefined
	/** files the person attached, as `upload` returned them */
	readonly attachments?: ReadonlyArray<Attachment> | undefined
	/** repository paths the message names with "@" */
	readonly mentions?: ReadonlyArray<string> | undefined
}

/** The worktree's paths. `truncated` when the runner could list only some (a code host caps big trees). */
export interface FileList {
	readonly paths: ReadonlyArray<string>
	readonly truncated: boolean
}

export interface WorkspacesShape {
	readonly repos: Effect.Effect<ReadonlyArray<Repo>, Unreachable>
	/** the code host's repositories, each marked connected or not */
	readonly hostRepos?: Effect.Effect<ReadonlyArray<HostRepo>, Unreachable>
	/** connects a host repository, so workspaces can start in it */
	readonly connectRepo?: (name: string) => Effect.Effect<Repo, WorkspaceRefused>
	/** every workspace, newest first, and again after each change */
	readonly list: Stream.Stream<ReadonlyArray<Workspace>, Unreachable>
	readonly watch: (id: string) => Stream.Stream<Workspace, WorkspaceNotFound | Unreachable>
	/** makes a worktree on a new branch, runs the repository's setup, then starts the agent */
	readonly create: (input: NewWorkspace) => Effect.Effect<Workspace, WorkspaceRefused>
	/** a message to the agent: a new turn, or queued while it works */
	readonly send: (input: SendInput) => Effect.Effect<Workspace, WorkspaceRefused | WorkspaceNotFound>
	readonly stop: (id: string) => Effect.Effect<Workspace, WorkspaceRefused | WorkspaceNotFound>
	readonly answerGate: (input: { readonly id: string; readonly approve: boolean }) => Effect.Effect<Workspace, WorkspaceRefused | WorkspaceNotFound>
	/** marks a changed file viewed as it reads now, or takes the mark off; reading is open to all, so a locked workspace takes it too */
	readonly markViewed?: (input: { readonly id: string; readonly path: string; readonly viewed: boolean }) => Effect.Effect<Workspace, WorkspaceRefused | WorkspaceNotFound>
	readonly addComment: (input: { readonly id: string; readonly path: string; readonly side: DiffSide; readonly line: number; readonly body: string }) => Effect.Effect<Workspace, WorkspaceRefused | WorkspaceNotFound>
	readonly deleteComment: (input: { readonly id: string; readonly comment: string }) => Effect.Effect<Workspace, WorkspaceNotFound>
	/** sends every draft comment to the agent as one review: it answers each and changes the code */
	readonly sendReview: (id: string) => Effect.Effect<Workspace, WorkspaceRefused | WorkspaceNotFound>
	/** pushes the branch and opens a pull request; its checks start */
	readonly createPullRequest: (id: string) => Effect.Effect<Workspace, WorkspaceRefused | WorkspaceNotFound>
	/** the repository's actions (dev, test, lint) and which one Run runs when none is picked */
	readonly actionsFor?: (id: string) => Effect.Effect<{ readonly actions: ReadonlyArray<RepoAction>; readonly fallback?: string }, Unreachable>
	/** runs a repository action in a terminal tab; a tab still running something refuses */
	readonly runAction?: (input: { readonly id: string; readonly tab: number; readonly action: string }) => Effect.Effect<Workspace, WorkspaceRefused | WorkspaceNotFound>
	/** stops what a terminal tab is running */
	readonly stopRun?: (input: { readonly id: string; readonly tab: number }) => Effect.Effect<Workspace, WorkspaceRefused | WorkspaceNotFound>
	readonly rerunCheck: (input: { readonly id: string; readonly check: string }) => Effect.Effect<Workspace, WorkspaceRefused | WorkspaceNotFound>
	/** asks the agent to fix the failing checks */
	readonly fixChecks: (id: string) => Effect.Effect<Workspace, WorkspaceRefused | WorkspaceNotFound>
	readonly setAutoFix: (input: { readonly id: string; readonly on: boolean }) => Effect.Effect<Workspace, WorkspaceRefused | WorkspaceNotFound>
	readonly setAutoMerge: (input: { readonly id: string; readonly on: boolean }) => Effect.Effect<Workspace, WorkspaceRefused | WorkspaceNotFound>
	readonly merge: (id: string) => Effect.Effect<Workspace, WorkspaceRefused | WorkspaceNotFound>
	/** brings the base's new commits into the branch; the agent resolves any conflicts */
	readonly updateBranch: (id: string) => Effect.Effect<Workspace, WorkspaceRefused | WorkspaceNotFound>
	readonly archive: (input: { readonly id: string; readonly archived: boolean }) => Effect.Effect<Workspace, WorkspaceRefused | WorkspaceNotFound>
	readonly markRead: (id: string) => Effect.Effect<void>

	// Optional: each one the runner leaves out hides its control, so a backend adds them one at a time.

	/**
	 * Continues an archived workspace as a new one on its branch, and answers that new workspace; the
	 * archived one stays as it ended, readable, and links to it. Left out, an archived workspace shows no Reopen.
	 */
	/** where each linked pull request stands now, for the chips under a message; a link it can't read is left out */
	readonly pullRequestStatuses?: (urls: ReadonlyArray<string>) => Effect.Effect<ReadonlyArray<PullRequestLink>, Unreachable>
	readonly reopen?: (id: string) => Effect.Effect<Workspace, WorkspaceRefused | WorkspaceNotFound>

	/** opens another chat in the workspace's worktree, appended to `chats`; "ask" for one that only reads */
	/** with `from`, the new chat starts with that chat's turns up to and including `turn`: a branch */
	readonly openChat?: (input: { readonly id: string; readonly mode?: Mode | undefined; readonly from?: { readonly chat: string; readonly turn: string } | undefined }) => Effect.Effect<Workspace, WorkspaceRefused | WorkspaceNotFound>
	/** closes a chat other than the first, stopping its agent */
	readonly closeChat?: (input: { readonly id: string; readonly chat: string }) => Effect.Effect<Workspace, WorkspaceRefused | WorkspaceNotFound>
	/** takes back a message waiting in a chat's queue, before the agent reads it */
	readonly unqueue?: (input: { readonly id: string; readonly chat?: string | undefined; readonly text: string }) => Effect.Effect<Workspace, WorkspaceRefused | WorkspaceNotFound>
	/** stops one chat's agent; `stop` stops the first chat's */
	readonly stopChat?: (input: { readonly id: string; readonly chat: string }) => Effect.Effect<Workspace, WorkspaceRefused | WorkspaceNotFound>
	/** every path in the worktree, for "@" and the Files pane */
	readonly listFiles?: (id: string) => Effect.Effect<FileList, WorkspaceNotFound>
	/** a file's text in the worktree */
	readonly readFile?: (input: { readonly id: string; readonly path: string }) => Effect.Effect<string, WorkspaceRefused | WorkspaceNotFound>
	/** keeps a file the person attached, for a message to name in `attachments` */
	/**
	 * saves the person's edit of a file as one commit on the branch; `base` is the fingerprint of the text they started
	 * from (domain/Diff `textFingerprint`), and the save is refused when the file moved on meanwhile or the agent is working
	 */
	readonly saveFile?: (input: { readonly id: string; readonly path: string; readonly text: string; readonly base: string }) => Effect.Effect<Workspace, WorkspaceRefused | WorkspaceNotFound>
	readonly upload?: (input: { readonly id: string; readonly file: File }) => Effect.Effect<Attachment, WorkspaceRefused | WorkspaceNotFound>
	/** changes the open pull request's title and description */
	readonly editPullRequest?: (input: { readonly id: string; readonly title: string; readonly body: string }) => Effect.Effect<Workspace, WorkspaceRefused | WorkspaceNotFound>
	/** moves the open pull request onto another base branch; the host answers on its own time, and `pullRequest.movingTo` says it's asking */
	readonly changeBase?: (input: { readonly id: string; readonly base: string }) => Effect.Effect<Workspace, WorkspaceRefused | WorkspaceNotFound>
	/** the squash commit message in the person's own words: it wins over the agent's, which never replaces it */
	readonly editCommitMessage?: (input: { readonly id: string; readonly message: string }) => Effect.Effect<Workspace, WorkspaceRefused | WorkspaceNotFound>
	/** an AI reviews the change: `aiReview` runs, then its comments land as drafts by `AI_REVIEWER` */
	readonly reviewWithAi?: (id: string) => Effect.Effect<Workspace, WorkspaceRefused | WorkspaceNotFound>
	/** names the workspace: `title` shows in the list and on its header */
	readonly renameWorkspace?: (input: { readonly id: string; readonly title: string }) => Effect.Effect<Workspace, WorkspaceRefused | WorkspaceNotFound>
	/** holds this workspace's agent to a mode tighter than its repository's; the repository's own mode lets it go */
	readonly hold?: (input: { readonly id: string; readonly permission: Permission }) => Effect.Effect<Workspace, WorkspaceRefused | WorkspaceNotFound>
	/** a chat beside the first gets a name of its own */
	readonly renameChat?: (input: { readonly id: string; readonly chat: string; readonly title: string }) => Effect.Effect<Workspace, WorkspaceRefused | WorkspaceNotFound>
	/** the person's thumb on a finished turn in any chat; "none" takes it back */
	readonly rate?: (input: { readonly id: string; readonly turn: string; readonly rating: "up" | "down" | "none" }) => Effect.Effect<Workspace, WorkspaceRefused | WorkspaceNotFound>
	/**
	 * "Catch me up": an agent reads the chat's finished turns after the first `since` and writes a short
	 * account; left out, the button isn't offered
	 */
	readonly catchUp?: (input: { readonly id: string; readonly chat: string; readonly since: number }) => Effect.Effect<CatchUp, WorkspaceRefused | WorkspaceNotFound>
	/** what the agents may spend, for the usage page's meter; null, or left out, for no budget */
	readonly budget?: Effect.Effect<Budget | null> | undefined
	/** sets the shares of the budget at which owners hear about spend; absent when the runner sends no alerts */
	readonly setBudgetAlerts?: (alerts: ReadonlyArray<number>) => Effect.Effect<Budget, WorkspaceRefused>
	/** where a person connects a repository; with none connected, the studio links here */
	readonly connectHref?: string | undefined
	/** searches a repository's branches as the person types in New workspace; without it the branch is a plain select */
	/** the connected issue tracker's open issues; null while it isn't connected */
	readonly listIssues?: () => Effect.Effect<ReadonlyArray<TrackerIssue> | null, Unreachable>
	/** link the pull request to an issue, or (null) unlink it */
	readonly linkIssue?: (input: { readonly id: string; readonly key: string | null }) => Effect.Effect<Workspace, WorkspaceRefused | WorkspaceNotFound>
	/** write an issue from the pull request in the tracker, and link it */
	readonly writeIssue?: (id: string) => Effect.Effect<Workspace, WorkspaceRefused | WorkspaceNotFound>
	readonly searchBranches?: (input: { readonly repo: string; readonly query: string }) => Effect.Effect<BranchSearch, Unreachable>
	/** the slash commands a repository's composer offers: its saved prompts and the runner's own */
	readonly commands?: (repo: string) => Effect.Effect<ReadonlyArray<SlashCommand>, Unreachable>
	/** answers the plan a Plan turn proposed: approve, and the agent carries it out; or a note, and it plans again */
	readonly answerPlan?: (input: { readonly id: string; readonly approve: boolean; readonly note?: string | undefined }) => Effect.Effect<Workspace, WorkspaceRefused | WorkspaceNotFound>
	/** puts the worktree back to one of `checkpoints`; later ones stay, so a restore can be undone */
	readonly restoreCheckpoint?: (input: { readonly id: string; readonly checkpoint: string }) => Effect.Effect<Workspace, WorkspaceRefused | WorkspaceNotFound>
	/** starts a new workspace, on a new branch, with the files of one of `checkpoints`; answers with the new workspace */
	readonly forkWorkspace?: (input: { readonly id: string; readonly checkpoint: string }) => Effect.Effect<Workspace, WorkspaceRefused | WorkspaceNotFound>
	/** the studio's settings: each repository's setup, environment and spend, saved prompts, connected apps; Settings shows when given */
	readonly settings?: Effect.Effect<StudioSettings, Unreachable> | undefined
	/** saves one repository's settings; new worktrees start with them */
	readonly saveRepoSettings?: (input: RepoSettings) => Effect.Effect<StudioSettings, WorkspaceRefused>
	/** sets the agent new workspaces start with, yours or a repository's (owners and admins only), or clears it with `choice: null` */
	readonly saveDefaultAgent?: (input: { readonly scope: "person" | "repo"; readonly repo?: string | undefined; readonly choice: AgentChoice | null }) => Effect.Effect<StudioSettings, WorkspaceRefused>
	/** replaces the saved prompts; each is a slash command in every composer */
	readonly savePrompts?: (prompts: ReadonlyArray<SavedPrompt>) => Effect.Effect<StudioSettings, WorkspaceRefused>
	/**
	 * connects an app or tool server (or reconnects one that failed or expired), or disconnects it;
	 * `repos` sets which repositories' agents may use it, null for every one. Left out, `connected`
	 * keeps the app as it stands, so changing where it's used doesn't reconnect it.
	 */
	readonly setConnection?: (input: { readonly id: string; readonly connected?: boolean | undefined; readonly repos?: ReadonlyArray<string> | null | undefined }) => Effect.Effect<StudioSettings, WorkspaceRefused>
	/** invites someone to a repository, changes a person's role there, removes them, or resends or revokes an invitation; owners and admins only */
	readonly changeAccess?: (input: { readonly repo: string; readonly change: AccessChange }) => Effect.Effect<StudioSettings, WorkspaceRefused>
	/** makes a grant for an outside AI tool; the token comes back this once and is never shown again */
	readonly issueGrant?: (input: { readonly name: string; readonly scope: "read" | "drive"; readonly repo: string; readonly days: number }) => Effect.Effect<{ readonly settings: StudioSettings; readonly token: Redacted.Redacted<string> }, WorkspaceRefused>
	/** ends a grant for good: its token stops working */
	readonly revokeGrant?: (id: string) => Effect.Effect<StudioSettings, WorkspaceRefused>
	/** says who may change your workspace besides you: "owner" or "anyone"; only its owner sets it */
	readonly setPolicy?: (input: { readonly id: string; readonly policy: ChangePolicy }) => Effect.Effect<Workspace, WorkspaceRefused | WorkspaceNotFound>
	/** shares the workspace by a read-only link, or turns the link off; a new link is a new token */
	readonly shareWorkspace?: (input: { readonly id: string; readonly on: boolean }) => Effect.Effect<Workspace, WorkspaceRefused | WorkspaceNotFound>
	/** what a shared link shows: the chats and the change, no tool output; not found once the link is off */
	readonly sharedWorkspace?: (token: string) => Effect.Effect<SharedWorkspace, WorkspaceNotFound>
	/**
	 * Publishes a page the agent made as a read-only link at its latest version, moves the link to the latest,
	 * ends the link for good, or comments on a version: the comment reaches the workspace's agent once, as data,
	 * and the agent revises the page. Publishing is for people who can change the workspace; anyone comments.
	 */
	readonly artifact?: (input: { readonly id: string; readonly name: string; readonly act: ArtifactAct }) => Effect.Effect<Workspace, WorkspaceRefused | WorkspaceNotFound>
	/** how this person arranged their own sidebar: pins, sections, chosen statuses; nobody else sees it */
	readonly arrangement?: Stream.Stream<Arrangement, Unreachable> | undefined
	/** one change to it; the sidebar shows Pin, sections and Status when the runner keeps one */
	readonly arrange?: (change: ArrangementChange) => Effect.Effect<Arrangement, WorkspaceRefused>
	/** the runner opens pull requests as drafts when `NewWorkspace.draft` says so; New workspace shows the toggle */
	readonly draftPullRequests?: boolean | undefined
	/** every routine on the repositories this person can read, and again after each change; Routines shows when given */
	readonly routines?: Stream.Stream<ReadonlyArray<Routine>, Unreachable> | undefined
	/** makes a routine (draft `id` ""), or changes one: only its owner, while they can change the repository */
	readonly saveRoutine?: (draft: RoutineDraft) => Effect.Effect<Routine, WorkspaceRefused>
	/**
	 * Runs a routine now, turns it on or off, or deletes it. Its owner runs it and turns it on; its owner or the
	 * repository's admin turns it off or deletes it. A run starts a workspace as the owner, or is refused in words.
	 */
	readonly actOnRoutine?: (input: { readonly id: string; readonly act: RoutineAct }) => Effect.Effect<void, WorkspaceRefused>
}

/** Which sample the in-memory runner starts from; tests provide `Layer.succeed(WorkspacesFixture, "worst")`. */
export const WorkspacesFixture: Context.Reference<"sample" | "worst" | "empty" | "no-repos" | "huge"> = Context.Reference<"sample" | "worst" | "empty" | "no-repos" | "huge">("agent-studio/WorkspacesFixture", {
	defaultValue: () => "sample",
})

/** Where the sample's "Connect a repository" button links; none by default, so the empty studio only explains. */
export const SampleConnectHref: Context.Reference<string | undefined> = Context.Reference<string | undefined>("agent-studio/SampleConnectHref", {
	defaultValue: () => undefined,
})

export class Workspaces extends Context.Service<Workspaces, WorkspacesShape>()("agent-studio/Workspaces") {
	/**
	 * An in-memory runner with six sample workspaces across two repositories. It pretends to work:
	 * each tool call takes a moment, edits land in the worktree, the terminal fills, and checks run
	 * one after another. Its pace follows the sample latency, so tests with none finish at once.
	 * `WorkspacesFixture`, or in development `?fixture=worst`, `?fixture=empty` or `?fixture=no-repos`
	 * in the page's URL, starts from the stress case, an empty studio, or one with no repository yet.
	 */
	static readonly sample = Layer.effect(Workspaces, Effect.gen(function* () {
		const t = yield* sampleTime
		const fixture = sampleHuge() ? "huge" : sampleFixture() ?? (yield* Effect.service(WorkspacesFixture))
		// connecting a host repository adds to this
		let repos: ReadonlyArray<Repo> = fixture === "worst" ? worstRepos : fixture === "no-repos" ? [] : sampleRepos
		// each workspace's files after each turn of its first chat, by checkpoint id
		const snapshots = new Map<string, Map<string, ReadonlyArray<WorkspaceFile>>>()
		const keep = (id: string, checkpoint: string, files: ReadonlyArray<WorkspaceFile>) => {
			const kept = snapshots.get(id) ?? new Map<string, ReadonlyArray<WorkspaceFile>>()
			kept.set(checkpoint, files)
			snapshots.set(id, kept)
		}
		/** A seeded workspace's checkpoints: the start, then one per finished turn, from the files each turn edited. */
		const withCheckpoints = (w: Workspace): Workspace => {
			if (w.checkpoints !== undefined) return w
			const start = `${w.id}-cp0`
			keep(w.id, start, w.files.flatMap((f) => (f.before === null ? [] : [{ ...f, after: f.before }])))
			const checkpoints: Array<Checkpoint> = [{ id: start, turn: 0, files: 0, at: w.createdAt }]
			const edited = new Set<string>()
			w.turns.forEach((turn, i) => {
				for (const item of turn.items) if (item._tag === "Tools") for (const call of item.calls) if (call.kind === "edit" || call.kind === "create") edited.add(call.target)
				if (turn.state === "running") return
				const last = i === w.turns.length - 1 || w.turns.at(-1)?.state === "running" && i === w.turns.length - 2
				const files = last ? w.files : w.files.flatMap((f) => (edited.has(f.path) ? [f] : f.before === null ? [] : [{ ...f, after: f.before }]))
				const id = `${w.id}-cp${i + 1}`
				keep(w.id, id, files)
				checkpoints.push({ id, turn: i + 1, prompt: turn.prompt, files: files.filter((f) => f.before !== f.after).length, ...(turn.endedAt === null ? {} : { at: turn.endedAt }) })
			})
			return { ...w, checkpoints, checkpoint: checkpoints.at(-1)!.id }
		}
		const ref = yield* SubscriptionRef.make<ReadonlyArray<Workspace>>((fixture === "worst" ? worstWorkspaces(t) : fixture === "huge" ? hugeWorkspaces(t) : fixture === "empty" || fixture === "no-repos" ? [] : seedWorkspaces(t)).map(withCheckpoints))
		const scope = yield* Effect.scope
		// in the browser, the size case streams too; tests that ask for it get it still
		if (sampleHuge()) yield* Effect.forkIn(streamHuge(ref), scope)
		const latency = yield* Effect.service(SampleLatency)
		const connectHref = yield* Effect.service(SampleConnectHref)
		const counter = { workspace: 1, pr: 513, item: 1, chat: 2 }
		const working = new Map<string, Fiber.Fiber<void>>()
		const afterGate = new Map<string, ReadonlyArray<Step>>()
		// the workspaces whose gate the repository's permissions raised, so a yes runs the call as written
		const permissionGate = new Set<string>()
		const now = Effect.map(sampleClock, (ms) => new Date(ms).toISOString())
		const wait = (ms: number) => (latency > 0 ? Effect.sleep(Duration.millis(Math.min(Math.max(ms * 0.55, 320), 1600) * (latency / 160))) : Effect.void)
		const nextId = (prefix: string) => `${prefix}-${counter.item++}`

		const find = (id: string) => Effect.flatMap(SubscriptionRef.get(ref), (all) => {
			const w = all.find((x) => x.id === id)
			return w === undefined ? Effect.fail(new WorkspaceNotFound({ id })) : Effect.succeed(w)
		})
		const change = Effect.fnUntraced(function* (id: string, f: (w: Workspace, at: string) => Workspace) {
			const at = yield* now
			yield* SubscriptionRef.update(ref, (all) => all.map((w) => (w.id === id ? { ...f(w, at), updatedAt: at } : w)))
			return yield* find(id)
		})
		// a chat's turns and queue: the first chat is the workspace's own, the rest live in `chats`
		const chatIn = (w: Workspace, chat: string): Chat | undefined =>
			chat === MAIN_CHAT ? { id: MAIN_CHAT, title: "Chat", turns: w.turns, queued: w.queued } : w.chats?.find((c) => c.id === chat)
		const withChat = (w: Workspace, chat: string, f: (c: Chat) => Chat): Workspace => {
			if (chat === MAIN_CHAT) {
				const next = f({ id: MAIN_CHAT, title: "Chat", turns: w.turns, queued: w.queued })
				return { ...w, turns: next.turns, queued: next.queued }
			}
			return { ...w, chats: (w.chats ?? []).map((c) => (c.id === chat ? f(c) : c)) }
		}
		const lastTurn = (w: Workspace, f: (turn: Turn) => Turn, chat: string = MAIN_CHAT): Workspace => withChat(w, chat, (c) => {
			const turn = c.turns.at(-1)
			return turn === undefined ? c : { ...c, turns: [...c.turns.slice(0, -1), f(turn)] }
		})
		/** the key a chat's running work is kept under */
		const workKey = (id: string, chat: string) => (chat === MAIN_CHAT ? id : `${id}#${chat}`)
		const price = (model: Model) => models.find((m) => m.id === model)?.price ?? { input: 3, output: 15 }
		const spend = (turn: Turn, tokens: number): Turn => {
			const p = price(turn.model)
			return { ...turn, tokens: turn.tokens + tokens, cost: turn.cost + (tokens * (p.input * 0.8 + p.output * 0.2)) / 1_000_000 }
		}
		const background = (id: string, effect: Effect.Effect<void, unknown>) =>
			Effect.flatMap(Effect.forkIn(Effect.ignore(effect), scope), (fiber) => Effect.sync(() => {
				working.set(id, fiber)
			}))

		// ---------------------------------------------------------------- the agent's steps

		type Step =
			| { readonly _tag: "Say"; readonly body: string }
			| { readonly _tag: "Call"; readonly call: Omit<ToolCall, "id" | "status" | "duration">; readonly ms: number; readonly apply?: (w: Workspace, at: string) => Workspace }
			| { readonly _tag: "Gate"; readonly gate: Gate; readonly call: Omit<ToolCall, "id" | "status" | "duration">; readonly then: ReadonlyArray<Step> }
			| { readonly _tag: "Do"; readonly apply: (w: Workspace, at: string) => Workspace }
			/** the agent rewrites its plan: the items before `now` are done, `now` is under way */
			| { readonly _tag: "Plan"; readonly texts: ReadonlyArray<string>; readonly now: number }
			/** the agent leaves a command or a subagent running beside the turn */
			| { readonly _tag: "StartTask"; readonly task: Pick<BackgroundTask, "id" | "kind" | "title" | "output"> }
			/** a task the turn started ends, with the last of what it printed and, for a subagent, its calls */
			| { readonly _tag: "EndTask"; readonly id: string; readonly state: "finished" | "failed"; readonly output: string; readonly calls?: ReadonlyArray<ToolCall> }

		const say = (body: string): Step => ({ _tag: "Say", body })
		const doCall = (call: Extract<Step, { _tag: "Call" }>["call"], ms: number, apply?: (w: Workspace, at: string) => Workspace): Step => ({ _tag: "Call", call, ms, ...(apply === undefined ? {} : { apply }) })
		const cwd = (w: Workspace) => `~/${w.repo}`
		const terminal = (command: string, text: string, exitCode = 0) => (w: Workspace): Workspace => ({
			...w, terminal: [...w.terminal, { id: nextId("term"), cwd: cwd(w), command, exitCode, output: [{ text, ...(exitCode === 0 ? {} : { error: true }) }] }],
		})
		const withPage = (w: Workspace, name: string, f: (a: Artifact) => Artifact): Workspace => ({ ...w, artifacts: (w.artifacts ?? []).map((a) => (a.name === name ? f(a) : a)) })
		const writeFile = (path: string, before: string | null, after: string) => (w: Workspace): Workspace => {
			const known = w.files.find((f) => f.path === path)
			return known === undefined
				? { ...w, files: [...w.files, { path, before, after }] }
				: { ...w, files: w.files.map((f) => (f.path === path ? { ...f, after } : f)) }
		}

		/** Adds a tool call to the turn: running, then done after `ms`, with its effect on the worktree. */
		const play = (id: string, steps: ReadonlyArray<Step>, chat: string = MAIN_CHAT): Effect.Effect<void, WorkspaceNotFound> => Effect.gen(function* () {
			for (const [index, step] of steps.entries()) {
				// the repository's permissions say whether a call runs alone, waits for a yes, or doesn't run
				if (step._tag === "Call") {
					const w = yield* find(id)
					const { verdict, why } = decide((yield* SubscriptionRef.get(settingsRef)).repos.find((r) => r.repo === w.repo), step.call, w.permission)
					if (verdict === "deny") {
						yield* change(id, (x) => lastTurn(x, (turn) => {
							const call = { ...step.call, id: nextId("call"), status: "refused" as const, output: why }
							const last = turn.items.at(-1)
							return { ...turn, items: last?._tag === "Tools" ? [...turn.items.slice(0, -1), { ...last, calls: [...last.calls, call] }] : [...turn.items, { _tag: "Tools" as const, id: nextId("tools"), calls: [call] }] }
						}, chat))
						continue
					}
					if (verdict === "ask") {
						const gate = { id: nextId("gate"), title: step.call.kind === "run" ? "Run this command?" : step.call.kind === "delete" ? "Delete this file?" : step.call.kind === "fetch" ? "Reach this address?" : "Make this change?", command: step.call.target, reason: why }
						permissionGate.add(id)
						const settle: Step = {
							_tag: "Do",
							apply: (x, at) => {
								const done = lastTurn(x, (turn) => ({ ...turn, items: turn.items.map((item) => item._tag !== "Tools" ? item : { ...item, calls: item.calls.map((c) => (c.status === "running" ? { ...c, status: "succeeded" as const, duration: step.ms } : c)) }) }), chat)
								return step.apply === undefined ? done : step.apply(done, at)
							},
						}
						yield* play(id, [{ _tag: "Gate", gate, call: step.call, then: [settle, ...steps.slice(index + 1)] }], chat)
						return
					}
				}
				switch (step._tag) {
					case "Say": {
						yield* wait(700)
						yield* change(id, (w) => lastTurn(w, (turn) => spend({ ...turn, items: [...turn.items, { _tag: "Text", id: nextId("text"), body: step.body }] }, 420 + step.body.length * 3), chat))
						break
					}
					case "Do": {
						yield* change(id, step.apply)
						break
					}
					case "Plan": {
						yield* change(id, (w) => lastTurn(w, (turn) => ({
							...turn,
							todos: step.texts.map((text, i) => ({ text, status: i < step.now ? "done" as const : i === step.now ? "active" as const : "pending" as const })),
						}), chat))
						break
					}
					case "StartTask": {
						yield* change(id, (w, at) => lastTurn(w, (turn) => ({ ...turn, tasks: [...(turn.tasks ?? []), { ...step.task, state: "running", startedAt: at, endedAt: null }] }), chat))
						break
					}
					case "EndTask": {
						yield* change(id, (w, at) => lastTurn(w, (turn) => ({
							...turn,
							tasks: (turn.tasks ?? []).map((t) => t.id !== step.id || t.state !== "running" ? t
								: { ...t, state: step.state, endedAt: at, output: step.output, ...(step.calls === undefined ? {} : { calls: step.calls }) }),
						}), chat))
						break
					}
					case "Call":
					case "Gate": {
						const callId = nextId("call")
						const status = step._tag === "Gate" ? "waiting" as const : "running" as const
						yield* change(id, (w) => lastTurn(w, (turn) => {
							const call = { ...step.call, id: callId, status }
							const last = turn.items.at(-1)
							const items = last?._tag === "Tools"
								? [...turn.items.slice(0, -1), { ...last, calls: [...last.calls, call] }]
								: [...turn.items, { _tag: "Tools" as const, id: nextId("tools"), calls: [call] }]
							return { ...turn, items }
						}, chat))
						if (step._tag === "Gate") {
							afterGate.set(id, step.then)
							yield* change(id, (w) => ({ ...w, gate: step.gate, unread: true }))
							return
						}
						const started = yield* sampleClock
						yield* wait(step.ms)
						const took = latency > 0 ? (yield* sampleClock) - started : step.ms
						yield* change(id, (w, at) => {
							const settled = lastTurn(w, (turn) => spend({
								...turn,
								items: turn.items.map((item) => item._tag !== "Tools" ? item : {
									...item, calls: item.calls.map((c) => (c.id === callId ? { ...c, status: "succeeded" as const, duration: Math.max(took, step.ms) } : c)),
								}),
							}, 900 + Math.round(step.ms / 3)), chat)
							return step.apply === undefined ? settled : step.apply(settled, at)
						})
						break
					}
				}
			}
			yield* finishTurn(id, chat)
		})

		/** The first chat's turn ended: its worktree is a checkpoint, and the files are at it. */
		const checkpointed = (w: Workspace, at: string): Workspace => {
			const turn = w.turns.length
			const id = `${w.id}-cp${turn}`
			keep(w.id, id, w.files)
			const checkpoint: Checkpoint = { id, turn, prompt: w.turns.at(-1)?.prompt ?? "", files: changedFiles(w).length, at }
			return { ...w, checkpoints: [...(w.checkpoints ?? []).filter((c) => c.id !== id), checkpoint], checkpoint: id, dirty: false }
		}

		/** The turn is over: say so, and start the next queued message. */
		const finishTurn = (id: string, chat: string = MAIN_CHAT): Effect.Effect<void, WorkspaceNotFound> => Effect.gen(function* () {
			const w = yield* change(id, (w, at) => {
				const ended = lastTurn({ ...w, unread: true }, (turn) => ({
					...turn, state: turn.state === "running" ? "done" : turn.state, endedAt: turn.endedAt ?? at,
					// once the turn ends, nothing it started runs
					...(turn.tasks === undefined ? {} : { tasks: endTasks(turn.tasks, "finished", at) }),
				}), chat)
				return chat === MAIN_CHAT ? checkpointed(ended, at) : ended
			})
			working.delete(workKey(id, chat))
			const c = chatIn(w, chat)
			const [next, ...rest] = c?.queued ?? []
			// a plan waiting for an answer holds the queue until it's approved or sent back
			if (c !== undefined && next !== undefined && !(chat === MAIN_CHAT && planWaiting(w))) {
				yield* change(id, (x) => withChat(x, chat, (k) => ({ ...k, queued: rest })))
				yield* beginTurn(id, next, c.mode ?? c.turns.at(-1)?.mode ?? "code", w.model, chat)
			}
		})

		interface TurnExtras { readonly relay?: Relay | undefined; readonly comments?: number | undefined; readonly attachments?: ReadonlyArray<Attachment> | undefined; readonly mentions?: ReadonlyArray<string> | undefined }
		const startTurn = (id: string, prompt: string, mode: Mode, model: Model, extras: TurnExtras = {}, chat: string = MAIN_CHAT) => change(id, (w, at) => withChat(w, chat, (c) => ({
			...c,
			turns: [...c.turns, {
				id: nextId("turn"), prompt, mode, items: [], state: "running", startedAt: at, endedAt: null, model, tokens: 0, cost: 0,
				...(extras.relay === undefined ? {} : { relay: extras.relay }),
				...(extras.comments === undefined ? {} : { comments: extras.comments }),
				...(extras.attachments === undefined || extras.attachments.length === 0 ? {} : { attachments: extras.attachments }),
				...(extras.mentions === undefined || extras.mentions.length === 0 ? {} : { mentions: extras.mentions }),
			}],
		})))

		/** A new turn on a message: Ask reads and answers; Code reads, edits, tests, and says what changed. */
		const beginTurn = Effect.fnUntraced(function* (id: string, text: string, mode: Mode, model: Model, chat: string = MAIN_CHAT, extras: TurnExtras = {}) {
			const w = yield* startTurn(id, text, mode, model, extras, chat)
			const mentions = extras.mentions ?? []
			const attachments = extras.attachments ?? []
			yield* background(workKey(id, chat), play(id, stepsFor(mode, w, text, mentions, attachments), chat))
		})

		/** The agent opens what the message pointed it at first: the attached files, then the "@" files. */
		const pointedAt = (mentions: ReadonlyArray<string>, attachments: ReadonlyArray<Attachment>): ReadonlyArray<Step> => [
			...attachments.map((a) => doCall({ kind: "read", target: a.name, label: `Looked at ${a.name}` }, 500)),
			...mentions.map((path) => doCall({ kind: "read", target: path }, 400)),
		]

		const askSteps = (w: Workspace, question: string, mentions: ReadonlyArray<string> = [], attachments: ReadonlyArray<Attachment> = []): ReadonlyArray<Step> => {
			const edit = taskEdit(w.repo, question)
			const read = mentions.length > 0 ? mentions : edit.read
			const word = (question.match(/[a-z]{5,}/iu)?.[0] ?? "main").toLowerCase()
			return [
				...pointedAt([], attachments),
				...(mentions.length > 0 ? [] : [doCall({ kind: "search", target: word }, 800)]),
				...read.map((path) => doCall({ kind: "read", target: path }, 400)),
				say(answerFor(w.repo, question, read)),
			]
		}

		/** Plan reads what the task touches, then proposes the steps it would take and waits. */
		const planSteps = (w: Workspace, task: string, mentions: ReadonlyArray<string> = [], attachments: ReadonlyArray<Attachment> = [], note?: string): ReadonlyArray<Step> => {
			const { file, test, read } = taskEdit(w.repo, task)
			const steps = [
				`Read the code around \`${file.path}\``,
				`${file.before === null ? "Create" : "Change"} \`${file.path}\` to ${titleFor(task).charAt(0).toLowerCase()}${titleFor(task).slice(1)}`,
				...(note === undefined ? [] : [`Then: ${note}`]),
				`Write \`${test.path}\``,
				"Run the typecheck and the test",
			]
			return [
				...pointedAt(mentions, attachments),
				...read.map((path) => doCall({ kind: "read", target: path }, 400)),
				say(note === undefined ? "Here’s how I’d do it. Approve the plan and I’ll start, or tell me what to change." : "I changed the plan. Approve it and I’ll start."),
				{ _tag: "Do", apply: (x) => lastTurn(x, (turn) => ({ ...turn, plan: { summary: titleFor(task), steps, state: "proposed" } })) },
			]
		}
		/** Asked about a setting it can hand over, the agent answers with the setting itself, live. */
		const settingSteps = (setting: TurnSetting): ReadonlyArray<Step> => [
			say(setting === "autoFix" ? "I can, with this on." : "It can, with this on."),
			{ _tag: "Do", apply: (x) => lastTurn(x, (turn) => ({ ...turn, setting })) },
		]
		const stepsFor = (mode: Mode, w: Workspace, text: string, mentions: ReadonlyArray<string> = [], attachments: ReadonlyArray<Attachment> = []) => {
			const setting = settingAsked(text)
			return setting !== null ? settingSteps(setting)
				: mode === "ask" ? askSteps(w, text, mentions, attachments) : mode === "plan" ? planSteps(w, text, mentions, attachments) : codeSteps(w, text, mentions, attachments)
		}

		const codeSteps = (w: Workspace, task: string, mentions: ReadonlyArray<string> = [], attachments: ReadonlyArray<Attachment> = []): ReadonlyArray<Step> => {
			const { file, test, read, web } = taskEdit(w.repo, task)
			const changed = (before: string | null, after: string) => changeCount(before ?? "", after)
			const todos = [`Read the code around \`${file.path}\``, `${file.before === null ? "Create" : "Change"} \`${file.path}\``, "Write a test beside it", "Run the typecheck and the test"]
			const plan = (now: number): Step => ({ _tag: "Plan", texts: todos, now })
			const scout = nextId("task")
			const watch = nextId("task")
			const callers = `Find what calls into \`${file.path}\``
			return [
				plan(0),
				say(`I’ll ${titleFor(task).charAt(0).toLowerCase()}${titleFor(task).slice(1)} in \`${file.path}\`, with a test beside it.`),
				...pointedAt(mentions.filter((p) => !read.includes(p)), attachments),
				// a subagent looks for callers while the agent reads
				{ _tag: "StartTask", task: { id: scout, kind: "subagent", title: callers, output: "" } },
				doCall({ kind: "search", target: (task.match(/[a-z]{5,}/iu)?.[0] ?? "route").toLowerCase() }, 800),
				...read.map((path) => doCall({ kind: "read", target: path }, 400, (x) => (path === file.path && file.before !== null ? writeFile(path, file.before, file.before)(x) : x))),
				{ _tag: "EndTask", id: scout, state: "finished", output: `Called from ${read.map((p) => `\`${p}\``).join(", ")}. Nothing else uses it.`,
					calls: [{ id: `${scout}-s`, kind: "search", target: file.path.split("/").at(-1) ?? file.path, status: "succeeded", duration: 700 }, ...read.map((p, i) => ({ id: `${scout}-r${i}`, kind: "read" as const, target: p, status: "succeeded" as const, duration: 300 }))] },
				plan(1),
				doCall({ kind: file.before === null ? "create" : "edit", target: file.path, ...changed(file.before, file.after) }, 2600, writeFile(file.path, file.before, file.after)),
				plan(2),
				doCall({ kind: "create", target: test.path, ...changed(null, test.after) }, 1400, writeFile(test.path, null, test.after)),
				plan(3),
				doCall({ kind: "run", target: "bun run typecheck" }, 1800, terminal("bun run typecheck", "No errors in 214 files.")),
				doCall({ kind: "run", target: `bun test ${test.path}` }, 2200, terminal(`bun test ${test.path}`, `✓ ${titleFor(task)}\n\n1 passed · 0 failed`)),
				// it leaves the test watching, so later edits rerun it
				{ _tag: "StartTask", task: { id: watch, kind: "command", title: `bun test --watch ${test.path}`, output: `✓ ${titleFor(task)}\n\n1 passed · watching for changes` } },
				...(web ? [doCall({ kind: "browse", target: "localhost:5173" }, 1200, (x: Workspace) => ({ ...x, preview: x.preview ?? previewOf(file.path.includes("settings") ? "Settings" : "Invoices") }))] : []),
				plan(todos.length),
				say(`Done. \`${file.path}\` has the change and \`${test.path}\` covers it; typecheck and the test pass. Review the diff, leave comments on any line, or create a pull request.`),
			]
		}

		/** Runs the pull request's pending checks one after another; then auto-merge or auto-fix may act. */
		const runChecks = (id: string): Effect.Effect<void, WorkspaceNotFound | WorkspaceRefused> => Effect.gen(function* () {
			for (;;) {
				const w = yield* find(id)
				const pr = w.pullRequest
				const next = pr?.checks.find((c) => c.status === "pending")
				if (pr === null || next === undefined) break
				yield* wait(1800)
				const fails = next.name === "Unit tests" && w.files.some((f) => f.path === "src/invoices/InvoicesTable.tsx" && f.after !== tableFixed && f.after.includes("setPage(1)"))
				yield* change(id, (x) => x.pullRequest === null ? x : {
					...x,
					pullRequest: { ...x.pullRequest, checks: x.pullRequest.checks.map((c) => c.name !== next.name ? c : fails
						? { ...c, status: "failed" as const, duration: 96_000, description: "InvoicesTable › keeps the page after sorting: expected 2, received 1" }
						: { name: c.name, status: "passed" as const, duration: 20_000 + c.name.length * 4_000, ...(c.required === undefined ? {} : { required: c.required }) }) },
				})
			}
			const w = yield* find(id)
			const pr = w.pullRequest
			if (pr === null || pr.state !== "open") return
			const { state } = checksSummary(pr.checks)
			if (state === "passed" && pr.autoMerge && w.conflicts.length === 0) yield* mergeNow(id)
			// failed checks reach the agent once a push: it fixes them when Auto-fix is on, and says what broke when it isn't
			if (state === "failed" && !relayed.has(`ci:${id}:${heads.get(id) ?? 0}`)) {
				relayed.add(`ci:${id}:${heads.get(id) ?? 0}`)
				yield* Effect.forkIn(Effect.ignore(whenFree(id, pr.autoFix ? beginFix(id, true) : explainFailure(id))), scope)
				yield* Effect.forkIn(Effect.ignore(hostEvent(w.repo, id, { on: "ci_failed", number: pr.number })), scope)
			}
			// a teammate reads a pull request opened here and asks for one more thing, once
			if (state === "passed" && openedHere.has(id) && !relayed.has(`comment:${id}:${pr.number}`) && (yield* find(id)).pullRequest?.state === "open") {
				relayed.add(`comment:${id}:${pr.number}`)
				yield* Effect.forkIn(Effect.ignore(whenFree(id, answerComment(id))), scope)
			} else if (state === "passed" && relayed.has(`comment:${id}:${pr.number}`) && !relayed.has(`comment:${id}:${pr.number}@edited`) && (yield* find(id)).turns.some((t) => t.relay?.source === "pr_comment")) {
				// the teammate changes the comment after it was answered: it comes again, marked edited, as it reads now
				relayed.add(`comment:${id}:${pr.number}@edited`)
				yield* Effect.forkIn(Effect.ignore(whenFree(id, answerComment(id, true))), scope)
			}
		})

		/** What the host sent, relayed once each: the key is the comment, or the push the checks ran on. */
		const relayed = new Set<string>()
		/** pushes to each workspace's pull request: failed checks are news once a push */
		const heads = new Map<string, number>()
		/** A push: the checks start over on a new head. */
		const pushed = (x: Workspace) => {
			heads.set(x.id, (heads.get(x.id) ?? 0) + 1)
			return newChecks(x.repo === "fieldwork/web")
		}
		/** pull requests opened in this session: only those draw a teammate's comment */
		const openedHere = new Set<string>()
		/** Runs `effect` once the agent on this branch is free: nothing running, nothing waiting on the person. */
		const whenFree = <A, E>(id: string, effect: Effect.Effect<A, E>) => Effect.gen(function* () {
			yield* SubscriptionRef.changes(ref).pipe(
				Stream.filter((all) => { const w = all.find((x) => x.id === id); return w === undefined || (!busyOnBranch(w) && w.gate === null) }),
				Stream.runHead,
			)
			return yield* effect
		})
		const failedOf = (w: Workspace) => w.pullRequest?.checks.filter((c) => c.status === "failed") ?? []
		/** The checks' failure as the host reports it: the turn's prompt when it reaches the agent. */
		const failureText = (w: Workspace) => failedOf(w).map((c) => `${c.name} failed${c.description === undefined ? "." : `: ${c.description}`}`).join("\n")

		const explainFailure = Effect.fnUntraced(function* (id: string) {
			const w = yield* find(id)
			const failed = failedOf(w)
			if (w.pullRequest === null || failed.length === 0) return
			yield* startTurn(id, failureText(w), "code", w.model, { relay: { source: "ci", pullRequest: w.pullRequest.number } })
			yield* background(id, play(id, [
				doCall({ kind: "fetch", target: `CI log: ${failed[0]!.name}` }, 900),
				say(failed[0]!.description !== undefined && failed[0]!.description.includes("keeps the page after sorting")
					? "The unit test caught sorting resetting the page to 1. Press Fix checks, or turn on Auto-fix, and I'll fix it and push."
					: `${failed.map((c) => c.name).join(" and ")} failed on this push. Press Fix checks, or turn on Auto-fix, and I'll fix it and push.`),
			]))
		})

		/** A page comment reaches the agent once, when it's free: it revises the page and says what changed. */
		const answerPageComment = Effect.fnUntraced(function* (id: string, name: string, comment: string, body: string, version: number) {
			for (let tries = 0; running(yield* find(id)) && tries < 300; tries++) yield* Effect.sleep(Duration.seconds(1))
			const w = yield* find(id)
			const page = (w.artifacts ?? []).find((a) => a.name === name)
			if (page === undefined) return
			const next = latestOf(page).version + 1
			const revised = revisedPage(latestOf(page).html, body, next)
			yield* startTurn(id, body, "code", w.model, { relay: { source: "page_comment", author: me.name, pullRequest: 0, page: { name, version } } })
			yield* change(id, (x) => withPage(x, name, (a) => ({ ...a, comments: a.comments.map((c) => (c.id === comment ? { ...c, relay: "sent" as const } : c)) })))
			yield* play(id, [
				doCall({ kind: "read", target: `@${name}` }, 400),
				doCall({ kind: "edit", target: `@${name}`, additions: 1, deletions: 0 }, 1200, (x, at) => lastTurn(withPage(x, name, (a) => ({
					...a, versions: [...a.versions, { version: next, title: latestOf(a).title, html: revised, at, flagged: looksSecret(revised) }],
				})), (turn) => ({ ...turn, artifacts: [...(turn.artifacts ?? []).filter((p) => p.name !== name), { name, title: latestOf(page).title, version: next }] }))),
				say(page.link === null
					? `Made version ${next} of @${name} with that change.`
					: `Made version ${next} of @${name} with that change. The link still shows version ${page.link.live} until you move it.`),
			])
		})

		const reviewer = "Sam Ortiz"
		const changelog = "CHANGELOG.md"
		const comment = "Looks good. Can you add a line about this to the changelog?"
		const answerComment = Effect.fnUntraced(function* (id: string, edited = false) {
			const w = yield* find(id)
			if (w.pullRequest === null || w.pullRequest.state !== "open") return
			const known = w.files.find((f) => f.path === changelog)
			const before = known?.after ?? "# Changelog\n\n## Unreleased\n"
			const line = `- ${w.title}`
			const after = edited ? before.replace(line, `${line} (#212)`) : `${before.trimEnd()}\n${line}\n`
			const text = edited ? `${EDITED_MARK} ${comment.replace("?", ", with the issue it closes, #212?")}` : comment
			yield* startTurn(id, text, "code", w.model, { relay: { source: "pr_comment", author: reviewer, pullRequest: w.pullRequest.number, ...(edited ? { edited: true } : {}) } })
			yield* background(id, play(id, [
				doCall({ kind: "read", target: changelog }, 400),
				doCall({ kind: "edit", target: changelog, ...changeCount(known?.after ?? "", after) }, 1200, writeFile(changelog, known?.before ?? null, after)),
				doCall({ kind: "run", target: `git push origin ${w.branch}` }, 1000, (x) => x.pullRequest === null ? x : {
					...x, pullRequest: { ...x.pullRequest, checks: pushed(x), ...(x.pullRequest.commitMessage?.state === "edited" ? {} : { commitMessage: { state: "writing" as const, text: "" } }) },
				}),
				say(edited ? `Linked #212 on its line in \`${changelog}\` and pushed; the checks are running again.` : `Added it under Unreleased in \`${changelog}\` and pushed; the checks are running again.`),
			]).pipe(Effect.andThen(Effect.forkIn(Effect.ignore(writeCommitMessage(id)), scope)), Effect.andThen(runChecks(id))))
		})

		const beginFix = Effect.fnUntraced(function* (id: string, relay = false) {
			const w = yield* find(id)
			const failed = w.pullRequest?.checks.filter((c) => c.status === "failed") ?? []
			const target = w.files.find((f) => f.path === "src/invoices/InvoicesTable.tsx") ?? changedFiles(w)[0]
			// relayed from the host, the turn opens on what the checks said; pressed, on what the person asked
			yield* startTurn(id, relay && w.pullRequest !== null ? failureText(w) : `Fix the failing ${failed.length === 1 ? "check" : "checks"}: ${failed.map((c) => c.name).join(", ")}.`, "code", w.model,
				relay && w.pullRequest !== null ? { relay: { source: "ci", pullRequest: w.pullRequest.number } } : {})
			const fixed = target === undefined ? "" : target.path === "src/invoices/InvoicesTable.tsx" ? tableFixed : `${target.after.trimEnd()}\n`
			yield* background(id, play(id, [
				doCall({ kind: "fetch", target: `CI log: ${failed[0]?.name ?? "checks"}` }, 900),
				...(target === undefined ? [] : [
					doCall({ kind: "read", target: target.path }, 400),
					doCall({ kind: "edit", target: target.path, ...changeCount(target.after, fixed) }, 1800, writeFile(target.path, target.before, fixed)),
				]),
				doCall({ kind: "run", target: "bun test" }, 2200, terminal("bun test", "✓ keeps the page after sorting\n\n14 passed · 0 failed")),
				doCall({ kind: "run", target: `git push origin ${w.branch}` }, 1000, (x) => x.pullRequest === null ? x : {
					...x, pullRequest: { ...x.pullRequest, checks: pushed(x), ...(x.pullRequest.commitMessage?.state === "edited" ? {} : { commitMessage: { state: "writing" as const, text: "" } }) },
				}),
				say(failed[0]?.description !== undefined
					? "Sorting reset the page to 1, which the test says it shouldn’t. It keeps the page now; I pushed the fix and the checks are running again."
					: "I fixed what the check reported and pushed; the checks are running again."),
				{ _tag: "Do", apply: (x) => x },
			]).pipe(Effect.andThen(Effect.forkIn(Effect.ignore(writeCommitMessage(id)), scope)), Effect.andThen(runChecks(id))))
		})

		/** The agent writes the squash commit message from the change; one the person wrote stays theirs. */
		const writeCommitMessage = Effect.fnUntraced(function* (id: string) {
			yield* wait(1400)
			yield* change(id, (x) => x.pullRequest === null || x.pullRequest.commitMessage?.state !== "writing" ? x
				: { ...x, pullRequest: { ...x.pullRequest, commitMessage: { state: "written", text: squashMessageFor(x) } } })
		})

		const withoutRefusal = (pr: PullRequest): PullRequest => {
			const { baseRefused: _, ...rest } = pr
			return rest
		}

		const mergeNow = Effect.fnUntraced(function* (id: string) {
			const merged = yield* change(id, (w, at) => w.pullRequest === null ? w : { ...w, unread: true, pullRequest: { ...w.pullRequest, state: "merged", mergedAt: at } })
			const touched = new Set(changedFiles(merged).map((f) => f.path))
			// the base moved: every other open branch of the repository is behind, and a branch that changed the same files conflicts
			yield* SubscriptionRef.update(ref, (all) => all.map((w) => {
				if (w.id === id || w.repo !== merged.repo || w.pullRequest?.state === "merged" || w.archived) return w
				const clash = changedFiles(w).map((f) => f.path).filter((p) => touched.has(p))
				return { ...w, behind: w.behind + 1, conflicts: [...new Set([...w.conflicts, ...clash])] }
			}))
			return merged
		})

		const chatsOfCount = (w: Workspace) => 1 + (w.chats?.length ?? 0)
		const refuse = (reason: string) => Effect.fail(new WorkspaceRefused({ reason }))
		// only the first chat's agent changes the branch, so an Ask in another chat doesn't hold up shipping
		const busyOnBranch = (w: Workspace) => chatRunning(w) || w.setup.some((s) => s.state === "running" || s.state === "queued")
		// a teammate's workspace changes only when its policy lets you; reading and commenting stay open
		const guard = (w: Workspace) => {
			const reason = lockOf(w)
			return reason === undefined ? Effect.void : refuse(reason)
		}
		const idle = (w: Workspace) => (busyOnBranch(w) || w.gate !== null ? refuse("The agent is still working here. Stop it or wait for it to finish.") : Effect.void)

		// sample workspaces that were mid-turn when the page loaded carry on
		const darkModePlan = (now: number): Step => ({ _tag: "Plan", texts: ["Make the tokens follow `color-scheme`", "Add a Theme control to Settings", "Save the choice in preferences", "Test System, Light and Dark"], now })
		yield* background("dark-mode", play("dark-mode", [
			{ _tag: "Do", apply: (w) => lastTurn(w, (turn) => ({ ...turn, items: turn.items.map((item) => item._tag !== "Tools" ? item : { ...item, calls: item.calls.filter((c) => c.status !== "running") }) })) },
			doCall({ kind: "edit", target: "src/settings/SettingsPage.tsx", ...changeCount(settingsBefore, settingsAfter) }, 2400, writeFile("src/settings/SettingsPage.tsx", null, settingsAfter)),
			darkModePlan(2),
			doCall({ kind: "search", target: "Segmented" }, 900),
			doCall({ kind: "create", target: "src/ui/Segmented.tsx", ...changeCount("", segmentedText) }, 2600, writeFile("src/ui/Segmented.tsx", null, segmentedText)),
			doCall({ kind: "edit", target: "src/settings/preferences.ts", ...changeCount(prefsText, prefsAfter) }, 2200, writeFile("src/settings/preferences.ts", prefsText, prefsAfter)),
			darkModePlan(3),
			say("The page needs a Segmented control and a stored theme preference; both are in. Checking types next."),
			doCall({ kind: "run", target: "bun run typecheck" }, 2400, terminal("bun run typecheck", "No errors in 216 files.")),
			doCall({ kind: "run", target: "bun test src/settings" }, 2600, terminal("bun test src/settings", "✓ switches the theme\n✓ remembers the theme\n\n2 passed · 0 failed")),
			doCall({ kind: "browse", target: "localhost:5173/settings" }, 1400, (w) => ({ ...w, preview: previewOf("Settings", true) })),
			darkModePlan(4),
			say("Settings has an Appearance section with System, Light and Dark. The tokens follow `color-scheme`, so every page switches with it. The preview is in dark mode now."),
		]))
		afterGate.set("audit-export", [
			doCall({ kind: "run", target: "bun test src/audit" }, 2000, terminal("bun test src/audit", "✓ exports a date range as CSV\n✓ caps the export at the configured limit\n\n2 passed · 0 failed")),
			say("The migration ran and the export tests pass. A year of events exports in about two seconds. Create a pull request when you’re ready."),
		])

		// the pull request a workspace opens is a draft when New workspace asked for one
		const drafts = new Set<string>()
		const settingsRef = yield* SubscriptionRef.make<StudioSettings>(sampleSettings(repos))
		// the connected issue tracker's open issues; writing one adds to them
		let trackerIssues: ReadonlyArray<TrackerIssue> = sampleIssues
		// invitations made here, for their ids
		let invited = 0
		const budgetRef = yield* SubscriptionRef.make<Budget>(sampleBudget)
		const tracking = (st: StudioSettings) => st.connections.some((c) => c.id === ISSUES_APP && c.status === "connected")
		const arrangementRef = yield* SubscriptionRef.make<Arrangement>(fixture === "sample" ? sampleArrangement : emptyArrangement)
		const routinesRef = yield* SubscriptionRef.make<ReadonlyArray<Routine>>(fixture === "sample" ? sampleRoutines(repos) : fixture === "worst" ? worstRoutines() : [])
		const routineOf = (id: string) => Effect.flatMap(SubscriptionRef.get(routinesRef), (all) => {
			const r = all.find((x) => x.id === id)
			return r === undefined ? refuse("That routine was deleted.") : Effect.succeed(r)
		})
		const putRoutine = (id: string, f: (r: Routine) => Routine) => SubscriptionRef.update(routinesRef, (all) => all.map((x) => (x.id === id ? f(x) : x)))
		const adminOn = (repo: string) => Effect.map(SubscriptionRef.get(settingsRef), (s) => s.repos.find((r) => r.repo === repo)?.admin === true)
		/**
		 * A slot becomes a run: skipped while the last still works, refused in words, or a workspace the agent works in as the
		 * owner. An event's run tells the agent what happened first, in words made here.
		 */
		const fire = Effect.fnUntraced(function* (routine: Routine, cause: RunCause, event?: { readonly on: HostEvent; readonly number: number; readonly label?: string }) {
			const at = yield* now
			const id = nextId("run")
			const happened = event === undefined ? undefined : eventWords(event.on, event.number, event.label)
			if (runningOf(routine) !== undefined) return yield* putRoutine(routine.id, (r) => afterRun(r, { id, cause, at, state: "skipped", reason: "The last run was still working." }))
			const all = yield* SubscriptionRef.get(ref)
			const lastId = routine.runs.find((x) => x.workspace !== undefined)?.workspace
			const last = routine.reuse ? all.find((w) => w.id === lastId && !w.archived && !busyOnBranch(w) && w.gate === null && lockOf(w) === undefined) : undefined
			const repo = repos.find((r) => r.id === routine.repo)
			const task = event === undefined ? routine.prompt : `${eventNote(event.on, event.number, event.label)}\n\n${routine.prompt}`
			const started = last !== undefined
				? service.send({ id: last.id, text: task, mode: "code", model: routine.model, effort: routine.effort })
				: repo === undefined ? refuse("Its repository isn’t connected any more.") : service.create({ repo: repo.id, base: repo.base, task, model: routine.model, effort: routine.effort, mode: "code" })
			const result = yield* Effect.result(started)
			if (result._tag === "Failure") {
				const reason = result.failure._tag === "WorkspaceRefused" ? result.failure.reason : "Its workspace was deleted."
				return yield* putRoutine(routine.id, (r) => afterRun(r, { id, cause, at, state: "refused", reason, endedAt: at }))
			}
			const workspace = result.success.id
			yield* SubscriptionRef.update(ref, (list) => list.map((w) => (w.id === workspace ? { ...w, ...(last === undefined ? { title: routine.name } : {}), unread: true, routine: { id: routine.id, name: routine.name, cause, ...(happened === undefined ? {} : { event: happened }) } } : w)))
			const run: RoutineRun = { id, cause, at, state: "running", workspace, ...(happened === undefined ? {} : { reason: happened }) }
			yield* putRoutine(routine.id, (r) => afterRun(r, run))
			// the run ends when its turn does: finished, or failed when the turn failed or was stopped
			yield* Effect.forkIn(Effect.ignore(Effect.gen(function* () {
				const done = yield* SubscriptionRef.changes(ref).pipe(
					Stream.map((list) => list.find((w) => w.id === workspace)),
					Stream.filter((w) => w === undefined || (!busyOnBranch(w) && w.gate === null) || w.turns.at(-1)?.state === "stopped"),
					Stream.runHead,
				)
				const w = done._tag === "Some" ? done.value : undefined
				const state = w === undefined || w.turns.at(-1)?.state === "failed" || w.turns.at(-1)?.state === "stopped" ? "failed" : "finished"
				const endedAt = yield* now
				yield* putRoutine(routine.id, (r) => afterRun(r, { ...run, state, endedAt, ...(w === undefined ? { reason: "Its workspace was deleted." } : {}) }))
			})), scope)
		})
		/**
		 * Something happened on the code host: each routine that's on, on that repository, and listening for it runs. A
		 * routine's own run never starts it again.
		 */
		const hostEvent = Effect.fnUntraced(function* (repo: string, from: string, event: { readonly on: HostEvent; readonly number: number; readonly label?: string }) {
			const startedBy = (yield* SubscriptionRef.get(ref)).find((w) => w.id === from)?.routine?.id
			const listening = (yield* SubscriptionRef.get(routinesRef)).filter((r) => r.on && r.repo === repo && r.id !== startedBy && takes(r.trigger, event.on, event.label))
			yield* Effect.forEach(listening, (r) => fire(r, "event", event), { discard: true })
		})
		/**
		 * The schedule: every 15 seconds, each scheduled routine that's on runs once for any slot that came up since the last
		 * look. A slot missed while the page was closed isn't made up.
		 */
		yield* Effect.forkIn(Effect.gen(function* () {
			let last = yield* sampleClock
			for (;;) {
				yield* Effect.sleep(Duration.seconds(15))
				const at = yield* sampleClock
				const due = (yield* SubscriptionRef.get(routinesRef)).filter((r) => {
					if (!r.on || r.trigger._tag !== "Schedule") return false
					const slot = nextCron(r.trigger.cron, last)
					return slot !== null && slot <= at
				})
				last = at
				yield* Effect.forEach(due, (r) => Effect.ignore(Effect.flatMap(routineOf(r.id), (fresh) => fire(fresh, "schedule"))), { discard: true })
			}
		}), scope)
		const runKey = (id: string, tab: number) => `run:${id}:${tab}`
		const setRun = (id: string, tab: number, f: (r: Run) => Run) =>
			SubscriptionRef.update(ref, (all) => all.map((x) => (x.id === id ? { ...x, runs: (x.runs ?? []).map((r) => (r.tab === tab ? f(r) : r)) } : x)))
		const service: WorkspacesShape = {
			...(connectHref === undefined ? {} : { connectHref }),
			actionsFor: (id) => read(Effect.gen(function* () {
				const repo = (yield* SubscriptionRef.get(ref)).find((x) => x.id === id)?.repo
				const r = (yield* SubscriptionRef.get(settingsRef)).repos.find((x) => x.repo === repo)
				return { actions: r?.actions ?? [], ...(r?.defaultAction === undefined ? {} : { fallback: r.defaultAction }) }
			})),
			runAction: ({ id, tab, action }) => roundTrip(Effect.gen(function* () {
				const w = yield* find(id)
				yield* guard(w)
				if (!RUN_TABS.some((t) => t === tab)) return yield* refuse("Pick a terminal tab.")
				const found = (yield* SubscriptionRef.get(settingsRef)).repos.find((r) => r.repo === w.repo)?.actions?.find((a) => a.name === action)
				if (found === undefined) return yield* refuse(`${action} isn’t one of this repository’s actions.`)
				const busy = (w.runs ?? []).find((r) => r.tab === tab && liveRun(r))
				if (busy !== undefined) return yield* refuse(`Terminal ${tab} is still running ${busy.action}. Stop it first.`)
				const script = runScript(found)
				const fresh: Run = { tab, action: found.name, command: found.command, stage: "running", output: [] }
				yield* SubscriptionRef.update(ref, (all) => all.map((x) => (x.id === id ? { ...x, runs: [...(x.runs ?? []).filter((r) => r.tab !== tab), fresh].sort((a, b) => a.tab - b.tab) } : x)))
				// prints line by line; a server stays up on its port, anything else ends with its exit code
				const fiber = yield* Effect.forkIn(Effect.gen(function* () {
					for (const line of script.lines) {
						yield* wait(300)
						yield* setRun(id, tab, (r) => ({ ...r, output: [...r.output, line] }))
					}
					yield* setRun(id, tab, (r) => (script.exit === null
						? { ...r, ...(found.port === undefined ? {} : { port: found.port }) }
						: { ...r, stage: script.exit === 0 ? "succeeded" : "failed", exitCode: script.exit }))
					// a server that listens opens in the browser pane
					if (script.exit === null && found.port !== undefined) {
						const port = found.port
						yield* SubscriptionRef.update(ref, (all) => all.map((x) => (x.id === id ? { ...x, preview: servedPreview(x.repo, port) } : x)))
					}
				}), scope)
				working.set(runKey(id, tab), fiber)
				return yield* find(id)
			})),
			stopRun: ({ id, tab }) => roundTrip(Effect.gen(function* () {
				const w = yield* find(id)
				yield* guard(w)
				if (!liveRun((w.runs ?? []).find((r) => r.tab === tab))) return yield* refuse(`Nothing is running in terminal ${tab}.`)
				const fiber = working.get(runKey(id, tab))
				if (fiber !== undefined) yield* Fiber.interrupt(fiber)
				working.delete(runKey(id, tab))
				const port = (w.runs ?? []).find((r) => r.tab === tab)?.port
				yield* setRun(id, tab, ({ port: _, ...r }) => ({ ...r, stage: "stopped", exitCode: 130, output: [...r.output, { text: "^C" }] }))
				// the page it served is gone with it
				if (port !== undefined) yield* SubscriptionRef.update(ref, (all) => all.map((x) => (x.id === id && x.preview?.port === port ? { ...x, preview: null } : x)))
				return yield* find(id)
			})),
			draftPullRequests: true,
			commands: () => read(Effect.map(SubscriptionRef.get(settingsRef), (s) => s.prompts.map((p) => ({ name: p.name, ...(p.description === undefined ? {} : { description: p.description }) })))),
			settings: read(SubscriptionRef.get(settingsRef)),
			arrangement: Stream.unwrap(read(Effect.succeed(SubscriptionRef.changes(arrangementRef)))),
			arrange: (change) => roundTrip(Effect.gen(function* () {
				const all = yield* SubscriptionRef.get(ref)
				const ids = change._tag === "Pin" || change._tag === "File" || change._tag === "Choose" ? change.ids : change._tag === "MovePin" ? [change.id] : []
				if (ids.some((id) => !all.some((w) => w.id === id))) return yield* refuse("That workspace no longer exists.")
				const result = arrange(yield* SubscriptionRef.get(arrangementRef), change, CHOSEN_STATUSES)
				if (result._tag === "Refused") return yield* refuse(result.reason)
				yield* SubscriptionRef.set(arrangementRef, result.arrangement)
				return result.arrangement
			})),
			shareWorkspace: ({ id, on }) => roundTrip(Effect.gen(function* () {
				const w = yield* find(id)
				yield* guard(w)
				if (on && w.turns.length === 0) return yield* refuse("Nothing to share yet: send the agent a message first.")
				return yield* change(id, (x) => ({ ...x, share: on ? `${x.id}-${counter.item++}` : null }))
			})),
			sharedWorkspace: (token) => roundTrip(Effect.gen(function* () {
				const all = yield* SubscriptionRef.get(ref)
				const w = all.find((x) => x.share === token)
				return w === undefined ? yield* Effect.fail(new WorkspaceNotFound({ id: token })) : sharedOf(w, me.name)
			})),
			artifact: ({ id, name, act }) => roundTrip(Effect.gen(function* () {
				const w = yield* find(id)
				const page = (w.artifacts ?? []).find((a) => a.name === name)
				if (page === undefined) return yield* refuse("That page isn’t in this workspace anymore.")
				if (act._tag === "Comment") {
					const problem = commentProblem(act.body)
					if (problem !== null) return yield* refuse(problem)
					if (w.archived) return yield* refuse("This workspace is archived. Reopen it to comment.")
					const version = page.versions.some((v) => v.version === act.version) ? act.version : latestOf(page).version
					const comment = nextId("page-comment")
					const next = yield* change(id, (x, at) => withPage(x, name, (a) => ({ ...a, comments: [...a.comments, { id: comment, version, author: me.name, body: act.body.trim(), at, relay: "sending" }] })))
					yield* background(`page:${id}`, answerPageComment(id, name, comment, act.body.trim(), version))
					return next
				}
				yield* guard(w)
				switch (act._tag) {
					case "Publish": {
						if (page.link !== null) return yield* refuse("It’s published already.")
						const problem = publishProblem(page, true)
						if (problem !== null) return yield* refuse(problem)
						return yield* change(id, (x) => withPage(x, name, (a) => ({ ...a, link: { id: `${name}-${counter.item++}`, live: latestOf(a).version, by: me.name } })))
					}
					case "UpdateLink": {
						if (page.link === null) return yield* refuse("Publish it first.")
						if (latestOf(page).flagged) return yield* refuse(publishProblem(page, true) ?? "")
						return yield* change(id, (x) => withPage(x, name, (a) => (a.link === null ? a : { ...a, link: { ...a.link, live: latestOf(a).version } })))
					}
					case "Unpublish": {
						if (page.link === null) return yield* refuse("It isn’t shared.")
						return yield* change(id, (x) => withPage(x, name, (a) => (a.link === null ? a : { ...a, link: null, ended: a.link.id })))
					}
				}
			})),
			saveRepoSettings: (input) => roundTrip(Effect.gen(function* () {
				if (!repos.some((r) => r.id === input.repo)) return yield* refuse("That repository isn’t connected.")
				if (input.setup.some((c) => c.trim() === "")) return yield* refuse("Remove the empty setup line.")
				const keys = input.env.map((v) => v.key)
				if (keys.some((k, i) => k === "" || keys.indexOf(k) !== i)) return yield* refuse("Each variable needs its own name.")
				if ((input.budget !== null && input.budget <= 0) || (input.turnCap !== null && input.turnCap <= 0)) return yield* refuse("Spend limits are dollars above zero, or blank for none.")
				const actionsWrong = actionsProblem((input.actions ?? []).map(draftOfAction))
				if (actionsWrong !== null) return yield* refuse(actionsWrong)
				if (input.defaultAction !== undefined && !(input.actions ?? []).some((x) => x.name === input.defaultAction)) return yield* refuse("The default action isn't one of the repository's actions.")
				// a member saves the rest of the form; the actions stay as an owner or admin left them
				const current = (yield* SubscriptionRef.get(settingsRef)).repos.find((r) => r.repo === input.repo)
				const actionsOf = (r: RepoSettings) => JSON.stringify([(r.actions ?? []).map(draftOfAction), r.defaultAction ?? r.actions?.[0]?.name ?? null])
				if (current !== undefined && !editsActions(current) && actionsOf(input) !== actionsOf(current)) return yield* refuse(ACTIONS_ADMIN_ONLY)
				const permissionsOf = (r: RepoSettings) => JSON.stringify([r.permission ?? "accept_edits", r.rules ?? []])
				if (current !== undefined && !editsActions(current) && permissionsOf(input) !== permissionsOf(current)) return yield* refuse(PERMISSIONS_ADMIN_ONLY)
				for (const [i, r] of (input.rules ?? []).entries()) {
					const wrong = ruleProblem((input.rules ?? []).slice(0, i), r)
					if (wrong !== null) return yield* refuse(wrong)
				}
				// who administers the repository is the host's to say, never the form's
				const { admin: _, ...asked } = input
				const saved: RepoSettings = current?.admin === undefined ? asked : { ...asked, admin: current.admin }
				return yield* SubscriptionRef.updateAndGet(settingsRef, (s) => ({ ...s, repos: s.repos.map((r) => (r.repo === input.repo ? saved : r)) }))
			})),
			saveDefaultAgent: (input) => roundTrip(Effect.gen(function* () {
				if (input.scope === "repo") {
					if (input.repo === undefined || !repos.some((r) => r.id === input.repo)) return yield* refuse("That repository isn’t connected.")
					if (!(yield* adminOn(input.repo))) return yield* refuse(DEFAULTS_ADMIN_ONLY)
				}
				const problem = input.choice === null ? null : choiceProblem(models, harnesses.map((x) => x.id), input.choice)
				if (problem !== null) return yield* refuse(problem)
				return yield* SubscriptionRef.updateAndGet(settingsRef, (s) => ({ ...s, defaults: withDefault(s.defaults ?? [], input.scope, input.repo, input.choice) }))
			})),
			savePrompts: (prompts) => roundTrip(Effect.gen(function* () {
				for (const [i, p] of prompts.entries()) {
					const problem = promptNameProblem(p.name, prompts.slice(0, i).map((x) => x.name))
					if (problem !== null) return yield* refuse(`/${p.name}: ${problem}`)
					if (p.body.trim() === "") return yield* refuse(`/${p.name} needs a prompt.`)
				}
				return yield* SubscriptionRef.updateAndGet(settingsRef, (s) => ({ ...s, prompts }))
			})),
			issueGrant: (input) => roundTrip(Effect.gen(function* () {
				const problem = grantProblem(input)
				if (problem !== null) return yield* refuse(problem)
				if (input.repo !== "*" && !repos.some((r) => r.id === input.repo)) return yield* refuse("Pick a repository this studio has.")
				const at = yield* sampleClock
				const id = `grant-${counter.item++}`
				const grant = { id, name: input.name.trim(), scope: input.scope, repo: input.repo, expiresAt: new Date(at + input.days * 86_400_000).toISOString(), status: "active" as const }
				const settings = yield* SubscriptionRef.updateAndGet(settingsRef, (s) => ({ ...s, grants: [grant, ...(s.grants ?? [])] }))
				// a sample token: a real runner stores only its hash
				return { settings, token: Redacted.make(`studio_${id}_${at.toString(36)}`) }
			})),
			revokeGrant: (id) => roundTrip(Effect.gen(function* () {
				const s = yield* SubscriptionRef.get(settingsRef)
				const grant = s.grants?.find((g) => g.id === id)
				if (grant === undefined) return yield* refuse("That grant is gone.")
				if (grant.status !== "active") return yield* refuse("That grant no longer works.")
				return yield* SubscriptionRef.updateAndGet(settingsRef, (x) => ({ ...x, grants: (x.grants ?? []).map((g) => (g.id === id ? { ...g, status: "revoked" as const } : g)) }))
			})),
			setConnection: ({ id, connected, repos: only }) => roundTrip(Effect.gen(function* () {
				const s = yield* SubscriptionRef.get(settingsRef)
				if (!s.connections.some((c) => c.id === id)) return yield* refuse("That app isn’t offered here.")
				if (only != null && only.some((r) => !s.repos.some((x) => x.repo === r))) return yield* refuse("That repository isn’t connected here.")
				// connecting again clears the error; leaving drops the account but keeps what it may do and where
				const next = (c: Connection): Connection => {
					const where = only === undefined ? c.repos : only ?? undefined
					const { repos: _was, ...kept } = c
					if (connected === undefined) return where === undefined ? kept : { ...kept, repos: where }
					const { error: _, account, ...rest } = kept
					return connected
						? { ...rest, status: "connected", account: account ?? me.name, ...(where === undefined ? {} : { repos: where }) }
						: { ...rest, status: "available", ...(where === undefined ? {} : { repos: where }) }
				}
				return yield* SubscriptionRef.updateAndGet(settingsRef, (x) => ({ ...x, connections: x.connections.map((c) => (c.id !== id ? c : next(c))) }))
			})),
			changeAccess: ({ repo, change }) => roundTrip(Effect.gen(function* () {
				const s = yield* SubscriptionRef.get(settingsRef)
				const access = s.access?.find((a) => a.repo === repo)
				if (access === undefined) return yield* refuse("That repository isn’t connected here.")
				const problem = accessProblem(access, me.id, change)
				if (problem !== null) return yield* refuse(problem)
				invited += 1
				const at = { id: `${change._tag === "SaveRule" ? "rule" : "invite"}-${invited}`, sent: "Sent just now" }
				return yield* SubscriptionRef.updateAndGet(settingsRef, (x) => ({ ...x, access: (x.access ?? []).map((a) => (a.repo === repo ? applyAccess(a, change, at) : a)) }))
			})),
			searchBranches: ({ repo: repoId, query }) => read(Effect.gen(function* () {
				const repo = repos.find((r) => r.id === repoId)
				const all = yield* SubscriptionRef.get(ref)
				const needle = query.trim().toLowerCase()
				const matches = (repo?.branches ?? []).filter((b) => b.toLowerCase().includes(needle))
				return {
					branches: matches.slice(0, 50).map((name) => ({
						name, default: name === repo?.base,
						workspace: all.find((w) => w.repo === repoId && w.branch === name && !w.archived)?.id ?? null,
						pullRequest: all.find((w) => w.repo === repoId && w.branch === name)?.pullRequest?.number ?? null,
					})),
					truncated: matches.length > 50,
				}
			})),
			repos: read(Effect.sync(() => repos)),
			hostRepos: read(Effect.sync(() => sampleHostRepos.map((r) => ({ ...r, connected: repos.some((x) => x.id === r.name) })))),
			connectRepo: (name) => roundTrip(Effect.gen(function* () {
				const found = sampleHostRepos.find((r) => r.name === name)
				if (found === undefined) return yield* refuse("That repository isn’t on the host.")
				if (found.archived === true) return yield* refuse("An archived repository can’t be connected.")
				const have = repos.find((r) => r.id === name)
				if (have !== undefined) return have
				const repo: Repo = { id: name, name, base: "main", branches: ["main"], setup: ["git worktree add", "bun install"] }
				repos = [...repos, repo]
				// a new repository starts with the defaults: no run command, actions or budget, and you administer it
				yield* SubscriptionRef.update(settingsRef, (s) => ({ ...s, repos: [...s.repos, { repo: name, setup: [...repo.setup], run: "", env: [], budget: null, turnCap: 5, actions: [], admin: true, permission: "accept_edits" as const, rules: [] }] }))
				return repo
			})),
			list: Stream.unwrap(read(Effect.succeed(SubscriptionRef.changes(ref)))).pipe(Stream.map((all) => all.map(withLock))),
			watch: (id) => Stream.unwrap(read(Effect.as(find(id), SubscriptionRef.changes(ref)))).pipe(
				Stream.mapEffect((all) => {
					const w = all.find((x) => x.id === id)
					return w === undefined ? Effect.fail(new WorkspaceNotFound({ id })) : Effect.succeed(withLock(w))
				}),
			),
			create: (input) => roundTrip(Effect.gen(function* () {
				const repo = repos.find((r) => r.id === input.repo)
				const task = input.task.trim()
				if (repo === undefined) return yield* refuse("Choose a repository.")
				if (task === "") return yield* refuse("Say what the agent should work on.")
				if (!repo.branches.includes(input.base)) return yield* refuse(`${input.base} isn’t a branch of ${repo.name}.`)
				const harness = input.harness ?? harnesses[0]?.id
				if (harness !== undefined && !harnesses.some((x) => x.id === harness)) return yield* refuse("This runner can’t start that agent.")
				const at = yield* now
				const all = yield* SubscriptionRef.get(ref)
				// one workspace per branch: a second would fight the first over its worktree
				if (input.branch !== undefined && all.some((w) => w.repo === repo.id && w.branch === input.branch && !w.archived)) return yield* refuse(`A workspace already works on ${input.branch}.`)
				const id = `ws-${counter.workspace++}`
				const workspace: Workspace = {
					id, repo: repo.id, title: titleFor(task), branch: input.branch ?? branchFor(task, all.map((w) => w.branch)), base: input.base, createdAt: at, updatedAt: at,
					model: input.model, effort: input.effort, ...(input.fast === true && hasFast(models, input.model) ? { fast: true } : {}), ...(harness === undefined ? {} : { harness }), setup: ((yield* SubscriptionRef.get(settingsRef)).repos.find((r) => r.repo === repo.id)?.setup ?? repo.setup).map((command) => ({ command, state: "queued" })),
					turns: [{ id: nextId("turn"), prompt: task, mode: input.mode, items: [], state: "running", startedAt: at, endedAt: null, model: input.model, tokens: 0, cost: 0 }],
					gate: null, files: [], comments: [], terminal: [], preview: null, pullRequest: null, behind: 0, conflicts: [], queued: [], unread: false, archived: false,
					checkpoints: [{ id: `${id}-cp0`, turn: 0, files: 0, at }], checkpoint: `${id}-cp0`,
				}
				keep(id, `${id}-cp0`, [])
				if (input.draft === true) drafts.add(id)
				yield* SubscriptionRef.update(ref, (list) => [workspace, ...list])
				const setup = Effect.gen(function* () {
					for (const [index, command] of repo.setup.entries()) {
						yield* change(id, (w) => ({ ...w, setup: w.setup.map((s, i) => (i === index ? { ...s, state: "running" } : s)) }))
						yield* wait(900)
						yield* change(id, (w) => terminal(command, index === 0 ? `Preparing worktree (new branch '${w.branch}') from ${w.base}` : "Done.")({
							...w, setup: w.setup.map((s, i) => (i === index ? { ...s, state: "done", duration: 900 + index * 700 } : s)),
						}))
					}
				})
				yield* background(id, setup.pipe(Effect.andThen(Effect.suspend(() => play(id, stepsFor(input.mode, workspace, task))))))
				return workspace
			})),
			send: ({ id, text, mode, model, effort, chat = MAIN_CHAT, attachments = [], mentions = [] }) => roundTrip(Effect.gen(function* () {
				const w = yield* find(id)
				yield* guard(w)
				const body = text.trim()
				const c = chatIn(w, chat)
				if (c === undefined) return yield* refuse("That chat was closed.")
				if (body === "" && attachments.length === 0) return yield* refuse("Write a message first.")
				if (w.archived) return yield* refuse("This workspace is archived. Restore it to keep working.")
				if (chat === MAIN_CHAT && w.gate !== null) return yield* refuse("Answer the agent’s question first.")
				if (chat === MAIN_CHAT && planWaiting(w)) return yield* refuse("Approve the plan or ask for changes first.")
				const tree = treeOf(w)
				const unknown = mentions.find((p) => !tree.includes(p))
				if (unknown !== undefined) return yield* refuse(`${unknown} isn’t in this worktree.`)
				// "/name rest" sends the saved prompt, with the rest for $ARGUMENTS
				const prompt = body === "" ? `See ${attachments.map((a) => a.name).join(", ")}.` : withPrompts(body, (yield* SubscriptionRef.get(settingsRef)).prompts)
				const busy = chatRunning(c) || (chat === MAIN_CHAT && running({ ...w, chats: [] }))
				if (busy && attachments.length > 0) return yield* refuse("Files can’t wait in the queue. Send them when the agent is done.")
				if (busy) return yield* change(id, (x) => withChat({ ...x, model, effort }, chat, (k) => ({ ...k, queued: [...k.queued, prompt] })))
				yield* change(id, (x) => ({ ...x, model, effort }))
				// only the first chat's agent plans: a plan waits on the branch, and another chat works beside it
				const picked = c.mode ?? mode
				yield* beginTurn(id, prompt, picked === "plan" && chat !== MAIN_CHAT ? "code" : picked, model, chat, { attachments, mentions })
				return yield* find(id)
			})),
			stop: (id) => roundTrip(Effect.gen(function* () {
				const w = yield* find(id)
				yield* guard(w)
				if (!running(w) && w.gate === null) return yield* refuse("The agent isn’t working right now.")
				const fiber = working.get(id)
				if (fiber !== undefined) yield* Fiber.interrupt(fiber)
				working.delete(id)
				afterGate.delete(id)
				return yield* change(id, (x, at) => checkpointed(lastTurn({
					...x, gate: null, queued: [],
					setup: x.setup.map((s) => (s.state === "done" ? s : { ...s, state: "failed" as const })),
				}, (turn) => ({
					...turn, state: "stopped", endedAt: at,
					items: turn.items.map((item) => item._tag !== "Tools" ? item : {
						...item, calls: item.calls.map((c) => (c.status === "running" || c.status === "waiting" ? { ...c, status: "stopped" as const } : c)),
					}),
					// the stop is the turn's: what it left running stops with it
					...(turn.tasks === undefined ? {} : { tasks: endTasks(turn.tasks, "stopped", at) }),
				})), at))
			})),
			answerGate: ({ id, approve }) => roundTrip(Effect.gen(function* () {
				const w = yield* find(id)
				yield* guard(w)
				if (w.gate === null) return yield* refuse("The agent isn’t waiting on an answer.")
				const then = afterGate.get(id) ?? []
				afterGate.delete(id)
				const command = w.gate.command
				const updated = yield* change(id, (x) => lastTurn({ ...x, gate: null }, (turn) => ({
					...turn,
					items: turn.items.map((item) => item._tag !== "Tools" ? item : {
						...item, calls: item.calls.map((c) => (c.status === "waiting" ? { ...c, status: approve ? "running" as const : "refused" as const } : c)),
					}),
				})))
				const ours = permissionGate.delete(id)
				if (ours) {
					yield* background(id, play(id, approve ? then : [say("I won’t do that. Tell me what to do instead.")]))
				} else if (approve) {
					yield* background(id, play(id, [
						{ _tag: "Do", apply: (x) => lastTurn(terminal(command, "Applying 0042_audit_export_index… done in 1.2s")(x), (turn) => ({
							...turn, items: turn.items.map((item) => item._tag !== "Tools" ? item : { ...item, calls: item.calls.map((c) => (c.status === "running" ? { ...c, status: "succeeded" as const, duration: 1200 } : c)) }),
						})) },
						...then,
					]))
				} else {
					yield* background(id, play(id, [say("I won’t run it. The code is written; tell me what to do instead, or run the migration yourself.")]))
				}
				return updated
			})),
			addComment: ({ id, path, side, line, body }) => roundTrip(Effect.gen(function* () {
				const w = yield* find(id)
				if (!w.files.some((f) => f.path === path)) return yield* refuse(`${path} isn’t in this change.`)
				return yield* change(id, (x) => ({ ...x, comments: [...x.comments, { id: nextId("comment"), path, side, line, body, author: me.name, state: "draft" }] }))
			})),
			markViewed: ({ id, path, viewed }) => roundTrip(Effect.gen(function* () {
				const w = yield* find(id)
				const file = w.files.find((f) => f.path === path)
				if (file === undefined) return yield* refuse(`${path} isn’t in this change.`)
				// a reviewer's own mark: the workspace's activity doesn't move
				const mark = (x: Workspace): Workspace => {
					const { [path]: _, ...rest } = x.viewed ?? {}
					return { ...x, viewed: viewed ? { ...rest, [path]: textFingerprint(file.after) } : rest }
				}
				yield* SubscriptionRef.update(ref, (all) => all.map((x) => (x.id === id ? mark(x) : x)))
				return yield* find(id)
			})),
			deleteComment: ({ id, comment }) => roundTrip(change(id, (x) => ({ ...x, comments: x.comments.filter((c) => !(c.id === comment && c.state === "draft")) }))),
			sendReview: (id) => roundTrip(Effect.gen(function* () {
				const w = yield* find(id)
				yield* guard(w)
				const drafts = w.comments.filter((c) => c.state === "draft")
				if (drafts.length === 0) return yield* refuse("Write a comment on a line first.")
				yield* idle(w)
				const prompt = drafts.map((c) => `${c.path}:${c.line} — ${c.body}`).join("\n")
				yield* change(id, (x) => ({ ...x, comments: x.comments.map((c) => (c.state === "draft" ? { ...c, state: "sent" as const } : c)) }))
				yield* startTurn(id, prompt, "code", w.model, { comments: drafts.length })
				yield* background(id, play(id, [
					...drafts.flatMap((c): ReadonlyArray<Step> => {
						const f = w.files.find((x) => x.path === c.path)
						if (f === undefined) return []
						const lines = f.after.split("\n")
						const at = Math.min(Math.max(c.line, 1), lines.length)
						const indent = lines[at - 1]?.match(/^\s*/u)?.[0] ?? ""
						const mark = c.path.endsWith(".css") || c.path.endsWith(".sql") ? `${indent}/* ${c.body} */` : `${indent}// ${c.body}`
						const after = [...lines.slice(0, at), mark, ...lines.slice(at)].join("\n")
						return [
							doCall({ kind: "read", target: c.path }, 400),
							doCall({ kind: "edit", target: c.path, additions: 1, deletions: 0 }, 1500, (x) => ({
								...writeFile(c.path, f.before, after)(x),
								comments: x.comments.map((k) => (k.id === c.id ? { ...k, state: "addressed" as const, reply: replyTo(c) } : k)),
							})),
						]
					}),
					doCall({ kind: "run", target: "bun test" }, 2000, terminal("bun test", "All tests pass.")),
					say(`Addressed ${drafts.length === 1 ? "your comment" : `all ${drafts.length} comments`}; each thread has my answer.${w.pullRequest?.state === "open" ? " I pushed, so the checks run again." : ""}`),
					{ _tag: "Do", apply: (x) => x.pullRequest?.state === "open" ? { ...x, pullRequest: { ...x.pullRequest, checks: pushed(x) } } : x },
				]).pipe(Effect.andThen(runChecks(id))))
				return yield* find(id)
			})),
			createPullRequest: (id) => roundTrip(Effect.gen(function* () {
				const w = yield* find(id)
				yield* guard(w)
				if (w.pullRequest !== null && w.pullRequest.state !== "closed") return yield* refuse(`#${w.pullRequest.number} is already open.`)
				if (changedFiles(w).length === 0) return yield* refuse("There’s nothing to open a pull request for yet.")
				yield* idle(w)
				const number = counter.pr++
				openedHere.add(id)
				yield* startTurn(id, "Create a pull request.", "code", w.model)
				yield* background(id, play(id, [
					doCall({ kind: "run", target: `git push -u origin ${w.branch}` }, 1200, terminal(`git push -u origin ${w.branch}`, `To fieldwork.dev:${w.repo}.git\n * [new branch]      ${w.branch} -> ${w.branch}`)),
					doCall({ kind: "fetch", target: `Open pull request #${number}`, label: "Opened a pull request" }, 900, (x) => ({
						...x, pullRequest: { number, title: x.title, body: pullRequestBody(x), state: drafts.has(id) ? "draft" : "open", checks: pushed(x), autoFix: false, autoMerge: false, commitMessage: { state: "writing", text: "" } },
					})),
					say(`Opened [#${number}](${pullRequestUrl(w.repo, number)})${drafts.has(id) ? " as a draft" : ""}. The checks are running; turn on Auto-merge to ship it once they pass.`),
				]).pipe(
					Effect.andThen(Effect.forkIn(Effect.ignore(writeCommitMessage(id)), scope)),
					// the host tells routines listening on this repository
					Effect.andThen(Effect.forkIn(Effect.ignore(hostEvent(w.repo, id, { on: "pull_request_opened", number })), scope)),
					Effect.andThen(runChecks(id)),
				))
				return yield* find(id)
			})),
			rerunCheck: ({ id, check }) => roundTrip(Effect.gen(function* () {
				const w = yield* find(id)
				yield* guard(w)
				if (w.pullRequest?.checks.some((c) => c.name === check && c.status === "failed") !== true) return yield* refuse(`${check} hasn’t failed.`)
				const updated = yield* change(id, (x) => x.pullRequest === null ? x : {
					...x, pullRequest: { ...x.pullRequest, checks: x.pullRequest.checks.map((c) => (c.name === check ? { name: c.name, status: "pending" as const, ...(c.required === undefined ? {} : { required: c.required }) } : c)) },
				})
				yield* Effect.forkIn(Effect.ignore(runChecks(id)), scope)
				return updated
			})),
			fixChecks: (id) => roundTrip(Effect.gen(function* () {
				const w = yield* find(id)
				yield* guard(w)
				if (w.pullRequest === null || checksSummary(w.pullRequest.checks).state !== "failed") return yield* refuse("No check has failed.")
				yield* idle(w)
				yield* beginFix(id)
				return yield* find(id)
			})),
			listIssues: () => read(Effect.map(SubscriptionRef.get(settingsRef), (st) => (tracking(st) ? trackerIssues : null))),
			linkIssue: ({ id, key }) => roundTrip(Effect.gen(function* () {
				const w = yield* find(id)
				yield* guard(w)
				if (w.pullRequest === null) return yield* refuse("Open a pull request first.")
				if (!tracking(yield* SubscriptionRef.get(settingsRef))) return yield* refuse(NO_TRACKER)
				const issue = key === null ? null : trackerIssues.find((i) => i.key === key)
				if (issue === undefined) return yield* refuse("That issue is gone.")
				return yield* change(id, (x) => x.pullRequest === null ? x : { ...x, pullRequest: { ...x.pullRequest, issue } })
			})),
			writeIssue: (id) => roundTrip(Effect.gen(function* () {
				const w = yield* find(id)
				yield* guard(w)
				if (w.pullRequest === null) return yield* refuse("Open a pull request first.")
				if (!tracking(yield* SubscriptionRef.get(settingsRef))) return yield* refuse(NO_TRACKER)
				// the tracker numbers it next; it says what the pull request changes
				const issue: TrackerIssue = { key: `FW-${440 + trackerIssues.length}`, title: w.pullRequest.title, state: "open" }
				trackerIssues = [...trackerIssues, issue]
				return yield* change(id, (x) => x.pullRequest === null ? x : { ...x, pullRequest: { ...x.pullRequest, issue } })
			})),
			setAutoFix: ({ id, on }) => roundTrip(Effect.gen(function* () {
				const w = yield* find(id)
				yield* guard(w)
				if (w.pullRequest === null) return yield* refuse("Open a pull request first.")
				const updated = yield* change(id, (x) => x.pullRequest === null ? x : { ...x, pullRequest: { ...x.pullRequest, autoFix: on } })
				if (on && checksSummary(w.pullRequest.checks).state === "failed" && !busyOnBranch(w) && w.gate === null) yield* beginFix(id)
				return updated
			})),
			setAutoMerge: ({ id, on }) => roundTrip(Effect.gen(function* () {
				const w = yield* find(id)
				yield* guard(w)
				if (w.pullRequest === null || w.pullRequest.state !== "open") return yield* refuse("There’s no open pull request to merge.")
				const updated = yield* change(id, (x) => x.pullRequest === null ? x : { ...x, pullRequest: { ...x.pullRequest, autoMerge: on } })
				if (on && checksSummary(w.pullRequest.checks).state === "passed" && w.conflicts.length === 0) {
					yield* Effect.forkIn(Effect.ignore(Effect.andThen(wait(900), mergeNow(id))), scope)
				}
				return updated
			})),
			merge: (id) => roundTrip(Effect.gen(function* () {
				const w = yield* find(id)
				yield* guard(w)
				const pr = w.pullRequest
				if (pr === null || pr.state !== "open") return yield* refuse("There’s no open pull request to merge.")
				if (w.conflicts.length > 0) return yield* refuse(`Resolve the conflicts with ${w.base} first.`)
				const { state } = checksSummary(pr.checks.filter((c) => c.required === true))
				if (state === "failed") return yield* refuse("A required check failed. Fix it before merging.")
				if (state === "pending") return yield* refuse("Required checks are still running. Turn on Auto-merge to merge when they pass.")
				return yield* mergeNow(id)
			})),
			updateBranch: (id) => roundTrip(Effect.gen(function* () {
				const w = yield* find(id)
				yield* guard(w)
				if (w.behind === 0 && w.conflicts.length === 0) return yield* refuse(`${w.branch} is up to date with ${w.base}.`)
				yield* idle(w)
				const conflicts = w.conflicts
				yield* startTurn(id, conflicts.length > 0 ? `Resolve the conflicts with ${w.base}.` : `Bring in the latest ${w.base}.`, "code", w.model)
				yield* background(id, play(id, [
					doCall({ kind: "run", target: `git fetch && git merge origin/${w.base}` }, 1400, terminal(`git merge origin/${w.base}`, conflicts.length > 0
						? conflicts.map((p) => `CONFLICT (content): Merge conflict in ${p}`).join("\n") : "Merge made by the 'ort' strategy.", conflicts.length > 0 ? 1 : 0)),
					...conflicts.flatMap((path): ReadonlyArray<Step> => [
						doCall({ kind: "read", target: path }, 400),
						doCall({ kind: "edit", target: path, additions: 1, deletions: 1 }, 1600, (x) => ({
							...x, files: x.files.map((f) => (f.path === path ? { ...f, before: path === "src/config.ts" ? configMerged : f.before, after: path === "src/config.ts" ? configResolved : f.after } : f)),
						})),
					]),
					doCall({ kind: "run", target: "bun test" }, 1800, terminal("bun test", "All tests pass.")),
					{ _tag: "Do", apply: (x) => ({ ...x, behind: 0, conflicts: [] }) },
					say(conflicts.length > 0
						? `Both branches added a setting to \`${conflicts[0]}\`; I kept both. The branch is up to date with ${w.base} and the tests pass.`
						: `The branch is up to date with ${w.base} and the tests pass.`),
				]))
				return yield* find(id)
			})),
			archive: ({ id, archived }) => roundTrip(Effect.gen(function* () {
				yield* guard(yield* find(id))
				return yield* change(id, (x) => ({ ...x, archived, unread: false }))
			})),
			pullRequestStatuses: (urls) => read(Effect.map(SubscriptionRef.get(ref), (all) => urls.flatMap((url): ReadonlyArray<PullRequestLink> => {
				const w = all.find((x) => x.pullRequest !== null && pullRequestUrl(x.repo, x.pullRequest.number) === url)
				if (w === undefined || w.pullRequest === null) return []
				const pr = w.pullRequest
				return [{ url, repo: w.repo, number: pr.number, title: pr.title, state: pr.state, checks: checksSummary(pr.checks).state, base: w.base }]
			}))),
			reopen: (id) => roundTrip(Effect.gen(function* () {
				const w = yield* find(id)
				yield* guard(w)
				if (!w.archived) return yield* refuse("Only an archived workspace can be reopened.")
				if (w.reopenedAs !== undefined) return yield* refuse("It was reopened already. Open that workspace to keep going.")
				const all = yield* SubscriptionRef.get(ref)
				if (all.some((x) => x.repo === w.repo && x.branch === w.branch && !x.archived)) return yield* refuse(`A workspace already works on ${w.branch}.`)
				const at = yield* now
				const next = `ws-${counter.workspace++}`
				// the branch carries on with its files and its open pull request; the conversation starts fresh
				const pr = w.pullRequest !== null && (w.pullRequest.state === "open" || w.pullRequest.state === "draft") ? w.pullRequest : null
				const reopened: Workspace = {
					id: next, repo: w.repo, title: w.title, branch: w.branch, base: w.base, createdAt: at, updatedAt: at, model: w.model, effort: w.effort,
					...(w.harness === undefined ? {} : { harness: w.harness }), setup: w.setup.map((x) => ({ ...x, state: "done" as const })),
					turns: [], gate: null, files: w.files, comments: [], terminal: [], preview: null, pullRequest: pr, behind: w.behind, conflicts: w.conflicts, queued: [],
					unread: false, archived: false, reopenedFrom: w.id, checkpoints: [{ id: `${next}-cp0`, turn: 0, files: changedFiles(w).length, at }], checkpoint: `${next}-cp0`,
				}
				keep(next, `${next}-cp0`, w.files)
				yield* SubscriptionRef.update(ref, (list) => [reopened, ...list.map((x) => (x.id === id ? { ...x, reopenedAs: next } : x))])
				return reopened
			})),
			setPolicy: ({ id, policy }) => roundTrip(Effect.gen(function* () {
				const w = yield* find(id)
				if (w.owner !== undefined) return yield* refuse(`Only ${w.owner} can change this.`)
				return yield* change(id, (x) => ({ ...x, policy }))
			})),
			markRead: (id) => SubscriptionRef.update(ref, (all) => all.map((w) => (w.id === id && w.unread ? { ...w, unread: false } : w))),

			openChat: ({ id, mode, from }) => roundTrip(Effect.gen(function* () {
				const w = yield* find(id)
				yield* guard(w)
				if (w.archived) return yield* refuse("This workspace is archived. Restore it to keep working.")
				if (chatsOfCount(w) >= 8) return yield* refuse("Eight chats is the most a workspace holds. Close one first.")
				const source = from === undefined ? undefined : chatIn(w, from.chat)
				const upTo = source === undefined || from === undefined ? -1 : source.turns.findIndex((t) => t.id === from.turn)
				if (from !== undefined && upTo === -1) return yield* refuse("That turn is gone, so there's nothing to branch from.")
				if (source !== undefined && source.turns[upTo]?.state === "running") return yield* refuse("Branch once the turn ends.")
				const chat: Chat = {
					id: `chat-${counter.chat++}`,
					title: source === undefined ? `Chat ${chatsOfCount(w) + 1}` : `${source.title} branch`,
					turns: source === undefined ? [] : source.turns.slice(0, upTo + 1),
					queued: [],
					...(mode === undefined ? {} : { mode }),
				}
				return yield* change(id, (x) => ({ ...x, chats: [...(x.chats ?? []), chat] }))
			})),
			unqueue: ({ id, chat = MAIN_CHAT, text }) => roundTrip(Effect.gen(function* () {
				const w = yield* find(id)
				yield* guard(w)
				const at = chatIn(w, chat)?.queued.indexOf(text) ?? -1
				if (at === -1) return yield* refuse("The agent already has that message.")
				return yield* change(id, (x) => withChat(x, chat, (k) => ({ ...k, queued: k.queued.filter((_, i) => i !== at) })))
			})),
			closeChat: ({ id, chat }) => roundTrip(Effect.gen(function* () {
				const w = yield* find(id)
				yield* guard(w)
				if (chat === MAIN_CHAT) return yield* refuse("The first chat stays; archive the workspace instead.")
				if (chatIn(w, chat) === undefined) return yield* refuse("That chat was already closed.")
				const fiber = working.get(workKey(id, chat))
				if (fiber !== undefined) yield* Fiber.interrupt(fiber)
				working.delete(workKey(id, chat))
				return yield* change(id, (x) => ({ ...x, chats: (x.chats ?? []).filter((c) => c.id !== chat) }))
			})),
			stopChat: ({ id, chat }) => chat === MAIN_CHAT ? service.stop(id) : roundTrip(Effect.gen(function* () {
				const w = yield* find(id)
				yield* guard(w)
				const c = chatIn(w, chat)
				if (c === undefined) return yield* refuse("That chat was closed.")
				if (!chatRunning(c)) return yield* refuse("The agent isn’t working right now.")
				const fiber = working.get(workKey(id, chat))
				if (fiber !== undefined) yield* Fiber.interrupt(fiber)
				working.delete(workKey(id, chat))
				return yield* change(id, (x, at) => lastTurn(withChat(x, chat, (k) => ({ ...k, queued: [] })), (turn) => ({
					...turn, state: "stopped", endedAt: at,
					...(turn.tasks === undefined ? {} : { tasks: endTasks(turn.tasks, "stopped", at) }),
					items: turn.items.map((item) => item._tag !== "Tools" ? item : {
						...item, calls: item.calls.map((call) => (call.status === "running" ? { ...call, status: "stopped" as const } : call)),
					}),
				}), chat))
			})),
			listFiles: (id) => roundTrip(Effect.map(find(id), (w) => ({ paths: treeOf(w), truncated: false }))),
			readFile: ({ id, path }) => roundTrip(Effect.gen(function* () {
				const text = textOf(yield* find(id), path)
				return text === null ? yield* refuse(`${path} isn’t in this worktree.`) : text
			})),
			saveFile: ({ id, path, text, base }) => roundTrip(Effect.gen(function* () {
				const w = yield* find(id)
				yield* guard(w)
				if (w.archived || w.pullRequest?.state === "merged") return yield* refuse("This workspace is closed, so its files can’t be changed.")
				yield* idle(w)
				const now = textOf(w, path)
				if (now === null) return yield* refuse(`${path} isn’t in this worktree.`)
				if (textFingerprint(now) !== base) return yield* refuse(`${path} changed since you opened it. Copy your edit, then open it again.`)
				if (now === text) return yield* refuse("Nothing changed.")
				const saved = yield* change(id, (x) => {
					const known = x.files.find((f) => f.path === path)
					return { ...x, files: known === undefined ? [...x.files, { path, before: now, after: text }] : x.files.map((f) => (f.path === path ? { ...f, after: text } : f)) }
				})
				// a push to an open pull request runs its checks again
				if (saved.pullRequest?.state === "open" || saved.pullRequest?.state === "draft") {
					yield* change(id, (x) => (x.pullRequest === null ? x : { ...x, pullRequest: { ...x.pullRequest, checks: pushed(x) } }))
					yield* Effect.forkIn(Effect.ignore(runChecks(id)), scope)
				}
				return yield* find(id)
			})),
			upload: ({ id, file }) => roundTrip(Effect.gen(function* () {
				yield* guard(yield* find(id))
				if (file.size > 20 * 1024 * 1024) return yield* refuse(`${file.name} is over 20 MB.`)
				const url = typeof URL !== "undefined" && typeof URL.createObjectURL === "function" ? URL.createObjectURL(file) : undefined
				return { id: nextId("file"), name: file.name === "" ? "Pasted file" : file.name, type: file.type, size: file.size, ...(url === undefined ? {} : { url }) }
			})),
			editPullRequest: ({ id, title, body }) => roundTrip(Effect.gen(function* () {
				const w = yield* find(id)
				yield* guard(w)
				const pr = w.pullRequest
				if (pr === null || (pr.state !== "open" && pr.state !== "draft")) return yield* refuse("There’s no open pull request to edit.")
				if (title.trim() === "") return yield* refuse("A pull request needs a title.")
				return yield* change(id, (x) => x.pullRequest === null ? x : { ...x, pullRequest: { ...x.pullRequest, title: title.trim(), body: body.trimEnd() } })
			})),
			changeBase: ({ id, base }) => roundTrip(Effect.gen(function* () {
				const w = yield* find(id)
				yield* guard(w)
				const pr = w.pullRequest
				if (pr === null || (pr.state !== "open" && pr.state !== "draft")) return yield* refuse("There’s no open pull request to move.")
				if (pr.movingTo !== undefined) return yield* refuse(`Still moving it to ${pr.movingTo}.`)
				if (base === w.branch) return yield* refuse("A pull request can’t merge into its own branch.")
				if (base === w.base) return yield* refuse(`It already merges into ${base}.`)
				if (!(repos.find((r) => r.id === w.repo)?.branches ?? []).includes(base)) return yield* refuse(`${w.repo} has no branch ${base}.`)
				const asked = yield* change(id, (x) => x.pullRequest === null ? x : { ...x, pullRequest: { ...withoutRefusal(x.pullRequest), movingTo: base } })
				// the host answers on its own time; a release branch takes only hotfixes, so it refuses
				yield* Effect.forkIn(Effect.ignore(Effect.gen(function* () {
					yield* wait(1600)
					const moved = yield* change(id, (x) => {
						if (x.pullRequest === null || x.pullRequest.movingTo !== base) return x
						const { movingTo: _, ...rest } = x.pullRequest
						return base.startsWith("release/")
							? { ...x, pullRequest: { ...rest, baseRefused: `The host refused: ${base} takes only hotfix branches.` } }
							: { ...x, base, behind: 0, conflicts: [], pullRequest: { ...rest, checks: pushed(x) } }
					})
					if (moved.base === base) yield* runChecks(id)
				})), scope)
				return asked
			})),
			editCommitMessage: ({ id, message }) => roundTrip(Effect.gen(function* () {
				const w = yield* find(id)
				yield* guard(w)
				const pr = w.pullRequest
				if (pr === null || (pr.state !== "open" && pr.state !== "draft")) return yield* refuse("There’s no open pull request to merge.")
				const text = message.trim()
				if (text === "") return yield* refuse("A commit message needs a summary line.")
				return yield* change(id, (x) => x.pullRequest === null ? x : { ...x, pullRequest: { ...x.pullRequest, commitMessage: { state: "edited", text } } })
			})),
			renameChat: ({ id, chat, title }) => roundTrip(Effect.gen(function* () {
				const w = yield* find(id)
				yield* guard(w)
				if (chat === MAIN_CHAT) return yield* refuse("The first chat keeps its name.")
				if (chatIn(w, chat) === undefined) return yield* refuse("That chat was closed.")
				const next = title.trim().replace(/\s+/g, " ")
				if (next === "") return yield* refuse("A chat needs a name.")
				if (next.length > 60) return yield* refuse("Keep the name under 60 characters.")
				return yield* change(id, (x) => withChat(x, chat, (c) => ({ ...c, title: next })))
			})),
			// a thumb is the reader's own opinion: anyone who can read the workspace gives one, once the turn has finished
			rate: ({ id, turn, rating }) => roundTrip(Effect.gen(function* () {
				const w = yield* find(id)
				const found = chatsOf(w).flatMap((c) => c.turns).find((t) => t.id === turn)
				if (found === undefined) return yield* refuse("There is no such turn.")
				if (found.state === "running") return yield* refuse("A turn can be rated once it has finished.")
				const rated = (t: Turn): Turn => {
					if (t.id !== turn) return t
					const { feedback: _, ...rest } = t
					return rating === "none" ? rest : { ...t, feedback: rating }
				}
				return yield* change(id, (x) => ({ ...x, turns: x.turns.map(rated), ...(x.chats === undefined ? {} : { chats: x.chats.map((c) => ({ ...c, turns: c.turns.map(rated) })) }) }))
			})),
			// the sample agent takes a moment to read, then writes a point per turn
			catchUp: ({ id, chat, since }) => roundTrip(Effect.gen(function* () {
				const w = yield* find(id)
				const c = chatIn(w, chat)
				if (c === undefined) return yield* refuse("That chat was closed.")
				yield* wait(1400)
				const written = writeCatchUp(c.turns, since)
				return written === null ? yield* refuse("Nothing has finished in this chat yet.") : written
			})),
			hold: ({ id, permission }) => roundTrip(Effect.gen(function* () {
				const w = yield* find(id)
				yield* guard(w)
				const ceiling = (yield* SubscriptionRef.get(settingsRef)).repos.find((r) => r.repo === w.repo)?.permission ?? "accept_edits"
				const problem = holdProblem(ceiling, permission)
				if (problem !== null) return yield* refuse(problem)
				return yield* change(id, ({ permission: _, ...x }) => (permission === ceiling ? x : { ...x, permission }))
			})),
			renameWorkspace: ({ id, title }) => roundTrip(Effect.gen(function* () {
				yield* guard(yield* find(id))
				const next = title.trim().replace(/\s+/g, " ")
				if (next === "") return yield* refuse("A workspace needs a name.")
				if (next.length > 120) return yield* refuse("Keep the name under 120 characters.")
				return yield* change(id, (x) => ({ ...x, title: next }))
			})),
			answerPlan: ({ id, approve, note }) => roundTrip(Effect.gen(function* () {
				const w = yield* find(id)
				yield* guard(w)
				const turn = w.turns.at(-1)
				if (turn?.plan?.state !== "proposed") return yield* refuse("There’s no plan waiting for an answer.")
				if (w.archived) return yield* refuse("This workspace is archived. Restore it to keep working.")
				const text = note?.trim() ?? ""
				if (!approve && text === "") return yield* refuse("Say what should change.")
				const task = turn.prompt
				yield* change(id, (x) => lastTurn(x, (t) => (t.plan === undefined ? t : { ...t, plan: { ...t.plan, state: approve ? "approved" : "revised" } })))
				// the next turn works on the task the plan was for, in Code once approved
				const started = yield* startTurn(id, approve ? "Go ahead with the plan." : text, approve ? "code" : "plan", w.model)
				yield* background(id, play(id, approve ? codeSteps(started, task) : planSteps(started, task, [], [], text)))
				return yield* find(id)
			})),
			restoreCheckpoint: ({ id, checkpoint }) => roundTrip(Effect.gen(function* () {
				const w = yield* find(id)
				yield* guard(w)
				if (w.archived) return yield* refuse("This workspace is archived. Restore it first.")
				if (running(w) || w.gate !== null) return yield* refuse("Stop the agent before you restore a checkpoint.")
				const files = snapshots.get(id)?.get(checkpoint)
				const target = w.checkpoints?.find((c) => c.id === checkpoint)
				if (files === undefined || target === undefined) return yield* refuse("That checkpoint is gone.")
				yield* wait(900)
				const name = target.turn === 0 ? "the start" : `turn ${target.turn}`
				return yield* change(id, (x) => {
					const kept = new Map(files.map((f) => [f.path, f]))
					// a file the checkpoint didn't have goes back to the base, or away if the agent made it
					const back = x.files.flatMap((f) => {
						const k = kept.get(f.path)
						return k !== undefined ? [{ ...f, after: k.after }] : f.before === null ? [] : [{ ...f, after: f.before }]
					})
					const added = files.filter((f) => !x.files.some((g) => g.path === f.path))
					return terminal(`git restore --source=${checkpoint} .`, `Restored the worktree to ${name}.`)({ ...x, files: [...back, ...added], checkpoint, dirty: false })
				})
			})),
			forkWorkspace: ({ id, checkpoint }) => roundTrip(Effect.gen(function* () {
				const w = yield* find(id)
				const files = snapshots.get(id)?.get(checkpoint)
				const target = w.checkpoints?.find((c) => c.id === checkpoint)
				if (files === undefined || target === undefined) return yield* refuse("That checkpoint is gone.")
				yield* wait(900)
				const at = yield* now
				const all = yield* SubscriptionRef.get(ref)
				const taken = new Set(all.map((x) => x.branch))
				const stem = `${w.branch}-${target.turn === 0 ? "start" : `turn-${target.turn}`}`
				let branch = stem
				for (let n = 2; taken.has(branch); n++) branch = `${stem}-${n}`
				const fork = `ws-${counter.workspace++}`
				const start = `${fork}-cp0`
				keep(fork, start, files)
				const workspace: Workspace = {
					id: fork, repo: w.repo, title: `${w.title} (from ${target.turn === 0 ? "the start" : `turn ${target.turn}`})`, branch, base: w.base, createdAt: at, updatedAt: at,
					model: w.model, effort: w.effort, ...(w.harness === undefined ? {} : { harness: w.harness }), setup: [], turns: [], gate: null, files: [...files], comments: [],
					terminal: [{ id: nextId("term"), cwd: cwd(w), command: `git switch -c ${branch} ${checkpoint}`, exitCode: 0, output: [{ text: `Switched to a new branch '${branch}'` }] }],
					preview: null, pullRequest: null, behind: w.behind, conflicts: [], queued: [], unread: false, archived: false,
					checkpoints: [{ id: start, turn: 0, files: files.filter((f) => f.before !== f.after).length, at }], checkpoint: start,
				}
				yield* SubscriptionRef.update(ref, (list) => [workspace, ...list])
				return workspace
			})),
			budget: SubscriptionRef.get(budgetRef),
			setBudgetAlerts: (alerts) => roundTrip(Effect.gen(function* () {
				const problem = alertsProblem(alerts)
				if (problem !== null) return yield* refuse(problem)
				return yield* SubscriptionRef.updateAndGet(budgetRef, (b) => ({ ...b, alerts: [...new Set(alerts)].sort((x, y) => x - y) }))
			})),
			routines: Stream.unwrap(read(Effect.succeed(SubscriptionRef.changes(routinesRef)))),
			saveRoutine: (draft) => roundTrip(Effect.gen(function* () {
				const problem = draftProblem(draft, Date.parse(yield* now))
				if (problem !== null) return yield* refuse(problem)
				if (!repos.some((r) => r.id === draft.repo)) return yield* refuse("Choose a repository.")
				const fields = { repo: draft.repo, name: draft.name.trim(), prompt: draft.prompt.trim(), trigger: triggerOf(draft), model: draft.model, effort: draft.effort, reuse: draft.reuse }
				if (draft.id === "") {
					const routine: Routine = { id: nextId("routine"), owner: me.id, ownerName: me.name, ...fields, on: true, refusals: 0, runs: [] }
					yield* SubscriptionRef.update(routinesRef, (all) => [routine, ...all])
					return routine
				}
				const was = yield* routineOf(draft.id)
				if (!mayChange(was, me.id)) return yield* refuse(`Only ${was.ownerName} changes this routine: it runs as them.`)
				if (draft.repo !== was.repo) return yield* refuse("A routine stays on its repository. Make a new one for another.")
				yield* putRoutine(was.id, (r) => ({ ...r, ...fields }))
				return yield* routineOf(was.id)
			})),
			actOnRoutine: ({ id, act }) => roundTrip(Effect.gen(function* () {
				const r = yield* routineOf(id)
				const admin = yield* adminOn(r.repo)
				if (act === "off" || act === "delete") {
					if (!mayStop(r, me.id, admin)) return yield* refuse(`Only ${r.ownerName} or an admin of this repository can do that.`)
					if (act === "delete") return yield* SubscriptionRef.update(routinesRef, (all) => all.filter((x) => x.id !== id))
					return yield* putRoutine(id, (x) => ({ ...x, on: false, offReason: x.owner === me.id ? "owner" : "admin" }))
				}
				if (!mayChange(r, me.id)) return yield* refuse(`Only ${r.ownerName} can ${act === "run" ? "run" : "turn on"} this routine: it runs as them.`)
				if (act === "on") return yield* putRoutine(id, ({ offReason: _, ...x }) => ({ ...x, on: true, refusals: 0 }))
				if (!r.on) return yield* refuse("Turn it on first.")
				if (runningOf(r) !== undefined) return yield* refuse("It’s still running. Wait for this run to finish.")
				yield* fire(r, "manual")
			})),
			reviewWithAi: (id) => roundTrip(Effect.gen(function* () {
				const w = yield* find(id)
				yield* guard(w)
				if (changedFiles(w).length === 0) return yield* refuse("There’s nothing to review yet.")
				if (w.aiReview?.state === "running") return yield* refuse("A review is already running.")
				if (w.pullRequest?.state === "merged") return yield* refuse("This change is merged.")
				const updated = yield* change(id, (x) => ({ ...x, aiReview: { state: "running" } }))
				yield* Effect.forkIn(Effect.ignore(Effect.gen(function* () {
					yield* wait(2400)
					const now = yield* find(id)
					const found = aiReviewOf(now)
					yield* change(id, (x) => ({
						...x,
						unread: true,
						// a second review replaces the drafts the first one left
						comments: [...x.comments.filter((c) => !(c.author === AI_REVIEWER && c.state === "draft")), ...found.map((c) => ({ id: nextId("comment"), path: c.path, side: "after" as const, line: c.line, body: c.body, author: AI_REVIEWER, state: "draft" as const }))],
						aiReview: { state: "done", summary: found.length === 0 ? "Nothing to flag. The change reads clean." : `${found.length === 1 ? "One thing" : `${found.length} things`} to look at. Delete what you disagree with, then send the rest to the agent.` },
					}))
				})), scope)
				return updated
			})),
		}
		return Workspaces.of(service)
	}))
}

/**
 * Your runner, for the studio to build `Workspaces` from: provide it once at the app's root,
 * `Layer.succeed(WorkspacesBackend, Layer.effect(Workspaces, makeMyRunner))`, and every page uses
 * it, with no edit to this file. The sample runs until one is provided.
 */
export const WorkspacesBackend: Context.Reference<Layer.Layer<Workspaces>> = Context.Reference<Layer.Layer<Workspaces>>("agent-studio/WorkspacesBackend", {
	defaultValue: () => Workspaces.sample,
})

/** The implementation the app runs: the `WorkspacesBackend` provided at the root, or the sample. */
export const WorkspacesLive: Layer.Layer<Workspaces> = Layer.unwrap(Effect.map(Effect.service(WorkspacesBackend), (backend) => backend))
