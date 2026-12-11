import * as Native from "@effect/ui-native/Native"
import { Command, Component, Router, RouterStack, Subscription, UiSchema } from "effect/ui"
import { Layer, Option, Schema, Stream } from "effect"
import { sampleFilePicker } from "../../../FilePicker.core.ts"
import { AsyncResult } from "effect/reactivity"
import { type Item, type SavedView, Value } from "../../../domain/Record.ts"
import { RefetchChanged, trackerEvents } from "../queries/TrackerEvents.ts"
import { AppFrame, type FrameSection, noLift } from "../../../native/AppFrame.ts"
import { Button } from "../../../native/Button.ts"
import { ConfirmDialog, Dialog } from "../../../native/Dialog.ts"
import { TextField } from "../../../native/TextField.ts"
import { contextMenuClosed, ContextMenuState, type MenuEntry } from "../../../Menu.core.ts"
import { EmptyState } from "../../../native/EmptyState.ts"
import { headedPage, type Page, pageOf, pastPageTitle, withPage } from "../../../native/LargeTitle.ts"
import { Icon } from "../../../native/Icon.ts"
import { toneColor } from "../../../native/ViewMark.ts"
import { LayoutProvider, layoutSource, type ServicesOf, splitPush, stackPanes } from "../../../native/Layout.ts"
import { ThemeProvider, themeOf, themeSource } from "../../../native/Theme.ts"
import { appearanceTheme } from "../../../native/Appearance.ts"
import { resolveAppearance } from "../../../domain/Appearance.ts"
import { GetSettings } from "../queries/Settings.ts"
import { Toaster } from "../../../native/Toast.ts"
import { localeSource } from "../../../locale/key.ts"
import { pushTo, topOf, switchTab, SwitchTab } from "../../../layout/stack.ts"
import { clock, sampleNow } from "../../shared/clock.ts"
import { me } from "../domain/Issue.ts"
import { emptyWorkspace, inTriage, teamIn, activeTeams, cycleName, type Workspace } from "../domain/Workspace.ts"
import { GetIssue } from "../queries/GetIssue.ts"
import { GetWorkspace } from "../queries/GetWorkspace.ts"
import { ListIssues } from "../queries/ListIssues.ts"
import { ListNotifications } from "../queries/ListNotifications.ts"
import { ListProjectViews, ListViews } from "../queries/ListViews.ts"
import { defaultSidebar, IssueTrackerRoute, MINE, searchRoute } from "../routes.ts"
import { IssuesLive } from "../services/Issues.ts"
import { isSnoozed } from "../components/triage.ts"
import { SidebarCustomizer } from "../../../native/SidebarCustomizer.ts"
import { Preferences } from "./screens/Preferences.ts"
import { arrangeSections, SidebarLayout, withDrop } from "../../../domain/SidebarLayout.ts"
import { AddLabelTo, ArchiveIssues, ConvertToProject, DeleteIssues, ChangeFavorites, DiscardIssueDrafts, FavoriteIssues, SaveIssueDraft, ChangeView, ChangeCycle, SaveProject, TrashProject, ChangeComment, ChangeFiles, DescribeIssue, SetBlockers, ChangeLinks, ChangeNotifications, ChangePullRequest, SummarizeDiscussion, CreateIssue, CopyIssue, RemindAbout, ChangeUpdate, ChangeResources, PostProjectUpdate, DecideSuggestion, EditIssue, SetIssueValues, TriageIssue } from "../writes.ts"
import { ListSuggestions } from "../queries/ListSuggestions.ts"
import { SearchIssues } from "../queries/SearchIssues.ts"
import { InboxScreen } from "./screens/Inbox.ts"
import { IssueScreen, undoOf } from "./screens/Issue.ts"
import { IssueList } from "./screens/IssueList.ts"
import { NewIssue } from "./screens/NewIssue.ts"
import { CycleScreen, CyclesScreen, ProjectScreen, ProjectsScreen } from "./screens/Plans.ts"
import { IssueDraftsScreen } from "./screens/IssueDrafts.ts"
import { ListIssueDrafts } from "../queries/IssueDrafts.ts"
import { ListProjectDrafts } from "../queries/ProjectDrafts.ts"
import { FavoritesScreen } from "./screens/Favorites.ts"
import { ArchiveScreen } from "./screens/Archive.ts"
import { ViewsScreen } from "./screens/Views.ts"
import { GetProjectActivity } from "../queries/GetProjectActivity.ts"
import { FavoriteStar } from "./FavoriteStar.ts"
import { isFavorite } from "../../../domain/Favorites.ts"
import { favoriteLinkId, favoriteMove } from "../favorites.ts"
import { type FavoriteKind, favoriteHref, favoriteIcon } from "../domain/Favorites.ts"
import { ListFavorites } from "../queries/Favorites.ts"
import { SearchScreen } from "./screens/Search.ts"
import { SignInScreen } from "./screens/SignIn.ts"
import { SettingsScreen } from "./screens/Settings.ts"
import { TriageScreen } from "./screens/Triage.ts"

