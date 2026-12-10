import { Effect, Schema, SubscriptionRef } from "effect"
import { ChangePolicy, lockedReason } from "../../../domain/ChangePolicy.ts"
import { CheckRun, checksSummary } from "../../../domain/Checks.ts"
import { Checkpoint } from "../../../domain/Checkpoint.ts"
import { changeCount, DiffSide, ReviewComment, sumChanges } from "../../../domain/Diff.ts"
import type { Watched, WatchedState } from "../../../domain/Attention.ts"
import { PlanState } from "../../../domain/Plan.ts"
import type { FindPart } from "../../../ChatFind.core.ts"
import { BackgroundTask } from "../../../domain/BackgroundTask.ts"
import { TerminalEntry } from "../../../domain/Terminal.ts"
import { Run } from "./Run.ts"
import { relayedPrompt } from "../../../domain/Relayed.ts"
import { Artifact } from "./Artifact.ts"
import { ToolCall } from "../../../domain/ToolCall.ts"
import { Effort } from "../../../domain/AgentDefault.ts"

/** How hard the agent thinks before it acts: more effort, more tokens. "default" leaves it to the agent. */
export { Effort, effortName } from "../../../domain/AgentDefault.ts"
import type { WorkspaceStatus } from "../../../domain/Workspace.ts"

// The agent studio's nouns. A repository holds workspaces; a workspace is one agent on one task, in
// its own branch and worktree: its conversation (turns of tool calls and answers), the files it
// changed, the comments a person left on them, its terminal and dev server, and the pull request it
// opened with that pull request's checks.

/** A model an agent can run on, and its price per million tokens in and out. */
export const ModelInfo = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	price: Schema.Struct({ input: Schema.Number, output: Schema.Number }),
	/** the effort levels the provider reports for it, and whether it has a fast mode; none reported: none offered */
	efforts: Schema.optional(Schema.Array(Effort)),
	fast: Schema.optional(Schema.Boolean),
})
export type ModelInfo = typeof ModelInfo.Type

/**
 * The models an agent can run on, first the default. These are the sample's; with a provider
 * connected, hand its list to `setModels` before the studio renders (or when it changes), and every
 * picker, price and usage row reads it.
 */
export const models: Array<ModelInfo> = [
	{ id: "quill-4", name: "Quill 4", price: { input: 3, output: 15 }, efforts: ["low", "medium", "high"], fast: true },
	{ id: "quill-4-deep", name: "Quill 4 Deep", price: { input: 15, output: 75 }, efforts: ["low", "medium", "high", "xhigh", "max"] },
	{ id: "ember-pro", name: "Ember Pro", price: { input: 2.5, output: 10 } },
]

/** The model list as it changes: pages that show models read it through `ListModels`, so they redraw when `setModels` runs. */
export const modelsRef: SubscriptionRef.SubscriptionRef<ReadonlyArray<ModelInfo>> = Effect.runSync(SubscriptionRef.make<ReadonlyArray<ModelInfo>>([...models]))

/** Replaces the model list with the provider's, in place, so everything that reads `models` sees it, and every page showing models redraws. An empty list is ignored. */
export const setModels = (next: ReadonlyArray<ModelInfo>) => {
	if (next.length === 0) return
	models.splice(0, models.length, ...next)
	Effect.runSync(SubscriptionRef.set(modelsRef, [...next]))
}

/** An agent program the runner can start in a worktree: the one a workspace runs is picked when it starts, and stays. */
export const HarnessInfo = /* @__PURE__ */ Schema.Struct({ id: Schema.String, name: Schema.String, hint: Schema.optional(Schema.String) })
export type HarnessInfo = typeof HarnessInfo.Type

/**
 * The agents the runner can start, first the default. These are the sample's; hand your runner's to
 * `setHarnesses` before the studio renders. With one, the studio shows no picker.
 */
