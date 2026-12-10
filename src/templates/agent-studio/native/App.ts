import { PullRequestStatuses } from "../queries/PullRequestStatuses.ts"
import { Stack } from "@effect/ui-native/kit/Stack"
import * as Native from "@effect/ui-native/Native"
import * as Linking from "@effect/ui-native/kit/Linking"
import { Command, Component, Router, RouterStack, Subscription, UiSchema } from "effect/ui"
import { Effect, Layer, Option, Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import { headedPage, type Page, pageOf, pastPageTitle, withPage } from "../../../native/LargeTitle.ts"
import { AppFrame, type FrameSection } from "../../../native/AppFrame.ts"
import { screenActions } from "../../../native/BarActions.ts"
import { Button } from "../../../native/Button.ts"
import { Icon } from "../../../native/Icon.ts"
import { LayoutProvider, layoutOf, layoutSource, screenTransition, sidebarShows } from "../../../native/Layout.ts"
import { ThemeProvider, themeOf, themeSource } from "../../../native/Theme.ts"
import { Toaster } from "../../../native/Toast.ts"
import { localeSource } from "../../../locale/key.ts"
import { pushTo, topOf, switchTab, SwitchTab } from "../../../layout/stack.ts"
import { clock, sampleNow } from "../../shared/clock.ts"
import { me, statusOf } from "../domain/Workspace.ts"
import { titleOf as artifactTitle } from "../domain/Artifact.ts"
import { GetBudget } from "../queries/GetBudget.ts"
import { GetWorkspace } from "../queries/GetWorkspace.ts"
import { GetRepoActions } from "../queries/GetRepoActions.ts"
import { ListModels } from "../queries/ListModels.ts"
import { ListBranches } from "../queries/ListBranches.ts"
import { ListHostRepos } from "../queries/ListHostRepos.ts"
import { ConnectRepo } from "../queries/ConnectRepo.ts"
import { ListRepos } from "../queries/ListRepos.ts"
import { ListIssues } from "../queries/ListIssues.ts"
import { ListWorkspaces } from "../queries/ListWorkspaces.ts"
import { linkPath, StudioRoute, workspaceRoute } from "../routes.ts"
import { WorkspacesLive } from "../services/Workspaces.ts"
import { ActOnWorkspace, CatchUpPhone, MarkSeen, OpenPhoneChat, StartWorkspace } from "./commands.ts"
import { NewWorkspace } from "./screens/NewWorkspace.ts"
import { Usage } from "./screens/Usage.ts"
import { ReviewsScreen } from "./screens/Reviews.ts"
import { queueItemsOf } from "../domain/Reviews.ts"
import { queueCounts } from "../../../ReviewQueue.core.ts"
import { ArtifactsScreen } from "./screens/Artifacts.ts"
import { RoutinesScreen } from "./screens/Routines.ts"
import { RevokeGrant, SaveActions, SetConnection, Settings } from "./screens/Settings.ts"
import { GetSettings } from "../queries/GetSettings.ts"
import { SaveDefaultAgent } from "../queries/SaveDefaultAgent.ts"
import { ChangeAccess } from "../queries/ChangeAccess.ts"
import { SetBudgetAlerts } from "../queries/SetBudgetAlerts.ts"
import { ActOnRoutine, GetRoutines, SaveRoutine } from "../queries/GetRoutines.ts"
import { GetCapabilities } from "../queries/GetCapabilities.ts"
import { Arrange, GetArrangement, Organize } from "../queries/GetArrangement.ts"
import { WorkspaceList } from "./screens/WorkspaceList.ts"
import { WorkspaceScreen } from "./screens/WorkspaceScreen.ts"

// The agent studio on a phone: a stack of screens over the same routes, queries and service as the
// browser's. The workspace list is the bottom screen and a workspace pushes over it; the tab bar
// holds the places, and gives way to a workspace's composer. New workspace is on every screen's bar.

const StudioMessage = UiSchema.TaggedEnum({
	Navigated: { navigation: RouterStack.Navigation(StudioRoute) },
	Ticked: { now: Schema.String },
	ChangedDrawer: { open: Schema.Boolean },
	PressedBack: {},
	Opened: { href: Schema.String },
	/** a link outside the app opened it: a workspace, with its pane, or a place */
	OpenedLink: { url: Schema.String },
	/** home is showing under a linked workspace: open it */
	LinkedWorkspace: { href: Schema.String },
	PressedNew: {},
	ClosedNew: {},
	CreatedWorkspace: { id: Schema.String },
})

const StudioModel = Schema.Struct({
	stack: RouterStack.Stack(StudioRoute),
	now: Schema.String,
	drawer: Schema.Boolean,
	/** how many times New workspace opened, while it's open: a fresh form each time */
	creating: Schema.NullOr(Schema.Number),
	opened: Schema.Number,
})

const push = pushTo(StudioRoute)


const currentLink = (route: StudioRoute): string | undefined => (route._tag === "Reviews" ? "reviews" : route._tag === "Usage" ? "usage" : route._tag === "Settings" ? "settings" : route._tag === "Artifacts" ? "artifacts" : route._tag === "Routines" ? "routines" : route._tag === "Workspace" ? undefined : "workspaces")

/** The places whose screens draw their large title at the top of what they scroll: all but a workspace and an open page. */
const scrollsTitle = (route: StudioRoute) => route._tag !== "Workspace" && !(route._tag === "Artifacts" && route.search.artifact !== undefined) && !(route._tag === "Routines" && route.search.routine !== undefined)

const StudioShell = Native.component({
	name: "StudioShell",
	props: Schema.Struct({ stack: RouterStack.Stack(StudioRoute) }),
	model: StudioModel,
	message: StudioMessage,
	reads: { theme: themeSource, locale: localeSource, layout: layoutSource },
	queries: { workspaces: { query: ListWorkspaces, args: () => ({}) }, routines: { query: GetRoutines, args: () => ({}) } },
}).make({
	init: ($) => ({ stack: $.props.stack, now: sampleNow, drawer: false, creating: null, opened: 0 }),
	update: {
		// a link from the drawer closes it as the screen changes
		Navigated: ($, { navigation }) => $.evolve({ stack: (stack) => RouterStack.follow(StudioRoute, stack, navigation), drawer: false }),
		Ticked: ($, { now }) => $.evolve({ now }),
		ChangedDrawer: ($, { open }) => $.evolve({ drawer: open }),
		PressedBack: ($) => $.run(Router.Back.make().pipe(Command.asNoop)),
		// a place from the tab bar or the drawer takes the screen's place, so it has no way back
		Opened: ($, { href }) => Option.match(StudioRoute.parse(href), { onNone: () => $.model, onSome: (route) => $.evolve({ drawer: false }).run(switchTab(StudioRoute, route).pipe(Command.asNoop)) }),
		// a workspace opens over the list, so Back leads home; any other place takes the screen
		OpenedLink: ($, { url }) => {
			const path = linkPath(url)
			const route = path === null ? Option.none() : StudioRoute.parse(path)
			return Option.match(route, {
				onNone: () => $.model,
				onSome: (to) => $.evolve({ drawer: false, creating: null }).run(to._tag === "Workspace" ? switchTab(StudioRoute, StudioRoute.Home()).pipe(Command.map(() => StudioMessage.LinkedWorkspace({ href: path! }))) : switchTab(StudioRoute, to).pipe(Command.asNoop)),
			})
		},
		LinkedWorkspace: ($, { href }) => Option.match(StudioRoute.parse(href), { onNone: () => $.model, onSome: (to) => $.run(push(to)) }),
		PressedNew: ($) => $.evolve({ creating: $.model.opened, opened: (n) => n + 1, drawer: false }),
		ClosedNew: ($) => $.evolve({ creating: null }),
		CreatedWorkspace: ($, { id }) => $.evolve({ creating: null }).run(push(workspaceRoute(id))),
	},
	subscriptions: ({ model }) => [
		RouterStack.subscription(StudioRoute, model.stack, (navigation) => StudioMessage.Navigated({ navigation })),
		clock((now) => StudioMessage.Ticked({ now })),
		// the link that launched the app, then each that opens it while it runs
		Subscription.make("studio-links", null, () => Stream.concat(
			Stream.fromEffect(Linking.initialURL.pipe(Effect.orElseSucceed(() => Option.none<string>()))).pipe(Stream.flatMap(Option.match({ onNone: () => Stream.empty, onSome: (url) => Stream.make(url) }))),
			Linking.urls,
		).pipe(Stream.map((url) => StudioMessage.OpenedLink({ url })))),
	],
	view: (h, model) => {
		const top = topOf(model.stack)
		const workspaces = AsyncResult.getOrElse(h.queries.workspaces, () => [])
		const waiting = workspaces.filter((w) => !w.archived && statusOf(w) === "waiting").length
		const asked = queueCounts(queueItemsOf(workspaces, me.name), me.name).review
		const link = (route: StudioRoute) => StudioRoute.print(route)
		const places: FrameSection = { items: [
			{ id: "workspaces", label: "Workspaces", href: link(StudioRoute.Home()), icon: "branch", ...(waiting > 0 ? { count: waiting } : {}) },
			{ id: "reviews", label: "Reviews", href: link(StudioRoute.Reviews()), icon: "review", ...(asked > 0 ? { count: asked } : {}) },
			{ id: "usage", label: "Usage", href: link(StudioRoute.Usage()), icon: "chart" },
			{ id: "artifacts", label: "Artifacts", href: link(StudioRoute.Artifacts({ search: {} })), icon: "doc" },
			{ id: "routines", label: "Routines", href: link(StudioRoute.Routines({ search: {} })), icon: "clock" },
			{ id: "settings", label: "Settings", href: link(StudioRoute.Settings()), icon: "settings" },
		] }
		const routines = AsyncResult.getOrElse(h.queries.routines, () => [])
		// a page or a routine is named in the bar by its own name
		const pageNamed = (key: string) => workspaces.flatMap((w) => (w.artifacts ?? []).filter((a) => `${w.id}/${a.name}` === key).map(artifactTitle))[0]
		const titleOf = (route: StudioRoute) => route._tag === "Workspace" ? workspaces.find((w) => w.id === route.params.id)?.title ?? "Workspace" : route._tag === "Reviews" ? "Reviews" : route._tag === "Usage" ? "Usage" : route._tag === "Settings" ? "Settings" : route._tag === "Artifacts" ? (route.search.artifact === undefined ? "Artifacts" : pageNamed(route.search.artifact) ?? "Page") : route._tag === "Routines" ? (route.search.routine === undefined ? "Routines" : routines.find((r) => r.id === route.search.routine)?.name ?? "Routine") : "Workspaces"
		const title = titleOf(top)
		// a page or a routine heads itself with its name: the bar's title waits until that is under the bar
		const t = themeOf(h)
		const headed = (entry: RouterStack.Entry<StudioRoute>): Page | undefined =>
			entry.route._tag === "Artifacts" && entry.route.search.artifact !== undefined ? headedPage(entry, titleOf(entry.route), pastPageTitle(t, t.space.xl))
				: entry.route._tag === "Routines" && entry.route.search.routine !== undefined ? headedPage(entry, titleOf(entry.route), pastPageTitle(t, t.space.lg))
					: undefined
		// a first screen draws its large title and scrolls it away
		const pageFor = (entry: RouterStack.Entry<StudioRoute>): Page | undefined =>
			headed(entry) ?? (entry.id === model.stack[0]?.id && scrollsTitle(entry.route) ? pageOf(entry, titleOf(entry.route), entry.route._tag === "Settings" ? "grouped" : undefined) : undefined)
		const topEntry = model.stack.at(-1)
		// on a phone a workspace's chat runs down to its composer, without the tabs under it
		const composing = !sidebarShows(layoutOf(h)) && top._tag === "Workspace"
		return Toaster(h, {
			children: (toasts) => h.view.style({ flex: 1 }).children(
				AppFrame(h, {
					overlay: toasts,
					app: { name: "Agent studio", mark: "A", href: link(StudioRoute.Home()) },
					sections: [places],
					// five fit a phone's tab bar: Usage stays in the drawer
					...(composing ? { bottomBar: true } : { tabBar: places.items.filter((item) => item.id !== "usage") }),
					current: currentLink(top),
					title,
					// a list's large title on a first screen; a page's or routine's own title on any
					page: model.stack.length === 1 ? pageFor(model.stack[0]!) : topEntry === undefined ? undefined : headed(topEntry),
					account: { name: me.name, meta: me.meta },
					navigate: (href) => StudioMessage.Opened({ href }),
					drawer: { open: model.drawer, onOpenChange: (open) => StudioMessage.ChangedDrawer({ open }) },
					...(model.stack.length > 1 ? { back: { onPress: StudioMessage.PressedBack() } } : {}),
					actions: Button(h, { label: "New workspace", iconOnly: true, emphasis: "ghost", icon: Icon(h, "plus", 20), onPress: StudioMessage.PressedNew(), testID: "new-workspace" }),
					main: Stack(h, {
						transition: screenTransition(h),
						entries: model.stack,
						// each screen can put its own buttons in the bar, such as a routine's Edit
						screen: (s, entry) => screenActions(s, { entry, top: entry.id === model.stack.at(-1)?.id, view: () => {
							const page = pageFor(entry)
							return StudioRoute.match(entry.route, {
								Home: () => WorkspaceList(s, { key: "list", props: { now: model.now, ...withPage(page) } }),
								Workspace: ({ params, search }) => WorkspaceScreen(s, { key: `workspace:${params.id}`, props: { id: params.id, now: model.now, ...(search.pane === undefined ? {} : { pane: search.pane }) } }),
								Reviews: () => ReviewsScreen(s, { key: "reviews", props: { now: model.now, ...withPage(page) } }),
								Usage: () => Usage(s, { key: "usage", props: withPage(page) }),
								Artifacts: ({ search }) => ArtifactsScreen(s, { key: `artifacts:${search.artifact ?? ""}`, props: { artifact: search.artifact ?? null, now: model.now, ...withPage(page) } }),
								Routines: ({ search }) => RoutinesScreen(s, { key: `routines:${search.routine ?? ""}`, props: { routine: search.routine ?? null, now: model.now, ...withPage(page) } }),
								Settings: () => Settings(s, { key: "settings", props: withPage(page) }),
								// a shared link opens on a computer; the phone shows the workspaces
								Shared: () => WorkspaceList(s, { key: "list", props: { now: model.now, ...withPage(page) } }),
								NotFound: () => WorkspaceList(s, { key: "list", props: { now: model.now, ...withPage(page) } }),
							})
						} }),
					}),
				}),
				model.creating !== null && NewWorkspace(h, {
					key: `new:${model.creating}`,
					props: {},
					onEmit: { Created: ({ id }) => StudioMessage.CreatedWorkspace({ id }), Closed: () => StudioMessage.ClosedNew() },
				}),
			),
		})
	},
})

const StudioNoDeps = Native.component({
	name: "AgentStudioNative",
	props: Schema.Struct({ stack: RouterStack.Stack(StudioRoute) }),
	model: Schema.Struct({}),
	message: Schema.Never,
}).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => ThemeProvider(h, { view: () => LayoutProvider(h, { view: () => StudioShell(h, { props: { stack: h.props.stack } }) }) }),
})

const services = Layer.mergeAll(
	SwitchTab.layer,
	ListWorkspaces.layer, ListRepos.layer, ListHostRepos.layer, ConnectRepo.layer, ListModels.layer, ListBranches.layer, ListIssues.layer, GetWorkspace.layer, GetRepoActions.layer, GetBudget.layer,
	ActOnWorkspace.layer, OpenPhoneChat.layer, CatchUpPhone.layer, PullRequestStatuses.layer, GetArrangement.layer, Arrange.layer, Organize.layer, MarkSeen.layer, StartWorkspace.layer, GetSettings.layer, SaveDefaultAgent.layer, ChangeAccess.layer, SetBudgetAlerts.layer, SetConnection.layer, RevokeGrant.layer, SaveActions.layer, GetCapabilities.layer,
	GetRoutines.layer, SaveRoutine.layer, ActOnRoutine.layer,
)

/** The root for a native entry: the stack comes from the Router the entry provides. */
export const AgentStudioNative = StudioNoDeps.pipe(Component.provide(services.pipe(Layer.provideMerge(WorkspacesLive))))
