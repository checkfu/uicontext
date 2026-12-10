import * as Native from "@effect/ui-native/Native"
import { Command, Component, Router, RouterStack, UiSchema } from "effect/ui"
import { Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { AppFrame, type FrameSection } from "../../../native/AppFrame.ts"
import { Button } from "../../../native/Button.ts"
import { EmptyState } from "../../../native/EmptyState.ts"
import { Icon } from "../../../native/Icon.ts"
import { type Page, pageOf, withPage } from "../../../native/LargeTitle.ts"
import { LayoutProvider, layoutOf, layoutSource, type ServicesOf, pageWidth, splitPush, stackPanes } from "../../../native/Layout.ts"
import { ThemeProvider, themeOf, themeSource } from "../../../native/Theme.ts"
import { postToast, Toaster, ToastPost } from "../../../native/Toast.ts"
import { localeSource } from "../../../locale/key.ts"
import { pushTo, topOf, switchTab, SwitchTab } from "../../../layout/stack.ts"
import { clock, sampleNow } from "../../shared/clock.ts"
import { WebOnly, webUrl } from "../../shared/native/WebOnly.ts"
import { sampleFilePicker, sampleTextFile } from "../../../FilePicker.core.ts"
import { me, Stage } from "../domain/Crm.ts"
import { sampleCsv } from "../domain/Import.ts"
import { GetCompany } from "../queries/GetCompany.ts"
import { GetDeal } from "../queries/GetDeal.ts"
import { GetPerson } from "../queries/GetPerson.ts"
import { ListCompanies } from "../queries/ListCompanies.ts"
import { ListDeals } from "../queries/ListDeals.ts"
import { ListEmails } from "../queries/ListEmails.ts"
import { ListPeople } from "../queries/ListPeople.ts"
import { ListTasks } from "../queries/ListTasks.ts"
import { ListViews } from "../queries/ListViews.ts"
import { CrmRoute } from "../routes.ts"
import { CrmLive } from "../services/Crm.ts"
import { CreateTask } from "./commands.ts"
import { ImportScreen } from "./screens/Import.ts"
import { EmailScreen, InboxScreen } from "./screens/Inbox.ts"
import { NewDeal } from "./screens/NewDeal.ts"
import { PipelineScreen } from "./screens/Pipeline.ts"
import { CompanyScreen, DealScreen, PersonScreen } from "./screens/Record.ts"
import { Records } from "./screens/Records.ts"
import { ReportsScreen } from "./screens/Reports.ts"
import { TasksScreen } from "./screens/Tasks.ts"
import { CreateDeal, DeleteDealView, EditRecord, ImportPeople, LogTouch, SaveDealView, SetTaskDone, undoFailure, undoOf, UndoMove } from "../writes.ts"

// The CRM on a phone: a stack of screens over the same routes, queries and service as the browser's.
// The pipeline, deals, companies, people and tasks are the tab bar; the drawer adds the inbox,
// reports and the deals' saved views. A record pushes over its list, and its related records over
// it. New deal is on every screen's bar. On a tablet the places
// sit in a sidebar, and held sideways a record opens beside the list it came from.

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
	/** a move's Undo: put the deal back in the stage it left */
	PressedUndo: { deal: Schema.String, stage: Stage },
	FailedUndo: { reason: Schema.String },
})

/** The routes that open in the detail pane on a split screen. */
const isRecord = (route: CrmRoute) => !isPlace(route)

const CrmModel = Schema.Struct({
	stack: RouterStack.Stack(CrmRoute),
	now: Schema.String,
	drawer: Schema.Boolean,
	/** a count that names each opening of the new deal's sheet; null while it's closed */
	creating: Schema.NullOr(Schema.Number),
	opened: Schema.Number,
	/** the shell's own toast, such as a failed Undo: it draws the Toaster, so it posts rather than sends */
	toast: Schema.NullOr(ToastPost),
})

const push = pushTo(CrmRoute)


/** A screen the tab bar or the drawer opens, rather than one pushed over a list. */
const isPlace = (route: CrmRoute) => !(route._tag === "Deal" || route._tag === "Company" || route._tag === "Person" || route._tag === "Email")

/** A list a record opens beside, where the window splits; the pipeline and reports keep the width. */
const lists = (route: CrmRoute) =>
	route._tag === "Deals" || route._tag === "DealsView" || route._tag === "Companies" || route._tag === "People" || route._tag === "Inbox" || route._tag === "Tasks"

/** The link a route lights up, in the drawer and the tab bar. */
const currentLink = (route: CrmRoute): string | undefined => {
	switch (route._tag) {
		case "Pipeline": return "pipeline"
		case "DealsView": return `view:${route.params.view}`
		case "Deals": case "Deal": return "deals"
		case "Companies": case "Company": return "companies"
		case "People": case "Person": return "people"
		case "Inbox": case "Email": return "inbox"
		case "Tasks": return "tasks"
		case "Reports": return "reports"
		case "Import": return "import"
		case "NotFound": return undefined
	}
}

