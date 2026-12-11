import { Command, Component, Router, Subscription, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Option, Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../agent/Agent.ts"
import { appearanceAttrs } from "../../Appearance.ts"
import { Button } from "../../Button.ts"
import { defaultAppearance, defaultPersonal, resolveAppearance } from "../../domain/Appearance.ts"
import { Dialog, DialogBody } from "../../Dialog.ts"
import { Change, EditHistory, emptyHistory, pushChange, redoChange, undoChange } from "../../domain/EditHistory.ts"
import { type SavedView, Value } from "../../domain/Record.ts"
import { Kbd } from "../../Kbd.ts"
import { EmptyState } from "../../States.ts"
import { EmailSignIn, emailSignInLayer, sampleAuth } from "../../EmailSignIn.ts"
import { sx } from "../../Sx.ts"
import { Toaster } from "../../Toast.ts"
import { color, font, space, weight } from "../../tokens.stylex.ts"
import { clock, sampleNow } from "../shared/clock.ts"
import { frame, AppFrame, FrameIcon, type FrameIconName, type FrameSection } from "../../AppFrame.ts"
import { toneColor } from "../../ViewMark.ts"
import { followLinks, inMemory } from "../shared/links.ts"
import { HostFrame } from "../shared/hostFrame.ts"
import { hostFrameLabels } from "../../locale/en/hostFrame.ts"
import { NewIssueDialog } from "./components/NewIssueDialog.ts"
import { TrackerCommands } from "./components/TrackerCommands.ts"
import { RefetchChanged, trackerEvents } from "./queries/TrackerEvents.ts"
import { commandOf, navigationCommands } from "./commands.ts"
import { NewIssueText, scopeIssues, viewOrder } from "./components/scope.ts"
import { issueFieldsFor, me, tabViews } from "./domain/Issue.ts"
import { emptyWorkspace, inTriage, teamOf, teams } from "./domain/Workspace.ts"
import { firstOf, type WorkflowState } from "../../domain/Workflow.ts"
import { InboxPage } from "./pages/inbox/InboxPage.ts"
import { IssuePage } from "./pages/issues/IssuePage.ts"
import { IssuesPage } from "./pages/IssuesPage.ts"
import { GetWorkspace } from "./queries/GetWorkspace.ts"
import { ListIssues } from "./queries/ListIssues.ts"
import { ListNotifications } from "./queries/ListNotifications.ts"
import { ListViews } from "./queries/ListViews.ts"
import { GetSettings } from "./queries/Settings.ts"
import { defaultSidebar, type IssueScope, IssueTrackerRoute, MINE, searchRoute, SIDEBAR, viewHref } from "./routes.ts"
import { IssuesLive } from "./services/Issues.ts"
import { isSnoozed } from "./components/triage.ts"
import { arrangeSections, SidebarCustomizer, SidebarLayout } from "../../SidebarCustomizer.ts"
import { withDrop } from "../../domain/SidebarLayout.ts"
import { pageKeys } from "../../PageKeys.ts"
import { labels, localeOf, localeSource } from "../../Locale.ts"
import { ChangeFavorites, CreateIssue, SetIssueValues, TrashProject } from "./writes.ts"
import { ListIssueDrafts } from "./queries/IssueDrafts.ts"
import { ListProjectDrafts } from "./queries/ProjectDrafts.ts"
import { ListFavorites } from "./queries/Favorites.ts"
import { favoriteLinkId, favoriteMove } from "./favorites.ts"
import { favoriteHref, favoriteIcon } from "./domain/Favorites.ts"

// The issue tracker's root: it holds the route and the clock, draws the app frame (Inbox, My issues
// and Triage with their counts, the workspace's screens, saved views and teams) and picks the page.
// It owns what reaches across pages: the new-issue dialog (c, or a page's request), the keyboard
// shortcut sheet (?), the g-then-letter jumps, and the list an issue was opened from, so the issue
// page can step to its neighbours. It owns the `Issues` service's lifetime, so every page shares one
// workspace. `IssueTrackerApp` reads the route from the Router you provide (main.ts provides the
// browser's); `IssueTracker` brings its own in-memory Router, for mounting inside another app or a
// docs page, and takes the route to start on.

// Pages past the first screen, and Preferences, load on the first visit to any of them: one file for
// all of them weighs less than one each.
const CyclePage = Component.lazy("CyclePage", () => import("./pages/later.ts").then((module) => module.CyclePage))
const CyclesPage = Component.lazy("CyclesPage", () => import("./pages/later.ts").then((module) => module.CyclesPage))
const SettingsPage = Component.lazy("SettingsPage", () => import("./pages/later.ts").then((module) => module.SettingsPage))
const ProjectPage = Component.lazy("ProjectPage", () => import("./pages/later.ts").then((module) => module.ProjectPage))
const ProjectsPage = Component.lazy("ProjectsPage", () => import("./pages/later.ts").then((module) => module.ProjectsPage))
const SearchPage = Component.lazy("SearchPage", () => import("./pages/later.ts").then((module) => module.SearchPage))
const TriagePage = Component.lazy("TriagePage", () => import("./pages/later.ts").then((module) => module.TriagePage))
const IssueDraftsPage = Component.lazy("IssueDraftsPage", () => import("./pages/later.ts").then((module) => module.IssueDraftsPage))
const ArchivePage = Component.lazy("ArchivePage", () => import("./pages/later.ts").then((module) => module.ArchivePage))
const ViewsPage = Component.lazy("ViewsPage", () => import("./pages/later.ts").then((module) => module.ViewsPage))
const FavoritesPage = Component.lazy("FavoritesPage", () => import("./pages/later.ts").then((module) => module.FavoritesPage))
const Preferences = Component.lazy("Preferences", () => import("./pages/later.ts").then((module) => module.Preferences))

/** Sign-in by email over a sample backend: any address, then 123456. Swap `sampleAuth()` for the app's `Auth`. */
const SignInScreen = EmailSignIn.pipe(Component.provide(emailSignInLayer.pipe(Layer.provide(sampleAuth()))))

export const IssueTrackerMessage = UiSchema.TaggedEnum({
	ChangedRoute: { route: IssueTrackerRoute },
	Ticked: { now: Schema.String },
	FollowedLink: { href: Schema.String },
	/** a favorite dragged to a new place in the sidebar */
	MovedFavorite: { section: Schema.String, item: Schema.String, before: Schema.NullOr(Schema.String) },
	/** an agent opens an issue by its key ("WEB-42") */
	RequestedOpenIssue: { id: Schema.String },
	RequestedRestoreProject: { id: Schema.String },
	/** an agent shows a saved view by its id ("board") */
	RequestedOpenView: { view: Schema.String },
	/** c, the sidebar's New issue, or a page's request: open the dialog with these values */
	RequestedCreate: { values: Schema.Record(Schema.String, Value), text: Schema.optional(NewIssueText) },
	/** an agent's shortcut to the dialog's submit */
	RequestedCreateIssue: { title: Schema.String, team: Schema.optional(Schema.String), status: Schema.optional(Schema.String), priority: Schema.optional(Schema.String), assignee: Schema.optional(Schema.String) },
	RequestedCloseNewIssue: {},
	/** a draft's card, or Open draft on the toast a saved draft posts: reopen it in the dialog */
	RequestedOpenDraft: { id: Schema.String },
	CreatedNewIssue: { id: Schema.String, more: Schema.Boolean },
	SucceededCreateIssue: { id: Schema.String },
	FailedCreateIssue: { reason: Schema.String },
	/** the new issue's highlight has had its moment */
	FadedFresh: {},
	RequestedShortcuts: {},
	/** someone else changed something: refetch it */
	HeardChange: {},
	/** a command menu row picked on a screen with no menu of its own */
	RequestedCommand: { id: Schema.String },
	ClosedShortcuts: {},
	ToggledCustomize: { open: Schema.Boolean },
	ToggledPreferences: { open: Schema.Boolean },
	ChangedSidebar: { layout: SidebarLayout },
	/** g then a letter: go to a screen */
	PressedGoKeys: { to: Schema.String },
	/** a page changed issues with one gesture, read before it landed */
	ChangedIssues: { change: Change, toast: Schema.String },
	/** Mod+Z, or Undo on the change's toast */
	RequestedUndo: {},
	/** Mod+Shift+Z */
	RequestedRedo: {},
})
type IssueTrackerMessage = typeof IssueTrackerMessage.Type

const Origin = Schema.Struct({ label: Schema.String, ids: Schema.Array(Schema.String) })

const IssueTrackerProps = Schema.Struct({
	route: Schema.optional(IssueTrackerRoute),
	/** who is signed in, for the sidebar; the sample person when left out */
	account: Schema.optional(Schema.Struct({ name: Schema.String, meta: Schema.String })),
	/**
	 * "own" (the default): the app frame with its sidebar. "host": the host's frame holds the app, so
	 * it draws no sidebar, and the sidebar's links become tabs over the page
	 */
	frame: Schema.optional(Schema.Literals(["own", "host"])),
})
const IssueTrackerModel = Schema.Struct({
	route: IssueTrackerRoute,
	now: Schema.String,
	/**
	 * the one dialog open over the page, if any: the new-issue dialog with its starting values and which
	 * opening it is (each starts fresh), or the shortcuts
	 */
	overlay: Schema.NullOr(UiSchema.TaggedEnum({ Creating: { opened: Schema.Number, values: Schema.Record(Schema.String, Value), draft: Schema.optional(Schema.String), text: Schema.optional(NewIssueText) }, Shortcuts: {} })),
	/** how many new-issue dialogs have opened */
	opened: Schema.Number,
	/** the issue just created, highlighted for a moment */
	fresh: Schema.NullOr(Schema.String),
	/** the list the open issue came from, in its order: the issue page steps through it */
	origin: Schema.NullOr(Origin),
	/** the changes Mod+Z puts back, and the toast about the newest, whose Undo button works */
	history: EditHistory,
	undoable: Schema.NullOr(Schema.String),
	/** how the person arranged the sidebar, and whether the window for it is open */
	sidebar: SidebarLayout,
	customizing: Schema.Boolean,
	/** your own preferences' window is open */
	preferring: Schema.Boolean,
})
type IssueTrackerModel = typeof IssueTrackerModel.Type

const FollowLinks = followLinks("IssueTracker/FollowLinks", IssueTrackerRoute, (href) => IssueTrackerMessage.FollowedLink({ href }))

const IssueTrackerAgent = Agent.contract({
	component: "IssueTracker",
	message: IssueTrackerMessage,
	id: () => "issue-tracker",
	label: () => "Issue tracker",
	snapshot: {
		schema: Schema.Struct({ page: Schema.String, path: Schema.String, creating: Schema.Boolean }),
		from: (model: IssueTrackerModel) => ({ page: model.route._tag, path: IssueTrackerRoute.print(model.route), creating: model.overlay?._tag === "Creating" }),
	},
	actions: {
		RequestedOpenIssue: { description: "Open an issue's page by its key, such as WEB-42" },
		RequestedOpenView: { description: "Show a saved view by its id, such as all, active, backlog, board or timeline" },
		RequestedCreateIssue: { description: "Create an issue with a title and, optionally, a team (web, plat or mob), status, priority and assignee" },
	},
})

const push = (route: IssueTrackerRoute) => Router.push(IssueTrackerRoute, route).pipe(Command.asNoop)

const styles = stylex.create({
	signIn: { display: "grid", placeItems: "center", minBlockSize: "100dvh", padding: space.xl },
	sheet: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: space.xl },
	sheetGroup: { display: "grid", gap: space.sm, alignContent: "start", margin: 0 },
	sheetHeading: { margin: 0, fontSize: font.meta, fontWeight: weight.medium, color: color.faint },
	sheetRow: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md, fontSize: font.sm, color: color.fg, margin: 0 },
	sheetKeys: { display: "inline-flex", gap: space.xs, flexShrink: 0 },
})