// The issue tracker on a phone: a stack of screens over the same routes, queries and service as the
// browser's. A list is the bottom screen and an issue pushes over it; the tab bar holds the Inbox,
// All issues and My issues, and the drawer triage, cycles, projects, the saved views and the teams.
// New issue is on every screen's bar. On a tablet the places sit in a sidebar, and held sideways an
// issue, a cycle or a project opens beside the list it came from. A long press on a view or a team in
// the drawer stars it, or renames or deletes a view.

const TrackerMessage = UiSchema.TaggedEnum({
	Navigated: { navigation: RouterStack.Navigation(IssueTrackerRoute) },
	Ticked: { now: Schema.String },
	/** someone else changed something: refetch it */
	HeardChange: {},
	ChangedDrawer: { open: Schema.Boolean },
	ToggledCustomize: { open: Schema.Boolean },
	ToggledPreferences: { open: Schema.Boolean },
	ChangedSidebar: { layout: SidebarLayout },
	/** a Plan link dragged: where the finger is, and the order it dropped into */
	LiftedLink: { lift: Schema.Struct({ item: Schema.NullOr(Schema.String), dy: Schema.Number }), layout: SidebarLayout },
	PressedBack: {},
	Opened: { href: Schema.String },
	PressedNewIssue: {},
	PressedSearch: {},
	PressedSignOut: {},
	ClosedNewIssue: {},
	CreatedIssue: { id: Schema.String },
	/** the toast's Open, on a new issue */
	PressedOpenIssue: { id: Schema.String },
	/** a saved draft's toast's Open: the sheet again, filled */
	PressedOpenDraft: { id: Schema.String },
	PressedRestoreProject: { id: Schema.String },
	/** an edit's toast's Undo: the value it had */
	PressedUndoEdit: { item: Schema.String, key: Schema.String, value: Value },
	ChangedLinkMenu: { menu: ContextMenuState },
	/** a favorite held, carried or let go in the drawer; a move when it lands */
	LiftedFavorite: { lift: Schema.Struct({ item: Schema.NullOr(Schema.String), dy: Schema.Number }), move: Schema.NullOr(Schema.Struct({ section: Schema.String, item: Schema.String, before: Schema.NullOr(Schema.String) })) },
	/** an action from a drawer view's or team's long-press menu */
	PickedLinkAction: { link: Schema.String, value: Schema.String },
	TypedViewName: { name: Schema.String },
	PressedSaveViewName: {},
	ClosedRename: {},
	ConfirmedDeleteView: {},
	ClosedDeleteView: {},
	Settled: {},
})

/** The routes that open in the detail pane on a split screen. */
const isRecord = (route: IssueTrackerRoute) => !isPlace(route)

const TrackerModel = Schema.Struct({
	stack: RouterStack.Stack(IssueTrackerRoute),
	now: Schema.String,
	drawer: Schema.Boolean,
	/** the new issue's starting values while its sheet is open, with a count that names each opening */
	creating: Schema.NullOr(Schema.Struct({ values: Schema.Record(Schema.String, Value), n: Schema.Number, draft: Schema.optional(Schema.String) })),
	opened: Schema.Number,
	/** a drawer view's or team's long-press menu */
	linkMenu: ContextMenuState,
	/** the favorite being carried in the drawer */
	lift: Schema.Struct({ item: Schema.NullOr(Schema.String), dy: Schema.Number }),
	/** the view being renamed from that menu, and its name so far */
	renaming: Schema.NullOr(Schema.Struct({ view: Schema.String, name: Schema.String })),
	/** the view whose delete is being confirmed */
	deleting: Schema.NullOr(Schema.String),
	/** how the person arranged the drawer, and whether its sheet is open */
	sidebar: SidebarLayout,
	customizing: Schema.Boolean,
	/** your own preferences' sheet is open */
	preferring: Schema.Boolean,
})

const VIEW = "view:"
const TEAM = "team:"

/** A drawer view's or team's actions: the star first, then what's only theirs. */
const linkEntries = (link: string, starred: boolean): ReadonlyArray<MenuEntry> => {
	const kind = link.startsWith(VIEW) ? "view" : link.startsWith(TEAM) ? "team" : undefined
	if (kind === undefined) return []
	const common: ReadonlyArray<MenuEntry> = [
		{ _tag: "Item", value: "open", label: "Open" },
		{ _tag: "Item", value: "star", label: starred ? "Remove from favorites" : "Add to favorites" },
	]
	return kind === "view"
		? [...common, { _tag: "Item", value: "rename", label: "Rename…" }, { _tag: "Separator" }, { _tag: "Item", value: "delete", label: "Delete view…", tone: "danger" }]
		: common
}

const settled = () => TrackerMessage.Settled()

const push = pushTo(IssueTrackerRoute)


/** A top-level screen, as opposed to one record's page. */
const isPlace = (route: IssueTrackerRoute) => route._tag !== "Issue" && route._tag !== "Cycle" && route._tag !== "Project"

