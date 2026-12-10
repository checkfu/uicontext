import { Pressable } from "@effect/ui-native/kit/Pressable"
import { Stack } from "@effect/ui-native/kit/Stack"
import * as Native from "@effect/ui-native/Native"
import { Command, Route, Router, UiSchema } from "effect/ui"
import * as RouterStack from "effect/ui/RouterStack"
import { Locator, Play, Scene, TestHost } from "effect/ui/testing"
import { Effect, Option, Schema, type Scope } from "effect"
import type { AppFrameOptions as WebAppFrameOptions } from "../../src/AppFrame.ts"
import { AppFrame, barBack, barEnd, type AppFrameOptions, type FrameSection } from "../../src/native/AppFrame.ts"
import { ScreenActions, screenActions } from "../../src/native/BarActions.ts"
import { Nav } from "../../src/native/Nav.ts"
import type { NavSection } from "../../src/Nav.core.ts"
import { describe, expect, it } from "vitest"
import { PageHeader, type PageHeaderOptions } from "../../src/native/PageHeader.ts"
import { ScrollArea, type ScrollAreaOptions } from "../../src/native/ScrollArea.ts"
import { SegmentedControl } from "../../src/native/SegmentedControl.ts"
import { TabBar } from "../../src/native/TabBar.ts"
import { Tabs, type TabsOptions } from "../../src/native/Tabs.ts"
import { TextLink } from "../../src/native/TextLink.ts"
import { contextMenuClosed, ContextMenuState } from "../../src/Menu.core.ts"
import { themeFor, themeSource } from "../../src/native/Theme.ts"
import type { PageHeader as WebPageHeader } from "../../src/PageHeader.ts"
import type { ScrollAreaOptions as WebScrollAreaOptions } from "../../src/ScrollArea.ts"
import type { Tabs as WebTabs } from "../../src/Tabs.ts"
import { role, run as runOnHost, styleOf, type Accepts, parity } from "./native.ts"

// Navigation and layout on a phone: tabs over their panels, a screen's header with its way back, and
// a box that scrolls. What each says to a screen reader, what a press sends, and that the browser's
// options reach them.


// the `*Style` options are StyleX's
parity<Accepts<TabsOptions<never, string>, Omit<Parameters<typeof WebTabs<never, string, never>>[1], "style" | "toolbarStyle" | "listStyle" | "tabStyle" | "currentStyle" | "panelStyle">>>(true)
// StyleX is the browser's; the stack moves a screen reader to a screen that comes to the top, so there's no focus to ask for
parity<Accepts<PageHeaderOptions<never>, Omit<Parameters<typeof WebPageHeader<never>>[1], "titleStyle" | "focus">>>(true)
// StyleX is the browser's; text on a phone sits in a text element, so children are views
parity<Accepts<ScrollAreaOptions<never>, Omit<WebScrollAreaOptions<never, never>, "style">>>(true)

// left out: the rail (the phone's tab bar), the brand slot and the actions on its row, stored widths, keyboard shortcuts and the
// agent are a desktop's; the document tabs are the phone's `tabs`, a native control under the bar; `sidebarId` places the browser's drawer button, which the phone's bar always has;
// the panel opens as a sheet, so it has no ⌘. toggle and always its own header; a phone's `reorder` also carries the lifted row
parity<Accepts<AppFrameOptions<never>, Omit<WebAppFrameOptions<never, never, never, never, never, never, never, never, never>,
	"agentId" | "rail" | "sidebarHeader" | "sidebarActions" | "storageKey" | "shortcuts" | "sidebarId" | "panel" | "tabs" | "reorder">>>(true)

const Message = UiSchema.TaggedEnum({
	ChangedTab: { tab: Schema.String },
	PressedBack: {},
	PressedPlace: { id: Schema.String },
})

const Screen = Native.component({
	name: "Screen",
	props: Schema.Struct({ variant: Schema.optional(Schema.Literals(["segmented", "underline"])), shared: Schema.optional(Schema.Boolean) }),
	model: Schema.Struct({ tab: Schema.String, backs: Schema.Number, place: Schema.String }),
	message: Message,
	reads: { theme: themeSource },
}).make({
	init: () => ({ tab: "open", backs: 0, place: "home" }),
	update: {
		ChangedTab: ($, { tab }) => $.evolve({ tab: () => tab }),
		PressedBack: ($) => $.evolve({ backs: (n) => n + 1 }),
		PressedPlace: ($, { id }) => $.evolve({ place: () => id }),
	},
	view: (h, model) =>
		h.view.children(
			PageHeader(h, {
				title: "Checkout redesign",
				description: "Owned by Design",
				back: { label: "Projects", onPress: Message.PressedBack() },
				metadata: h.text.children("12 issues"),
			}),
			Tabs(h, {
				label: "Views",
				value: model.tab,
				...(h.props.variant === undefined ? {} : { variant: h.props.variant }),
				...(h.props.shared === true ? { panelMode: "shared" as const } : {}),
				items: [
					{ value: "open", label: "Open", count: 4, keepMounted: true },
					{ value: "done", label: "Done" },
					{ value: "later", label: "Later", disabled: true },
				],
				onChange: (tab) => Message.ChangedTab({ tab }),
				panel: (tab) => h.text.children(`panel ${tab}`),
			}),
			ScrollArea(h, { label: "Members", children: h.text.children(`backs ${model.backs}`) }),
			TabBar(h, {
				current: model.place,
				onPress: (id) => Message.PressedPlace({ id }),
				items: [
					{ id: "home", label: "Home", icon: "chat" },
					{ id: "activity", label: "Activity", icon: "bell", count: 3, noun: "mention" },
					{ id: "you", label: "You", icon: "person", dot: true },
				],
			}),
		),
})

