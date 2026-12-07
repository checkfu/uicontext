import { Command } from "effect/ui"
import { Effect, Redacted, Schema } from "effect"
import { ApiAccess } from "../../domain/Saas.ts"
import { AnalyticsRefused, SettingsTag } from "./domain/Analytics.ts"
import { Analytics } from "./services/Analytics.ts"

// The writes both hosts make, over the `Analytics` service. Each answers with the service's own
// result; a page or a screen maps it to its message with `Command.match`.

/** A change to the workspace: the team, an API key, or the plan. */
export const WorkspaceChange = Schema.Union([
	Schema.TaggedStruct("Invite", { email: Schema.String, role: Schema.String }),
	Schema.TaggedStruct("Role", { person: Schema.String, role: Schema.String }),
	Schema.TaggedStruct("Remove", { person: Schema.String }),
	Schema.TaggedStruct("RevokeInvitation", { id: Schema.String }),
	Schema.TaggedStruct("CreateKey", { name: Schema.String, access: ApiAccess, expires: Schema.String }),
	Schema.TaggedStruct("RevokeKey", { id: Schema.String }),
	Schema.TaggedStruct("Cancel", { cancelled: Schema.Boolean }),
])
export type WorkspaceChange = typeof WorkspaceChange.Type

/** Every workspace change; a new key's value comes back once, and a refusal says why. */
export class ChangeWorkspace extends Command.Service<ChangeWorkspace>()("analytics/ChangeWorkspace", {
	args: { change: WorkspaceChange },
	success: Schema.NullOr(Schema.Redacted(Schema.String)),
	error: AnalyticsRefused,
	mode: "queue",
	invalidates: () => [SettingsTag],
}) {
	static readonly layer = this.toLayer(Analytics.useSync((analytics) => ({ change }): Effect.Effect<Redacted.Redacted<string> | null, AnalyticsRefused> => {
		switch (change._tag) {
			case "Invite": return Effect.as(analytics.invite(change.email, change.role), null)
			case "Role": return Effect.as(analytics.setRole(change.person, change.role), null)
			case "Remove": return Effect.as(analytics.removeMember(change.person), null)
			case "RevokeInvitation": return Effect.as(analytics.revokeInvitation(change.id), null)
			case "CreateKey": return Effect.map(analytics.createKey(change.name, change.access, change.expires), Redacted.make)
			case "RevokeKey": return Effect.as(analytics.revokeKey(change.id), null)
			case "Cancel": return Effect.as(analytics.setCancelled(change.cancelled), null)
		}
	}))
}
