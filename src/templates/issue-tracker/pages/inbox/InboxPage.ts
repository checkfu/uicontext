import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Inbox, type InboxItem } from "../../../../Inbox.ts"
import { QueryView } from "../../../../QueryView.ts"
import { sx } from "../../../../Sx.ts"
import { space } from "../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { timeZone } from "../../../shared/clock.ts"
import { commandOf, navigationCommands } from "../../commands.ts"
import { PageEvents } from "../../components/scope.ts"
import { TrackerCommands } from "../../components/TrackerCommands.ts"
import { InboxTag, type Notification } from "../../domain/Inbox.ts"
import { statusGlyph } from "../../domain/Issue.ts"
import { personName, type Workspace } from "../../domain/Workspace.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ListIssues } from "../../queries/ListIssues.ts"
import { ListNotifications } from "../../queries/ListNotifications.ts"
import { ListViews } from "../../queries/ListViews.ts"
import { ReloadIssues } from "../../queries/ReloadIssues.ts"
import { IssueTrackerRoute, SIDEBAR } from "../../routes.ts"
import { Issues, IssuesLive } from "../../services/Issues.ts"
import { pageKeys } from "../../../../PageKeys.ts"
import { only } from "../../../../Emit.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/inbox`: what happened on the issues you're part of. Each row says who did what to which issue,
// with the issue's status; j/k move, Enter opens (and marks it read), u toggles read, e clears it
// and s snoozes it until a time you pick. Every change shows at once: the page keeps what you did
// over the list until the backend's answer comes back the same.

export const InboxPageMessage = UiSchema.TaggedEnum({
	RequestedOpen: { item: Schema.String },
	RequestedRead: { items: Schema.Array(Schema.String), read: Schema.Boolean },
	RequestedDone: { item: Schema.String },
	RequestedSnooze: { item: Schema.String, until: Schema.NullOr(Schema.String) },
	RequestedCommand: { id: Schema.String },
	/** j or k with focus outside the list: move into it */
	PressedMoveKey: {},
	ClickedRetry: {},
})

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

/** Focuses the inbox's current row, unless focus is already in the list. */
const FocusInbox = Command.make("InboxPage/FocusInbox", {}, () => Effect.sync(() => {
	const list = document.querySelector<HTMLElement>("[data-inbox-list]")
	if (list !== null && !list.contains(document.activeElement)) list.querySelector<HTMLElement>('[tabindex="0"]')?.focus()
	return Component.noop
}))

const InboxPageModel = Schema.Struct({
	/** what the person did, shown over the list until the list agrees */
	read: Schema.Record(Schema.String, Schema.Boolean),
	snoozed: Schema.Record(Schema.String, Schema.NullOr(Schema.String)),
	cleared: Schema.Array(Schema.String),
})

const styles = stylex.create({
	body: { display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0, width: "100%", maxWidth: 880, marginInline: "auto", paddingBlock: space.md, boxSizing: "border-box" },
})

const emptyWorkspace: Workspace = { cycles: [], projects: [] }
const HOUR = 3_600_000

/** When a row can sleep until, from now: an hour, tomorrow morning, next Monday morning. */
export const snoozeChoices = (now: string) => {
	const at = new Date(now)
	const morning = (days: number) => {
		const d = new Date(at)
		d.setDate(d.getDate() + days)
		d.setHours(9, 0, 0, 0)
		return d.toISOString()
	}
	const untilMonday = ((8 - at.getDay()) % 7) || 7
	return [
		{ label: "An hour from now", until: new Date(at.getTime() + HOUR).toISOString() },
		{ label: "Tomorrow", until: morning(1) },
		{ label: "Next week", until: morning(untilMonday) },
	]
}

export const InboxPageNoDeps = Html.component({
	name: "InboxPage",
	props: Schema.Struct({ now: Schema.String }),
	model: InboxPageModel,
	message: InboxPageMessage,
	events: PageEvents,
	reads: { locale: localeSource },
	queries: {
		inbox: { query: ListNotifications, args: () => ({}) },
		issues: { query: ListIssues, args: () => ({}) },
		views: { query: ListViews, args: () => ({}) },
		workspace: { query: GetWorkspace, args: () => ({}) },
	},
}).make({
	init: () => ({ read: {}, snoozed: {}, cleared: [] }),
	subscriptions: () => [pageKeys("IssueInbox", [
		{ key: "j", message: InboxPageMessage.PressedMoveKey() },
		{ key: "k", message: InboxPageMessage.PressedMoveKey() },
	])],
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
		PressedMoveKey: ($) => $.run(FocusInbox.make()),
		ClickedRetry: ($) => $.run(ReloadIssues.make()),
		RequestedCommand: ($, { id }) => {
			const command = commandOf(id)
			switch (command?._tag) {
				case "go": return $.run(Router.push(IssueTrackerRoute, command.route).pipe(Command.asNoop))
				case "create": return $.emit(PageEvents.RequestedCreate({ values: {} }))
				case "shortcuts": return $.emit(PageEvents.RequestedShortcuts())
				default: return $.model
			}
		},
	},
	view: (h, model) => {
		const { now } = h.props
		const notifications = AsyncResult.getOrElse(h.queries.inbox, () => [])
		const issues = AsyncResult.getOrElse(h.queries.issues, () => [])
		const byId = new Map(issues.map((i) => [i.id, i]))
		const items = notifications
			.filter((n) => !model.cleared.includes(n.id))
			.map((n): InboxItem => itemOf(n, byId.get(n.issue), model))
		const list = (loading: boolean) => Inbox(h, {
			key: "inbox",
			props: {
				label: "Inbox", agentId: "issue-tracker-inbox", items, now, snoozeChoices: snoozeChoices(now), locale: localeOf(h, undefined) ?? "en-US", timeZone,
				loading, empty: "You’re all caught up.", preview: "two-lines",
			},
			onEmit: only({
				RequestedOpen: ({ item }) => InboxPageMessage.RequestedOpen({ item }),
				RequestedRead: ({ items, read }) => InboxPageMessage.RequestedRead({ items, read }),
				RequestedDone: ({ item }) => InboxPageMessage.RequestedDone({ item }),
				RequestedSnooze: ({ item, until }) => InboxPageMessage.RequestedSnooze({ item, until }),
			}),
		})
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Inbox" }] }),
			h.div.attrs({ "data-inbox-list": "", ...sx(styles.body) }).children(QueryView(h, h.queries.inbox, {
				label: "Loading inbox",
				fill: true,
				loading: () => list(true),
				copy: { Unreachable: "Couldn’t load your inbox." },
				retry: InboxPageMessage.ClickedRetry(),
				ready: () => list(false),
			})),
			TrackerCommands(h, {
				commands: navigationCommands(issues, AsyncResult.getOrElse(h.queries.views, () => []), AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace), now),
				onCommand: (id) => InboxPageMessage.RequestedCommand({ id }),
			}),
		)
	},
})

/** A notification as the Inbox lists it: the issue, what happened, by whom, with the issue's status. */
const itemOf = (n: Notification, issue: { readonly title: string; readonly values: Readonly<Record<string, unknown>> } | undefined, model: typeof InboxPageModel.Type): InboxItem => {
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

export const InboxPage = InboxPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(ListNotifications.layer, ListIssues.layer, ListViews.layer, GetWorkspace.layer, ChangeNotifications.layer).pipe(Layer.provide(IssuesLive)),
))