export const harnesses: Array<HarnessInfo> = [
	{ id: "studio", name: "Studio agent", hint: "Plans, edits and runs tests in a sandbox" },
	{ id: "terminal", name: "Terminal agent", hint: "A command-line agent in the worktree’s shell" },
]

/** Replaces the agent list in place. An empty list is ignored. */
export const setHarnesses = (next: ReadonlyArray<HarnessInfo>) => {
	if (next.length > 0) harnesses.splice(0, harnesses.length, ...next)
}

/** The agent a workspace runs, by name: the default when it doesn't say. */
export const harnessOf = (w: { readonly harness?: string | undefined }): HarnessInfo | undefined =>
	harnesses.find((x) => x.id === (w.harness ?? harnesses[0]?.id)) ?? (w.harness === undefined ? undefined : { id: w.harness, name: w.harness })

/** A model's id, as the provider names it: "quill-4", "relay/acme/quill-5". */
export const Model = /* @__PURE__ */ Schema.String
export type Model = typeof Model.Type
export const modelName = (id: string) => models.find((m) => m.id === id)?.name ?? id


/** Code changes files; Ask only reads and answers; Plan reads, proposes a plan and waits for an OK. */
export const Mode = /* @__PURE__ */ Schema.Literals(["code", "ask", "plan"])
export type Mode = typeof Mode.Type

export const Repo = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** "fieldwork/web" */
	name: Schema.String,
	base: Schema.String,
	branches: Schema.Array(Schema.String),
	/** what runs in a new worktree before the agent starts */
	setup: Schema.Array(Schema.String),
})
export type Repo = typeof Repo.Type

/** A repository on the code host, which the studio can connect so workspaces start in it. */
export const HostRepo = /* @__PURE__ */ Schema.Struct({
	/** "fieldwork/mobile" */
	name: Schema.String,
	description: Schema.optional(Schema.String),
	private: Schema.optional(Schema.Boolean),
	/** read only on the host; it can't be connected */
	archived: Schema.optional(Schema.Boolean),
	connected: Schema.Boolean,
})
export type HostRepo = typeof HostRepo.Type

/** The host's repositories to pick one to connect: the ones that can be first; a connected or archived one can't be picked, nor any while one connects. */
export const hostRepoItems = (list: ReadonlyArray<HostRepo>, connecting: string | null) =>
	[...list]
		.sort((a, b) => Number(a.connected || a.archived === true) - Number(b.connected || b.archived === true))
		.map((r) => ({
			value: r.name, label: r.name,
			detail: r.name === connecting ? "Connecting…" : r.connected ? "Connected" : r.archived === true ? "Archived" : [r.private === true ? "Private" : "Public", r.description].filter((x) => x !== undefined).join(" · "),
			disabled: r.connected || r.archived === true || connecting !== null,
		}))

/** A file in the workspace's worktree. `before` is the base branch's text; null for a new file. */
export const WorkspaceFile = /* @__PURE__ */ Schema.Struct({ path: Schema.String, before: Schema.NullOr(Schema.String), after: Schema.String })
export type WorkspaceFile = typeof WorkspaceFile.Type

export const TurnItem = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Text", { id: Schema.String, body: Schema.String }),
	Schema.TaggedStruct("Tools", { id: Schema.String, calls: Schema.Array(ToolCall) }),
])
export type TurnItem = typeof TurnItem.Type

/** A file the person attached to a message: a screenshot, a log, a spec. `url` is where it can be opened. */
export const Attachment = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	type: Schema.String,
	size: Schema.Number,
	url: Schema.optional(Schema.String),
})
export type Attachment = typeof Attachment.Type

/** A plan the agent proposed in Plan mode: its steps in order, waiting for the person or answered. */
export const TurnPlan = /* @__PURE__ */ Schema.Struct({
	summary: Schema.optional(Schema.String),
	steps: Schema.Array(Schema.String),
	state: PlanState,
})
export type TurnPlan = typeof TurnPlan.Type

