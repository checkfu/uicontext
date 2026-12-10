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
import { followLinks, inMemory } from "../shared/links.ts"
import { HostFrame } from "../shared/hostFrame.ts"
import { hostFrameLabels } from "../../locale/en/hostFrame.ts"
import { NewIssueDialog } from "./components/NewIssueDialog.ts"
import { TrackerCommands } from "./components/TrackerCommands.ts"
import { RefetchChanged, trackerEvents } from "./queries/TrackerEvents.ts"
import { commandOf, navigationCommands } from "./commands.ts"
import { scopeIssues, viewOrder } from "./components/scope.ts"
import { issueFieldsFor, me } from "./domain/Issue.ts"
import { emptyWorkspace, inTriage, teamOf, teams, type Workspace } from "./domain/Workspace.ts"
import { firstOf, type WorkflowState } from "../../domain/Workflow.ts"
import { CyclePage } from "./pages/cycles/CyclePage.ts"
import { CyclesPage } from "./pages/cycles/CyclesPage.ts"
import { InboxPage } from "./pages/inbox/InboxPage.ts"
import { IssuePage } from "./pages/issues/IssuePage.ts"
import { IssuesPage } from "./pages/IssuesPage.ts"
import { DocumentPage } from "./pages/documents/DocumentPage.ts"
import { DocumentsPage } from "./pages/documents/DocumentsPage.ts"
import { InsightsPage } from "./pages/insights/InsightsPage.ts"
import { CustomerPage } from "./pages/customers/CustomerPage.ts"
import { CustomersPage } from "./pages/customers/CustomersPage.ts"
import { SettingsPage } from "./pages/settings/SettingsPage.ts"
import { InitiativePage } from "./pages/initiatives/InitiativePage.ts"
import { InitiativesPage } from "./pages/initiatives/InitiativesPage.ts"
import { ProjectPage } from "./pages/projects/ProjectPage.ts"
import { ProjectsPage } from "./pages/projects/ProjectsPage.ts"
import { SearchPage } from "./pages/search/SearchPage.ts"
import { TriagePage } from "./pages/triage/TriagePage.ts"
import { GetWorkspace } from "./queries/GetWorkspace.ts"
import { ListIssues } from "./queries/ListIssues.ts"
import { ListNotifications } from "./queries/ListNotifications.ts"
import { ListViews } from "./queries/ListViews.ts"
import { GetSettings } from "./queries/Settings.ts"
import { askHref, type IssueScope, IssueTrackerRoute, MINE, searchRoute, SIDEBAR, viewHref } from "./routes.ts"
import { scopeOf, workspaceScope } from "./domain/Ask.ts"
import { Issues, IssuesLive } from "./services/Issues.ts"
import { pageKeys } from "../../PageKeys.ts"
import { labels, localeOf, localeSource } from "../../Locale.ts"
import { CreateIssue, SetIssueValues, TrashProject } from "./writes.ts"
import { issueValues } from "./domain/IssueValues.ts"
import { DraftsPage } from "./pages/drafts/DraftsPage.ts"
import { IssueDraftsPage } from "./pages/drafts/IssueDraftsPage.ts"
import { ListIssueDrafts } from "./queries/IssueDrafts.ts"
import { FavoritesPage } from "./pages/favorites/FavoritesPage.ts"
import { ListFavorites } from "./queries/Favorites.ts"
import { favoriteKey } from "../../domain/Favorites.ts"
import { favoriteHref, favoriteIcon } from "./domain/Favorites.ts"
import { AssistLive } from "./services/Assist.ts"
import { ThemesLive } from "./services/Themes.ts"
import { CreditsLive } from "./services/Credits.ts"
import { LoopsLive } from "./services/Loops.ts"
import { ThemesPage } from "./pages/customers/ThemesPage.ts"