/** The link a route lights up, in the drawer and the tab bar. */
const currentLink = (route: IssueTrackerRoute): string | undefined => {
	switch (route._tag) {
		case "Issues": return "issues"
		case "View": return `view:${route.params.view}`
		case "MyIssues": case "MyView": return "mine"
		case "Team": case "TeamView": return `team:${route.params.team}`
		case "Inbox": return "inbox"
		case "Triage": return "triage"
		case "Cycles": case "Cycle": return "cycles"
		case "Projects": case "Project": return "projects"
		case "IssueDrafts": return "issue-drafts"
		case "Favorites": return "favorites"
		case "Views": return "views"
		case "Archive": case "Deleted": return "archive"
		case "Search": return "search"
		case "Settings": case "SettingsTab": return "settings"
		default: return undefined
	}
}

const titleOf = (route: IssueTrackerRoute, workspace: Workspace): string => {
	switch (route._tag) {
		case "MyIssues": case "MyView": return "My issues"
		case "Team": case "TeamView": return teamIn(workspace, route.params.team)?.name ?? "Team"
		case "Issue": return route.params.id
		case "Inbox": return "Inbox"
		case "Triage": return "Triage"
		case "Cycles": case "Cycle": return "Cycles"
		case "Projects": case "Project": return "Projects"
		case "IssueDrafts": return "Drafts"
		case "Favorites": return "Favorites"
		case "Views": return "Views"
		case "Archive": case "Deleted": return "Archive"
		case "Search": return "Search"
		case "Settings": case "SettingsTab": return "Settings"
		case "NotFound": case "SignIn": case "Join": return ""
		default: return "Issues"
	}
}

/** What the bar's star pins on this screen: the record it shows, or the list's team or view. */
const favoriteOn = (route: IssueTrackerRoute, workspace: Workspace, issues: ReadonlyArray<Item>, views: ReadonlyArray<SavedView>): { readonly kind: FavoriteKind; readonly target: string; readonly label: string } | undefined => {
	const view = (id: string | undefined, mine: boolean) => {
		const saved = views.find((v) => v.id === id)
		return saved === undefined ? undefined : { kind: "view" as const, target: saved.id, label: mine ? `My issues: ${saved.label}` : saved.label }
	}
	switch (route._tag) {
		case "Issue": {
			const issue = issues.find((i) => i.id === route.params.id)
			return issue === undefined ? undefined : { kind: "issue", target: issue.id, label: `${issue.id} ${issue.title}` }
		}
		case "Project": {
			const project = workspace.projects.find((p) => p.id === route.params.id)
			return project === undefined ? undefined : { kind: "project", target: project.id, label: project.name }
		}
		case "Cycle": {
			const cycle = workspace.cycles.find((c) => c.id === route.params.id)
			return cycle === undefined ? undefined : { kind: "cycle", target: cycle.id, label: cycleName(cycle) }
		}
		case "Team": case "TeamView": {
			const team = teamIn(workspace, route.params.team)
			return team === undefined ? undefined : { kind: "team", target: team.id, label: team.name }
		}
		case "Issues": return view(views.find((v) => !v.id.startsWith(MINE))?.id, false)
		case "View": return view(route.params.view, false)
		case "MyView": return view(route.params.view, true)
		default: return undefined
	}
}

/** The places whose screens draw their large title at the top of their list. */
const scrollsTitle = (route: IssueTrackerRoute) => {
	switch (route._tag) {
		case "Issues": case "View": case "Team": case "TeamView": case "MyIssues": case "MyView":
		case "Triage": case "Cycles": case "Projects": case "IssueDrafts": case "Favorites": case "Views": case "Archive": case "Deleted": case "Settings": case "SettingsTab":
			return true
		default: return false
	}
}

const undoAction = (toast: string) => {
	const edit = undoOf(toast)
	return edit === undefined ? undefined : { label: "Undo", message: TrackerMessage.PressedUndoEdit(edit) }
}

