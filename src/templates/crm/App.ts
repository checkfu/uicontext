import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Effect, Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../agent/Agent.ts"
import { EmptyState } from "../../States.ts"
import { sx } from "../../Sx.ts"
import { Toaster } from "../../Toast.ts"
import { clock, sampleNow } from "../shared/clock.ts"
import { AppFrame, frame, PageBar } from "../../AppFrame.ts"
import { followLinks, inMemory } from "../shared/links.ts"
import { CrmTag, me, Stage } from "./domain/Crm.ts"
import { localDate } from "./components/format.ts"
import { CompaniesPage } from "./pages/companies/CompaniesPage.ts"
import { CompanyPage } from "./pages/companies/CompanyPage.ts"
import { DealPage } from "./pages/deals/DealPage.ts"
import { DealsPage } from "./pages/deals/DealsPage.ts"
import { ImportPage } from "./pages/import/ImportPage.ts"
import { InboxPage } from "./pages/inbox/InboxPage.ts"
import { PeoplePage } from "./pages/people/PeoplePage.ts"
import { PersonPage } from "./pages/people/PersonPage.ts"
import { PipelinePage } from "./pages/PipelinePage.ts"
import { ReportsPage } from "./pages/reports/ReportsPage.ts"
import { TasksPage } from "./pages/tasks/TasksPage.ts"
import { ListCompanies } from "./queries/ListCompanies.ts"
import { ListDeals } from "./queries/ListDeals.ts"
import { ListEmails } from "./queries/ListEmails.ts"
import { ListPeople } from "./queries/ListPeople.ts"
import { ListTasks } from "./queries/ListTasks.ts"
import { ListViews } from "./queries/ListViews.ts"
import { CrmRoute, dealsViewRoute, SIDEBAR } from "./routes.ts"
import { Crm, CrmFixture, CrmLive } from "./services/Crm.ts"
import { localeSource } from "../../Locale.ts"

// The CRM's root: it holds the route and the clock, draws the app frame (the pipeline, the record
// lists and the deals' saved views in the sidebar, with counts) and picks the page. It owns the
// `Crm` service's lifetime, so every page shares one book of business, and it holds the toasts, so
// "Moved to Negotiation · Undo" survives a page change. `CrmApp` reads the route from the Router you
// provide (main.ts provides the browser's); `CrmTemplate` brings its own in-memory Router, for
// mounting inside another app or a docs page.

export const CrmMessage = UiSchema.TaggedEnum({
	ChangedRoute: { route: CrmRoute },
	Ticked: { now: Schema.String },
	FollowedLink: { href: Schema.String },
	/** a toast's Undo: put the deal back in the stage it left */
	UndidMove: { deal: Schema.String, stage: Stage },
	/** an agent opens a deal, company or person by id */
	RequestedOpenRecord: { kind: Schema.Literals(["deal", "company", "person"]), id: Schema.String },
	/** an agent opens a screen by name */
	RequestedOpenScreen: { screen: Schema.Literals(["pipeline", "deals", "companies", "people", "inbox", "tasks", "reports", "import"]) },
	/** an agent shows a saved view of the deals table by its id */
	RequestedOpenView: { view: Schema.String },
})
type CrmMessage = typeof CrmMessage.Type

/**
 * Moves a deal back after an Undo. The stage it left was one it could be in, so the move back isn't
 * refused; the card returns once the deals refetch.
 */
export class UndoMove extends Command.Service<UndoMove>()("crm/UndoMove", {
	args: { deal: Schema.String, stage: Stage },
	invalidates: () => [CrmTag],
}) {
	static readonly layer = this.toLayer(Crm.useSync((crm) => ({ deal, stage }) => Effect.ignore(crm.update({ kind: "deal", id: deal, key: "stage", value: stage }))))
}

const CrmModel = Schema.Struct({ route: CrmRoute, now: Schema.String })
type CrmModel = typeof CrmModel.Type

const FollowLinks = followLinks("Crm/FollowLinks", CrmRoute, (href) => CrmMessage.FollowedLink({ href }))
const push = (route: CrmRoute) => Router.push(CrmRoute, route).pipe(Command.asNoop)

const screens = {
	pipeline: CrmRoute.Pipeline(), deals: CrmRoute.Deals(), companies: CrmRoute.Companies(), people: CrmRoute.People(),
	inbox: CrmRoute.Inbox(), tasks: CrmRoute.Tasks(), reports: CrmRoute.Reports(), import: CrmRoute.Import(),
} as const

