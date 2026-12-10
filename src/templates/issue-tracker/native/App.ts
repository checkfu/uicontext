import * as Native from "@effect/ui-native/Native"
import { Command, Component, Router, RouterStack, Subscription, UiSchema } from "effect/ui"
import { Layer, Option, Schema, Stream } from "effect"
import { sampleAiFiles, sampleVoiceNotes } from "../../../AiInputs.core.ts"
import { sampleFilePicker } from "../../../FilePicker.core.ts"
import { AsyncResult } from "effect/reactivity"
import { type Item, type SavedView, Value } from "../../../domain/Record.ts"
import { RefetchChanged, trackerEvents } from "../queries/TrackerEvents.ts"
import { AppFrame, type FrameSection } from "../../../native/AppFrame.ts"
import { Button } from "../../../native/Button.ts"
import { EmptyState } from "../../../native/EmptyState.ts"
import { headedPage, type Page, pageOf, pastPageTitle, withPage } from "../../../native/LargeTitle.ts"
import { Icon } from "../../../native/Icon.ts"
import { LayoutProvider, layoutSource, type ServicesOf, splitPush, stackPanes } from "../../../native/Layout.ts"
import { ThemeProvider, themeOf, themeSource } from "../../../native/Theme.ts"
import { appearanceTheme } from "../../../native/Appearance.ts"
import { resolveAppearance } from "../../../domain/Appearance.ts"
import { GetSettings } from "../queries/Settings.ts"
import { AnswerHeld, GetAiActivity, RateAi, RevertAi } from "../queries/AiActivity.ts"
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
import { ListViews } from "../queries/ListViews.ts"
import { askRoute, IssueTrackerRoute, MINE, searchRoute } from "../routes.ts"
import { IssuesLive } from "../services/Issues.ts"
import { ChangeAgentWork, ChangeCycle, ChangeInitiative, TrashProject, ChangeComment, ChangeFiles, DescribeIssue, ScheduleProject, SetBlockers, ChangeLinks, ChangeNotifications, ChangePullRequest, SummarizeDiscussion, CreateIssue, DecideSuggestion, EditIssue, SetIssueValues, TriageIssue } from "../writes.ts"
import { ListSuggestions } from "../queries/ListSuggestions.ts"
import { SearchIssues } from "../queries/SearchIssues.ts"
import { GetAgentWork } from "../queries/GetAgentWork.ts"
import { InboxScreen } from "./screens/Inbox.ts"
import { IssueScreen, undoOf } from "./screens/Issue.ts"
import { IssueList } from "./screens/IssueList.ts"
import { NewIssue } from "./screens/NewIssue.ts"
import { CycleScreen, CyclesScreen, InitiativeScreen, InitiativesScreen, ProjectScreen, ProjectsScreen } from "./screens/Plans.ts"
import { DocumentScreen, DocumentsScreen } from "./screens/Documents.ts"
import { InsightsScreen } from "./screens/Insights.ts"
import { DraftsScreen } from "./screens/Drafts.ts"
import { FavoritesScreen } from "./screens/Favorites.ts"
import { ReleaseScreen, ReleasesScreen, releaseTitlePast } from "./screens/Releases.ts"
import { ListCustomers } from "../queries/Customers.ts"
import { RoadmapScreen } from "./screens/Roadmap.ts"
import { LoopsScreen } from "./screens/Loops.ts"
import { AskScreen } from "./screens/Ask.ts"
import { DigestScreen } from "./screens/Digest.ts"
import { type AskScope, scopeOf, workspaceScope } from "../domain/Ask.ts"
import { FavoriteStar } from "./FavoriteStar.ts"
import { favoriteKey } from "../../../domain/Favorites.ts"
import { type FavoriteKind, favoriteHref, favoriteIcon } from "../domain/Favorites.ts"
import { ListFavorites } from "../queries/Favorites.ts"
import { ListReleases } from "../queries/Releases.ts"
import type { Releases } from "../../../domain/Release.ts"
import { ListDocuments } from "../queries/Documents.ts"
import type { DocumentSummary } from "../domain/Documents.ts"
import { ThemesScreen } from "./screens/Themes.ts"
import { CustomerScreen, CustomersScreen } from "./screens/Customers.ts"
import { SearchScreen } from "./screens/Search.ts"
import { SignInScreen } from "./screens/SignIn.ts"
import { SettingsScreen } from "./screens/Settings.ts"
import { TriageScreen } from "./screens/Triage.ts"
import { AssistLive } from "../services/Assist.ts"
import { ThemesLive } from "../services/Themes.ts"
import { CreditsLive } from "../services/Credits.ts"
import { LoopsLive } from "../services/Loops.ts"
import { ChangeCredits, GetCredits } from "../queries/Credits.ts"

