import { Command } from "effect/ui"
import { Schema } from "effect"
import { InboxTag } from "./domain/Inbox.ts"
import { Issues } from "./services/Issues.ts"

// Writes the browser's pages and the phone's screens both make, so both hosts run the same one.

/** Writes to the inbox; the service doesn't refuse them, so they report nothing. */
export class ChangeNotifications extends Command.Service<ChangeNotifications>()("issue-tracker/ChangeNotifications", {
	args: {
		change: Schema.Union([
			Schema.TaggedStruct("Read", { ids: Schema.Array(Schema.String), read: Schema.Boolean }),
			Schema.TaggedStruct("Snooze", { id: Schema.String, until: Schema.NullOr(Schema.String) }),
			Schema.TaggedStruct("Archive", { id: Schema.String }),
		]),
	},
	invalidates: () => [InboxTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ change }) =>
		change._tag === "Read" ? issues.markRead(change.ids, change.read) : change._tag === "Snooze" ? issues.snooze(change.id, change.until) : issues.archive(change.id)))
}
