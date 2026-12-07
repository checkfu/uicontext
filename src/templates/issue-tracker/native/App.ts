import { Stack } from "@effect/ui-native/kit/Stack"
import * as Native from "@effect/ui-native/Native"
import { Command, Component, Router, RouterStack, UiSchema } from "effect/ui"
import { Layer, Option, Schema } from "effect"
import type * as View from "effect/ui/View"
import { AsyncResult } from "effect/reactivity"
import { Value } from "../../../domain/Record.ts"
import { AppFrame, type FrameSection } from "../../../native/AppFrame.ts"
import { Button } from "../../../native/Button.ts"
import { Icon } from "../../../native/Icon.ts"
import { ThemeProvider, themeSource } from "../../../native/Theme.ts"
import { Toaster } from "../../../native/Toast.ts"
import { localeSource } from "../../../locale/key.ts"
import { clock, sampleNow } from "../../shared/clock.ts"
import { me } from "../domain/Issue.ts"
import { teamOf, teams } from "../domain/Workspace.ts"
import { GetIssue } from "../queries/GetIssue.ts"
import { GetWorkspace } from "../queries/GetWorkspace.ts"
import { ListIssues } from "../queries/ListIssues.ts"
import { ListViews } from "../queries/ListViews.ts"
import { IssueTrackerRoute, MINE } from "../routes.ts"
import { IssuesLive } from "../services/Issues.ts"
import { CreateIssue, EditIssue } from "./commands.ts"
import { IssueScreen } from "./screens/Issue.ts"
import { IssueList } from "./screens/IssueList.ts"
import { NewIssue } from "./screens/NewIssue.ts"

// The task manager on a phone: a stack of screens over the same routes, queries and service as the
// browser's. A list is the bottom screen and an issue pushes over it; the tab bar holds All issues
// and My issues, and the drawer the teams and saved views. New issue is on every screen's bar.

const TrackerMessage = UiSchema.TaggedEnum({
	Navigated: { navigation: RouterStack.Navigation(IssueTrackerRoute) },
	Ticked: { now: Schema.String },
	ChangedDrawer: { open: Schema.Boolean },
	PressedBack: {},
	Opened: { href: Schema.String },
	PressedNewIssue: {},
	ClosedNewIssue: {},
	CreatedIssue: { id: Schema.String },
	/** the toast's Open, on a new issue */
	PressedOpenIssue: { id: Schema.String },
})

const TrackerModel = Schema.Struct({
	stack: RouterStack.Stack(IssueTrackerRoute),
	now: Schema.String,
	drawer: Schema.Boolean,
	/** the new issue's starting values while its sheet is open, with a count that names each opening */
	creating: Schema.NullOr(Schema.Struct({ values: Schema.Record(Schema.String, Value), n: Schema.Number })),
	opened: Schema.Number,
})

const push = (route: IssueTrackerRoute) => Router.push(IssueTrackerRoute, route).pipe(Command.asNoop)

const topOf = (stack: RouterStack.Stack<IssueTrackerRoute>) => stack[stack.length - 1]!.route

/** The link a route lights up, in the drawer and the tab bar. */
const currentLink = (route: IssueTrackerRoute): string | undefined => {
	switch (route._tag) {
		case "Issues": return "issues"
		case "View": return `view:${route.params.view}`
		case "MyIssues": case "MyView": return "mine"
		case "Team": case "TeamView": return `team:${route.params.team}`
		default: return undefined
	}
}

const titleOf = (route: IssueTrackerRoute): string => {
	switch (route._tag) {
		case "MyIssues": case "MyView": return "My issues"
		case "Team": case "TeamView": return teamOf(route.params.team)?.name ?? "Team"
		case "Issue": return route.params.id
		default: return "Issues"
	}
}

/** Each route's screen. */
const screen = (s: Native.H<never>, route: IssueTrackerRoute, now: string) =>
	IssueTrackerRoute.match(route, {
		Issues: () => IssueList(s, { key: "list", props: { scope: { _tag: "All" }, view: null } }),
		View: ({ params }) => IssueList(s, { key: "list", props: { scope: { _tag: "All" }, view: params.view } }),
		Team: ({ params }) => IssueList(s, { key: "list", props: { scope: { _tag: "Team", team: params.team }, view: null } }),
		TeamView: ({ params }) => IssueList(s, { key: "list", props: { scope: { _tag: "Team", team: params.team }, view: params.view } }),
		MyIssues: () => IssueList(s, { key: "list", props: { scope: { _tag: "Mine" }, view: null } }),
		MyView: ({ params }) => IssueList(s, { key: "list", props: { scope: { _tag: "Mine" }, view: params.view } }),
		Issue: ({ params }) => IssueScreen(s, { key: `issue:${params.id}`, props: { id: params.id, now } }),
		// the inbox, triage, cycles and projects stay in the browser for now: a phone shows the issues
		Inbox: () => IssueList(s, { key: "list", props: { scope: { _tag: "Mine" }, view: null } }),
		Triage: () => IssueList(s, { key: "list", props: { scope: { _tag: "All" }, view: null } }),
		Cycles: () => IssueList(s, { key: "list", props: { scope: { _tag: "All" }, view: null } }),
		Cycle: () => IssueList(s, { key: "list", props: { scope: { _tag: "All" }, view: null } }),
		Projects: () => IssueList(s, { key: "list", props: { scope: { _tag: "All" }, view: null } }),
		Project: () => IssueList(s, { key: "list", props: { scope: { _tag: "All" }, view: null } }),
		NotFound: () => IssueList(s, { key: "list", props: { scope: { _tag: "All" }, view: null } }),
	})