// The issue tracker on a phone: a stack of screens over the same routes, queries and service as the
// browser's. A list is the bottom screen and an issue pushes over it; the tab bar holds the Inbox,
// All issues and My issues, and the drawer triage, cycles, projects, the saved views and the teams.
// New issue is on every screen's bar. On a tablet the places sit in a sidebar, and held sideways an
// issue, a cycle or a project opens beside the list it came from.

const TrackerMessage = UiSchema.TaggedEnum({
	Navigated: { navigation: RouterStack.Navigation(IssueTrackerRoute) },
	Ticked: { now: Schema.String },
	/** someone else changed something: refetch it */
	HeardChange: {},
	ChangedDrawer: { open: Schema.Boolean },
	PressedBack: {},
	Opened: { href: Schema.String },
	PressedNewIssue: {},
	PressedSearch: {},
	PressedSignOut: {},
	ClosedNewIssue: {},
	CreatedIssue: { id: Schema.String },
	/** the toast's Open, on a new issue */
	PressedOpenIssue: { id: Schema.String },
	PressedRestoreProject: { id: Schema.String },
	/** an edit's toast's Undo: the value it had */
	PressedUndoEdit: { item: Schema.String, key: Schema.String, value: Value },
})

/** The routes that open in the detail pane on a split screen. */
const isRecord = (route: IssueTrackerRoute) => !isPlace(route)

const TrackerModel = Schema.Struct({
	stack: RouterStack.Stack(IssueTrackerRoute),
	now: Schema.String,
	drawer: Schema.Boolean,
	/** the new issue's starting values while its sheet is open, with a count that names each opening */
	creating: Schema.NullOr(Schema.Struct({ values: Schema.Record(Schema.String, Value), n: Schema.Number })),
	opened: Schema.Number,
})

const push = pushTo(IssueTrackerRoute)


/** A top-level screen, as opposed to one record's page. */
const isPlace = (route: IssueTrackerRoute) => route._tag !== "Issue" && route._tag !== "Cycle" && route._tag !== "Project" && route._tag !== "Initiative" && route._tag !== "Document" && route._tag !== "Customer" && route._tag !== "Release"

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
		case "Initiatives": case "Initiative": return "initiatives"
		case "Documents": case "Document": return "documents"
		case "Insights": return "insights"
		case "Drafts": return "drafts"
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
		case "Initiatives": case "Initiative": return "Initiatives"
		case "Documents": case "Document": return "Documents"
		case "Insights": return "Insights"
		case "Drafts": return "AI drafts"
		case "Favorites": return "Favorites"
		case "Releases": case "Release": return "Releases"
		case "Roadmap": return "Roadmap"
		case "Loops": return "Loops"
		case "Customers": case "Customer": return "Customers"
		case "Themes": return "Themes"
		case "Search": return "Search"
		case "Ask": return "Ask"
		case "Digest": return "Weekly digest"
		case "Settings": case "SettingsTab": return "Settings"
		case "NotFound": case "SignIn": case "Join": return ""
		default: return "Issues"
	}
}

