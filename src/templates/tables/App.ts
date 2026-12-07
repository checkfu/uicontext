import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Effect, Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../agent/Agent.ts"
import { AssistantMode, AssistantPanel } from "../../blocks/AssistantPanel.ts"
import { accepted, Outcome, refused } from "../../domain/Outcome.ts"
import { EmptyState } from "../../States.ts"
import { sx } from "../../Sx.ts"
import { clock, sampleNow } from "../shared/clock.ts"
import { AppFrame, frame, PageBar } from "../../AppFrame.ts"
import { followLinks, inMemory } from "../shared/links.ts"
import { AssistantTag, crmAssistant, crmMe, RecordsTag, TableName, tableOf, tableSlug } from "./domain/Base.ts"
import { RecordPage } from "./pages/tables/records/RecordPage.ts"
import { TablePage } from "./pages/tables/TablePage.ts"
import { GetAssistant } from "./queries/GetAssistant.ts"
import { ListRecords } from "./queries/ListRecords.ts"
import { ListViews } from "./queries/ListViews.ts"
import { recordRoute, SIDEBAR, TablesRoute, viewRoute } from "./routes.ts"
import { Base, BaseLive } from "./services/Base.ts"
import { only } from "../../Emit.ts"
import { localeSource } from "../../Locale.ts"

// The database's root: it holds the route, draws the app frame (the base's tables and the current
// table's saved views in the sidebar), docks the assistant in the shell's end panel, and picks the
// page. It owns the `Base` service's lifetime, so every page shares one base. `TablesApp` reads the
// route from the Router you provide (main.ts provides the browser's); `Tables` brings its own
// in-memory Router, for mounting inside another app or a docs page.

export const TablesMessage = UiSchema.TaggedEnum({
	ChangedRoute: { route: TablesRoute },
	FollowedLink: { href: Schema.String },
	Ticked: { now: Schema.String },
	ToggledAssistant: {},
	ClosedAssistant: {},
	PickedAssistantMode: { mode: AssistantMode },
	SentAssistant: { text: Schema.String },
	AcceptedAssistantChanges: { changes: Schema.Array(Schema.String), request: Schema.String },
	UndidAssistantChange: { change: Schema.String, request: Schema.String },
	DismissedAssistantChange: { change: Schema.String, request: Schema.String },
	OpenedAssistantTarget: { change: Schema.String },
	CompletedAskAssistant: {},
	SucceededAssistantChange: { request: Schema.String },
	FailedAssistantChange: { request: Schema.String, reason: Schema.String },
	SucceededLocateChange: { target: Schema.NullOr(Schema.Struct({ table: TableName, id: Schema.String })) },
	/** an agent opens a table by name: Companies or Contacts */
	RequestedOpenTable: { table: TableName },
	/** an agent opens a saved view of a table by the view's id */
	RequestedOpenView: { table: TableName, view: Schema.String },
	/** an agent opens one record's page */
	RequestedOpenRecord: { table: TableName, id: Schema.String },
})
type TablesMessage = typeof TablesMessage.Type

export class AskAssistant extends Command.Service<AskAssistant>()("tables/AskAssistant", {
	args: { text: Schema.String, mode: AssistantMode, at: Schema.String },
	success: TablesMessage,
	invalidates: () => [AssistantTag],
}) {
	static readonly layer = this.toLayer(Base.useSync((base) => (ask) => Effect.as(base.ask(ask), TablesMessage.CompletedAskAssistant())))
}

/** Accepts, undoes or dismisses the assistant's proposals; accepting goes through the same rules as an edit. */
export class AnswerAssistant extends Command.Service<AnswerAssistant>()("tables/AnswerAssistant", {
	args: { answer: Schema.Literals(["accept", "undo", "dismiss"]), changes: Schema.Array(Schema.String), request: Schema.String },
	success: TablesMessage,
	mode: "queue",
	invalidates: () => [AssistantTag, RecordsTag],
}) {
	static readonly layer = this.toLayer(Base.useSync((base) => ({ answer, changes, request }) =>
		(answer === "accept" ? base.accept(changes) : Effect.forEach(changes, (id) => (answer === "undo" ? base.undo(id) : base.dismiss(id)), { discard: true }))
			.pipe(Effect.match({
				onSuccess: () => TablesMessage.SucceededAssistantChange({ request }),
				onFailure: ({ reason }) => TablesMessage.FailedAssistantChange({ request, reason }),
			}))))
}

export class LocateChange extends Command.Service<LocateChange>()("tables/LocateChange", {
	args: { change: Schema.String },
	success: TablesMessage,
}) {
	static readonly layer = this.toLayer(Base.useSync((base) => ({ change }) =>
		Effect.map(base.proposalTarget(change), (target) => TablesMessage.SucceededLocateChange({ target }))))
}

const TablesModel = Schema.Struct({
	route: TablesRoute,
	now: Schema.String,
	assistant: Schema.Struct({ open: Schema.Boolean, mode: AssistantMode, asking: Schema.Boolean, outcomes: Schema.Array(Outcome) }),
})
type TablesModel = typeof TablesModel.Type

