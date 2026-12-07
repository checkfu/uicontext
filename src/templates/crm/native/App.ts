import { Stack } from "@effect/ui-native/kit/Stack"
import * as Native from "@effect/ui-native/Native"
import type * as View from "effect/ui/View"
import { Command, Component, Router, RouterStack, UiSchema } from "effect/ui"
import { Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { AppFrame, type FrameSection } from "../../../native/AppFrame.ts"
import { Button } from "../../../native/Button.ts"
import { Icon } from "../../../native/Icon.ts"
import { ThemeProvider, themeSource } from "../../../native/Theme.ts"
import { Toaster } from "../../../native/Toast.ts"
import { localeSource } from "../../../locale/key.ts"
import { clock, sampleNow } from "../../shared/clock.ts"
import { me } from "../domain/Crm.ts"
import { GetCompany } from "../queries/GetCompany.ts"
import { GetDeal } from "../queries/GetDeal.ts"
import { GetPerson } from "../queries/GetPerson.ts"
import { ListCompanies } from "../queries/ListCompanies.ts"
import { ListDeals } from "../queries/ListDeals.ts"
import { ListPeople } from "../queries/ListPeople.ts"
import { ListViews } from "../queries/ListViews.ts"
import { CrmRoute } from "../routes.ts"
import { CrmLive } from "../services/Crm.ts"
import { CreateDeal, EditRecord } from "./commands.ts"
import { NewDeal } from "./screens/NewDeal.ts"
import { CompanyScreen, DealScreen, PersonScreen } from "./screens/Record.ts"
import { Records } from "./screens/Records.ts"

// The CRM on a phone: a stack of screens over the same routes, queries and service as the browser's.
// The deals, companies and people are the tab bar; the drawer adds the deals' saved views. A record
// pushes over its list, and its related records over it. New deal is on every screen's bar.

const CrmMessage = UiSchema.TaggedEnum({
	Navigated: { navigation: RouterStack.Navigation(CrmRoute) },
	Ticked: { now: Schema.String },
	ChangedDrawer: { open: Schema.Boolean },
	PressedBack: {},
	Opened: { href: Schema.String },
	PressedNewDeal: {},
	ClosedNewDeal: {},
	CreatedDeal: { id: Schema.String },
	/** the toast's Open, on a new deal */
	PressedOpenDeal: { id: Schema.String },
})

const CrmModel = Schema.Struct({
	stack: RouterStack.Stack(CrmRoute),
	now: Schema.String,
	drawer: Schema.Boolean,
	/** a count that names each opening of the new deal's sheet; null while it's closed */
	creating: Schema.NullOr(Schema.Number),
	opened: Schema.Number,
})

const push = (route: CrmRoute) => Router.push(CrmRoute, route).pipe(Command.asNoop)

const topOf = (stack: RouterStack.Stack<CrmRoute>) => stack[stack.length - 1]!.route

/** The link a route lights up, in the drawer and the tab bar. */
const currentLink = (route: CrmRoute): string | undefined => {
	switch (route._tag) {
		case "DealsView": return `view:${route.params.view}`
		case "Companies": case "Company": return "companies"
		case "People": case "Person": return "people"
		default: return "deals"
	}
}

const titleOf = (route: CrmRoute): string => {
	switch (route._tag) {
		case "Deal": return "Deal"
		case "Companies": return "Companies"
		case "Company": return "Company"
		case "People": return "People"
		case "Person": return "Person"
		default: return "Deals"
	}
}

/** Each route's screen. */
const screen = (s: Native.H<never>, route: CrmRoute, now: string) =>
	CrmRoute.match(route, {
		Deals: () => Records(s, { key: "deals", props: { kind: "deal", view: null } }),
		DealsView: ({ params }) => Records(s, { key: "deals", props: { kind: "deal", view: params.view } }),
		Deal: ({ params }) => DealScreen(s, { key: `deal:${params.id}`, props: { id: params.id, now } }),
		Companies: () => Records(s, { key: "companies", props: { kind: "company", view: null } }),
		Company: ({ params }) => CompanyScreen(s, { key: `company:${params.id}`, props: { id: params.id, now } }),
		People: () => Records(s, { key: "people", props: { kind: "person", view: null } }),
		Person: ({ params }) => PersonScreen(s, { key: `person:${params.id}`, props: { id: params.id, now } }),
		// the board, inbox, tasks, reports and import stay in the browser for now: a phone shows
		// the deals, grouped by stage
		Pipeline: () => Records(s, { key: "deals", props: { kind: "deal", view: null } }),
		Inbox: () => Records(s, { key: "deals", props: { kind: "deal", view: null } }),
		Email: () => Records(s, { key: "deals", props: { kind: "deal", view: null } }),
		Tasks: () => Records(s, { key: "deals", props: { kind: "deal", view: null } }),
		Reports: () => Records(s, { key: "deals", props: { kind: "deal", view: null } }),
		Import: () => Records(s, { key: "deals", props: { kind: "deal", view: null } }),
		NotFound: () => Records(s, { key: "deals", props: { kind: "deal", view: null } }),
	})

/** What every screen needs, so the stack asks for all of it. */
type ServicesOf<C> = C extends View.Child<never, infer R> ? R : never
type ScreenServices = ServicesOf<ReturnType<typeof screen>>

const CrmShell = Native.component({
	name: "CrmShell",
	props: Schema.Struct({ stack: RouterStack.Stack(CrmRoute) }),
	model: CrmModel,
	message: CrmMessage,
	reads: { theme: themeSource, locale: localeSource },
	queries: { views: { query: ListViews, args: () => ({}) } },
}).make({
	init: ($) => ({ stack: $.props.stack, now: sampleNow, drawer: false, creating: null, opened: 0 }),
	update: {
		// a link from the drawer closes it as the screen changes
		Navigated: ($, { navigation }) => $.evolve({ stack: (stack) => RouterStack.follow(CrmRoute, stack, navigation), drawer: false }),
		Ticked: ($, { now }) => $.evolve({ now }),
		ChangedDrawer: ($, { open }) => $.evolve({ drawer: open }),
		PressedBack: ($) => $.run(Router.Back.make().pipe(Command.asNoop)),
		Opened: ($, { href }) => Option.match(CrmRoute.parse(href), { onNone: () => $.model, onSome: (route) => $.evolve({ drawer: false }).run(push(route)) }),
		PressedNewDeal: ($) => $.evolve({ creating: $.model.opened, opened: (n) => n + 1, drawer: false }),
		ClosedNewDeal: ($) => $.evolve({ creating: null }),
		CreatedDeal: ($) => $.evolve({ creating: null }),
		PressedOpenDeal: ($, { id }) => $.run(push(CrmRoute.Deal({ params: { id } }))),
	},
	subscriptions: ({ model }) => [
		RouterStack.subscription(CrmRoute, model.stack, (navigation) => CrmMessage.Navigated({ navigation })),
		clock((now) => CrmMessage.Ticked({ now })),
	],
	view: (h, model) => {
		const top = topOf(model.stack)
		const views = AsyncResult.getOrElse(h.queries.views, () => [])
		const link = (route: CrmRoute) => CrmRoute.print(route)
		const places: FrameSection = { items: [
			{ id: "deals", label: "Deals", href: link(CrmRoute.Deals()), icon: "target" },
			{ id: "companies", label: "Companies", href: link(CrmRoute.Companies()), icon: "building" },
			{ id: "people", label: "People", href: link(CrmRoute.People()), icon: "people" },
		] }
		const sections: ReadonlyArray<FrameSection> = [
			places,
			{ label: "Deal views", items: views.slice(1).map((v) => ({ id: `view:${v.id}`, label: v.label, href: link(CrmRoute.DealsView({ params: { view: v.id } })), icon: "grid" })) },
		]
		return Toaster(h, {
			action: (toast) => (toast.id.startsWith("created:") ? { label: "Open", message: CrmMessage.PressedOpenDeal({ id: toast.id.slice("created:".length) }) } : undefined),
			children: [
				AppFrame(h, {
					app: { name: "Ridgeline", mark: "R", href: link(CrmRoute.Deals()) },
					sections,
					tabBar: places.items,
					current: currentLink(top),
					title: titleOf(top),
					account: { name: me.name, meta: me.title },
					navigate: (href) => CrmMessage.Opened({ href }),
					drawer: { open: model.drawer, onOpenChange: (open) => CrmMessage.ChangedDrawer({ open }) },
					...(model.stack.length > 1 ? { back: { onPress: CrmMessage.PressedBack() } } : {}),
					actions: Button(h, { label: "New deal", iconOnly: true, emphasis: "ghost", icon: Icon(h, "plus", 20), onPress: CrmMessage.PressedNewDeal(), testID: "new-deal" }),
					main: Stack(h, {
						entries: model.stack,
						screen: (s, { route }): Native.NoTextInput<never, ScreenServices> => screen(s, route, model.now),
					}),
				}),
				model.creating !== null && NewDeal(h, {
					key: `new:${model.creating}`,
					props: { today: model.now },
					onEmit: { Created: ({ id }) => CrmMessage.CreatedDeal({ id }), Closed: () => CrmMessage.ClosedNewDeal() },
				}),
			],
		})
	},
})

const CrmNoDeps = Native.component({
	name: "CrmNative",
	props: Schema.Struct({ stack: RouterStack.Stack(CrmRoute) }),
	model: Schema.Struct({}),
	message: Schema.Never,
}).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => ThemeProvider(h, { view: () => CrmShell(h, { props: { stack: h.props.stack } }) }),
})

const services = Layer.mergeAll(
	ListDeals.layer, ListCompanies.layer, ListPeople.layer, ListViews.layer,
	GetDeal.layer, GetCompany.layer, GetPerson.layer,
	EditRecord.layer, CreateDeal.layer,
)

/** The root for a native entry: the stack comes from the Router the entry provides. */
export const CrmNative = CrmNoDeps.pipe(Component.provide(services.pipe(Layer.provideMerge(CrmLive))))