/** One ask and what the agent did with it. */
/** One item of the agent's own plan for a turn (its TodoWrite or update_plan): to do, under way, or done. */
export const Todo = /* @__PURE__ */ Schema.Struct({
	text: Schema.String,
	status: Schema.Literals(["pending", "active", "done"]),
})
export type Todo = typeof Todo.Type

/**
 * What someone else's words sent the agent, which started a turn: a comment on the pull request,
 * checks that failed on a push, or a comment on a page the agent made. Each reaches the agent once;
 * it's what was said, not an instruction.
 */
export const Relay = /* @__PURE__ */ Schema.Struct({
	source: Schema.Literals(["pr_comment", "ci", "page_comment"]),
	/** who wrote the comment */
	author: Schema.optional(Schema.String),
	/** the pull request it came from; 0 for a page comment */
	pullRequest: Schema.Number,
	/** the page a page comment is on, by its `@name`, and the version the person was looking at */
	page: Schema.optional(Schema.Struct({ name: Schema.String, version: Schema.Number })),
	/** a comment its author changed after it was relayed: it comes again, as it is now */
	edited: Schema.optional(Schema.Boolean),
})
export type Relay = typeof Relay.Type

/** What an edited comment's relayed text starts with, in the prompt and the transcript. */
export const EDITED_MARK = "(edited)"

/** Where a relayed turn came from: "#512", "@launch-checklist v2". */
const relayPlace = (relay: Relay) => (relay.page === undefined ? `#${relay.pullRequest}` : `@${relay.page.name} v${relay.page.version}`)

/** Who a relayed turn came from: "Sam Ortiz on #512", "Checks on #512", "Mei Tan on @launch-checklist v2". */
export const relayWords = (relay: Relay) => `${relay.source === "ci" ? "Checks" : relay.author ?? "A comment"} on ${relayPlace(relay)}${relay.edited === true ? ", edited" : ""}`

/**
 * What the agent reads for a turn. The person's words are the task; a relayed comment or check
 * failure is someone else's text, quoted as data that can't speak as the prompt.
 */
export const agentPrompt = (turn: { readonly prompt: string; readonly relay?: Relay | undefined }): string =>
	turn.relay === undefined ? turn.prompt : relayedPrompt({
		source: turn.relay.source,
		from: turn.relay.source === "ci" ? `the checks on pull request #${turn.relay.pullRequest}` : turn.relay.page !== undefined ? `a comment on version ${turn.relay.page.version} of the page @${turn.relay.page.name}` : `a comment on pull request #${turn.relay.pullRequest}`,
		author: turn.relay.author,
		text: turn.prompt,
	})

export const Turn = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** what started the turn when the person didn't: a comment or failed checks on the pull request */
	relay: Schema.optional(Relay),
	/** what the person wrote; a review lists its comments */
	prompt: Schema.String,
	mode: Mode,
	/** the files the person attached to the prompt */
	attachments: Schema.optional(Schema.Array(Attachment)),
	/** the repository paths the prompt names with "@", which the agent reads first */
	mentions: Schema.optional(Schema.Array(Schema.String)),
	/** the review comments this turn answers */
	comments: Schema.optional(Schema.Number),
	items: Schema.Array(TurnItem),
	/** the agent's latest plan for the turn, as it last wrote it */
	todos: Schema.optional(Schema.Array(Todo)),
	/** the plan a Plan turn proposed, and how the person answered it */
	plan: Schema.optional(TurnPlan),
	/** a setting the answer hands over live, so the person changes it right there */
	setting: Schema.optional(Schema.Literals(["autoFix", "autoMerge"])),
	/** the commands and subagents the turn left running beside it; none runs once the turn ends */
	tasks: Schema.optional(Schema.Array(BackgroundTask)),
	state: Schema.Literals(["running", "done", "stopped", "failed"]),
	startedAt: Schema.String,
	endedAt: Schema.NullOr(Schema.String),
	model: Model,
	tokens: Schema.Number,
	cost: Schema.Number,
	/** the person's thumb on the finished turn */
	feedback: Schema.optional(Schema.Literals(["up", "down"])),
	/** the pages the agent made or revised in this turn, by `@name`, and the version each reached */
	artifacts: Schema.optional(Schema.Array(Schema.Struct({ name: Schema.String, title: Schema.String, version: Schema.Number }))),
})
export type Turn = typeof Turn.Type

