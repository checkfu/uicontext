import * as Native from "@effect/ui-native/Native"
import { Command, Component, Router, RouterStack, UiSchema } from "effect/ui"
import { Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import type { IconName } from "../../../icons/paths.ts"
import { localeSource } from "../../../locale/key.ts"
import { AppFrame, type FrameSection } from "../../../native/AppFrame.ts"
import { Button } from "../../../native/Button.ts"
import { EmptyState } from "../../../native/EmptyState.ts"
import { Icon } from "../../../native/Icon.ts"
import { type Page, pageOf, withPage } from "../../../native/LargeTitle.ts"
import { LayoutProvider, layoutSource, type ServicesOf, splitPush, stackPanes } from "../../../native/Layout.ts"
import { ThemeProvider, themeSource } from "../../../native/Theme.ts"
import { postToast, Toaster, ToastPost } from "../../../native/Toast.ts"
import { topOf } from "../../../layout/stack.ts"
import { clock, sampleNow } from "../../shared/clock.ts"
import { inBox, type Label, me, type SystemBox, systemBoxes } from "../domain/Mail.ts"
import { GetSettings } from "../queries/GetSettings.ts"
import { GetThread } from "../queries/GetThread.ts"
import { ListLabels } from "../queries/ListLabels.ts"
import { ListThreads } from "../queries/ListThreads.ts"
import { boxRoute, MailRoute } from "../routes.ts"
import { MailLive } from "../services/Mail.ts"
import { BlockSender, CancelScheduled, ChangeThreads, CreateLabel, MarkRead, RespondInvite, SaveSettings, SendDraft, UndoLast, Unsubscribe } from "../writes.ts"
import { ListOutbox } from "../queries/ListOutbox.ts"
import { MailList } from "./screens/MailList.ts"
import { SettingsScreen } from "./screens/Settings.ts"
import { ThreadScreen } from "./screens/Thread.ts"

// The mail client on a phone: the app frame over a stack of screens, on the same routes, queries and
// service as the browser's. The drawer holds the mailboxes and labels; a conversation pushes over
// its list and Back returns to the list as it was left. The shell holds the stack and the clock, and
// answers the toasts' Undo. On a tablet the mailboxes sit in a sidebar, and held sideways (or across
// two screens) a conversation opens beside its list.

const EmailNativeMessage = UiSchema.TaggedEnum({
	Navigated: { navigation: RouterStack.Navigation(MailRoute) },
	Ticked: { now: Schema.String },
	/** a toast's Undo: `change:<receipt>` or `send:<outgoing>` */
	PressedUndo: { toast: Schema.String },
	Undid: {},
	FailedUndo: { reason: Schema.String },
	ChangedDrawer: { open: Schema.Boolean },
	PressedBack: {},
	PressedSearch: {},
	/** a link in the drawer */
	Opened: { href: Schema.String },
})

/** The routes that open in the detail pane on a split screen. */
const isRecord = (route: MailRoute) => route._tag === "Thread" || route._tag === "LabelThread" || route._tag === "SearchThread"

const EmailNativeModel = Schema.Struct({
	stack: RouterStack.Stack(MailRoute),
	now: Schema.String,
	drawer: Schema.Boolean,
	/** the shell's own toast, such as a failed Undo: it draws the Toaster, so it posts rather than sends */
	toast: Schema.NullOr(ToastPost),
})


const boxIcons: Readonly<Record<SystemBox, IconName>> = {
	inbox: "inbox", starred: "star", snoozed: "clock", sent: "send", scheduled: "calendar", drafts: "pencil", all: "mail", spam: "alert", trash: "trash",
}

/** The mailbox a route shows or was opened from: a system box's id, `label:<id>`, or null for search. */
const boxOf = (route: MailRoute): string | null => {
	switch (route._tag) {
		case "Box": case "Thread": return route.params.box
		case "Label": case "LabelThread": return `label:${route.params.label}`
		case "Search": case "SearchThread": return null
		case "Settings": case "SettingsTab": return "settings"
		default: return "inbox"
	}
}

const boxName = (box: string | null, labels: ReadonlyArray<Label>) =>
	box === null ? "Search" : box === "settings" ? "Settings" : box.startsWith("label:") ? (labels.find((l) => l.id === box.slice(6))?.name ?? "Label") : (systemBoxes.find((b) => b.id === box)?.label ?? "Mail")

const isList = (route: MailRoute) => route._tag === "Inbox" || route._tag === "Box" || route._tag === "Label" || route._tag === "Search"

/** The places whose screens draw their large title at the top of their list. */
const scrollsTitle = (route: MailRoute) => {
	switch (route._tag) {
		case "Inbox": case "Box": case "Label": case "Settings": case "SettingsTab": return true
		default: return false
	}
}

/** Each route's screen. */
const screen = (s: Native.H<never>, route: MailRoute, now: string, page?: Page) =>
	MailRoute.match(route, {
		Inbox: () => MailList(s, { key: "list", props: { box: "inbox", query: null, now, ...withPage(page) } }),
		Box: ({ params }) => MailList(s, { key: "list", props: { box: params.box, query: null, now, ...withPage(page) } }),
		Label: ({ params }) => MailList(s, { key: "list", props: { box: `label:${params.label}`, query: null, now, ...withPage(page) } }),
		Search: ({ search }) => MailList(s, { key: "list", props: { box: "all", query: search.q ?? "", now } }),
		Thread: ({ params }) => ThreadScreen(s, { key: "thread", props: { box: params.box, id: params.id, query: null, now } }),
		LabelThread: ({ params }) => ThreadScreen(s, { key: "thread", props: { box: `label:${params.label}`, id: params.id, query: null, now } }),
		SearchThread: ({ params, search }) => ThreadScreen(s, { key: "thread", props: { box: "all", id: params.id, query: search.q ?? "", now } }),
		Settings: () => SettingsScreen(s, { key: "settings", props: { tab: null, now, ...withPage(page) } }),
		SettingsTab: ({ params }) => SettingsScreen(s, { key: "settings", props: { tab: params.tab, now, ...withPage(page) } }),
		NotFound: () => NotFound(s, { key: "missing" }),
	})

/** What every screen needs, so the stack asks for all of it. */
type ScreenServices = ServicesOf<ReturnType<typeof screen>>

/** A link to a page that isn't here. */
const NotFound = Native.component({
	name: "MailNotFound",
	model: Schema.Struct({}),
	message: Schema.Never,
	reads: { theme: themeSource },
}).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => EmptyState(h, { title: "This page isn't here", hint: "The link may be old. Your mail is in the drawer." }),
})

