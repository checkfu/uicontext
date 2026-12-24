import { Command, Query } from "effect/ui"
import { Effect, Schema, Stream } from "effect"
import { Routine, RoutineAct, RoutineDraft } from "../domain/Routine.ts"
import { WorkspaceRefused } from "../domain/Workspace.ts"
import { Workspaces } from "../services/Workspaces.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** Every routine, live: a run's state moves as its workspace works. Empty when the runner keeps none. */
export class GetRoutines extends Query.StreamService<GetRoutines>()("agent-studio/GetRoutines", {
	success: Schema.Array(Routine),
	error: Unreachable,
	tags: [Reads],
}) {
	static readonly layer = this.toLayer(Workspaces.useSync((ws) => () => ws.routines ?? Stream.make([])))
}

const unsupported = Effect.fail(new WorkspaceRefused({ reason: "This runner doesn’t keep routines." }))

/** Makes a routine, or changes one; a refusal carries the sentence to show. */
export class SaveRoutine extends Command.Service<SaveRoutine>()("agent-studio/SaveRoutine", {
	args: { draft: RoutineDraft },
	success: Routine,
	error: WorkspaceRefused,
	mode: "queue",
}) {
	static readonly layer = this.toLayer(Workspaces.useSync((ws) => ({ draft }) => (ws.saveRoutine === undefined ? unsupported : ws.saveRoutine(draft))))
}

/** Run now, turn on or off, or delete. */
export class ActOnRoutine extends Command.Service<ActOnRoutine>()("agent-studio/ActOnRoutine", {
	args: { id: Schema.String, act: RoutineAct },
	success: Schema.Void,
	error: WorkspaceRefused,
	mode: "queue",
}) {
	static readonly layer = this.toLayer(Workspaces.useSync((ws) => ({ id, act }) => (ws.actOnRoutine === undefined ? unsupported : ws.actOnRoutine({ id, act }))))
}