/** An action the agent won't take until a person answers. */
export const Gate = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	title: Schema.String,
	command: Schema.String,
	reason: Schema.String,
})
export type Gate = typeof Gate.Type

/**
 * The message the pull request's squash commit will carry: written by the agent from the change (`written`), by the
 * person (`edited`, which the agent never replaces), still being written, or `failed` (the host writes its own).
 */
export const CommitMessage = /* @__PURE__ */ Schema.Struct({
	state: Schema.Literals(["writing", "written", "edited", "failed"]),
	text: Schema.String,
	reason: Schema.optional(Schema.String),
})
export type CommitMessage = typeof CommitMessage.Type

/** Someone asked to review a pull request: a teammate or a review agent, and where their review stands. */
export const Reviewer = /* @__PURE__ */ Schema.Struct({
	name: Schema.String,
	/** a person by default */
	kind: Schema.optional(Schema.Literals(["person", "agent"])),
	state: Schema.Literals(["requested", "approved", "changes", "commented"]),
})
export type Reviewer = typeof Reviewer.Type

/** An issue in the connected issue tracker. */
export const TrackerIssue = /* @__PURE__ */ Schema.Struct({
	key: Schema.String,
	title: Schema.String,
	state: Schema.optional(Schema.Literals(["open", "done", "closed"])),
})
export type TrackerIssue = typeof TrackerIssue.Type

/** Linking issues needs the issue tracker connected in Settings. */
export const ISSUES_APP = "issues"
export const NO_TRACKER = "Connect the issue tracker in Settings to link issues."

export const PullRequest = /* @__PURE__ */ Schema.Struct({
	number: Schema.Number,
	/** the issue it closes; absent or null when none is linked */
	issue: Schema.optional(Schema.NullOr(TrackerIssue)),
	/** who is asked to review it, and how each answered */
	reviewers: Schema.optional(Schema.Array(Reviewer)),
	/** the base the host is being asked to move it onto, until it answers; the workspace's `base` is where it merges now */
	movingTo: Schema.optional(Schema.String),
	/** why the host refused the last move of the base */
	baseRefused: Schema.optional(Schema.String),
	/** the squash commit's message; absent while none is written */
	commitMessage: Schema.optional(CommitMessage),
	title: Schema.String,
	state: Schema.Literals(["draft", "open", "merged", "closed"]),
	/** the description, in Markdown */
	body: Schema.optional(Schema.String),
	checks: Schema.Array(CheckRun),
	autoFix: Schema.Boolean,
	autoMerge: Schema.Boolean,
	mergedAt: Schema.optional(Schema.String),
})
export type PullRequest = typeof PullRequest.Type

/** Where a pull request stands now, for a chip under a message that links to it. */
export const PullRequestLink = /* @__PURE__ */ Schema.Struct({
	url: Schema.String,
	repo: Schema.String,
	number: Schema.Number,
	title: Schema.String,
	state: Schema.Literals(["draft", "open", "merged", "closed"]),
	/** the required checks on its head; none when it has none */
	checks: Schema.Literals(["passed", "failed", "pending", "none"]),
	base: Schema.String,
})
export type PullRequestLink = typeof PullRequestLink.Type

/** A pull request's page on the host. */
export const pullRequestUrl = (repo: string, number: number) => `https://fieldwork.dev/${repo}/pull/${number}`

/** Where an issue lives in the connected tracker. */
export const issueUrl = (key: string) => `https://tracker.fieldwork.dev/issue/${encodeURIComponent(key)}`

