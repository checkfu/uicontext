import { Command } from "effect/ui"
import { Effect, Schema } from "effect"
import { ChangePolicy } from "../../../domain/ChangePolicy.ts"
import { DiffSide } from "../../../domain/Diff.ts"
import { ArtifactAct } from "../domain/Artifact.ts"
import { CatchUp } from "../domain/CatchUp.ts"
import { Effort, MAIN_CHAT, Mode, Model, WorkspaceNotFound, WorkspaceRefused } from "../domain/Workspace.ts"
import { Workspaces, type WorkspacesShape } from "../services/Workspaces.ts"

// The writes the phone's screens make, over the same `Workspaces` service as the browser's. The
// lists are live streams, so a write needs no refetch: the workspace moves on its own.

/** What a person asks of a workspace from a phone. */
export const PhoneAction = Schema.Union([
	Schema.TaggedStruct("Send", { text: Schema.String, mode: Mode, model: Model, effort: Effort, chat: Schema.optional(Schema.String) }),
	Schema.TaggedStruct("Stop", { chat: Schema.optional(Schema.String) }),
	Schema.TaggedStruct("Unqueue", { text: Schema.String, chat: Schema.optional(Schema.String) }),
	Schema.TaggedStruct("RenameChat", { chat: Schema.String, title: Schema.String }),
	Schema.TaggedStruct("AnswerGate", { approve: Schema.Boolean }),
	Schema.TaggedStruct("AnswerPlan", { approve: Schema.Boolean, note: Schema.optional(Schema.String) }),
	Schema.TaggedStruct("CreatePullRequest", {}),
	Schema.TaggedStruct("RerunCheck", { check: Schema.String }),
	Schema.TaggedStruct("SetAutoFix", { on: Schema.Boolean }),
	Schema.TaggedStruct("SetAutoMerge", { on: Schema.Boolean }),
	Schema.TaggedStruct("FixChecks", {}),
	Schema.TaggedStruct("Merge", {}),
	Schema.TaggedStruct("LinkIssue", { key: Schema.NullOr(Schema.String) }),
	Schema.TaggedStruct("WriteIssue", {}),
	Schema.TaggedStruct("ChangeBase", { base: Schema.String }),
	Schema.TaggedStruct("EditCommitMessage", { message: Schema.String }),
	Schema.TaggedStruct("UpdateBranch", {}),
	Schema.TaggedStruct("Archive", { archived: Schema.Boolean }),
	Schema.TaggedStruct("Reopen", {}),
	Schema.TaggedStruct("AddComment", { path: Schema.String, side: DiffSide, line: Schema.Number, body: Schema.String }),
	Schema.TaggedStruct("DeleteComment", { comment: Schema.String }),
	Schema.TaggedStruct("MarkViewed", { path: Schema.String, viewed: Schema.Boolean }),
	Schema.TaggedStruct("RunAction", { tab: Schema.Number, action: Schema.String }),
	Schema.TaggedStruct("StopRun", { tab: Schema.Number }),
	Schema.TaggedStruct("SendReview", {}),
	Schema.TaggedStruct("SaveFile", { path: Schema.String, text: Schema.String, base: Schema.String }),
	Schema.TaggedStruct("Restore", { checkpoint: Schema.String }),
	Schema.TaggedStruct("Fork", { checkpoint: Schema.String }),
	Schema.TaggedStruct("Share", { on: Schema.Boolean }),
	Schema.TaggedStruct("SetPolicy", { policy: ChangePolicy }),
	Schema.TaggedStruct("Rate", { turn: Schema.String, rating: Schema.Literals(["up", "down", "none"]) }),
	Schema.TaggedStruct("Hold", { permission: Schema.Literals(["read_only", "ask", "accept_edits", "bypass"]) }),
	Schema.TaggedStruct("Artifact", { name: Schema.String, act: ArtifactAct }),
])
export type PhoneAction = typeof PhoneAction.Type