/** Where a new issue starts, before the person picks otherwise. */
const newIssueDefaults = (route: IssueTrackerRoute, states: ReadonlyArray<WorkflowState>): Record<string, Value> => ({
	team: route._tag === "Team" || route._tag === "TeamView" ? route.params.team : "web",
	status: firstOf(states, "unstarted")?.id ?? null,
	priority: null,
	assignee: null,
	labels: [],
	estimate: null,
	cycle: null,
	project: null,
})

const { t } = labels(hostFrameLabels)

const goKeys: ReadonlyArray<readonly [string, string, IssueTrackerRoute]> = [
	["i", "Inbox", IssueTrackerRoute.Inbox()],
	["m", "My issues", IssueTrackerRoute.MyIssues()],
	["t", "Triage", IssueTrackerRoute.Triage()],
	["v", "Issues", IssueTrackerRoute.Issues()],
	["c", "Cycles", IssueTrackerRoute.Cycles()],
	["p", "Projects", IssueTrackerRoute.Projects()],
	["s", "Settings", IssueTrackerRoute.Settings()],
]

/** Screens with no command menu of their own: the root mounts the shared one there, so Mod+K works everywhere. */
const menuless: ReadonlySet<IssueTrackerRoute["_tag"]> = new Set(["IssueDrafts", "Favorites", "Views", "Archive", "Deleted", "Settings", "SettingsTab"])

