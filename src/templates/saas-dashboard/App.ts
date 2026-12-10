import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../agent/Agent.ts"
import { Avatar } from "../../Avatar.ts"
import { Spoken } from "../../Spoken.ts"
import { addDays, DateRange } from "../../dates/DateMath.ts"
import { HelpButton, StatusAction, StatusBar, StatusItem } from "../../AppShell.ts"
import { QueryView } from "../../QueryView.ts"
import { EmptyState } from "../../States.ts"
import { SkeletonList } from "../../Skeleton.ts"
import { closeTab, moveTab, TabStrip } from "../../TabStrip.ts"
import { WorkspaceRail } from "../../WorkspaceRail.ts"
import { Menu } from "../../Menu.ts"
import { sx } from "../../Sx.ts"
import { Toaster } from "../../Toast.ts"
import { touchArea } from "../../touch.stylex.ts"
import { color, corner, density, font, leading, motion, space, weight, stroke } from "../../tokens.stylex.ts"
import { clock, sampleClock, sampleNow, since } from "../shared/clock.ts"
import { frame, AppFrame } from "../../AppFrame.ts"
import { followLinks, inMemory } from "../shared/links.ts"
import { CustomerCard, NoCustomer } from "./components/CustomerCard.ts"
import { count, localDate, perMonth } from "./components/format.ts"
import { atRisk, company, type Customer, CustomersTag, me, type Notice, NoticesTag, statusLabel } from "./domain/Dashboard.ts"
import { BillingPage } from "./pages/billing/BillingPage.ts"
import { CustomerPage } from "./pages/customers/CustomerPage.ts"
import { CustomersPage } from "./pages/customers/CustomersPage.ts"
import { DocsPage } from "./pages/docs/DocsPage.ts"
import { NotificationsPage } from "./pages/notifications/NotificationsPage.ts"
import { OverviewPage } from "./pages/OverviewPage.ts"
import { SearchPage } from "./pages/search/SearchPage.ts"
import { SettingsPage } from "./pages/settings/SettingsPage.ts"
import { ListCustomers } from "./queries/ListCustomers.ts"
import { ListNotices } from "./queries/ListNotices.ts"
import { ReloadDashboard } from "./queries/ReloadDashboard.ts"
import { DashboardRoute, routeOfTab, settingsHref, tabOf } from "./routes.ts"
import { Dashboard, DashboardFixture, DashboardLive } from "./services/Dashboard.ts"
import { pageKeys } from "../../PageKeys.ts"
import { only } from "../../Emit.ts"
import { localeOf, localeSource } from "../../Locale.ts"

// The dashboard's root, and the frame's every region at work: the rail of places with the account,
// the sidebar of accounts with its switcher, a tab per open screen or account, the page, the picked
// account in the side panel, and the status bar. The root holds the route, the open tabs, the picked
// account, the sidebar's list and the period, so moving between tabs keeps them all.
// `DashboardApp` reads the route from the Router you provide; `DashboardTemplate` brings its own
// in-memory Router, for mounting inside another app or a docs page.

const List = Schema.Literals(["all", "risk", "trial", "enterprise"])
type List = typeof List.Type
const lists: Record<List, string> = { all: "All customers", risk: "At risk", trial: "Trials", enterprise: "Enterprise" }

const Screen = Schema.Literals(["overview", "customers", "billing", "search", "notifications", "docs", "settings"])

export const DashboardMessage = UiSchema.TaggedEnum({
	ChangedRoute: { route: DashboardRoute },
	Ticked: { now: Schema.String },
	FollowedLink: { href: Schema.String },
	RequestedSelectTab: { id: Schema.String },
	RequestedCloseTab: { id: Schema.String },
	RequestedMoveTab: { id: Schema.String, index: Schema.Number },
	PickedList: { list: Schema.String },
	/** an account picked in the sidebar or on a page */
	SelectedCustomer: { id: Schema.String },
	ClosedPanel: {},
	/** ⌘. */
	ToggledPanel: {},
	PickedRange: { range: DateRange },
	ClickedSync: {},
	CompletedSync: { at: Schema.String },
	/** `g` then a letter, or an agent: open a screen by name */
	RequestedOpenScreen: { screen: Screen },
	ClickedRetry: {},
})
type DashboardMessage = typeof DashboardMessage.Type