const light = themeFor({ name: "default", scheme: "light", reduceMotion: false, fonts: {} })
const dark = themeFor({ name: "default", scheme: "dark", reduceMotion: false, fonts: {} })
const tap = { x: 0, y: 0 }

describe("native navigation and layout", () => {
	it("Tabs: a named tab list, the current tab selected and raised, counts read with their label", () => {
		const s = Scene.start(Screen, {})
		s.expect(role("tablist", { name: "Views" })).toExist()
		const open = s.get(role("button", { name: "Open 4" }))
		expect(styleOf(open).accessibilityState).toEqual({ selected: true })
		expect(styleOf(open).backgroundColor).toBe(light.color.panel)
		expect(styleOf(s.get(role("button", { name: "Later" }))).accessibilityState).toEqual({ selected: false, disabled: true })
		expect(() => s.fire(role("button", { name: "Later" }), "press", tap)).toThrow(/nothing handles/u)
	})

	it("Tabs: a press picks, the new panel shows and a kept panel stays mounted but hidden", () => {
		const s = Scene.start(Screen, {})
		s.expect(role("tabpanel", { name: "Open" })).toExist()
		s.expect(role("tabpanel", { name: "Done" })).toBeAbsent()
		s.fire(role("button", { name: "Done" }), "press", tap)
		s.expect(Locator.text("panel done")).toExist()
		expect(styleOf(s.get(role("button", { name: "Done" }))).accessibilityState).toEqual({ selected: true })
		const kept = s.get(role("tabpanel", { name: "Open" }))
		expect(styleOf(kept).display).toBe("none")
		expect(styleOf(kept).accessibilityElementsHidden).toBe(true)
	})

	it("Tabs: one shared panel follows the pick; underline marks the current tab with a bar", () => {
		const shared = Scene.start(Screen, { shared: true })
		shared.fire(role("button", { name: "Done" }), "press", tap)
		shared.expect(role("tabpanel")).toHaveCount(1)
		shared.expect(Locator.text("panel done")).toExist()

		const under = Scene.start(Screen, { variant: "underline" })
		expect(styleOf(under.get(role("button", { name: "Open 4" }))).borderBottomColor).toBe(light.color.fg)
	})

	it("PageHeader: the title is a heading, and the back button names the screen under it", () => {
		const s = Scene.start(Screen, {})
		s.expect(role("heading", { name: "Checkout redesign" })).toExist()
		s.expect(Locator.text("Owned by Design")).toExist()
		s.expect(Locator.text("12 issues")).toExist()
		s.fire(role("button", { name: "Back to Projects" }), "press", tap)
		s.expect(Locator.text("backs 1")).toExist()
	})

	it("ScrollArea: a named region that keeps taps while the keyboard is up", () => {
		const s = Scene.start(Screen, {})
		const area = s.get(role("region", { name: "Members" }))
		expect(styleOf(area).keyboardShouldPersistTaps).toBe("handled")
		expect(styleOf(area).fadingEdgeLength).toEqual({ start: 0, end: 24 })
	})

	it("TabBar: each place a tab, the current one selected, a count read with its noun", () => {
		const s = Scene.start(Screen, {})
		expect(styleOf(s.get(role("button", { name: "Home" }))).accessibilityState).toEqual({ selected: true })
		const activity = role("button", { name: "Activity, 3 mentions" })
		expect(styleOf(s.get(activity)).accessibilityState).toEqual({ selected: false })
		s.fire(activity, "press", tap)
		expect(styleOf(s.get(activity)).accessibilityState).toEqual({ selected: true })
		expect(styleOf(s.get(Locator.text("Activity"))).color).toBe(light.color.accent)
		// on iOS a tab's name keeps its size at large text, so five still fit the bar
		expect(styleOf(s.get(Locator.text("Home"))).maxFontSizeMultiplier).toBe(1)
	})

	it("draws in the scheme the theme provider shares", () => {
		const s = Scene.start(Screen, {})
		s.shared(themeSource.provider, { name: "default", scheme: "dark", reduceMotion: false, fonts: {} })
		expect(styleOf(s.get(role("button", { name: "Open 4" }))).backgroundColor).toBe(dark.color.panel)
	})
})

