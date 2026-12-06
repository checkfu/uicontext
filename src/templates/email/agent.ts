import { Schema } from "effect"
import { allowList, type TaskTool } from "../../agent/AgentPage.ts"
import { ThreadChange } from "./domain/Mail.ts"

// What a browser agent may do in the mail client. The page's three fixed tools (snapshot, query,
// act) reach every component listed in `allow`; the task tools below are named shortcuts for what
// people ask an agent most. Every action runs through the same `update` a key press does, so each
// change can be undone. An agent drafts; a person sends.

export const tasks: ReadonlyArray<TaskTool> = [
	{
		name: "email_open_mailbox",
		title: "Open a mailbox",
		description: "Open inbox, starred, snoozed, sent, scheduled, drafts, all, spam, trash, or a label as label:<id>.",
		target: { id: "email", action: "RequestedOpenBox" },
		input: Schema.Struct({ box: Schema.String }),
	},
	{
		name: "email_open_conversation",
		title: "Open a conversation",
		description: "Open a conversation by its id, such as t1.",
		target: { id: "email", action: "RequestedOpenThread" },
		input: Schema.Struct({ id: Schema.String }),
	},
	{
		name: "email_search",
		title: "Search mail",
		description: "Search with words and operators: from:, to:, has:attachment, is:unread, is:starred, before:YYYY-MM-DD, after:YYYY-MM-DD, in:anywhere, label:name.",
		target: { id: "email-mailbox", action: "RequestedSearch" },
		input: Schema.Struct({ query: Schema.String }),
	},
	{
		name: "email_change_conversations",
		title: "Archive, delete, star, label or snooze",
		description: "Change conversations by id: { _tag: Archive }, { _tag: Trash }, { _tag: Star, on }, { _tag: Read, on }, { _tag: Labels, add, remove }, { _tag: Snooze, until: ISO time }. The person can undo it.",
		target: { id: "email-mailbox", action: "RequestedChange" },
		input: Schema.Struct({ ids: Schema.Array(Schema.String), change: ThreadChange }),
	},
	{
		name: "email_draft",
		title: "Draft a message",
		description: "Open a compose window with a message for the person to check and send: to (comma-separated addresses), subject, body as Markdown.",
		target: { id: "email", action: "RequestedDraft" },
		input: Schema.Struct({ to: Schema.String, subject: Schema.String, body: Schema.String }),
	},
]

export const allow = allowList({
	actions: ["Email.*", "MailPage.*", "SettingsPage.*", "AppShell.*"],
	tasks: tasks.map((task) => task.name),
})
