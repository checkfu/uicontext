import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../agent/Agent.ts"
import { AgentConfirm } from "../../agent/AgentConfirm.ts"
import { AppShell } from "../../AppShell.ts"
import { type AppAccess, PermissionList } from "../../PermissionSheet.ts"
import { QueryView } from "../../QueryView.ts"
import { EmptyState } from "../../States.ts"
import { SkeletonList } from "../../Skeleton.ts"
import { iconStroke } from "../../IconStroke.ts"
import { Sheet } from "../../Sheet.ts"
import { sx } from "../../Sx.ts"
import { color, corner, font, space, weight } from "../../tokens.stylex.ts"
import { clock, sampleNow } from "../shared/clock.ts"
import { frame } from "../../AppFrame.ts"
import { followLinks } from "../shared/links.ts"
import { Sidebar } from "./components/Sidebar.ts"
import { AppAccess as AccessSchema, me } from "./domain/Work.ts"
import { HomePage } from "./pages/HomePage.ts"
import { ScheduledPage } from "./pages/scheduled/ScheduledPage.ts"
import { TaskPage } from "./pages/tasks/TaskPage.ts"
import { ReloadWork } from "./queries/ReloadWork.ts"
import { WatchOverview } from "./queries/WatchOverview.ts"
import { homeHref, WorkRoute } from "./routes.ts"
import { Work, WorkFixture, WorkLive } from "./services/Work.ts"
import { localeSource } from "../../Locale.ts"

// Work's root: the sidebar of tasks beside the page, and the permissions sheet. It holds the route,
// the clock and whether the sheet is open, and it owns the `Work` service's lifetime. On a phone the
// sidebar is a drawer over the page.
//
// `WorkApp` reads the route from the Router you provide (main.ts provides the browser's); `WorkTemplate`
// brings its own in-memory Router, for a docs page or another app.

export const WorkAppMessage = UiSchema.TaggedEnum({
	ChangedRoute: { route: WorkRoute },
	FollowedLink: { href: Schema.String },
	Ticked: { now: Schema.String },
	ClickedPermissions: {},
	RequestedClosePermissions: {},
	PickedAccess: { app: Schema.String, access: AccessSchema },
	SucceededSetAccess: { app: Schema.String },
	FailedSetAccess: { reason: Schema.String },
	/** an agent opens a task, the scheduled tasks, or a new task */
	RequestedOpen: { task: Schema.optional(Schema.String), page: Schema.optional(Schema.Literals(["home", "scheduled"])) },
	ClickedRetry: {},
})

export class SetAccess extends Command.Service<SetAccess>()("work/SetAccess", {
	args: { app: Schema.String, access: AccessSchema },
	success: WorkAppMessage,
}) {
	static readonly layer = this.toLayer(Work.useSync((work) => ({ app, access }) =>
		work.setAccess(app, access).pipe(Effect.match({ onSuccess: () => WorkAppMessage.SucceededSetAccess({ app }), onFailure: ({ reason }) => WorkAppMessage.FailedSetAccess({ reason }) }))))
}

const WorkAppProps = Schema.Struct({
	route: Schema.optional(WorkRoute),
	/** who is signed in, for the sidebar; the sample person when left out */
	account: Schema.optional(Schema.Struct({ name: Schema.String, meta: Schema.String })),
	/** the sample to start from, for a preview: the stress case or an empty workspace; read where the service is built */
	fixture: Schema.optional(Schema.Literals(["sample", "worst", "empty"])),
})
const WorkAppModel = Schema.Struct({
	route: WorkRoute,
	now: Schema.String,
	permissions: Schema.Boolean,
	/** what a change of access waits on, by app: shown at once, settled by the overview */
	access: Schema.Record(Schema.String, AccessSchema),
	notice: Schema.NullOr(Schema.String),
})
type WorkAppModel = typeof WorkAppModel.Type

const SIDEBAR = "work-sidebar"

const FollowLinks = followLinks("Work/FollowLinks", WorkRoute, (href) => WorkAppMessage.FollowedLink({ href }))
const push = (route: WorkRoute) => Router.push(WorkRoute, route).pipe(Command.asNoop)