/** What every screen needs, so the stack asks for all of it. */
type ServicesOf<C> = C extends View.Child<never, infer R> ? R : never
type ScreenServices = ServicesOf<ReturnType<typeof screen>>

const TrackerShell = Native.component({
	name: "TrackerShell",
	props: Schema.Struct({ stack: RouterStack.Stack(IssueTrackerRoute) }),
	model: TrackerModel,
	message: TrackerMessage,
	reads: { theme: themeSource, locale: localeSource },
	queries: { views: { query: ListViews, args: () => ({}) } },
}).make({
	init: ($) => ({ stack: $.props.stack, now: sampleNow, drawer: false, creating: null, opened: 0 }),
	update: {
		// a link from the drawer closes it as the screen changes
		Navigated: ($, { navigation }) => $.evolve({ stack: (stack) => RouterStack.follow(IssueTrackerRoute, stack, navigation), drawer: false }),
		Ticked: ($, { now }) => $.evolve({ now }),
		ChangedDrawer: ($, { open }) => $.evolve({ drawer: open }),
		PressedBack: ($) => $.run(Router.Back.make().pipe(Command.asNoop)),
		Opened: ($, { href }) => Option.match(IssueTrackerRoute.parse(href), { onNone: () => $.model, onSome: (route) => $.evolve({ drawer: false }).run(push(route)) }),
		PressedNewIssue: ($) => {
			const top = topOf($.model.stack)
			const values = top._tag === "Team" || top._tag === "TeamView" ? { team: top.params.team } : {}
			return $.evolve({ creating: { values, n: $.model.opened }, opened: (n) => n + 1, drawer: false })
		},
		ClosedNewIssue: ($) => $.evolve({ creating: null }),
		CreatedIssue: ($) => $.evolve({ creating: null }),
		PressedOpenIssue: ($, { id }) => $.run(push(IssueTrackerRoute.Issue({ params: { id } }))),
	},
	subscriptions: ({ model }) => [
		RouterStack.subscription(IssueTrackerRoute, model.stack, (navigation) => TrackerMessage.Navigated({ navigation })),
		clock((now) => TrackerMessage.Ticked({ now })),
	],
	view: (h, model) => {
		const top = topOf(model.stack)
		const views = AsyncResult.getOrElse(h.queries.views, () => []).filter((v) => !v.id.startsWith(MINE))
		const link = (route: IssueTrackerRoute) => IssueTrackerRoute.print(route)
		const places: FrameSection = { items: [
			{ id: "issues", label: views[0]?.label ?? "All issues", href: link(IssueTrackerRoute.Issues()), icon: "issues" },
			{ id: "mine", label: "My issues", href: link(IssueTrackerRoute.MyIssues()), icon: "person" },
		] }
		const sections: ReadonlyArray<FrameSection> = [
			places,
			{ label: "Views", items: views.slice(1).map((v) => ({ id: `view:${v.id}`, label: v.label, href: link(IssueTrackerRoute.View({ params: { view: v.id } })), icon: "grid" })) },
			{ label: "Teams", items: teams.map((t) => ({ id: `team:${t.id}`, label: t.name, href: link(IssueTrackerRoute.Team({ params: { team: t.id } })), dot: t.color })) },
		]
		return Toaster(h, {
			action: (toast) => (toast.id.startsWith("created:") ? { label: "Open", message: TrackerMessage.PressedOpenIssue({ id: toast.id.slice("created:".length) }) } : undefined),
			children: [
				AppFrame(h, {
					app: { name: "Northstar", mark: "N", href: link(IssueTrackerRoute.Issues()) },
					sections,
					tabBar: places.items,
					current: currentLink(top),
					title: titleOf(top),
					account: { name: me.name, meta: me.meta },
					navigate: (href) => TrackerMessage.Opened({ href }),
					drawer: { open: model.drawer, onOpenChange: (open) => TrackerMessage.ChangedDrawer({ open }) },
					...(model.stack.length > 1 ? { back: { onPress: TrackerMessage.PressedBack() } } : {}),
					actions: Button(h, { label: "New issue", iconOnly: true, emphasis: "ghost", icon: Icon(h, "plus", 20), onPress: TrackerMessage.PressedNewIssue(), testID: "new-issue" }),
					main: Stack(h, {
						entries: model.stack,
						screen: (s, { route }): Native.NoTextInput<never, ScreenServices> => screen(s, route, model.now),
					}),
				}),
				model.creating !== null && NewIssue(h, {
					key: `new:${model.creating.n}`,
					props: { values: model.creating.values },
					onEmit: { Created: ({ id }) => TrackerMessage.CreatedIssue({ id }), Closed: () => TrackerMessage.ClosedNewIssue() },
				}),
			],
		})
	},
})

const TrackerNoDeps = Native.component({
	name: "IssueTrackerNative",
	props: Schema.Struct({ stack: RouterStack.Stack(IssueTrackerRoute) }),
	model: Schema.Struct({}),
	message: Schema.Never,
}).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => ThemeProvider(h, { view: () => TrackerShell(h, { props: { stack: h.props.stack } }) }),
})

const services = Layer.mergeAll(ListIssues.layer, ListViews.layer, GetWorkspace.layer, GetIssue.layer, EditIssue.layer, CreateIssue.layer)

/** The root for a native entry: the stack comes from the Router the entry provides. */
export const IssueTrackerNative = TrackerNoDeps.pipe(Component.provide(services.pipe(Layer.provideMerge(IssuesLive))))
