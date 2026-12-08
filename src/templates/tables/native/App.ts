import { Stack } from "@effect/ui-native/kit/Stack"
import * as Native from "@effect/ui-native/Native"
import { Command, Component, Router, RouterStack, UiSchema } from "effect/ui"
import { Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Toaster } from "../../../native/Toast.ts"
import { AppFrame, type FrameSection } from "../../../native/AppFrame.ts"
import { Button } from "../../../native/Button.ts"
import { Icon } from "../../../native/Icon.ts"
import { LayoutProvider, type ServicesOf, screenTransition } from "../../../native/Layout.ts"
import { ThemeProvider, themeSource } from "../../../native/Theme.ts"
import { localeSource } from "../../../locale/key.ts"
import { pushTo, topOf } from "../../../layout/stack.ts"
import { crmMe, noun, TableName, tableOf, tableSlug } from "../domain/Base.ts"
import { GetRecord } from "../queries/GetRecord.ts"
import { ListFields } from "../queries/ListFields.ts"
import { ListRecords } from "../queries/ListRecords.ts"
import { ListViews } from "../queries/ListViews.ts"
import { recordRoute, TablesRoute, viewRoute } from "../routes.ts"
import { BaseLive } from "../services/Base.ts"
import { RecordScreen } from "./screens/Record.ts"
import { TableScreen } from "./screens/Table.ts"
import { CreateRecord, DeleteField, DeleteView, EditRecord, RemoveRecords, SaveField, SaveView } from "../writes.ts"

// The database on a phone: a stack of screens over the same routes, queries and service as the
// browser's. A table is the bottom screen and a record pushes over it; the tab bar holds the tables,
// and the drawer the current table's saved views. The + on the bar adds a record and opens it.

const TablesMessage = UiSchema.TaggedEnum({
	Navigated: { navigation: RouterStack.Navigation(TablesRoute) },
	ChangedDrawer: { open: Schema.Boolean },
	PressedBack: {},
	Opened: { href: Schema.String },
	PressedNew: {},
	Created: { table: TableName, id: Schema.String },
})

const TablesModel = Schema.Struct({
	stack: RouterStack.Stack(TablesRoute),
	drawer: Schema.Boolean,
	adding: Schema.Boolean,
})

const push = pushTo(TablesRoute)


/** The table a route is on: the first one at `/` and on an unknown path. */
const tableAt = (route: TablesRoute): TableName =>
	route._tag === "Home" || route._tag === "NotFound" ? "Companies" : (tableOf(route.params.table) ?? "Companies")

const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1)

/** Each route's screen. */
const screen = (s: Native.H<never>, route: TablesRoute) =>
	TablesRoute.match(route, {
		Home: () => TableScreen(s, { key: "list:Companies", props: { table: "Companies", view: null } }),
		Table: () => TableScreen(s, { key: `list:${tableAt(route)}`, props: { table: tableAt(route), view: null } }),
		View: ({ params }) => TableScreen(s, { key: `list:${tableAt(route)}`, props: { table: tableAt(route), view: params.view } }),
		Record: ({ params }) => RecordScreen(s, { key: `record:${tableAt(route)}:${params.id}`, props: { table: tableAt(route), id: params.id } }),
		NotFound: () => TableScreen(s, { key: "list:Companies", props: { table: "Companies", view: null } }),
	})

/** What every screen needs, so the stack asks for all of it. */
type ScreenServices = ServicesOf<ReturnType<typeof screen>>

