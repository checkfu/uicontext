import { Command, Component, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import type { InboxItem } from "../../Inbox.core.ts"
import { localeSource } from "../../locale/key.ts"
import { themeSource } from "../../theme/key.ts"
import type { Notification } from "./domain/Inbox.ts"
import { type Issue, statusGlyph } from "./domain/Issue.ts"
import type { WorkflowState } from "../../domain/Workflow.ts"
import { personName } from "./domain/Workspace.ts"
import { GetWorkspace } from "./queries/GetWorkspace.ts"
import { ListIssues } from "./queries/ListIssues.ts"
import { ListNotifications } from "./queries/ListNotifications.ts"
import { IssueTrackerRoute } from "./routes.ts"
import { ChangeNotifications } from "./writes.ts"
import { issueValues } from "./domain/IssueValues.ts"

// The inbox's notifications, for the browser's Inbox page and the phone's Inbox tab: opening one
// marks it read and goes to its issue; Read, Done and Snooze write through `ChangeNotifications`.
// Each change shows at once, over the list, until the service's answer agrees. Hosts add the view.

export const NotificationsMessage = UiSchema.TaggedEnum({
	RequestedOpen: { item: Schema.String },
	RequestedRead: { items: Schema.Array(Schema.String), read: Schema.Boolean },
	RequestedDone: { item: Schema.String },
	RequestedSnooze: { item: Schema.String, until: Schema.NullOr(Schema.String) },
})

const NotificationsModel = Schema.Struct({
	/** what the person did, shown over the list until the list agrees */
	read: Schema.Record(Schema.String, Schema.Boolean),
	snoozed: Schema.Record(Schema.String, Schema.NullOr(Schema.String)),
	cleared: Schema.Array(Schema.String),
})
type NotificationsModel = typeof NotificationsModel.Type

const NotificationsDefinition = Component.define({
	name: "TrackerInbox",
	props: Schema.Struct({ now: Schema.String, loading: Schema.optional(Schema.Boolean) }),
	model: NotificationsModel,
	message: NotificationsMessage,
	reads: { locale: localeSource, theme: themeSource },
	queries: {
		inbox: { query: ListNotifications, args: () => ({}) },
		issues: { query: ListIssues, args: () => ({}) },
		workspace: { query: GetWorkspace, args: () => ({}) },
	},
})

/** The inbox with no view; hosts finish it with their own. */
export const NotificationsLogic = NotificationsDefinition.logic({
	init: () => ({ read: {}, snoozed: {}, cleared: [] }),
	update: ($, message) =>
		NotificationsMessage.match(message, {
			RequestedOpen: ({ item }) => {
				const found = AsyncResult.getOrElse($.queries.inbox, () => []).find((n) => n.id === item)
				if (found === undefined) return $.model
				return $.evolve({ read: (r) => ({ ...r, [item]: true }) })
					.run(ChangeNotifications.make({ change: { _tag: "Read", ids: [item], read: true } }))
					.run(Router.push(IssueTrackerRoute, IssueTrackerRoute.Issue({ params: { id: found.issue } })).pipe(Command.asNoop))
			},
			RequestedRead: ({ items, read }) =>
				$.evolve({ read: (r) => ({ ...r, ...Object.fromEntries(items.map((id) => [id, read])) }) })
					.run(ChangeNotifications.make({ change: { _tag: "Read", ids: items, read } })),
			RequestedDone: ({ item }) =>
				$.evolve({ cleared: (c) => [...c, item] }).run(ChangeNotifications.make({ change: { _tag: "Archive", id: item } })),
			RequestedSnooze: ({ item, until }) =>
				$.evolve({ snoozed: (s) => ({ ...s, [item]: until }) }).run(ChangeNotifications.make({ change: { _tag: "Snooze", id: item, until } })),
		}),
})

/** A notification as the Inbox lists it: the issue, what happened, by whom, with the issue's status. */
const itemOf = (n: Notification, issue: Pick<Issue, "title" | "values"> | undefined, model: NotificationsModel, states: ReadonlyArray<WorkflowState>): InboxItem => {
	const glyph = statusGlyph(states, issue === undefined ? undefined : issueValues(issue).status)
	const snoozedUntil = n.id in model.snoozed ? model.snoozed[n.id] : n.snoozedUntil
	return {
		id: n.id,
		title: issue?.title ?? n.issue,
		prefix: n.issue,
		summary: n.text,
		actor: { id: n.actor, name: personName(n.actor), kind: "person" },
		href: IssueTrackerRoute.print(IssueTrackerRoute.Issue({ params: { id: n.issue } })),
		at: n.at,
		read: model.read[n.id] ?? n.read,
		...(glyph === undefined ? {} : { glyph }),
		...(snoozedUntil == null ? {} : { snoozedUntil }),
	}
}

/** The rows to show: the notifications not cleared, each with what the person did over it. */
export const notificationItems = (
	notifications: ReadonlyArray<Notification>,
	issues: ReadonlyArray<Pick<Issue, "id" | "title" | "values">>,
	model: NotificationsModel,
	states: ReadonlyArray<WorkflowState>,
): ReadonlyArray<InboxItem> => {
	const byId = new Map(issues.map((i) => [i.id, i]))
	return notifications.filter((n) => !model.cleared.includes(n.id)).map((n) => itemOf(n, byId.get(n.issue), model, states))
}
