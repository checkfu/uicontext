import { Command } from "effect/ui"
import { Effect, Schema } from "effect"
import { WorkspaceRefused } from "../domain/Workspace.ts"
import { Workspaces } from "../services/Workspaces.ts"
import { GetBudget } from "./GetBudget.ts"

/** Sets the shares of the budget at which owners hear about spend; then reads the budget again. */
export class SetBudgetAlerts extends Command.Service<SetBudgetAlerts>()("agent-studio/SetBudgetAlerts", {
	args: { alerts: Schema.Array(Schema.Number) },
	success: Schema.Void,
	error: WorkspaceRefused,
	mode: "switch",
}) {
	static readonly layer = this.toLayer(Workspaces.useSync((ws) => ({ alerts }) =>
		ws.setBudgetAlerts === undefined ? Effect.fail(new WorkspaceRefused({ reason: "This runner sends no alerts." }))
			: ws.setBudgetAlerts(alerts).pipe(Effect.andThen(GetBudget.invalidate()), Effect.asVoid)))
}