const DashboardModel = Schema.Struct({
	route: DashboardRoute,
	now: Schema.String,
	/** the open tabs, in order: see `tabOf` */
	tabs: Schema.Array(Schema.String),
	/** the account in the side panel */
	selected: Schema.NullOr(Schema.String),
	panel: Schema.Boolean,
	list: List,
	/** the period; null for the last 30 days, which moves with today */
	range: Schema.NullOr(DateRange),
	/** when the data was last fetched; null until the clock's first tick marks the page load */
	syncedAt: Schema.NullOr(Schema.String),
})
type DashboardModel = typeof DashboardModel.Type

const FollowLinks = followLinks("Dashboard/FollowLinks", DashboardRoute, (href) => DashboardMessage.FollowedLink({ href }))
const push = (route: DashboardRoute) => Router.push(DashboardRoute, route).pipe(Command.asNoop)

/** Fetches every account and notification again: the status bar's Sync now. */
export class SyncNow extends Command.Service<SyncNow>()("dashboard/SyncNow", {
	success: DashboardMessage,
	mode: "switch",
	invalidates: () => [CustomersTag, NoticesTag],
}) {
	static readonly layer = this.toLayer(Dashboard.useSync(() => () =>
		Effect.map(sampleClock, (ms) => DashboardMessage.CompletedSync({ at: new Date(ms).toISOString() }))))
}

const screens = {
	overview: DashboardRoute.Overview(), customers: DashboardRoute.Customers(), billing: DashboardRoute.Billing(), search: DashboardRoute.Search(),
	notifications: DashboardRoute.Notifications(), docs: DashboardRoute.Docs(), settings: DashboardRoute.Settings(),
} as const

const DashboardAgent = Agent.contract({
	component: "Dashboard",
	message: DashboardMessage,
	id: () => "dashboard",
	label: () => "SaaS dashboard",
	snapshot: {
		schema: Schema.Struct({ page: Schema.String, tabs: Schema.Array(Schema.String), selected: Schema.NullOr(Schema.String), panel: Schema.Boolean, list: List }),
		from: (model: DashboardModel) => ({ page: model.route._tag, tabs: model.tabs, selected: model.selected, panel: model.panel, list: model.list }),
	},
	actions: {
		RequestedOpenScreen: { description: "Open a screen in a tab: overview, customers, billing, search, notifications, docs or settings" },
		SelectedCustomer: { description: "Show an account in the side panel, by id" },
		RequestedCloseTab: { description: "Close a tab, by id: customers, billing, customer:<id>" },
		PickedList: { description: "List all, risk, trial or enterprise accounts in the sidebar" },
		ToggledPanel: { description: "Show or hide the side panel" },
	},
})

/** The last 30 days, today included. */
export const defaultRange = (today: string): DateRange => ({ start: addDays(today, -29), end: today })

/** The tabs with the route's own opened, right after the tab that was showing. */
export const openTab = (tabs: ReadonlyArray<string>, from: string | null, to: string | null): ReadonlyArray<string> => {
	if (to === null || tabs.includes(to)) return tabs
	const at = from === null ? -1 : tabs.indexOf(from)
	return at === -1 ? [...tabs, to] : [...tabs.slice(0, at + 1), to, ...tabs.slice(at + 1)]
}

const labels: Record<string, string> = { overview: "Overview", customers: "Customers", billing: "Billing", search: "Search", notifications: "Notifications", docs: "Docs", settings: "Settings" }
const tabLabel = (id: string, customers: ReadonlyArray<Customer>) =>
	id.startsWith("customer:") ? (customers.find((c) => `customer:${c.id}` === id)?.name ?? "Account") : (labels[id] ?? id)

