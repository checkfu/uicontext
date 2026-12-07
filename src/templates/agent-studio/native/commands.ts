import { Command } from "effect/ui"
import { Effect, Schema } from "effect"
import { Effort, Mode, Model, WorkspaceNotFound, WorkspaceRefused } from "../domain/Workspace.ts"
import { Workspaces } from "../services/Workspaces.ts"

// The writes the phone's screens make, over the same `Workspaces` service as the browser's. The
// lists are live streams, so a write needs no refetch: the workspace moves on its own.

/** What a person asks of a workspace from a phone. */
export const PhoneAction = Schema.Union([
	Schema.TaggedStruct("Send", { text: Schema.String, mode: Mode, model: Model, effort: Effort }),
	Schema.TaggedStruct("Stop", {}),
	Schema.TaggedStruct("AnswerGate", { approve: Schema.Boolean }),
	Schema.TaggedStruct("CreatePullRequest", {}),
	Schema.TaggedStruct("RerunCheck", { check: Schema.String }),
	Schema.TaggedStruct("FixChecks", {}),
	Schema.TaggedStruct("Merge", {}),
	Schema.TaggedStruct("UpdateBranch", {}),
	Schema.TaggedStruct("Archive", { archived: Schema.Boolean }),
])
export type PhoneAction = typeof PhoneAction.Type

/** One action on one workspace; a refusal carries the sentence to show. */
export class ActOnWorkspace extends Command.Service<ActOnWorkspace>()("agent-studio/native/ActOnWorkspace", {
	args: { id: Schema.String, action: PhoneAction },
	error: Schema.Union([WorkspaceRefused, WorkspaceNotFound]),
	mode: "queue",
}) {
	static readonly layer = this.toLayer(Workspaces.useSync((ws) => ({ id, action }) => {
		switch (action._tag) {
			case "Send": return Effect.asVoid(ws.send({ id, text: action.text, mode: action.mode, model: action.model, effort: action.effort }))
			case "Stop": return Effect.asVoid(ws.stop(id))
			case "AnswerGate": return Effect.asVoid(ws.answerGate({ id, approve: action.approve }))
			case "CreatePullRequest": return Effect.asVoid(ws.createPullRequest(id))
			case "RerunCheck": return Effect.asVoid(ws.rerunCheck({ id, check: action.check }))
			case "FixChecks": return Effect.asVoid(ws.fixChecks(id))
			case "Merge": return Effect.asVoid(ws.merge(id))
			case "UpdateBranch": return Effect.asVoid(ws.updateBranch(id))
			case "Archive": return Effect.asVoid(ws.archive({ id, archived: action.archived }))
		}
	}))
}

/** Marks a workspace seen as it opens. */
export class MarkSeen extends Command.Service<MarkSeen>()("agent-studio/native/MarkSeen", {
	args: { id: Schema.String },
}) {
	static readonly layer = this.toLayer(Workspaces.useSync((ws) => ({ id }) => ws.markRead(id)))
}

/** Starts a workspace: a worktree on a new branch, its setup, then the agent on the task. */
export class StartWorkspace extends Command.Service<StartWorkspace>()("agent-studio/native/StartWorkspace", {
	args: { repo: Schema.String, base: Schema.String, task: Schema.String, model: Model, effort: Effort, mode: Mode },
	success: Schema.String,
	error: WorkspaceRefused,
}) {
	static readonly layer = this.toLayer(Workspaces.useSync((ws) => (input) => Effect.map(ws.create(input), (w) => w.id)))
}