// ---- The frame, over a router's stack -------------------------------------------------------------

const AppRoute = Route.union({
	Inbox: Route.make("/"),
	Issues: Route.make("/issues"),
	Issue: Route.make("/issues/:id", { params: { id: Schema.String } }),
	You: Route.make("/you"),
	Settings: Route.make("/settings"),
})
type AppRoute = typeof AppRoute.Type

const inbox = { id: "inbox", label: "Inbox", href: "/", icon: "inbox", count: 2 } as const
const issues = { id: "issues", label: "Issues", href: "/issues", icon: "issues" } as const
const you = { id: "you", label: "You", href: "/you", icon: "person" } as const
const sections: ReadonlyArray<FrameSection> = [
	{ items: [inbox, issues] },
	{ label: "Workspace", items: [{ id: "settings", label: "Settings", href: "/settings", icon: "settings" }] },
]
const titleOf = (route: AppRoute) =>
	AppRoute.match(route, { Inbox: () => "Inbox", Issues: () => "Issues", Issue: ({ params }) => `ENG-${params.id}`, You: () => "You", Settings: () => "Settings" })
const linkOf = (route: AppRoute) =>
	AppRoute.match(route, { Inbox: () => "inbox", Issues: () => "issues", Issue: () => "issues", You: () => "you", Settings: () => "settings" })

// a screen pushes the next with the Router's own Command, as a template's pages do, and puts Select
// in the bar, which turns to Cancel while it selects
const IssueListMessage = UiSchema.TaggedEnum({ Opened: {}, PressedSelect: {} })
const IssueList = Native.component({
	name: "IssueList",
	props: Schema.Struct({}),
	model: Schema.Struct({ selecting: Schema.Boolean }),
	message: IssueListMessage,
	reads: {
		bar: {
			provider: ScreenActions,
			optional: true,
			report: (model) => [{ id: "select", label: model.selecting ? "Cancel" : "Select", tone: model.selecting ? ("primary" as const) : undefined }],
			onChange: ({ pressed }) => (pressed?.action === "select" ? IssueListMessage.PressedSelect() : undefined),
		},
	},
}).make({
	init: () => ({ selecting: false }),
	update: {
		Opened: ($) => $.run(Router.push(AppRoute, AppRoute.Issue({ params: { id: "7" } })).pipe(Command.asNoop)),
		PressedSelect: ($) => $.evolve({ selecting: (on) => !on }),
	},
	view: (h, model) =>
		h.view.children(
			Pressable(h, { onPress: IssueListMessage.Opened() }).prop("role", "link").prop("accessibilityLabel", "Open ENG-7").children(h.text.children("ENG-7")),
			h.text.children(model.selecting ? "selecting" : "not selecting"),
		),
})

// a pushed screen with a button of its own: each press of Edit counts
const IssueMessage = UiSchema.TaggedEnum({ PressedEdit: {} })
const IssueScreen = Native.component({
	name: "IssueScreen",
	props: Schema.Struct({ id: Schema.String }),
	model: Schema.Struct({ edits: Schema.Number }),
	message: IssueMessage,
	reads: {
		bar: {
			provider: ScreenActions,
			optional: true,
			report: () => [{ id: "edit", label: "Edit" }],
			onChange: ({ pressed }) => (pressed?.action === "edit" ? IssueMessage.PressedEdit() : undefined),
		},
	},
}).make({
	init: () => ({ edits: 0 }),
	update: { PressedEdit: ($) => $.evolve({ edits: (n) => n + 1 }) },
	view: (h, model) => h.view.children(h.text.children(`issue ${h.props.id}`), h.text.children(`edits ${model.edits}`)),
})

const AppMessage = UiSchema.TaggedEnum({
	Navigated: { navigation: RouterStack.Navigation(AppRoute) },
	ChangedDrawer: { open: Schema.Boolean },
	PressedBack: {},
	Opened: { href: Schema.String },
})

