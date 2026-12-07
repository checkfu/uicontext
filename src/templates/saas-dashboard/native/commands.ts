import { Command } from "effect/ui"
import { Schema } from "effect"
import { CustomersTag, DashboardRefused, Note, NoticesTag } from "../domain/Dashboard.ts"
import { Dashboard } from "../services/Dashboard.ts"

// The writes the phone's screens make, over the same `Dashboard` service as the browser's. Each
// answers with the service's own result; a screen maps it to its message with `Command.match`.

/** A note on an account; the account's query refetches with it. */
export class AddNote extends Command.Service<AddNote>()("saas-dashboard/native/AddNote", {
	args: { customer: Schema.String, body: Schema.String },
	success: Note,
	error: DashboardRefused,
	mode: "queue",
	invalidates: () => [CustomersTag],
}) {
	static readonly layer = this.toLayer(Dashboard.useSync((dashboard) => ({ customer, body }) => dashboard.addNote(customer, body)))
}

/** Notifications read or unread. */
export class MarkRead extends Command.Service<MarkRead>()("saas-dashboard/native/MarkRead", {
	args: { ids: Schema.Array(Schema.String), read: Schema.Boolean },
	mode: "queue",
	invalidates: () => [NoticesTag],
}) {
	static readonly layer = this.toLayer(Dashboard.useSync((dashboard) => ({ ids, read }) => dashboard.markRead(ids, read)))
}

/** Charges failed payments again: which went through, and why the rest didn't. */
export class RetryPayments extends Command.Service<RetryPayments>()("saas-dashboard/native/RetryPayments", {
	args: { ids: Schema.Array(Schema.String) },
	success: Schema.Struct({ recovered: Schema.Array(Schema.String), failed: Schema.Array(Schema.Struct({ id: Schema.String, reason: Schema.String })) }),
	mode: "switch",
	invalidates: () => [CustomersTag],
}) {
	static readonly layer = this.toLayer(Dashboard.useSync((dashboard) => ({ ids }) => dashboard.retryPayments(ids)))
}