/** Each route's screen. */
const screen = (s: Native.H<never>, route: IssueTrackerRoute, now: string, page?: Page) =>
	IssueTrackerRoute.match(route, {
		Issues: () => IssueList(s, { key: "list", props: { scope: { _tag: "All" }, view: null, ...withPage(page) } }),
		View: ({ params }) => IssueList(s, { key: "list", props: { scope: { _tag: "All" }, view: params.view, ...withPage(page) } }),
		Team: ({ params }) => IssueList(s, { key: "list", props: { scope: { _tag: "Team", team: params.team }, view: null, ...withPage(page) } }),
		TeamView: ({ params }) => IssueList(s, { key: "list", props: { scope: { _tag: "Team", team: params.team }, view: params.view, ...withPage(page) } }),
		MyIssues: () => IssueList(s, { key: "list", props: { scope: { _tag: "Mine" }, view: null, ...withPage(page) } }),
		MyView: ({ params }) => IssueList(s, { key: "list", props: { scope: { _tag: "Mine" }, view: params.view, ...withPage(page) } }),
		Issue: ({ params }) => IssueScreen(s, { key: `issue:${params.id}`, props: { id: params.id, now } }),
		Inbox: () => InboxScreen(s, { key: "inbox", props: { now } }),
		Triage: () => TriageScreen(s, { key: "triage", props: { now, ...withPage(page) } }),
		Cycles: () => CyclesScreen(s, { key: "cycles", props: { now, ...withPage(page) } }),
		Cycle: ({ params }) => CycleScreen(s, { key: `cycle:${params.id}`, props: { id: params.id, now, ...withPage(page) } }),
		Projects: ({ search }) => ProjectsScreen(s, { key: "projects", props: { now, view: search.view ?? null, ...withPage(page) } }),
		Project: ({ params }) => ProjectScreen(s, { key: `project:${params.id}`, props: { id: params.id, now, ...withPage(page) } }),
		IssueDrafts: () => IssueDraftsScreen(s, { key: "issue-drafts", props: { now, ...withPage(page) } }),
		Favorites: () => FavoritesScreen(s, { key: "favorites", props: { ...withPage(page) } }),
		Views: ({ search }) => ViewsScreen(s, { key: "views", props: { tab: search.tab ?? "issues", ...withPage(page) } }),
		Archive: () => ArchiveScreen(s, { key: "archive", props: { tab: "archived", now, ...withPage(page) } }),
		Deleted: () => ArchiveScreen(s, { key: "archive", props: { tab: "deleted", now, ...withPage(page) } }),
		Search: ({ search }) => SearchScreen(s, { key: "search", props: { query: search.q ?? "" } }),
		Settings: () => SettingsScreen(s, { key: "settings", props: { tab: "members", ...withPage(page) } }),
		SettingsTab: ({ params }) => SettingsScreen(s, { key: "settings", props: { tab: params.tab, ...withPage(page) } }),
		SignIn: ({ search }) => SignInScreen(s, { key: "sign-in", props: search.out === undefined ? {} : { signedOut: true } }),
		Join: ({ params }) => SignInScreen(s, { key: "join", props: { invitation: { workspace: "Northstar", inviter: "Kwame Asare", role: "Member", token: params.token } } }),
		NotFound: () => NotFound(s, { key: "missing" }),
	})

/** A plain page for a link that leads nowhere. */
const NotFound = Native.component({
	name: "TrackerNotFound",
	model: Schema.Struct({}),
	message: Schema.Never,
	reads: { theme: themeSource },
}).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => EmptyState(h, { title: "This page isn't here", hint: "The link may be old. Your issues are in the drawer." }),
})

/** What every screen needs, so the stack asks for all of it. */
type ScreenServices = ServicesOf<ReturnType<typeof screen>>