const App = Native.component({
	name: "App",
	props: Schema.Struct({ stack: RouterStack.Stack(AppRoute) }),
	model: Schema.Struct({ stack: RouterStack.Stack(AppRoute), drawer: Schema.Boolean }),
	message: AppMessage,
	reads: { theme: themeSource },
}).make({
	init: ($) => ({ stack: $.props.stack, drawer: false }),
	update: {
		Navigated: ($, { navigation }) => $.set({ stack: RouterStack.follow(AppRoute, $.model.stack, navigation), drawer: false }),
		ChangedDrawer: ($, { open }) => $.evolve({ drawer: () => open }),
		PressedBack: ($) => $.run(Router.Back.make().pipe(Command.asNoop)),
		Opened: ($, { href }) => Option.match(AppRoute.parse(href), { onNone: () => $.model, onSome: (route) => $.run(Router.push(AppRoute, route).pipe(Command.asNoop)) }),
	},
	subscriptions: ({ model }) => [RouterStack.subscription(AppRoute, model.stack, (navigation) => AppMessage.Navigated({ navigation }))],
	view: (h, model) => {
		const top = model.stack[model.stack.length - 1]!.route
		const under = model.stack[model.stack.length - 2]?.route
		return AppFrame(h, {
			app: { name: "Northstar", mark: "N", href: "/" },
			sections,
			tabBar: [inbox, issues, you],
			current: linkOf(top),
			title: titleOf(top),
			// signing out here opens You, so the test can see it was heard
			account: {
				name: "Ada Park",
				meta: "ada@northstar.dev",
				signOut: AppMessage.Opened({ href: "/you" }),
				workspace: { id: "hq", name: "Northstar HQ" },
				workspaces: [{ id: "hq", name: "Northstar HQ" }, { id: "orbit", name: "Orbit" }],
				// switching here opens You too
				switched: () => AppMessage.Opened({ href: "/you" }),
			},
			navigate: (href) => AppMessage.Opened({ href }),
			drawer: { open: model.drawer, onOpenChange: (open) => AppMessage.ChangedDrawer({ open }) },
			back: under === undefined || top._tag !== "Issue" ? undefined : { onPress: AppMessage.PressedBack(), label: titleOf(under) },
			actions: h.text.children("app actions"),
			main: Stack(h, {
				entries: model.stack,
				// each screen reports its own bar buttons; the top one's show
				screen: (s, entry) =>
					screenActions(s, {
						entry,
						top: entry.id === model.stack.at(-1)?.id,
						view: () =>
							AppRoute.match(entry.route, {
								Issues: () => IssueList(s, { key: "issues" }),
								Issue: ({ params }) => IssueScreen(s, { key: "issue", props: { id: params.id } }),
								Inbox: () => s.text.children("inbox screen"),
								You: () => s.text.children("you screen"),
								Settings: () => s.text.children("settings screen"),
							}),
					}),
			}),
		})
	},
})

const stateOf = (node: unknown) => (node as { readonly props?: { readonly accessibilityState?: unknown } }).props?.accessibilityState

const run = <A, E>(effect: Effect.Effect<A, E, unknown>) =>
	runOnHost((effect as Effect.Effect<A, E, Scope.Scope | TestHost.TestHost | Router.Services>).pipe(Effect.provide(RouterStack.layer({ routes: AppRoute }))))

