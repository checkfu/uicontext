import { Command, Component, Mount, Router, Subscription, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Option, Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../agent/Agent.ts"
import { buttonStyle } from "../../../../Button.ts"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { BranchStrip } from "../../../../BranchStrip.ts"
import { Resizable } from "../../../../Resizable.ts"
import { Checks, checksSummary } from "../../../../Checks.ts"
import { Checkpoints } from "../../../../Checkpoints.ts"
import { BackgroundTasks } from "../../../../BackgroundTasks.ts"
import { addQuote, Composer, MAX_QUOTES, QuoteButton, QuoteSelection, type QuoteSelectionEvent } from "../../../../Composer.ts"
import { ConversationViewport } from "../../../../ConversationViewport.ts"
import { DiffSide } from "../../../../Diff.ts"
import { DiffReview } from "../../../../DiffReview.ts"
import { DiffStat } from "../../../../DiffStat.ts"
import { FileEditor, type FileNode, FileTree } from "../../../../Shell.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { WorkspaceGlyph, statusWords } from "../../../../WorkspaceList.ts"
import { sx, liveRegion } from "../../../../Sx.ts"
import { tint } from "../../../../tints.stylex.ts"
import { color, corner, density, font, leading, motion, space, state, stroke, weight, family } from "../../../../tokens.stylex.ts"
import { since } from "../../../shared/clock.ts"
import { formatCount } from "../../../../domain/Format.ts"
import { FrameIcon } from "../../../../AppFrame.ts"
import { TrackWidth } from "../../../shared/width.ts"
import { Conversation, itemDomId, turnsFrom } from "../../components/Conversation.ts"
import { FindBar, FindHighlights, findMatches, FindShortcut, newestMatch, stepMatch } from "../../../../ChatFind.ts"
import { TurnPlan } from "../../components/TurnPlan.ts"
import { CatchUp, catchUpScope, mayCatchUp, newSince } from "../../domain/CatchUp.ts"
import { ModeSwitch, PillSelect } from "../../components/Pickers.ts"
import { tuned } from "../../../../domain/AgentDefault.ts"
import { AgentPicker } from "../../../../AgentPicker.ts"
import { BrowserPreview } from "../../components/BrowserPreview.ts"
import { ArtifactTabs, closeArtifact, moveArtifact, noArtifactTabs, openArtifact, showArtifact } from "../../../../ArtifactTabs.ts"
import { pageTabs } from "../../domain/Artifact.ts"
import { Prose } from "../../../../Prose.ts"
import { overviewOf } from "../../domain/Reviews.ts"
import { PullRequestOverview } from "../../../../PullRequestOverview.ts"
import { ChangesToolbar } from "../../../../ChangesToolbar.ts"
import { ListIssues } from "../../queries/ListIssues.ts"
import { Attachment, changedFiles, findPartsOf, sentIn, harnesses, harnessOf, chatOf, chatRunning, chatsOf, diffSize, Effort, MAIN_CHAT, Mode, Model, models, planWaiting, running, statusOf, tasksOf, type Workspace, me } from "../../domain/Workspace.ts"
import { type Capabilities, GetCapabilities, noCapabilities } from "../../queries/GetCapabilities.ts"
import { GetSettings } from "../../queries/GetSettings.ts"
import { modeIn, modesUnder } from "../../domain/Settings.ts"
import { ListModels } from "../../queries/ListModels.ts"
import { ReloadStudio } from "../../queries/Reload.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ListCommands } from "../../queries/ListCommands.ts"
import { ListFiles, ReadFile } from "../../queries/ListFiles.ts"
import { artifactHref, homeHref, Pane, routinesHref, sharedHref, StudioRoute, workspaceHref, workspaceRoute } from "../../routes.ts"
import { startedByWords } from "../../domain/Routine.ts"
import { PublicLink } from "../../../../PublicLink.ts"
import { SettingList } from "../../../../SettingList.ts"
import { ChangePolicy, changePolicySetting, isChangePolicy, ownerOrAnyone } from "../../../../domain/ChangePolicy.ts"
import { only } from "../../../../Emit.ts"
import { Menu, type MenuEntry } from "../../../../Menu.ts"
import { emptyArrangement } from "../../../../domain/Arrangement.ts"
import { RunPane } from "../../components/RunPane.ts"
import { SquashMessage } from "../../components/SquashMessage.ts"
import { TargetBranch } from "../../components/TargetBranch.ts"
import { GetRepoActions } from "../../queries/GetRepoActions.ts"
import { textFingerprint, viewedStates } from "../../../../domain/Diff.ts"
import { Arrange, GetArrangement } from "../../queries/GetArrangement.ts"
import { organizeChange, organizeEntries } from "../../components/Organize.ts"
import { Workspaces, WorkspacesLive } from "../../services/Workspaces.ts"
import { localeOf, localeSource, timeZoneOf } from "../../../../Locale.ts"

// `/w/:id`: one workspace. The conversation with its agent on the start side, and a pane beside it:
// the changes to review and comment on, the CI checks, the terminal, the dev server's page and the
// worktree's files. Above the composer the branch strip carries the ship loop: Create PR, the
// checks, Auto-merge, conflicts with the base, and Merge. On a narrow screen the pane takes the
// whole screen, from its own link, and Back returns to the conversation.

/** Everything a person can ask of a workspace, as one Command's argument. */
export const WorkspaceAction = Schema.Union([
	Schema.TaggedStruct("Send", {
		text: Schema.String, mode: Mode, model: Model, effort: Effort,
		chat: Schema.optional(Schema.String), attachments: Schema.optional(Schema.Array(Attachment)), mentions: Schema.optional(Schema.Array(Schema.String)),
	}),
	Schema.TaggedStruct("Stop", {}),
	Schema.TaggedStruct("StopChat", { chat: Schema.String }),
	Schema.TaggedStruct("Unqueue", { text: Schema.String, chat: Schema.optional(Schema.String) }),
	// with `from`, a branch: the new chat starts with that chat's turns up to `turn`
	Schema.TaggedStruct("OpenChat", { from: Schema.optional(Schema.Struct({ chat: Schema.String, turn: Schema.String })) }),
	Schema.TaggedStruct("CloseChat", { chat: Schema.String }),
	Schema.TaggedStruct("EditPullRequest", { title: Schema.String, body: Schema.String }),
	Schema.TaggedStruct("ChangeBase", { base: Schema.String }),
	Schema.TaggedStruct("EditCommitMessage", { message: Schema.String }),
	Schema.TaggedStruct("Rename", { title: Schema.String }),
	Schema.TaggedStruct("RenameChat", { chat: Schema.String, title: Schema.String }),
	Schema.TaggedStruct("Rate", { turn: Schema.String, rating: Schema.Literals(["up", "down", "none"]) }),
	Schema.TaggedStruct("Hold", { permission: Schema.Literals(["read_only", "ask", "accept_edits", "bypass"]) }),
	Schema.TaggedStruct("ReviewWithAi", {}),
	Schema.TaggedStruct("AnswerGate", { approve: Schema.Boolean }),
	Schema.TaggedStruct("Share", { on: Schema.Boolean }),
	Schema.TaggedStruct("AnswerPlan", { approve: Schema.Boolean, note: Schema.optional(Schema.String) }),
	Schema.TaggedStruct("AddComment", { path: Schema.String, side: DiffSide, line: Schema.Number, body: Schema.String }),
	Schema.TaggedStruct("DeleteComment", { comment: Schema.String }),
	Schema.TaggedStruct("MarkViewed", { path: Schema.String, viewed: Schema.Boolean }),
	Schema.TaggedStruct("RunAction", { tab: Schema.Number, action: Schema.String }),
	Schema.TaggedStruct("StopRun", { tab: Schema.Number }),
	Schema.TaggedStruct("SendReview", {}),
	/** `base` is the fingerprint of the text the person saw, so a save never lands over a change they didn't */
	Schema.TaggedStruct("SaveFile", { path: Schema.String, text: Schema.String, base: Schema.String }),
	Schema.TaggedStruct("CreatePullRequest", {}),
	Schema.TaggedStruct("RerunCheck", { check: Schema.String }),
	Schema.TaggedStruct("FixChecks", {}),
	Schema.TaggedStruct("SetAutoFix", { on: Schema.Boolean }),
	Schema.TaggedStruct("SetAutoMerge", { on: Schema.Boolean }),
	Schema.TaggedStruct("Merge", {}),
	Schema.TaggedStruct("UpdateBranch", {}),
	Schema.TaggedStruct("Archive", { archived: Schema.Boolean }),
	Schema.TaggedStruct("Reopen", {}),
	Schema.TaggedStruct("Restore", { checkpoint: Schema.String }),
	Schema.TaggedStruct("Fork", { checkpoint: Schema.String }),
	Schema.TaggedStruct("SetPolicy", { policy: ChangePolicy }),
	Schema.TaggedStruct("LinkIssue", { key: Schema.NullOr(Schema.String) }),
	Schema.TaggedStruct("WriteIssue", {}),
])
export type WorkspaceAction = typeof WorkspaceAction.Type

const stopRequest = (chat: string): string => (chat === MAIN_CHAT ? "Stop" : `stop:${chat}`)

/** The request an action's outcome is filed under: one per kind, and one per check for a re-run. */
const requestOf = (action: WorkspaceAction) => (action._tag === "RerunCheck" ? `rerun:${action.check}` : action._tag === "RunAction" || action._tag === "StopRun" ? `run:${action.tab}` : action._tag === "SetAutoFix" ? "auto-fix" : action._tag === "SetAutoMerge" ? "auto-merge"
	: action._tag === "StopChat" ? `stop:${action.chat}` : action._tag === "CloseChat" ? `close:${action.chat}` : action._tag === "Unqueue" ? `unqueue:${action.text}`
	: action._tag === "Restore" ? `restore:${action.checkpoint}` : action._tag === "Fork" ? `fork:${action.checkpoint}` : action._tag === "SetPolicy" ? "policy" : action._tag === "SaveFile" ? `save:${action.path}` : action._tag === "Rate" ? `rate:${action.turn}` : action._tag === "RenameChat" ? `rename:${action.chat}` : action._tag)

/** A field that opens for editing takes focus with its text selected, so typing replaces it. */
const FocusField = Mount.make("AgentStudio.FocusField", { args: {} }, (node: HTMLInputElement) =>
	Effect.sync(() => {
		node.focus({ preventScroll: true })
		node.select()
		return Component.noop
	}))

/** A file attached in the composer, by its id there: uploading, kept, or refused. */
const Upload = Schema.Union([
	Schema.TaggedStruct("Uploading", { name: Schema.String }),
	Schema.TaggedStruct("Uploaded", { attachment: Attachment }),
	Schema.TaggedStruct("Failed", { name: Schema.String, reason: Schema.String }),
])

/** A message sent while its files were still uploading: it goes once they're kept. */
const HeldSend = Schema.Struct({ chat: Schema.String, text: Schema.String, files: Schema.Array(Schema.String), mentions: Schema.Array(Schema.String) })

export const WorkspacePageMessage = UiSchema.TaggedEnum({
	MeasuredWidth: { wide: Schema.Boolean },
	/** the page is phone-wide: the header's menu carries the panes and the branch's steps */
	MeasuredPhone: { phone: Schema.Boolean },
	SawUnread: {},
	ClickedAction: { action: WorkspaceAction },
	SucceededApplyAction: { request: Schema.String },
	/** a new chat opened: show it */
	OpenedChat: { chat: Schema.String },
	/** the reader scrolled to the top of the turns drawn: draw a page of older ones */
	ReachedStartChat: {},
	/** a workspace started from a checkpoint: go to it */
	Forked: { request: Schema.String, workspace: Schema.String },
	RequestedRestoreCheckpoint: { checkpoint: Schema.String },
	RequestedForkCheckpoint: { checkpoint: Schema.String },
	FailedApplyAction: { request: Schema.String, reason: Schema.String },
	/** a pick from the header menu's Pin, section or Status */
	PickedOrganize: { value: Schema.String, group: Schema.optional(Schema.String) },
	FailedArrange: { reason: Schema.String },
	SentComposer: { text: Schema.String, files: Schema.Array(Schema.String), paths: Schema.Array(Schema.String) },
	AttachedComposer: { added: Schema.Array(Schema.Struct({ id: Schema.String, file: Schema.instanceOf(File) })) },
	SettledUploads: { results: Schema.Array(Schema.Union([
		Schema.TaggedStruct("Uploaded", { key: Schema.String, attachment: Attachment }),
		Schema.TaggedStruct("Failed", { key: Schema.String, reason: Schema.String }),
	])) },
	PickedChat: { chat: Schema.String },
	ClickedNewChat: {},
	ClickedBranch: { turn: Schema.String },
	ClickedCloseChat: { chat: Schema.String },
	ClickedRenameChat: { chat: Schema.String },
	/** Mod+F, or Find in the menu: find words in the open chat */
	OpenedFind: {},
	/** words selected in the chat: a Quote button follows them */
	SelectedQuote: { markdown: Schema.String, x: Schema.Number, y: Schema.Number },
	ClearedQuoteSelection: {},
	/** the selection (or the words Mod+L found) joins the message as a quote */
	QuotedSelection: { markdown: Schema.optional(Schema.String) },
	RemovedQuote: { index: Schema.Int },
	/** "Catch me up": a summary of the chat, or of what finished while the person was away */
	ClickedCatchUp: { whole: Schema.Boolean },
	ReceivedCatchUp: { chat: Schema.String, catchUp: CatchUp },
	FailedCatchUp: { chat: Schema.String, reason: Schema.String },
	DismissedCatchUp: {},
	EditedFind: { query: Schema.String },
	SteppedFind: { by: Schema.Literals([1, -1]) },
	ClosedFind: {},
	EditedChatName: { title: Schema.String },
	SavedChatName: {},
	CancelledChatRename: {},
	OpenedMention: { path: Schema.String },
	/** a changed file's path, pressed in the review: open it where its change starts */
	RequestedOpenReview: { path: Schema.String, line: Schema.Number },
	ClickedAiReview: {},
	ClickedEditPullRequest: {},
	EditedPullRequestTitle: { title: Schema.String },
	EditedPullRequestBody: { body: Schema.String },
	SavedPullRequest: {},
	CancelledPullRequestEdit: {},
	RequestedChangeBase: { base: Schema.String },
	ClickedEditCommitMessage: {},
	EditedCommitMessage: { message: Schema.String },
	SavedCommitMessage: {},
	CancelledCommitMessageEdit: {},
	ClickedRename: {},
	ToggledShare: { open: Schema.Boolean },
	EditedName: { title: Schema.String },
	SavedName: {},
	CancelledRename: {},
	ToggledPlan: { turn: Schema.String, open: Schema.Boolean },
	RequestedStopComposer: {},
	PickedMode: { mode: Mode },
	PickedModel: { model: Schema.String },
	PickedEffort: { effort: Schema.String },
	/** the model and effort the next message runs on, from the agent picker */
	PickedChoice: { model: Schema.String, effort: Schema.String },
	AnsweredGate: { approve: Schema.Boolean },
	AnsweredPlan: { approve: Schema.Boolean, note: Schema.optional(Schema.String) },
	OpenedTurnFile: { path: Schema.String },
	/** a background task's Open: its output in the Tasks pane */
	OpenedTask: { task: Schema.String },
	ReviewedTurn: {},
	ToggledChecks: { open: Schema.Boolean },
	PickedChangesView: { view: Schema.Literals(["files", "commits"]) },
	ClickedClosePane: {},
	RequestedLayoutReview: { layout: Schema.Literals(["unified", "split"]) },
	RequestedViewedReview: { path: Schema.String, viewed: Schema.Boolean },
	PickedRunTab: { tab: Schema.Number },
	PickedRunAction: { name: Schema.String },
	RequestedAddCommentReview: { path: Schema.String, side: DiffSide, line: Schema.Number, body: Schema.String },
	RequestedDeleteCommentReview: { comment: Schema.String },
	RequestedSendReview: {},
	RequestedRerunChecks: { check: Schema.String },
	RequestedAutoFixChecks: { on: Schema.Boolean },
	RequestedAutoMergeChecks: { on: Schema.Boolean },
	RequestedOpenFileTree: { path: Schema.String },
	DismissedError: {},
	ClickedRetry: {},
	/** an agent opens a chat by id: "main" for the first */
	RequestedChat: { chat: Schema.String },
	/** an agent opens a pane: changes, checks, terminal, browser or files */
	RequestedPane: { pane: Pane },
	/** a page the agent made, opened in its own tab in the Pages pane */
	OpenedPage: { name: Schema.String },
	ShowedPageTab: { name: Schema.String },
	ClosedPageTab: { name: Schema.String },
	MovedPageTab: { name: Schema.String, index: Schema.Number },
})
type WorkspacePageMessage = typeof WorkspacePageMessage.Type

export class ApplyWorkspaceAction extends Command.Service<ApplyWorkspaceAction>()("agent-studio/ApplyWorkspaceAction", {
	args: { id: Schema.String, action: WorkspaceAction },
	success: WorkspacePageMessage,
	mode: "queue",
}) {
	static readonly layer = this.toLayer(Workspaces.useSync((ws) => ({ id, action }) => {
		const missing = Effect.fail({ _tag: "WorkspaceRefused", reason: "This runner can’t do that." } as const)
		const run = (): Effect.Effect<unknown, { readonly _tag: string; readonly reason?: string }> => {
			switch (action._tag) {
				case "Send": return ws.send({ id, text: action.text, mode: action.mode, model: action.model, effort: action.effort, chat: action.chat, attachments: action.attachments, mentions: action.mentions })
				case "Stop": return ws.stop(id)
				case "StopChat": return action.chat === MAIN_CHAT ? ws.stop(id) : ws.stopChat === undefined ? missing : ws.stopChat({ id, chat: action.chat })
				case "Unqueue": return ws.unqueue === undefined ? missing : ws.unqueue({ id, chat: action.chat, text: action.text })
				case "OpenChat": return ws.openChat === undefined ? missing : ws.openChat({ id, from: action.from })
				case "CloseChat": return ws.closeChat === undefined ? missing : ws.closeChat({ id, chat: action.chat })
				case "EditPullRequest": return ws.editPullRequest === undefined ? missing : ws.editPullRequest({ id, title: action.title, body: action.body })
				case "ChangeBase": return ws.changeBase === undefined ? missing : ws.changeBase({ id, base: action.base })
				case "EditCommitMessage": return ws.editCommitMessage === undefined ? missing : ws.editCommitMessage({ id, message: action.message })
				case "Rename": return ws.renameWorkspace === undefined ? missing : ws.renameWorkspace({ id, title: action.title })
				case "RenameChat": return ws.renameChat === undefined ? missing : ws.renameChat({ id, chat: action.chat, title: action.title })
				case "Rate": return ws.rate === undefined ? missing : ws.rate({ id, turn: action.turn, rating: action.rating })
				case "Hold": return ws.hold === undefined ? missing : ws.hold({ id, permission: action.permission })
				case "ReviewWithAi": return ws.reviewWithAi === undefined ? missing : ws.reviewWithAi(id)
				case "AnswerGate": return ws.answerGate({ id, approve: action.approve })
				case "Share": return ws.shareWorkspace === undefined ? missing : ws.shareWorkspace({ id, on: action.on })
				case "AnswerPlan": return ws.answerPlan === undefined ? missing : ws.answerPlan({ id, approve: action.approve, note: action.note })
				case "AddComment": return ws.addComment({ id, path: action.path, side: action.side, line: action.line, body: action.body })
				case "DeleteComment": return ws.deleteComment({ id, comment: action.comment })
				case "RunAction": return ws.runAction === undefined ? missing : ws.runAction({ id, tab: action.tab, action: action.action })
				case "StopRun": return ws.stopRun === undefined ? missing : ws.stopRun({ id, tab: action.tab })
				case "MarkViewed": return ws.markViewed === undefined ? missing : ws.markViewed({ id, path: action.path, viewed: action.viewed })
				case "SendReview": return ws.sendReview(id)
				case "SaveFile": return ws.saveFile === undefined ? missing : ws.saveFile({ id, path: action.path, text: action.text, base: action.base })
				case "CreatePullRequest": return ws.createPullRequest(id)
				case "RerunCheck": return ws.rerunCheck({ id, check: action.check })
				case "FixChecks": return ws.fixChecks(id)
				case "SetAutoFix": return ws.setAutoFix({ id, on: action.on })
				case "SetAutoMerge": return ws.setAutoMerge({ id, on: action.on })
				case "Merge": return ws.merge(id)
				case "LinkIssue": return ws.linkIssue === undefined ? missing : ws.linkIssue({ id, key: action.key })
				case "WriteIssue": return ws.writeIssue === undefined ? missing : ws.writeIssue(id)
				case "UpdateBranch": return ws.updateBranch(id)
				case "Archive": return ws.archive({ id, archived: action.archived })
				case "Reopen": return ws.reopen === undefined ? missing : ws.reopen(id)
				case "Restore": return ws.restoreCheckpoint === undefined ? missing : ws.restoreCheckpoint({ id, checkpoint: action.checkpoint })
				case "Fork": return ws.forkWorkspace === undefined ? missing : ws.forkWorkspace({ id, checkpoint: action.checkpoint })
				case "SetPolicy": return ws.setPolicy === undefined ? missing : ws.setPolicy({ id, policy: action.policy })
			}
		}
		const request = requestOf(action)
		return run().pipe(Effect.match({
			onSuccess: (result) => {
				// the chat it opened is the newest one
				const opened = action._tag === "OpenChat" ? (result as Workspace).chats?.at(-1)?.id : undefined
				if (action._tag === "Fork" || action._tag === "Reopen") return WorkspacePageMessage.Forked({ request, workspace: (result as Workspace).id })
				return opened === undefined ? WorkspacePageMessage.SucceededApplyAction({ request }) : WorkspacePageMessage.OpenedChat({ chat: opened })
			},
			onFailure: (error) => WorkspacePageMessage.FailedApplyAction({ request, reason: error._tag === "WorkspaceNotFound" ? "This workspace no longer exists." : (error.reason ?? "That didn’t work.") }),
		}))
	}))
}

/** What became of one attached file: kept, as `attachment`, or refused, with the reason. */
const Uploaded = Schema.Union([
	Schema.TaggedStruct("Uploaded", { key: Schema.String, attachment: Attachment }),
	Schema.TaggedStruct("Failed", { key: Schema.String, reason: Schema.String }),
])

/** Keeps the files the person attached, so the message can carry them. */
export class UploadFiles extends Command.Service<UploadFiles>()("agent-studio/UploadFiles", {
	args: { id: Schema.String, files: Schema.Array(Schema.Struct({ key: Schema.String, file: Schema.instanceOf(File) })) },
	success: WorkspacePageMessage,
	mode: "queue",
}) {
	static readonly layer = this.toLayer(Workspaces.useSync((ws) => ({ id, files }) => Effect.forEach(files, ({ key, file }) => ws.upload === undefined
		? Effect.succeed<typeof Uploaded.Type>({ _tag: "Failed", key, reason: "This runner can’t take files." })
		: ws.upload({ id, file }).pipe(Effect.match({
			onSuccess: (attachment): typeof Uploaded.Type => ({ _tag: "Uploaded", key, attachment }),
			onFailure: (e): typeof Uploaded.Type => ({ _tag: "Failed", key, reason: e._tag === "WorkspaceNotFound" ? "This workspace no longer exists." : e.reason }),
		})), { concurrency: 4 }).pipe(Effect.map((results) => WorkspacePageMessage.SettledUploads({ results })))))
}

/** Asks an agent to catch the person up on a chat, and waits for what it writes. */
export class RunCatchUp extends Command.Service<RunCatchUp>()("agent-studio/RunCatchUp", {
	args: { id: Schema.String, chat: Schema.String, since: Schema.Number },
	success: WorkspacePageMessage,
}) {
	static readonly layer = this.toLayer(Workspaces.useSync((ws) => ({ id, chat, since }) =>
		ws.catchUp === undefined
			? Effect.succeed(WorkspacePageMessage.FailedCatchUp({ chat, reason: "This runner can’t catch you up." }))
			: ws.catchUp({ id, chat, since }).pipe(
				Effect.map((catchUp) => WorkspacePageMessage.ReceivedCatchUp({ chat, catchUp })),
				Effect.catch((e) => Effect.succeed(WorkspacePageMessage.FailedCatchUp({ chat, reason: "reason" in e ? e.reason : "That workspace is gone." }))),
			)))
}

/** Marks the workspace read; silent, since the list shows it. */
export class MarkRead extends Command.Service<MarkRead>()("agent-studio/MarkRead", { args: { id: Schema.String } }) {
	static readonly layer = this.toLayer(Workspaces.useSync((ws) => ({ id }) => ws.markRead(id)))
}

const WorkspacePageProps = Schema.Struct({ id: Schema.String, pane: Schema.optional(Pane), now: Schema.String, timeZone: Schema.String })
type WorkspacePageProps = typeof WorkspacePageProps.Type

const WorkspacePageModel = Schema.Struct({
	wide: Schema.Boolean,
	/** phone-wide: the conversation keeps the screen, and the rest folds into the header's menu */
	phone: Schema.Boolean,
	mode: Schema.NullOr(Mode),
	model: Schema.NullOr(Model),
	effort: Schema.NullOr(Effort),
	layout: Schema.Literals(["unified", "split"]),
	checksOpen: Schema.Boolean,
	/** the changes pane shows the changed files, or the commits (checkpoints) that made them */
	changesView: Schema.optional(Schema.Literals(["files", "commits"])),
	paneHidden: Schema.Boolean,
	file: Schema.NullOr(Schema.String),
	/** the line the open file scrolls to */
	fileLine: Schema.NullOr(Schema.Number),
	/** the background task the Tasks pane shows */
	task: Schema.NullOr(Schema.String),
	/** the chat the conversation shows */
	chat: Schema.String,
	uploads: Schema.Record(Schema.String, Upload),
	held: Schema.NullOr(HeldSend),
	/** the queued messages a Stop in flight takes back */
	taking: Schema.NullOr(Schema.Struct({ chat: Schema.String, text: Schema.String })),
	/** how many Stops gave messages back: each one's handover is new to the composer */
	stops: Schema.Number,
	/** what a Stop took back, by chat, for the composer until it's sent */
	unsent: Schema.Record(Schema.String, Schema.Struct({ id: Schema.String, text: Schema.String })),
	/** the message a Send in flight carries, so a refused one goes back in the field */
	sending: Schema.optional(Schema.NullOr(Schema.Struct({ chat: Schema.String, text: Schema.String }))),
	/** the pull request's title and description, while the person edits them */
	prDraft: Schema.NullOr(Schema.Struct({ title: Schema.String, body: Schema.String })),
	/** the squash commit message, while the person writes it */
	commitDraft: Schema.optional(Schema.NullOr(Schema.String)),
	/** the workspace's name, while the person edits it */
	nameDraft: Schema.NullOr(Schema.String),
	/** find in the open chat: the words, the match shown (reading order), and a count of steps that scroll to it */
	find: Schema.optional(Schema.NullOr(Schema.Struct({ query: Schema.String, index: Schema.Number, token: Schema.Number }))),
	/** words selected in the open chat, with where the Quote button goes */
	selection: Schema.optional(Schema.NullOr(Schema.Struct({ markdown: Schema.String, x: Schema.Number, y: Schema.Number }))),
	/** what the person quoted for the message they're writing, by chat */
	quotes: Schema.optional(Schema.Record(Schema.String, Schema.Array(Schema.String))),
	/** finished turns the person hadn't seen when the workspace opened: "Catch me up" starts after the rest */
	away: Schema.optional(Schema.Number),
	/** "Catch me up" on a chat: being written, ready or failed */
	catchUp: Schema.optional(Schema.NullOr(Schema.Struct({
		chat: Schema.String,
		state: Schema.Literals(["asking", "ready", "failed"]),
		whole: Schema.Boolean,
		summary: Schema.NullOr(CatchUp),
		reason: Schema.String,
	}))),
	/** a chat's name, while the person edits it */
	chatName: Schema.optional(Schema.NullOr(Schema.Struct({ chat: Schema.String, title: Schema.String }))),
	/** the plan the person opened or folded, by turn; otherwise it's open while the turn runs */
	planOpen: Schema.NullOr(Schema.Struct({ turn: Schema.String, open: Schema.Boolean })),
	outcomes: Schema.Record(Schema.String, Outcome),
	/** the Terminal pane's tab: 0 is the agent's commands, 1 to 4 the person's */
	runTab: Schema.optional(Schema.Number),
	/** the action picked for Run, until the person picks another */
	runPick: Schema.optional(Schema.NullOr(Schema.String)),
	/** the share panel under the header is open */
	shareOpen: Schema.Boolean,
	error: Schema.NullOr(Schema.String),
	/** pages of older turns drawn above the newest, for the chat they were drawn for */
	older: Schema.optional(Schema.Struct({ chat: Schema.String, pages: Schema.Number })),
	/** the Pages pane's open tabs and the shown one */
	pageTabs: Schema.optional(Schema.Struct({ open: Schema.Array(Schema.String), current: Schema.String })),
})
type WorkspacePageModel = typeof WorkspacePageModel.Type

const workspaceOf = (result: AsyncResult.AsyncResult<Workspace, unknown>) => (AsyncResult.isSuccess(result) ? result.value : undefined)
const olderKey = (workspace: string, chat: string) => `${workspace}:${chat}`
const olderPages = (model: WorkspacePageModel, key: string) => (model.older?.chat === key ? model.older.pages : 0)

/** The pane beside the conversation on a wide screen, or null when it's closed. */
const paneOf = (model: WorkspacePageModel, props: WorkspacePageProps): Pane | null =>
	props.pane ?? (model.wide && !model.paneHidden ? "changes" : null)

const WorkspaceAgent = Agent.contract({
	component: "WorkspacePage",
	message: WorkspacePageMessage,
	id: (props: WorkspacePageProps) => `agent-studio-workspace:${props.id}`,
	label: (_model: WorkspacePageModel, props) => `Workspace ${props.id}`,
	snapshot: {
		schema: Schema.Struct({ pane: Schema.NullOr(Schema.String), mode: Schema.NullOr(Schema.String), chat: Schema.String }),
		from: (model, props) => ({ pane: paneOf(model, props), mode: model.mode, chat: model.chat }),
	},
	actions: {
		RequestedChat: { description: "Show one of the workspace's chats by id; \"main\" is the first" },
		ClickedNewChat: { description: "Open another chat with its own agent in the same worktree" },
		ClickedBranch: { description: "Open a new chat that starts with the shown chat's turns up to this turn id, to try another way from there" },
		QuotedSelection: { description: "Quote markdown (an answer, or the selected words) in the next message" },
		ClickedAiReview: { description: "Ask an AI to review the change; its comments land as drafts in Changes" },
		RequestedPane: { description: "Show a pane beside the conversation: changes, checks, terminal, browser, files, history (checkpoints), tasks (background commands and subagents) or pages (what the agent made, each in its own tab)" },
		SentComposer: { description: "Send the agent a message; it queues while the agent works" },
		PickedMode: { description: "Code (the agent edits files), Plan (it proposes a plan and waits) or Ask (it reads and answers)" },
		RequestedStopComposer: { description: "Stop the agent where it is" },
		ClickedAction: {
			description: "Ask for a step of the ship loop: CreatePullRequest, EditPullRequest, Rename, ReviewWithAi, Merge, UpdateBranch, FixChecks, SendReview, SetAutoMerge, Archive",
			consequential: (_model, _props, m: { readonly action: WorkspaceAction }) => m.action._tag === "Merge" || m.action._tag === "SetAutoMerge" || m.action._tag === "Archive",
			targetOf: (_model, props, m: { readonly action: WorkspaceAction }) => ({ workspace: props.id, action: m.action._tag }),
		},
	},
})

const narrowQuery = "@container (max-width: 1099px)"

const styles = stylex.create({
	page: { containerType: "inline-size", display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0 },
	measure: { display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0 },
	header: {
		display: "flex",
		flexWrap: { default: "nowrap", "@container (max-width: 480px)": "wrap" },
		rowGap: space.xs,
		alignItems: "center",
		gap: space.md,
		flexShrink: 0,
		minBlockSize: density.header,
		paddingInline: { default: space.xl, "@container (max-width: 639px)": space.lg },
		paddingBlock: space.sm,
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
	},
	back: {
		display: { default: "none", "@container (max-width: 639px)": "grid" },
		placeItems: "center",
		flexShrink: 0,
		inlineSize: density.control,
		blockSize: density.control,
		marginInlineStart: `calc(-1 * ${space.sm})`,
		borderRadius: corner.control,
		color: color.muted,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	nameRow: { display: "flex", alignItems: "center", gap: space.xxs, minWidth: 0 },
	renameButton: { flexShrink: 0, color: color.muted },
	renameForm: { display: "flex", alignItems: "center", gap: space.xs, minWidth: 0 },
	renameField: {
		flexGrow: 1, minWidth: 0, blockSize: density.control, paddingBlock: 0, paddingInline: space.sm, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.control,
		backgroundColor: color.app, color: color.fg, fontFamily: "inherit", fontWeight: weight.medium, fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	titleBox: { display: "flex", flexDirection: "column", flexGrow: 1, flexBasis: 0, minWidth: 0 },
	title: { margin: 0, fontSize: font.sm, fontWeight: weight.medium, lineHeight: leading.label, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	meta: { display: "flex", alignItems: "center", gap: space.sm, minWidth: 0, fontSize: font.meta, color: color.faint, whiteSpace: "nowrap" },
	metaBranch: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", fontFamily: family.mono },
	metaOwner: { flexShrink: 0 },
	metaRoutine: { display: "inline-flex", alignItems: "center", gap: space.xs, minWidth: 0, color: color.muted, textDecoration: "none", outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: stroke.focusGap },
	metaRoutineName: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", fontWeight: weight.medium },
	hideSmall: { display: { default: "inline", "@container (max-width: 560px)": "none" } },
	status: { display: "inline-flex", alignItems: "center", gap: space.xs, flexShrink: 0, fontSize: font.meta, fontWeight: weight.medium, color: color.muted },
	actions: { display: "flex", alignItems: "center", gap: space.xs, flexShrink: 0 },
	paneLinks: { display: { default: "none", [narrowQuery]: "flex" }, gap: space.xs, flexShrink: 0, overflowX: "auto", order: { default: 0, "@container (max-width: 480px)": 3 }, inlineSize: { default: "auto", "@container (max-width: 480px)": "100%" }, marginInlineStart: { default: 0, "@container (max-width: 480px)": `calc(-1 * ${space.md})` } },
	paneLink: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		minBlockSize: density.control,
		paddingInline: space.md,
		borderRadius: corner.pill,
		color: color.muted,
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } },
		fontSize: font.sm,
		fontWeight: weight.medium,
		textDecoration: "none",
		whiteSpace: "nowrap",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	paneLinkLabel: { display: "inline" },
	share: { paddingInline: space.lg, paddingBlockEnd: space.md },
	error: {
		display: "flex",
		alignItems: "center",
		justifyContent: "space-between",
		gap: space.md,
		flexShrink: 0,
		paddingInline: space.xl,
		paddingBlock: space.sm,
		color: color.danger,
		fontSize: font.sm,
		backgroundColor: `color-mix(in srgb, ${color.danger} 8%, ${color.panel})`,
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
	},
	body: { display: "flex", flexGrow: 1, minHeight: 0, minWidth: 0 },
	// fills its panel, so an empty chat keeps the composer at the bottom
	session: { display: "flex", flexDirection: "column", flexGrow: 1, blockSize: "100%", minHeight: 0, minWidth: 0 },
	viewport: { display: "grid", gridTemplateRows: "minmax(0, 1fr)", flexGrow: 1, minHeight: 0, minWidth: 0 },
	catchUp: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm, flexShrink: 0, paddingInline: { default: space.xl, "@container (max-width: 639px)": space.lg }, paddingBlock: space.sm, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	catchUpCard: { display: "grid", gap: space.sm, backgroundColor: color.panel },
	catchUpHead: { display: "flex", alignItems: "center", gap: space.sm, minWidth: 0 },
	catchUpTitle: { display: "inline-flex", alignItems: "center", gap: space.xs, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg },
	catchUpFill: { flexGrow: 1 },
	catchUpText: { margin: 0, fontSize: font.sm, color: color.muted },
	catchUpRetry: { justifySelf: "start" },
	// a long summary scrolls inside the card, so the conversation keeps the screen
	catchUpBody: { fontSize: font.sm, color: color.fg, maxBlockSize: { default: "16rem", "@container (max-width: 639px)": "40dvh" }, overflowY: "auto", overscrollBehavior: "contain", transitionProperty: "opacity", transitionDuration: motion.fast },
	catchUpStale: { opacity: 0.55 },
	catchUpMeta: { margin: 0, fontSize: font.xs, color: color.faint },
	scroll: { paddingInline: { default: space.xl, "@container (max-width: 639px)": space.lg }, paddingBlock: space.xl },
	dock: { display: "flex", flexDirection: "column", gap: space.sm, flexShrink: 0, maxInlineSize: 760 + 32, inlineSize: "100%", marginInline: "auto", paddingInline: { default: space.xl, "@container (max-width: 639px)": space.md }, paddingBlockEnd: { default: space.lg, "@container (max-width: 639px)": space.md } },
	queued: { display: "flex", flexWrap: "wrap", gap: space.xs, margin: 0, padding: 0, listStyle: "none" },
	queuedItem: { display: "inline-flex", alignItems: "center", gap: space.xxs, maxInlineSize: "100%", minWidth: 0, paddingInlineStart: space.md, paddingInlineEnd: space.xxs, paddingBlock: space.xxs, borderRadius: corner.control, borderWidth: stroke.hairline, borderStyle: "dashed", borderColor: color.lineStrong, fontSize: font.sm, color: color.muted },
	queuedText: { minWidth: 0, paddingBlock: space.xxs, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	// one line that scrolls sideways when narrow, so Send keeps its corner; on a phone its end fades
	// out, so a cut pill reads as more to scroll rather than a broken label
	tools: { display: "flex", alignItems: "center", gap: space.xs, flexWrap: "nowrap", minWidth: 0, overflowX: "auto", scrollbarWidth: "none", overscrollBehaviorX: "contain", padding: 3, margin: -3,
		paddingInlineEnd: { default: 3, "@container (max-width: 480px)": 40 },
		maskImage: { default: null, "@container (max-width: 480px)": `linear-gradient(to right, #000 calc(100% - 40px), transparent)` } },
	harness: { paddingInline: space.sm, fontSize: font.xs, color: color.faint, whiteSpace: "nowrap" },
	// as tall as the panel, so the pane's body scrolls and a long log or diff draws only what shows
	pane: { display: "flex", flexDirection: "column", flexGrow: 1, blockSize: "100%", minHeight: 0, minWidth: 0, backgroundColor: color.panel },
	tabs: {
		display: "flex",
		alignItems: "center",
		gap: space.xxs,
		flexShrink: 0,
		minBlockSize: density.header,
		paddingInline: space.md,
		overflowX: "auto",
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
	},
	tab: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.sm,
		flexShrink: 0,
		minBlockSize: density.control,
		paddingInline: space.md,
		borderRadius: corner.pill,
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontSize: font.sm,
		fontWeight: weight.medium,
		textDecoration: "none",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		transitionProperty: "background-color, color",
		transitionDuration: motion.fast,
	},
	tabOn: { color: color.fg, backgroundColor: color.selected },
	badge: { minInlineSize: 18, paddingInline: space.xs, borderRadius: corner.pill, backgroundColor: color.raised, fontSize: font.xs, fontVariantNumeric: "tabular-nums", textAlign: "center", color: color.muted },
	badgeBad: { backgroundColor: tint.dangerSoft, color: color.danger },
	close: { marginInlineStart: "auto", flexShrink: 0 },
	paneBody: { display: "flex", flexDirection: "column", gap: space.md, flexGrow: 1, minHeight: 0, overflow: "auto", overscrollBehavior: "contain", padding: space.lg },
	flush: { padding: 0 },
	// a page the agent made, in its tab: what version, a way to share it, and the page in a sandbox
	madePage: { display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0 },
	pageBar: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md, minBlockSize: density.header, paddingInline: space.lg, borderBlockEndWidth: stroke.hairline, borderBlockEndStyle: "solid", borderBlockEndColor: color.line },
	pageMeta: { fontSize: font.sm, color: color.muted, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	pageFrame: { flexGrow: 1, inlineSize: "100%", minBlockSize: 0, borderWidth: 0, backgroundColor: "white" },
	files: { display: "grid", gridTemplateColumns: { default: "14rem minmax(0, 1fr)", "@container (max-width: 639px)": "minmax(0, 1fr)" }, flexGrow: 1, minHeight: 0 },
	tree: { minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", padding: space.sm, borderInlineEndWidth: stroke.hairline, borderInlineEndStyle: "solid", borderInlineEndColor: color.line, display: { default: "block", "@container (max-width: 639px)": "none" } },
	editor: { minWidth: 0, minHeight: 0, overflow: "auto", overscrollBehavior: "contain", padding: space.md },
	pr: { display: "flex", alignItems: "center", gap: space.md, flexWrap: "wrap" },
	loading: { padding: space.xl },
	hint: { margin: 0, fontSize: font.sm, color: color.muted },
	blocked: { opacity: state.disabled, cursor: "not-allowed" },
	notice: { color: color.fg, backgroundColor: `color-mix(in srgb, ${color.info} 8%, ${color.panel})` },
	prLink: { display: { default: "inline-flex", "@container (max-width: 520px)": "none" } },
	chats: { display: "flex", alignItems: "center", gap: space.xxs, flexShrink: 0, minWidth: 0, overflowX: "auto", paddingInline: { default: space.xl, "@container (max-width: 639px)": space.md }, paddingBlock: space.xs, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	chatTab: { display: "inline-flex", alignItems: "center", gap: space.xs, flexShrink: 0, borderRadius: corner.pill, color: color.muted, backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } } },
	chatTabOn: { color: color.fg, backgroundColor: color.selected },
	chatPick: {
		display: "inline-flex", alignItems: "center", gap: space.xs, minBlockSize: density.chip, paddingInline: space.md, borderWidth: 0, borderStyle: "none", borderRadius: corner.pill,
		backgroundColor: "transparent", color: "inherit", font: "inherit", fontSize: font.sm, fontWeight: weight.medium, cursor: "pointer", whiteSpace: "nowrap",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	chatNameField: { inlineSize: "12rem", maxInlineSize: "40vw" },
	chatClose: { marginInlineStart: `calc(-1 * ${space.xs})`, marginInlineEnd: space.xxs },
	chatDot: { inlineSize: 6, blockSize: 6, borderRadius: corner.pill, backgroundColor: color.info },
	chatAsk: { paddingInline: space.xs, borderRadius: corner.pill, fontSize: font.xs, fontWeight: weight.semibold, backgroundColor: tint.infoSoft, color: color.info },
	uploads: { display: "flex", flexWrap: "wrap", gap: space.xs, margin: 0, fontSize: font.xs, color: color.muted },
	prBody: { fontSize: font.sm, color: color.fg, minWidth: 0 },
	prForm: { display: "flex", flexDirection: "column", gap: space.sm },
	prField: {
		inlineSize: "100%", boxSizing: "border-box", paddingInline: space.md, paddingBlock: space.sm, borderRadius: corner.control, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.lineStrong,
		backgroundColor: color.app, color: color.fg, font: "inherit", fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	prTitleField: { fontWeight: weight.semibold, fontSize: { default: font.base, "@media (pointer: coarse)": "1rem" } },
	prBodyField: { minBlockSize: 160, resize: "vertical", fontFamily: family.mono, lineHeight: leading.body },
	prFormActions: { display: "flex", gap: space.xs, justifyContent: "flex-end" },
	review: { display: "flex", alignItems: "center", gap: space.md, flexWrap: "wrap", fontSize: font.sm, color: color.muted },
	reviewText: { flexGrow: 1, flexBasis: 0, minWidth: "12rem", margin: 0 },
	truncated: { margin: 0, padding: space.sm, fontSize: font.xs, color: color.faint },
})

/** The worktree as a tree: every path the runner lists (or the files the agent touched), with what changed marked. */
const fileTree = (w: Workspace, listed: ReadonlyArray<string> | null): ReadonlyArray<FileNode> => {
	interface Dir { readonly dirs: Map<string, Dir>; readonly files: Array<FileNode> }
	const root: Dir = { dirs: new Map(), files: [] }
	const touched = new Map(w.files.map((f) => [f.path, f]))
	for (const path of [...new Set([...(listed ?? []), ...touched.keys()])]) {
		const f = touched.get(path) ?? { path, before: "", after: "" }
		const parts = f.path.split("/")
		let dir = root
		for (const part of parts.slice(0, -1)) {
			const next = dir.dirs.get(part) ?? { dirs: new Map(), files: [] }
			dir.dirs.set(part, next)
			dir = next
		}
		const status = f.before === null ? "added" as const : f.before !== f.after ? "modified" as const : undefined
		dir.files.push({ path: f.path, name: parts.at(-1) ?? f.path, kind: "file", ...(status === undefined ? {} : { status }) })
	}
	const nodes = (dir: Dir, prefix: string): ReadonlyArray<FileNode> => [
		...[...dir.dirs.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([name, child]): FileNode => ({ path: `${prefix}${name}`, name, kind: "dir", children: nodes(child, `${prefix}${name}/`) })),
		...dir.files.sort((a, b) => a.name.localeCompare(b.name)),
	]
	return nodes(root, "")
}

const push = (route: StudioRoute) => Router.push(StudioRoute, route).pipe(Command.asNoop)

/** Sends a message once when the workspace shows unread while it's open, so it reads as read. */
const watchUnread = (id: string, unread: boolean) =>
	Subscription.make("agent-studio-unread", [id, unread], () => (unread ? Stream.make(WorkspacePageMessage.SawUnread()) : Stream.empty))

/** The Send for a message, with the files it carries as the runner kept them; null when there's nothing to send. */
const heldSend = (w: Workspace | undefined, model: Pick<WorkspacePageModel, "uploads" | "mode" | "model" | "effort">, held: typeof HeldSend.Type): WorkspaceAction | null => {
	if (w === undefined) return null
	const chat = chatOf(w, held.chat)
	const attachments = held.files.flatMap((key) => {
		const upload = model.uploads[key]
		return upload?._tag === "Uploaded" ? [upload.attachment] : []
	})
	if (held.text.trim() === "" && attachments.length === 0) return null
	return {
		_tag: "Send", text: held.text, mode: chat.mode ?? model.mode ?? chat.turns.at(-1)?.mode ?? "code", model: model.model ?? w.model, effort: tuned(models, model.model ?? w.model, model.effort ?? w.effort, false).effort,
		...(held.chat === MAIN_CHAT ? {} : { chat: held.chat }),
		...(attachments.length === 0 ? {} : { attachments }),
		...(held.mentions.length === 0 ? {} : { mentions: held.mentions }),
	}
}

export const WorkspacePageNoDeps = Html.component({
	name: "WorkspacePage",
	props: WorkspacePageProps,
	model: WorkspacePageModel,
	message: WorkspacePageMessage,
	reads: { locale: localeSource },
	queries: {
		workspace: { query: GetWorkspace, args: ({ props }) => ({ id: props.id }) },
		capabilities: { query: GetCapabilities, args: () => ({}) },
		// the repository's mode: the loosest one this workspace's agent can be held to
		settings: { query: GetSettings, args: () => ({}) },
		arrangement: { query: GetArrangement, args: () => ({}) },
		models: { query: ListModels, args: () => ({}) },
		// the connected issue tracker's issues, for the pull request's issue bar
		issues: { query: ListIssues, args: () => ({}) },
		// the slash commands the composer offers, from the repository's saved prompts
		actions: { query: GetRepoActions, args: ({ props }) => ({ id: props.id }) },
		commands: { query: ListCommands, args: ({ queries }) => {
			const w = workspaceOf(queries.workspace)
			return w === undefined ? undefined : { repo: w.repo }
		} },
		files: { query: ListFiles, args: ({ props, queries }) => {
			const w = workspaceOf(queries.workspace)
			return w === undefined ? undefined : { id: props.id, touched: w.files.length }
		} },
		// a file the agent didn't touch is read from the worktree when it's opened
		fileText: { query: ReadFile, args: ({ props, model, queries }) => {
			const w = workspaceOf(queries.workspace)
			if (w === undefined || model.file === null || w.files.some((f) => f.path === model.file)) return undefined
			return { id: props.id, path: model.file }
		} },
	},
	// object URLs and uploads in flight don't outlive the page
	restore: (model) => ({ ...model, outcomes: {}, error: null, checksOpen: false, uploads: {}, held: null, taking: null, unsent: {}, sending: null }),
}).make({
	init: () => ({ wide: true, phone: false, mode: null, model: null, effort: null, layout: "unified" as const, checksOpen: false, paneHidden: false, file: null, fileLine: null, task: null, chat: MAIN_CHAT, uploads: {}, held: null, taking: null, stops: 0, unsent: {}, prDraft: null, nameDraft: null, planOpen: null, outcomes: {}, error: null, shareOpen: false }),
	subscriptions: ($) => [WorkspaceAgent($), watchUnread($.props.id, workspaceOf($.queries.workspace)?.unread === true)],
	update: {
		MeasuredWidth: ($, { wide }) => $.evolve({ wide }),
		MeasuredPhone: ($, { phone }) => $.evolve({ phone }),
		// what finished while the person was away is what "Catch me up" starts with, whatever the page marks read
		SawUnread: ($) => $.evolve({ away: $.model.away ?? 1 }).run(MarkRead.make({ id: $.props.id })),
		ClickedAction: ($, { action }) => {
			const request = requestOf(action)
			if ($.model.outcomes[request]?._tag === "Pending") return $.model
			return $.evolve({ outcomes: (o) => ({ ...o, [request]: pending(request) }), error: null, checksOpen: action._tag === "Merge" ? false : $.model.checksOpen })
				.run(ApplyWorkspaceAction.make({ id: $.props.id, action }))
		},
		SucceededApplyAction: ($, { request }) => {
			const taken = $.model.taking !== null && request === stopRequest($.model.taking.chat) ? $.model.taking : null
			return $.evolve({
				outcomes: (o) => ({ ...o, [request]: accepted(request) }),
				// the closed chat's tab goes; show the first
				...(request === `close:${$.model.chat}` ? { chat: MAIN_CHAT } : {}),
				...(request === "EditPullRequest" ? { prDraft: null } : {}),
				...(request === "EditCommitMessage" ? { commitDraft: null } : {}),
				...(request === "Rename" ? { nameDraft: null } : {}),
				...(request === `rename:${$.model.chatName?.chat ?? ""}` ? { chatName: null } : {}),
				...(taken === null ? {} : { taking: null, stops: $.model.stops + 1, unsent: { ...$.model.unsent, [taken.chat]: { id: `stop-${$.model.stops + 1}`, text: taken.text } } }),
			})
		},
		OpenedChat: ($, { chat }) => $.evolve({ chat, outcomes: (o) => ({ ...o, OpenChat: accepted("OpenChat") }) }),
		ReachedStartChat: ($) => {
			const w = workspaceOf($.queries.workspace)
			if (w === undefined) return $.model
			const key = olderKey(w.id, $.model.chat)
			const pages = olderPages($.model, key)
			return turnsFrom(chatOf(w, $.model.chat).turns, pages) === 0 ? $.model : $.evolve({ older: { chat: key, pages: pages + 1 } })
		},
		Forked: ($, { request, workspace }) => $.evolve({ outcomes: (o) => ({ ...o, [request]: accepted(request) }) }).run(push(workspaceRoute(workspace))),
		RequestedRestoreCheckpoint: ($, { checkpoint }) => $.evolve({ outcomes: (o) => ({ ...o, [`restore:${checkpoint}`]: pending(`restore:${checkpoint}`) }), error: null })
			.run(ApplyWorkspaceAction.make({ id: $.props.id, action: { _tag: "Restore", checkpoint } })),
		RequestedForkCheckpoint: ($, { checkpoint }) => $.evolve({ outcomes: (o) => ({ ...o, [`fork:${checkpoint}`]: pending(`fork:${checkpoint}`) }), error: null })
			.run(ApplyWorkspaceAction.make({ id: $.props.id, action: { _tag: "Fork", checkpoint } })),
		FailedApplyAction: ($, { request, reason }) => {
			// a refused message isn't lost: it goes back in its chat's field
			const back = request === "Send" ? $.model.sending ?? null : null
			return $.evolve({
				outcomes: (o) => ({ ...o, [request]: refused(request, reason) }), error: reason,
				// a Stop that didn't happen took nothing back
				...(request === stopRequest($.model.taking?.chat ?? "") ? { taking: null } : {}),
				...(back === null ? {} : { sending: null, stops: $.model.stops + 1, unsent: { ...$.model.unsent, [back.chat]: { id: `back-${$.model.stops + 1}`, text: back.text } } }),
			})
		},
		SentComposer: ($, { text, files, paths }) => {
			const held = { chat: $.model.chat, text, files, mentions: paths }
			// what a Stop gave back has gone out: a field opened later starts empty
			const unsent = Object.fromEntries(Object.entries($.model.unsent).filter(([chat]) => chat !== $.model.chat))
			// the quotes went out with the message
			const quotes = Object.fromEntries(Object.entries($.model.quotes ?? {}).filter(([chat]) => chat !== $.model.chat))
			// files still uploading: the message waits for them
			if (files.some((key) => $.model.uploads[key]?._tag === "Uploading")) return $.evolve({ held, error: null, unsent, quotes })
			const action = heldSend(workspaceOf($.queries.workspace), $.model, held)
			return action === null ? $.evolve({ unsent, quotes }) : $.evolve({ outcomes: (o) => ({ ...o, Send: pending("Send") }), error: null, unsent, quotes, sending: files.length === 0 ? { chat: $.model.chat, text } : null }).run(ApplyWorkspaceAction.make({ id: $.props.id, action }))
		},
		AttachedComposer: ($, { added }) => $.evolve({ uploads: (u) => ({ ...u, ...Object.fromEntries(added.map(({ id, file }) => [id, { _tag: "Uploading" as const, name: file.name }])) }) })
			.run(UploadFiles.make({ id: $.props.id, files: added.map(({ id, file }) => ({ key: id, file })) })),
		SettledUploads: ($, { results }) => {
			const uploads = { ...$.model.uploads }
			const failed: Array<string> = []
			for (const r of results) {
				const was = uploads[r.key]
				const name = was?._tag === "Uploading" ? was.name : "A file"
				uploads[r.key] = r._tag === "Uploaded" ? { _tag: "Uploaded", attachment: r.attachment } : { _tag: "Failed", name, reason: r.reason }
				if (r._tag === "Failed") failed.push(`${name} wasn’t attached: ${r.reason}`)
			}
			const error = failed.length === 0 ? $.model.error : failed.join(" ")
			const held = $.model.held
			if (held === null || held.files.some((f) => uploads[f]?._tag === "Uploading")) return $.evolve({ uploads, error })
			const action = heldSend(workspaceOf($.queries.workspace), { ...$.model, uploads }, held)
			const next = $.evolve({ uploads, held: null, error, ...(action === null ? {} : { outcomes: { ...$.model.outcomes, Send: pending("Send") } }) })
			return action === null ? next : next.run(ApplyWorkspaceAction.make({ id: $.props.id, action }))
		},
		RequestedStopComposer: ($) => {
			const chat = $.model.chat
			const action: WorkspaceAction = chat === MAIN_CHAT ? { _tag: "Stop" } : { _tag: "StopChat", chat }
			// Stop drops the queue: what was waiting goes back in the field rather than vanishing
			const w = workspaceOf($.queries.workspace)
			const queued = (w === undefined ? undefined : chatsOf(w).find((c) => c.id === chat))?.queued ?? []
			const taking = queued.length === 0 ? null : { chat, text: queued.join("\n\n") }
			return $.evolve({ outcomes: (o) => ({ ...o, [requestOf(action)]: pending(requestOf(action)) }), taking })
				.run(ApplyWorkspaceAction.make({ id: $.props.id, action }))
		},
		PickedChat: ($, { chat }) => $.evolve({ chat, mode: null, find: $.model.find == null ? null : { ...$.model.find, index: 0 } }),
		RequestedChat: ($, { chat }) => {
			const w = workspaceOf($.queries.workspace)
			return w !== undefined && chatsOf(w).some((c) => c.id === chat) ? $.evolve({ chat, mode: null }) : $.model
		},
		ClickedNewChat: ($) => $.model.outcomes["OpenChat"]?._tag === "Pending" ? $.model
			: $.evolve({ outcomes: (o) => ({ ...o, OpenChat: pending("OpenChat") }), error: null }).run(ApplyWorkspaceAction.make({ id: $.props.id, action: { _tag: "OpenChat" } })),
		ClickedBranch: ($, { turn }) => $.model.outcomes["OpenChat"]?._tag === "Pending" ? $.model
			: $.evolve({ outcomes: (o) => ({ ...o, OpenChat: pending("OpenChat") }), error: null }).run(ApplyWorkspaceAction.make({ id: $.props.id, action: { _tag: "OpenChat", from: { chat: $.model.chat, turn } } })),
		ClickedCloseChat: ($, { chat }) => $.evolve({ outcomes: (o) => ({ ...o, [`close:${chat}`]: pending(`close:${chat}`) }), error: null })
			.run(ApplyWorkspaceAction.make({ id: $.props.id, action: { _tag: "CloseChat", chat } })),
		OpenedMention: ($, { path }) => $.evolve({ file: path, fileLine: null, paneHidden: false }).run(push(workspaceRoute($.props.id, "files"))),
		RequestedOpenReview: ($, { path, line }) => $.evolve({ file: path, fileLine: line, paneHidden: false }).run(push(workspaceRoute($.props.id, "files"))),
		ClickedAiReview: ($) => $.model.outcomes["ReviewWithAi"]?._tag === "Pending" ? $.model
			: $.evolve({ outcomes: (o) => ({ ...o, ReviewWithAi: pending("ReviewWithAi") }), error: null, paneHidden: false })
				.run(ApplyWorkspaceAction.make({ id: $.props.id, action: { _tag: "ReviewWithAi" } }))
				.run(push(workspaceRoute($.props.id, "changes"))),
		ClickedEditPullRequest: ($) => {
			const pr = workspaceOf($.queries.workspace)?.pullRequest
			return pr === null || pr === undefined ? $.model : $.evolve({ prDraft: { title: pr.title, body: pr.body ?? "" } })
		},
		EditedPullRequestTitle: ($, { title }) => $.model.prDraft === null ? $.model : $.evolve({ prDraft: { ...$.model.prDraft, title } }),
		EditedPullRequestBody: ($, { body }) => $.model.prDraft === null ? $.model : $.evolve({ prDraft: { ...$.model.prDraft, body } }),
		SavedPullRequest: ($) => {
			const draft = $.model.prDraft
			if (draft === null || $.model.outcomes["EditPullRequest"]?._tag === "Pending") return $.model
			if (draft.title.trim() === "") return $.evolve({ error: "A pull request needs a title." })
			return $.evolve({ outcomes: (o) => ({ ...o, EditPullRequest: pending("EditPullRequest") }), error: null })
				.run(ApplyWorkspaceAction.make({ id: $.props.id, action: { _tag: "EditPullRequest", title: draft.title, body: draft.body } }))
		},
		CancelledPullRequestEdit: ($) => $.evolve({ prDraft: null }),
		RequestedChangeBase: ($, { base }) => $.evolve({ outcomes: (o) => ({ ...o, ChangeBase: pending("ChangeBase") }), error: null })
			.run(ApplyWorkspaceAction.make({ id: $.props.id, action: { _tag: "ChangeBase", base } })),
		ClickedEditCommitMessage: ($) => {
			const message = workspaceOf($.queries.workspace)?.pullRequest?.commitMessage
			return $.evolve({ commitDraft: message === undefined || message.state === "failed" ? "" : message.text })
		},
		EditedCommitMessage: ($, { message }) => ($.model.commitDraft === null || $.model.commitDraft === undefined ? $.model : $.evolve({ commitDraft: message })),
		SavedCommitMessage: ($) => {
			const draft = $.model.commitDraft
			if (draft === null || draft === undefined || $.model.outcomes["EditCommitMessage"]?._tag === "Pending") return $.model
			return $.evolve({ outcomes: (o) => ({ ...o, EditCommitMessage: pending("EditCommitMessage") }), error: null })
				.run(ApplyWorkspaceAction.make({ id: $.props.id, action: { _tag: "EditCommitMessage", message: draft } }))
		},
		CancelledCommitMessageEdit: ($) => $.evolve({ commitDraft: null }),
		ToggledShare: ($, { open }) => $.evolve({ shareOpen: open }),
		ClickedRename: ($) => {
			const w = workspaceOf($.queries.workspace)
			return w === undefined ? $.model : $.evolve({ nameDraft: w.title, error: null })
		},
		EditedName: ($, { title }) => $.model.nameDraft === null ? $.model : $.evolve({ nameDraft: title }),
		SavedName: ($) => {
			const draft = $.model.nameDraft
			if (draft === null || $.model.outcomes["Rename"]?._tag === "Pending") return $.model
			if (draft.trim() === "") return $.evolve({ error: "A workspace needs a name." })
			// unchanged: nothing to ask the runner
			if (draft.trim() === workspaceOf($.queries.workspace)?.title) return $.evolve({ nameDraft: null })
			return $.evolve({ outcomes: (o) => ({ ...o, Rename: pending("Rename") }), error: null })
				.run(ApplyWorkspaceAction.make({ id: $.props.id, action: { _tag: "Rename", title: draft } }))
		},
		CancelledRename: ($) => $.evolve({ nameDraft: null }),
		ClickedRenameChat: ($, { chat }) => {
			const w = workspaceOf($.queries.workspace)
			const found = w === undefined ? undefined : chatsOf(w).find((c) => c.id === chat)
			return found === undefined ? $.model : $.evolve({ chat, chatName: { chat, title: found.title }, error: null })
		},
		EditedChatName: ($, { title }) => ($.model.chatName == null ? $.model : $.evolve({ chatName: { ...$.model.chatName, title } })),
		SavedChatName: ($) => {
			const draft = $.model.chatName
			if (draft == null || $.model.outcomes[`rename:${draft.chat}`]?._tag === "Pending") return $.model
			if (draft.title.trim() === "") return $.evolve({ error: "A chat needs a name." })
			const w = workspaceOf($.queries.workspace)
			// unchanged: nothing to ask the runner
			if (w !== undefined && draft.title.trim() === chatsOf(w).find((c) => c.id === draft.chat)?.title) return $.evolve({ chatName: null })
			const request = `rename:${draft.chat}`
			return $.evolve({ outcomes: (o) => ({ ...o, [request]: pending(request) }), error: null })
				.run(ApplyWorkspaceAction.make({ id: $.props.id, action: { _tag: "RenameChat", chat: draft.chat, title: draft.title } }))
		},
		CancelledChatRename: ($) => $.evolve({ chatName: null }),
		OpenedFind: ($) => $.evolve({ find: { query: $.model.find?.query ?? "", index: $.model.find?.index ?? 0, token: ($.model.find?.token ?? 0) + 1 } }),
		EditedFind: ($, { query }) => {
			const w = workspaceOf($.queries.workspace)
			const total = w === undefined ? 0 : findMatches(findPartsOf(chatOf(w, $.model.chat)), query).length
			// a chat is read from its end: a search starts at the newest match
			return $.evolve({ find: { query, index: newestMatch(total), token: ($.model.find?.token ?? 0) + 1 } })
		},
		SteppedFind: ($, { by }) => {
			const w = workspaceOf($.queries.workspace)
			const find = $.model.find
			if (w === undefined || find == null) return $.model
			const total = findMatches(findPartsOf(chatOf(w, $.model.chat)), find.query).length
			return $.evolve({ find: { ...find, index: stepMatch(find.index, by, total), token: find.token + 1 } })
		},
		ClosedFind: ($) => $.evolve({ find: null }),
		SelectedQuote: ($, { markdown, x, y }) => $.evolve({ selection: { markdown, x, y } }),
		ClearedQuoteSelection: ($) => ($.model.selection == null ? $.model : $.evolve({ selection: null })),
		QuotedSelection: ($, { markdown }) => {
			const words = markdown ?? $.model.selection?.markdown ?? ""
			const chat = $.model.chat
			const added = addQuote($.model.quotes?.[chat] ?? [], words)
			if (added.refused) return $.evolve({ selection: null, error: `A message quotes up to ${MAX_QUOTES} passages.` })
			return $.evolve({ selection: null, quotes: { ...$.model.quotes, [chat]: added.quotes } })
		},
		RemovedQuote: ($, { index }) => {
			const chat = $.model.chat
			return $.evolve({ quotes: { ...$.model.quotes, [chat]: ($.model.quotes?.[chat] ?? []).filter((_, i) => i !== index) } })
		},
		ClickedCatchUp: ($, { whole }) => {
			const w = workspaceOf($.queries.workspace)
			if (w === undefined || $.model.catchUp?.state === "asking") return $.model
			const chat = $.model.chat
			const finished = chatOf(w, chat).turns.filter((t) => t.state !== "running").length
			const away = chat === MAIN_CHAT ? ($.model.away ?? 0) : 0
			const since = whole || away === 0 ? 0 : Math.max(0, finished - away)
			return $.evolve({ catchUp: { chat, state: "asking" as const, whole: whole || away === 0, summary: $.model.catchUp?.chat === chat ? $.model.catchUp.summary : null, reason: "" } })
				.run(RunCatchUp.make({ id: $.props.id, chat, since }))
		},
		ReceivedCatchUp: ($, { chat, catchUp }) =>
			$.model.catchUp?.chat === chat ? $.evolve({ catchUp: { ...$.model.catchUp, state: "ready" as const, summary: catchUp, reason: "" } }) : $.model,
		FailedCatchUp: ($, { chat, reason }) =>
			$.model.catchUp?.chat === chat ? $.evolve({ catchUp: { ...$.model.catchUp, state: "failed" as const, reason } }) : $.model,
		DismissedCatchUp: ($) => $.evolve({ catchUp: null }),
		ToggledPlan: ($, { turn, open }) => $.evolve({ planOpen: { turn, open } }),
		PickedMode: ($, { mode }) => $.evolve({ mode }),
		PickedModel: ($, { model }) => (Schema.is(Model)(model) ? $.evolve({ model }) : $.model),
		PickedEffort: ($, { effort }) => (Schema.is(Effort)(effort) ? $.evolve({ effort }) : $.model),
		PickedChoice: ($, { model, effort }) => (Schema.is(Model)(model) && Schema.is(Effort)(effort) ? $.evolve({ model, effort }) : $.model),
		AnsweredGate: ($, { approve }) => $.evolve({ outcomes: (o) => ({ ...o, AnswerGate: pending("AnswerGate") }) })
			.run(ApplyWorkspaceAction.make({ id: $.props.id, action: { _tag: "AnswerGate", approve } })),
		AnsweredPlan: ($, { approve, note }) => $.evolve({ outcomes: (o) => ({ ...o, AnswerPlan: pending(approve ? "approve" : "revise") }) })
			.run(ApplyWorkspaceAction.make({ id: $.props.id, action: { _tag: "AnswerPlan", approve, note } })),
		OpenedTurnFile: ($, { path }) => $.evolve({ file: path, paneHidden: false }).run(push(workspaceRoute($.props.id, "changes"))),
		OpenedTask: ($, { task }) => ($.props.pane === "tasks" ? $.evolve({ task }) : $.evolve({ task, paneHidden: false }).run(push(workspaceRoute($.props.id, "tasks")))),
		ReviewedTurn: ($) => $.evolve({ paneHidden: false }).run(push(workspaceRoute($.props.id, "changes"))),
		RequestedPane: ($, { pane }) => $.evolve({ paneHidden: false }).run(push(workspaceRoute($.props.id, pane))),
		OpenedPage: ($, { name }) => {
			const opened = $.evolve({ pageTabs: (tabs) => openArtifact(tabs ?? noArtifactTabs, name), paneHidden: false })
			return $.props.pane === "pages" ? opened : opened.run(push(workspaceRoute($.props.id, "pages")))
		},
		ShowedPageTab: ($, { name }) => $.evolve({ pageTabs: (tabs) => showArtifact(tabs ?? noArtifactTabs, name) }),
		ClosedPageTab: ($, { name }) => $.evolve({ pageTabs: (tabs) => closeArtifact(tabs ?? noArtifactTabs, name) }),
		MovedPageTab: ($, { name, index }) => $.evolve({ pageTabs: (tabs) => moveArtifact(tabs ?? noArtifactTabs, name, index) }),
		ToggledChecks: ($, { open }) => $.evolve({ checksOpen: open }),
		PickedChangesView: ($, { view }) => $.evolve({ changesView: view }),
		ClickedClosePane: ($) => $.evolve({ paneHidden: true }).run(push(workspaceRoute($.props.id))),
		RequestedLayoutReview: ($, { layout }) => $.evolve({ layout }),
		PickedRunTab: ($, { tab }) => $.evolve({ runTab: tab }),
		PickedRunAction: ($, { name }) => $.evolve({ runPick: name }),
		RequestedViewedReview: ($, { path, viewed }) => $.run(ApplyWorkspaceAction.make({ id: $.props.id, action: { _tag: "MarkViewed", path, viewed } })),
		RequestedAddCommentReview: ($, { path, side, line, body }) => $.run(ApplyWorkspaceAction.make({ id: $.props.id, action: { _tag: "AddComment", path, side, line, body } })),
		RequestedDeleteCommentReview: ($, { comment }) => $.run(ApplyWorkspaceAction.make({ id: $.props.id, action: { _tag: "DeleteComment", comment } })),
		RequestedSendReview: ($) => $.evolve({ outcomes: (o) => ({ ...o, SendReview: pending("SendReview") }), error: null })
			.run(ApplyWorkspaceAction.make({ id: $.props.id, action: { _tag: "SendReview" } })),
		RequestedRerunChecks: ($, { check }) => $.evolve({ outcomes: (o) => ({ ...o, [`rerun:${check}`]: pending(`rerun:${check}`) }) })
			.run(ApplyWorkspaceAction.make({ id: $.props.id, action: { _tag: "RerunCheck", check } })),
		RequestedAutoFixChecks: ($, { on }) => $.run(ApplyWorkspaceAction.make({ id: $.props.id, action: { _tag: "SetAutoFix", on } })),
		RequestedAutoMergeChecks: ($, { on }) => $.run(ApplyWorkspaceAction.make({ id: $.props.id, action: { _tag: "SetAutoMerge", on } })),
		RequestedOpenFileTree: ($, { path }) => $.evolve({ file: path, fileLine: null }),
		DismissedError: ($) => $.evolve({ error: null }),
		PickedOrganize: ($, pick) => {
			const change = organizeChange($.props.id, pick)
			return change === null ? $.model : $.evolve({ error: null }).run(Arrange.make({ change }).pipe(Command.match({
				onSuccess: () => Component.noop,
				onFailure: (e) => WorkspacePageMessage.FailedArrange({ reason: e.reason }),
			})))
		},
		FailedArrange: ($, { reason }) => $.evolve({ error: reason }),
		ClickedRetry: ($) => $.run(ReloadStudio.make()),
	},
	view: (h, model) => {
		const props = h.props
		const result = h.queries.workspace
		const w = workspaceOf(result)
		if (w === undefined) {
			const missing = AsyncResult.isFailure(result) && Option.exists(AsyncResult.error(result), (e) => e._tag === "WorkspaceNotFound")
			return h.div.attrs(sx(styles.page)).children(missing
				? EmptyState(h, { headingLevel: 2, title: "This workspace doesn’t exist", hint: "It may have been deleted, or the link is mistyped.", actions: [h.a.attrs({ href: homeHref() }).children("Start a workspace")] })
				: QueryView(h, result, {
					label: "Loading workspace",
					fill: true,
					loading: () => h.div.attrs(sx(styles.loading)).children(SkeletonList(h, { label: "Loading workspace", shape: "rows", count: 6 })),
					copy: { Unreachable: "Couldn’t load this workspace." },
					retry: WorkspacePageMessage.ClickedRetry(),
					// a loaded workspace is drawn below
					ready: () => null,
				}))
		}
		const status = statusOf(w)
		const can: Capabilities = AsyncResult.isSuccess(h.queries.capabilities) ? h.queries.capabilities.value : noCapabilities
		const modelList = AsyncResult.getOrElse(h.queries.models, () => models)
		const ceiling = AsyncResult.getOrElse(h.queries.settings, () => undefined)?.repos.find((r) => r.repo === w.repo)?.permission ?? "accept_edits"
		const chats = chatsOf(w)
		const chat = chatOf(w, model.chat)
		const onMain = chat.id === MAIN_CHAT
		const setupRunning = w.setup.some((s) => s.state === "running" || s.state === "queued")
		// the first chat's agent holds the branch; another chat's only answers
		const branchBusy = chatRunning(w) || setupRunning
		const busy = running(w)
		const chatBusy = onMain ? branchBusy : chatRunning(chat)
		const returned = model.unsent[chat.id]
		const listed = AsyncResult.isSuccess(h.queries.files) ? h.queries.files.value : null
		const paths = listed?.paths ?? null
		const commands = AsyncResult.isSuccess(h.queries.commands) ? h.queries.commands.value : []
		const pane = paneOf(model, props)
		const changed = changedFiles(w)
		const size = diffSize(w)
		const pr = w.pullRequest
		const checks = pr?.checks ?? []
		const summary = checksSummary(checks)
		const outcome = (request: string) => model.outcomes[request] ?? null
		const pendingOn = (request: string) => outcome(request)?._tag === "Pending"
		const refusedOn = (request: string) => {
			const o = outcome(request)
			return o?._tag === "Refused" ? o.reason : null
		}
		const mode = chat.mode ?? model.mode ?? chat.turns.at(-1)?.mode ?? "code"
		const latest = chat.turns.at(-1)
		const act = (action: WorkspaceAction) => WorkspacePageMessage.ClickedAction({ action })
		const drafts = w.comments.filter((c) => c.state === "draft").length
		// a teammate's workspace you can't change: read it, comment, open its link; the rest is theirs
		const locked = w.locked
		const mayChange = locked === undefined
		const phone = model.phone
		// what the turns left running: every chat's, for the Tasks pane; the open chat's latest turn, above its composer
		const tasks = [...tasksOf(w.turns), ...(w.chats ?? []).flatMap((c) => tasksOf(c.turns))]
		const runningTasks = tasks.filter((x) => x.state === "running").length
		const stopOutcome = (chatId: string) => {
			const o = outcome(chatId === MAIN_CHAT ? "Stop" : `stop:${chatId}`)
			return o === null ? null : { ...o, request: "stop" }
		}

		const paneTabs: ReadonlyArray<{ readonly id: Pane; readonly label: string; readonly icon: Parameters<typeof FrameIcon>[1]; readonly badge?: string; readonly bad?: boolean }> = [
			{ id: "changes", label: "Changes", icon: "files", ...(changed.length > 0 ? { badge: String(changed.length) } : {}) },
			{ id: "checks", label: "Checks", icon: "check", ...(summary.counts.failed > 0 ? { badge: String(summary.counts.failed), bad: true } : {}) },
			{ id: "terminal", label: "Terminal", icon: "terminal" },
			{ id: "browser", label: "Browser", icon: "globe" },
			{ id: "files", label: "Files", icon: "folder" },
			...((w.checkpoints ?? []).length > 0 ? [{ id: "history" as const, label: "Checkpoints", icon: "clock" as const }] : []),
			...(tasks.length > 0 ? [{ id: "tasks" as const, label: "Tasks", icon: "activity" as const, ...(runningTasks > 0 ? { badge: String(runningTasks) } : {}) }] : []),
			...((w.artifacts ?? []).length > 0 ? [{ id: "pages" as const, label: "Pages", icon: "doc" as const, badge: String((w.artifacts ?? []).length) }] : []),
		]

		const mergeBlocked = pr === null || pr.state !== "open" ? "No open pull request" : w.conflicts.length > 0 ? `Resolve the conflicts with ${w.base} first`
			: summary.state === "failed" ? "A check failed" : summary.state === "pending" ? "Checks are still running" : null
		// an archived workspace reads as it ended: nothing in the strip acts on it
		const live = mayChange && !w.archived
		const stripActions = [
			live && can.aiReview && changed.length > 0 && pr?.state !== "merged" && h.button.key("ai-review").attrs({ type: "button", "aria-disabled": w.aiReview?.state === "running" || pendingOn("ReviewWithAi") ? "true" : undefined, title: "An AI reads the change and leaves comments for you to keep or delete", ...sx(...buttonStyle({ size: "sm", emphasis: "outline" })) })
				.on("click", WorkspacePageMessage.ClickedAiReview()).children(w.aiReview?.state === "running" ? "Reviewing…" : "AI review"),
			live && pr === null && changed.length > 0 && !branchBusy && w.gate === null && h.button.key("create").attrs({ type: "button", "aria-disabled": pendingOn("CreatePullRequest") ? "true" : undefined, ...sx(...buttonStyle({ size: "sm", tone: "primary" })) })
				.on("click", act({ _tag: "CreatePullRequest" })).children(pendingOn("CreatePullRequest") ? "Creating…" : "Create PR"),
			pr !== null && pane !== "checks" && h.a.key("view").attrs({ href: workspaceHref(w.id, "checks"), title: `Pull request #${pr.number}`, ...sx(...buttonStyle({ size: "sm", emphasis: "outline", style: styles.prLink })) }).children(`#${pr.number}`),
			live && pr !== null && pr.state === "open" && summary.state === "failed" && !branchBusy && h.button.key("fix").attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "outline" })) })
				.on("click", act({ _tag: "FixChecks" })).children("Fix checks"),
			live && pr !== null && pr.state === "open" && h.button.key("merge").attrs({ type: "button", "aria-disabled": mergeBlocked !== null || pendingOn("Merge") ? "true" : undefined, title: mergeBlocked ?? `Merge into ${w.base}`, ...sx(...buttonStyle({ size: "sm", ...(mergeBlocked === null ? { tone: "primary" as const } : { emphasis: "outline" as const }), style: mergeBlocked === null ? undefined : styles.blocked })) })
				.on("click", act({ _tag: "Merge" })).children(pendingOn("Merge") ? "Merging…" : pr.autoMerge && summary.state === "pending" ? "Merging when green" : "Merge"),
			live && pr?.state === "merged" && !w.archived && h.button.key("archive").attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "outline" })) })
				.on("click", act({ _tag: "Archive", archived: true })).children("Archive"),
		]

		// on a phone a lone chat needs no tab strip: New chat is in the header's menu
		const chatTabs = (can.chats || chats.length > 1) && !(phone && chats.length === 1) && h.div.attrs({ role: "tablist", "aria-label": "Chats", ...sx(styles.chats) }).children(
			chats.map((c) => {
				const on = c.id === chat.id
				const naming = model.chatName?.chat === c.id ? model.chatName : null
				if (naming != null) {
					return h.form.key(c.id).attrs({ "aria-label": `Rename ${c.title}`, ...sx(styles.chatTab, styles.chatTabOn, styles.renameForm) }).on("submit", WorkspacePageMessage.SavedChatName(), { preventDefault: true }).children(
						h.input.attrs({ type: "text", "aria-label": "Chat name", maxlength: "60", size: "16", ...sx(styles.renameField, styles.chatNameField) }).value(naming.title).onMount(FocusField({}))
							.on("input", ({ value }) => WorkspacePageMessage.EditedChatName({ title: value }))
							.on("keydown", ({ key }) => (key === "Escape" ? WorkspacePageMessage.CancelledChatRename() : undefined)),
						h.button.attrs({ type: "submit", "aria-label": "Save name", title: "Save", "aria-disabled": pendingOn(`rename:${c.id}`) ? "true" : undefined, ...sx(...buttonStyle({ size: "sm", emphasis: "ghost", iconOnly: true })) }).children(FrameIcon(h, "check", 13)),
						h.button.attrs({ type: "button", "aria-label": "Cancel rename", title: "Cancel", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost", iconOnly: true })) }).on("click", WorkspacePageMessage.CancelledChatRename()).children(FrameIcon(h, "close", 12)),
					)
				}
				return h.span.key(c.id).attrs(sx(styles.chatTab, on && styles.chatTabOn)).children(
					h.button.attrs({ type: "button", role: "tab", id: `chat-tab-${w.id}-${c.id}`, "aria-selected": on ? "true" : "false", "aria-controls": `chat-panel-${w.id}`, tabindex: on ? "0" : "-1", ...sx(styles.chatPick) })
						.on("click", WorkspacePageMessage.PickedChat({ chat: c.id })).children(
							chatRunning(c) && h.span.attrs({ "aria-label": "working", role: "img", ...sx(styles.chatDot) }),
							c.title,
							c.mode === "ask" && h.span.attrs(sx(styles.chatAsk)).children("Ask"),
						),
					c.id !== MAIN_CHAT && on && can.renameChats && mayChange && !w.archived && h.button.attrs({ type: "button", "aria-label": `Rename ${c.title}`, title: "Rename chat", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost", iconOnly: true, style: styles.chatClose })) })
						.on("click", WorkspacePageMessage.ClickedRenameChat({ chat: c.id })).children(FrameIcon(h, "pencil", 12)),
					c.id !== MAIN_CHAT && can.closeChats && mayChange && h.button.attrs({ type: "button", "aria-label": `Close ${c.title}`, title: "Close chat", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost", iconOnly: true, style: styles.chatClose })) })
						.on("click", WorkspacePageMessage.ClickedCloseChat({ chat: c.id })).children(FrameIcon(h, "close", 12)),
				)
			}),
			can.chats && !w.archived && mayChange && h.button.attrs({ type: "button", "aria-label": "New chat", title: "New chat in this worktree", "aria-disabled": pendingOn("OpenChat") ? "true" : undefined, ...sx(...buttonStyle({ size: "sm", emphasis: "ghost", iconOnly: true })) })
				.on("click", WorkspacePageMessage.ClickedNewChat()).children(FrameIcon(h, "plus", 14)),
		)
		// the share panel: the read-only link, and who besides the owner may change the workspace; on
		// a teammate's locked workspace it shows only a link that's already on
		const showsShare = mayChange ? can.share || can.policy : can.share && w.share != null
		// the phone header's menu: the panes, the chats, and the branch's steps the strip offers on a wider screen
		const syncLabel = w.conflicts.length > 0 ? `Resolve conflicts with ${w.base}` : w.behind > 0 ? `Update from ${w.base}` : null
		const moreEntries: ReadonlyArray<MenuEntry> = [
			...paneTabs.map((tab): MenuEntry => ({ _tag: "Item", value: `pane:${tab.id}`, label: tab.badge === undefined ? tab.label : `${tab.label} (${tab.badge})` })),
			{ _tag: "Separator" },
			...(chats.length > 1 ? chats.map((c): MenuEntry => ({ _tag: "Item", value: `chat:${c.id}`, label: c.id === chat.id ? `${c.title} (open)` : c.title })) : []),
			...(can.chats && !w.archived && mayChange ? [{ _tag: "Item", value: "new-chat", label: "New chat", disabled: pendingOn("OpenChat") } as const] : []),
			...(chat.id !== MAIN_CHAT && can.renameChats && !w.archived && mayChange ? [{ _tag: "Item", value: `rename-chat:${chat.id}`, label: "Rename chat" } as const] : []),
			{ _tag: "Separator" },
			...(mayChange && syncLabel !== null ? [{ _tag: "Item", value: "sync", label: syncLabel } as const] : []),
			...(mayChange && can.aiReview && changed.length > 0 && pr?.state !== "merged" ? [{ _tag: "Item", value: "ai-review", label: w.aiReview?.state === "running" ? "Reviewing…" : "AI review", disabled: w.aiReview?.state === "running" } as const] : []),
			...(mayChange && pr === null && changed.length > 0 && !branchBusy && w.gate === null ? [{ _tag: "Item", value: "create-pr", label: "Create PR" } as const] : []),
			...(mayChange && pr !== null && pr.state === "open" && summary.state === "failed" && !branchBusy ? [{ _tag: "Item", value: "fix-checks", label: "Fix checks" } as const] : []),
			...(mayChange && pr !== null && pr.state === "open" ? [{ _tag: "Item", value: "merge", label: `Merge into ${w.base}`, disabled: mergeBlocked !== null, ...(mergeBlocked === null ? {} : { description: mergeBlocked }) } as const] : []),
			...(mayChange && pr?.state === "merged" && !w.archived ? [{ _tag: "Item", value: "archive", label: "Archive" } as const] : []),
			{ _tag: "Separator" },
			...(chat.turns.length > 0 ? [{ _tag: "Item", value: "find", label: "Find in chat" } as const] : []),
			...(can.rename && !w.archived && mayChange ? [{ _tag: "Item", value: "rename", label: "Rename" } as const] : []),
			...(showsShare ? [{ _tag: "Item", value: "share", label: w.share != null ? "Shared by link" : "Share" } as const] : []),
		]
		// a separator only between two groups that both have items
		const moreMenu = moreEntries.filter((e, i, all) => e._tag !== "Separator" || (all.slice(0, i).some((x) => x._tag !== "Separator") && all[i + 1] !== undefined && all[i + 1]!._tag !== "Separator" && all.slice(i + 1).some((x) => x._tag !== "Separator")))
		// a teammate's workspace sits in your sidebar too: arranging it changes nothing of theirs
		const organize = can.arrange ? organizeEntries(AsyncResult.getOrElse(h.queries.arrangement, () => emptyArrangement), w.id) : []
		const pickedMore = (value: string): WorkspacePageMessage | undefined => {
			const [kind, arg = ""] = value.split(":")
			switch (kind) {
				case "pane": return Schema.is(Pane)(arg) ? WorkspacePageMessage.RequestedPane({ pane: arg }) : undefined
				case "chat": return WorkspacePageMessage.PickedChat({ chat: arg })
				case "new-chat": return WorkspacePageMessage.ClickedNewChat()
				case "rename-chat": return WorkspacePageMessage.ClickedRenameChat({ chat: arg })
				case "sync": return act({ _tag: "UpdateBranch" })
				case "ai-review": return WorkspacePageMessage.ClickedAiReview()
				case "create-pr": return act({ _tag: "CreatePullRequest" })
				case "fix-checks": return act({ _tag: "FixChecks" })
				case "merge": return act({ _tag: "Merge" })
				case "archive": return act({ _tag: "Archive", archived: true })
				case "find": return WorkspacePageMessage.OpenedFind()
				case "rename": return WorkspacePageMessage.ClickedRename()
				case "share": return WorkspacePageMessage.ToggledShare({ open: !model.shareOpen })
				case "org": return WorkspacePageMessage.PickedOrganize({ value })
				default: return undefined
			}
		}
		const uploading = Object.values(model.uploads).filter((u) => u._tag === "Uploading").length

		// find in the open chat: its matches, the one shown, and the first turn drawn so that one is on the page
		const find = model.find ?? null
		const matches = find === null ? [] : findMatches(findPartsOf(chat), find.query)
		const shownIndex = Math.min(find?.index ?? 0, Math.max(0, matches.length - 1))
		const shown = matches[shownIndex]
		const shownTurn = shown === undefined ? -1 : chat.turns.findIndex((t) => shown.part.startsWith(`${t.id}:`))
		const drawnFrom = turnsFrom(chat.turns, olderPages(model, olderKey(w.id, chat.id)))
		// "Catch me up": an agent's short account of the chat, for coming back to a long one
		const away = onMain ? (model.away ?? 0) : 0
		const card = model.catchUp != null && model.catchUp.chat === chat.id ? model.catchUp : null
		const newer = card?.summary == null ? 0 : newSince(chat.turns, card.summary.through)
		const catchUpStrip = can.catchUp && mayCatchUp(chat.turns, away) && (card === null
			? h.div.key("catch-up").attrs(sx(styles.catchUp)).children(
				h.button.attrs({ type: "button", "data-catch-up": "ask", ...sx(...buttonStyle({ size: "sm", emphasis: "outline" })) })
					.on("click", WorkspacePageMessage.ClickedCatchUp({ whole: false }))
					.children(FrameIcon(h, "spark", 13), away === 0 ? "Catch me up" : "Catch me up on what’s new"),
				away > 0 && chat.turns.length > away && h.button.attrs({ type: "button", "data-catch-up": "whole", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
					.on("click", WorkspacePageMessage.ClickedCatchUp({ whole: true }))
					.children("The whole chat"),
			)
			: h.section.key("catch-up-card").attrs({ "aria-label": "Catch me up", "data-catch-up": card.state, ...sx(styles.catchUp, styles.catchUpCard) }).children(
				h.div.attrs(sx(styles.catchUpHead)).children(
					h.span.attrs(sx(styles.catchUpTitle)).children(FrameIcon(h, "spark", 13), card.summary === null ? "Catch me up" : card.whole ? "Caught up" : "Caught up on what’s new"),
					h.span.attrs(sx(styles.catchUpFill)),
					card.state === "ready" && newer > 0 && h.button.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
						.on("click", WorkspacePageMessage.ClickedCatchUp({ whole: card.whole }))
						.children("Update"),
					h.button.attrs({ type: "button", "aria-label": "Dismiss summary", title: "Dismiss", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost", iconOnly: true })) })
						.on("click", WorkspacePageMessage.DismissedCatchUp())
						.children(FrameIcon(h, "close", 12)),
				),
				h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.catchUpText) }).children(card.state === "asking" ? "Reading the chat…" : null),
				card.state === "failed" && h.p.attrs({ role: "alert", ...sx(styles.catchUpText) }).children(card.reason === "" ? "The summary wasn’t written." : card.reason),
				card.state === "failed" && h.button.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "outline" }), styles.catchUpRetry) })
					.on("click", WorkspacePageMessage.ClickedCatchUp({ whole: card.whole }))
					.children("Try again"),
				card.summary !== null && card.state !== "failed" && h.div.attrs({ "data-catch-up-summary": "", ...sx(styles.catchUpBody, card.state === "asking" && styles.catchUpStale) }).children(Prose(h, card.summary.summary)),
				card.summary !== null && card.state !== "failed" && h.p.attrs(sx(styles.catchUpMeta)).children(
					`${catchUpScope(card.summary)}${newer > 0 ? ` ${formatCount(newer, "newer turn")} since.` : ""} Written by an agent; it can be wrong.`,
				),
			))
		const quoteMessage = (event: QuoteSelectionEvent) =>
			event._tag === "Selected" ? WorkspacePageMessage.SelectedQuote({ markdown: event.markdown, x: event.x, y: event.y })
			: event._tag === "Cleared" ? WorkspacePageMessage.ClearedQuoteSelection()
			: WorkspacePageMessage.QuotedSelection({ markdown: event.markdown })
		const mayQuote = mayChange && !w.archived
		const session = h.div.attrs(sx(styles.session)).onMount(FindShortcut({}).pipe(Mount.map(() => WorkspacePageMessage.OpenedFind()))).children(
			chatTabs,
			find !== null && FindBar(h, {
				query: find.query, index: shownIndex, total: matches.length,
				edited: (query) => WorkspacePageMessage.EditedFind({ query }),
				stepped: (by) => WorkspacePageMessage.SteppedFind({ by }),
				closed: () => WorkspacePageMessage.ClosedFind(),
			}),
			catchUpStrip,
			mayQuote && model.selection != null && QuoteButton(h, { x: model.selection.x, y: model.selection.y, quoted: () => WorkspacePageMessage.QuotedSelection({}) }),
			h.div.attrs({ ...(chatTabs === false ? {} : { role: "tabpanel", id: `chat-panel-${w.id}`, "aria-labelledby": `chat-tab-${w.id}-${chat.id}` }), ...sx(styles.viewport) }).onMount(QuoteSelection({}).pipe(Mount.map(quoteMessage))).children(ConversationViewport(h, {
				key: `${w.id}:${chat.id}`,
				props: {
					label: onMain ? "Conversation with the agent" : `${chat.title} with the agent`,
					...(chat.turns.at(-1) === undefined ? {} : { latest: chat.turns.at(-1)!.id }),
					// unread opens on the agent's newest work: the first thing in its last turn
					...(onMain && w.unread && chat.turns.at(-1)?.items[0] !== undefined ? { unread: itemDomId(w.id, chat.turns.at(-1)!.items[0]!.id), unreadLabel: "Jump to what's new" } : {}),
				},
				// a long chat draws its newest turns; reaching the top draws older ones above, in place
				onEmit: only({ ReachedStart: () => WorkspacePageMessage.ReachedStartChat() }),
				slots: { content: h.div.attrs(sx(styles.scroll)).onMount(FindHighlights({ query: find?.query ?? "", part: shown?.part ?? "", nth: shown?.nth ?? 0, token: find?.token ?? 0 })).children(chat.turns.length === 0
					? EmptyState(h, onMain
						? { title: "Nothing asked yet", hint: "The agent works on this branch. Tell it what to do." }
						: { title: chat.mode === "ask" ? "Ask about the code" : "A new chat", hint: chat.mode === "ask" ? "This agent reads the worktree and answers. It doesn’t change files." : "This agent works in the same worktree as the others." })
					: Conversation(h, {
					workspace: w, chat, now: props.now, timeZone: timeZoneOf(h, props.timeZone), gateOutcome: outcome("AnswerGate"),
					answeredGate: (approve) => WorkspacePageMessage.AnsweredGate({ approve }),
					planOutcome: outcome("AnswerPlan"),
					answeredPlan: (approve, note) => WorkspacePageMessage.AnsweredPlan({ approve, ...(note === undefined ? {} : { note }) }),
					openedFile: (path) => WorkspacePageMessage.OpenedTurnFile({ path }),
					reviewed: () => WorkspacePageMessage.ReviewedTurn(),
					openedTask: (task) => WorkspacePageMessage.OpenedTask({ task }),
					openedPage: (name) => WorkspacePageMessage.OpenedPage({ name }),
					setting: {
						save: (setting) => {
							const o = outcome(setting === "autoFix" ? "auto-fix" : "auto-merge")
							return o?._tag === "Pending" ? { _tag: "Saving" } : o?._tag === "Accepted" ? { _tag: "Saved" } : o?._tag === "Refused" ? { _tag: "Failed", reason: o.reason } : { _tag: "Idle" }
						},
						changed: (setting, on) => act(setting === "autoFix" ? { _tag: "SetAutoFix", on } : { _tag: "SetAutoMerge", on }),
						...(mayChange && !w.archived ? {} : { locked: "Only people who can change this workspace flip it." }),
					},
					...(can.files || can.readFiles ? { mentionedFile: (path: string) => WorkspacePageMessage.OpenedMention({ path }) } : {}),
					...(can.feedback ? { rated: (turn: string, rating: "up" | "down" | "none") => WorkspacePageMessage.ClickedAction({ action: { _tag: "Rate", turn, rating } }) } : {}),
					...(mayChange && !w.archived ? { quoted: (markdown: string) => WorkspacePageMessage.QuotedSelection({ markdown }) } : {}),
					...(can.chats && mayChange && !w.archived ? { branched: (turn: string) => WorkspacePageMessage.ClickedBranch({ turn }) } : {}),
					from: shownTurn === -1 ? drawnFrom : Math.min(drawnFrom, shownTurn),
				})) },
			})),
			h.div.attrs(sx(styles.dock)).children(
				// on a phone the branch's steps are in the header's menu, and its size under the title
				!phone && (changed.length > 0 || pr !== null) && BranchStrip(h, {
					id: w.id, base: w.base, head: w.branch, ...size,
					sync: w.conflicts.length > 0 ? { state: "conflicts", files: w.conflicts.length } : w.behind > 0 ? { state: "behind", commits: w.behind } : null,
					...(mayChange && (w.conflicts.length > 0 || w.behind > 0) ? { syncAction: { label: pendingOn("UpdateBranch") ? "Starting…" : w.conflicts.length > 0 ? "Resolve" : "Update", pressed: act({ _tag: "UpdateBranch" }) } } : {}),
					pullRequest: pr === null ? null : { number: pr.number, state: pr.state },
					checks,
					checksOpen: model.checksOpen,
					toggledChecks: (open) => WorkspacePageMessage.ToggledChecks({ open }),
					checksPanel: pr === null ? [] : [Checks(h, {
						key: "popover",
						props: { id: w.id, checks, autoFix: pr.autoFix, autoMerge: pr.autoMerge, can: pr.state === "open" && mayChange ? ["rerun", "auto"] : [], label: `Checks on #${pr.number}`, agentId: `agent-studio-checks-popover:${w.id}`,
							outcome: Object.values(model.outcomes).find((o) => o.request.startsWith("rerun:") && o._tag !== "Accepted") ?? null },
						onEmit: {
							RequestedRerun: ({ check }) => WorkspacePageMessage.RequestedRerunChecks({ check }),
							RequestedAutoFix: ({ on }) => WorkspacePageMessage.RequestedAutoFixChecks({ on }),
							RequestedAutoMerge: ({ on }) => WorkspacePageMessage.RequestedAutoMergeChecks({ on }),
						},
					})],
					actions: stripActions,
				}),
				h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.uploads) }).children(uploading > 0 ? model.held === null ? `Uploading ${uploading === 1 ? "a file" : `${uploading} files`}…` : "Sending once the files finish uploading…" : null),
				(latest?.tasks ?? []).length > 0 && BackgroundTasks(h, {
					key: `tasks:${w.id}:${chat.id}`,
					props: { id: w.id, tasks: latest?.tasks ?? [], now: props.now, can: mayChange && chatBusy ? ["stop"] : [], outcome: stopOutcome(chat.id) },
					onEmit: {
						RequestedOpen: ({ task }) => WorkspacePageMessage.OpenedTask({ task }),
						RequestedStop: () => WorkspacePageMessage.RequestedStopComposer(),
					},
				}),
				latest?.todos !== undefined && latest.todos.length > 0 && TurnPlan(h, {
					todos: latest.todos,
					// on a phone it starts folded to its line, so the conversation keeps the screen
					open: model.planOpen?.turn === latest.id ? model.planOpen.open : latest.state === "running" && !phone,
					onToggle: (open) => WorkspacePageMessage.ToggledPlan({ turn: latest.id, open }),
				}),
				// a queued message waits for the turn to end; removing it drops it before the agent reads it
				chat.queued.length > 0 && h.ul.attrs({ "aria-label": "Queued messages", ...sx(styles.queued) }).children(chat.queued.map((q, i) => h.li.key(`${i}:${q}`).attrs(sx(styles.queuedItem)).children(
					h.span.attrs({ title: q, ...sx(styles.queuedText) }).children(`Queued: ${q}`),
					can.unqueue && mayChange && h.button.attrs({ type: "button", "aria-label": `Remove from queue: ${q}`, title: "Remove from queue", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost", iconOnly: true })) })
						.on("click", WorkspacePageMessage.ClickedAction({ action: { _tag: "Unqueue", text: q, ...(chat.id === MAIN_CHAT ? {} : { chat: chat.id }) } })).children(FrameIcon(h, "close", 12)),
				))),
				Composer(h, {
					key: `${w.id}:${chat.id}`,
					props: {
						label: "Message the agent",
						...(returned === undefined ? {} : { returned }),
						agentId: `agent-studio-composer:${w.id}`,
						history: sentIn(chat),
						quotes: model.quotes?.[chat.id] ?? [],
						placeholder: w.archived ? (can.reopen ? "Reopen the workspace to keep working" : "Restore the workspace to keep working") : locked !== undefined ? "Read only" : onMain && (w.gate !== null || planWaiting(w)) ? "Answer the agent above first" : chatBusy ? "Queue another message…" : mode === "ask" ? "Ask about the code…" : "Tell the agent what to do next…",
						busy: chatBusy,
						running: chatBusy,
						disabledReason: w.archived ? "This workspace is archived." : locked ?? null,
						hints: false,
						collapsible: phone,
						...(paths === null ? {} : { paths }),
						...(commands.length === 0 ? {} : { commands }),
						...(can.attachments && mayChange && !w.archived ? { attachments: true } : {}),
					},
					onEmit: (event) => {
						switch (event._tag) {
							case "RequestedSend": return WorkspacePageMessage.SentComposer({ text: event.text, files: (event.files ?? []).map((f) => f.id), paths: [...(event.paths ?? [])] })
							case "RequestedAttach": return (event.added ?? []).length === 0 ? undefined : WorkspacePageMessage.AttachedComposer({ added: [...(event.added ?? [])] })
							case "RequestedStop": return WorkspacePageMessage.RequestedStopComposer()
							case "RequestedRemoveQuote": return WorkspacePageMessage.RemovedQuote({ index: event.index })
							default: return undefined
						}
					},
					slots: {
						tools: mayChange && h.span.attrs(sx(styles.tools)).children(
							chat.mode === undefined && ModeSwitch(h, { value: mode, plan: onMain, picked: (m) => WorkspacePageMessage.PickedMode({ mode: m }) }),
							// the model and effort the next message runs on; fast mode and the agent were set when it started
							AgentPicker(h, {
								key: "agent-picker",
								models: modelList.map((m) => ({ id: m.id, name: m.name, description: `$${m.price.input} in · $${m.price.output} out per million tokens`, ...(m.efforts === undefined ? {} : { efforts: m.efforts }) })),
								value: { harness: w.harness ?? "", model: model.model ?? w.model, effort: tuned(modelList, model.model ?? w.model, model.effort ?? w.effort, false).effort, fast: false },
								onChange: (c) => WorkspacePageMessage.PickedChoice({ model: c.model, effort: c.effort }),
							}),
							// what the agent may do alone, for this workspace only: the repository's mode or tighter
							PillSelect(h, {
								label: "Permissions",
								value: modeIn(ceiling, w.permission),
								options: modesUnder(ceiling).map((p) => ({ value: p.value, label: p.label })),
								picked: (p) => WorkspacePageMessage.ClickedAction({ action: { _tag: "Hold", permission: modesUnder(ceiling).find((m) => m.value === p)?.value ?? ceiling } }),
							}),
							// the agent was picked when the workspace started; it can't change mid-branch
							harnesses.length > 1 && h.span.attrs({ title: "Picked when the workspace started", ...sx(styles.harness) }).children(harnessOf(w)?.name ?? ""),
						),
					},
				}),
			),
		)

		const paneBody = (p: Pane) => {
		// the commits behind the change: a checkpoint after each turn
		const issues = AsyncResult.isSuccess(h.queries.issues) ? h.queries.issues.value : null
		const toolbar = ChangesToolbar(h, {
			key: "changes-toolbar", view: model.changesView ?? "files", files: changed.length, commits: (w.checkpoints ?? []).filter((c) => c.turn > 0).length,
			// the review under it says the size
			onView: (view) => WorkspacePageMessage.PickedChangesView({ view }),
		})
		const history = () => Checkpoints(h, {
					key: w.id,
					props: {
						id: w.id, checkpoints: w.checkpoints ?? [], current: w.checkpoint ?? null, dirty: w.dirty === true, timeZone: timeZoneOf(h, props.timeZone),
						// forking starts a workspace of your own, so it stays open on a teammate's
						can: w.archived ? [] : [...(can.restore && mayChange ? ["restore" as const] : []), ...(can.fork ? ["fork" as const] : [])],
						...(branchBusy || w.gate !== null ? { blocked: "The agent is working. Stop it to restore or fork." } : {}),
						outcome: Object.values(model.outcomes).find((o) => (o.request.startsWith("restore:") || o.request.startsWith("fork:")) && o._tag !== "Accepted") ?? null,
					},
					onEmit: {
						RequestedRestore: ({ checkpoint }) => WorkspacePageMessage.RequestedRestoreCheckpoint({ checkpoint }),
						RequestedFork: ({ checkpoint }) => WorkspacePageMessage.RequestedForkCheckpoint({ checkpoint }),
					},
				})
			switch (p) {
				case "changes": return changed.length === 0
					? EmptyState(h, { title: "No changes yet", hint: "The agent’s edits show here as it makes them." })
					: (model.changesView ?? "files") === "commits" ? [toolbar, h.div.key("commits").children(history())] : [toolbar, h.div.key("ai-review").attrs({ role: "status", ...sx(liveRegion.quiet, styles.review) }).children(
						((can.aiReview || w.aiReview !== undefined) && pr?.state !== "merged") ? [h.p.attrs(sx(styles.reviewText)).children(
							w.aiReview?.state === "running" ? "An AI is reviewing the change…"
								: w.aiReview?.state === "failed" ? (w.aiReview.summary ?? "The AI review didn’t finish. Try again.")
									: w.aiReview?.state === "done" ? (w.aiReview.summary ?? "The AI review is done.")
										: "Get a second read before you open a pull request: an AI leaves comments on lines, and you keep the ones you agree with.",
						),
						can.aiReview && h.button.attrs({ type: "button", "aria-disabled": w.aiReview?.state === "running" || pendingOn("ReviewWithAi") ? "true" : undefined, ...sx(...buttonStyle({ size: "sm", emphasis: "outline" })) })
							.on("click", WorkspacePageMessage.ClickedAiReview()).children(w.aiReview?.state === "running" ? "Reviewing…" : w.aiReview === undefined ? "Review with AI" : "Review again")] : null,
					), DiffReview(h, {
						key: w.id,
						props: {
							id: w.id, agentId: `agent-studio-review:${w.id}`, label: `Changes on ${w.branch}`,
							files: changed.map((f) => ({ path: f.path, before: f.before ?? "", after: f.after, ...(f.before === null ? { status: "added" as const } : {}) })),
							// on a teammate's locked workspace you comment for its owner to send
							// viewed marks are the reader's own, so they work on any workspace they can read
							comments: w.comments, layout: model.layout, can: [...(w.archived || pr?.state === "merged" ? ["view" as const] : mayChange ? ["comment" as const, "send" as const, "view" as const] : ["comment" as const, "view" as const]), "copy" as const, "open" as const, "download" as const], outcome: outcome("SendReview"),
							viewed: viewedStates(w.viewed ?? {}, changed),
							sendLabel: busy ? "Send when the agent is done" : "Send to agent",
						},
						onEmit: {
							RequestedLayout: ({ layout }) => WorkspacePageMessage.RequestedLayoutReview({ layout }),
							RequestedAddComment: ({ path, side, line, body }) => WorkspacePageMessage.RequestedAddCommentReview({ path, side, line, body }),
							RequestedDeleteComment: ({ comment }) => WorkspacePageMessage.RequestedDeleteCommentReview({ comment }),
							RequestedSend: () => WorkspacePageMessage.RequestedSendReview(),
							RequestedViewed: ({ path, viewed }) => WorkspacePageMessage.RequestedViewedReview({ path, viewed }),
							RequestedOpen: ({ path, line }) => WorkspacePageMessage.RequestedOpenReview({ path, line }),
							RequestedVerdict: () => undefined,
						},
					})]
				case "checks": return pr === null
					? EmptyState(h, { title: "No pull request yet", hint: changed.length > 0 ? "Create a pull request and its checks show here." : "Once the agent changes something, open a pull request to run the checks.",
						actions: mayChange && changed.length > 0 && !busy && w.gate === null ? [h.button.attrs({ type: "button", ...sx(...buttonStyle({ tone: "primary", size: "sm" })) }).on("click", act({ _tag: "CreatePullRequest" })).children("Create PR")] : [] })
					: [
						model.prDraft !== null
							? h.form.key("pr-edit").attrs({ "aria-label": `Edit pull request #${pr.number}`, ...sx(styles.prForm) }).on("submit", WorkspacePageMessage.SavedPullRequest(), { preventDefault: true }).children(
								h.input.attrs({ type: "text", "aria-label": "Title", ...sx(styles.prField, styles.prTitleField) }).value(model.prDraft.title).onMount(FocusField({}))
									.on("input", ({ value }) => WorkspacePageMessage.EditedPullRequestTitle({ title: value })),
								h.textarea.attrs({ "aria-label": "Description", rows: "8", placeholder: "What the change does and why, in Markdown", ...sx(styles.prField, styles.prBodyField) }).value(model.prDraft.body)
									.on("input", ({ value }) => WorkspacePageMessage.EditedPullRequestBody({ body: value })),
								h.div.attrs(sx(styles.prFormActions)).children(
									h.button.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) }).on("click", WorkspacePageMessage.CancelledPullRequestEdit()).children("Cancel"),
									h.button.attrs({ type: "submit", "aria-disabled": pendingOn("EditPullRequest") ? "true" : undefined, ...sx(...buttonStyle({ size: "sm", tone: "primary" })) }).children(pendingOn("EditPullRequest") ? "Saving…" : "Save"),
								),
							)
							: PullRequestOverview(h, {
								key: "pr-head",
								pullRequest: overviewOf(w, pr, me.name, issues !== null),
								...(issues !== null && mayChange && (pr.state === "open" || pr.state === "draft") ? {
									issues, onLinkIssue: (key: string) => act({ _tag: "LinkIssue", key }), onWriteIssue: act({ _tag: "WriteIssue" }), onUnlinkIssue: act({ _tag: "LinkIssue", key: null }),
								} : {}),
								actions: [can.editPullRequest && mayChange && (pr.state === "open" || pr.state === "draft") && h.button.key("edit").attrs({ type: "button", "aria-label": "Edit title and description", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
									.on("click", WorkspacePageMessage.ClickedEditPullRequest()).children("Edit")],
							}),
						model.prDraft === null && pr.body !== undefined && pr.body.trim() !== "" && h.div.key("pr-body").attrs(sx(styles.prBody)).children(Prose(h, pr.body)),
						(pr.state === "open" || pr.state === "draft") && TargetBranch(h, {
							key: `target:${w.id}`,
							props: { repo: w.repo, base: w.base, branch: w.branch, movingTo: pr.movingTo ?? null, refused: refusedOn("ChangeBase") ?? pr.baseRefused ?? null,
								canChange: can.changeBase && mayChange, pending: pendingOn("ChangeBase") },
							onEmit: { RequestedChange: ({ base }) => WorkspacePageMessage.RequestedChangeBase({ base }) },
						}),
						pr.commitMessage !== undefined && (pr.state === "open" || pr.state === "draft") && SquashMessage(h, {
							message: pr.commitMessage, draft: model.commitDraft ?? null, canEdit: can.commitMessage && mayChange, saving: pendingOn("EditCommitMessage"),
							onEdit: WorkspacePageMessage.ClickedEditCommitMessage(), onInput: (message) => WorkspacePageMessage.EditedCommitMessage({ message }),
							onSave: WorkspacePageMessage.SavedCommitMessage(), onCancel: WorkspacePageMessage.CancelledCommitMessageEdit(),
						}),
						pr.state === "merged" && h.p.attrs(sx(styles.hint)).children(`Merged into ${w.base}${pr.mergedAt === undefined ? "" : ` ${since(pr.mergedAt, props.now, localeOf(h, undefined) ?? "en-US")}`}.`),
						Checks(h, {
							key: "pane",
							props: { id: w.id, checks, autoFix: pr.autoFix, autoMerge: pr.autoMerge, can: pr.state === "open" && mayChange ? ["rerun", "auto"] : [], label: `Checks on #${pr.number}`, agentId: `agent-studio-checks:${w.id}`,
								outcome: Object.values(model.outcomes).find((o) => o.request.startsWith("rerun:") && o._tag !== "Accepted") ?? null },
							onEmit: {
								RequestedRerun: ({ check }) => WorkspacePageMessage.RequestedRerunChecks({ check }),
								RequestedAutoFix: ({ on }) => WorkspacePageMessage.RequestedAutoFixChecks({ on }),
								RequestedAutoMerge: ({ on }) => WorkspacePageMessage.RequestedAutoMergeChecks({ on }),
							},
						}),
						locked !== undefined && pr.state !== "merged" ? h.p.attrs(sx(styles.hint)).children(locked) : h.div.attrs(sx(styles.pr)).children(stripActions),
												]
				case "terminal": {
					const repoActions = AsyncResult.isSuccess(h.queries.actions) ? h.queries.actions.value : { actions: [] }
					const tab = model.runTab ?? 0
					const runRequest = outcome(`run:${tab}`)
					return RunPane(h, {
						agent: w.terminal, agentBusy: busy, actions: repoActions.actions, fallback: repoActions.fallback, runs: w.runs ?? [],
						tab, picked: model.runPick ?? null, busy: runRequest?._tag === "Pending", canRun: mayChange && !w.archived,
						error: runRequest?._tag === "Refused" ? runRequest.reason : null,
						onTab: (t) => WorkspacePageMessage.PickedRunTab({ tab: t }),
						onAction: (name) => WorkspacePageMessage.PickedRunAction({ name }),
						onRun: (t, name) => act({ _tag: "RunAction", tab: t, action: name }),
						onStop: (t) => act({ _tag: "StopRun", tab: t }),
						onPreview: WorkspacePageMessage.RequestedPane({ pane: "browser" }),
					})
				}
				case "browser": return BrowserPreview(h, { workspace: w })
				case "pages": return ArtifactTabs(h, {
					key: `pages:${w.id}`,
					made: pageTabs(w.artifacts ?? []),
					state: model.pageTabs ?? noArtifactTabs,
					onOpen: (name) => WorkspacePageMessage.OpenedPage({ name }),
					onShow: (name) => WorkspacePageMessage.ShowedPageTab({ name }),
					onClose: (name) => WorkspacePageMessage.ClosedPageTab({ name }),
					onMove: (name, index) => WorkspacePageMessage.MovedPageTab({ name, index }),
					empty: { title: "No pages yet", hint: "Reports and prototypes the agent writes show here." },
					body: (page) => {
						const shown = (w.artifacts ?? []).find((a) => a.name === page.id)
						const latest = shown?.versions.at(-1)
						return h.div.key(page.id).attrs(sx(styles.madePage)).children(
							h.div.attrs(sx(styles.pageBar)).children(
								h.span.attrs(sx(styles.pageMeta)).children(page.detail ?? ""),
								h.a.attrs({ href: artifactHref(w.id, page.id), ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) }).children("Share and comment"),
							),
							latest !== undefined && h.iframe.attrs({ title: `${page.title}, version ${latest.version}`, srcdoc: latest.html, sandbox: "allow-scripts", referrerpolicy: "no-referrer", ...sx(styles.pageFrame) }),
						)
					},
				})
				case "tasks": return BackgroundTasks(h, {
					key: `tasks-pane:${w.id}`,
					props: { id: w.id, tasks, now: props.now, layout: "pane", selected: model.task, can: mayChange && chatBusy ? ["stop"] : [], outcome: stopOutcome(chat.id) },
					onEmit: {
						RequestedOpen: ({ task }) => WorkspacePageMessage.OpenedTask({ task }),
						// as the composer's Stop: what was queued goes back in the field
						RequestedStop: () => WorkspacePageMessage.RequestedStopComposer(),
					},
				})
				case "history": return history()
				case "files": {
					const known = paths ?? w.files.map((f) => f.path)
					const touched = w.files.find((f) => f.path === model.file)
					// a file from "@" or the tree that the agent didn't touch is read from the worktree
					const read = model.file !== null && touched === undefined && can.readFiles ? model.file : null
					const fallback = touched === undefined && read === null ? changed[0] ?? w.files[0] : undefined
					const open = touched ?? fallback
					const selected = open?.path ?? read
					const dirsOf = (path: string) => path.split("/").slice(0, -1).map((_, i, parts) => parts.slice(0, i + 1).join("/"))
					const text = read === null ? null : AsyncResult.isSuccess(h.queries.fileText) ? Option.some(h.queries.fileText.value)
						: AsyncResult.isFailure(h.queries.fileText) ? Option.none() : null
					// a file saves as one commit on the branch, while the agent isn't working in it
					const whyReadOnly = !can.editFiles ? "Ask the agent to change it, or comment on the change."
						: w.archived || pr?.state === "merged" ? "This workspace is closed, so its files can’t be changed."
							: !mayChange ? (locked ?? "Only its owner can change it.")
								: busy ? "The agent is working. Stop it or wait to edit a file." : undefined
					const editor = (path: string, value: string) => {
						const saving = outcome(`save:${path}`)
						return FileEditor(h, {
							key: `${w.id}:${path}`,
							props: {
								id: `${w.id}:${path}`, path, value, language: languageOf(path), agentId: `agent-studio-editor:${w.id}`,
								...(model.fileLine === null || model.file !== path ? {} : { line: model.fileLine }),
								...(whyReadOnly === undefined ? { can: ["save" as const], saveLabel: "Commit" } : { readOnly: whyReadOnly, can: [] }),
								outcome: saving === null ? null : { ...saving, request: "save" },
							},
							onEmit: { RequestedSave: ({ value: next }) => act({ _tag: "SaveFile", path, text: next, base: textFingerprint(value) }) },
						})
					}
					const reason = AsyncResult.isFailure(h.queries.fileText) ? Option.getOrElse(Option.map(AsyncResult.error(h.queries.fileText), String), () => "It couldn’t be opened.") : "It couldn’t be opened."
					return known.length === 0
						? EmptyState(h, { title: "No files yet", hint: "Files the agent reads or writes show here." })
						: h.div.attrs(sx(styles.files)).children(
							h.div.attrs(sx(styles.tree)).children(
								FileTree(h, {
									key: w.id,
									props: { id: `${w.id}:files`, label: "Files", nodes: fileTree(w, paths), selected, agentId: `agent-studio-files:${w.id}`,
										defaultOpen: [...new Set([...w.files.flatMap((f) => dirsOf(f.path)), ...(selected === null ? [] : dirsOf(selected))])] },
									onEmit: { RequestedOpenFile: ({ path }) => WorkspacePageMessage.RequestedOpenFileTree({ path }) },
								}),
								listed?.truncated && h.p.attrs(sx(styles.truncated)).children("This repository is too big to list whole. Mention a file with @ to open it."),
							),
							open !== undefined
								? h.div.attrs(sx(styles.editor)).children(editor(open.path, open.after))
								: read !== null && h.div.attrs(sx(styles.editor)).children(text === null
									? SkeletonList(h, { label: `Opening ${read}`, shape: "rows", count: 8 })
									: Option.isNone(text)
										? EmptyState(h, { title: `${read.split("/").at(-1)} can’t be opened`, hint: reason })
										: editor(read, text.value)),
						)
				}
			}
		}

		const policyOutcome = outcome("policy")
		const policyRow = can.policy && mayChange ? changePolicySetting({
			id: "policy", value: w.policy ?? "owner", standing: w.owner === undefined ? "owner" : "member", owner: w.owner ?? "its owner",
			policies: ownerOrAnyone, description: "Everyone can still read it, comment and open its link.",
			...(policyOutcome === null ? {} : { outcome: policyOutcome }),
		}) : null

		const languageOf = (path: string) => (path.endsWith(".css") ? "CSS" : path.endsWith(".sql") ? "SQL" : path.endsWith(".md") ? "Markdown" : path.endsWith(".json") ? "JSON" : "TypeScript")

		const paneView = (p: Pane) => h.section.attrs({ "aria-label": paneTabs.find((t) => t.id === p)?.label ?? "Pane", ...sx(styles.pane) }).children(
			h.nav.attrs({ "aria-label": "Panes", ...sx(styles.tabs) }).children(
				paneTabs.map((tab) => h.a.key(tab.id).attrs({ href: workspaceHref(w.id, tab.id), "aria-current": tab.id === p ? "page" : undefined, ...sx(styles.tab, tab.id === p && styles.tabOn) }).children(
					FrameIcon(h, tab.icon, 14), tab.label,
					tab.badge !== undefined && h.span.attrs(sx(styles.badge, tab.bad && styles.badgeBad)).children(tab.badge),
				)),
				h.button.attrs({ type: "button", "aria-label": model.wide ? "Close the pane" : "Back to the conversation", title: model.wide ? "Close" : "Back", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost", iconOnly: true, style: styles.close })) })
					.on("click", WorkspacePageMessage.ClickedClosePane()).children(FrameIcon(h, model.wide ? "close" : "back", 15)),
			),
			h.div.attrs(sx(styles.paneBody, (p === "files" || p === "browser" || p === "pages") && styles.flush)).children(paneBody(p)),
		)

		return h.div.attrs(sx(styles.page)).onMount(TrackWidth({ at: 640 }).pipe(Mount.map((wide) => WorkspacePageMessage.MeasuredPhone({ phone: !wide })))).children(h.div.attrs(sx(styles.measure)).onMount(TrackWidth({ at: 1100 }).pipe(Mount.map((wide) => WorkspacePageMessage.MeasuredWidth({ wide })))).children(
			h.header.attrs(sx(styles.header)).children(
				h.a.attrs({ href: homeHref(), "aria-label": "All workspaces", ...sx(styles.back) }).children(FrameIcon(h, "back", 18)),
				h.div.attrs(sx(styles.titleBox)).children(
					model.nameDraft !== null
						? h.form.key("rename").attrs({ "aria-label": "Rename workspace", ...sx(styles.renameForm) }).on("submit", WorkspacePageMessage.SavedName(), { preventDefault: true }).children(
							h.input.attrs({ type: "text", "aria-label": "Workspace name", maxlength: "120", ...sx(styles.renameField) }).value(model.nameDraft).onMount(FocusField({}))
								.on("input", ({ value }) => WorkspacePageMessage.EditedName({ title: value }))
								.on("keydown", ({ key }) => (key === "Escape" ? WorkspacePageMessage.CancelledRename() : undefined)),
							h.button.attrs({ type: "submit", "aria-disabled": pendingOn("Rename") ? "true" : undefined, ...sx(...buttonStyle({ size: "sm", tone: "primary" })) }).children(pendingOn("Rename") ? "Saving…" : "Save"),
							h.button.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) }).on("click", WorkspacePageMessage.CancelledRename()).children("Cancel"),
						)
						: h.div.key("name").attrs(sx(styles.nameRow)).children(
							h.h1.attrs({ title: w.title, ...sx(styles.title) }).children(w.title),
							can.rename && !w.archived && mayChange && !phone && h.button.attrs({ type: "button", "aria-label": "Rename workspace", title: "Rename", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost", iconOnly: true, style: styles.renameButton })) })
								.on("click", WorkspacePageMessage.ClickedRename()).children(FrameIcon(h, "pencil", 13)),
						),
					model.nameDraft === null && h.div.attrs(sx(styles.meta)).children(
						h.span.attrs(sx(styles.hideSmall)).children(w.repo),
						h.span.attrs({ "aria-hidden": "true", ...sx(styles.hideSmall) }).children("·"),
						h.span.attrs({ title: w.branch, ...sx(styles.metaBranch) }).children(w.branch),
						// on a phone the branch strip's size moves up here
						phone && changed.length > 0 && DiffStat(h, size),
						// a teammate's workspace says whose it is
						w.owner !== undefined && [h.span.attrs({ "aria-hidden": "true" }).children("·"), h.span.attrs(sx(styles.metaOwner)).children(w.owner)],
						// a routine's run says which, and opens it
						w.routine !== undefined && [
							h.span.attrs({ "aria-hidden": "true" }).children("·"),
							h.a.attrs({ href: routinesHref(w.routine.id), title: startedByWords(w.routine), "aria-label": startedByWords(w.routine), ...sx(styles.metaRoutine) }).children(
								FrameIcon(h, "clock", 12),
								h.span.attrs(sx(styles.hideSmall)).children("Started by routine"),
								h.span.attrs(sx(styles.metaRoutineName)).children(w.routine.name),
							),
						],
					),
				),
				h.span.attrs({ role: "status", ...sx(liveRegion.quiet, styles.status) }).children(statusWords[status] !== "" ? [WorkspaceGlyph(h, status), h.span.attrs(sx(styles.hideSmall)).children(statusWords[status])] : null),
				h.div.attrs(sx(styles.actions)).children(
					// a phone's composer has Stop at hand
					chatBusy && mayChange && !phone && h.button.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "outline" })) }).on("click", WorkspacePageMessage.RequestedStopComposer())
						.children(pendingOn(onMain ? "Stop" : `stop:${chat.id}`) ? "Stopping…" : "Stop"),
					// a runner that reopens continues the work as a new workspace; otherwise the archived one comes back
					w.archived && mayChange && (can.reopen
						? w.reopenedAs === undefined && h.button.attrs({ type: "button", title: "Continue on its branch in a new workspace", "aria-disabled": pendingOn("Reopen") ? "true" : undefined, ...sx(...buttonStyle({ size: "sm", emphasis: "outline" })) })
							.on("click", act({ _tag: "Reopen" })).children(pendingOn("Reopen") ? "Reopening…" : "Reopen")
						: h.button.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "outline" })) }).on("click", act({ _tag: "Archive", archived: false })).children("Restore")),
					showsShare && !phone && h.button.attrs({ type: "button", "aria-expanded": model.shareOpen ? "true" : "false", "aria-controls": "workspace-share", title: w.share != null ? "Shared by link" : "Share", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
						.on("click", WorkspacePageMessage.ToggledShare({ open: !model.shareOpen })).children(FrameIcon(h, "globe", 14), h.span.attrs(sx(styles.hideSmall)).children(w.share != null ? "Shared" : "Share")),
					model.wide && pane === null && h.button.attrs({ type: "button", title: "Show changes", "aria-label": "Show the changes pane", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost", iconOnly: true })) })
						.on("click", WorkspacePageMessage.RequestedPane({ pane: "changes" })).children(FrameIcon(h, "panel", 15)),
					// Pin, section and Status, for this person's own sidebar; on a phone, after what the strip would offer
					(phone || organize.length > 0) && Menu(h, {
						key: "more",
						props: { label: "Workspace", title: w.title, iconOnly: true, emphasis: "ghost", size: "sm", align: "end", entries: phone ? [...moreMenu, ...(organize.length > 0 ? [{ _tag: "Separator" } as const] : []), ...organize] : organize },
						onEmit: only({
							RequestedPick: ({ value }) => pickedMore(value),
							RequestedPickRadio: ({ group, value }) => WorkspacePageMessage.PickedOrganize({ group, value }),
						}),
					}),
				),
				!model.wide && !phone && pane === null && h.nav.attrs({ "aria-label": "Panes", ...sx(styles.paneLinks) }).children(
					paneTabs.slice(0, 3).map((tab) => h.a.key(tab.id).attrs({ href: workspaceHref(w.id, tab.id), title: tab.label, "aria-label": tab.badge === undefined ? tab.label : `${tab.label}, ${tab.badge}`, ...sx(styles.paneLink) }).children(
						FrameIcon(h, tab.icon, 15), h.span.attrs(sx(styles.paneLinkLabel)).children(tab.label),
						tab.badge !== undefined && h.span.attrs(sx(styles.badge, tab.bad && styles.badgeBad)).children(tab.badge),
					)),
				),
			),
			model.shareOpen && showsShare && h.div.attrs({ id: "workspace-share", ...sx(styles.share) }).children(can.share && PublicLink(h, {
				key: `share:${w.id}`,
				props: {
					id: w.id,
					title: "Share read-only",
					url: w.share == null ? null : `${typeof location === "undefined" ? "" : location.origin}${sharedHref(w.share)}`,
					scope: "Anyone with the link can read the chats and see the change. Tool output, the terminal and drafts stay private.",
					can: mayChange ? ["share"] : [],
					pending: pendingOn("Share") ? (w.share == null ? "make" : "stop") : null,
					refusal: null,
				},
				onEmit: only({ RequestedLink: () => WorkspacePageMessage.ClickedAction({ action: { _tag: "Share", on: true } }), RequestedStop: () => WorkspacePageMessage.ClickedAction({ action: { _tag: "Share", on: false } }) }),
			}), policyRow !== null && SettingList(h, {
				key: `policy:${w.id}`,
				props: { label: "Who can change this workspace", items: [policyRow], agentId: `agent-studio-policy:${w.id}` },
				onEmit: only({ RequestedChoice: ({ value }) => (isChangePolicy(value) ? act({ _tag: "SetPolicy", policy: value }) : undefined) }),
			})),
			w.archived && h.div.key("archived").attrs({ role: "note", "aria-label": "Archived workspace", ...sx(styles.error, styles.notice) }).children(
				h.span.children("This workspace is archived and read-only. Its conversation, pull request and changes stay as they ended."),
				w.reopenedAs !== undefined && h.a.attrs({ href: workspaceHref(w.reopenedAs), ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) }).children("Open the reopened workspace"),
			),
			!w.archived && w.reopenedFrom !== undefined && h.div.key("continues").attrs({ role: "note", "aria-label": "Reopened workspace", ...sx(styles.error, styles.notice) }).children(
				h.span.children("This workspace continues an archived one on the same branch."),
				h.a.attrs({ href: workspaceHref(w.reopenedFrom), ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) }).children("Open the archived workspace"),
			),
			model.error !== null && h.div.attrs({ role: "alert", ...sx(styles.error) }).children(
				h.span.children(model.error),
				h.button.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) }).on("click", WorkspacePageMessage.DismissedError()).children("Dismiss"),
			),
			h.div.attrs({ role: "status", ...sx(liveRegion.quiet, styles.error, styles.notice) }).children((drafts > 0 && pane !== "changes") ? [h.span.children(`${drafts} review ${drafts === 1 ? "comment" : "comments"} not sent yet.`),
				h.a.attrs({ href: workspaceHref(w.id, "changes"), ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) }).children("Open review")] : null),
			h.div.attrs(sx(styles.body)).children(
				pane === null ? session
					: !model.wide ? paneView(pane)
						: Resizable(h, {
							label: "Workspace",
							storageKey: "agent-studio-workspace",
							panels: [
								{ id: "conversation", label: "Conversation", defaultSize: 45, min: 30, max: 70, content: session },
								{ id: "pane", label: "Pane", defaultSize: 55, min: 30, content: paneView(pane) },
							],
						}),
			),
		))
	},
})

/** The page with its query and Commands, over the root's `Workspaces`. */
export const WorkspacePage = WorkspacePageNoDeps.pipe(Component.provide(Layer.mergeAll(
	Layer.mergeAll(GetWorkspace.layer, GetSettings.layer, GetRepoActions.layer, GetCapabilities.layer, GetArrangement.layer, Arrange.layer, ListCommands.layer, ListFiles.layer, ReadFile.layer, ApplyWorkspaceAction.layer, ListIssues.layer, UploadFiles.layer, MarkRead.layer, RunCatchUp.layer).pipe(Layer.provide(WorkspacesLive)),
	ListModels.layer,
)))