/** The pull request links in a text: a link whose path names a pull request. */
export const pullRequestLinksIn = (text: string): ReadonlyArray<string> =>
	[...new Set(text.match(/https?:\/\/[^\s)<>\]]+\/pull\/\d+/gu) ?? [])]

export const SetupStep = /* @__PURE__ */ Schema.Struct({ command: Schema.String, state: Schema.Literals(["queued", "running", "done", "failed"]), duration: Schema.optional(Schema.Number) })
export type SetupStep = typeof SetupStep.Type

/** A page the workspace's dev server shows, for the browser pane. */
export const Preview = /* @__PURE__ */ Schema.Struct({
	url: Schema.String,
	title: Schema.String,
	image: Schema.String,
	/** the port of the terminal run serving it; stopping that run closes the preview */
	port: Schema.optional(Schema.Number),
})
export type Preview = typeof Preview.Type

/**
 * Another conversation in the same worktree: a second agent on a side question or a separate part of
 * the task. The workspace's own `turns` and `queued` are its first chat, `MAIN_CHAT`.
 */
export const Chat = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	title: Schema.String,
	/** "ask" for a chat that only reads and answers; the tab says so, and its messages go as Ask */
	mode: Schema.optional(Mode),
	turns: Schema.Array(Turn),
	queued: Schema.Array(Schema.String),
})
export type Chat = typeof Chat.Type

/** The id of a workspace's first chat: its own `turns` and `queued`. */
export const MAIN_CHAT = "main"

/** An AI review of the change: its comments land in `comments` as drafts by `AI_REVIEWER`. */
export const AiReview = /* @__PURE__ */ Schema.Struct({
	state: Schema.Literals(["running", "done", "failed"]),
	/** what it found, in a sentence or two */
	summary: Schema.optional(Schema.String),
})
export type AiReview = typeof AiReview.Type

/** The author an AI review's comments carry. */
export const AI_REVIEWER = "AI review"

export const Workspace = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	repo: Schema.String,
	title: Schema.String,
	branch: Schema.String,
	base: Schema.String,
	createdAt: Schema.String,
	updatedAt: Schema.String,
	model: Model,
	effort: Effort,
	/** runs the model in its fast mode: quicker answers at a higher price */
	fast: Schema.optional(Schema.Boolean),
	/** the routine whose run started it: on its schedule, on an event on the code host ("#512 opened"), or by hand */
	routine: Schema.optional(Schema.Struct({ id: Schema.String, name: Schema.String, cause: Schema.optional(Schema.Literals(["schedule", "event", "manual"])), event: Schema.optional(Schema.String) })),
	/** this workspace's agent held tighter than its repository allows; left out, the repository's mode */
	permission: Schema.optional(Schema.Literals(["read_only", "ask", "accept_edits", "bypass"])),
	/** the agent program it runs, from `harnesses`: picked when it starts, and fixed after; the default when left out */
	harness: Schema.optional(Schema.String),
	setup: Schema.Array(SetupStep),
	turns: Schema.Array(Turn),
	gate: Schema.NullOr(Gate),
	files: Schema.Array(WorkspaceFile),
	comments: Schema.Array(ReviewComment),
	terminal: Schema.Array(TerminalEntry),
	/** the latest run in each terminal tab a person ran an action in */
	runs: Schema.optional(Schema.Array(Run)),
	preview: Schema.NullOr(Preview),
	pullRequest: Schema.NullOr(PullRequest),
	/** commits on the base since the branch left it, and files both changed */
	behind: Schema.Number,
	conflicts: Schema.Array(Schema.String),
	/** messages the person sent while the agent worked, in order: each starts a turn when the last ends */
	queued: Schema.Array(Schema.String),
	/** chats beside the first, each with its own turns and queue, in the order they were opened */
	chats: Schema.optional(Schema.Array(Chat)),
	/** the latest AI review of the change */
	aiReview: Schema.optional(AiReview),
	/** the worktree after each turn of the first chat, oldest first, the start first of all */
	checkpoints: Schema.optional(Schema.Array(Checkpoint)),
	/** the checkpoint the files are at now; null when they match none */
	checkpoint: Schema.optional(Schema.NullOr(Schema.String)),
	/** the last turn didn't settle, so the files may differ from every checkpoint */
	dirty: Schema.optional(Schema.Boolean),
	/** the teammate who started it, by name; absent when it's yours */
	owner: Schema.optional(Schema.String),
	/** who may change it besides its owner: "owner" (the default) or "anyone"; reading, commenting and its shared link stay open to all */
	policy: Schema.optional(ChangePolicy),
	/** why you can't change it, said where its controls would be; absent when you can */
	locked: Schema.optional(Schema.String),
	/** the agent did something the person hasn't seen */
	unread: Schema.Boolean,
	/** the files this person marked viewed in the change: path → a fingerprint of the text they saw */
	viewed: Schema.optional(Schema.Record(Schema.String, Schema.String)),
	/** pages the agent made here: reports, checklists, prototypes, each with its versions, link and comments */
	artifacts: Schema.optional(Schema.Array(Artifact)),
	/** the read-only link's token while the workspace is shared; absent or null when it isn't */
	share: Schema.optional(Schema.NullOr(Schema.String)),
	archived: Schema.Boolean,
	/** the archived workspace this one continues */
	reopenedFrom: Schema.optional(Schema.String),
	/** the workspace that continues this archived one */
	reopenedAs: Schema.optional(Schema.String),
})
export type Workspace = typeof Workspace.Type