describe("native app frame", () => {
	it("a back name that would run into the middle title reads Back, and the title keeps clear of it", () => {
		expect(barBack("Issues", "Back").label).toBe("Issues")
		expect(barBack("Northwind Labs", "Back").label).toBe("Back")
		expect(barBack("設定とプロフィール", "戻る").label).toBe("戻る")
		expect(barBack(undefined, "Back")).toEqual({ label: undefined, clear: 96 })
		// the title's box starts past the button, so the two never overlap
		const { clear } = barBack("Channels", "Back")
		expect(clear).toBeGreaterThanOrEqual(42 + 8 * 8.5)
	})

	it("draws the first screen with its title, the drawer's button and the tab bar", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(App, RouterStack.props(AppRoute))
				yield* play.expect(role("heading", { name: "Inbox" })).toExist()
				yield* play.expect(Locator.text("inbox screen")).toExist()
				yield* play.expect(role("button", { name: "Show navigation" })).toExist()
				yield* play.expect(role("button", { name: "Inbox, 2 items" })).toExist()
				expect(stateOf(play.root.get(role("button", { name: "Inbox, 2 items" })))).toEqual({ selected: true })
				yield* play.expect(role("main")).toExist()
			}),
		))

	it("a tab follows its route; a pushed screen leads with the way back, and Back pops it", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(App, RouterStack.props(AppRoute))
				yield* play.fire(role("button", { name: "Issues" }), "press", tap)
				yield* play.expect(role("heading", { name: "Issues" })).toExist()
				expect(stateOf(play.root.get(role("button", { name: "Issues" })))).toEqual({ selected: true })
				yield* play.fire(role("link", { name: "Open ENG-7" }), "press", tap)
				yield* play.expect(role("heading", { name: "ENG-7" })).toExist()
				yield* play.expect(Locator.text("issue 7")).toExist()
				yield* play.expect(role("button", { name: "Show navigation" })).toBeAbsent()
				yield* play.fire(role("button", { name: "Back to Issues" }), "press", tap)
				yield* play.expect(role("heading", { name: "Issues" })).toExist()
				expect((yield* Router.Router).location().index).toBe(1)
			}),
		))

	it("the top screen's own buttons take the bar's end, and a press reaches that screen", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(App, RouterStack.props(AppRoute))
				// a screen with none leaves the app's
				yield* play.expect(Locator.text("app actions")).toExist()
				yield* play.fire(role("button", { name: "Issues" }), "press", tap)
				yield* play.expect(role("button", { name: "Select" })).toExist()
				yield* play.expect(Locator.text("app actions")).toBeAbsent()
				yield* play.fire(role("button", { name: "Select" }), "press", tap)
				yield* play.expect(Locator.text("selecting")).toExist()
				yield* play.expect(role("button", { name: "Cancel" })).toExist()
				// a pushed screen's replace them; the covered one's don't show
				yield* play.fire(role("link", { name: "Open ENG-7" }), "press", tap)
				yield* play.expect(role("button", { name: "Edit" })).toExist()
				yield* play.expect(role("button", { name: "Cancel" })).toBeAbsent()
				yield* play.fire(role("button", { name: "Edit" }), "press", tap)
				yield* play.fire(role("button", { name: "Edit" }), "press", tap)
				yield* play.expect(Locator.text("edits 2")).toExist()
				// the screen under still selects: the presses went to the top one only
				yield* play.fire(role("button", { name: /^Back/u }), "press", tap)
				yield* play.expect(role("button", { name: "Cancel" })).toExist()
				yield* play.expect(Locator.text("selecting")).toExist()
			}),
		))

	it("the drawer lists the app's links and account, and closes as a link opens its screen", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(App, RouterStack.props(AppRoute))
				yield* play.fire(role("button", { name: "Show navigation" }), "press", tap)
				yield* play.expect(role("heading", { name: "Northstar" })).toExist()
				yield* play.expect(role("heading", { name: "Workspace" })).toExist()
				yield* play.expect(Locator.text("Northstar HQ")).toExist()
				expect(stateOf(play.root.get(role("link", { name: "Inbox, 2" })))).toEqual({ selected: true })
				yield* play.fire(role("link", { name: "Settings" }), "press", tap)
				yield* play.expect(role("heading", { name: "Settings" })).toExist()
				yield* play.expect(Locator.text("settings screen")).toExist()
				yield* play.expect(role("heading", { name: "Northstar" })).toBeAbsent()
			}),
		))

	it("the drawer's account row opens a sheet whose Sign out the app hears", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(App, RouterStack.props(AppRoute))
				yield* play.fire(role("button", { name: "Show navigation" }), "press", tap)
				yield* play.fire(role("button", { name: "Northstar HQ, account menu" }), "press", tap)
				yield* play.expect(role("menuitem", { name: "Sign out" })).toExist()
				yield* play.fire(role("menuitem", { name: "Sign out" }), "press", tap)
				yield* play.expect(Locator.text("you screen")).toExist()
			}),
		))

	it("the drawer's workspace menu switches workspaces", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(App, RouterStack.props(AppRoute))
				yield* play.fire(role("button", { name: "Show navigation" }), "press", tap)
				yield* play.fire(role("button", { name: "Northstar HQ, account menu" }), "press", tap)
				yield* play.fire(Locator.text("Orbit"), "press", tap)
				yield* play.expect(Locator.text("you screen")).toExist()
			}),
		))
})

// ---- The browser's regions, on a phone: places in the tab bar, records in the drawer, views under the bar
const ViewsMessage = UiSchema.TaggedEnum({ PickedView: { view: Schema.String }, ChangedDrawer: { open: Schema.Boolean } })

const Views = Native.component({
	name: "Views",
	model: Schema.Struct({ view: Schema.String, drawer: Schema.Boolean }),
	message: ViewsMessage,
	reads: { theme: themeSource },
}).make({
	init: () => ({ view: "overview", drawer: false }),
	update: {
		PickedView: ($, { view }) => $.evolve({ view: () => view }),
		ChangedDrawer: ($, { open }) => $.evolve({ drawer: () => open }),
	},
	view: (h, model) =>
		AppFrame(h, {
			app: { name: "Northwind", mark: "N", href: "/" },
			sections: [{ label: "Customers", items: [{ id: "harbor", label: "Harbor Freight", href: "/customers/harbor" }] }],
			tabBar: [{ id: "home", label: "Home", href: "/", icon: "grid" }, { id: "search", label: "Search", href: "/search", icon: "search" }],
			current: "harbor",
			currentTab: "home",
			title: "Harbor Freight",
			drawer: { open: model.drawer, onOpenChange: (open) => ViewsMessage.ChangedDrawer({ open }) },
			tabs: SegmentedControl(h, { label: "View", value: model.view, onChange: (view) => ViewsMessage.PickedView({ view }),
				options: [{ value: "overview", label: "Overview" }, { value: "invoices", label: "Invoices" }] }),
			main: h.text.children(`${model.view} view`),
		}),
})

