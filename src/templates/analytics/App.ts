import { Command, Component, Router, UiSchema, type View } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Option, Schema } from "effect"
import * as Agent from "../../agent/Agent.ts"
import { addDays, DateRange, formatRange } from "../../dates/DateMath.ts"
import { DateRangePicker } from "../../DateRangePicker.ts"
import { Button } from "../../Button.ts"
import { EmptyState } from "../../States.ts"
import { sx, liveRegion } from "../../Sx.ts"
import { Toaster } from "../../Toast.ts"
import { color, space, stroke } from "../../tokens.stylex.ts"
import { clock, sampleNow } from "../shared/clock.ts"
import { frame, PageBar, AppFrame } from "../../AppFrame.ts"
import { followLinks } from "../shared/links.ts"
import { localDate } from "./components/format.ts"
import { SegmentBar } from "./components/SegmentBar.ts"
import { Dimension, me, project, Segment } from "./domain/Analytics.ts"
import { EventsPage } from "./pages/events/EventsPage.ts"
import { FunnelsPage } from "./pages/funnels/FunnelsPage.ts"
import { OverviewPage } from "./pages/OverviewPage.ts"
import { SettingsPage } from "./pages/settings/SettingsPage.ts"
import { UsersPage } from "./pages/users/UsersPage.ts"
import { AnalyticsRoute, SIDEBAR } from "./routes.ts"
import { AnalyticsFixture, AnalyticsLive } from "./services/Analytics.ts"
import { localeOf, localeSource } from "../../Locale.ts"

// The analytics app's root: it holds the route, the clock, and what every report is narrowed to
// (the period, whether to compare it with the one before, and the segment), so moving between
// reports keeps them. It draws the frame and, above each report, the period and the segment.
// `AnalyticsApp` reads the route from the Router you provide; `AnalyticsTemplate` brings its own
// in-memory Router, for mounting inside another app or a docs page.

export const AnalyticsMessage = UiSchema.TaggedEnum({
	ChangedRoute: { route: AnalyticsRoute },
	Ticked: { now: Schema.String },
	FollowedLink: { href: Schema.String },
	PickedRange: { range: DateRange, compare: Schema.Boolean },
	ToggledSegmentValue: { dimension: Dimension, value: Schema.String, on: Schema.Boolean },
	RemovedFilter: { dimension: Dimension },
	ClearedSegment: {},
	/** a report asked to narrow to one day, from a chart */
	DrilledToDay: { date: Schema.String },
	/** a report asked to narrow the segment to one value, from a table */
	DrilledToValue: { dimension: Dimension, value: Schema.String },
	ClickedBackToPeriod: {},
	/** an agent opens a screen by name */
	RequestedOpenScreen: { screen: Schema.Literals(["overview", "funnels", "users", "events", "settings"]) },
})
type AnalyticsMessage = typeof AnalyticsMessage.Type

const AnalyticsModel = Schema.Struct({
	route: AnalyticsRoute,
	now: Schema.String,
	/** the period; null for the last 30 days, which moves with today */
	range: Schema.NullOr(DateRange),
	compare: Schema.Boolean,
	segment: Segment,
	/** the period before a drill to one day, to go back to */
	before: Schema.NullOr(Schema.Struct({ range: Schema.NullOr(DateRange) })),
})
type AnalyticsModel = typeof AnalyticsModel.Type

const FollowLinks = followLinks("Analytics/FollowLinks", AnalyticsRoute, (href) => AnalyticsMessage.FollowedLink({ href }))
const push = (route: AnalyticsRoute) => Router.push(AnalyticsRoute, route).pipe(Command.asNoop)

const screens = {
	overview: AnalyticsRoute.Overview(), funnels: AnalyticsRoute.Funnels(), users: AnalyticsRoute.Users(), events: AnalyticsRoute.Events(), settings: AnalyticsRoute.Settings(),
} as const

const AnalyticsAgent = Agent.contract({
	component: "Analytics",
	message: AnalyticsMessage,
	id: () => "analytics",
	label: () => "Analytics",
	snapshot: {
		schema: Schema.Struct({ page: Schema.String, range: Schema.NullOr(DateRange), compare: Schema.Boolean, segment: Segment }),
		from: (model: AnalyticsModel) => ({ page: model.route._tag, range: model.range, compare: model.compare, segment: model.segment }),
	},
	actions: {
		RequestedOpenScreen: { description: "Open a screen: overview, funnels, users, events or settings" },
		PickedRange: { description: "Report on a period, { start, end } as ISO dates, and whether to compare it with the period before" },
		ToggledSegmentValue: { description: "Turn a segment value on or off: dimension country, device, source or plan, and a value such as Germany or Mobile" },
		ClearedSegment: { description: "Report on all users again" },
	},
})