const TablesShell = Native.component({
	name: "TablesShell",
	props: Schema.Struct({ stack: RouterStack.Stack(TablesRoute) }),
	model: TablesModel,
	message: TablesMessage,
	reads: { theme: themeSource, locale: localeSource },
	queries: {
		companies: { query: ListRecords, args: () => ({ table: "Companies" as const }) },
		contacts: { query: ListRecords, args: () => ({ table: "Contacts" as const }) },
		views: { query: ListViews, args: ({ model }) => ({ table: tableAt(topOf(model.stack)) }) },
	},
}).make({
	init: ($) => ({ stack: $.props.stack, drawer: false, adding: false }),
	update: {
		// a link from the drawer closes it as the screen changes
		Navigated: ($, { navigation }) => $.evolve({ stack: (stack) => RouterStack.follow(TablesRoute, stack, navigation), drawer: false }),
		ChangedDrawer: ($, { open }) => $.evolve({ drawer: open }),
		PressedBack: ($) => $.run(Router.Back.make().pipe(Command.asNoop)),
		// a table or view from the tab bar or the drawer takes the place of the list; a record goes over it
		Opened: ($, { href }) => Option.match(TablesRoute.parse(href), {
			onNone: () => $.model,
			onSome: (route) => $.evolve({ drawer: false }).run(route._tag === "Record" ? push(route) : Router.replace(TablesRoute, route).pipe(Command.asNoop)),
		}),
		PressedNew: ($) => {
			if ($.model.adding) return $.model
			const table = tableAt(topOf($.model.stack))
			return $.evolve({ adding: true, drawer: false }).run(
				CreateRecord.make({ table, title: `New ${noun[table][0]}`, values: {} }).pipe(Command.map(({ id }) => TablesMessage.Created({ table, id }))),
			)
		},
		Created: ($, { table, id }) => $.evolve({ adding: false }).run(push(recordRoute(table, id))),
	},
	subscriptions: ({ model }) => [RouterStack.subscription(TablesRoute, model.stack, (navigation) => TablesMessage.Navigated({ navigation }))],
	view: (h, model) => {
		const top = topOf(model.stack)
		const table = tableAt(top)
		const views = AsyncResult.getOrElse(h.queries.views, () => [])
		const link = (route: TablesRoute) => TablesRoute.print(route)
		const count = (result: typeof h.queries.companies) => (AsyncResult.isSuccess(result) ? result.value.length : undefined)
		const tables: FrameSection = { label: "Tables", items: TableName.literals.map((name) => ({
			id: name,
			label: name,
			icon: name === "Contacts" ? "person" as const : "building" as const,
			href: link(TablesRoute.Table({ params: { table: tableSlug(name) } })),
			count: count(name === "Companies" ? h.queries.companies : h.queries.contacts),
		})) }
		const sections: ReadonlyArray<FrameSection> = [
			tables,
			{ label: `${table} views`, items: views.map((v) => ({ id: `view:${v.id}`, label: v.label, href: link(viewRoute(table, v.id, views[0]?.id)), icon: v.view.layout === "form" ? "doc" as const : "grid" as const })) },
		]
		const current = top._tag === "View" ? `view:${top.params.view}` : top._tag === "Record" ? table : views[0] === undefined ? table : `view:${views[0].id}`
		return Toaster(h, { children: h.view.style({ flex: 1 }).children(AppFrame(h, {
			app: { name: "Fieldnotes", mark: "F", href: link(TablesRoute.Home()) },
			sections,
			// a tab's badge asks for attention; a table's size doesn't, so it stays in the sidebar
			tabBar: tables.items.map(({ count: _, ...tab }) => tab),
			current,
			title: top._tag === "Record" ? capital(noun[table][0]) : table,
			account: { name: crmMe.name, meta: "Customer CRM" },
			navigate: (href) => TablesMessage.Opened({ href }),
			drawer: { open: model.drawer, onOpenChange: (open) => TablesMessage.ChangedDrawer({ open }) },
			...(model.stack.length > 1 ? { back: { onPress: TablesMessage.PressedBack() } } : {}),
			actions: Button(h, {
				label: `New ${noun[table][0]}`, iconOnly: true, emphasis: "ghost", icon: Icon(h, "plus", 20),
				busy: model.adding, busyLabel: "Adding", onPress: TablesMessage.PressedNew(), testID: "new-record",
			}),
			main: Stack(h, {
				transition: screenTransition(h),
				entries: model.stack,
				screen: (s, { route }): Native.NoTextInput<never, ScreenServices> => screen(s, route),
			}),
		})) })
	},
})

const TablesNoDeps = Native.component({
	name: "TablesNative",
	props: Schema.Struct({ stack: RouterStack.Stack(TablesRoute) }),
	model: Schema.Struct({}),
	message: Schema.Never,
}).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => ThemeProvider(h, { view: () => LayoutProvider(h, { view: () => TablesShell(h, { props: { stack: h.props.stack } }) }) }),
})

const services = Layer.mergeAll(ListRecords.layer, ListFields.layer, ListViews.layer, GetRecord.layer, EditRecord.layer, CreateRecord.layer, RemoveRecords.layer,
	SaveView.layer, DeleteView.layer, SaveField.layer, DeleteField.layer)

/** The root for a native entry: the stack comes from the Router the entry provides. */
export const TablesNative = TablesNoDeps.pipe(Component.provide(services.pipe(Layer.provideMerge(BaseLive))))