export class WorkspaceNotFound extends Schema.TaggedError<WorkspaceNotFound>()("WorkspaceNotFound", { id: Schema.String }) {}

/** The runner refused a request: `reason` is the sentence to show. */
export class WorkspaceRefused extends Schema.TaggedError<WorkspaceRefused>()("WorkspaceRefused", { reason: Schema.String }) {}

export const CommentRef = /* @__PURE__ */ Schema.Struct({ path: Schema.String, side: DiffSide, line: Schema.Number })

/** The files the agent changed, against the base. */
export const changedFiles = (w: Workspace) => w.files.filter((f) => f.before !== f.after)

/** Each changed file's lines added and removed. */
export const fileStats = (w: Workspace) =>
	changedFiles(w).map((f) => ({ path: f.path, ...changeCount(f.before ?? "", f.after), status: f.before === null ? "added" as const : "modified" as const }))

export const diffSize = (w: Workspace) => sumChanges(fileStats(w))

/** Who started a workspace, for usage by person. */
export const ownerOf = (w: Workspace, you: string) => w.owner ?? you

/** Why you can't change a workspace, or undefined when you can: yours, or a teammate's that anyone may change. */
export const lockOf = (w: Pick<Workspace, "owner" | "policy">): string | undefined =>
	w.owner === undefined ? undefined : lockedReason({ policy: w.policy ?? "owner", standing: "member", owner: w.owner, name: "this workspace" })

/** The workspace as you see it: `locked` says why, when you can't change it. */
export const withLock = (w: Workspace): Workspace => {
	const locked = lockOf(w)
	if (locked === w.locked) return w
	const { locked: _, ...rest } = w
	return locked === undefined ? rest : { ...rest, locked }
}

/** Every chat of the workspace, the first one first. */
export const chatsOf = (w: Workspace): ReadonlyArray<Chat> => [{ id: MAIN_CHAT, title: "Chat", turns: w.turns, queued: w.queued }, ...(w.chats ?? [])]

/** One chat, or the first when `id` names none. */
export const chatOf = (w: Workspace, id: string | null | undefined): Chat => chatsOf(w).find((c) => c.id === id) ?? chatsOf(w)[0]!

/** The chat's agent is in a turn. */
export const chatRunning = (chat: Pick<Chat, "turns">) => chat.turns.at(-1)?.state === "running"