/** The last 30 days, today included. */
export const defaultRange = (today: string): DateRange => ({ start: addDays(today, -29), end: today })

const withValue = (segment: Segment, dimension: Dimension, value: string, on: boolean): Segment => {
	const current = segment.find((f) => f.dimension === dimension)
	const values = on ? [...new Set([...(current?.values ?? []), value])] : (current?.values ?? []).filter((v) => v !== value)
	const rest = segment.filter((f) => f.dimension !== dimension)
	return values.length === 0 ? rest : current === undefined ? [...rest, { dimension, values }] : segment.map((f) => (f.dimension === dimension ? { dimension, values } : f))
}

const styles = stylex.create({
	segment: { display: "flex", alignItems: "center", flexWrap: "wrap", columnGap: space.lg, rowGap: space.sm, paddingBlock: space.sm,
		paddingInline: { default: space.xl, "@container (max-width: 640px)": space.lg }, borderBottomWidth: stroke.control, borderBottomStyle: "solid", borderBottomColor: color.line },
	// a long period clips instead of running past a phone's edge; the padding keeps the focus ring
	period: { minWidth: 0, maxWidth: "100%", overflow: "hidden", flexShrink: 1, padding: 3, margin: -3 },
	drill: { display: "flex", alignItems: "center", gap: space.sm, marginInlineStart: "auto", color: color.muted },
})

