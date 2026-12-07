import { Stack } from "@effect/ui-native/kit/Stack"
import * as Native from "@effect/ui-native/Native"
import { Command, Component, Router, RouterStack, UiSchema } from "effect/ui"
import { Layer, Option, Schema } from "effect"
import { addDays, DateRange, formatRange } from "../../../dates/DateMath.ts"
import { localeSource } from "../../../locale/key.ts"
import { AppFrame, type FrameSection } from "../../../native/AppFrame.ts"
import { Toaster } from "../../../native/Toast.ts"
import { Chip, ChipList } from "../../../native/Chip.ts"
import { LayoutProvider, layoutSource, type ServicesOf, pageWidth, screenTransition } from "../../../native/Layout.ts"
import { SegmentedControl } from "../../../native/SegmentedControl.ts"
import { ThemeProvider, themed, themeOf, themeSource } from "../../../native/Theme.ts"
import { pushTo, topOf } from "../../../layout/stack.ts"
import { clock, sampleNow } from "../../shared/clock.ts"
import { localDate } from "../components/format.ts"
import { Dimension, dimensionLabel, me, project, Segment } from "../domain/Analytics.ts"
import { GetEvent } from "../queries/GetEvent.ts"
import { GetFunnels } from "../queries/GetFunnels.ts"
import { GetOverview } from "../queries/GetOverview.ts"
import { GetUser } from "../queries/GetUser.ts"
import { ListEvents } from "../queries/ListEvents.ts"
import { ListUsers } from "../queries/ListUsers.ts"
import { GetWorkspace } from "../queries/GetWorkspace.ts"
import { AnalyticsRoute } from "../routes.ts"
import { AnalyticsLive } from "../services/Analytics.ts"
import { narrowing, ReportKey, ReportMessage, reportSource, ReportValue } from "./report.ts"
import { EventScreen, EventsScreen } from "./screens/Events.ts"
import { FunnelsScreen } from "./screens/Funnels.ts"
import { OverviewScreen } from "./screens/Overview.ts"
import { SettingsScreen } from "./screens/Settings.ts"
import { UserScreen, UsersScreen } from "./screens/Users.ts"
import { ChangeWorkspace } from "../writes.ts"

// The analytics app on a phone: Overview, Funnels, Users and Events in the tab bar, a person or an
// event pushed over its list, over the same routes, queries and service as the browser's. The shell
// keeps what every report is narrowed to (the last 7, 30 or 90 days, or one day picked on a chart,
// and the segment), so moving between reports keeps it.

const presets = [7, 30, 90] as const

const AnalyticsMessage = UiSchema.TaggedEnum({
	Navigated: { navigation: RouterStack.Navigation(AnalyticsRoute) },
	ChangedDrawer: { open: Schema.Boolean },
	PressedBack: {},
	Opened: { href: Schema.String },
	PressedPeriod: { days: Schema.String },
	PressedRemoveFilter: { dimension: Dimension },
})

const AnalyticsModel = Schema.Struct({
	stack: RouterStack.Stack(AnalyticsRoute),
	drawer: Schema.Boolean,
})

const ReportsMessage = UiSchema.TaggedEnum({
	...narrowing,
	Ticked: { now: Schema.String },
})

const ReportsModel = Schema.Struct({
	now: Schema.String,
	/** the last this many days, today included */
	days: Schema.Number,
	/** one day picked on a chart, in place of the period */
	day: Schema.NullOr(Schema.String),
	segment: Segment,
})

const push = pushTo(AnalyticsRoute)

/** The period a report reads: the day picked, else the last `days` days to today. */
export const periodOf = (days: number, day: string | null, now: string): DateRange => {
	const today = localDate(now)
	return day === null ? { start: addDays(today, -(days - 1)), end: today } : { start: day, end: day }
}

const currentLink = (route: AnalyticsRoute): string | undefined => {
	switch (route._tag) {
		case "Overview": return "overview"
		case "Funnels": return "funnels"
		case "Users": case "User": return "users"
		case "Events": case "Event": return "events"
		default: return undefined
	}
}

