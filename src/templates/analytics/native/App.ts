import { Stack } from "@effect/ui-native/kit/Stack"
import * as Native from "@effect/ui-native/Native"
import { Command, Component, Router, RouterStack, UiSchema } from "effect/ui"
import { Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { addDays, DateRange, formatRange } from "../../../dates/DateMath.ts"
import { localeSource } from "../../../locale/key.ts"
import { AppFrame, type FrameSection } from "../../../native/AppFrame.ts"
import { Toaster } from "../../../native/Toast.ts"
import { Chip, ChipList } from "../../../native/Chip.ts"
import { headedPage, type Page, pageOf, withPage } from "../../../native/LargeTitle.ts"
import { LayoutProvider, layoutSource, type ServicesOf, pageWidth, screenTransition } from "../../../native/Layout.ts"
import { Button } from "../../../native/Button.ts"
import { CheckboxGroup } from "../../../native/CheckboxGroup.ts"
import { DateRangePicker } from "../../../native/DateRangePicker.ts"
import { Sheet } from "../../../native/Sheet.ts"
import { ThemeProvider, themed, themeOf, themeSource } from "../../../native/Theme.ts"
import { pushTo, topOf } from "../../../layout/stack.ts"
import { clock, sampleNow } from "../../shared/clock.ts"
import { localDate } from "../components/format.ts"
import { Dimension, dimensionLabel, dimensions, me, project, Segment, segmentOf } from "../domain/Analytics.ts"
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
import { EventScreen, EventsScreen, eventTitlePast } from "./screens/Events.ts"
import { FunnelsScreen } from "./screens/Funnels.ts"
import { OverviewScreen } from "./screens/Overview.ts"
import { SettingsScreen } from "./screens/Settings.ts"
import { UserScreen, UsersScreen, userTitlePast } from "./screens/Users.ts"
import { ChangeWorkspace } from "../writes.ts"

// The analytics app on a phone: Overview, Funnels, Users and Events in the tab bar, a person or an
// event pushed over its list, over the same routes, queries and service as the browser's. The shell
// keeps what every report is narrowed to (a period and whether to compare it with the one before, or
// one day picked on a chart, and the segment), so moving between reports keeps it.

const AnalyticsMessage = UiSchema.TaggedEnum({
	Navigated: { navigation: RouterStack.Navigation(AnalyticsRoute) },
	ChangedDrawer: { open: Schema.Boolean },
	PressedBack: {},
	Opened: { href: Schema.String },
	PickedRange: { range: DateRange, compare: Schema.Boolean },
	PressedBackToPeriod: {},
	PressedRemoveFilter: { dimension: Dimension },
	OpenedSegment: { open: Schema.Boolean },
	PickedValues: { dimension: Dimension, values: Schema.Array(Schema.String) },
})

const AnalyticsModel = Schema.Struct({
	stack: RouterStack.Stack(AnalyticsRoute),
	drawer: Schema.Boolean,
	/** the segment sheet is open */
	segmenting: Schema.Boolean,
})

const ReportsMessage = UiSchema.TaggedEnum({
	...narrowing,
	Ticked: { now: Schema.String },
})

const ReportsModel = Schema.Struct({
	now: Schema.String,
	/** the period picked; null for the last 30 days to today */
	range: Schema.NullOr(DateRange),
	compare: Schema.Boolean,
	/** one day picked on a chart, in place of the period */
	day: Schema.NullOr(Schema.String),
	segment: Segment,
})

const push = pushTo(AnalyticsRoute)

/** The period a report reads: the day picked, else the period picked, else the last 30 days to today. */
export const periodOf = (range: DateRange | null, day: string | null, now: string): DateRange => {
	const today = localDate(now)
	return day !== null ? { start: day, end: day } : range ?? { start: addDays(today, -29), end: today }
}

/** The days a period spans, both ends included. */
const lengthOf = (range: DateRange) => Math.round((Date.parse(`${range.end}T00:00:00Z`) - Date.parse(`${range.start}T00:00:00Z`)) / 86_400_000) + 1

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
	tools: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	period: { flex: 1, minWidth: 0 },
	sheet: { gap: t.space.xl },
	bar: { gap: t.space.sm, paddingHorizontal: t.space.xl, paddingVertical: t.space.sm, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
} as const))