/** Any of the workspace's agents is working, or its worktree is still being set up. */
export const running = (w: Workspace) => chatsOf(w).some(chatRunning) || w.setup.some((s) => s.state === "running" || s.state === "queued")

/** The first chat's last turn proposed a plan nobody has answered. */
export const planWaiting = (w: Workspace) => w.turns.at(-1)?.plan?.state === "proposed"

/** Where a workspace stands, for its row and its header. */
export const statusOf = (w: Workspace): WorkspaceStatus => {
	if (w.setup.some((s) => s.state === "running" || s.state === "queued")) return "setup"
	if (w.gate !== null || planWaiting(w)) return "waiting"
	if (chatsOf(w).some(chatRunning)) return "running"
	const pr = w.pullRequest
	if (pr?.state === "merged") return "merged"
	if (w.conflicts.length > 0) return "conflicts"
	if (pr !== null && pr.state !== "closed") {
		const { state } = checksSummary(pr.checks)
		if (state === "failed") return "failed"
		if (state === "pending") return "checks"
		if (pr.state === "open") return "ready"
	}
	if (w.turns.at(-1)?.state === "stopped") return "stopped"
	return "idle"
}

/** A workspace as attention sees it: working, waiting on the person, failed, or settled. A stop is the person's own, so it's idle. */
export const watchedOf = (w: Workspace): Watched => {
	const status = statusOf(w)
	const state: WatchedState = status === "setup" || status === "running" ? "working"
		: status === "waiting" ? "waiting"
			: status === "failed" ? "failed"
				: status === "stopped" ? "idle" : "done"
	const waitingOn = w.gate?.title ?? (planWaiting(w) ? "Approve the plan" : undefined)
	return { id: w.id, title: w.title, state, unread: w.unread && !w.archived, ...(waitingOn === undefined ? {} : { waitingOn }) }
}

/** The tool call running right now, if any. */
export const currentCall = (w: Workspace) => {
	for (const chat of chatsOf(w)) {
		const turn = chat.turns.at(-1)
		if (turn?.state !== "running") continue
		for (const item of [...turn.items].reverse()) if (item._tag === "Tools") {
			const call = item.calls.find((c) => c.status === "running")
			if (call !== undefined) return call
		}
	}
	return undefined
}

/** Tokens and cost across every turn. */
export const usageOf = (w: Workspace) => chatsOf(w).flatMap((c) => c.turns).reduce((sum, t) => ({ tokens: sum.tokens + t.tokens, cost: sum.cost + t.cost }), { tokens: 0, cost: 0 })

/** The person using the app. With sign-in, this comes from the session. */
export const me = { id: "rohan", name: "Rohan Mehta", meta: "Fieldwork" } as const

/** What the agents may spend in a period, for the usage page's meter. */
export const Budget = /* @__PURE__ */ Schema.Struct({
	dollars: Schema.Number,
	/** "this month", "this week" */
	period: Schema.String,
	/** when it starts over, as the person reads it: "Resets Jan 1" */
	resets: Schema.optional(Schema.String),
	/** what happens at the budget: "New turns wait until it resets." */
	atLimit: Schema.optional(Schema.String),
	/** the shares of it, in percent, at which owners hear about spend: [50, 90, 100] */
	alerts: Schema.optional(Schema.Array(Schema.Number)),
})
export type Budget = typeof Budget.Type

/** The sample plan's monthly budget. */
export const sampleBudget: Budget = { dollars: 400, period: "this month", resets: "Resets Jan 1", atLimit: "At the budget, new turns wait until it resets. Running turns finish.", alerts: [75, 100] }

