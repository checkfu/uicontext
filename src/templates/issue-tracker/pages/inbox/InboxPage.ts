import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { QueryView } from "../../../../QueryView.ts"
import { sx } from "../../../../Sx.ts"
import { space } from "../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { commandOf, navigationCommands } from "../../commands.ts"
import { PageEvents } from "../../components/scope.ts"
import { Notifications } from "../../components/Notifications.ts"
import { TrackerCommands } from "../../components/TrackerCommands.ts"
import { emptyWorkspace, type Workspace } from "../../domain/Workspace.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ListIssues } from "../../queries/ListIssues.ts"
import { ListNotifications } from "../../queries/ListNotifications.ts"
import { ListViews } from "../../queries/ListViews.ts"
import { ReloadIssues } from "../../queries/ReloadIssues.ts"
import { IssueTrackerRoute, SIDEBAR } from "../../routes.ts"
import { IssuesLive } from "../../services/Issues.ts"
import { ChangeNotifications } from "../../writes.ts"

// `/inbox`: what happened on the issues you're part of. Each row says who did what to which issue,
// with the issue's status; j/k move, Enter opens (and marks it read), u toggles read, e clears it
// and s snoozes it until a time you pick. The list and what it does are `Notifications`, shared
// with the phone; the page adds its bar, loading and the command menu. The list is the page's main
// one: j, k and the arrows reach it from anywhere on the page, wherever the page keys' rule lets a
// single key through.

export const InboxPageMessage = UiSchema.TaggedEnum({
	RequestedCommand: { id: Schema.String },
	ClickedRetry: {},
})

const InboxPageModel = Schema.Struct({})

const narrow = "@container (max-width: 639px)"

// the page's gutter, narrower on a phone, so nothing runs to the window's edge
const styles = stylex.create({
	body: { display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0, width: "100%", maxWidth: 880, marginInline: "auto", paddingBlock: space.md, paddingInline: { default: space.xl, [narrow]: space.lg }, boxSizing: "border-box" },
})

export const InboxPageNoDeps = Html.component({
	name: "InboxPage",
	props: Schema.Struct({ now: Schema.String }),
	model: InboxPageModel,
	message: InboxPageMessage,
	events: PageEvents,
	queries: {
		inbox: { query: ListNotifications, args: () => ({}) },
		issues: { query: ListIssues, args: () => ({}) },
		views: { query: ListViews, args: () => ({}) },
		workspace: { query: GetWorkspace, args: () => ({}) },
	},
}).make({
	init: () => ({}),
	update: {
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
	view: (h) => {
		const { now } = h.props
		const issues = AsyncResult.getOrElse(h.queries.issues, () => [])
		const list = (loading: boolean) => Notifications(h, { key: "notifications", props: { now, loading } })
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Inbox" }] }),
			h.div.attrs(sx(styles.body)).children(QueryView(h, h.queries.inbox, {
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

export const InboxPage = InboxPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(ListNotifications.layer, ListIssues.layer, ListViews.layer, GetWorkspace.layer, ChangeNotifications.layer).pipe(Layer.provide(IssuesLive)),
))