/** The keyboard shortcut sheet's groups: what each key does, where. */
const sheet: ReadonlyArray<readonly [string, ReadonlyArray<readonly [string, ReadonlyArray<string>]>]> = [
	["Anywhere", [["Command menu", ["mod+k"]], ["New issue", ["c"]], ["This sheet", ["?"]], ...goKeys.map(([key, label]) => [`Go to ${label}`, ["g", key]] as const)]],
	["Issues", [["Move", ["j", "k"]], ["Open", ["enter"]], ["Peek", ["space"]], ["Select", ["x"]], ["Status", ["s"]], ["Assignee", ["a"]], ["Labels", ["l"]], ["Priority", ["p"]], ["Estimate", ["e"]]]],
	["Triage", [["Move", ["j", "k"]], ["Accept", ["1"]], ["Mark as duplicate", ["2"]], ["Decline", ["3"]], ["Snooze", ["h"]], ["Take suggestions", ["y"]], ["Open", ["enter"]]]],
	["Inbox", [["Clear", ["e"]], ["Read or unread", ["u"]], ["Snooze", ["s"]], ["Undo", ["z"]]]],
]

/** The scope and view a list route shows, or undefined for another page. */
const listOf = (route: IssueTrackerRoute): { readonly scope: IssueScope; readonly view: string | null } | undefined => {
	switch (route._tag) {
		case "Issues": return { scope: { _tag: "All" }, view: null }
		case "View": return { scope: { _tag: "All" }, view: route.params.view }
		case "Team": return { scope: { _tag: "Team", team: route.params.team }, view: null }
		case "TeamView": return { scope: { _tag: "Team", team: route.params.team }, view: route.params.view }
		case "MyIssues": return { scope: { _tag: "Mine" }, view: null }
		case "MyView": return { scope: { _tag: "Mine" }, view: route.params.view }
		default: return undefined
	}
}

/** The saved views a scope's tabs show: My issues has its own. */
export const scopeViews = (views: ReadonlyArray<SavedView>, scope: IssueScope) =>
	views.filter((v) => (scope._tag === "Mine") === v.id.startsWith(MINE))