/** The table the route is on: the first one at `/`. */
const tableAt = (route: TablesRoute): TableName | undefined =>
	route._tag === "Home" ? "Companies" : route._tag === "NotFound" ? undefined : tableOf(route.params.table)

const FollowLinks = followLinks("Tables/FollowLinks", TablesRoute, (href) => TablesMessage.FollowedLink({ href }))
const push = (route: TablesRoute) => Router.push(TablesRoute, route).pipe(Command.asNoop)

const TablesAgent = Agent.contract({
	component: "Tables",
	message: TablesMessage,
	id: () => "tables",
	label: () => "Database",
	snapshot: {
		schema: Schema.Struct({ page: Schema.String, path: Schema.String, assistant: Schema.Boolean }),
		from: (model: TablesModel) => ({ page: model.route._tag, path: TablesRoute.print(model.route), assistant: model.assistant.open }),
	},
	actions: {
		RequestedOpenTable: { description: "Open a table: Companies or Contacts" },
		RequestedOpenView: { description: "Show a saved view of a table by the view's id" },
		RequestedOpenRecord: { description: "Open one record's page by its table and id" },
		ToggledAssistant: { description: "Show or hide the assistant" },
		SentAssistant: { description: "Ask the base's assistant something" },
	},
})

export const TablesNoDeps = Html.component({
	name: "Tables",
	props: Schema.Struct({
		route: Schema.optional(TablesRoute),
		/** who is signed in, for the sidebar; the sample person when left out */
		account: Schema.optional(Schema.Struct({ name: Schema.String, meta: Schema.String })),
	}),
	model: TablesModel,
	message: TablesMessage,
	reads: { locale: localeSource },
	queries: {
		companies: { query: ListRecords, args: () => ({ table: "Companies" as const }) },
		contacts: { query: ListRecords, args: () => ({ table: "Contacts" as const }) },
		views: { query: ListViews, args: ({ model }) => {
			const table = tableAt(model.route)
			return table === undefined ? undefined : { table }
		} },
		assistant: { query: GetAssistant, args: () => ({}) },
	},
	restore: (model) => ({ ...model, assistant: { ...model.assistant, asking: false, outcomes: [] } }),
}).make({
	init: ($) => ({ route: $.props.route ?? TablesRoute.Home(), now: sampleNow, assistant: { open: false, mode: "build", asking: false, outcomes: [] } }),
	subscriptions: ($) => [
		Router.subscription(TablesRoute, $.model.route, (route) => TablesMessage.ChangedRoute({ route })),
		clock((now) => TablesMessage.Ticked({ now })),
		TablesAgent($),
	],
	update: {
		ChangedRoute: ($, { route }) => $.evolve({ route }),
		FollowedLink: ($, { href }) => Option.match(TablesRoute.parse(href), { onNone: () => $.model, onSome: (route) => $.run(push(route)) }),
		Ticked: ($, { now }) => $.evolve({ now }),
		ToggledAssistant: ($) => $.evolve({ assistant: (a) => ({ ...a, open: !a.open }) }),
		ClosedAssistant: ($) => $.evolve({ assistant: (a) => ({ ...a, open: false }) }),
		PickedAssistantMode: ($, { mode }) => $.evolve({ assistant: (a) => ({ ...a, mode }) }),
		SentAssistant: ($, { text }) => $.evolve({ assistant: (a) => ({ ...a, asking: true }) })
			.run(AskAssistant.make({ text, mode: $.model.assistant.mode, at: $.model.now }).pipe(Command.afterRefetch("3 seconds"))),
		CompletedAskAssistant: ($) => $.evolve({ assistant: (a) => ({ ...a, asking: false }) }),
		AcceptedAssistantChanges: ($, { changes, request }) => $.run(AnswerAssistant.make({ answer: "accept", changes, request }).pipe(Command.afterRefetch("3 seconds"))),
		UndidAssistantChange: ($, { change, request }) => $.run(AnswerAssistant.make({ answer: "undo", changes: [change], request }).pipe(Command.afterRefetch("3 seconds"))),
		DismissedAssistantChange: ($, { change, request }) => $.run(AnswerAssistant.make({ answer: "dismiss", changes: [change], request }).pipe(Command.afterRefetch("3 seconds"))),
		SucceededAssistantChange: ($, { request }) => $.evolve({ assistant: (a) => ({ ...a, outcomes: [...a.outcomes.slice(-40), accepted(request)] }) }),
		FailedAssistantChange: ($, { request, reason }) => $.evolve({ assistant: (a) => ({ ...a, outcomes: [...a.outcomes.slice(-40), refused(request, reason)] }) }),
		// following a change's link opens its record, in its own table
		OpenedAssistantTarget: ($, { change }) => $.run(LocateChange.make({ change })),
		SucceededLocateChange: ($, { target }) => (target === null ? $.model : $.run(push(recordRoute(target.table, target.id)))),
		RequestedOpenTable: ($, { table }) => $.run(push(TablesRoute.Table({ params: { table: tableSlug(table) } }))),
		RequestedOpenView: ($, { table, view }) => $.run(push(TablesRoute.View({ params: { table: tableSlug(table), view } }))),
		RequestedOpenRecord: ($, { table, id }) => $.run(push(recordRoute(table, id))),
	},
	view: (h, { route, now, assistant }) => {
		const table = tableAt(route)
		const views = AsyncResult.getOrElse(h.queries.views, () => [])
		const talk = h.queries.assistant
		const count = (result: typeof h.queries.companies) => (AsyncResult.isSuccess(result) ? result.value.length : undefined)
		const currentView = route._tag === "View" ? route.params.view : route._tag === "Table" || route._tag === "Home" ? views[0]?.id : undefined
		const home = TablesRoute.print(TablesRoute.Home())
		const toggled = { RequestedToggleAssistant: () => TablesMessage.ToggledAssistant() }
		return h.div.attrs(sx(frame.root)).onMount(FollowLinks()).children(AppFrame(h, {
			sidebarId: SIDEBAR,
			app: { name: "Fieldnotes", mark: "F", href: home },
			agentId: "tables-shell",
			account: h.props.account ?? { name: crmMe.name, meta: "Customer CRM" },
			current: currentView === undefined ? table : `view:${currentView}`,
			sections: [
				{ label: "Tables", items: TableName.literals.map((name) => ({
					id: name, label: name, icon: name === "Contacts" ? "person" as const : "building" as const,
					href: TablesRoute.print(TablesRoute.Table({ params: { table: tableSlug(name) } })),
					count: count(name === "Companies" ? h.queries.companies : h.queries.contacts),
				})) },
				...(table === undefined || views.length === 0 ? [] : [{ label: `${table} views`, items: views.map((saved) => ({
					id: `view:${saved.id}`, label: saved.label,
					icon: saved.view.layout === "board" ? "board" as const : saved.view.layout === "calendar" ? "calendar" as const
						: saved.view.layout === "form" ? "doc" as const : saved.view.layout === "list" ? "issues" as const : "grid" as const,
					href: TablesRoute.print(viewRoute(table, saved.id, views[0]?.id)),
				})) }]),
			],
			panel: {
				open: assistant.open,
				label: "Assistant",
				closed: TablesMessage.ClosedAssistant(),
				content: AssistantPanel(h, {
					key: "assistant",
					props: { agentId: "tables-assistant", agent: crmAssistant, me: crmMe.id, mode: assistant.mode, context: "Customer CRM",
						messages: AsyncResult.isSuccess(talk) ? talk.value.messages : [], changes: AsyncResult.isSuccess(talk) ? talk.value.changes : [],
						outcomes: assistant.outcomes, running: assistant.asking },
					onEmit: only({
						RequestedMode: ({ mode }) => TablesMessage.PickedAssistantMode({ mode }),
						RequestedSend: ({ text }) => TablesMessage.SentAssistant({ text }),
						RequestedAccept: ({ change, request }) => TablesMessage.AcceptedAssistantChanges({ changes: [change], request }),
						RequestedAcceptAll: ({ changes, request }) => TablesMessage.AcceptedAssistantChanges({ changes, request }),
						RequestedUndo: ({ change, request }) => TablesMessage.UndidAssistantChange({ change, request }),
						RequestedDismiss: ({ change, request }) => TablesMessage.DismissedAssistantChange({ change, request }),
						RequestedOpenTarget: ({ change }) => TablesMessage.OpenedAssistantTarget({ change }),
					}),
				}),
			},
			main: route._tag === "Record" && table !== undefined
				? RecordPage(h, { key: TablesRoute.printPath(route), props: { table, id: route.params.id } })
				: route._tag !== "NotFound" && table !== undefined
					// one page per table: a view change keeps the search, and the record view keeps its parent
					? TablePage(h, { key: table, props: { table, view: route._tag === "View" ? route.params.view : null, assistantOpen: assistant.open, now }, onEmit: toggled })
					: h.div.attrs(sx(frame.page)).children(PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Not found" }] }), EmptyState(h, {
						headingLevel: 2, title: "Page not found", hint: "This link doesn’t match a table or record in the base.",
						actions: [h.a.attrs({ href: home }).children("Go to companies")],
					})),
		}))
	},
})

/** The root for a browser entry: the route comes from the Router the entry provides. */
export const TablesApp = TablesNoDeps.pipe(Component.provide(
	Layer.mergeAll(ListRecords.layer, ListViews.layer, GetAssistant.layer, AskAssistant.layer, AnswerAssistant.layer, LocateChange.layer)
		.pipe(Layer.provideMerge(BaseLive)),
))

/** The whole app on its own in-memory Router, starting at `route` (the first table by default). */
export const Tables = TablesApp.pipe(Component.provide((props: { readonly route?: TablesRoute | undefined }) =>
	inMemory({ routes: TablesRoute, url: TablesRoute.print(props.route ?? TablesRoute.Home()) })))