const titleOf = (route: CrmRoute): string => {
	switch (route._tag) {
		case "Pipeline": return "Pipeline"
		case "Deals": case "DealsView": return "Deals"
		case "Deal": return "Deal"
		case "Companies": return "Companies"
		case "Company": return "Company"
		case "People": return "People"
		case "Person": return "Person"
		case "Inbox": return "Inbox"
		case "Email": return "Email"
		case "Tasks": return "Tasks"
		case "Reports": return "Reports"
		case "Import": return "Import"
		case "NotFound": return "Not found"
	}
}

/** The places whose screens draw their large title themselves. The record lists don't: theirs is the kit's. */
const scrollsTitle = (route: CrmRoute) => {
	switch (route._tag) {
		case "Pipeline": case "Inbox": case "Tasks": case "Reports": case "Import": return true
		default: return false
	}
}

/** Each route's screen. */
const screen = (s: Native.H<never>, route: CrmRoute, now: string, width: number, page?: Page) =>
	CrmRoute.match(route, {
		Pipeline: () => PipelineScreen(s, { key: "pipeline", props: { now, ...withPage(page) } }),
		Deals: () => Records(s, { key: "deals", props: { kind: "deal", view: null, now } }),
		DealsView: ({ params }) => Records(s, { key: "deals", props: { kind: "deal", view: params.view, now } }),
		Deal: ({ params }) => DealScreen(s, { key: `deal:${params.id}`, props: { id: params.id, now } }),
		Companies: () => Records(s, { key: "companies", props: { kind: "company", view: null, now } }),
		Company: ({ params }) => CompanyScreen(s, { key: `company:${params.id}`, props: { id: params.id, now } }),
		People: () => Records(s, { key: "people", props: { kind: "person", view: null, now } }),
		Person: ({ params }) => PersonScreen(s, { key: `person:${params.id}`, props: { id: params.id, now } }),
		Inbox: () => InboxScreen(s, { key: "inbox", props: { now, ...withPage(page) } }),
		Email: ({ params }) => EmailScreen(s, { key: `email:${params.id}`, props: { id: params.id, now } }),
		Tasks: () => TasksScreen(s, { key: "tasks", props: { now, ...withPage(page) } }),
		Reports: () => ReportsScreen(s, { key: "reports", props: { now, width, ...withPage(page) } }),
		Import: () => ImportScreen(s, { key: "import", props: { ...withPage(page) } }),
		NotFound: () => WebOnly(s, { title: "This page isn't on the phone", href: webUrl("crm", CrmRoute.print(route)) }),
	})

/** What every screen needs, so the stack asks for all of it. */
type ScreenServices = ServicesOf<ReturnType<typeof screen>>