const WorkAgent = Agent.contract({
	component: "Work",
	message: WorkAppMessage,
	id: () => "work",
	label: () => "Work",
	snapshot: {
		schema: Schema.Struct({ page: Schema.String, path: Schema.String }),
		from: (model: WorkAppModel) => ({ page: model.route._tag, path: WorkRoute.print(model.route) }),
	},
	actions: {
		RequestedOpen: { description: "Open a task by its id, or the home (new task) or scheduled page" },
		ClickedPermissions: { description: "Open the permissions: what the agent may do in each app" },
		PickedAccess: { description: "Set what the agent may do in an app: always, ask or never", consequential: true },
	},
})

/** Work's mark: a box with a check, for work handed over and done. */
const WorkMark = <M>(h: Html.H<M>) =>
	h.svg.attrs({ viewBox: "0 0 16 16", width: "14", height: "14", fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w180) })
		.children(h.path.attr("d", "M3 8.5 6.5 12 13 4.5"))

const styles = stylex.create({
	shell: { height: "100%", minHeight: 0 },
	brand: { display: "flex", alignItems: "center", gap: space.md, minWidth: 0, paddingInline: space.xs, color: color.fg, fontSize: font.base, fontWeight: weight.semibold, textDecoration: "none", borderRadius: corner.control },
	mark: { display: "grid", placeItems: "center", flexShrink: 0, width: 24, height: 24, borderRadius: corner.tag, color: color.panel, backgroundColor: color.agent, fontSize: font.xs },
	sheet: { display: "flex", flexDirection: "column", gap: space.lg },
	intro: { margin: 0, color: color.muted, fontSize: font.sm, lineHeight: 1.5 },
	notice: { margin: 0, color: color.danger, fontSize: font.sm },
	page: { display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0, height: "100%", backgroundColor: color.panel },
})