describe("native app frame regions", () => {
	it("draws the page's views under the bar, and the tab bar keeps its own place", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Views, {})
				yield* play.expect(role("radiogroup", { name: "View" })).toExist()
				expect(stateOf(play.root.get(role("button", { name: "Home" })))).toEqual({ selected: true })
				yield* play.fire(role("radio", { name: "Invoices" }), "press", tap)
				yield* play.expect(Locator.text("invoices view")).toExist()
				yield* play.fire(role("button", { name: "Show navigation" }), "press", tap)
				expect(stateOf(play.root.get(role("link", { name: "Harbor Freight" })))).toEqual({ selected: true })
			}),
		))
})

// ---- The sidebar, in a drawer ----------------------------------------------------------------------

const navSections: ReadonlyArray<NavSection> = [
	{ id: "top", items: [{ id: "inbox", label: "Inbox", href: "/inbox", count: 3, countLabel: "unread" }] },
	{
		id: "teams",
		title: "Teams",
		add: "New team",
		items: [
			{ id: "eng", label: "Engineering", hasChildren: true, attention: true, actions: [{ id: "leave", label: "Leave team", consequential: true }, { id: "archive", label: "Archive", disabled: "Only owners can archive" }] },
			{ id: "web", label: "Web", parent: "eng", badge: "Guest" },
			{ id: "design", label: "Design", muted: true },
		],
	},
]

const SideMessage = UiSchema.TaggedEnum({ Heard: { event: Schema.String } })

const Side = Native.component({
	name: "Side",
	props: Schema.Struct({ current: Schema.optional(Schema.String) }),
	model: Schema.Array(Schema.String),
	message: SideMessage,
	reads: { theme: themeSource },
}).make({
	init: () => [],
	update: { Heard: ($, { event }) => $.set([...$.model, event]) },
	view: (h, heard) =>
		h.view.children(
			Nav(h, {
				props: { label: "Workspace", sections: navSections, ...(h.props.current === undefined ? {} : { current: h.props.current }) },
				onEmit: (event) => SideMessage.Heard({ event: "action" in event ? `${event._tag} ${event.id} ${event.action}` : "id" in event ? `${event._tag} ${event.id}` : `${event._tag} ${event.section}` }),
			}),
			h.text.children(`heard ${heard.join("; ")}`),
		),
})

const propsOf = (node: unknown) => (node as { readonly props: Readonly<Record<string, unknown>> }).props

describe("native sidebar", () => {
	it("draws a named navigation: links with their counts, titled sections, and an item's state", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Side, { current: "web" })
				yield* play.expect(role("navigation", { name: "Workspace" })).toExist()
				yield* play.expect(role("link", { name: "Inbox, 3 unread" })).toExist()
				// the current item's parent opens, so the current item shows
				expect(stateOf(play.root.get(role("button", { name: "Web, Guest" })))).toEqual({ selected: true })
				expect(stateOf(play.root.get(role("button", { name: "Engineering, needs you" })))).toEqual({ selected: false, expanded: true })
				yield* play.expect(role("button", { name: "New team" })).toExist()
			}),
		))

	it("opens and closes an item, folds a section, and reports what the app does", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Side, {})
				yield* play.expect(role("button", { name: "Web, Guest" })).toBeAbsent()
				yield* play.fire(role("button", { name: "Engineering" }), "press", tap)
				yield* play.expect(role("button", { name: "Web, Guest" })).toExist()
				yield* play.fire(role("button", { name: "Web, Guest" }), "press", tap)
				yield* play.fire(role("button", { name: "New team" }), "press", tap)
				yield* play.expect(Locator.text("heard RequestedExpand eng; RequestedOpen web; RequestedAdd teams")).toExist()
				yield* play.fire(role("button", { name: "Teams" }), "press", tap)
				yield* play.expect(role("button", { name: "Design" })).toBeAbsent()
			}),
		))

	it("a long press lists an item's actions in a sheet; a disabled one says why", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Side, {})
				yield* play.fire(role("button", { name: "Engineering, needs you" }), "longPress", tap)
				yield* play.expect(role("heading", { name: "Engineering" })).toExist()
				expect(propsOf(play.root.get(role("menuitem", { name: "Archive" }))).accessibilityHint).toBe("Only owners can archive")
				yield* play.fire(role("menuitem", { name: "Leave team" }), "press", tap)
				yield* play.expect(Locator.text("heard RequestedAction eng leave")).toExist()
				yield* play.expect(role("menuitem", { name: "Leave team" })).toBeAbsent()
			}),
		))
})