const CrmShell = Native.component({
	name: "CrmShell",
	props: Schema.Struct({ stack: RouterStack.Stack(CrmRoute) }),
	model: CrmModel,
	message: CrmMessage,
	reads: { theme: themeSource, locale: localeSource, layout: layoutSource },
	queries: { views: { query: ListViews, args: () => ({}) } },
}).make({
	init: ($) => ({ stack: $.props.stack, now: sampleNow, drawer: false, creating: null, opened: 0, toast: null }),
	update: {
		// a link from the drawer closes it as the screen changes
		Navigated: ($, { navigation }) => $.evolve({ stack: (stack) => RouterStack.follow(CrmRoute, stack, navigation), drawer: false }),
		Ticked: ($, { now }) => $.evolve({ now }),
		ChangedDrawer: ($, { open }) => $.evolve({ drawer: open }),
		PressedBack: ($) => $.run(Router.Back.make().pipe(Command.asNoop)),
		// a place from the tab bar or the drawer takes the place of the one showing; over a record it pushes
		Opened: ($, { href }) => Option.match(CrmRoute.parse(href), {
			onNone: () => $.model,
			onSome: (route) => $.evolve({ drawer: false }).run(switchTab(CrmRoute, route).pipe(Command.asNoop)),
		}),
		PressedNewDeal: ($) => $.evolve({ creating: $.model.opened, opened: (n) => n + 1, drawer: false }),
		ClosedNewDeal: ($) => $.evolve({ creating: null }),
		CreatedDeal: ($) => $.evolve({ creating: null }),
		PressedOpenDeal: ($, { id }) => $.run(push(CrmRoute.Deal({ params: { id } }))),
		PressedUndo: ($, { deal, stage }) =>
			$.run(UndoMove.make({ deal, stage }).pipe(Command.match({ onSuccess: () => Component.noop, onFailure: (e) => CrmMessage.FailedUndo({ reason: undoFailure(e) }) }))),
		FailedUndo: ($, { reason }) => $.evolve({ toast: (post) => postToast(post, { id: "undo-failed", title: "Couldn't undo the move", description: reason, variant: "danger" }) }),
	},
	subscriptions: ({ model }) => [
		RouterStack.subscription(CrmRoute, model.stack, (navigation) => CrmMessage.Navigated({ navigation })),
		clock((now) => CrmMessage.Ticked({ now })),
	],
	view: (h, model) => {
		const layout = layoutOf(h)
		// the page's width: the window's, less the sidebar beside it
		const width = pageWidth(layout, themeOf(h).density.sidebar)
		// a place at the bottom of the stack draws its large title and scrolls it away
		const pageFor = (entry: RouterStack.Entry<CrmRoute>): Page | undefined =>
			entry.id === model.stack[0]?.id && scrollsTitle(entry.route) ? pageOf(entry, titleOf(entry.route)) : undefined
		const panes = stackPanes(h, {
			entries: model.stack,
			isRecord,
			lists,
			screen: (s, entry): Native.NoTextInput<never, ScreenServices> => screen(s, entry.route, model.now, width, pageFor(entry)),
			empty: EmptyState(h, { title: "Nothing open", hint: "Pick a record from the list." }),
		})
		const top = topOf(panes.list)
		const first = panes.list.length === 1 ? panes.list[0] : undefined
		const views = AsyncResult.getOrElse(h.queries.views, () => [])
		const link = (route: CrmRoute) => CrmRoute.print(route)
		const places: FrameSection = { items: [
			{ id: "pipeline", label: "Pipeline", href: link(CrmRoute.Pipeline()), icon: "board" },
			{ id: "deals", label: "Deals", href: link(CrmRoute.Deals()), icon: "target" },
			{ id: "companies", label: "Companies", href: link(CrmRoute.Companies()), icon: "building" },
			{ id: "people", label: "People", href: link(CrmRoute.People()), icon: "people" },
			{ id: "tasks", label: "Tasks", href: link(CrmRoute.Tasks()), icon: "flag" },
		] }
		const sections: ReadonlyArray<FrameSection> = [
			places,
			{ label: "More", items: [
				{ id: "inbox", label: "Inbox", href: link(CrmRoute.Inbox()), icon: "inbox" },
				{ id: "reports", label: "Reports", href: link(CrmRoute.Reports()), icon: "chart" },
				{ id: "import", label: "Import", href: link(CrmRoute.Import()), icon: "upload" },
			] },
			{ label: "Deal views", items: views.slice(1).map((v) => ({ id: `view:${v.id}`, label: v.label, href: link(CrmRoute.DealsView({ params: { view: v.id } })), icon: "grid" })) },
		]
		return Toaster(h, {
			post: model.toast,
			action: (toast) => {
				if (toast.id.startsWith("created:")) return { label: "Open", message: CrmMessage.PressedOpenDeal({ id: toast.id.slice("created:".length) }) }
				const undo = undoOf(toast.id)
				return undo === undefined ? undefined : { label: "Undo", message: CrmMessage.PressedUndo(undo) }
			},
			children: (toasts) => [
				AppFrame(h, {
					overlay: toasts,
					app: { name: "Ridgeline", mark: "R", href: link(CrmRoute.Pipeline()) },
					sections,
					tabBar: places.items,
					current: currentLink(top),
					title: titleOf(top),
					page: first === undefined ? undefined : pageFor(first),
					account: { name: me.name, meta: me.title },
					navigate: (href) => CrmMessage.Opened({ href }),
					drawer: { open: model.drawer, onOpenChange: (open) => CrmMessage.ChangedDrawer({ open }) },
					...(panes.list.length > 1 ? { back: { onPress: CrmMessage.PressedBack() } } : {}),
					actions: Button(h, { label: "New deal", iconOnly: true, emphasis: "ghost", icon: Icon(h, "plus", 20), onPress: CrmMessage.PressedNewDeal(), testID: "new-deal" }),
					main: panes.main,
					...(panes.detail === undefined ? {} : { detail: panes.detail, detailTitle: panes.record === undefined ? undefined : titleOf(panes.record) }),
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
	view: (h) => ThemeProvider(h, { view: () => LayoutProvider(h, { view: () => CrmShell(h, { props: { stack: h.props.stack } }) }) }),
})

const services = Layer.mergeAll(
	SwitchTab.layer,
	splitPush(isRecord),
	ListDeals.layer, ListCompanies.layer, ListPeople.layer, ListViews.layer, ListEmails.layer, ListTasks.layer,
	GetDeal.layer, GetCompany.layer, GetPerson.layer, SaveDealView.layer, DeleteDealView.layer,
	EditRecord.layer, CreateDeal.layer, CreateTask.layer, SetTaskDone.layer, LogTouch.layer, UndoMove.layer, ImportPeople.layer,
	// the sample's export; an app gives its own pickers with `filePickerLayer`
	sampleFilePicker([sampleTextFile("contacts-export.csv", "text/csv", sampleCsv)]),
)

/** The root for a native entry: the stack comes from the Router the entry provides. */
export const CrmNative = CrmNoDeps.pipe(Component.provide(services.pipe(Layer.provideMerge(CrmLive))))