export const IssueTrackerNoDeps = Html.component({
	name: "IssueTracker",
	props: IssueTrackerProps,
	model: IssueTrackerModel,
	message: IssueTrackerMessage,
	reads: { locale: localeSource },
	queries: {
		issues: { query: ListIssues, args: () => ({}) },
		views: { query: ListViews, args: () => ({}) },
		workspace: { query: GetWorkspace, args: () => ({}) },
		inbox: { query: ListNotifications, args: () => ({}) },
		settings: { query: GetSettings, args: () => ({}) },
		favorites: { query: ListFavorites, args: () => ({}) },
		drafts: { query: ListIssueDrafts, args: () => ({}) },
		projectDrafts: { query: ListProjectDrafts, args: () => ({}) },
	},
	restore: (model) => ({ ...model, overlay: null, fresh: null, customizing: false, preferring: false }),
}).make({
	init: ($) => ({ route: $.props.route ?? IssueTrackerRoute.Issues(), now: sampleNow, overlay: null, opened: 0, fresh: null, origin: null, history: emptyHistory, undoable: null, sidebar: defaultSidebar, customizing: false, preferring: false }),
	subscriptions: ($) => [
		Router.subscription(IssueTrackerRoute, $.model.route, (route) => IssueTrackerMessage.ChangedRoute({ route })),
		clock((now) => IssueTrackerMessage.Ticked({ now })),
		// a teammate's reply or change shows without a reload
		Subscription.make("issue-tracker-events", trackerEvents.pipe(Stream.map(() => IssueTrackerMessage.HeardChange()))),
		IssueTrackerAgent($),
		// never while typing, and never with a dialog open
		pageKeys([
			{ key: "c", message: IssueTrackerMessage.RequestedCreate({ values: {} }) },
			{ key: "?", shift: true, message: IssueTrackerMessage.RequestedShortcuts() },
			...goKeys.map(([key]) => ({ keys: ["g", key] as const, message: IssueTrackerMessage.PressedGoKeys({ to: key }) })),
			{ key: "z", mod: true, shift: false, message: IssueTrackerMessage.RequestedUndo() },
			{ key: "z", mod: true, shift: true, message: IssueTrackerMessage.RequestedRedo() },
		]),
		$.model.fresh !== null && Subscription.make("IssueTracker/fade", $.model.fresh, () =>
			Stream.fromEffect(Effect.as(Effect.sleep("1600 millis"), IssueTrackerMessage.FadedFresh()))),
	],
	update: {
		ChangedRoute: ($, { route }) => {
			// an issue opened from a list steps through that list; another issue keeps the same list
			if (route._tag !== "Issue") return $.evolve({ route, origin: null })
			const from = listOf($.model.route)
			if (from === undefined) return $.evolve({ route, origin: $.model.route._tag === "Issue" ? $.model.origin : null })
			const issues = AsyncResult.getOrElse($.queries.issues, () => [])
			const views = scopeViews(AsyncResult.getOrElse($.queries.views, () => []), from.scope)
			const saved = from.view === null ? views[0] : views.find((v) => v.id === from.view)
			if (saved === undefined) return $.evolve({ route, origin: null })
			const workspace = AsyncResult.getOrElse($.queries.workspace, () => emptyWorkspace)
			const fields = issueFieldsFor(workspace, issues)
			const ids = viewOrder(scopeIssues(issues, from.scope, workspace.states), saved.view, fields, localeOf($, undefined) ?? "en-US").map((i) => i.id)
			return $.evolve({ route, origin: { label: saved.label, ids } })
		},
		Ticked: ($, { now }) => $.evolve({ now }),
		HeardChange: ($) => $.run(RefetchChanged.make()),
		FollowedLink: ($, { href }) => Option.match(IssueTrackerRoute.parse(href), { onNone: () => $.model, onSome: (route) => $.run(push(route)) }),
		MovedFavorite: ($, move) => {
			const change = favoriteMove(AsyncResult.getOrElse($.queries.favorites, () => []), move)
			return change === null ? $.model : $.run(ChangeFavorites.make({ change }).pipe(Command.match({ onSuccess: () => Component.noop, onFailure: () => Component.noop })))
		},
		RequestedOpenIssue: ($, { id }) => $.run(push(IssueTrackerRoute.Issue({ params: { id: id.toUpperCase() } }))),
		RequestedRestoreProject: ($, { id }) => $.run(TrashProject.make({ id, trashed: false }).pipe(Command.match({ onSuccess: () => Component.noop, onFailure: () => Component.noop }))),
		RequestedOpenView: ($, { view }) => {
			const first = AsyncResult.getOrElse($.queries.views, () => [])[0]?.id
			return $.run(push(view === first ? IssueTrackerRoute.Issues() : IssueTrackerRoute.View({ params: { view } })))
		},
		RequestedCreate: ($, { values, text }) => $.evolve({
			overlay: { _tag: "Creating", opened: $.model.opened + 1, values: { ...newIssueDefaults($.model.route, AsyncResult.getOrElse($.queries.workspace, () => emptyWorkspace).states), ...values }, ...(text === undefined ? {} : { text }) },
			opened: (n) => n + 1,
		}),
		RequestedCreateIssue: ($, { title, ...values }) =>
			$.run(CreateIssue.make({ issue: { title, values: Object.fromEntries(Object.entries(values).filter(([, v]) => v !== undefined)) as Record<string, string> } }).pipe(Command.match({
				onSuccess: ({ id }) => IssueTrackerMessage.SucceededCreateIssue({ id }),
				onFailure: ({ reason }) => IssueTrackerMessage.FailedCreateIssue({ reason }),
			}))),
		RequestedCloseNewIssue: ($) => $.evolve({ overlay: null }),
		RequestedOpenDraft: ($, { id }) => $.evolve({
			overlay: { _tag: "Creating", opened: $.model.opened + 1, values: newIssueDefaults($.model.route, AsyncResult.getOrElse($.queries.workspace, () => emptyWorkspace).states), draft: id },
			opened: (n) => n + 1,
		}),
		CreatedNewIssue: ($, { id, more }) => $.evolve({ fresh: id, overlay: (o) => (more ? o : null) }),
		SucceededCreateIssue: ($, { id }) => $.evolve({ fresh: id }),
		FailedCreateIssue: ($) => $.model,
		FadedFresh: ($) => $.evolve({ fresh: null }),
		RequestedShortcuts: ($) => $.evolve({ overlay: { _tag: "Shortcuts" } }),
		RequestedCommand: ($, { id }) => {
			const command = commandOf(id)
			switch (command?._tag) {
				case "go": return $.run(push(command.route))
				case "create": return $.evolve({ overlay: { _tag: "Creating", opened: $.model.opened + 1, values: newIssueDefaults($.model.route, AsyncResult.getOrElse($.queries.workspace, () => emptyWorkspace).states) }, opened: (n) => n + 1 })
				case "shortcuts": return $.evolve({ overlay: { _tag: "Shortcuts" } })
				default: return $.model
			}
		},
		ToggledCustomize: ($, { open }) => $.evolve({ customizing: open }),
		ToggledPreferences: ($, { open }) => $.evolve({ preferring: open }),
		ChangedSidebar: ($, { layout }) => $.evolve({ sidebar: layout }),
		ClosedShortcuts: ($) => $.evolve({ overlay: null }),
		ChangedIssues: ($, { change, toast }) => $.evolve({ history: pushChange($.model.history, change), undoable: toast }),
		// a page's toast says what changed; the root can't post to its own Toaster, so undo is silent
		RequestedUndo: ($) => {
			const { edits, history } = undoChange($.model.history)
			return edits.length === 0 ? $.model : $.evolve({ history, undoable: null }).run(SetIssueValues.make({ edits }).pipe(Command.asNoop))
		},
		RequestedRedo: ($) => {
			const { edits, history } = redoChange($.model.history)
			return edits.length === 0 ? $.model : $.evolve({ history, undoable: null }).run(SetIssueValues.make({ edits }).pipe(Command.asNoop))
		},
		PressedGoKeys: ($, { to }) => {
			const target = goKeys.find(([key]) => key === to)?.[2]
			return target === undefined ? $.model : $.run(push(target))
		},
	},
	view: (h, model) => {
		const { route, now } = model
		const issues = AsyncResult.getOrElse(h.queries.issues, () => [])
		const views = AsyncResult.getOrElse(h.queries.views, () => [])
		const workspace = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		const inbox = AsyncResult.getOrElse(h.queries.inbox, () => [])
		const loaded = AsyncResult.isSuccess(h.queries.issues)
		const teamViews = scopeViews(views, { _tag: "All" })
		const first = teamViews[0]?.id
		const unread = inbox.filter((n) => !n.read && (n.snoozedUntil === undefined || n.snoozedUntil <= now)).length
		const triage = issues.filter((i) => inTriage(workspace.states, i) && !isSnoozed(i, now)).length
		const drafts = AsyncResult.getOrElse(h.queries.drafts, () => [])
		const draftCount = drafts.length + AsyncResult.getOrElse(h.queries.projectDrafts, () => []).length
		// the draft a new issue reopens; read here, where the overlay is narrowed, not in the callbacks below
		const draftId = model.overlay?._tag === "Creating" ? model.overlay.draft : undefined
		const current = (() => {
			switch (route._tag) {
				case "Issues": return "issues"
				case "View": return route.params.view === first ? "issues" : `view:${route.params.view}`
				case "Team": case "TeamView": return `team:${route.params.team}`
				case "MyIssues": case "MyView": return "mine"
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
		})()
		// a view's own mark, else its layout's
		const icon = (saved: SavedView): FrameIconName => saved.icon ?? (saved.view.layout === "board" ? "board" : saved.view.layout === "timeline" ? "chart" : "issues")
		const onCreate = {
			RequestedCreate: ({ values, text }: { readonly values: Readonly<Record<string, Value>>; readonly text?: NewIssueText | undefined }) => IssueTrackerMessage.RequestedCreate({ values, ...(text === undefined ? {} : { text }) }),
			RequestedShortcuts: () => IssueTrackerMessage.RequestedShortcuts(),
			Changed: ({ change, toast }: { readonly change: Change; readonly toast: string }) => IssueTrackerMessage.ChangedIssues({ change, toast }),
		}
		const listRoutes = new Set<IssueTrackerRoute["_tag"]>(["Issues", "View", "Team", "TeamView", "MyIssues", "MyView"])
		const list = (scope: IssueScope, view: string | null) =>
			IssuesPage(h, { key: "issues", props: { scope, view, now, fresh: model.fresh }, onEmit: onCreate })
		const page = IssueTrackerRoute.match(route, {
			// one instance for every list: the search carries over, and a change to the view's
			// filters that isn't saved yet belongs to the view it was made on
			Issues: () => list({ _tag: "All" }, null),
			View: (r) => list({ _tag: "All" }, r.params.view),
			Team: (r) => list({ _tag: "Team", team: r.params.team }, null),
			TeamView: (r) => list({ _tag: "Team", team: r.params.team }, r.params.view),
			MyIssues: () => list({ _tag: "Mine" }, null),
			MyView: (r) => list({ _tag: "Mine" }, r.params.view),
			Issue: (r) => {
				const at = model.origin?.ids.indexOf(r.params.id) ?? -1
				const position = model.origin === null || at < 0 ? null : {
					label: model.origin.label, index: at, count: model.origin.ids.length,
					previous: model.origin.ids[at - 1] ?? null, next: model.origin.ids[at + 1] ?? null,
				}
				return IssuePage(h, { key: IssueTrackerRoute.printPath(r), props: { id: r.params.id, now, position }, onEmit: onCreate })
			},
			Inbox: () => InboxPage(h, { key: "inbox", props: { now }, onEmit: onCreate }),
			Triage: () => TriagePage(h, { key: "triage", props: { now }, onEmit: onCreate }),
			Cycles: () => CyclesPage(h, { key: "cycles", props: { now }, onEmit: onCreate }),
			Cycle: (r) => CyclePage(h, { key: IssueTrackerRoute.printPath(r), props: { id: r.params.id, now }, onEmit: onCreate }),
			Projects: (r) => ProjectsPage(h, { key: "projects", props: { now, view: r.search.view ?? null }, onEmit: onCreate }),
			Project: (r) => ProjectPage(h, { key: IssueTrackerRoute.printPath(r), props: { id: r.params.id, now }, onEmit: onCreate }),
			IssueDrafts: () => IssueDraftsPage(h, { key: "issue-drafts", props: { now }, onEmit: { RequestedOpenDraft: ({ id }) => IssueTrackerMessage.RequestedOpenDraft({ id }) } }),
			Favorites: () => FavoritesPage(h, { key: "favorites", props: {} }),
			Views: (r) => ViewsPage(h, { key: "views", props: { tab: r.search.tab ?? "issues" } }),
			Archive: () => ArchivePage(h, { key: "archive", props: { tab: "archived", now } }),
			Deleted: () => ArchivePage(h, { key: "archive", props: { tab: "deleted", now } }),
			Search: (r) => SearchPage(h, { key: "search", props: { query: r.search.q ?? "", now }, onEmit: onCreate }),
			Settings: () => SettingsPage(h, { key: "settings", props: { tab: "members" } }),
			SettingsTab: (r) => SettingsPage(h, { key: "settings", props: { tab: r.params.tab } }),
			SignIn: (r) => SignInScreen(h, { key: "sign-in", props: { app: "Northstar", ...(r.search.out === undefined ? {} : { signedOut: true }) }, onEmit: { SignedIn: () => IssueTrackerMessage.FollowedLink({ href: IssueTrackerRoute.print(IssueTrackerRoute.Issues()) }) } }),
			// the backend looks the invitation up from its link; the sample knows every token
			Join: (r) => SignInScreen(h, { key: "join", props: { app: "Northstar", invitation: { workspace: "Northstar", inviter: me.name, role: "Member", token: r.params.token } }, onEmit: { SignedIn: () => IssueTrackerMessage.FollowedLink({ href: IssueTrackerRoute.print(IssueTrackerRoute.Issues()) }) } }),
			NotFound: () => h.div.attrs(sx(frame.page, frame.middle)).children(EmptyState(h, {
				headingLevel: 2, title: "Page not found", hint: "This link doesn’t match any page in the workspace.",
				actions: [h.a.attrs({ href: IssueTrackerRoute.print(IssueTrackerRoute.Issues()) }).children("Go to issues")],
			})),
		})
		// the sidebar's links: in the app frame's sidebar, or as tabs over the page in a host's frame
		const top: FrameSection = { id: "top", items: [
			{ id: "search", label: "Search", href: IssueTrackerRoute.print(searchRoute("")), icon: "search" },
			{ id: "inbox", label: "Inbox", href: IssueTrackerRoute.print(IssueTrackerRoute.Inbox()), icon: "inbox", count: loaded && unread > 0 ? unread : undefined },
			{ id: "mine", label: "My issues", href: IssueTrackerRoute.print(IssueTrackerRoute.MyIssues()), icon: "person" },
			{ id: "triage", label: "Triage", href: IssueTrackerRoute.print(IssueTrackerRoute.Triage()), icon: "funnel", count: loaded && triage > 0 ? triage : undefined },
			// shown while there are drafts, or on their page
			...(draftCount > 0 || current === "issue-drafts" ? [{ id: "issue-drafts", label: "Drafts", href: IssueTrackerRoute.print(IssueTrackerRoute.IssueDrafts()), icon: "pencil" as const, count: draftCount > 0 ? draftCount : undefined }] : []),
		] }
		// dragged into the person's order, as Favorites are
		const screens: FrameSection = { id: "workspace", label: "Workspace", reorderable: true, items: [
			{ id: "issues", label: teamViews[0]?.label ?? "All issues", href: IssueTrackerRoute.print(IssueTrackerRoute.Issues()), icon: "issues" },
			{ id: "cycles", label: "Cycles", href: IssueTrackerRoute.print(IssueTrackerRoute.Cycles()), icon: "clock" },
			{ id: "projects", label: "Projects", href: IssueTrackerRoute.print(IssueTrackerRoute.Projects()), icon: "target" },
			{ id: "views", label: "Views", href: IssueTrackerRoute.print(IssueTrackerRoute.Views()), icon: "grid" },
			{ id: "archive", label: "Archive", href: IssueTrackerRoute.print(IssueTrackerRoute.Archive()), icon: "archive" },
			{ id: "settings", label: "Settings", href: IssueTrackerRoute.print(IssueTrackerRoute.Settings()), icon: "settings" },
		] }
		// what the person starred, in their order, then the way to reorder them
		const favorites = AsyncResult.getOrElse(h.queries.favorites, () => [])
		const favoriteLinks: FrameSection = { id: "favorites", label: "Favorites", reorderable: true, items: [
			...favorites.map((f) => {
				// a starred view wears its own mark
				const marked = f.kind === "view" ? views.find((v) => v.id === f.target) : undefined
				return { id: favoriteLinkId(f), label: f.label, href: favoriteHref(f, first), icon: marked?.icon ?? favoriteIcon(f.kind), ...(marked?.tone === undefined ? {} : { tint: toneColor[marked.tone] }) }
			}),
			{ id: "favorites", label: favorites.length === 0 ? "Star your favorites" : "Edit favorites", href: IssueTrackerRoute.print(IssueTrackerRoute.Favorites()), icon: favorites.length === 0 ? "star" : "pencil" },
		] }
		const viewLink = (saved: SavedView) => ({ id: `view:${saved.id}`, label: saved.label, href: viewHref(saved.id, first), icon: icon(saved), ...(saved.tone === undefined ? {} : { tint: toneColor[saved.tone] }) })
		// the views past the list's tabs, shared ones first; the tabs and the Views page have them all
		const tabbed = new Set(tabViews(teamViews, undefined).map((v) => v.id))
		const past = teamViews.filter((v) => !tabbed.has(v.id))
		const viewLinks: FrameSection = { id: "views", label: "Views", items: [...past.filter((v) => v.shared === true), ...past.filter((v) => v.shared !== true)].map(viewLink) }
		const look = AsyncResult.getOrElse(h.queries.settings, () => ({ appearance: defaultAppearance, personal: defaultPersonal, teams: teams.map((t) => ({ id: t.id, name: t.name, archived: false })) }))
		// the settings name the teams and archive them; an archived team leaves the sidebar
		const teamLinks: FrameSection = { id: "teams", label: "Teams", items: look.teams.filter((t) => t.archived !== true).map((t) => ({ id: `team:${t.id}`, label: t.name, href: IssueTrackerRoute.print(IssueTrackerRoute.Team({ params: { team: t.id } })), dot: teamOf(t.id)?.color ?? "#94a3b8" })) }
		const sections = [top, favoriteLinks, screens, viewLinks, teamLinks].filter((section) => section.items.length > 0)
		// toasts the root posts about the whole app, such as a new issue with a way to open it
		// signing in stands alone, outside the workspace
		if (route._tag === "SignIn" || route._tag === "Join") {
			return h.div.attrs(appearanceAttrs(resolveAppearance(look.appearance, look.personal), frame.root, styles.signIn)).onMount(FollowLinks()).children(page)
		}
		return h.div.attrs(appearanceAttrs(resolveAppearance(look.appearance, look.personal), frame.root)).onMount(FollowLinks()).children(Toaster(h, {
			style: frame.root,
			action: (toast) => toast.id === model.undoable
				? { label: "Undo", message: IssueTrackerMessage.RequestedUndo() }
				: toast.id.startsWith("draft-saved:")
				? { label: "Resume", message: IssueTrackerMessage.RequestedOpenDraft({ id: toast.id.slice("draft-saved:".length) }) }
				: toast.id.startsWith("created:")
				? { label: "Open", message: IssueTrackerMessage.RequestedOpenIssue({ id: toast.id.slice("created:".length) }) }
				: toast.id.startsWith("trashed-project:")
				? { label: "Undo", message: IssueTrackerMessage.RequestedRestoreProject({ id: toast.id.slice("trashed-project:".length) }) }
				: undefined,
			children: [
				h.props.frame === "host"
					? HostFrame(h, {
						label: t(h, "hostFrame.issues"),
						tabs: [...top.items, ...screens.items],
						more: [favoriteLinks, viewLinks, teamLinks].filter((section) => section.items.length > 0),
						current,
						open: (href) => IssueTrackerMessage.FollowedLink({ href }),
						// A list's own header has New issue, so the strip offers it everywhere else.
						...(listRoutes.has(route._tag) ? {} : {
							actions: Button(h, { emphasis: "outline", size: "sm" })
								.attrs({ "aria-keyshortcuts": "C" })
								.on("click", IssueTrackerMessage.RequestedCreate({ values: {} }))
								.children(FrameIcon(h, "plus"), t(h, "hostFrame.newIssue")),
						}),
						main: page,
					})
					: AppFrame(h, {
						app: { name: "Northstar", mark: "N", href: IssueTrackerRoute.print(IssueTrackerRoute.Issues()) },
						agentId: "issue-tracker-shell",
						sidebarId: SIDEBAR,
						// the account row opens a menu: the workspace's settings, your preferences, then Sign out
						account: {
							...(h.props.account ?? { id: me.id, name: me.name, meta: me.meta }),
							items: [
								{ id: "settings", label: "Settings", href: IssueTrackerRoute.print(IssueTrackerRoute.Settings()) },
								{ id: "preferences", label: "Preferences" },
								{ id: "customize", label: "Customize sidebar" },
							],
							picked: (id) => (id === "customize" ? IssueTrackerMessage.ToggledCustomize({ open: true }) : id === "preferences" ? IssueTrackerMessage.ToggledPreferences({ open: true }) : undefined),
							signOut: IssueTrackerMessage.FollowedLink({ href: IssueTrackerRoute.print(IssueTrackerRoute.SignIn({ search: { out: "1" } })) }),
						},
						current,
						create: { label: "New issue", pressed: IssueTrackerMessage.RequestedCreate({ values: {} }) },
						sections: arrangeSections(sections, model.sidebar),
						reorder: (move) => (move.section === "favorites" ? IssueTrackerMessage.MovedFavorite(move) : IssueTrackerMessage.ChangedSidebar({ layout: withDrop(model.sidebar, sections, move) })),
						...(model.sidebar.badge === undefined ? {} : { badge: model.sidebar.badge }),
						main: page,
					}),
				menuless.has(route._tag) && TrackerCommands(h, {
					commands: navigationCommands(issues, views, workspace, now),
					onCommand: (id) => IssueTrackerMessage.RequestedCommand({ id }),
				}),
				Preferences(h, {
					key: "preferences",
					props: { open: model.preferring },
					onEmit: { RequestedClose: () => IssueTrackerMessage.ToggledPreferences({ open: false }) },
				}),
				SidebarCustomizer(h, {
					key: "customize-sidebar",
					open: model.customizing,
					onOpenChange: (open) => IssueTrackerMessage.ToggledCustomize({ open }),
					sections,
					layout: model.sidebar,
					onChange: (layout) => IssueTrackerMessage.ChangedSidebar({ layout }),
				}),
				model.overlay?._tag === "Creating" && NewIssueDialog(h, {
					// a draft that arrives after the dialog opened starts it afresh, filled
					key: `new:${model.overlay.opened}:${drafts.some((d) => d.id === draftId) ? "draft" : ""}`,
					props: { initialValues: model.overlay.values, draft: drafts.find((d) => d.id === draftId) ?? null, ...(model.overlay.text === undefined ? {} : { text: model.overlay.text }) },
					onEmit: {
						RequestedCreate: ({ id, more }) => IssueTrackerMessage.CreatedNewIssue({ id, more }),
						RequestedClose: () => IssueTrackerMessage.RequestedCloseNewIssue(),
					},
				}),
				Dialog(h, { key: "shortcuts", open: model.overlay?._tag === "Shortcuts", title: "Keyboard shortcuts", size: "lg", onOpenChange: () => IssueTrackerMessage.ClosedShortcuts(), children: [
					DialogBody(h, [h.div.attrs(sx(styles.sheet)).children(...sheet.map(([group, rows]) =>
						h.section.key(group).attrs({ "aria-label": group, ...sx(styles.sheetGroup) }).children(
							h.h3.attrs(sx(styles.sheetHeading)).children(group),
							...rows.map(([label, keys]) => h.p.key(label).attrs(sx(styles.sheetRow)).children(
								h.span.children(label),
								h.span.attrs(sx(styles.sheetKeys)).children(...keys.map((k, i) => h.span.key(`${i}`).children(Kbd(h, k, { size: "sm" })))),
							)),
						)))]),
				] }),
			],
		}))
	},
})

const rootLayers = Layer.mergeAll(ListIssues.layer, ListViews.layer, GetWorkspace.layer, ListNotifications.layer, GetSettings.layer, ListFavorites.layer, ChangeFavorites.layer, ListIssueDrafts.layer, ListProjectDrafts.layer, CreateIssue.layer, TrashProject.layer, SetIssueValues.layer).pipe(Layer.provideMerge(IssuesLive))

/** The root for a browser entry: the route comes from the Router the entry provides. */
export const IssueTrackerApp = IssueTrackerNoDeps.pipe(Component.provide(rootLayers))

/** The whole app on its own in-memory Router, starting at `route` (the first view by default). */
export const IssueTracker = IssueTrackerApp.pipe(Component.provide((props: { readonly route?: IssueTrackerRoute | undefined }) =>
	inMemory({ routes: IssueTrackerRoute, url: IssueTrackerRoute.print(props.route ?? IssueTrackerRoute.Issues()) })))