export const WorkAppNoDeps = Html.component({
	name: "Work",
	props: WorkAppProps,
	model: WorkAppModel,
	message: WorkAppMessage,
	reads: { locale: localeSource },
	queries: { overview: { query: WatchOverview, args: () => ({}) } },
	restore: (model) => ({ ...model, permissions: false, notice: null, access: {} }),
}).make({
	init: ($) => ({ route: $.props.route ?? WorkRoute.Home(), now: sampleNow, permissions: false, access: {}, notice: null }),
	subscriptions: ($) => [
		Router.subscription(WorkRoute, $.model.route, (route) => WorkAppMessage.ChangedRoute({ route })),
		clock((now) => WorkAppMessage.Ticked({ now })),
		WorkAgent($),
	],
	update: {
		ChangedRoute: ($, { route }) => $.evolve({ route }),
		FollowedLink: ($, { href }) => Option.match(WorkRoute.parse(href), { onNone: () => $.model, onSome: (route) => $.run(push(route)) }),
		Ticked: ($, { now }) => $.evolve({ now }),
		ClickedPermissions: ($) => $.evolve({ permissions: true, notice: null }),
		RequestedClosePermissions: ($) => $.evolve({ permissions: false }),
		PickedAccess: ($, { app, access }) => $.evolve({ access: (all) => ({ ...all, [app]: access }), notice: null }).run(SetAccess.make({ app, access })),
		// the overview has the new access now; the one shown at once can go
		SucceededSetAccess: ($, { app }) => $.evolve({ access: (all) => Object.fromEntries(Object.entries(all).filter(([id]) => id !== app)) }),
		FailedSetAccess: ($, { reason }) => $.evolve({ access: {}, notice: reason }),
		ClickedRetry: ($) => $.run(ReloadWork.make()),
		RequestedOpen: ($, { task, page }) => $.run(push(task !== undefined ? WorkRoute.Task({ params: { task } }) : page === "scheduled" ? WorkRoute.Scheduled() : WorkRoute.Home())),
	},
	view: (h, model) => {
		const { route, now } = model
		const result = h.queries.overview
		const overview = AsyncResult.isSuccess(result) ? result.value : undefined
		const account = h.props.account ?? { name: me.name, meta: "Brightwell" }
		// a change shows at once; the overview settles it
		const apps = (overview?.apps ?? []).map((a) => {
			const asked = model.access[a.id]
			return asked === undefined ? a : { ...a, access: asked as AppAccess }
		})
		const task = route._tag === "Task" ? overview?.tasks.find((t) => t.id === route.params.task) : undefined
		const main = () => {
			if (overview === undefined) {
				return h.div.attrs(sx(styles.page)).children(QueryView(h, result, {
					label: "Loading",
					loading: () => SkeletonList(h, { label: "Loading", shape: "rows", count: 6 }),
					copy: { Unreachable: "Couldn’t load your tasks." },
					retry: WorkAppMessage.ClickedRetry(),
					ready: () => null,
				}))
			}
			switch (route._tag) {
				case "Home": return HomePage(h, { key: "home", props: { apps, plugins: overview.plugins, sidebarId: SIDEBAR } })
				case "Scheduled": return ScheduledPage(h, { key: "scheduled", props: { scheduled: overview.scheduled, now, sidebarId: SIDEBAR } })
				case "Task": return task === undefined
					? h.div.attrs(sx(styles.page)).children(EmptyState(h, { headingLevel: 2, title: "This task doesn't exist", hint: "It may have been deleted, or the link is mistyped.", actions: [h.a.attrs({ href: homeHref() }).children("Start a task")] }))
					: TaskPage(h, { key: task.id, props: { task, apps, now, sidebarId: SIDEBAR } })
				case "NotFound": return h.div.attrs(sx(styles.page)).children(EmptyState(h, { headingLevel: 2, title: "Page not found", hint: "This link doesn't match any page.", actions: [h.a.attrs({ href: homeHref() }).children("Start a task")] }))
			}
		}
		return h.div.attrs(sx(frame.root, styles.shell)).onMount(FollowLinks()).children(
			AppShell(h, {
				props: { label: "Tasks", agentId: "work-shell", sidebarWidth: 272, headerToggle: true, sidebarId: SIDEBAR },
				onEmit: () => undefined,
				slots: {
					sidebarHeader: h.a.attrs({ href: homeHref(), ...sx(styles.brand) }).children(
						h.span.attrs({ "aria-hidden": "true", ...sx(styles.mark) }).children(WorkMark(h)),
						"Work",
					),
					sidebar: Sidebar(h, {
						overview, now, account,
						current: { page: route._tag === "Home" ? "home" : route._tag === "Scheduled" ? "scheduled" : route._tag === "Task" ? "task" : "other", task: task?.id },
						onPermissions: WorkAppMessage.ClickedPermissions(),
					}),
					main: main(),
				},
			}),
			Sheet(h, {
				key: "permissions",
				open: model.permissions,
				size: "md",
				title: "Permissions",
				description: "What Work may do in each of your apps.",
				onOpenChange: () => WorkAppMessage.RequestedClosePermissions(),
				children: [h.div.attrs(sx(styles.sheet)).children(
					h.p.attrs(sx(styles.intro)).children("Ask first stops a task to ask before it opens the app. You can allow it for that task, or set it here for good."),
					model.notice !== null && h.p.attrs({ role: "alert", ...sx(styles.notice) }).children(model.notice),
					PermissionList(h, {
						apps: apps.map((a) => ({ id: a.id, name: a.name, mark: a.mark, description: a.description, access: a.access, ...(a.connected ? {} : { disconnected: true }) })),
						onChange: (app, access) => WorkAppMessage.PickedAccess({ app, access }),
					}),
				)],
			}),
			AgentConfirm(h, {}),
		)
	},
})

/** The root for a browser entry: the route comes from the Router the entry provides. */
export const WorkApp = WorkAppNoDeps.pipe(
	Component.provide(Layer.mergeAll(WatchOverview.layer, SetAccess.layer).pipe(Layer.provideMerge(WorkLive))),
)

/** The whole app on its own in-memory Router, starting at `route` (a new task by default), from the `fixture` sample. */
export const WorkTemplate = WorkApp.pipe(Component.provide((props: { readonly route?: WorkRoute | undefined; readonly fixture?: "sample" | "worst" | "empty" | undefined }) =>
	props.fixture === undefined
		? Router.memory({ routes: WorkRoute, url: WorkRoute.print(props.route ?? WorkRoute.Home()) })
		: Layer.mergeAll(Router.memory({ routes: WorkRoute, url: WorkRoute.print(props.route ?? WorkRoute.Home()) }), Layer.succeed(WorkFixture, props.fixture))))
