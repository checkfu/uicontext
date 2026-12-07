import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import type { InboxItem } from "../../../../Inbox.core.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { Inbox } from "../../../../native/Inbox.ts"
import { Skeleton } from "../../../../native/Skeleton.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { type Notification, snoozeChoices } from "../../domain/Inbox.ts"
import { statusGlyph } from "../../domain/Issue.ts"
import { personName } from "../../domain/Workspace.ts"
import { ListIssues } from "../../queries/ListIssues.ts"
import { ListNotifications } from "../../queries/ListNotifications.ts"
import { IssueTrackerRoute } from "../../routes.ts"
import { ChangeNotifications } from "../../writes.ts"

// What happened on the issues you're part of, on the native Inbox: a tap opens the issue over the
// inbox and marks it read; Read, Done and Snooze sit on each row. Each change shows at once, over
// the list, until the service's answer agrees.

const InboxScreenModel = Schema.Struct({
	read: Schema.Record(Schema.String, Schema.Boolean),
	snoozed: Schema.Record(Schema.String, Schema.NullOr(Schema.String)),
	cleared: Schema.Array(Schema.String),
})

const InboxScreenMessage = UiSchema.TaggedEnum({
	RequestedOpen: { item: Schema.String },
	RequestedRead: { items: Schema.Array(Schema.String), read: Schema.Boolean },
	RequestedDone: { item: Schema.String },
	RequestedSnooze: { item: Schema.String, until: Schema.NullOr(Schema.String) },
	RequestedAction: {},
	RequestedUndo: {},
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.panel },
	loading: { padding: t.space.xl, gap: t.space.lg },
} as const))

/** A notification as the Inbox lists it: the issue, what happened, by whom, with the issue's status. */
const itemOf = (n: Notification, issue: { readonly title: string; readonly values: Readonly<Record<string, unknown>> } | undefined, model: typeof InboxScreenModel.Type): InboxItem => {
	const glyph = statusGlyph((issue?.values["status"] ?? null) as never)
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

export const InboxScreen = Native.component({
	name: "TrackerInbox",
	props: Schema.Struct({ now: Schema.String }),
	model: InboxScreenModel,
	message: InboxScreenMessage,
	reads: { theme: themeSource },
	queries: {
		inbox: { query: ListNotifications, args: () => ({}) },
		issues: { query: ListIssues, args: () => ({}) },
	},
}).make({
	init: () => ({ read: {}, snoozed: {}, cleared: [] }),
	update: {
		RequestedOpen: ($, { item }) => {
			const found = AsyncResult.getOrElse($.queries.inbox, () => []).find((n) => n.id === item)
			if (found === undefined) return $.model
			return $.evolve({ read: (r) => ({ ...r, [item]: true }) })
				.run(ChangeNotifications.make({ change: { _tag: "Read", ids: [item], read: true } }))
				.run(Router.push(IssueTrackerRoute, IssueTrackerRoute.Issue({ params: { id: found.issue } })).pipe(Command.asNoop))
		},
		RequestedRead: ($, { items, read }) =>
			$.evolve({ read: (r) => ({ ...r, ...Object.fromEntries(items.map((id) => [id, read])) }) })
				.run(ChangeNotifications.make({ change: { _tag: "Read", ids: items, read } })),
		RequestedDone: ($, { item }) =>
			$.evolve({ cleared: (c) => [...c, item] }).run(ChangeNotifications.make({ change: { _tag: "Archive", id: item } })),
		RequestedSnooze: ($, { item, until }) =>
			$.evolve({ snoozed: (s) => ({ ...s, [item]: until }) }).run(ChangeNotifications.make({ change: { _tag: "Snooze", id: item, until } })),
		// notifications have no answers on their rows and no undo bar
		RequestedAction: ($) => $.model,
		RequestedUndo: ($) => $.model,
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const { now } = h.props
		if (AsyncResult.isInitial(h.queries.inbox)) {
			return h.view.style(s.loading).children([0, 1, 2, 3].map((i) => h.view.key(`s${i}`).children(Skeleton(h, { shape: "rect", height: 56 }))))
		}
		if (AsyncResult.isFailure(h.queries.inbox)) return EmptyState(h, { title: "Your inbox didn't load", hint: "Check your connection and try again." })
		const byId = new Map(AsyncResult.getOrElse(h.queries.issues, () => []).map((i) => [i.id, i]))
		const items = AsyncResult.getOrElse(h.queries.inbox, () => [])
			.filter((n) => !model.cleared.includes(n.id))
			.map((n) => itemOf(n, byId.get(n.issue), model))
		return h.view.style(s.screen).children(
			Inbox(h, {
				key: "inbox",
				props: { label: "Inbox", items, now, snoozeChoices: snoozeChoices(now), empty: "You're all caught up.", preview: "two-lines" },
				onEmit: {
					RequestedOpen: ({ item }) => InboxScreenMessage.RequestedOpen({ item }),
					RequestedRead: ({ items, read }) => InboxScreenMessage.RequestedRead({ items, read }),
					RequestedDone: ({ item }) => InboxScreenMessage.RequestedDone({ item }),
					RequestedSnooze: ({ item, until }) => InboxScreenMessage.RequestedSnooze({ item, until }),
					RequestedAction: () => InboxScreenMessage.RequestedAction(),
					RequestedUndo: () => InboxScreenMessage.RequestedUndo(),
				},
			}),
		)
	},
})