const CrmAgent = Agent.contract({
	component: "Crm",
	message: CrmMessage,
	id: () => "crm",
	label: () => "CRM",
	snapshot: {
		schema: Schema.Struct({ page: Schema.String, path: Schema.String }),
		from: (model: CrmModel) => ({ page: model.route._tag, path: CrmRoute.print(model.route) }),
	},
	actions: {
		RequestedOpenRecord: { description: "Open a deal, company or person's page by its id, such as deal d12, company co3 or person p8" },
		RequestedOpenScreen: { description: "Open a screen: pipeline, deals, companies, people, inbox, tasks, reports or import" },
		RequestedOpenView: { description: "Show a saved view of the deals table by its id: open, mine, big, won or all" },
	},
})

/** The sidebar link that's current for a route. */
const currentOf = (route: CrmRoute, firstView: string | undefined): string | undefined => {
	switch (route._tag) {
		case "Pipeline": return "pipeline"
		case "Deals": return `view:${firstView ?? ""}`
		case "DealsView": return `view:${route.params.view}`
		case "Deal": return "deals"
		case "Companies": case "Company": return "companies"
		case "People": case "Person": return "people"
		case "Inbox": case "Email": return "inbox"
		case "Tasks": return "tasks"
		case "Reports": return "reports"
		case "Import": return "import"
		case "NotFound": return undefined
	}
}