/** One action on one workspace; a refusal carries the sentence to show. A fork or a reopen answers with the workspace it started. */
export class ActOnWorkspace extends Command.Service<ActOnWorkspace>()("agent-studio/native/ActOnWorkspace", {
	args: { id: Schema.String, action: PhoneAction },
	success: Schema.NullOr(Schema.String),
	error: Schema.Union([WorkspaceRefused, WorkspaceNotFound]),
	mode: "queue",
}) {
	static readonly layer = this.toLayer(Workspaces.useSync((ws) => ({ id, action }): Effect.Effect<string | null, WorkspaceRefused | WorkspaceNotFound> =>
		action._tag === "Reopen" ? (ws.reopen === undefined ? missing : Effect.map(ws.reopen(id), (w) => w.id))
			: action._tag !== "Fork" ? Effect.as(act(ws, id, action), null)
			: ws.forkWorkspace === undefined ? missing
				: Effect.map(ws.forkWorkspace({ id, checkpoint: action.checkpoint }), (w) => w.id)))
}

const missing = Effect.fail(new WorkspaceRefused({ reason: "This runner can’t do that." }))

const act = (ws: WorkspacesShape, id: string, action: Exclude<PhoneAction, { readonly _tag: "Fork" | "Reopen" }>): Effect.Effect<void, WorkspaceRefused | WorkspaceNotFound> => {
	switch (action._tag) {
	case "Send": return Effect.asVoid(ws.send({ id, text: action.text, mode: action.mode, model: action.model, effort: action.effort, ...(action.chat === undefined ? {} : { chat: action.chat }) }))
	case "Stop": return action.chat === undefined || action.chat === MAIN_CHAT ? Effect.asVoid(ws.stop(id)) : ws.stopChat === undefined ? missing : Effect.asVoid(ws.stopChat({ id, chat: action.chat }))
	case "RenameChat": return ws.renameChat === undefined ? missing : Effect.asVoid(ws.renameChat({ id, chat: action.chat, title: action.title }))
	case "Rate": return ws.rate === undefined ? missing : Effect.asVoid(ws.rate({ id, turn: action.turn, rating: action.rating }))
	case "Hold": return ws.hold === undefined ? missing : Effect.asVoid(ws.hold({ id, permission: action.permission }))
	case "Unqueue": return ws.unqueue === undefined ? missing : Effect.asVoid(ws.unqueue({ id, text: action.text, chat: action.chat }))
	case "AnswerGate": return Effect.asVoid(ws.answerGate({ id, approve: action.approve }))
	case "AnswerPlan": return ws.answerPlan === undefined ? missing : Effect.asVoid(ws.answerPlan({ id, approve: action.approve, note: action.note }))
	case "CreatePullRequest": return Effect.asVoid(ws.createPullRequest(id))
	case "RerunCheck": return Effect.asVoid(ws.rerunCheck({ id, check: action.check }))
	case "SetAutoFix": return Effect.asVoid(ws.setAutoFix({ id, on: action.on }))
	case "SetAutoMerge": return Effect.asVoid(ws.setAutoMerge({ id, on: action.on }))
	case "FixChecks": return Effect.asVoid(ws.fixChecks(id))
	case "Merge": return Effect.asVoid(ws.merge(id))
	case "LinkIssue": return ws.linkIssue === undefined ? missing : Effect.asVoid(ws.linkIssue({ id, key: action.key }))
	case "WriteIssue": return ws.writeIssue === undefined ? missing : Effect.asVoid(ws.writeIssue(id))
	case "ChangeBase": return ws.changeBase === undefined ? missing : Effect.asVoid(ws.changeBase({ id, base: action.base }))
	case "EditCommitMessage": return ws.editCommitMessage === undefined ? missing : Effect.asVoid(ws.editCommitMessage({ id, message: action.message }))
	case "UpdateBranch": return Effect.asVoid(ws.updateBranch(id))
	case "Archive": return Effect.asVoid(ws.archive({ id, archived: action.archived }))
	case "AddComment": return Effect.asVoid(ws.addComment({ id, path: action.path, side: action.side, line: action.line, body: action.body }))
	case "DeleteComment": return Effect.asVoid(ws.deleteComment({ id, comment: action.comment }))
	case "RunAction": return ws.runAction === undefined ? missing : Effect.asVoid(ws.runAction({ id, tab: action.tab, action: action.action }))
	case "StopRun": return ws.stopRun === undefined ? missing : Effect.asVoid(ws.stopRun({ id, tab: action.tab }))
	case "MarkViewed": return ws.markViewed === undefined ? missing : Effect.asVoid(ws.markViewed({ id, path: action.path, viewed: action.viewed }))
	case "SendReview": return Effect.asVoid(ws.sendReview(id))
	case "SaveFile": return ws.saveFile === undefined ? missing : Effect.asVoid(ws.saveFile({ id, path: action.path, text: action.text, base: action.base }))
	case "Restore": return ws.restoreCheckpoint === undefined ? missing : Effect.asVoid(ws.restoreCheckpoint({ id, checkpoint: action.checkpoint }))
	case "Share": return ws.shareWorkspace === undefined ? missing : Effect.asVoid(ws.shareWorkspace({ id, on: action.on }))
	case "SetPolicy": return ws.setPolicy === undefined ? missing : Effect.asVoid(ws.setPolicy({ id, policy: action.policy }))
	case "Artifact": return ws.artifact === undefined ? missing : Effect.asVoid(ws.artifact({ id, name: action.name, act: action.act }))
	}
}

