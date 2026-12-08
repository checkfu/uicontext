import { Stack } from "@effect/ui-native/kit/Stack"
import * as Native from "@effect/ui-native/Native"
import { Command, Component, Router, RouterStack, UiSchema } from "effect/ui"
import { Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { AppFrame, type FrameLink, type FrameSection } from "../../../native/AppFrame.ts"
import { EmptyState } from "../../../native/EmptyState.ts"
import { LayoutProvider, screenTransition } from "../../../native/Layout.ts"
import { ThemeProvider, themeOf, themeSource } from "../../../native/Theme.ts"
import { Toaster } from "../../../native/Toast.ts"
import { localeSource } from "../../../locale/key.ts"
import { pushTo, topOf } from "../../../layout/stack.ts"
import { clock, sampleNow } from "../../shared/clock.ts"
import { me, type Task, type TaskState } from "../domain/Work.ts"
import { WatchOverview } from "../queries/WatchOverview.ts"
import { WatchTask } from "../queries/WatchTask.ts"
import { WorkRoute } from "../routes.ts"
import { WorkLive } from "../services/Work.ts"
import { HomeScreen } from "./screens/Home.ts"
import { ScheduledScreen } from "./screens/Scheduled.ts"
import { TaskScreen } from "./screens/Task.ts"
import { AnswerAsk, CreateSchedule, DeleteSchedule, GrantApps, MarkTaskRead, PauseSchedule, RunSchedule, SendFollowUp, StartTask, StopTask } from "../writes.ts"

// Work on a phone: a stack of screens over the same routes, queries and service as the browser's.
// Tasks is the bottom screen, with the composer that starts one; a task pushes over it. The tab bar
// holds Tasks and Scheduled, and the drawer your tasks by what they need from you.

/** what the screens need, together */
// the screens toast from inside the Toaster this app draws around them
type Screens = WatchOverview | WatchTask | StartTask | SendFollowUp | AnswerAsk | GrantApps | StopTask | MarkTaskRead | PauseSchedule | DeleteSchedule | RunSchedule | CreateSchedule | Router.Services | Component.Shared<"ToastProvider">

const WorkMessage = UiSchema.TaggedEnum({
	Navigated: { navigation: RouterStack.Navigation(WorkRoute) },
	Ticked: { now: Schema.String },
	ChangedDrawer: { open: Schema.Boolean },
	PressedBack: {},
	Opened: { href: Schema.String },
})

const WorkModel = Schema.Struct({ stack: RouterStack.Stack(WorkRoute), now: Schema.String, drawer: Schema.Boolean })

const push = pushTo(WorkRoute)

const link = (route: WorkRoute) => WorkRoute.print(route)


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
	init: ($) => ({ stack: $.props.stack, now: sampleNow, drawer: false }),
	update: {
		// a link from the drawer closes it as the screen changes
		Navigated: ($, { navigation }) => $.evolve({ stack: (stack) => RouterStack.follow(WorkRoute, stack, navigation), drawer: false }),
		Ticked: ($, { now }) => $.evolve({ now }),
		ChangedDrawer: ($, { open }) => $.evolve({ drawer: open }),
		PressedBack: ($) => $.run(Router.Back.make().pipe(Command.asNoop)),
		Opened: ($, { href }) => Option.match(WorkRoute.parse(href), {
			onNone: () => $.model,
			onSome: (route) => $.evolve({ drawer: false }).run(push(route)),
		}),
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
		const sections: ReadonlyArray<FrameSection> = [
			{ items: places },
			group("Needs you", tasks.filter((t) => t.state === "waiting")),
			group("In progress", tasks.filter((t) => t.state === "working" || t.state === "planning")),
			group("Recent", tasks.filter((t) => t.state === "done" || t.state === "stopped")),
		].filter((s) => s.items.length > 0)
		const title = top._tag === "Task" ? tasks.find((t) => t.id === top.params.task)?.title ?? "Task" : top._tag === "Scheduled" ? "Scheduled" : "Work"
		return Toaster(h, {
			children: AppFrame(h, {
				app: { name: "Work", mark: "W", href: link(WorkRoute.Home()) },
				sections,
				tabBar: places,
				current: currentLink(top),
				title,
				account: { name: me.name, meta: "Brightwell" },
				navigate: (href) => WorkMessage.Opened({ href }),
				drawer: { open: model.drawer, onOpenChange: (open) => WorkMessage.ChangedDrawer({ open }) },
				...(model.stack.length > 1 ? { back: { onPress: WorkMessage.PressedBack() } } : {}),
				main: Stack(h, {
					transition: screenTransition(h),
					entries: model.stack,
					screen: (s, { route }): Native.NoTextInput<never, Screens> =>
						WorkRoute.match(route, {
							Home: () => HomeScreen(s, { key: "home", props: { now: model.now } }),
							Task: ({ params }) => TaskScreen(s, { key: `task:${params.task}`, props: { task: params.task, now: model.now } }),
							Scheduled: () => ScheduledScreen(s, { key: "scheduled", props: { now: model.now } }),
							NotFound: () => EmptyState(s, { title: "Page not found", hint: "This link doesn't match any page." }),
						}),
				}),
			}),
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
	WatchOverview.layer, WatchTask.layer, StartTask.layer, SendFollowUp.layer, AnswerAsk.layer, GrantApps.layer,
	StopTask.layer, MarkTaskRead.layer, PauseSchedule.layer, DeleteSchedule.layer, RunSchedule.layer, CreateSchedule.layer,
)

/** The root for a native entry: the stack comes from the Router the entry provides. */
export const WorkNative = WorkNoDeps.pipe(Component.provide(services.pipe(Layer.provideMerge(WorkLive))))
