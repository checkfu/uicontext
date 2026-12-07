import { Command } from "effect/ui"
import { Schema } from "effect"
import { Item, Value } from "../../../domain/Record.ts"
import { InboxTag } from "../domain/Inbox.ts"
import { IssueNotFound, IssueRefused, IssuesTag, NewIssue, TriageDecision } from "../domain/Issue.ts"
import { Issues } from "../services/Issues.ts"

// The writes the phone's screens make, over the same `Issues` service as the browser's. Each answers
// with the service's own result; a screen maps it to its message with `Command.match`.

/** One field of one issue: the issue page's edits. */
export class EditIssue extends Command.Service<EditIssue>()("issue-tracker/native/EditIssue", {
	args: { id: Schema.String, key: Schema.String, value: Value },
	success: Item,
	error: Schema.Union([IssueRefused, IssueNotFound]),
	mode: "queue",
	invalidates: () => [IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ id, key, value }) => issues.update({ id, key, value })))
}

/** A new issue; its key comes back with it. */
export class CreateIssue extends Command.Service<CreateIssue>()("issue-tracker/native/CreateIssue", {
	args: { issue: NewIssue },
	success: Item,
	error: IssueRefused,
	invalidates: () => [IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ issue }) => issues.create(issue)))
}

/** Accepts or declines an issue waiting in triage. */
export class TriageIssue extends Command.Service<TriageIssue>()("issue-tracker/native/TriageIssue", {
	args: { id: Schema.String, decision: TriageDecision },
	success: Item,
	error: Schema.Union([IssueRefused, IssueNotFound]),
	invalidates: () => [IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ id, decision }) => issues.triage(id, decision)))
}

/** Marks notifications read or unread, snoozes one, or clears it. The service doesn't refuse these. */
export class ChangeNotifications extends Command.Service<ChangeNotifications>()("issue-tracker/native/ChangeNotifications", {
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