/** Opens another chat in the workspace's worktree, answering with its id; with `from`, it branches from that turn. */
export class OpenPhoneChat extends Command.Service<OpenPhoneChat>()("agent-studio/native/OpenPhoneChat", {
	args: { id: Schema.String, from: Schema.optional(Schema.Struct({ chat: Schema.String, turn: Schema.String })) },
	success: Schema.String,
	error: Schema.Union([WorkspaceRefused, WorkspaceNotFound]),
}) {
	static readonly layer = this.toLayer(Workspaces.useSync((ws) => ({ id, from }) =>
		ws.openChat === undefined ? missing : Effect.flatMap(ws.openChat({ id, from }), (w) => {
			const opened = w.chats?.at(-1)?.id
			return opened === undefined ? missing : Effect.succeed(opened)
		})))
}

/** "Catch me up": an agent's short account of a chat's finished turns after the first `since`. */
export class CatchUpPhone extends Command.Service<CatchUpPhone>()("agent-studio/native/CatchUpPhone", {
	args: { id: Schema.String, chat: Schema.String, since: Schema.Number },
	success: CatchUp,
	error: Schema.Union([WorkspaceRefused, WorkspaceNotFound]),
}) {
	static readonly layer = this.toLayer(Workspaces.useSync((ws) => (input) => (ws.catchUp === undefined ? missing : ws.catchUp(input))))
}

/** Marks a workspace seen as it opens. */
export class MarkSeen extends Command.Service<MarkSeen>()("agent-studio/native/MarkSeen", {
	args: { id: Schema.String },
}) {
	static readonly layer = this.toLayer(Workspaces.useSync((ws) => ({ id }) => ws.markRead(id)))
}

/** Starts a workspace: a worktree on a new branch, its setup, then the agent on the task. */
export class StartWorkspace extends Command.Service<StartWorkspace>()("agent-studio/native/StartWorkspace", {
	args: { repo: Schema.String, base: Schema.String, task: Schema.String, model: Model, effort: Effort, fast: Schema.optional(Schema.Boolean), mode: Mode, harness: Schema.optional(Schema.String), branch: Schema.optional(Schema.String) },
	success: Schema.String,
	error: WorkspaceRefused,
}) {
	static readonly layer = this.toLayer(Workspaces.useSync((ws) => (input) => Effect.map(ws.create(input), (w) => w.id)))
}
