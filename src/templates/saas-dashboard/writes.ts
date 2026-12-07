import { Command } from "effect/ui"
import { Schema } from "effect"
import { NoticesTag } from "./domain/Dashboard.ts"
import { Dashboard } from "./services/Dashboard.ts"

// Writes the browser's pages and the phone's screens both make, so both hosts run the same one.

/** Marks notices read or unread. */
export class MarkRead extends Command.Service<MarkRead>()("dashboard/MarkRead", {
	args: { ids: Schema.Array(Schema.String), read: Schema.Boolean },
	mode: "queue",
	invalidates: () => [NoticesTag],
}) {
	static readonly layer = this.toLayer(Dashboard.useSync((dashboard) => ({ ids, read }) => dashboard.markRead(ids, read)))
}