const TrackerShell = Native.component({
	name: "TrackerShell",
	props: Schema.Struct({ stack: RouterStack.Stack(IssueTrackerRoute) }),
	model: TrackerModel,
	message: TrackerMessage,
	reads: { theme: themeSource, locale: localeSource, layout: layoutSource },
	queries: {
		views: { query: ListViews, args: () => ({}) },
		issues: { query: ListIssues, args: () => ({}) },
		inbox: { query: ListNotifications, args: () => ({}) },
		workspace: { query: GetWorkspace, args: () => ({}) },
		favorites: { query: ListFavorites, args: () => ({}) },
		drafts: { query: ListIssueDrafts, args: () => ({}) },
		projectDrafts: { query: ListProjectDrafts, args: () => ({}) },
	},
}).make({
	init: ($) => ({ stack: $.props.stack, now: sampleNow, drawer: false, creating: null, opened: 0, linkMenu: contextMenuClosed, lift: noLift, renaming: null, deleting: null, sidebar: defaultSidebar, customizing: false, preferring: false }),
	update: {
		// a link from the drawer closes it as the screen changes
		Navigated: ($, { navigation }) => $.evolve({ stack: (stack) => RouterStack.follow(IssueTrackerRoute, stack, navigation), drawer: false }),
		Ticked: ($, { now }) => $.evolve({ now }),
		HeardChange: ($) => $.run(RefetchChanged.make()),
		ToggledCustomize: ($, { open }) => $.evolve({ customizing: open, drawer: open ? false : $.model.drawer }),
		ToggledPreferences: ($, { open }) => $.evolve({ preferring: open, drawer: open ? false : $.model.drawer }),
		ChangedSidebar: ($, { layout }) => $.evolve({ sidebar: layout }),
		LiftedLink: ($, { lift, layout }) => $.evolve({ lift, sidebar: layout }),
		ChangedDrawer: ($, { open }) => $.evolve({ drawer: open }),
		PressedBack: ($) => $.run(Router.Back.make().pipe(Command.asNoop)),
		// a place from the drawer or the tab bar takes the place of the one showing; over an issue, a
		// cycle or a project it pushes, so Back returns there
		Opened: ($, { href }) => Option.match(IssueTrackerRoute.parse(href), {
			onNone: () => $.model,
			onSome: (route) => $.evolve({ drawer: false }).run(switchTab(IssueTrackerRoute, route).pipe(Command.asNoop)),
		}),
		PressedNewIssue: ($) => {
			const top = topOf($.model.stack)
			const values = top._tag === "Team" || top._tag === "TeamView" ? { team: top.params.team } : {}
			return $.evolve({ creating: { values, n: $.model.opened }, opened: (n) => n + 1, drawer: false })
		},
		// search pushes, so Back returns to the screen it was opened from
		// signing out leaves the workspace for the sign-in screen
		PressedSignOut: ($) => $.evolve({ drawer: false }).run(Router.replace(IssueTrackerRoute, IssueTrackerRoute.SignIn({ search: { out: "1" } })).pipe(Command.asNoop)),
		PressedSearch: ($) => (topOf($.model.stack)._tag === "Search" ? $.model : $.evolve({ drawer: false }).run(push(searchRoute("")))),
		ClosedNewIssue: ($) => $.evolve({ creating: null }),
		CreatedIssue: ($) => $.evolve({ creating: null }),
		PressedOpenIssue: ($, { id }) => $.run(push(IssueTrackerRoute.Issue({ params: { id } }))),
		PressedOpenDraft: ($, { id }) => $.evolve({ creating: { values: {}, n: $.model.opened, draft: id }, opened: (n) => n + 1, drawer: false }),
		PressedUndoEdit: ($, { item, key, value }) => $.run(SetIssueValues.make({ edits: [{ item, key, value }] }).pipe(Command.asNoop)),
		PressedRestoreProject: ($, { id }) => $.run(TrashProject.make({ id, trashed: false }).pipe(Command.match({ onSuccess: () => Component.noop, onFailure: () => Component.noop }))),
		ChangedLinkMenu: ($, { menu }) => $.evolve({ linkMenu: menu }),
		LiftedFavorite: ($, { lift, move }) => {
			const change = move === null ? null : favoriteMove(AsyncResult.getOrElse($.queries.favorites, () => []), move)
			return change === null ? $.evolve({ lift }) : $.evolve({ lift }).run(ChangeFavorites.make({ change }).pipe(Command.match({ onSuccess: settled, onFailure: settled })))
		},
		PickedLinkAction: ($, { link, value }) => {
			const closed = $.evolve({ linkMenu: contextMenuClosed })
			const leave = (route: IssueTrackerRoute) => $.evolve({ linkMenu: contextMenuClosed, drawer: false }).run(switchTab(IssueTrackerRoute, route).pipe(Command.asNoop))
			const favorites = AsyncResult.getOrElse($.queries.favorites, () => [])
			const star = (kind: FavoriteKind, target: string, label: string) =>
				closed.run(ChangeFavorites.make({ change: { _tag: "Set", kind, target, label, on: !isFavorite(favorites, kind, target) } }).pipe(Command.match({ onSuccess: settled, onFailure: settled })))
			if (link.startsWith(VIEW)) {
				const view = AsyncResult.getOrElse($.queries.views, () => []).find((v) => v.id === link.slice(VIEW.length))
				if (view === undefined) return closed
				switch (value) {
					case "open": return leave(IssueTrackerRoute.View({ params: { view: view.id } }))
					case "star": return star("view", view.id, view.label)
					case "rename": return $.evolve({ linkMenu: contextMenuClosed, drawer: false, renaming: { view: view.id, name: view.label } })
					case "delete": return $.evolve({ linkMenu: contextMenuClosed, drawer: false, deleting: view.id })
					default: return closed
				}
			}
			const team = teamIn(AsyncResult.getOrElse($.queries.workspace, () => emptyWorkspace), link.slice(TEAM.length))
			if (!link.startsWith(TEAM) || team === undefined) return closed
			switch (value) {
				case "open": return leave(IssueTrackerRoute.Team({ params: { team: team.id } }))
				case "star": return star("team", team.id, team.name)
				default: return closed
			}
		},
		TypedViewName: ($, { name }) => $.evolve({ renaming: (r) => (r === null ? null : { ...r, name }) }),
		PressedSaveViewName: ($) => {
			const r = $.model.renaming
			const label = r?.name.trim() ?? ""
			if (r === null || label === "") return $.model
			const closed = $.evolve({ renaming: null })
			const before = AsyncResult.getOrElse($.queries.views, () => []).find((v) => v.id === r.view)?.label
			return before === label ? closed : closed.run(ChangeView.make({ change: { _tag: "Rename", id: r.view, label } }).pipe(Command.match({ onSuccess: settled, onFailure: settled })))
		},
		ClosedRename: ($) => $.evolve({ renaming: null }),
		// the view showing deleted, All issues shows
		ConfirmedDeleteView: ($) => {
			const id = $.model.deleting
			if (id === null) return $.model
			const top = topOf($.model.stack)
			const deleted = $.evolve({ deleting: null }).run(ChangeView.make({ change: { _tag: "Delete", id } }).pipe(Command.match({ onSuccess: settled, onFailure: settled })))
			return top._tag === "View" && top.params.view === id ? deleted.run(switchTab(IssueTrackerRoute, IssueTrackerRoute.Issues()).pipe(Command.asNoop)) : deleted
		},
		ClosedDeleteView: ($) => $.evolve({ deleting: null }),
		Settled: ($) => $.model,
	},
	subscriptions: ({ model }) => [
		RouterStack.subscription(IssueTrackerRoute, model.stack, (navigation) => TrackerMessage.Navigated({ navigation })),
		clock((now) => TrackerMessage.Ticked({ now })),
		// a teammate's reply or change shows without a reload
		Subscription.make("issue-tracker-events", trackerEvents.pipe(Stream.map(() => TrackerMessage.HeardChange()))),
	],
	view: (h, model) => {
		const workspace = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		// a cycle or a project goes by its own name
		const named = (route: IssueTrackerRoute): string | undefined => {
			switch (route._tag) {
				case "Cycle": { const cycle = workspace.cycles.find((c) => c.id === route.params.id); return cycle === undefined ? undefined : cycleName(cycle) }
				case "Project": return workspace.projects.find((p) => p.id === route.params.id)?.name
				default: return undefined
			}
		}
		const nameOf = (route: IssueTrackerRoute) => named(route) ?? titleOf(route, workspace)
		// and heads its own screen: the bar's title waits until that title is under the bar
		const t = themeOf(h)
		const headed = (entry: RouterStack.Entry<IssueTrackerRoute>): Page | undefined => {
			switch (entry.route._tag) {
				case "Cycle": case "Project": return headedPage(entry, nameOf(entry.route), pastPageTitle(t, t.space.xl))
				default: return undefined
			}
		}
		// a place at the bottom of the stack draws its large title and scrolls it away
		const pageFor = (entry: RouterStack.Entry<IssueTrackerRoute>): Page | undefined =>
			headed(entry) ?? (entry.id === model.stack[0]?.id && scrollsTitle(entry.route) ? pageOf(entry, titleOf(entry.route, workspace), entry.route._tag === "Settings" || entry.route._tag === "SettingsTab" ? "grouped" : undefined) : undefined)
		const panes = stackPanes(h, {
			entries: model.stack,
			isRecord,
			screen: (s, entry): Native.NoTextInput<never, ScreenServices> => screen(s, entry.route, model.now, pageFor(entry)),
			empty: EmptyState(h, { title: "No issue open", hint: "Pick one from the list." }),
		})
		const top = topOf(panes.list)
		const first = panes.list.length === 1 ? panes.list[0] : undefined
		const views = AsyncResult.getOrElse(h.queries.views, () => []).filter((v) => !v.id.startsWith(MINE))
		const link = (route: IssueTrackerRoute) => IssueTrackerRoute.print(route)
		const unread = AsyncResult.getOrElse(h.queries.inbox, () => []).filter((n) => !n.read && (n.snoozedUntil === undefined || n.snoozedUntil <= model.now)).length
		const states = workspace.states
		const triage = AsyncResult.getOrElse(h.queries.issues, () => []).filter((i) => inTriage(states, i) && !isSnoozed(i, model.now)).length
		const drafts = AsyncResult.getOrElse(h.queries.drafts, () => [])
		const draftCount = drafts.length + AsyncResult.getOrElse(h.queries.projectDrafts, () => []).length
		const current = currentLink(topOf(model.stack))
		const places: FrameSection = { id: "top", items: [
			{ id: "inbox", label: "Inbox", href: link(IssueTrackerRoute.Inbox()), icon: "inbox", ...(unread > 0 ? { count: unread } : {}) },
			{ id: "issues", label: views[0]?.label ?? "All issues", href: link(IssueTrackerRoute.Issues()), icon: "issues" },
			{ id: "mine", label: "My issues", href: link(IssueTrackerRoute.MyIssues()), icon: "person" },
		] }
		// what the person starred, in their order, then the way to reorder them
		const allViews = AsyncResult.getOrElse(h.queries.views, () => [])
		const favorites = AsyncResult.getOrElse(h.queries.favorites, () => [])
		const firstView = allViews[0]?.id
		const favoriteLinks: FrameSection = { id: "favorites", label: "Favorites", reorderable: true, items: [
			...favorites.map((f) => {
				// a starred view wears its own mark
				const marked = f.kind === "view" ? allViews.find((v) => v.id === f.target) : undefined
				return { id: favoriteLinkId(f), label: f.label, href: favoriteHref(f, firstView), icon: marked?.icon ?? favoriteIcon(f.kind), ...(marked?.tone === undefined ? {} : { tint: toneColor(t, marked.tone) }) }
			}),
			{ id: "favorites", label: favorites.length === 0 ? "Star your favorites" : "Edit favorites", href: link(IssueTrackerRoute.Favorites()), icon: favorites.length === 0 ? "star" : "pencil" },
		] }
		const starOn = favoriteOn(top, workspace, AsyncResult.getOrElse(h.queries.issues, () => []), allViews)
		const sections: ReadonlyArray<FrameSection> = [
			places,
			favoriteLinks,
			// dragged into the person's order, as Favorites are
			{ id: "plan", label: "Plan", reorderable: true, items: [
				{ id: "triage", label: "Triage", href: link(IssueTrackerRoute.Triage()), icon: "funnel", ...(triage > 0 ? { count: triage } : {}) },
				// shown while there are drafts, or on their screen
				...(draftCount > 0 || current === "issue-drafts" ? [{ id: "issue-drafts", label: "Drafts", href: link(IssueTrackerRoute.IssueDrafts()), icon: "pencil" as const, ...(draftCount > 0 ? { count: draftCount } : {}) }] : []),
				{ id: "cycles", label: "Cycles", href: link(IssueTrackerRoute.Cycles()), icon: "clock" },
				{ id: "projects", label: "Projects", href: link(IssueTrackerRoute.Projects()), icon: "target" },
				{ id: "views", label: "Views", href: link(IssueTrackerRoute.Views()), icon: "grid" },
				{ id: "archive", label: "Archive", href: link(IssueTrackerRoute.Archive()), icon: "archive" },
				{ id: "settings", label: "Settings", href: link(IssueTrackerRoute.Settings()), icon: "settings" },
			] },
			{ id: "views", label: "Views", items: views.slice(1).map((v) => ({
				id: `view:${v.id}`, label: v.label, href: link(IssueTrackerRoute.View({ params: { view: v.id } })), icon: v.icon ?? "grid",
				...(v.tone === undefined ? {} : { tint: toneColor(t, v.tone) }),
			})) },
			{ id: "teams", label: "Teams", items: activeTeams(workspace).map((t) => ({ id: `team:${t.id}`, label: t.name, href: link(IssueTrackerRoute.Team({ params: { team: t.id } })), dot: t.color })) },
		]
		return Toaster(h, {
			action: (toast) => toast.id.startsWith("draft-saved:")
				? { label: "Resume", message: TrackerMessage.PressedOpenDraft({ id: toast.id.slice("draft-saved:".length) }) }
				: toast.id.startsWith("created:")
				? { label: "Open", message: TrackerMessage.PressedOpenIssue({ id: toast.id.slice("created:".length) }) }
				: toast.id.startsWith("trashed-project:")
				? { label: "Undo", message: TrackerMessage.PressedRestoreProject({ id: toast.id.slice("trashed-project:".length) }) }
				: undoAction(toast.id),
			children: (toasts) => h.view.style({ flex: 1 }).children(
				AppFrame(h, {
					overlay: toasts,
					app: { name: "Northstar", mark: "N", href: link(IssueTrackerRoute.Issues()) },
					// a long press on a view or a team: its star, and what's only its own
					linkMenu: {
						state: model.linkMenu,
						onStateChange: (menu) => TrackerMessage.ChangedLinkMenu({ menu }),
						entries: (l) => linkEntries(l.id, l.id.startsWith(VIEW) ? isFavorite(favorites, "view", l.id.slice(VIEW.length)) : isFavorite(favorites, "team", l.id.slice(TEAM.length))),
						onSelect: (event, l) => (event._tag === "RequestedPick" ? TrackerMessage.PickedLinkAction({ link: l, value: event.value }) : undefined),
					},
					sections: arrangeSections(sections, model.sidebar),
					reorder: { lift: model.lift, onChange: (lift, move) => (move === null || move.section === "favorites" ? TrackerMessage.LiftedFavorite({ lift, move }) : TrackerMessage.LiftedLink({ lift, layout: withDrop(model.sidebar, sections, move) })) },
					...(model.sidebar.badge === undefined ? {} : { badge: model.sidebar.badge }),
					tabBar: places.items,
					current,
					title: nameOf(top),
					// a list's large title on a first screen; a record's own title on any
					page: first !== undefined ? pageFor(first) : panes.list.length === 0 ? undefined : headed(panes.list.at(-1)!),
					account: {
						id: me.id, name: me.name, meta: me.meta,
						items: [{ id: "settings", label: "Settings", href: link(IssueTrackerRoute.Settings()) }, { id: "preferences", label: "Preferences" }, { id: "customize", label: "Customize sidebar" }],
						picked: (id) => (id === "settings" ? TrackerMessage.Opened({ href: link(IssueTrackerRoute.Settings()) }) : id === "preferences" ? TrackerMessage.ToggledPreferences({ open: true }) : id === "customize" ? TrackerMessage.ToggledCustomize({ open: true }) : undefined),
						signOut: TrackerMessage.PressedSignOut(),
					},
					navigate: (href) => TrackerMessage.Opened({ href }),
					drawer: { open: model.drawer, onOpenChange: (open) => TrackerMessage.ChangedDrawer({ open }) },
					...(panes.list.length > 1 ? { back: { onPress: TrackerMessage.PressedBack() } } : {}),
					actions: h.view.style({ flexDirection: "row" }).children(
						// a record's star; a list's view or team is starred from its link in the drawer
						starOn !== undefined && isRecord(top) && FavoriteStar(h, { key: `favorite:${starOn.kind}:${starOn.target}`, props: starOn }),
						// a record's bar keeps what acts on it, so its name has room; search and New issue are a list's.
						// The search screen has its own field
						!isRecord(top) && top._tag !== "Search" && Button(h, { label: "Search", iconOnly: true, emphasis: "ghost", icon: Icon(h, "search", 20), onPress: TrackerMessage.PressedSearch(), testID: "search-issues" }),
						!isRecord(top) && Button(h, { label: "New issue", iconOnly: true, emphasis: "ghost", icon: Icon(h, "plus", 20), onPress: TrackerMessage.PressedNewIssue(), testID: "new-issue" }),
					),
					main: panes.main,
					...(panes.detail === undefined ? {} : { detail: panes.detail, detailTitle: panes.record === undefined ? undefined : nameOf(panes.record) }),
				}),
				Preferences(h, {
					key: "preferences",
					props: { open: model.preferring },
					onEmit: { RequestedClose: () => TrackerMessage.ToggledPreferences({ open: false }) },
				}),
				SidebarCustomizer(h, {
					key: "customize-sidebar",
					open: model.customizing,
					onOpenChange: (open) => TrackerMessage.ToggledCustomize({ open }),
					sections,
					layout: model.sidebar,
					onChange: (layout) => TrackerMessage.ChangedSidebar({ layout }),
				}),
				Dialog(h, {
					key: "rename-view",
					open: model.renaming !== null,
					title: "Rename view",
					onOpenChange: (o) => (o ? undefined : TrackerMessage.ClosedRename()),
					children: [TextField(h, { key: "name", label: "Name", value: model.renaming?.name ?? "", returnKey: "done", onChange: (name) => TrackerMessage.TypedViewName({ name }), onSubmit: TrackerMessage.PressedSaveViewName(), testID: "view-name" })],
					footer: [
						Button(h, { label: "Cancel", emphasis: "ghost", onPress: TrackerMessage.ClosedRename() }).key("cancel"),
						Button(h, { label: "Save", tone: "accent", disabled: (model.renaming?.name ?? "").trim() === "", onPress: TrackerMessage.PressedSaveViewName(), testID: "view-name-save" }).key("save"),
					],
				}),
				ConfirmDialog(h, {
					key: "delete-view",
					open: model.deleting !== null,
					title: `Delete the view “${allViews.find((v) => v.id === model.deleting)?.label ?? ""}”?`,
					description: "Its issues stay.",
					confirmLabel: "Delete view",
					onCancel: TrackerMessage.ClosedDeleteView(),
					onConfirm: TrackerMessage.ConfirmedDeleteView(),
				}),
				model.creating !== null && NewIssue(h, {
					// a draft that arrives after the sheet opened starts it afresh, filled
					key: `new:${model.creating.n}:${drafts.some((d) => d.id === model.creating?.draft) ? "draft" : ""}`,
					props: { values: model.creating.values, draft: drafts.find((d) => d.id === model.creating?.draft) ?? null },
					onEmit: { Created: ({ id }) => TrackerMessage.CreatedIssue({ id }), Closed: () => TrackerMessage.ClosedNewIssue() },
				}),
			),
		})
	},
})