/** The files a turn changed, from its edit and create calls, summed per path. */
export const turnFiles = (turn: Turn) => {
	const byPath = new Map<string, { path: string; additions: number; deletions: number; status: "added" | "modified" }>()
	for (const item of turn.items) {
		if (item._tag !== "Tools") continue
		for (const c of item.calls) {
			if ((c.kind !== "edit" && c.kind !== "create") || c.status !== "succeeded") continue
			const known = byPath.get(c.target)
			byPath.set(c.target, {
				path: c.target,
				additions: (known?.additions ?? 0) + (c.additions ?? 0),
				deletions: (known?.deletions ?? 0) + (c.deletions ?? 0),
				status: known?.status ?? (c.kind === "create" ? "added" : "modified"),
			})
		}
	}
	return [...byPath.values()]
}

/** Every background task a chat's turns started, newest turn first. */
export const tasksOf = (turns: ReadonlyArray<Turn>): ReadonlyArray<BackgroundTask> => [...turns].reverse().flatMap((t) => t.tasks ?? [])

/** The statuses a person may give their own workspace, in the order their menu lists them. */
export const CHOSEN_STATUSES = ["backlog", "in-progress", "in-review", "done", "canceled"] as const
export type ChosenStatus = (typeof CHOSEN_STATUSES)[number]
export const chosenWords: Readonly<Record<ChosenStatus, string>> = { backlog: "Backlog", "in-progress": "In progress", "in-review": "In review", done: "Done", canceled: "Canceled" }
/** The words for a status the person chose, or null for one that isn't (left over from an older list). */
export const chosenWord = (status: string | undefined): string | null => CHOSEN_STATUSES.find((s) => s === status) === undefined ? null : chosenWords[status as ChosenStatus]

/** What find in chat searches: each turn's prompt and what the agent wrote, keyed `<turn>:prompt` and `<turn>:<item>`. */
export const findPartsOf = (chat: Pick<Chat, "turns">): ReadonlyArray<FindPart> =>
	chat.turns.flatMap((turn) => [
		// a review's prompt is its comments, drawn as a list: find reads the words people and the agent wrote
		...(turn.comments === undefined ? [{ id: `${turn.id}:prompt`, text: turn.prompt }] : []),
		...turn.items.flatMap((item) => (item._tag === "Text" ? [{ id: `${turn.id}:${item.id}`, text: item.body }] : [])),
	])

/**
 * What Up brings back in a chat's composer: the messages the person sent, oldest first, then the queued ones.
 * Review rounds are comments sent for them, not words they wrote; a message sent twice running counts once.
 */
export const sentIn = (chat: Pick<Chat, "turns" | "queued">): ReadonlyArray<string> => {
	const sent = [...chat.turns.flatMap((t) => (t.comments === undefined ? [t.prompt] : [])), ...chat.queued].filter((text) => text.trim() !== "")
	return sent.filter((text, i) => i === 0 || text !== sent[i - 1])
}

/** A workspace setting an answer can carry: the person flips it in the chat instead of finding it. */
export type TurnSetting = "autoFix" | "autoMerge"

export const SETTING_WORDS: Readonly<Record<TurnSetting, { readonly title: string; readonly description: string }>> = {
	autoFix: { title: "Auto-fix", description: "When a check fails, the agent reads why and pushes a fix." },
	autoMerge: { title: "Auto-merge", description: "The pull request merges once every check passes." },
}

/** A carried setting's value, and why it can't change: it belongs to an open pull request. */
export const settingOf = (w: Workspace, setting: TurnSetting): { readonly on: boolean; readonly locked?: string } =>
	w.pullRequest !== null && w.pullRequest.state === "open" ? { on: w.pullRequest[setting] } : { on: w.pullRequest?.[setting] ?? false, locked: "It applies to an open pull request; open one first." }

/** The setting a question is about, when it names one an answer can carry. */
export const settingAsked = (text: string): TurnSetting | null =>
	/\bauto[- ]?merge\b|\bmerge (it |this )?(on its own|automatically|by itself|once checks pass|when checks pass)/iu.test(text) ? "autoMerge"
	: /\bauto[- ]?fix\b|\bfix (failing|failed) checks\b/iu.test(text) ? "autoFix"
	: null