export const AnalyticsNoDeps = Html.component({
	name: "Analytics",
	props: Schema.Struct({
		route: Schema.optional(AnalyticsRoute),
		account: Schema.optional(Schema.Struct({ name: Schema.String, meta: Schema.String })),
		/** the sample to start from, for a preview: the stress case or an empty workspace; read where the service is built */
		fixture: Schema.optional(Schema.Literals(["sample", "worst", "empty"])),
	}),
	model: AnalyticsModel,
	message: AnalyticsMessage,
	reads: { locale: localeSource },
}).make({
	init: ($) => ({ route: $.props.route ?? AnalyticsRoute.Overview(), now: sampleNow, range: null, compare: true, segment: [], before: null }),
	subscriptions: ($) => [
		Router.subscription(AnalyticsRoute, $.model.route, (route) => AnalyticsMessage.ChangedRoute({ route })),
		clock((now) => AnalyticsMessage.Ticked({ now })),
		AnalyticsAgent($),
	],
	update: {
		ChangedRoute: ($, { route }) => $.evolve({ route }),
		Ticked: ($, { now }) => $.evolve({ now }),
		FollowedLink: ($, { href }) => Option.match(AnalyticsRoute.parse(href), { onNone: () => $.model, onSome: (route) => $.run(push(route)) }),
		PickedRange: ($, { range, compare }) => $.evolve({ range, compare, before: null }),
		ToggledSegmentValue: ($, { dimension, value, on }) => $.evolve({ segment: (s) => withValue(s, dimension, value, on) }),
		RemovedFilter: ($, { dimension }) => $.evolve({ segment: (s) => s.filter((f) => f.dimension !== dimension) }),
		ClearedSegment: ($) => $.evolve({ segment: [] }),
		DrilledToDay: ($, { date }) => $.evolve({ range: { start: date, end: date }, before: (b) => b ?? { range: $.model.range } }),
		DrilledToValue: ($, { dimension, value }) => $.evolve({ segment: (s) => [...s.filter((f) => f.dimension !== dimension), { dimension, values: [value] }] }),
		ClickedBackToPeriod: ($) => $.evolve({ range: $.model.before?.range ?? null, before: null }),
		RequestedOpenScreen: ($, { screen }) => $.run(push(screens[screen])),
	},
	view: (h, model) => {
		const { route, now } = model
		const today = localDate(now)
		const range = model.range ?? defaultRange(today)
		const home = AnalyticsRoute.print(AnalyticsRoute.Overview())
		const report = { range, compare: model.compare, segment: model.segment, now }
		const drills = {
			RequestedDrillToDay: ({ date }: { readonly date: string }) => AnalyticsMessage.DrilledToDay({ date }),
			RequestedDrillToValue: ({ dimension, value }: { readonly dimension: Dimension; readonly value: string }) => AnalyticsMessage.DrilledToValue({ dimension, value }),
		}
		const reportPage = <const C extends View.Input<AnalyticsMessage, unknown>>(title: string, content: C) => h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: project.name, href: home }, { label: title }] }),
			h.div.attrs(sx(styles.segment)).children(
				h.div.attrs(sx(styles.period)).children(DateRangePicker(h, {
					key: "period",
					props: { label: "Period", hideLabel: true, value: range, today, max: today, locale: localeOf(h, undefined) ?? "en-US", offerCompare: true, compare: model.compare,
						presets: ["today", "last-7", "last-30", "this-month", "last-month", "this-quarter", "last-quarter"] },
					onEmit: { RequestedChange: ({ value, compare }) => AnalyticsMessage.PickedRange({ range: value, compare: compare !== null }) },
				})),
				SegmentBar(h, {
					segment: model.segment,
					toggle: (dimension, value, on) => AnalyticsMessage.ToggledSegmentValue({ dimension, value, on }),
					remove: (dimension) => AnalyticsMessage.RemovedFilter({ dimension }),
					clear: AnalyticsMessage.ClearedSegment(),
				}),
				h.div.attrs({ role: "status", ...sx(liveRegion.quiet, styles.drill) }).children(
					model.before !== null ? [`Showing ${formatRange(range, localeOf(h, undefined) ?? "en-US")}`,
					Button(h, { size: "sm" }).on("click", AnalyticsMessage.ClickedBackToPeriod()).children(`Back to ${formatRange(model.before.range ?? defaultRange(today), localeOf(h, undefined) ?? "en-US")}`)] : null,
				),
			),
			content,
		)
		const main = AnalyticsRoute.match(route, {
			Overview: () => reportPage("Overview", OverviewPage(h, { key: "overview", props: report, onEmit: drills })),
			Funnels: () => reportPage("Funnels and retention", FunnelsPage(h, { key: "funnels", props: report })),
			Users: () => reportPage("Users", UsersPage(h, { key: "users", props: { ...report, user: null } })),
			User: (r) => reportPage("Users", UsersPage(h, { key: "users", props: { ...report, user: r.params.id } })),
			Events: () => reportPage("Events", EventsPage(h, { key: "events", props: { ...report, event: null }, onEmit: drills })),
			Event: (r) => reportPage("Events", EventsPage(h, { key: "events", props: { ...report, event: r.params.name }, onEmit: drills })),
			Settings: () => SettingsPage(h, { key: "settings", props: { tab: "team", now } }),
			SettingsTab: (r) => SettingsPage(h, { key: "settings", props: { tab: r.params.tab, now } }),
			NotFound: () => h.div.attrs(sx(frame.page)).children(PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Not found" }] }), EmptyState(h, {
				headingLevel: 2, title: "Page not found", hint: "This link doesn’t match a report.", actions: [h.a.attrs({ href: home }).children("Go to the overview")],
			})),
		})
		const current = route._tag === "User" ? "Users" : route._tag === "Event" ? "Events" : route._tag === "SettingsTab" ? "Settings" : route._tag
		const link = (id: string, label: string, target: AnalyticsRoute, icon: "pulse" | "funnel" | "people" | "activity" | "settings") =>
			({ id, label, href: AnalyticsRoute.print(target), icon })
		return h.div.attrs(sx(frame.root)).onMount(FollowLinks()).children(Toaster(h, {
			style: frame.root,
			children: [AppFrame(h, {
				sidebarId: SIDEBAR,
				app: { name: project.name, mark: "L", href: home },
				agentId: "analytics-shell",
				account: h.props.account ?? { name: me.name, meta: me.meta },
				current,
				sections: [
					{ label: "Reports", items: [
						link("Overview", "Overview", AnalyticsRoute.Overview(), "pulse"),
						link("Funnels", "Funnels", AnalyticsRoute.Funnels(), "funnel"),
						link("Users", "Users", AnalyticsRoute.Users(), "people"),
						link("Events", "Events", AnalyticsRoute.Events(), "activity"),
					] },
					{ label: "Workspace", items: [link("Settings", "Settings", AnalyticsRoute.Settings(), "settings")] },
				],
				main,
			})],
		}))
	},
})

/** The root for a browser entry: the route comes from the Router the entry provides. */
export const AnalyticsApp = AnalyticsNoDeps.pipe(Component.provide(AnalyticsLive))

/** The whole app on its own in-memory Router, starting at `route` (the overview by default), from the `fixture` sample. */
export const AnalyticsTemplate = AnalyticsApp.pipe(Component.provide((props: { readonly route?: AnalyticsRoute | undefined; readonly fixture?: "sample" | "worst" | "empty" | undefined }) =>
	props.fixture === undefined
		? Router.memory({ routes: AnalyticsRoute, url: AnalyticsRoute.print(props.route ?? AnalyticsRoute.Overview()) })
		: Layer.mergeAll(Router.memory({ routes: AnalyticsRoute, url: AnalyticsRoute.print(props.route ?? AnalyticsRoute.Overview()) }), Layer.succeed(AnalyticsFixture, props.fixture))))