// A pushed settings screen of inset groups: its bar is the gray the status bar's strip is, in dark too
const GroundScreen = Native.component({ name: "GroundScreen", props: Schema.Struct({}), model: Schema.Null, message: Message, reads: { theme: themeSource } }).make({
	init: () => null,
	update: { ChangedTab: ($) => $.model, PressedBack: ($) => $.model, PressedPlace: ($) => $.model },
	view: (h) => AppFrame(h, { app: { name: "Design", mark: "D", href: "/" }, sections: [], current: undefined, title: "Notifications", back: { onPress: Message.PressedBack(), label: "Settings" }, ground: "grouped", main: h.text.children("groups") }),
})

describe("native app frame on a gray ground", () => {
	it("draws the bar of a pushed screen the gray of its ground, without a seam under the status bar", () => {
		for (const theme of [light, dark]) {
			const s = Scene.start(GroundScreen, {})
			s.shared(themeSource.provider, { name: "default", scheme: theme.scheme, reduceMotion: false, fonts: {} })
			const all = s.all(Locator.make("all", (root) => Locator.elements(root)))
			// the strip behind the status bar, and the bar under it
			const strip = all.find((n) => styleOf(n).position === "absolute" && styleOf(n).pointerEvents === "none" && styleOf(n).backgroundColor !== undefined)
			const bar = all.find((n) => n.tag === "view" && styleOf(n).minHeight !== undefined && styleOf(n).borderBottomWidth !== undefined)
			expect(styleOf(strip!).backgroundColor).toBe(theme.color.grouped)
			expect(styleOf(bar!).backgroundColor).toBe(styleOf(strip!).backgroundColor)
		}
	})
})

// A pushed screen with three buttons at the bar's end and a title too long for the middle
const icon = <M>(s: Native.H<M>, name: string) => Pressable(s, {}).key(name).prop("role", "button").prop("accessibilityLabel", name).style({ width: 44, height: 44 })
const CrowdedBar = Native.component({ name: "CrowdedBar", props: Schema.Struct({}), model: Schema.Null, message: Message, reads: { theme: themeSource } }).make({
	init: () => null,
	update: { ChangedTab: ($) => $.model, PressedBack: ($) => $.model, PressedPlace: ($) => $.model },
	view: (h) =>
		AppFrame(h, {
			app: { name: "Design", mark: "D", href: "/" },
			sections: [],
			current: undefined,
			title: "Quarterly planning for the platform team",
			back: { onPress: Message.PressedBack(), label: "Projects" },
			actions: [icon(h, "Search"), icon(h, "Filter"), icon(h, "More")],
			main: h.text.children("page"),
		}),
})

describe("native app frame bar title", () => {
	it("keeps a long title between the bar's buttons, cut short with an ellipsis, however many there are", () => {
		const s = Scene.start(CrowdedBar, {})
		const title = s.get(role("heading", { name: "Quarterly planning for the platform team" }))
		expect(styleOf(title).numberOfLines).toBe(1)
		// the title's box sits in the row between the two ends, not over them
		const all = s.all(Locator.make("all", (root) => Locator.elements(root)))
		const box = all.find((n) => n.children?.includes(title))!
		expect(styleOf(box).position).toBeUndefined()
		expect(styleOf(box).flex).toBe(1)
		const row = all.find((n) => n.children?.includes(box))!
		const [start, middle, end] = row.children as ReadonlyArray<Locator.Node>
		expect(middle).toBe(box)
		expect(Locator.elements(start!).some((n) => styleOf(n).accessibilityLabel === "Back to Projects")).toBe(true)
		expect(["Search", "Filter", "More"].every((name) => Locator.elements(end!).some((n) => styleOf(n).accessibilityLabel === name))).toBe(true)
		// both ends are as wide as the wider, so the title stays in the bar's middle
		expect(styleOf(start!).minWidth).toBe(styleOf(end!).minWidth)
	})

	it("makes room for a screen's worded buttons", () => {
		expect(barEnd([])).toBe(96)
		expect(barEnd(["Done"])).toBe(96)
		expect(barEnd(["Discard", "Save"])).toBeGreaterThan(96)
		expect(barEnd(["Discard", "Save"])).toBeGreaterThanOrEqual(7 * 8.5 + 24 + 4 * 8.5 + 24)
	})
})

// ---- The drawer's links and toasts, and a link in text: what a long press offers ----------------------

