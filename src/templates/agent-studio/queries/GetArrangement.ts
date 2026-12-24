import { Command, Query } from "effect/ui"
import { Effect, Schema, Stream } from "effect"
import { Arrangement, ArrangementChange, emptyArrangement } from "../../../domain/Arrangement.ts"
import { WorkspaceRefused } from "../domain/Workspace.ts"
import { BulkAction, BulkResult } from "../components/Organize.ts"
import { Workspaces } from "../services/Workspaces.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** How this person arranged their sidebar, live; empty when the runner keeps none. */
export class GetArrangement extends Query.StreamService<GetArrangement>()("agent-studio/GetArrangement", {
	success: Arrangement,
	error: Unreachable,
	tags: [Reads],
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

/**
 * One action on many workspaces. Archive, Restore and Mark read go one at a time, so a refusal names its workspace and
 * the rest still change; the arrangement's own steps take them all at once, and a refusal covers them all.
 */
export class Organize extends Command.Service<Organize>()("agent-studio/Organize", {
	args: { ids: Schema.Array(Schema.String), action: BulkAction },
	success: BulkResult,
	mode: "queue",
}) {
	static readonly layer = this.toLayer(Workspaces.useSync((ws) => ({ ids, action }) => {
		const each = (one: (id: string) => Effect.Effect<unknown, { readonly reason?: string; readonly _tag: string }>) =>
			Effect.forEach(ids, (id) => one(id).pipe(Effect.match({
				onSuccess: () => ({ id, reason: null as string | null }),
				onFailure: (e) => ({ id, reason: e._tag === "WorkspaceNotFound" ? "It’s gone." : e.reason ?? "It couldn’t change." }),
			}))).pipe(Effect.map((all) => ({ done: all.filter((r) => r.reason === null).map((r) => r.id), refused: all.flatMap((r) => (r.reason === null ? [] : [{ id: r.id, reason: r.reason }])) })))
		if (action._tag === "Archive") return each((id) => ws.archive({ id, archived: true }))
		if (action._tag === "Restore") return each((id) => ws.archive({ id, archived: false }))
		if (action._tag === "MarkRead") return each((id) => ws.markRead(id))
		const change: ArrangementChange = action._tag === "Pin" ? { _tag: "Pin", ids, pinned: action.pinned }
			: action._tag === "File" ? { _tag: "File", ids, section: action.section }
				: { _tag: "Choose", ids, status: action.status }
		if (ws.arrange === undefined) return Effect.succeed({ done: [], refused: ids.map((id) => ({ id, reason: "This runner doesn’t keep a sidebar." })) })
		return ws.arrange(change).pipe(Effect.match({
			onSuccess: () => ({ done: ids, refused: [] }),
			onFailure: ({ reason }) => ({ done: [], refused: ids.map((id) => ({ id, reason })) }),
		}))
	}))
}