// The issue tracker's root: it holds the route and the clock, draws the app frame (Inbox, My issues
// and Triage with their counts, the workspace's screens, saved views and teams) and picks the page.
// It owns what reaches across pages: the new-issue dialog (c, or a page's request), the keyboard
// shortcut sheet (?), the g-then-letter jumps, and the list an issue was opened from, so the issue
// page can step to its neighbours. It owns the `Issues` service's lifetime, so every page shares one
// workspace. `IssueTrackerApp` reads the route from the Router you provide (main.ts provides the
// browser's); `IssueTracker` brings its own in-memory Router, for mounting inside another app or a
// docs page, and takes the route to start on.

/** Sign-in by email over a sample backend: any address, then 123456. Swap `sampleAuth()` for the app's `Auth`. */
// releases carry their own date picker and calendar: they load when opened
const DigestPage = Component.lazy("DigestPage", () => import("./pages/digest/DigestPage.ts").then((module) => module.DigestPage))
const AskPage = Component.lazy("AskPage", () => import("./pages/ask/AskPage.ts").then((module) => module.AskPage))
const LoopsPage = Component.lazy("LoopsPage", () => import("./pages/loops/LoopsPage.ts").then((module) => module.LoopsPage))
const RoadmapPage = Component.lazy("RoadmapPage", () => import("./pages/roadmap/RoadmapPage.ts").then((module) => module.RoadmapPage))
const ReleasesPage = Component.lazy("ReleasesPage", () => import("./pages/releases/ReleasesPage.ts").then((module) => module.ReleasesPage))
const ReleasePage = Component.lazy("ReleasePage", () => import("./pages/releases/ReleasePage.ts").then((module) => module.ReleasePage))

const SignInScreen = EmailSignIn.pipe(Component.provide(emailSignInLayer.pipe(Layer.provide(sampleAuth()))))

export const IssueTrackerMessage = UiSchema.TaggedEnum({
	ChangedRoute: { route: IssueTrackerRoute },
	Ticked: { now: Schema.String },
	FollowedLink: { href: Schema.String },
	/** an agent opens an issue by its key ("WEB-42") */
	RequestedOpenIssue: { id: Schema.String },
	RequestedRestoreProject: { id: Schema.String },
	/** an agent shows a saved view by its id ("board") */
	RequestedOpenView: { view: Schema.String },
	/** c, the sidebar's New issue, or a page's request: open the dialog with these values */
	RequestedCreate: { values: Schema.Record(Schema.String, Value) },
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
	overlay: Schema.NullOr(UiSchema.TaggedEnum({ Creating: { opened: Schema.Number, values: Schema.Record(Schema.String, Value), draft: Schema.optional(Schema.String) }, Shortcuts: {} })),
	/** how many new-issue dialogs have opened */
	opened: Schema.Number,
	/** the issue just created, highlighted for a moment */
	fresh: Schema.NullOr(Schema.String),
	/** the list the open issue came from, in its order: the issue page steps through it */
	origin: Schema.NullOr(Origin),
	/** the changes Mod+Z puts back, and the toast about the newest, whose Undo button works */
	history: EditHistory,
	undoable: Schema.NullOr(Schema.String),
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
	compose: { display: "flex", alignItems: "center", gap: space.sm, width: "100%", justifyContent: "flex-start" },
	composeKey: { marginInlineStart: "auto" },
	sheet: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: space.xl },
	sheetGroup: { display: "grid", gap: space.sm, alignContent: "start", margin: 0 },
	sheetHeading: { margin: 0, fontSize: font.xs, fontWeight: weight.semibold, color: color.faint, textTransform: "uppercase", letterSpacing: "0.04em" },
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
	["d", "Documents", IssueTrackerRoute.Documents({ search: {} })],
	["s", "Settings", IssueTrackerRoute.Settings()],
]

/** Screens with no command menu of their own: the root mounts the shared one there, so Mod+K works everywhere. */
const menuless: ReadonlySet<IssueTrackerRoute["_tag"]> = new Set(["Documents", "Document", "Customers", "Customer", "Insights", "Drafts", "IssueDrafts", "Favorites", "Releases", "Release", "Roadmap", "Loops", "Ask", "Digest", "Themes", "Settings", "SettingsTab"])

