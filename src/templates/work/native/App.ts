import { Stack } from "@effect/ui-native/kit/Stack"
import * as Native from "@effect/ui-native/Native"
import { Command, Component, Router, RouterStack, UiSchema } from "effect/ui"
import { Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { AppFrame, type FrameLink, type FrameSection } from "../../../native/AppFrame.ts"
import { EmptyState } from "../../../native/EmptyState.ts"
import { type Page, pageOf, withPage } from "../../../native/LargeTitle.ts"
import { PermissionList } from "../../../native/PermissionSheet.ts"
import { Sheet } from "../../../native/Sheet.ts"
import { LayoutProvider, screenTransition } from "../../../native/Layout.ts"
import { ThemeProvider, themed, themeOf, themeSource } from "../../../native/Theme.ts"
import { Toaster } from "../../../native/Toast.ts"
import { localeSource } from "../../../locale/key.ts"
import { pushTo, topOf } from "../../../layout/stack.ts"
import { clock, sampleNow } from "../../shared/clock.ts"
import { AppAccess, me, type Task, type TaskState } from "../domain/Work.ts"
import { WatchOverview } from "../queries/WatchOverview.ts"
import { WatchTask } from "../queries/WatchTask.ts"
import { WorkRoute } from "../routes.ts"
import { WorkLive } from "../services/Work.ts"
import { HomeScreen } from "./screens/Home.ts"
import { ScheduledScreen } from "./screens/Scheduled.ts"
import { TaskScreen } from "./screens/Task.ts"
import { AnswerAsk, CreateSchedule, DeleteSchedule, GrantApps, MarkTaskRead, PauseSchedule, RunSchedule, SendFollowUp, SetAccess, StartTask, StopTask } from "../writes.ts"

// Work on a phone: a stack of screens over the same routes, queries and service as the browser's.
// Tasks is the bottom screen, with the composer that starts one; a task pushes over it. The tab bar
// holds Tasks and Scheduled, and the drawer your tasks by what they need from you, under Permissions:
// a sheet of what Work may do in each of your apps.

/** what the screens need, together */
// the screens toast from inside the Toaster this app draws around them
type Screens = WatchOverview | WatchTask | StartTask | SendFollowUp | AnswerAsk | GrantApps | StopTask | MarkTaskRead | PauseSchedule | DeleteSchedule | RunSchedule | CreateSchedule | Router.Services | Component.Shared<"ToastProvider">

const WorkMessage = UiSchema.TaggedEnum({
	Navigated: { navigation: RouterStack.Navigation(WorkRoute) },
	Ticked: { now: Schema.String },
	ChangedDrawer: { open: Schema.Boolean },
	PressedBack: {},
	Opened: { href: Schema.String },
	ChangedPermissions: { open: Schema.Boolean },
	PickedAccess: { app: Schema.String, access: AppAccess },
	SucceededSetAccess: { app: Schema.String },
	FailedSetAccess: { reason: Schema.String },
})

const WorkModel = Schema.Struct({
	stack: RouterStack.Stack(WorkRoute),
	now: Schema.String,
	drawer: Schema.Boolean,
	permissions: Schema.Boolean,
	/** a change of access shows at once, by app, until the overview has it */
	access: Schema.Record(Schema.String, AppAccess),
	notice: Schema.NullOr(Schema.String),
})

const styles = themed((t) => ({
	sheet: { gap: t.space.md },
	intro: { ...t.type.body, color: t.color.muted },
	notice: { ...t.type.meta, color: t.color.danger },
} as const))

const push = pushTo(WorkRoute)

/** The drawer's Permissions link: it opens the sheet, not a screen. */
const PERMISSIONS = "#permissions"

const link = (route: WorkRoute) => WorkRoute.print(route)


/** The bar's title for a route; a task is named by its title. */
const titleOf = (route: WorkRoute, tasks: ReadonlyArray<Task>): string =>
	route._tag === "Task" ? tasks.find((t) => t.id === route.params.task)?.title ?? "Task" : route._tag === "Scheduled" ? "Scheduled" : "Work"

/** The places whose screens draw their large title at the top of their scroll. */
const scrollsTitle = (route: WorkRoute) => route._tag === "Home" || route._tag === "Scheduled"

const currentLink = (route: WorkRoute): string | undefined =>
	route._tag === "Home" ? "home" : route._tag === "Scheduled" ? "scheduled" : route._tag === "Task" ? `task:${route.params.task}` : undefined

const WorkShell = Native.component({
	name: "WorkShell",
	props: Schema.Struct({ stack: RouterStack.Stack(WorkRoute) }),
	model: WorkModel,
	message: WorkMessage,
	reads: { theme: themeSource, locale: localeSource },
	queries: { overview: { query: WatchOverview, args: () => ({}) } },
}).make({
	init: ($) => ({ stack: $.props.stack, now: sampleNow, drawer: false, permissions: false, access: {}, notice: null }),
	update: {
		// a link from the drawer closes it as the screen changes
		Navigated: ($, { navigation }) => $.evolve({ stack: (stack) => RouterStack.follow(WorkRoute, stack, navigation), drawer: false }),
		Ticked: ($, { now }) => $.evolve({ now }),
		ChangedDrawer: ($, { open }) => $.evolve({ drawer: open }),
		PressedBack: ($) => $.run(Router.Back.make().pipe(Command.asNoop)),
		Opened: ($, { href }) => href === PERMISSIONS ? $.evolve({ permissions: true, drawer: false, notice: null }) : Option.match(WorkRoute.parse(href), {
			onNone: () => $.model,
			onSome: (route) => $.evolve({ drawer: false }).run(push(route)),
		}),
		ChangedPermissions: ($, { open }) => $.evolve({ permissions: open, drawer: false, notice: null }),
		PickedAccess: ($, { app, access }) =>
			$.evolve({ access: (all) => ({ ...all, [app]: access }), notice: null }).run(SetAccess.make({ app, access }).pipe(Command.match({
				onSuccess: () => WorkMessage.SucceededSetAccess({ app }),
				onFailure: ({ reason }) => WorkMessage.FailedSetAccess({ reason }),
			}))),
		// the overview has the new access now; the one shown at once can go
		SucceededSetAccess: ($, { app }) => $.evolve({ access: (all) => Object.fromEntries(Object.entries(all).filter(([id]) => id !== app)) }),
		FailedSetAccess: ($, { reason }) => $.evolve({ access: {}, notice: reason }),
	},
	subscriptions: ({ model }) => [
		RouterStack.subscription(WorkRoute, model.stack, (navigation) => WorkMessage.Navigated({ navigation })),
		clock((now) => WorkMessage.Ticked({ now })),
	],
	view: (h, model) => {
		const theme = themeOf(h)
		const top = topOf(model.stack)
		const overview = AsyncResult.isSuccess(h.queries.overview) ? h.queries.overview.value : undefined
		const tasks = overview?.tasks ?? []
		const dot: Record<TaskState, string> = { planning: theme.color.info, working: theme.color.info, waiting: theme.color.warning, done: theme.color.success, stopped: theme.color.faint }
		const active = (overview?.scheduled ?? []).filter((t) => !t.paused).length
		const waiting = tasks.filter((t) => t.state === "waiting").length
		const places: ReadonlyArray<FrameLink> = [
			{ id: "home", label: "Tasks", href: link(WorkRoute.Home()), icon: "check", ...(waiting > 0 ? { count: waiting } : {}) },
			{ id: "scheduled", label: "Scheduled", href: link(WorkRoute.Scheduled()), icon: "clock", ...(active > 0 ? { count: active } : {}) },
		]
		const group = (label: string, list: ReadonlyArray<Task>): FrameSection => ({
			label,
			items: list.map((t) => ({ id: `task:${t.id}`, label: t.title, href: link(WorkRoute.Task({ params: { task: t.id } })), dot: dot[t.state] })),
		})
		const permissionsLink: FrameLink = { id: "permissions", label: "Permissions", href: PERMISSIONS, icon: "key" }
		const sections: ReadonlyArray<FrameSection> = [
			{ items: [...places, permissionsLink] },
			group("Needs you", tasks.filter((t) => t.state === "waiting")),
			group("In progress", tasks.filter((t) => t.state === "working" || t.state === "planning")),
			group("Recent", tasks.filter((t) => t.state === "done" || t.state === "stopped")),
		].filter((s) => s.items.length > 0)
		const title = titleOf(top, tasks)
		// the first screen draws its large title and scrolls it away
		const pageFor = (entry: RouterStack.Entry<WorkRoute>): Page | undefined =>
			entry.id === model.stack[0]?.id && scrollsTitle(entry.route) ? pageOf(entry, titleOf(entry.route, tasks)) : undefined
		const first = model.stack.length === 1 ? model.stack[0] : undefined
		const st = styles(theme)
		const apps = (overview?.apps ?? []).map((a) => ({ ...a, access: model.access[a.id] ?? a.access }))
		const permissions = Sheet(h, {
			key: "permissions",
			open: model.permissions,
			size: "lg",
			title: "Permissions",
			description: "What Work may do in each of your apps.",
			onOpenChange: (open) => WorkMessage.ChangedPermissions({ open }),
			children: h.view.style(st.sheet).children(
				h.text.style(st.intro).children("Ask first stops a task to ask before it opens the app. You can allow it for that task, or set it here for good."),
				model.notice === null ? null : h.text.style(st.notice).prop("role", "alert").children(model.notice),
				PermissionList(h, {
					apps: apps.map((a) => ({ id: a.id, name: a.name, mark: a.mark, description: a.description, access: a.access, ...(a.connected ? {} : { disconnected: true }) })),
					onChange: (app, access) => WorkMessage.PickedAccess({ app, access }),
				}),
			),
		})
		return Toaster(h, {
			children: (toasts) => [AppFrame(h, {
				overlay: toasts,
				app: { name: "Work", mark: "W", href: link(WorkRoute.Home()) },
				sections,
				tabBar: places,
				current: currentLink(top),
				title,
				page: first === undefined ? undefined : pageFor(first),
				account: { name: me.name, meta: "Brightwell" },
				navigate: (href) => WorkMessage.Opened({ href }),
				drawer: { open: model.drawer, onOpenChange: (open) => WorkMessage.ChangedDrawer({ open }) },
				...(model.stack.length > 1 ? { back: { onPress: WorkMessage.PressedBack() } } : {}),
				main: Stack(h, {
					transition: screenTransition(h),
					entries: model.stack,
					screen: (s, entry): Native.NoTextInput<never, Screens> =>
						WorkRoute.match(entry.route, {
							Home: () => HomeScreen(s, { key: "home", props: { now: model.now, ...withPage(pageFor(entry)) } }),
							Task: ({ params }) => TaskScreen(s, { key: `task:${params.task}`, props: { task: params.task, now: model.now } }),
							Scheduled: () => ScheduledScreen(s, { key: "scheduled", props: { now: model.now, ...withPage(pageFor(entry)) } }),
							NotFound: () => EmptyState(s, { title: "Page not found", hint: "This link doesn't match any page." }),
						}),
				}),
			}), permissions],
		})
	},
})

const WorkNoDeps = Native.component({
	name: "WorkNative",
	props: Schema.Struct({ stack: RouterStack.Stack(WorkRoute) }),
	model: Schema.Struct({}),
	message: Schema.Never,
}).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => ThemeProvider(h, { view: () => LayoutProvider(h, { view: () => WorkShell(h, { props: { stack: h.props.stack } }) }) }),
})

const services = Layer.mergeAll(
	WatchOverview.layer, WatchTask.layer, StartTask.layer, SendFollowUp.layer, AnswerAsk.layer, GrantApps.layer, SetAccess.layer,
	StopTask.layer, MarkTaskRead.layer, PauseSchedule.layer, DeleteSchedule.layer, RunSchedule.layer, CreateSchedule.layer,
)

/** The root for a native entry: the stack comes from the Router the entry provides. */
export const WorkNative = WorkNoDeps.pipe(Component.provide(services.pipe(Layer.provideMerge(WorkLive))))
