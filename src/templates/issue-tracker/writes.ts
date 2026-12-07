import { Command } from "effect/ui"
import { Schema } from "effect"
import { InboxTag } from "./domain/Inbox.ts"
import { Issues } from "./services/Issues.ts"
import { Item, Value } from "../../domain/Record.ts"
import { IssueNotFound, IssueRefused, IssuesTag, NewIssue, TriageDecision } from "./domain/Issue.ts"

// The writes both hosts make, over the `Issues` service. One that answers does so with the service's
// own result; a page or a screen maps it to its message with `Command.map` or `Command.match`.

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

/** One field of one issue: the issue page's edits. */
export class EditIssue extends Command.Service<EditIssue>()("issue-tracker/EditIssue", {
	args: { id: Schema.String, key: Schema.String, value: Value },
	success: Item,
	error: Schema.Union([IssueRefused, IssueNotFound]),
	mode: "queue",
	invalidates: () => [IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ id, key, value }) => issues.update({ id, key, value })))
}

/** A new issue; its key comes back with it. */
export class CreateIssue extends Command.Service<CreateIssue>()("issue-tracker/CreateIssue", {
	args: { issue: NewIssue },
	success: Item,
	error: IssueRefused,
	invalidates: () => [IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ issue }) => issues.create(issue)))
}

/** Accepts or declines an issue waiting in triage. */
export class TriageIssue extends Command.Service<TriageIssue>()("issue-tracker/TriageIssue", {
	args: { id: Schema.String, decision: TriageDecision },
	success: Item,
	error: Schema.Union([IssueRefused, IssueNotFound]),
	mode: "queue",
	invalidates: () => [IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ id, decision }) => issues.triage(id, decision)))
}