/** What the reports read, from the owner's model. */
const reportOf = (model: typeof ReportsModel.Type, width: number): ReportValue => ({
	days: lengthOf(periodOf(model.range, null, model.now)),
	day: model.day,
	range: periodOf(model.range, model.day, model.now),
	compare: model.day === null && model.compare,
	segment: model.segment,
	now: model.now,
	// a phone is never narrower than this
	width: Math.max(320, width),
})

/**
 * The places whose screens draw their large title at the top of what they scroll. The reports sit
 * under the period and segment bar, so their titles stay in the bar.
 */
const scrollsTitle = (route: AnalyticsRoute) => route._tag === "Settings" || route._tag === "SettingsTab"

const screen = (s: Native.H<never>, route: AnalyticsRoute, page?: Page) =>
	AnalyticsRoute.match(route, {
		Overview: () => OverviewScreen(s, { key: "overview", props: {} }),
		Funnels: () => FunnelsScreen(s, { key: "funnels", props: {} }),
		Users: () => UsersScreen(s, { key: "users", props: {} }),
		User: ({ params }) => UserScreen(s, { key: `user:${params.id}`, props: { id: params.id, ...withPage(page) } }),
		Events: () => EventsScreen(s, { key: "events", props: {} }),
		Event: ({ params }) => EventScreen(s, { key: `event:${params.name}`, props: { name: params.name, ...withPage(page) } }),
		// settings stay in the browser: a phone reads the reports
		Settings: () => SettingsScreen(s, { key: "settings", props: { tab: null, ...withPage(page) } }),
		SettingsTab: ({ params }) => SettingsScreen(s, { key: "settings", props: { tab: params.tab, ...withPage(page) } }),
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
	shares: { key: ReportKey, value: ({ props, model }) => reportOf(model, props.width), schema: ReportValue, receives: ["PickedRange", "PickedValues", "PressedBackToPeriod", "DrilledToDay", "DrilledToValue", "RemovedFilter"] },
}).make({
	init: () => ({ now: sampleNow, range: null, compare: true, day: null, segment: [] }),
	update: {
		Ticked: ($, { now }) => $.evolve({ now }),
		PickedRange: ($, { range, compare }) => $.evolve({ range, compare, day: null }),
		PickedValues: ($, { dimension, values }) => $.evolve({ segment: (s) => segmentOf(s, dimension, values) }),
		PressedBackToPeriod: ($) => $.evolve({ day: null }),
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
	// the person on top heads their own page; the bar names them as that name scrolls under
	queries: { person: { query: GetUser, args: ({ model }) => {
		const route = model.stack.at(-1)?.route
		return route?._tag === "User" ? { id: route.params.id } : undefined
	} } },
}).make({
	init: ($) => ({ stack: $.props.stack, drawer: false, segmenting: false }),
	update: {
		Navigated: ($, { navigation }) => $.evolve({ stack: (stack) => RouterStack.follow(AnalyticsRoute, stack, navigation), drawer: false }),
		ChangedDrawer: ($, { open }) => $.evolve({ drawer: open }),
		PressedBack: ($) => $.run(Router.Back.make().pipe(Command.asNoop)),
		Opened: ($, { href }) => Option.match(AnalyticsRoute.parse(href), { onNone: () => $.model, onSome: (route) => $.evolve({ drawer: false }).run(push(route)) }),
		PickedRange: ($, { range, compare }) => $.send(ReportKey, ReportMessage.PickedRange({ range, compare })),
		PressedBackToPeriod: ($) => $.send(ReportKey, ReportMessage.PressedBackToPeriod()),
		OpenedSegment: ($, { open }) => $.evolve({ segmenting: open }),
		PickedValues: ($, { dimension, values }) => $.send(ReportKey, ReportMessage.PickedValues({ dimension, values })),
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
		// a person or an event heads its own page: the bar's title waits until that title is under the bar
		const t = themeOf(h)
		const person = AsyncResult.isSuccess(h.queries.person) ? h.queries.person.value.user.name : undefined
		const nameOf = (route: AnalyticsRoute) => (route._tag === "User" ? (person ?? titleOf(route)) : titleOf(route))
		const headed = (entry: RouterStack.Entry<AnalyticsRoute>): Page | undefined =>
			entry.route._tag === "User" ? headedPage(entry, nameOf(entry.route), userTitlePast(t))
			: entry.route._tag === "Event" ? headedPage(entry, nameOf(entry.route), eventTitlePast(t))
			: undefined
		// a place at the bottom of the stack draws its large title and scrolls it away
		const pageFor = (entry: RouterStack.Entry<AnalyticsRoute>): Page | undefined =>
			headed(entry) ?? (entry.id === model.stack[0]?.id && scrollsTitle(entry.route) ? pageOf(entry, titleOf(entry.route), entry.route._tag === "Settings" || entry.route._tag === "SettingsTab" ? "grouped" : undefined) : undefined)
		const first = model.stack.length === 1 ? model.stack[0] : undefined
		const { range } = report
		const today = localDate(report.now)
		// the period and the segment, over every report but a person's page and the settings
		const narrowed = report.day !== null || report.segment.length > 0
		const bar = top._tag === "User" || top._tag === "Settings" || top._tag === "SettingsTab"
			? null
			: h.view.style(s.bar).children(
				h.view.style(s.tools).children(
					h.view.style(s.period).children(DateRangePicker(h, {
						key: "period",
						props: { label: "Period", hideLabel: true, value: range, today, max: today, offerCompare: true, compare: report.compare,
							presets: ["today", "last-7", "last-30", "this-month", "last-month", "this-quarter", "last-quarter"] },
						onEmit: { RequestedChange: ({ value, compare }) => AnalyticsMessage.PickedRange({ range: value, compare: compare !== null }) },
					})),
					Button(h, { label: report.segment.length === 0 ? "Segment" : `Segment (${report.segment.length})`, size: "sm", onPress: AnalyticsMessage.OpenedSegment({ open: true }), testID: "segment" }),
				),
				narrowed
					? ChipList(h, { label: "Narrowed to" }, [
						...(report.day === null ? [] : [Chip(h, { label: formatRange(range), onRemove: AnalyticsMessage.PressedBackToPeriod(), removeLabel: "Back to the period" })]),
						...report.segment.map((f) => Chip(h, { label: `${dimensionLabel(f.dimension)}: ${f.values.join(", ")}`, onRemove: AnalyticsMessage.PressedRemoveFilter({ dimension: f.dimension }) })),
					])
					: null,
			)
		return Toaster(h, { children: (toasts) => h.view.style({ flex: 1 }).children(AppFrame(h, {
			overlay: toasts,
			app: { name: project.name, mark: "L", href: link(AnalyticsRoute.Overview()) },
			sections: [places],
			tabBar: places.items,
			current: currentLink(top),
			title: nameOf(top),
			page: first !== undefined ? pageFor(first) : model.stack.length === 0 ? undefined : headed(model.stack.at(-1)!),
			account: { name: me.name, meta: me.meta },
			navigate: (href) => AnalyticsMessage.Opened({ href }),
			drawer: { open: model.drawer, onOpenChange: (open) => AnalyticsMessage.ChangedDrawer({ open }) },
			...(model.stack.length > 1 ? { back: { onPress: AnalyticsMessage.PressedBack() } } : {}),
			main: h.view.style(s.main).children(
				bar,
				Sheet(h, {
					key: "segment",
					open: model.segmenting,
					title: "Segment",
					description: "People who match every dimension, and any value ticked in each.",
					onOpenChange: (open) => AnalyticsMessage.OpenedSegment({ open }),
					children: h.view.style(s.sheet).children(
						...dimensions.map((d) => CheckboxGroup(h, {
							key: d.id,
							legend: d.label,
							options: d.values.map((v) => ({ value: v, label: v })),
							value: report.segment.find((f) => f.dimension === d.id)?.values ?? [],
							onChange: (values) => AnalyticsMessage.PickedValues({ dimension: d.id, values }),
							columns: true,
							testID: `segment-${d.id}`,
						})),
					),
					footer: Button(h, { label: "Done", tone: "primary", onPress: AnalyticsMessage.OpenedSegment({ open: false }) }),
				}),
				Stack(h, {
					transition: screenTransition(h),
					entries: model.stack,
					screen: (st, entry): Native.NoTextInput<never, ScreenServices> => screen(st, entry.route, pageFor(entry)),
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
