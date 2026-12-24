import { Query } from "effect/ui"
import { Schema } from "effect"
import { InboxTag, Notification } from "../domain/Inbox.ts"
import { Issues } from "../services/Issues.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** The signed-in person's notifications, newest first. */
export class ListNotifications extends Query.Service<ListNotifications>()("issue-tracker/ListNotifications", {
	success: Schema.Array(Notification),
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, InboxTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => () => issues.notifications))
}
