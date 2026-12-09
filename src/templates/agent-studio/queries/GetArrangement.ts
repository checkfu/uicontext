import { Command, Query } from "effect/ui"
import { Effect, Schema, Stream } from "effect"
import { Arrangement, ArrangementChange, emptyArrangement } from "../../../domain/Arrangement.ts"
import { WorkspaceRefused } from "../domain/Workspace.ts"
import { Workspaces } from "../services/Workspaces.ts"
import { Unreachable } from "../../shared/sample.ts"

/** How this person arranged their sidebar, live; empty when the runner keeps none. */
export class GetArrangement extends Query.StreamService<GetArrangement>()("agent-studio/GetArrangement", {
	success: Arrangement,
	error: Unreachable,
}) {
	static readonly layer = this.toLayer(Workspaces.useSync((ws) => () => ws.arrangement ?? Stream.make(emptyArrangement)))
}

/** One change to it: pin, file in a section, choose a status. A refusal carries the sentence to show. */
export class Arrange extends Command.Service<Arrange>()("agent-studio/Arrange", {
	args: { change: ArrangementChange },
	success: Schema.Void,
	error: WorkspaceRefused,
	mode: "queue",
}) {
	static readonly layer = this.toLayer(Workspaces.useSync((ws) => ({ change }) =>
		ws.arrange === undefined ? Effect.fail(new WorkspaceRefused({ reason: "This runner doesn’t keep a sidebar." })) : Effect.asVoid(ws.arrange(change))))
}