export const CrmNoDeps = Html.component({
	name: "Crm",
	props: Schema.Struct({
		route: Schema.optional(CrmRoute),
		/** who is signed in, for the sidebar; the sample person when left out */
		account: Schema.optional(Schema.Struct({ name: Schema.String, meta: Schema.String })),
		/** the sample to start from, for a preview: the stress case or an empty workspace; read where the service is built */
		fixture: Schema.optional(Schema.Literals(["sample", "worst", "empty"])),
	}),
	model: CrmModel,
	message: CrmMessage,
	reads: { locale: localeSource },
	queries: {
		deals: { query: ListDeals, args: () => ({}) },
		companies: { query: ListCompanies, args: () => ({}) },
		people: { query: ListPeople, args: () => ({}) },
		tasks: { query: ListTasks, args: () => ({}) },
		views: { query: ListViews, args: () => ({}) },
	},
}).make({
	init: ($) => ({ route: $.props.route ?? CrmRoute.Pipeline(), now: sampleNow }),
	subscriptions: ($) => [
		Router.subscription(CrmRoute, $.model.route, (route) => CrmMessage.ChangedRoute({ route })),
		clock((now) => CrmMessage.Ticked({ now })),
		CrmAgent($),
	],
	update: {
		ChangedRoute: ($, { route }) => $.evolve({ route }),
		Ticked: ($, { now }) => $.evolve({ now }),
		FollowedLink: ($, { href }) => Option.match(CrmRoute.parse(href), { onNone: () => $.model, onSome: (route) => $.run(push(route)) }),
		UndidMove: ($, { deal, stage }) => $.run(UndoMove.make({ deal, stage }).pipe(Command.afterRefetch("3 seconds"))),
		RequestedOpenRecord: ($, { kind, id }) => $.run(push(kind === "deal" ? CrmRoute.Deal({ params: { id } }) : kind === "company" ? CrmRoute.Company({ params: { id } }) : CrmRoute.Person({ params: { id } }))),
		RequestedOpenScreen: ($, { screen }) => $.run(push(screens[screen])),
		RequestedOpenView: ($, { view }) => $.run(push(dealsViewRoute(view, AsyncResult.getOrElse($.queries.views, () => [])[0]?.id))),
	},
	view: (h, { route, now }) => {
		const count = <A>(result: AsyncResult.AsyncResult<ReadonlyArray<A>, unknown>, test: (a: A) => boolean = () => true) =>
			AsyncResult.isSuccess(result) ? result.value.filter(test).length : undefined
		const today = localDate(now)
		const views = AsyncResult.getOrElse(h.queries.views, () => [])
		const first = views[0]?.id
		const link = (id: string, label: string, target: CrmRoute, icon: Parameters<typeof AppFrame>[1]["sections"][number]["items"][number]["icon"], n?: number) =>
			({ id, label, href: CrmRoute.print(target), icon, count: n })
		const home = CrmRoute.print(CrmRoute.Pipeline())
		const main = CrmRoute.match(route, {
			Pipeline: () => PipelinePage(h, { key: "pipeline", props: { now } }),
			// one instance for every view: the search and the date range carry over
			Deals: () => DealsPage(h, { key: "deals", props: { view: null, now } }),
			DealsView: (r) => DealsPage(h, { key: "deals", props: { view: r.params.view, now } }),
			Deal: (r) => DealPage(h, { key: CrmRoute.printPath(r), props: { id: r.params.id, now } }),
			Companies: () => CompaniesPage(h, { key: "companies", props: { now } }),
			Company: (r) => CompanyPage(h, { key: CrmRoute.printPath(r), props: { id: r.params.id, now } }),
			People: () => PeoplePage(h, { key: "people", props: { now } }),
			Person: (r) => PersonPage(h, { key: CrmRoute.printPath(r), props: { id: r.params.id, now } }),
			Inbox: () => InboxPage(h, { key: "inbox", props: { email: null, now } }),
			Email: (r) => InboxPage(h, { key: "inbox", props: { email: r.params.id, now } }),
			Tasks: () => TasksPage(h, { key: "tasks", props: { now } }),
			Reports: () => ReportsPage(h, { key: "reports", props: { now } }),
			Import: () => ImportPage(h, { key: "import", props: {} }),
			NotFound: () => h.div.attrs(sx(frame.page)).children(PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Not found" }] }), EmptyState(h, {
				headingLevel: 2, title: "Page not found", hint: "This link doesn’t match a deal, company or person.",
				actions: [h.a.attrs({ href: home }).children("Go to the pipeline")],
			})),
		})
		return h.div.attrs(sx(frame.root)).onMount(FollowLinks()).children(Toaster(h, {
			style: frame.root,
			// a move's toast offers Undo: its id carries the deal and the stage it left
			action: (toast) => {
				const [kind, deal, stage] = toast.id.split(":")
				return kind === "moved" && deal !== undefined && Schema.is(Stage)(stage) ? { label: "Undo", message: CrmMessage.UndidMove({ deal, stage }) } : undefined
			},
			children: [AppFrame(h, {
				sidebarId: SIDEBAR,
				app: { name: "Ridgeline", mark: "R", href: home },
				agentId: "crm-shell",
				account: h.props.account ?? { name: me.name, meta: me.title },
				current: currentOf(route, first),
				sections: [
					{ items: [
						link("pipeline", "Pipeline", CrmRoute.Pipeline(), "board"),
						link("tasks", "Tasks", CrmRoute.Tasks(), "check", count(h.queries.tasks, (t) => !t.done && t.owner === me.id && t.due <= today)),
						link("inbox", "Inbox", CrmRoute.Inbox(), "mail"),
						link("reports", "Reports", CrmRoute.Reports(), "chart"),
					] },
					{ label: "Records", items: [
						link("deals", "Deals", CrmRoute.Deals(), "target", count(h.queries.deals, (d) => d.stage !== "won" && d.stage !== "lost")),
						link("companies", "Companies", CrmRoute.Companies(), "building", count(h.queries.companies)),
						link("people", "People", CrmRoute.People(), "people", count(h.queries.people)),
						link("import", "Import contacts", CrmRoute.Import(), "upload"),
					] },
					...(views.length === 0 ? [] : [{ label: "Deal views", items: views.map((v) => link(`view:${v.id}`, v.label, dealsViewRoute(v.id, first), "issues")) }]),
				],
				main,
			})],
		}))
	},
})

/** The root for a browser entry: the route comes from the Router the entry provides. */
export const CrmApp = CrmNoDeps.pipe(Component.provide(
	Layer.mergeAll(ListDeals.layer, ListCompanies.layer, ListPeople.layer, ListTasks.layer, ListViews.layer, ListEmails.layer, UndoMove.layer)
		.pipe(Layer.provideMerge(CrmLive)),
))

/** The whole app on its own in-memory Router, starting at `route` (the pipeline by default), from the `fixture` sample. */
export const CrmTemplate = CrmApp.pipe(Component.provide((props: { readonly route?: CrmRoute | undefined; readonly fixture?: "sample" | "worst" | "empty" | undefined }) =>
	props.fixture === undefined
		? inMemory({ routes: CrmRoute, url: CrmRoute.print(props.route ?? CrmRoute.Pipeline()) })
		: Layer.mergeAll(inMemory({ routes: CrmRoute, url: CrmRoute.print(props.route ?? CrmRoute.Pipeline()) }), Layer.succeed(CrmFixture, props.fixture))))
