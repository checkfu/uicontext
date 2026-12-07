import { Command } from "effect/ui"
import { Effect, Schema } from "effect"
import { CustomersTag, DashboardRefused, Note, NoticesTag, SettingsTag } from "./domain/Dashboard.ts"
import { Dashboard } from "./services/Dashboard.ts"

// The writes both hosts make, over the `Dashboard` service. Each answers with the service's own
// result; a page or a screen maps it to its message with `Command.match` or `Command.map`.

/** Marks notices read or unread. */
export class MarkRead extends Command.Service<MarkRead>()("dashboard/MarkRead", {
	args: { ids: Schema.Array(Schema.String), read: Schema.Boolean },
	mode: "queue",
	invalidates: () => [NoticesTag],
}) {
	static readonly layer = this.toLayer(Dashboard.useSync((dashboard) => ({ ids, read }) => dashboard.markRead(ids, read)))
}

/** A note on an account; the account's query refetches with it. */
export class AddNote extends Command.Service<AddNote>()("saas-dashboard/AddNote", {
	args: { customer: Schema.String, body: Schema.String },
	success: Note,
	error: DashboardRefused,
	mode: "queue",
	invalidates: () => [CustomersTag],
}) {
	static readonly layer = this.toLayer(Dashboard.useSync((dashboard) => ({ customer, body }) => dashboard.addNote(customer, body)))
}

/** Sets an account to cancel at the period's end, or keeps its plan; a refusal says why. */
export class SetCancelled extends Command.Service<SetCancelled>()("dashboard/SetCancelled", {
	args: { customer: Schema.String, cancelled: Schema.Boolean },
	error: DashboardRefused,
	mode: "queue",
	invalidates: () => [CustomersTag],
}) {
	static readonly layer = this.toLayer(Dashboard.useSync((dashboard) => ({ customer, cancelled }) => dashboard.setCancelled(customer, cancelled)))
}

/** Charges failed payments again: which went through, and why the rest didn't. */
export class RetryPayments extends Command.Service<RetryPayments>()("saas-dashboard/RetryPayments", {
	args: { ids: Schema.Array(Schema.String) },
	success: Schema.Struct({ recovered: Schema.Array(Schema.String), failed: Schema.Array(Schema.Struct({ id: Schema.String, reason: Schema.String })) }),
	mode: "switch",
	invalidates: () => [CustomersTag],
}) {
	static readonly layer = this.toLayer(Dashboard.useSync((dashboard) => ({ ids }) => dashboard.retryPayments(ids)))
}

/** A settings change: the profile, what you're notified about, or the team. */
export const SettingsChange = Schema.Union([
	Schema.TaggedStruct("Profile", { name: Schema.String, title: Schema.String, zone: Schema.String }),
	Schema.TaggedStruct("Notify", { keys: Schema.Array(Schema.String), on: Schema.Boolean }),
	Schema.TaggedStruct("Digest", { digest: Schema.String }),
	Schema.TaggedStruct("Invite", { email: Schema.String, role: Schema.String }),
	Schema.TaggedStruct("Role", { person: Schema.String, role: Schema.String }),
	Schema.TaggedStruct("Remove", { person: Schema.String }),
	Schema.TaggedStruct("RevokeInvitation", { id: Schema.String }),
	Schema.TaggedStruct("ResendInvitation", { id: Schema.String }),
])
export type SettingsChange = typeof SettingsChange.Type

/** Every settings change, on either host; a refusal says why. */
export class ChangeSettings extends Command.Service<ChangeSettings>()("dashboard/ChangeSettings", {
	args: { change: SettingsChange },
	error: DashboardRefused,
	mode: "queue",
	invalidates: () => [SettingsTag],
}) {
	static readonly layer = this.toLayer(Dashboard.useSync((dashboard) => ({ change }): Effect.Effect<void, DashboardRefused> => {
		switch (change._tag) {
			case "Profile": return dashboard.saveProfile(change)
			case "Notify": return dashboard.setNotify(change.keys, change.on)
			case "Digest": return dashboard.setDigest(change.digest)
			case "Invite": return dashboard.invite(change.email, change.role)
			case "Role": return dashboard.setRole(change.person, change.role)
			case "Remove": return dashboard.removeMember(change.person)
			case "RevokeInvitation": return dashboard.revokeInvitation(change.id)
			case "ResendInvitation": return dashboard.resendInvitation(change.id)
		}
	}))
}