// inside the theme provider, so the frame, the toasts and the screens read the theme it shares
const EmailShell = Native.component({
	name: "EmailShell",
	props: Schema.Struct({ stack: RouterStack.Stack(MailRoute) }),
	model: EmailNativeModel,
	message: EmailNativeMessage,
	reads: { theme: themeSource, locale: localeSource, layout: layoutSource },
	queries: {
		threads: { query: ListThreads, args: () => ({}) },
		labels: { query: ListLabels, args: () => ({}) },
	},
}).make({
	init: ($) => ({ stack: $.props.stack, now: sampleNow, drawer: false, toast: null }),
	update: {
		Navigated: ($, { navigation }) => $.evolve({ stack: (stack) => RouterStack.follow(MailRoute, stack, navigation), drawer: false }),
		Ticked: ($, { now }) => $.evolve({ now }),
		PressedUndo: ($, { toast }) => {
			// a change's receipt is put back; a queued message is taken back before it goes
			// a draft's id holds a time, colons and all: the id is everything after the kind
			const [kind, ...rest] = toast.split(":")
			const id = rest.join(":")
			const failed = (e: { readonly reason: string }) => EmailNativeMessage.FailedUndo({ reason: e.reason })
			return kind === "send"
				? $.run(CancelScheduled.make({ id }).pipe(Command.match({ onSuccess: () => EmailNativeMessage.Undid(), onFailure: failed })))
				: $.run(UndoLast.make({ receipt: id }).pipe(Command.match({ onSuccess: () => EmailNativeMessage.Undid(), onFailure: failed })))
		},
		ChangedDrawer: ($, { open }) => $.evolve({ drawer: open }),
		Undid: ($) => $.model,
		FailedUndo: ($, { reason }) => $.evolve({ toast: (post) => postToast(post, { id: "undo-failed", title: "Couldn't undo it", description: reason, variant: "danger" }) }),
		PressedBack: ($) => $.run(Router.Back.make().pipe(Command.asNoop)),
		PressedSearch: ($) => $.run(Router.push(MailRoute, MailRoute.Search({ search: { q: "" } })).pipe(Command.asNoop)),
		// a mailbox from the drawer takes the place of a list or settings; over a conversation it pushes
		Opened: ($, { href }) => Option.match(MailRoute.parse(href), {
			onNone: () => $.model,
			onSome: (route) => $.evolve({ drawer: false }).run((isList(topOf($.model.stack)) || boxOf(topOf($.model.stack)) === "settings" ? Router.replace(MailRoute, route) : Router.push(MailRoute, route)).pipe(Command.asNoop)),
		}),
	},
	subscriptions: ({ model }) => [
		RouterStack.subscription(MailRoute, model.stack, (navigation) => EmailNativeMessage.Navigated({ navigation })),
		clock((now) => EmailNativeMessage.Ticked({ now })),
	],
	view: (h, model) => {
		const labels = AsyncResult.getOrElse(h.queries.labels, () => [])
		/** The bar's title over a route, when it has one. */
		const titleOf = (route: MailRoute): string | undefined =>
			isList(route) ? boxName(boxOf(route), labels) : route._tag === "Settings" || route._tag === "SettingsTab" ? "Settings" : undefined
		// a place at the bottom of the stack draws its large title and scrolls it away
		const pageFor = (entry: RouterStack.Entry<MailRoute>): Page | undefined => {
			const title = titleOf(entry.route)
			return entry.id === model.stack[0]?.id && scrollsTitle(entry.route) && title !== undefined ? pageOf(entry, title, entry.route._tag === "Settings" || entry.route._tag === "SettingsTab" ? "grouped" : undefined) : undefined
		}
		const panes = stackPanes(h, {
			entries: model.stack,
			isRecord,
			lists: isList,
			screen: (s, entry): Native.NoTextInput<never, ScreenServices> => screen(s, entry.route, model.now, pageFor(entry)),
			empty: EmptyState(h, { title: "No conversation open", hint: "Pick one from the list." }),
		})
		const top = topOf(panes.list)
		const first = panes.list.length === 1 ? panes.list[0] : undefined
		const title = titleOf(top)
		const threads = AsyncResult.getOrElse(h.queries.threads, () => [])
		const unread = threads.filter((t) => t.unread && inBox(t, "inbox", model.now)).length
		const box = boxOf(top)
		const under = panes.list.length > 1 ? boxOf(panes.list[panes.list.length - 2]!.route) : null
		const sections: ReadonlyArray<FrameSection> = [
			{ items: systemBoxes.map((b) => ({ id: b.id, label: b.label, href: MailRoute.print(boxRoute(b.id)), icon: boxIcons[b.id], ...(b.id === "inbox" && unread > 0 ? { count: unread } : {}) })) },
			{ label: "Labels", items: labels.map((l) => ({ id: `label:${l.id}`, label: l.name, href: MailRoute.print(boxRoute(`label:${l.id}`)), dot: l.color })) },
			{ items: [{ id: "settings", label: "Settings", href: MailRoute.print(MailRoute.Settings()), icon: "settings" }] },
		]
		return Toaster(h, {
			post: model.toast,
			action: (toast) => (toast.id.startsWith("change:") || toast.id.startsWith("send:") ? { label: "Undo", message: EmailNativeMessage.PressedUndo({ toast: toast.id }) } : undefined),
			children: AppFrame(h, {
				app: { name: "Inkwell", mark: "I", href: MailRoute.print(MailRoute.Inbox()) },
				sections,
				current: box ?? undefined,
				account: { name: me.name, meta: me.email },
				...(title === undefined ? {} : { title }),
				page: first === undefined ? undefined : pageFor(first),
				navigate: (href) => EmailNativeMessage.Opened({ href }),
				drawer: { open: model.drawer, onOpenChange: (open) => EmailNativeMessage.ChangedDrawer({ open }) },
				...(panes.list.length > 1 ? { back: { onPress: EmailNativeMessage.PressedBack(), label: boxName(under, labels) } } : {}),
				...(top._tag === "Search" || top._tag === "SearchThread" ? {} : {
					actions: Button(h, { label: "Search", iconOnly: true, emphasis: "ghost", icon: Icon(h, "search", 18), onPress: EmailNativeMessage.PressedSearch() }),
				}),
				main: panes.main,
				// a conversation draws its own heading
				...(panes.detail === undefined ? {} : { detail: panes.detail }),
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
	view: (h) => ThemeProvider(h, { view: () => LayoutProvider(h, { view: () => EmailShell(h, { props: { stack: h.props.stack } }) }) }),
})

const services = Layer.mergeAll(splitPush(isRecord), ListThreads.layer, ListLabels.layer, GetThread.layer, GetSettings.layer, SaveSettings.layer, ChangeThreads.layer, MarkRead.layer, SendDraft.layer, UndoLast.layer,
	ListOutbox.layer, CancelScheduled.layer, BlockSender.layer, CreateLabel.layer, RespondInvite.layer, Unsubscribe.layer)

/** The root for a native entry: the stack comes from the Router the entry provides. */
export const EmailNative = EmailNativeNoDeps.pipe(Component.provide(services.pipe(Layer.provideMerge(MailLive))))