/** What the bar's star pins on this screen: the record it shows, or the list's team or view. */
const favoriteOn = (route: IssueTrackerRoute, workspace: Workspace, issues: ReadonlyArray<Item>, views: ReadonlyArray<SavedView>, documents: ReadonlyArray<DocumentSummary>, releases: Releases): { readonly kind: FavoriteKind; readonly target: string; readonly label: string } | undefined => {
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
		case "Initiative": {
			const initiative = workspace.initiatives.find((i) => i.id === route.params.id)
			return initiative === undefined ? undefined : { kind: "initiative", target: initiative.id, label: initiative.name }
		}
		case "Document": {
			const doc = documents.find((d) => d.id === route.params.id)
			return doc === undefined ? undefined : { kind: "document", target: doc.id, label: doc.title || "Untitled" }
		}
		case "Release": {
			const release = releases.releases.find((r) => r.id === route.params.id)
			return release === undefined ? undefined : { kind: "release", target: release.id, label: release.name }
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

/** What the bar's Ask is about on this screen: the issue, cycle or project it shows. */
const askAbout = (route: IssueTrackerRoute): AskScope | undefined => {
	switch (route._tag) {
		case "Issue": return { kind: "issue", ref: route.params.id }
		case "Cycle": return { kind: "cycle", ref: route.params.id }
		case "Project": return { kind: "project", ref: route.params.id }
		default: return undefined
	}
}

/** The places whose screens draw their large title at the top of their list. */
const scrollsTitle = (route: IssueTrackerRoute) => {
	switch (route._tag) {
		case "Issues": case "View": case "Team": case "TeamView": case "MyIssues": case "MyView":
		case "Triage": case "Cycles": case "Projects": case "Initiatives": case "Documents": case "Customers": case "Insights": case "Drafts": case "Favorites": case "Releases": case "Roadmap": case "Loops": case "Digest": case "Themes": case "Settings": case "SettingsTab":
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
		Triage: () => TriageScreen(s, { key: "triage", props: { ...withPage(page) } }),
		Cycles: () => CyclesScreen(s, { key: "cycles", props: { now, ...withPage(page) } }),
		Cycle: ({ params }) => CycleScreen(s, { key: `cycle:${params.id}`, props: { id: params.id, now, ...withPage(page) } }),
		Projects: () => ProjectsScreen(s, { key: "projects", props: { now, ...withPage(page) } }),
		Project: ({ params }) => ProjectScreen(s, { key: `project:${params.id}`, props: { id: params.id, now, ...withPage(page) } }),
		Initiatives: () => InitiativesScreen(s, { key: "initiatives", props: { now, ...withPage(page) } }),
		Initiative: ({ params }) => InitiativeScreen(s, { key: `initiative:${params.id}`, props: { id: params.id, now, ...withPage(page) } }),
		Documents: ({ search }) => DocumentsScreen(s, { key: "documents", props: { team: search.team ?? null, now, ...withPage(page) } }),
		Document: ({ params }) => DocumentScreen(s, { key: `document:${params.id}`, props: { id: params.id, now } }),
		Customers: () => CustomersScreen(s, { key: "customers", props: { ...withPage(page) } }),
		Customer: ({ params }) => CustomerScreen(s, { key: `customer:${params.id}`, props: { id: params.id, now, ...withPage(page) } }),
		Insights: ({ search }) => InsightsScreen(s, { key: "insights", props: { team: search.team ?? null, now, ...withPage(page) } }),
		Drafts: () => DraftsScreen(s, { key: "drafts", props: { now, ...withPage(page) } }),
		Favorites: () => FavoritesScreen(s, { key: "favorites", props: { ...withPage(page) } }),
		Releases: () => ReleasesScreen(s, { key: "releases", props: { now, ...withPage(page) } }),
		Roadmap: () => RoadmapScreen(s, { key: "roadmap", props: { now, ...withPage(page) } }),
		Loops: () => LoopsScreen(s, { key: "loops", props: { now, ...withPage(page) } }),
		Release: ({ params }) => ReleaseScreen(s, { key: `release:${params.id}`, props: { id: params.id, now, ...withPage(page) } }),
		Themes: () => ThemesScreen(s, { key: "themes", props: { ...withPage(page) } }),
		Digest: ({ search }) => DigestScreen(s, { key: "digest", props: { ...(search.team === undefined ? {} : { team: search.team }), now, ...withPage(page) } }),
		Ask: ({ search }) => AskScreen(s, { key: `ask:${search.chat ?? ""}:${search.scope ?? ""}:${search.ref ?? ""}`, props: { scope: scopeOf(search.scope, search.ref), chat: search.chat ?? null, now } }),
		Search: ({ search }) => SearchScreen(s, { key: "search", props: { query: search.q ?? "" } }),
		Settings: () => SettingsScreen(s, { key: "settings", props: { tab: "members", now, ...withPage(page) } }),
		SettingsTab: ({ params }) => SettingsScreen(s, { key: "settings", props: { tab: params.tab, now, ...withPage(page) } }),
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
		releases: { query: ListReleases, args: () => ({}) },
		documents: { query: ListDocuments, args: () => ({}) },
		// a customer heads its own page; the bar names them as that title scrolls under
		customers: { query: ListCustomers, args: () => ({}) },
	},
}).make({
	init: ($) => ({ stack: $.props.stack, now: sampleNow, drawer: false, creating: null, opened: 0 }),
	update: {
		// a link from the drawer closes it as the screen changes
		Navigated: ($, { navigation }) => $.evolve({ stack: (stack) => RouterStack.follow(IssueTrackerRoute, stack, navigation), drawer: false }),
		Ticked: ($, { now }) => $.evolve({ now }),
		HeardChange: ($) => $.run(RefetchChanged.make()),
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
		PressedUndoEdit: ($, { item, key, value }) => $.run(SetIssueValues.make({ edits: [{ item, key, value }] }).pipe(Command.asNoop)),
		PressedRestoreProject: ($, { id }) => $.run(TrashProject.make({ id, trashed: false }).pipe(Command.match({ onSuccess: () => Component.noop, onFailure: () => Component.noop }))),
	},
	subscriptions: ({ model }) => [
		RouterStack.subscription(IssueTrackerRoute, model.stack, (navigation) => TrackerMessage.Navigated({ navigation })),
		clock((now) => TrackerMessage.Ticked({ now })),
		// a teammate's reply or change shows without a reload
		Subscription.make("issue-tracker-events", trackerEvents.pipe(Stream.map(() => TrackerMessage.HeardChange()))),
	],
	view: (h, model) => {
		const workspace = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		const releases = AsyncResult.getOrElse(h.queries.releases, () => ({ pipelines: [], releases: [] }))
		// a cycle, a project, an initiative, a release or a customer goes by its own name
		const named = (route: IssueTrackerRoute): string | undefined => {
			switch (route._tag) {
				case "Cycle": { const cycle = workspace.cycles.find((c) => c.id === route.params.id); return cycle === undefined ? undefined : cycleName(cycle) }
				case "Project": return workspace.projects.find((p) => p.id === route.params.id)?.name
				case "Initiative": return workspace.initiatives.find((i) => i.id === route.params.id)?.name
				case "Release": return releases.releases.find((r) => r.id === route.params.id)?.name
				case "Customer": return AsyncResult.getOrElse(h.queries.customers, () => ({ customers: [] })).customers.find((c) => c.id === route.params.id)?.name
				default: return undefined
			}
		}
		const nameOf = (route: IssueTrackerRoute) => named(route) ?? titleOf(route, workspace)
		// and heads its own screen: the bar's title waits until that title is under the bar
		const t = themeOf(h)
		const headed = (entry: RouterStack.Entry<IssueTrackerRoute>): Page | undefined => {
			switch (entry.route._tag) {
				case "Cycle": case "Project": case "Initiative": return headedPage(entry, nameOf(entry.route), pastPageTitle(t, t.space.xl))
				case "Customer": return headedPage(entry, nameOf(entry.route), pastPageTitle(t, t.space.lg))
				case "Release": return headedPage(entry, nameOf(entry.route), releaseTitlePast(t))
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
		const triage = AsyncResult.getOrElse(h.queries.issues, () => []).filter((i) => inTriage(states, i)).length
		const places: FrameSection = { items: [
			{ id: "inbox", label: "Inbox", href: link(IssueTrackerRoute.Inbox()), icon: "inbox", ...(unread > 0 ? { count: unread } : {}) },
			{ id: "issues", label: views[0]?.label ?? "All issues", href: link(IssueTrackerRoute.Issues()), icon: "issues" },
			{ id: "mine", label: "My issues", href: link(IssueTrackerRoute.MyIssues()), icon: "person" },
		] }
		// what the person starred, in their order, then the way to reorder them
		const allViews = AsyncResult.getOrElse(h.queries.views, () => [])
		const favorites = AsyncResult.getOrElse(h.queries.favorites, () => [])
		const firstView = allViews[0]?.id
		const favoriteLinks: FrameSection = { label: "Favorites", items: [
			...favorites.map((f) => ({ id: `favorite:${favoriteKey(f)}`, label: f.label, href: favoriteHref(f, firstView), icon: favoriteIcon(f.kind) })),
			{ id: "favorites", label: favorites.length === 0 ? "Star your favorites" : "Edit favorites", href: link(IssueTrackerRoute.Favorites()), icon: favorites.length === 0 ? "star" : "pencil" },
		] }
		const starOn = favoriteOn(top, workspace, AsyncResult.getOrElse(h.queries.issues, () => []), allViews, AsyncResult.getOrElse(h.queries.documents, () => []), releases)
		const askScope = askAbout(top)
		const sections: ReadonlyArray<FrameSection> = [
			places,
			favoriteLinks,
			{ label: "Plan", items: [
				{ id: "triage", label: "Triage", href: link(IssueTrackerRoute.Triage()), icon: "funnel", ...(triage > 0 ? { count: triage } : {}) },
				{ id: "ask", label: "Ask", href: link(askRoute(workspaceScope)), icon: "chat" },
				{ id: "drafts", label: "AI drafts", href: link(IssueTrackerRoute.Drafts()), icon: "spark" },
				{ id: "cycles", label: "Cycles", href: link(IssueTrackerRoute.Cycles()), icon: "clock" },
				{ id: "projects", label: "Projects", href: link(IssueTrackerRoute.Projects()), icon: "target" },
				{ id: "roadmap", label: "Roadmap", href: link(IssueTrackerRoute.Roadmap()), icon: "timeline" },
				{ id: "initiatives", label: "Initiatives", href: link(IssueTrackerRoute.Initiatives()), icon: "flag" },
				{ id: "releases", label: "Releases", href: link(IssueTrackerRoute.Releases()), icon: "tag" },
				{ id: "documents", label: "Documents", href: link(IssueTrackerRoute.Documents({ search: {} })), icon: "doc" },
				{ id: "loops", label: "Loops", href: link(IssueTrackerRoute.Loops()), icon: "flow" },
				{ id: "customers", label: "Customers", href: link(IssueTrackerRoute.Customers()), icon: "building" },
				{ id: "insights", label: "Insights", href: link(IssueTrackerRoute.Insights({ search: {} })), icon: "pulse" },
				{ id: "digest", label: "Weekly digest", href: link(IssueTrackerRoute.Digest({ search: {} })), icon: "doc" },
				{ id: "settings", label: "Settings", href: link(IssueTrackerRoute.Settings()), icon: "settings" },
			] },
			{ label: "Views", items: views.slice(1).map((v) => ({ id: `view:${v.id}`, label: v.label, href: link(IssueTrackerRoute.View({ params: { view: v.id } })), icon: "grid" })) },
			{ label: "Teams", items: activeTeams(workspace).map((t) => ({ id: `team:${t.id}`, label: t.name, href: link(IssueTrackerRoute.Team({ params: { team: t.id } })), dot: t.color })) },
		]
		return Toaster(h, {
			action: (toast) => toast.id.startsWith("created:")
				? { label: "Open", message: TrackerMessage.PressedOpenIssue({ id: toast.id.slice("created:".length) }) }
				: toast.id.startsWith("trashed-project:")
				? { label: "Undo", message: TrackerMessage.PressedRestoreProject({ id: toast.id.slice("trashed-project:".length) }) }
				: undoAction(toast.id),
			children: (toasts) => h.view.style({ flex: 1 }).children(
				AppFrame(h, {
					overlay: toasts,
					app: { name: "Northstar", mark: "N", href: link(IssueTrackerRoute.Issues()) },
					sections,
					tabBar: places.items,
					current: currentLink(topOf(model.stack)),
					title: nameOf(top),
					// a list's large title on a first screen; a record's own title on any
					page: first !== undefined ? pageFor(first) : panes.list.length === 0 ? undefined : headed(panes.list.at(-1)!),
					account: { id: me.id, name: me.name, meta: me.meta, items: [{ id: "settings", label: "Settings", href: link(IssueTrackerRoute.Settings()) }], picked: (id) => (id === "settings" ? TrackerMessage.Opened({ href: link(IssueTrackerRoute.Settings()) }) : undefined), signOut: TrackerMessage.PressedSignOut() },
					navigate: (href) => TrackerMessage.Opened({ href }),
					drawer: { open: model.drawer, onOpenChange: (open) => TrackerMessage.ChangedDrawer({ open }) },
					...(panes.list.length > 1 ? { back: { onPress: TrackerMessage.PressedBack() } } : {}),
					actions: h.view.style({ flexDirection: "row" }).children(
						askScope !== undefined && Button(h, { label: `Ask about this ${askScope.kind}`, iconOnly: true, emphasis: "ghost", icon: Icon(h, "chat", 20), onPress: TrackerMessage.Opened({ href: link(askRoute(askScope)) }), testID: "ask-about" }),
						starOn !== undefined && FavoriteStar(h, { key: `favorite:${starOn.kind}:${starOn.target}`, props: starOn }),
						// a record's bar keeps what acts on it, so its name has room; search and New issue are a list's.
						// The search screen has its own field
						!isRecord(top) && top._tag !== "Search" && Button(h, { label: "Search", iconOnly: true, emphasis: "ghost", icon: Icon(h, "search", 20), onPress: TrackerMessage.PressedSearch(), testID: "search-issues" }),
						!isRecord(top) && Button(h, { label: "New issue", iconOnly: true, emphasis: "ghost", icon: Icon(h, "plus", 20), onPress: TrackerMessage.PressedNewIssue(), testID: "new-issue" }),
					),
					main: panes.main,
					...(panes.detail === undefined ? {} : { detail: panes.detail, detailTitle: panes.record === undefined ? undefined : nameOf(panes.record) }),
				}),
				model.creating !== null && NewIssue(h, {
					key: `new:${model.creating.n}`,
					props: { values: model.creating.values },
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
	ListIssues.layer, ListViews.layer, GetWorkspace.layer, GetIssue.layer, ListNotifications.layer, GetSettings.layer, ListFavorites.layer, ListReleases.layer, ListDocuments.layer, ListCustomers.layer, GetAiActivity.layer, RevertAi.layer, AnswerHeld.layer, RateAi.layer, GetCredits.layer, ChangeCredits.layer,
	EditIssue.layer, CreateIssue.layer, TriageIssue.layer, ChangeNotifications.layer, ChangeComment.layer,
	GetAgentWork.layer, ChangeAgentWork.layer, ChangeCycle.layer, ChangeInitiative.layer, TrashProject.layer, SetIssueValues.layer, SearchIssues.layer, ChangeLinks.layer, ChangeFiles.layer, DescribeIssue.layer, SetBlockers.layer, ScheduleProject.layer, ChangePullRequest.layer, SummarizeDiscussion.layer, ListSuggestions.layer, DecideSuggestion.layer,
	// the sample's photos and a recorder of short silent notes, for Create with AI; an app gives its own
	// pickers with `filePickerLayer` and its recorder with `voiceNotesLayer`
	sampleFilePicker(sampleAiFiles), sampleVoiceNotes(),
)

/** The root for a native entry: the stack comes from the Router the entry provides. */
export const IssueTrackerNative = TrackerNoDeps.pipe(Component.provide(services.pipe(Layer.provideMerge(Layer.mergeAll(AssistLive, ThemesLive, IssuesLive, CreditsLive, LoopsLive)))))
