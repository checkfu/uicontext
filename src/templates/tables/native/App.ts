import { Stack } from "@effect/ui-native/kit/Stack"
import * as Native from "@effect/ui-native/Native"
import { Command, Component, Router, RouterStack, UiSchema } from "effect/ui"
import { Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { AssistantMode } from "../../../blocks/AssistantPanel.core.ts"
import { accepted, Outcome, refused } from "../../../domain/Outcome.ts"
import { only } from "../../../Emit.ts"
import { AssistantPanel } from "../../../native/AssistantPanel.ts"
import { Toaster } from "../../../native/Toast.ts"
import { AppFrame, type FrameSection } from "../../../native/AppFrame.ts"
import { Button } from "../../../native/Button.ts"
import { ConfirmDialog, Dialog } from "../../../native/Dialog.ts"
import { TextField } from "../../../native/TextField.ts"
import { contextMenuClosed, ContextMenuState, type MenuEntry } from "../../../Menu.core.ts"
import { Icon } from "../../../native/Icon.ts"
import { LayoutProvider, type ServicesOf, screenTransition } from "../../../native/Layout.ts"
import { ThemeProvider, themeSource } from "../../../native/Theme.ts"
import { localeSource } from "../../../locale/key.ts"
import { pushTo, topOf } from "../../../layout/stack.ts"
import { crmAssistant, crmMe, noun, TableName, tableOf, tableSlug } from "../domain/Base.ts"
import { sampleNow } from "../../shared/clock.ts"
import { GetAssistant } from "../queries/GetAssistant.ts"
import { GetRecord } from "../queries/GetRecord.ts"
import { ListFields } from "../queries/ListFields.ts"
import { ListRecords } from "../queries/ListRecords.ts"
import { ListViews } from "../queries/ListViews.ts"
import { recordRoute, TablesRoute, viewRoute } from "../routes.ts"
import { BaseLive } from "../services/Base.ts"
import { RecordScreen } from "./screens/Record.ts"
import { TableScreen } from "./screens/Table.ts"
import { AnswerAssistant, AskAssistant, CreateRecord, DeleteField, DeleteView, EditRecord, LocateChange, RemoveRecords, SaveField, SaveView } from "../writes.ts"

// The database on a phone: a stack of screens over the same routes, queries and service as the
// browser's. A table is the bottom screen and a record pushes over it; the tab bar holds the tables,
// and the drawer the current table's saved views. The + on the bar adds a record and opens it. The
// assistant opens as a sheet over any screen, as the browser's docks beside the page: ask it about
// the base, or have it propose edits to accept, undo or dismiss; a change's link opens its record.
// A long press on a view in the drawer opens, renames, duplicates or deletes it.

const TablesMessage = UiSchema.TaggedEnum({
	Navigated: { navigation: RouterStack.Navigation(TablesRoute) },
	ChangedDrawer: { open: Schema.Boolean },
	PressedBack: {},
	Opened: { href: Schema.String },
	PressedNew: {},
	Created: { table: TableName, id: Schema.String },
	PressedAssistant: {},
	ClosedAssistant: {},
	PickedAssistantMode: { mode: AssistantMode },
	SentAssistant: { text: Schema.String },
	CompletedAskAssistant: {},
	AnsweredAssistant: { answer: Schema.Literals(["accept", "undo", "dismiss"]), changes: Schema.Array(Schema.String), request: Schema.String },
	SucceededAssistantChange: { request: Schema.String },
	FailedAssistantChange: { request: Schema.String, reason: Schema.String },
	OpenedAssistantTarget: { change: Schema.String },
	SucceededLocateChange: { target: Schema.NullOr(Schema.Struct({ table: TableName, id: Schema.String })) },
	ChangedLinkMenu: { menu: ContextMenuState },
	PickedViewAction: { view: Schema.String, value: Schema.String },
	TypedViewName: { name: Schema.String },
	PressedSaveViewName: {},
	ClosedRename: {},
	ConfirmedDeleteView: {},
	ClosedDeleteView: {},
	SavedView: {},
})

const TablesModel = Schema.Struct({
	stack: RouterStack.Stack(TablesRoute),
	drawer: Schema.Boolean,
	adding: Schema.Boolean,
	assistant: Schema.Struct({ open: Schema.Boolean, mode: AssistantMode, asking: Schema.Boolean, outcomes: Schema.Array(Outcome) }),
	/** a drawer view's long-press menu */
	linkMenu: ContextMenuState,
	/** the view being renamed from that menu, and its name so far */
	renaming: Schema.NullOr(Schema.Struct({ view: Schema.String, name: Schema.String })),
	/** the view whose delete is being confirmed */
	deleting: Schema.NullOr(Schema.String),
})

/** A drawer view's actions; the last view stays, so it has no Delete. */
const viewEntries = (count: number): ReadonlyArray<MenuEntry> => [
	{ _tag: "Item", value: "open", label: "Open" },
	{ _tag: "Item", value: "rename", label: "Rename…" },
	{ _tag: "Item", value: "duplicate", label: "Duplicate" },
	...(count > 1 ? [{ _tag: "Item" as const, value: "delete", label: "Delete view…", tone: "danger" as const }] : []),
]

const VIEW = "view:"
const saved = () => TablesMessage.SavedView()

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
		talk: { query: GetAssistant, args: () => ({}) },
	},
}).make({
	init: ($) => ({ stack: $.props.stack, drawer: false, adding: false, assistant: { open: false, mode: "build" as const, asking: false, outcomes: [] }, linkMenu: contextMenuClosed, renaming: null, deleting: null }),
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
		PressedAssistant: ($) => $.evolve({ drawer: false, assistant: (a) => ({ ...a, open: true }) }),
		ClosedAssistant: ($) => $.evolve({ assistant: (a) => ({ ...a, open: false }) }),
		PickedAssistantMode: ($, { mode }) => $.evolve({ assistant: (a) => ({ ...a, mode }) }),
		SentAssistant: ($, { text }) =>
			$.evolve({ assistant: (a) => ({ ...a, asking: true }) })
				.run(AskAssistant.make({ text, mode: $.model.assistant.mode, at: sampleNow }).pipe(Command.map(() => TablesMessage.CompletedAskAssistant()), Command.afterRefetch("3 seconds"))),
		CompletedAskAssistant: ($) => $.evolve({ assistant: (a) => ({ ...a, asking: false }) }),
		AnsweredAssistant: ($, { answer, changes, request }) =>
			$.run(AnswerAssistant.make({ answer, changes, request }).pipe(
				Command.match({
					onSuccess: () => TablesMessage.SucceededAssistantChange({ request }),
					onFailure: ({ reason }) => TablesMessage.FailedAssistantChange({ request, reason }),
				}),
				Command.afterRefetch("3 seconds"),
			)),
		SucceededAssistantChange: ($, { request }) => $.evolve({ assistant: (a) => ({ ...a, outcomes: [...a.outcomes.slice(-40), accepted(request)] }) }),
		FailedAssistantChange: ($, { request, reason }) => $.evolve({ assistant: (a) => ({ ...a, outcomes: [...a.outcomes.slice(-40), refused(request, reason)] }) }),
		OpenedAssistantTarget: ($, { change }) => $.run(LocateChange.make({ change }).pipe(Command.map((target) => TablesMessage.SucceededLocateChange({ target })))),
		// the record opens over the list, with the sheet out of its way
		SucceededLocateChange: ($, { target }) =>
			target === null ? $.model : $.evolve({ assistant: (a) => ({ ...a, open: false }) }).run(push(recordRoute(target.table, target.id))),
		ChangedLinkMenu: ($, { menu }) => $.evolve({ linkMenu: menu }),
		PickedViewAction: ($, { view, value }) => {
			const closed = $.evolve({ linkMenu: contextMenuClosed })
			const table = tableAt(topOf($.model.stack))
			const views = AsyncResult.getOrElse($.queries.views, () => [])
			const picked = views.find((v) => v.id === view)
			if (picked === undefined) return closed
			switch (value) {
				case "open": return $.evolve({ linkMenu: contextMenuClosed, drawer: false }).run(Router.replace(TablesRoute, viewRoute(table, view, views[0]?.id)).pipe(Command.asNoop))
				case "rename": return $.evolve({ linkMenu: contextMenuClosed, drawer: false, renaming: { view, name: picked.label } })
				case "duplicate": return closed.run(SaveView.make({ table, id: null, label: `${picked.label} copy`, view: picked.view }).pipe(Command.match({ onSuccess: saved, onFailure: saved })))
				case "delete": return $.evolve({ linkMenu: contextMenuClosed, drawer: false, deleting: view })
				default: return closed
			}
		},
		TypedViewName: ($, { name }) => $.evolve({ renaming: (r) => (r === null ? null : { ...r, name }) }),
		PressedSaveViewName: ($) => {
			const r = $.model.renaming
			const name = r?.name.trim() ?? ""
			if (r === null || name === "") return $.model
			const closed = $.evolve({ renaming: null })
			const picked = AsyncResult.getOrElse($.queries.views, () => []).find((v) => v.id === r.view)
			return picked === undefined || picked.label === name ? closed
				: closed.run(SaveView.make({ table: tableAt(topOf($.model.stack)), id: r.view, label: name, view: picked.view }).pipe(Command.match({ onSuccess: saved, onFailure: saved })))
		},
		ClosedRename: ($) => $.evolve({ renaming: null }),
		// the shown view deleted, the table's first view shows
		ConfirmedDeleteView: ($) => {
			const view = $.model.deleting
			if (view === null) return $.model
			const top = topOf($.model.stack)
			const table = tableAt(top)
			const closed = $.evolve({ deleting: null }).run(DeleteView.make({ table, id: view }).pipe(Command.match({ onSuccess: saved, onFailure: saved })))
			return top._tag === "View" && top.params.view === view ? closed.run(Router.replace(TablesRoute, TablesRoute.Table({ params: { table: tableSlug(table) } })).pipe(Command.asNoop)) : closed
		},
		ClosedDeleteView: ($) => $.evolve({ deleting: null }),
		SavedView: ($) => $.model,
	},
	subscriptions: ({ model }) => [RouterStack.subscription(TablesRoute, model.stack, (navigation) => TablesMessage.Navigated({ navigation }))],
	view: (h, model) => {
		const top = topOf(model.stack)
		const table = tableAt(top)
		const views = AsyncResult.getOrElse(h.queries.views, () => [])
		const talk = h.queries.talk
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
		const renaming = model.renaming
		const rename = Dialog(h, {
			key: "rename-view",
			open: renaming !== null,
			title: "Rename view",
			onOpenChange: (o) => (o ? undefined : TablesMessage.ClosedRename()),
			children: [TextField(h, { key: "name", label: "Name", value: renaming?.name ?? "", returnKey: "done", onChange: (name) => TablesMessage.TypedViewName({ name }), onSubmit: TablesMessage.PressedSaveViewName(), testID: "view-name" })],
			footer: [
				Button(h, { label: "Cancel", emphasis: "ghost", onPress: TablesMessage.ClosedRename() }).key("cancel"),
				Button(h, { label: "Save", tone: "accent", disabled: (renaming?.name ?? "").trim() === "", onPress: TablesMessage.PressedSaveViewName(), testID: "view-name-save" }).key("save"),
			],
		})
		const confirmDelete = ConfirmDialog(h, {
			key: "delete-view",
			open: model.deleting !== null,
			title: `Delete the view “${views.find((v) => v.id === model.deleting)?.label ?? ""}”?`,
			description: "Its records stay.",
			confirmLabel: "Delete view",
			onCancel: TablesMessage.ClosedDeleteView(),
			onConfirm: TablesMessage.ConfirmedDeleteView(),
		})
		return Toaster(h, { children: (toasts) => h.view.style({ flex: 1 }).children(AppFrame(h, {
			overlay: toasts,
			// a long press on a view opens, renames, duplicates or deletes it
			linkMenu: {
				state: model.linkMenu,
				onStateChange: (menu) => TablesMessage.ChangedLinkMenu({ menu }),
				entries: (link) => (link.id.startsWith(VIEW) ? viewEntries(views.length) : []),
				onSelect: (event, link) => (event._tag === "RequestedPick" && link.startsWith(VIEW) ? TablesMessage.PickedViewAction({ view: link.slice(VIEW.length), value: event.value }) : undefined),
			},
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
			actions: [
				Button(h, {
					label: "Assistant", iconOnly: true, emphasis: "ghost", icon: Icon(h, "spark", 20), onPress: TablesMessage.PressedAssistant(), testID: "open-assistant",
				}).key("assistant"),
				Button(h, {
					label: `New ${noun[table][0]}`, iconOnly: true, emphasis: "ghost", icon: Icon(h, "plus", 20),
					busy: model.adding, busyLabel: "Adding", onPress: TablesMessage.PressedNew(), testID: "new-record",
				}).key("new"),
			],
			panel: {
				open: model.assistant.open,
				label: "Assistant",
				closed: TablesMessage.ClosedAssistant(),
				content: AssistantPanel(h, {
					key: "assistant",
					props: {
						agentId: "tables-assistant", agent: crmAssistant, me: crmMe.id, mode: model.assistant.mode, context: "Customer CRM",
						messages: AsyncResult.isSuccess(talk) ? talk.value.messages : [], changes: AsyncResult.isSuccess(talk) ? talk.value.changes : [],
						outcomes: model.assistant.outcomes, running: model.assistant.asking,
					},
					onEmit: only({
						RequestedMode: ({ mode }) => TablesMessage.PickedAssistantMode({ mode }),
						RequestedSend: ({ text }) => TablesMessage.SentAssistant({ text }),
						RequestedAccept: ({ change, request }) => TablesMessage.AnsweredAssistant({ answer: "accept", changes: [change], request }),
						RequestedAcceptAll: ({ changes, request }) => TablesMessage.AnsweredAssistant({ answer: "accept", changes, request }),
						RequestedUndo: ({ change, request }) => TablesMessage.AnsweredAssistant({ answer: "undo", changes: [change], request }),
						RequestedDismiss: ({ change, request }) => TablesMessage.AnsweredAssistant({ answer: "dismiss", changes: [change], request }),
						RequestedOpenTarget: ({ change }) => TablesMessage.OpenedAssistantTarget({ change }),
					}),
				}),
			},
			main: Stack(h, {
				transition: screenTransition(h),
				entries: model.stack,
				screen: (s, { route }): Native.NoTextInput<never, ScreenServices> => screen(s, route),
			}),
		}), rename, confirmDelete) })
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
	SaveView.layer, DeleteView.layer, SaveField.layer, DeleteField.layer, GetAssistant.layer, AskAssistant.layer, AnswerAssistant.layer, LocateChange.layer)

/** The root for a native entry: the stack comes from the Router the entry provides. */
export const TablesNative = TablesNoDeps.pipe(Component.provide(services.pipe(Layer.provideMerge(BaseLive))))