const inList = (list: List) => (c: Customer) =>
	list === "all" ? true : list === "risk" ? atRisk(c) : list === "trial" ? c.status === "trial" : c.plan === "Enterprise"

const hover = "@media (hover: hover) and (pointer: fine)"
const styles = stylex.create({
	switcher: { display: "flex", minWidth: 0 },
	sidebar: { display: "grid", gap: space.xs, alignContent: "start", minHeight: 0 },
	count: { margin: 0, paddingInline: space.md, paddingBlock: space.xs, color: color.faint, fontSize: font.xs, fontWeight: weight.medium },
	list: { display: "grid", gap: 1, margin: 0, padding: 0, listStyle: "none" },
	row: { display: "flex", alignItems: "center", gap: space.md, width: "100%", minWidth: 0, minHeight: density.listRow, paddingInline: space.md, paddingBlock: space.xs,
		borderWidth: 0, borderRadius: corner.control, backgroundColor: { default: "transparent", [hover]: { default: "transparent", ":hover": color.hover } },
		color: color.fg, fontFamily: "inherit", textAlign: "start", cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: `calc(-1 * ${stroke.focusGap})`,
		transform: { default: "none", ":active": `scale(calc((1 + ${motion.press}) / 2))` },
		transitionProperty: "background-color, transform", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut },
	rowCurrent: { backgroundColor: { default: color.selected, [hover]: { default: color.selected, ":hover": color.selected } } },
	rowText: { display: "grid", minWidth: 0, flexGrow: 1, lineHeight: leading.label },
	rowName: { fontSize: font.sm, fontWeight: weight.medium, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	rowMeta: { fontSize: font.xs, color: color.muted, fontVariantNumeric: "tabular-nums", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	risk: { flexShrink: 0, width: 8, height: 8, borderRadius: corner.pill, backgroundColor: color.danger },
	account: { display: "grid", placeItems: "center", borderRadius: corner.pill, textDecoration: "none", outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: stroke.focusGap,
		transform: { default: "none", ":active": `scale(${motion.press})` }, transitionProperty: "transform", transitionDuration: motion.fast,
		// a finger gets 44px around the avatar
		position: { default: null, "@media (pointer: coarse)": "relative" },
		"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach } },
	statusBits: { display: "flex", alignItems: "center", gap: space.md },
})

export const DashboardNoDeps = Html.component({
	name: "Dashboard",
	props: Schema.Struct({
		route: Schema.optional(DashboardRoute),
		/** the sample to start from, for a preview: the stress case; read where the service is built */
		fixture: Schema.optional(Schema.Literals(["sample", "worst", "empty"])),
	}),
	model: DashboardModel,
	message: DashboardMessage,
	reads: { locale: localeSource },
	queries: {
		customers: { query: ListCustomers, args: () => ({}) },
		notices: { query: ListNotices, args: () => ({}) },
	},
}).make({
	init: ($) => {
		const route = $.props.route ?? DashboardRoute.Overview()
		return {
			route, now: sampleNow, tabs: openTab(["overview", "customers", "billing"], "billing", tabOf(route)), selected: null, panel: false, list: "all",
			range: null, syncedAt: null,
		}
	},
	subscriptions: ($) => [
		Router.subscription(DashboardRoute, $.model.route, (route) => DashboardMessage.ChangedRoute({ route })),
		clock((now) => DashboardMessage.Ticked({ now })),
		DashboardAgent($),
		pageKeys([
			{ keys: ["g", "o"], message: DashboardMessage.RequestedOpenScreen({ screen: "overview" }) },
			{ keys: ["g", "c"], message: DashboardMessage.RequestedOpenScreen({ screen: "customers" }) },
			{ keys: ["g", "b"], message: DashboardMessage.RequestedOpenScreen({ screen: "billing" }) },
			{ keys: ["g", "n"], message: DashboardMessage.RequestedOpenScreen({ screen: "notifications" }) },
			{ key: "/", message: DashboardMessage.RequestedOpenScreen({ screen: "search" }) },
		]),
	],
	update: {
		ChangedRoute: ($, { route }) => $.evolve({ route, tabs: (tabs) => openTab(tabs, tabOf($.model.route), tabOf(route)) }),
		Ticked: ($, { now }) => $.evolve({ now, syncedAt: (at) => at ?? now }),
		FollowedLink: ($, { href }) => Option.match(DashboardRoute.parse(href), { onNone: () => $.model, onSome: (route) => $.run(push(route)) }),
		RequestedSelectTab: ($, { id }) => (id === tabOf($.model.route) ? $.model : $.run(push(routeOfTab(id)))),
		RequestedCloseTab: ($, { id }) => {
			if (id === "overview") return $.model
			const current = tabOf($.model.route)
			const next = closeTab($.model.tabs.map((tab) => ({ id: tab })), id, current)
			const tabs = next.tabs.map((tab) => tab.id)
			const closed = $.evolve({ tabs })
			// the last tab closed: back to the overview, which always stays
			return next.current === current ? closed : closed.run(push(routeOfTab(next.current ?? "overview")))
		},
		RequestedMoveTab: ($, { id, index }) => $.evolve({ tabs: (tabs) => moveTab(tabs.map((tab) => ({ id: tab })), id, index).map((tab) => tab.id) }),
		PickedList: ($, { list }) => $.evolve({ list: Schema.is(List)(list) ? list : "all" }),
		SelectedCustomer: ($, { id }) => $.evolve({ selected: id, panel: true }),
		ClosedPanel: ($) => $.evolve({ panel: false }),
		ToggledPanel: ($) => $.evolve({ panel: !$.model.panel }),
		PickedRange: ($, { range }) => $.evolve({ range }),
		ClickedSync: ($) => $.run(SyncNow.make()),
		CompletedSync: ($, { at }) => $.evolve({ syncedAt: at, now: at }),
		RequestedOpenScreen: ($, { screen }) => $.run(push(screens[screen])),
		ClickedRetry: ($) => $.run(ReloadDashboard.make()),
	},
	view: (h, model) => {
		const locale = localeOf(h, undefined) ?? "en-US"
		const { route, now } = model
		const today = localDate(now)
		const range = model.range ?? defaultRange(today)
		const customers = AsyncResult.getOrElse(h.queries.customers, () => [] as ReadonlyArray<Customer>)
		const notices = AsyncResult.getOrElse(h.queries.notices, () => [] as ReadonlyArray<Notice>)
		const current = tabOf(route)
		const selectCustomer = ({ id }: { readonly id: string }) => DashboardMessage.SelectedCustomer({ id })
		const home = DashboardRoute.print(DashboardRoute.Overview())
		const main = DashboardRoute.match(route, {
			Overview: () => OverviewPage(h, { key: "overview", props: { range, today, now, selected: model.selected },
				onEmit: { RequestedSelect: selectCustomer, RequestedPickRange: ({ range }) => DashboardMessage.PickedRange({ range }) } }),
			Customers: () => CustomersPage(h, { key: "customers", props: { selected: model.selected }, onEmit: { RequestedSelect: selectCustomer } }),
			Customer: (r) => CustomerPage(h, { id: r.params.id, name: tabLabel(`customer:${r.params.id}`, customers), now }),
			Billing: () => BillingPage(h, { key: "billing", props: { selected: model.selected } }),
			Search: () => SearchPage(h, { key: "search" }),
			Notifications: () => NotificationsPage(h, { key: "notifications", props: { now } }),
			Docs: () => DocsPage(h),
			Settings: () => SettingsPage(h, { key: "settings", props: { tab: "profile", now } }),
			SettingsTab: (r) => SettingsPage(h, { key: "settings", props: { tab: r.params.tab, now } }),
			NotFound: () => h.div.attrs(sx(frame.page, frame.middle)).children(EmptyState(h, {
				headingLevel: 2, title: "Page not found", hint: "This link doesn’t match a screen.", actions: [h.a.attrs({ href: home }).children("Go to the overview")],
			})),
		})
		// by name, as people look an account up; the overview ranks them by revenue
		const shown = customers.filter(inList(model.list)).sort((a, b) => a.name.localeCompare(b.name))
		const unread = notices.filter((n) => !n.read).length
		const railCurrent = current === "overview" || current === "search" || current === "notifications" || current === "docs" || current === "settings" ? current : undefined
		const place = (id: string, label: string, target: DashboardRoute, icon: "home" | "search" | "activity" | "docs" | "settings", extra: { readonly count?: number; readonly unread?: boolean } = {}) =>
			({ id, label, href: DashboardRoute.print(target), icon, ...extra })
		const sidebar = h.div.attrs(sx(styles.sidebar)).children(
			h.p.attrs({ id: "sidebar-count", ...sx(styles.count) }).children(
				AsyncResult.isSuccess(h.queries.customers) ? `${count(shown.length, "account", "accounts", locale)}${model.list === "all" ? "" : `, ${lists[model.list].toLowerCase()}`}`
					: AsyncResult.isFailure(h.queries.customers) ? "Accounts" : "Loading accounts…",
			),
			QueryView(h, h.queries.customers, {
				label: "Loading accounts",
				loading: () => SkeletonList(h, { label: "Loading accounts", shape: "rows", count: 8 }),
				isEmpty: () => shown.length === 0,
				empty: () => EmptyState(h, { title: "No accounts here", hint: "Pick another list above." }),
				copy: { Unreachable: "Couldn’t load accounts." },
				retry: DashboardMessage.ClickedRetry(),
				ready: () => h.ul.attrs({ "aria-labelledby": "sidebar-count", ...sx(styles.list) }).children(shown.map((c) => h.li.key(c.id).children(
						h.button.attrs({ type: "button", "aria-current": c.id === model.selected ? "true" : undefined, ...sx(styles.row, c.id === model.selected && styles.rowCurrent) })
							.on("click", DashboardMessage.SelectedCustomer({ id: c.id }))
							.children(
								Avatar(h, { id: c.id, name: c.name, size: "sm", decorative: true }),
								h.span.attrs(sx(styles.rowText)).children(
									h.span.attrs({ title: c.name, ...sx(styles.rowName) }).children(c.name),
									h.span.attrs(sx(styles.rowMeta)).children(`${c.plan} · ${c.status === "trial" ? statusLabel.trial : perMonth(c.mrr, locale)}`),
								),
								atRisk(c) && h.span.attrs({ role: "img", "aria-label": "At risk", title: "At risk", ...sx(styles.risk) }),
							),
					))),
			}),
		)
		const risky = customers.filter(atRisk).length
		return h.div.attrs(sx(frame.root)).onMount(FollowLinks()).children(Toaster(h, {
			style: frame.root,
			children: [AppFrame(h, {
				app: { name: company.name, mark: company.mark, href: home },
				agentId: "dashboard-shell",
				storageKey: "saas-dashboard",
				account: undefined,
				current: undefined,
				sections: [],
				mainLabel: current === null ? "Page not found" : tabLabel(current, customers),
				shortcuts: [
					{ keys: "/", label: "Search" },
					{ keys: ["g", "o"].join(" then "), label: "Go to the overview" },
					{ keys: ["g", "c"].join(" then "), label: "Go to customers" },
					{ keys: ["g", "b"].join(" then "), label: "Go to billing" },
					{ keys: ["g", "n"].join(" then "), label: "Go to notifications" },
				],
				rail: WorkspaceRail(h, {
					label: company.name,
					current: railCurrent,
					places: [
						place("overview", "Home", DashboardRoute.Overview(), "home"),
						place("search", "Search", DashboardRoute.Search(), "search"),
						place("notifications", "Alerts", DashboardRoute.Notifications(), "activity", unread > 0 ? { unread: true } : {}),
						place("docs", "Docs", DashboardRoute.Docs(), "docs"),
						place("settings", "Settings", DashboardRoute.Settings(), "settings"),
					],
					footer: h.a.attrs({ href: settingsHref("profile"), title: me.name, ...sx(styles.account) })
						.children(...Spoken(h, `Your account, ${me.name}`, Avatar(h, { id: me.id, name: me.name, size: "md", decorative: true, presence: "active" }))),
				}),
				sidebarHeader: h.div.attrs(sx(styles.switcher)).children(Menu(h, {
					key: "list",
					props: {
						label: lists[model.list],
						emphasis: "ghost",
						entries: [{ _tag: "Radio", group: "list", label: "Show in the sidebar", value: model.list, options: List.literals.map((list) => ({ value: list, label: lists[list] })) }],
					},
					onEmit: only({ RequestedPickRadio: ({ value }) => DashboardMessage.PickedList({ list: value }) }),
				})),
				sidebar,
				tabs: TabStrip(h, {
					props: {
						label: "Open tabs", agentId: "dashboard-tabs", current,
						tabs: model.tabs.map((id) => ({ id, label: tabLabel(id, customers), ...(id === "overview" ? { closable: false } : {}) })),
					},
					onEmit: only({
						RequestedSelect: ({ id }) => DashboardMessage.RequestedSelectTab({ id }),
						RequestedClose: ({ id }) => DashboardMessage.RequestedCloseTab({ id }),
						RequestedMove: ({ id, index }) => DashboardMessage.RequestedMoveTab({ id, index }),
					}),
				}),
				main,
				panel: {
					open: model.panel,
					label: "Account details",
					content: model.selected === null ? NoCustomer(h) : CustomerCard(h, { key: `panel:${model.selected}`, props: { id: model.selected, now, wide: false } }),
					closed: DashboardMessage.ClosedPanel(),
					toggled: DashboardMessage.ToggledPanel(),
				},
				status: StatusBar(h, {
					start: h.span.attrs(sx(styles.statusBits)).children(
						StatusItem(h, { label: "Production", tone: "good", title: "Connected to the production database" }),
						StatusItem(h, { label: `Synced ${since(model.syncedAt ?? now, now, localeOf(h, undefined) ?? "en-US")}` }),
						StatusAction(h, { label: "Sync now", title: "Fetch every account and notification again" }).on("click", DashboardMessage.ClickedSync()),
					),
					end: h.span.attrs(sx(styles.statusBits)).children(
						AsyncResult.isSuccess(h.queries.customers) && StatusItem(h, { label: `${count(customers.length, "account", "accounts", locale)} · ${risky} at risk` }),
						HelpButton(h, { label: "⌘/ Shortcuts" }),
					),
				}),
			})],
		}))
	},
})

/** The root for a browser entry: the route comes from the Router the entry provides. */
export const DashboardApp = DashboardNoDeps.pipe(Component.provide(Layer.mergeAll(ListCustomers.layer, ListNotices.layer, SyncNow.layer).pipe(Layer.provideMerge(DashboardLive))))

/** The whole app on its own in-memory Router, starting at `route` (the overview by default). */
export const DashboardTemplate = DashboardApp.pipe(Component.provide((props: { readonly route?: DashboardRoute | undefined; readonly fixture?: "sample" | "worst" | "empty" | undefined }) =>
	props.fixture === undefined
		? inMemory({ routes: DashboardRoute, url: DashboardRoute.print(props.route ?? DashboardRoute.Overview()) })
		: Layer.mergeAll(inMemory({ routes: DashboardRoute, url: DashboardRoute.print(props.route ?? DashboardRoute.Overview()) }), Layer.succeed(DashboardFixture, props.fixture))))
