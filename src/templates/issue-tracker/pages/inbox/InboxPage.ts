import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { QueryView } from "../../../../QueryView.ts"
import { sx } from "../../../../Sx.ts"
import { space } from "../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { FocusInside } from "../../../shared/focus.ts"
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
import { pageKeys } from "../../../../PageKeys.ts"
import { ChangeNotifications } from "../../writes.ts"
import { AiMenu } from "../../components/AiMenu.ts"
import { me } from "../../domain/Issue.ts"

// `/inbox`: what happened on the issues you're part of. Each row says who did what to which issue,
// with the issue's status; j/k move, Enter opens (and marks it read), u toggles read, e clears it
// and s snoozes it until a time you pick. The list and what it does are `Notifications`, shared
// with the phone; the page adds its bar, loading and the command menu.

export const InboxPageMessage = UiSchema.TaggedEnum({
	RequestedCommand: { id: Schema.String },
	/** j or k with focus outside the list: move into it */
	PressedMoveKey: {},
	ClickedRetry: {},
})

const InboxPageModel = Schema.Struct({
	/** counts move keys pressed outside the list, each of which brings focus to its current row */
	focusAsked: Schema.Number,
})

const narrow = "@container (max-width: 639px)"

// the page's gutter, narrower on a phone, so nothing runs to the window's edge
const styles = stylex.create({
	ai: { width: "100%", maxWidth: 880, marginInline: "auto", paddingTop: space.md, paddingInline: { default: space.xl, [narrow]: space.lg }, boxSizing: "border-box" },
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
	init: () => ({ focusAsked: 0 }),
	subscriptions: () => [pageKeys([
		{ key: "j", message: InboxPageMessage.PressedMoveKey() },
		{ key: "k", message: InboxPageMessage.PressedMoveKey() },
	])],
	update: {
		PressedMoveKey: ($) => $.evolve({ focusAsked: (n) => n + 1 }),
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
		const issues = AsyncResult.getOrElse(h.queries.issues, () => [])
		const list = (loading: boolean) => Notifications(h, { key: "notifications", props: { now, loading } })
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Inbox" }] }),
			h.div.attrs(sx(styles.ai)).children(AiMenu(h, { key: "ai:inbox", props: { entity: "inbox", ref: me.id, label: "Inbox" } })),
			h.div.attrs(sx(styles.body)).onMount(FocusInside({ asked: model.focusAsked, target: '[tabindex="0"]' })).children(QueryView(h, h.queries.inbox, {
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