const LinkMenuMessage = UiSchema.TaggedEnum({
	ChangedDrawer: { open: Schema.Boolean },
	ChangedMenu: { menu: ContextMenuState },
	Picked: { link: Schema.String, value: Schema.String },
	HeldMention: {},
	OpenedMention: {},
})
const triage = { id: "view:triage", label: "Triage", href: "/issues", icon: "issues" } as const
const LinkMenuApp = Native.component({
	name: "LinkMenuApp",
	props: Schema.Struct({ stack: RouterStack.Stack(AppRoute) }),
	model: Schema.Struct({ drawer: Schema.Boolean, menu: ContextMenuState, said: Schema.Array(Schema.String) }),
	message: LinkMenuMessage,
	reads: { theme: themeSource },
}).make({
	init: () => ({ drawer: false, menu: contextMenuClosed, said: [] }),
	update: {
		ChangedDrawer: ($, { open }) => $.evolve({ drawer: () => open }),
		ChangedMenu: ($, { menu }) => $.evolve({ menu: () => menu }),
		Picked: ($, { link, value }) => $.evolve({ menu: () => contextMenuClosed, said: (s) => [...s, `${value} ${link}`] }),
		HeldMention: ($) => $.evolve({ said: (s) => [...s, "held mention"] }),
		OpenedMention: ($) => $.evolve({ said: (s) => [...s, "opened mention"] }),
	},
	view: (h, model) =>
		AppFrame(h, {
			app: { name: "Northstar", mark: "N", href: "/" },
			// a saved view takes actions; a place, such as Inbox, takes none
			sections: [{ items: [inbox] }, { label: "Views", items: [triage] }],
			current: "inbox",
			title: "Inbox",
			drawer: { open: model.drawer, onOpenChange: (open) => LinkMenuMessage.ChangedDrawer({ open }) },
			overlay: h.text.children("a toast"),
			linkMenu: {
				state: model.menu,
				onStateChange: (menu) => LinkMenuMessage.ChangedMenu({ menu }),
				entries: (link) => (link.id.startsWith("view:") ? [{ _tag: "Item", value: "open", label: "Open" }, { _tag: "Item", value: "copy", label: "Copy link" }] : []),
				onSelect: (event, link) => (event._tag === "RequestedPick" ? LinkMenuMessage.Picked({ link, value: event.value }) : undefined),
			},
			main: h.view.children(
				h.text.children(
					"Ask ",
					TextLink(h, h.text.key("mention").children("Ada"), LinkMenuMessage.OpenedMention(), LinkMenuMessage.HeldMention()),
				),
				h.text.children(model.said.join(", ")),
			),
		}),
})

describe("native drawer and links: long press, toasts", () => {
	it("a drawer link with actions lists them on a long press, and a pick reaches the app with the link", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(LinkMenuApp, RouterStack.props(AppRoute))
				yield* play.fire(role("button", { name: "Show navigation" }), "press", tap)
				const marked = () => styleOf(play.root.get(role("link", { name: "Triage" }))).backgroundColor
				const resting = marked()
				yield* play.fire(role("link", { name: "Triage" }), "longPress", tap)
				yield* play.expect(role("menuitem", { name: "Open" })).toExist()
				// the held row stays marked while its actions are open
				expect(marked()).not.toBe(resting)
				yield* play.fire(role("menuitem", { name: "Copy link" }), "press", tap)
				yield* play.expect(role("menuitem", { name: "Copy link" })).toBeAbsent()
				yield* play.expect(Locator.text("copy view:triage")).toExist()
			}),
		))

	it("the open drawer covers the page, so the toasts move onto it, and back as it closes", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(LinkMenuApp, RouterStack.props(AppRoute))
				yield* play.expect(Locator.text("a toast").pipe(Locator.inside(role("main")))).toExist()
				yield* play.fire(role("button", { name: "Show navigation" }), "press", tap)
				yield* play.expect(Locator.text("a toast").pipe(Locator.inside(role("main")))).toBeAbsent()
				expect(play.root.all(Locator.text("a toast"))).toHaveLength(1)
				yield* play.fire(role("button", { name: "Close" }), "press", tap)
				yield* play.expect(Locator.text("a toast").pipe(Locator.inside(role("main")))).toExist()
			}),
		))

	it("a drawer link without actions takes no long press", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(LinkMenuApp, RouterStack.props(AppRoute))
				yield* play.fire(role("button", { name: "Show navigation" }), "press", tap)
				const props = (play.root.get(role("link", { name: "Inbox, 2" })) as { readonly props?: Record<string, unknown> }).props ?? {}
				expect(props["onLongPress"]).toBeUndefined()
				expect(play.root.model()?.menu.open).toBe(false)
			}),
		))

	it("a link in text sends its long press, and a tap still opens it", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(LinkMenuApp, RouterStack.props(AppRoute))
				yield* play.fire(role("link", { name: "Ada" }), "longPress", tap)
				yield* play.fire(role("link", { name: "Ada" }), "press", tap)
				yield* play.expect(Locator.text("held mention, opened mention")).toExist()
			}),
		))
})