/** The keyboard shortcut sheet's groups: what each key does, where. */
const sheet: ReadonlyArray<readonly [string, ReadonlyArray<readonly [string, ReadonlyArray<string>]>]> = [
	["Anywhere", [["Command menu", ["mod+k"]], ["New issue", ["c"]], ["This sheet", ["?"]], ...goKeys.map(([key, label]) => [`Go to ${label}`, ["g", key]] as const)]],
	["Issues", [["Move", ["j", "k"]], ["Open", ["enter"]], ["Peek", ["space"]], ["Select", ["x"]], ["Status", ["s"]], ["Assignee", ["a"]], ["Labels", ["l"]], ["Priority", ["p"]], ["Estimate", ["e"]]]],
	["Triage", [["Accept", ["1"]], ["Mark as duplicate", ["2"]], ["Decline", ["3"]], ["Open", ["enter"]]]],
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
	},
	restore: (model) => ({ ...model, overlay: null, fresh: null }),
}).make({
	init: ($) => ({ route: $.props.route ?? IssueTrackerRoute.Issues(), now: sampleNow, overlay: null, opened: 0, fresh: null, origin: null, history: emptyHistory, undoable: null }),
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
		RequestedOpenIssue: ($, { id }) => $.run(push(IssueTrackerRoute.Issue({ params: { id: id.toUpperCase() } }))),
		RequestedRestoreProject: ($, { id }) => $.run(TrashProject.make({ id, trashed: false }).pipe(Command.match({ onSuccess: () => Component.noop, onFailure: () => Component.noop }))),
		RequestedOpenView: ($, { view }) => {
			const first = AsyncResult.getOrElse($.queries.views, () => [])[0]?.id
			return $.run(push(view === first ? IssueTrackerRoute.Issues() : IssueTrackerRoute.View({ params: { view } })))
		},
		RequestedCreate: ($, { values }) => $.evolve({
			overlay: { _tag: "Creating", opened: $.model.opened + 1, values: { ...newIssueDefaults($.model.route, AsyncResult.getOrElse($.queries.workspace, () => emptyWorkspace).states), ...values } },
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
		const triage = issues.filter((i) => inTriage(workspace.states, i)).length
		const drafts = AsyncResult.getOrElse(h.queries.drafts, () => [])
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
				case "Initiatives": case "Initiative": return "initiatives"
				case "Documents": case "Document": return "documents"
				case "Insights": return "insights"
				case "Drafts": return "drafts"
				case "IssueDrafts": return "issue-drafts"
				case "Favorites": return "favorites"
				case "Releases": case "Release": return "releases"
				case "Roadmap": return "roadmap"
				case "Loops": return "loops"
				case "Customers": case "Customer": case "Themes": return "customers"
				case "Search": return "search"
				case "Ask": return "ask"
				case "Digest": return "digest"
				case "Settings": case "SettingsTab": return "settings"
				default: return undefined
			}
		})()
		const icon = (saved: SavedView): FrameIconName => saved.view.layout === "board" ? "board" : saved.view.layout === "timeline" ? "chart" : "issues"
		const onCreate = {
			RequestedCreate: ({ values }: { readonly values: Readonly<Record<string, Value>> }) => IssueTrackerMessage.RequestedCreate({ values }),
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
			Projects: () => ProjectsPage(h, { key: "projects", props: { now }, onEmit: onCreate }),
			Project: (r) => ProjectPage(h, { key: IssueTrackerRoute.printPath(r), props: { id: r.params.id, now }, onEmit: onCreate }),
			Initiatives: () => InitiativesPage(h, { key: "initiatives", props: { now }, onEmit: onCreate }),
			Initiative: (r) => InitiativePage(h, { key: IssueTrackerRoute.printPath(r), props: { id: r.params.id, now }, onEmit: onCreate }),
			Documents: (r) => DocumentsPage(h, { key: "documents", props: { team: r.search.team ?? null, now } }),
			Document: (r) => DocumentPage(h, { key: IssueTrackerRoute.printPath(r), props: { id: r.params.id, now } }),
			Customers: () => CustomersPage(h, { key: "customers", props: {} }),
			Customer: (r) => CustomerPage(h, { key: IssueTrackerRoute.printPath(r), props: { id: r.params.id, now } }),
			Insights: (r) => InsightsPage(h, { key: "insights", props: { team: r.search.team ?? null, now } }),
			Drafts: () => DraftsPage(h, { key: "drafts", props: { now } }),
			IssueDrafts: () => IssueDraftsPage(h, { key: "issue-drafts", props: { now }, onEmit: { RequestedOpenDraft: ({ id }) => IssueTrackerMessage.RequestedOpenDraft({ id }) } }),
			Favorites: () => FavoritesPage(h, { key: "favorites", props: {} }),
			Roadmap: () => RoadmapPage(h, { key: "roadmap", props: { now } }),
			Loops: () => LoopsPage(h, { key: "loops", props: { now } }),
			Releases: () => ReleasesPage(h, { key: "releases", props: { now } }),
			Release: (r) => ReleasePage(h, { key: IssueTrackerRoute.printPath(r), props: { id: r.params.id, now } }),
			Themes: () => ThemesPage(h, { key: "themes", props: {} }),
			Digest: (r) => DigestPage(h, { key: "digest", props: { ...(r.search.team === undefined ? {} : { team: r.search.team }), now } }),
			Ask: (r) => AskPage(h, { key: `ask:${r.search.chat ?? ""}:${r.search.scope ?? ""}:${r.search.ref ?? ""}`, props: { scope: scopeOf(r.search.scope, r.search.ref), chat: r.search.chat ?? null, now } }),
			Search: (r) => SearchPage(h, { key: "search", props: { query: r.search.q ?? "", now }, onEmit: onCreate }),
			Settings: () => SettingsPage(h, { key: "settings", props: { tab: "members", now } }),
			SettingsTab: (r) => SettingsPage(h, { key: "settings", props: { tab: r.params.tab, now } }),
			SignIn: (r) => SignInScreen(h, { key: "sign-in", props: { app: "Northstar", ...(r.search.out === undefined ? {} : { signedOut: true }) }, onEmit: { SignedIn: () => IssueTrackerMessage.FollowedLink({ href: IssueTrackerRoute.print(IssueTrackerRoute.Issues()) }) } }),
			// the backend looks the invitation up from its link; the sample knows every token
			Join: (r) => SignInScreen(h, { key: "join", props: { app: "Northstar", invitation: { workspace: "Northstar", inviter: me.name, role: "Member", token: r.params.token } }, onEmit: { SignedIn: () => IssueTrackerMessage.FollowedLink({ href: IssueTrackerRoute.print(IssueTrackerRoute.Issues()) }) } }),
			NotFound: () => h.div.attrs(sx(frame.page, frame.middle)).children(EmptyState(h, {
				headingLevel: 2, title: "Page not found", hint: "This link doesn’t match any page in the workspace.",
				actions: [h.a.attrs({ href: IssueTrackerRoute.print(IssueTrackerRoute.Issues()) }).children("Go to issues")],
			})),
		})
		// the sidebar's links: in the app frame's sidebar, or as tabs over the page in a host's frame
		const top: FrameSection = { items: [
			{ id: "search", label: "Search", href: IssueTrackerRoute.print(searchRoute("")), icon: "search" },
			{ id: "inbox", label: "Inbox", href: IssueTrackerRoute.print(IssueTrackerRoute.Inbox()), icon: "inbox", count: loaded && unread > 0 ? unread : undefined },
			{ id: "mine", label: "My issues", href: IssueTrackerRoute.print(IssueTrackerRoute.MyIssues()), icon: "person" },
			{ id: "triage", label: "Triage", href: IssueTrackerRoute.print(IssueTrackerRoute.Triage()), icon: "funnel", count: loaded && triage > 0 ? triage : undefined },
			{ id: "ask", label: "Ask", href: askHref(workspaceScope), icon: "chat" },
			// shown while there are drafts, or on their page
			...(drafts.length > 0 || current === "issue-drafts" ? [{ id: "issue-drafts", label: "Drafts", href: IssueTrackerRoute.print(IssueTrackerRoute.IssueDrafts()), icon: "pencil" as const, count: drafts.length > 0 ? drafts.length : undefined }] : []),
			{ id: "drafts", label: "AI drafts", href: IssueTrackerRoute.print(IssueTrackerRoute.Drafts()), icon: "spark" },
		] }
		const screens: FrameSection = { label: "Workspace", items: [
			{ id: "issues", label: teamViews[0]?.label ?? "All issues", href: IssueTrackerRoute.print(IssueTrackerRoute.Issues()), icon: "issues" },
			{ id: "cycles", label: "Cycles", href: IssueTrackerRoute.print(IssueTrackerRoute.Cycles()), icon: "clock" },
			{ id: "projects", label: "Projects", href: IssueTrackerRoute.print(IssueTrackerRoute.Projects()), icon: "target" },
			{ id: "roadmap", label: "Roadmap", href: IssueTrackerRoute.print(IssueTrackerRoute.Roadmap()), icon: "timeline" },
			{ id: "initiatives", label: "Initiatives", href: IssueTrackerRoute.print(IssueTrackerRoute.Initiatives()), icon: "flag" },
			{ id: "releases", label: "Releases", href: IssueTrackerRoute.print(IssueTrackerRoute.Releases()), icon: "tag" },
			{ id: "documents", label: "Documents", href: IssueTrackerRoute.print(IssueTrackerRoute.Documents({ search: {} })), icon: "doc" },
			{ id: "loops", label: "Loops", href: IssueTrackerRoute.print(IssueTrackerRoute.Loops()), icon: "flow" },
			{ id: "customers", label: "Customers", href: IssueTrackerRoute.print(IssueTrackerRoute.Customers()), icon: "building" },
			{ id: "insights", label: "Insights", href: IssueTrackerRoute.print(IssueTrackerRoute.Insights({ search: {} })), icon: "pulse" },
			{ id: "digest", label: "Weekly digest", href: IssueTrackerRoute.print(IssueTrackerRoute.Digest({ search: {} })), icon: "doc" },
			{ id: "settings", label: "Settings", href: IssueTrackerRoute.print(IssueTrackerRoute.Settings()), icon: "settings" },
		] }
		// what the person starred, in their order, then the way to reorder them
		const favorites = AsyncResult.getOrElse(h.queries.favorites, () => [])
		const favoriteLinks: FrameSection = { label: "Favorites", items: [
			...favorites.map((f) => ({ id: `favorite:${favoriteKey(f)}`, label: f.label, href: favoriteHref(f, first), icon: favoriteIcon(f.kind) })),
			{ id: "favorites", label: favorites.length === 0 ? "Star your favorites" : "Edit favorites", href: IssueTrackerRoute.print(IssueTrackerRoute.Favorites()), icon: favorites.length === 0 ? "star" : "pencil" },
		] }
		// views shared with everyone, then this person's own
		const viewLink = (saved: SavedView) => ({ id: `view:${saved.id}`, label: saved.label, href: viewHref(saved.id, first), icon: icon(saved) })
		const viewLinks: FrameSection = { label: "Views", items: teamViews.slice(1).filter((v) => v.shared === true).map(viewLink) }
		const ownLinks: FrameSection = { label: "Your views", items: teamViews.slice(1).filter((v) => v.shared !== true).map(viewLink) }
		const look = AsyncResult.getOrElse(h.queries.settings, () => ({ appearance: defaultAppearance, personal: defaultPersonal, teams: teams.map((t) => ({ id: t.id, name: t.name, archived: false })) }))
		// the settings name the teams and archive them; an archived team leaves the sidebar
		const teamLinks: FrameSection = { label: "Teams", items: look.teams.filter((t) => t.archived !== true).map((t) => ({ id: `team:${t.id}`, label: t.name, href: IssueTrackerRoute.print(IssueTrackerRoute.Team({ params: { team: t.id } })), dot: teamOf(t.id)?.color ?? "#94a3b8" })) }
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
						more: [favoriteLinks, viewLinks, ownLinks, teamLinks].filter((section) => section.items.length > 0),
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
						// the account row opens a menu: your settings, then Sign out
						account: {
							...(h.props.account ?? { id: me.id, name: me.name, meta: me.meta }),
							items: [{ id: "settings", label: "Settings", href: IssueTrackerRoute.print(IssueTrackerRoute.Settings()) }, { id: "appearance", label: "Appearance", href: IssueTrackerRoute.print(IssueTrackerRoute.SettingsTab({ params: { tab: "appearance" } })) }],
							signOut: IssueTrackerMessage.FollowedLink({ href: IssueTrackerRoute.print(IssueTrackerRoute.SignIn({ search: { out: "1" } })) }),
						},
						current,
						sidebarTop: Button(h, { emphasis: "outline", size: "sm", style: styles.compose })
							.attrs({ "aria-keyshortcuts": "C" })
							.on("click", IssueTrackerMessage.RequestedCreate({ values: {} }))
							.children(FrameIcon(h, "plus"), "New issue", h.span.attrs(sx(styles.composeKey)).children(Kbd(h, "c", { size: "sm" }))),
						sections: [top, favoriteLinks, screens, viewLinks, ownLinks, teamLinks].filter((section) => section.items.length > 0),
						main: page,
					}),
				menuless.has(route._tag) && TrackerCommands(h, {
					commands: navigationCommands(issues, views, workspace, now),
					onCommand: (id) => IssueTrackerMessage.RequestedCommand({ id }),
				}),
				model.overlay?._tag === "Creating" && NewIssueDialog(h, {
					// a draft that arrives after the dialog opened starts it afresh, filled
					key: `new:${model.overlay.opened}:${drafts.some((d) => d.id === model.overlay?.draft) ? "draft" : ""}`,
					props: { initialValues: model.overlay.values, draft: drafts.find((d) => d.id === model.overlay?.draft) ?? null },
					onEmit: {
						RequestedCreate: ({ id, more }) => IssueTrackerMessage.CreatedNewIssue({ id, more }),
						RequestedClose: () => IssueTrackerMessage.RequestedCloseNewIssue(),
					},
				}),
				Dialog(h, { open: model.overlay?._tag === "Shortcuts", title: "Keyboard shortcuts", size: "lg", onOpenChange: () => IssueTrackerMessage.ClosedShortcuts(), children: [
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

const rootLayers = Layer.mergeAll(ListIssues.layer, ListViews.layer, GetWorkspace.layer, ListNotifications.layer, GetSettings.layer, ListFavorites.layer, ListIssueDrafts.layer, CreateIssue.layer, TrashProject.layer, SetIssueValues.layer).pipe(Layer.provideMerge(Layer.mergeAll(AssistLive, ThemesLive, IssuesLive, CreditsLive, LoopsLive)))

/** The root for a browser entry: the route comes from the Router the entry provides. */
export const IssueTrackerApp = IssueTrackerNoDeps.pipe(Component.provide(rootLayers))

/** The whole app on its own in-memory Router, starting at `route` (the first view by default). */
export const IssueTracker = IssueTrackerApp.pipe(Component.provide((props: { readonly route?: IssueTrackerRoute | undefined }) =>
	inMemory({ routes: IssueTrackerRoute, url: IssueTrackerRoute.print(props.route ?? IssueTrackerRoute.Issues()) })))

