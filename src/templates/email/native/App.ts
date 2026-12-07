import { Stack } from "@effect/ui-native/kit/Stack"
import * as Native from "@effect/ui-native/Native"
import { Command, Component, Router, RouterStack, UiSchema } from "effect/ui"
import { Effect, Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import type { IconName } from "../../../icons/paths.ts"
import { localeSource } from "../../../locale/key.ts"
import { AppFrame, type FrameSection } from "../../../native/AppFrame.ts"
import { Button } from "../../../native/Button.ts"
import { Icon } from "../../../native/Icon.ts"
import { ThemeProvider, themeSource } from "../../../native/Theme.ts"
import { Toaster } from "../../../native/Toast.ts"
import { clock, sampleNow } from "../../shared/clock.ts"
import { inBox, type Label, MailTag, me, type SystemBox, systemBoxes } from "../domain/Mail.ts"
import { GetThread } from "../queries/GetThread.ts"
import { ListLabels } from "../queries/ListLabels.ts"
import { ListThreads } from "../queries/ListThreads.ts"
import { boxRoute, MailRoute } from "../routes.ts"
import { Mail, MailLive } from "../services/Mail.ts"
import { ChangeThreads, MarkRead, SendDraft } from "./commands.ts"
import { MailList } from "./screens/MailList.ts"
import { ThreadScreen } from "./screens/Thread.ts"

// The mail client on a phone: the app frame over a stack of screens, on the same routes, queries and
// service as the browser's. The drawer holds the mailboxes and labels; a conversation pushes over
// its list and Back returns to the list as it was left. The shell holds the stack and the clock, and
// answers the toasts' Undo.

const EmailNativeMessage = UiSchema.TaggedEnum({
	Navigated: { navigation: RouterStack.Navigation(MailRoute) },
	Ticked: { now: Schema.String },
	/** a toast's Undo: `change:<receipt>` or `send:<outgoing>` */
	PressedUndo: { toast: Schema.String },
	ChangedDrawer: { open: Schema.Boolean },
	PressedBack: {},
	PressedSearch: {},
	/** a link in the drawer */
	Opened: { href: Schema.String },
})

/** Puts a change back, or takes a queued message back before it goes. */
class UndoToast extends Command.Service<UndoToast>()("email/native/UndoToast", {
	args: { toast: Schema.String },
	invalidates: () => [MailTag],
}) {
	static readonly layer = this.toLayer(Mail.useSync((mail) => ({ toast }) => {
		const [kind, id = ""] = toast.split(":")
		return Effect.ignore(kind === "send" ? mail.cancelSend(id) : mail.undo(id))
	}))
}

const EmailNativeModel = Schema.Struct({ stack: RouterStack.Stack(MailRoute), now: Schema.String, drawer: Schema.Boolean })

const topOf = (stack: RouterStack.Stack<MailRoute>) => stack[stack.length - 1]!.route

const boxIcons: Readonly<Record<SystemBox, IconName>> = {
	inbox: "inbox", starred: "star", snoozed: "clock", sent: "send", scheduled: "calendar", drafts: "pencil", all: "mail", spam: "alert", trash: "trash",
}

/** The mailbox a route shows or was opened from: a system box's id, `label:<id>`, or null for search. */
const boxOf = (route: MailRoute): string | null => {
	switch (route._tag) {
		case "Box": case "Thread": return route.params.box
		case "Label": case "LabelThread": return `label:${route.params.label}`
		case "Search": case "SearchThread": return null
		default: return "inbox"
	}
}

const boxName = (box: string | null, labels: ReadonlyArray<Label>) =>
	box === null ? "Search" : box.startsWith("label:") ? (labels.find((l) => l.id === box.slice(6))?.name ?? "Label") : (systemBoxes.find((b) => b.id === box)?.label ?? "Mail")

const isList = (route: MailRoute) => route._tag === "Inbox" || route._tag === "Box" || route._tag === "Label" || route._tag === "Search"

// inside the theme provider, so the frame, the toasts and the screens read the theme it shares
const EmailShell = Native.component({
	name: "EmailShell",
	props: Schema.Struct({ stack: RouterStack.Stack(MailRoute) }),
	model: EmailNativeModel,
	message: EmailNativeMessage,
	reads: { theme: themeSource, locale: localeSource },
	queries: {
		threads: { query: ListThreads, args: () => ({}) },
		labels: { query: ListLabels, args: () => ({}) },
	},
}).make({
	init: ($) => ({ stack: $.props.stack, now: sampleNow, drawer: false }),
	update: {
		Navigated: ($, { navigation }) => $.evolve({ stack: (stack) => RouterStack.follow(MailRoute, stack, navigation), drawer: false }),
		Ticked: ($, { now }) => $.evolve({ now }),
		PressedUndo: ($, { toast }) => $.run(UndoToast.make({ toast })),
		ChangedDrawer: ($, { open }) => $.evolve({ drawer: open }),
		PressedBack: ($) => $.run(Router.Back.make().pipe(Command.asNoop)),
		PressedSearch: ($) => $.run(Router.push(MailRoute, MailRoute.Search({ search: { q: "" } })).pipe(Command.asNoop)),
		// a mailbox from the drawer takes the list's place; over a conversation it pushes
		Opened: ($, { href }) => Option.match(MailRoute.parse(href), {
			onNone: () => $.model,
			onSome: (route) => $.evolve({ drawer: false }).run((isList(topOf($.model.stack)) ? Router.replace(MailRoute, route) : Router.push(MailRoute, route)).pipe(Command.asNoop)),
		}),
	},
	subscriptions: ({ model }) => [
		RouterStack.subscription(MailRoute, model.stack, (navigation) => EmailNativeMessage.Navigated({ navigation })),
		clock((now) => EmailNativeMessage.Ticked({ now })),
	],
	view: (h, model) => {
		const top = topOf(model.stack)
		const labels = AsyncResult.getOrElse(h.queries.labels, () => [])
		const threads = AsyncResult.getOrElse(h.queries.threads, () => [])
		const unread = threads.filter((t) => t.unread && inBox(t, "inbox", model.now)).length
		const box = boxOf(top)
		const under = model.stack.length > 1 ? boxOf(model.stack[model.stack.length - 2]!.route) : null
		const sections: ReadonlyArray<FrameSection> = [
			{ items: systemBoxes.map((b) => ({ id: b.id, label: b.label, href: MailRoute.print(boxRoute(b.id)), icon: boxIcons[b.id], ...(b.id === "inbox" && unread > 0 ? { count: unread } : {}) })) },
			{ label: "Labels", items: labels.map((l) => ({ id: `label:${l.id}`, label: l.name, href: MailRoute.print(boxRoute(`label:${l.id}`)), dot: l.color })) },
		]
		return Toaster(h, {
			action: (toast) => (toast.id.startsWith("change:") || toast.id.startsWith("send:") ? { label: "Undo", message: EmailNativeMessage.PressedUndo({ toast: toast.id }) } : undefined),
			children: AppFrame(h, {
				app: { name: "Inkwell", mark: "I", href: MailRoute.print(MailRoute.Inbox()) },
				sections,
				current: box ?? undefined,
				account: { name: me.name, meta: me.email },
				...(isList(top) ? { title: boxName(box, labels) } : {}),
				navigate: (href) => EmailNativeMessage.Opened({ href }),
				drawer: { open: model.drawer, onOpenChange: (open) => EmailNativeMessage.ChangedDrawer({ open }) },
				...(model.stack.length > 1 ? { back: { onPress: EmailNativeMessage.PressedBack(), label: boxName(under, labels) } } : {}),
				...(top._tag === "Search" || top._tag === "SearchThread" ? {} : {
					actions: Button(h, { label: "Search", iconOnly: true, emphasis: "ghost", icon: Icon(h, "search", 18), onPress: EmailNativeMessage.PressedSearch() }),
				}),
				main: Stack(h, {
					entries: model.stack,
					screen: (s, { route }) =>
						MailRoute.match(route, {
							Inbox: () => MailList(s, { key: "list", props: { box: "inbox", query: null, now: model.now } }),
							Box: ({ params }) => MailList(s, { key: "list", props: { box: params.box, query: null, now: model.now } }),
							Label: ({ params }) => MailList(s, { key: "list", props: { box: `label:${params.label}`, query: null, now: model.now } }),
							Search: ({ search }) => MailList(s, { key: "list", props: { box: "all", query: search.q ?? "", now: model.now } }),
							Thread: ({ params }) => ThreadScreen(s, { key: "thread", props: { box: params.box, id: params.id, query: null, now: model.now } }),
							LabelThread: ({ params }) => ThreadScreen(s, { key: "thread", props: { box: `label:${params.label}`, id: params.id, query: null, now: model.now } }),
							SearchThread: ({ params, search }) => ThreadScreen(s, { key: "thread", props: { box: "all", id: params.id, query: search.q ?? "", now: model.now } }),
							// settings stay in the browser for now: a phone opens the inbox
							Settings: () => MailList(s, { key: "list", props: { box: "inbox", query: null, now: model.now } }),
							SettingsTab: () => MailList(s, { key: "list", props: { box: "inbox", query: null, now: model.now } }),
							NotFound: () => MailList(s, { key: "list", props: { box: "inbox", query: null, now: model.now } }),
						}),
				}),
			}),
		})
	},
})

const EmailNativeNoDeps = Native.component({
	name: "EmailNative",
	props: Schema.Struct({ stack: RouterStack.Stack(MailRoute) }),
	model: Schema.Struct({}),
	message: Schema.Never,
}).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => ThemeProvider(h, { view: () => EmailShell(h, { props: { stack: h.props.stack } }) }),
})

const services = Layer.mergeAll(ListThreads.layer, ListLabels.layer, GetThread.layer, ChangeThreads.layer, MarkRead.layer, SendDraft.layer, UndoToast.layer)

/** The root for a native entry: the stack comes from the Router the entry provides. */
export const EmailNative = EmailNativeNoDeps.pipe(Component.provide(services.pipe(Layer.provideMerge(MailLive))))