const titleOf = (route: AnalyticsRoute): string => {
	switch (route._tag) {
		case "Funnels": return "Funnels"
		case "Users": return "Users"
		case "User": return "Person"
		case "Events": return "Events"
		case "Event": return route.params.name
		case "Settings": case "SettingsTab": return "Settings"
		default: return "Overview"
	}
}

const styles = themed((t) => ({
	main: { flex: 1 },
	bar: { gap: t.space.sm, paddingHorizontal: t.space.xl, paddingVertical: t.space.sm, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
} as const))

/** What the reports read, from the owner's model. */
const reportOf = (model: typeof ReportsModel.Type, width: number): ReportValue => ({
	days: model.days,
	day: model.day,
	range: periodOf(model.days, model.day, model.now),
	compare: model.day === null,
	segment: model.segment,
	now: model.now,
	// a phone is never narrower than this
	width: Math.max(320, width),
})

const screen = (s: Native.H<never>, route: AnalyticsRoute) =>
	AnalyticsRoute.match(route, {
		Overview: () => OverviewScreen(s, { key: "overview", props: {} }),
		Funnels: () => FunnelsScreen(s, { key: "funnels", props: {} }),
		Users: () => UsersScreen(s, { key: "users", props: {} }),
		User: ({ params }) => UserScreen(s, { key: `user:${params.id}`, props: { id: params.id } }),
		Events: () => EventsScreen(s, { key: "events", props: {} }),
		Event: ({ params }) => EventScreen(s, { key: `event:${params.name}`, props: { name: params.name } }),
		// settings stay in the browser: a phone reads the reports
		Settings: () => SettingsScreen(s, { key: "settings", props: { tab: null } }),
		SettingsTab: ({ params }) => SettingsScreen(s, { key: "settings", props: { tab: params.tab } }),
		NotFound: () => OverviewScreen(s, { key: "overview", props: {} }),
	})

type ScreenServices = ServicesOf<ReturnType<typeof screen>>

// Keeps the period, the segment, the time and the page's width for every screen below it.
const ReportsOwner = Native.component({
	name: "AnalyticsReports",
	/** the page's width in points: the window's, less a sidebar beside it */
	props: Schema.Struct({ width: Schema.Number }),
	model: ReportsModel,
	message: ReportsMessage,
	shares: { key: ReportKey, value: ({ props, model }) => reportOf(model, props.width), schema: ReportValue, receives: ["PickedPeriod", "DrilledToDay", "DrilledToValue", "RemovedFilter"] },
}).make({
	init: () => ({ now: sampleNow, days: 30, day: null, segment: [] }),
	update: {
		Ticked: ($, { now }) => $.evolve({ now }),
		PickedPeriod: ($, { days }) => $.evolve({ days: Number(days), day: null }),
		DrilledToDay: ($, { date }) => $.evolve({ day: date }),
		DrilledToValue: ($, { dimension, value }) => $.evolve({ segment: (s) => [...s.filter((f) => f.dimension !== dimension), { dimension, values: [value] }] }),
		RemovedFilter: ($, { dimension }) => $.evolve({ segment: (s) => s.filter((f) => f.dimension !== dimension) }),
	},
	subscriptions: () => [
		clock((now) => ReportsMessage.Ticked({ now })),
	],
	parts: (p, model) => reportOf(model, p.props.width),
})

const AnalyticsShell = Native.component({
	name: "AnalyticsShell",
	props: Schema.Struct({ stack: RouterStack.Stack(AnalyticsRoute) }),
	model: AnalyticsModel,
	message: AnalyticsMessage,
	reads: { theme: themeSource, locale: localeSource, report: reportSource, layout: layoutSource },
}).make({
	init: ($) => ({ stack: $.props.stack, drawer: false }),
	update: {
		Navigated: ($, { navigation }) => $.evolve({ stack: (stack) => RouterStack.follow(AnalyticsRoute, stack, navigation), drawer: false }),
		ChangedDrawer: ($, { open }) => $.evolve({ drawer: open }),
		PressedBack: ($) => $.run(Router.Back.make().pipe(Command.asNoop)),
		Opened: ($, { href }) => Option.match(AnalyticsRoute.parse(href), { onNone: () => $.model, onSome: (route) => $.evolve({ drawer: false }).run(push(route)) }),
		PressedPeriod: ($, { days }) => $.send(ReportKey, ReportMessage.PickedPeriod({ days })),
		PressedRemoveFilter: ($, { dimension }) => $.send(ReportKey, ReportMessage.RemovedFilter({ dimension })),
	},
	subscriptions: ({ model }) => [
		RouterStack.subscription(AnalyticsRoute, model.stack, (navigation) => AnalyticsMessage.Navigated({ navigation })),
	],
	view: (h, model) => {
		const s = styles(themeOf(h))
		const top = topOf(model.stack)
		const link = (route: AnalyticsRoute) => AnalyticsRoute.print(route)
		const places: FrameSection = { items: [
			{ id: "overview", label: "Overview", href: link(AnalyticsRoute.Overview()), icon: "chart" },
			{ id: "funnels", label: "Funnels", href: link(AnalyticsRoute.Funnels()), icon: "funnel" },
			{ id: "users", label: "Users", href: link(AnalyticsRoute.Users()), icon: "people" },
			{ id: "events", label: "Events", href: link(AnalyticsRoute.Events()), icon: "activity" },
		] }
		const report = h.reads.report
		const { range } = report
		// the period and the segment, over every report but a person's page and the settings
		const narrowed = report.day !== null || report.segment.length > 0
		const bar = top._tag === "User" || top._tag === "Settings" || top._tag === "SettingsTab"
			? null
			: h.view.style(s.bar).children(
				SegmentedControl(h, {
					label: "Period",
					size: "sm",
					fullWidth: true,
					value: report.day === null ? String(report.days) : null,
					options: presets.map((d) => ({ value: String(d), label: `${d} days` })),
					onChange: (days) => AnalyticsMessage.PressedPeriod({ days }),
					testID: "period",
				}),
				narrowed
					? ChipList(h, { label: "Narrowed to" }, [
						...(report.day === null ? [] : [Chip(h, { label: formatRange(range), onRemove: AnalyticsMessage.PressedPeriod({ days: String(report.days) }), removeLabel: "Back to the period" })]),
						...report.segment.map((f) => Chip(h, { label: `${dimensionLabel(f.dimension)}: ${f.values.join(", ")}`, onRemove: AnalyticsMessage.PressedRemoveFilter({ dimension: f.dimension }) })),
					])
					: null,
			)
		return Toaster(h, { children: h.view.style({ flex: 1 }).children(AppFrame(h, {
			app: { name: project.name, mark: "L", href: link(AnalyticsRoute.Overview()) },
			sections: [places],
			tabBar: places.items,
			current: currentLink(top),
			title: titleOf(top),
			account: { name: me.name, meta: me.meta },
			navigate: (href) => AnalyticsMessage.Opened({ href }),
			drawer: { open: model.drawer, onOpenChange: (open) => AnalyticsMessage.ChangedDrawer({ open }) },
			...(model.stack.length > 1 ? { back: { onPress: AnalyticsMessage.PressedBack() } } : {}),
			main: h.view.style(s.main).children(
				bar,
				Stack(h, {
					transition: screenTransition(h),
					entries: model.stack,
					screen: (st, { route }): Native.NoTextInput<never, ScreenServices> => screen(st, route),
				}),
			),
		})) })
	},
})

const AnalyticsNoDeps = Native.component({
	name: "AnalyticsNative",
	props: Schema.Struct({ stack: RouterStack.Stack(AnalyticsRoute) }),
	model: Schema.Struct({}),
	message: Schema.Never,
}).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) =>
		ThemeProvider(h, {
			view: (t) =>
				LayoutProvider(h, {
					// charts fit the page: on a tablet the sidebar takes its share
					view: (layout) =>
						ReportsOwner(h, {
							props: { width: pageWidth(layout, t.density.sidebar) },
							view: () => AnalyticsShell(h, { props: { stack: h.props.stack } }),
						}),
				}),
		}),
})

const services = Layer.mergeAll(GetOverview.layer, GetFunnels.layer, ListUsers.layer, GetUser.layer, ListEvents.layer, GetEvent.layer, GetWorkspace.layer, ChangeWorkspace.layer)

/** The root for a native entry: the stack comes from the Router the entry provides. */
export const AnalyticsNative = AnalyticsNoDeps.pipe(Component.provide(services.pipe(Layer.provideMerge(AnalyticsLive))))