const TrackerNoDeps = Native.component({
	name: "IssueTrackerNative",
	props: Schema.Struct({ stack: RouterStack.Stack(IssueTrackerRoute) }),
	model: Schema.Struct({}),
	message: Schema.Never,
	queries: { settings: { query: GetSettings, args: () => ({}) } },
}).make({
	init: () => ({}),
	update: ($) => $.model,
	// the workspace's theme and light or dark, with the person's own pick over it
	view: (h) => {
		const look = AsyncResult.isSuccess(h.queries.settings) ? h.queries.settings.value : undefined
		return ThemeProvider(h, {
			...(look === undefined ? {} : { props: appearanceTheme(resolveAppearance(look.appearance, look.personal)) }),
			view: () => LayoutProvider(h, { view: () => TrackerShell(h, { props: { stack: h.props.stack } }) }),
		})
	},
})

const services = Layer.mergeAll(
	SwitchTab.layer,
	splitPush(isRecord),
	ListIssues.layer, ListViews.layer, ListProjectViews.layer, GetWorkspace.layer, GetIssue.layer, ListNotifications.layer, GetSettings.layer, ListFavorites.layer, ChangeFavorites.layer, ListIssueDrafts.layer, ListProjectDrafts.layer, SaveIssueDraft.layer, DiscardIssueDrafts.layer, ChangeView.layer,
	EditIssue.layer, CreateIssue.layer, CopyIssue.layer, ConvertToProject.layer, GetProjectActivity.layer, RemindAbout.layer, ChangeUpdate.layer, ChangeResources.layer, PostProjectUpdate.layer, TriageIssue.layer, ChangeNotifications.layer, ChangeComment.layer, AddLabelTo.layer, ArchiveIssues.layer, DeleteIssues.layer, FavoriteIssues.layer,
	ChangeCycle.layer, SaveProject.layer, TrashProject.layer, SetIssueValues.layer, SearchIssues.layer, ChangeLinks.layer, ChangeFiles.layer, DescribeIssue.layer, SetBlockers.layer, ChangePullRequest.layer, SummarizeDiscussion.layer, ListSuggestions.layer, DecideSuggestion.layer,
	// the sample's files to attach; an app gives its own picker with `filePickerLayer`
	sampleFilePicker(),
)

/** The root for a native entry: the stack comes from the Router the entry provides. */
export const IssueTrackerNative = TrackerNoDeps.pipe(Component.provide(services.pipe(Layer.provideMerge(IssuesLive))))
