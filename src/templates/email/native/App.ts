import { SafeArea } from "@effect/ui-native/kit/SafeArea"
import { Stack } from "@effect/ui-native/kit/Stack"
import * as Native from "@effect/ui-native/Native"
import { Command, Component, RouterStack, UiSchema } from "effect/ui"
import { Effect, Layer, Schema } from "effect"
import { ThemeProvider, themeOf, themeSource } from "../../../native/Theme.ts"
import { Toaster } from "../../../native/Toast.ts"
import { clock, sampleNow } from "../../shared/clock.ts"
import { MailTag } from "../domain/Mail.ts"
import { GetThread } from "../queries/GetThread.ts"
import { ListLabels } from "../queries/ListLabels.ts"
import { ListThreads } from "../queries/ListThreads.ts"
import { MailRoute } from "../routes.ts"
import { Mail, MailLive } from "../services/Mail.ts"
import { ChangeThreads, MarkRead, SendDraft } from "./commands.ts"
import { MailList } from "./screens/MailList.ts"
import { ThreadScreen } from "./screens/Thread.ts"

// The mail client on a phone: a stack of screens over the same routes, queries and service as the
// browser's. The inbox is the bottom screen; a conversation pushes over it and Back returns to the
// list as it was left. The root holds the stack and the clock, and answers the toasts' Undo.

const EmailNativeMessage = UiSchema.TaggedEnum({
	Navigated: { navigation: RouterStack.Navigation(MailRoute) },
	Ticked: { now: Schema.String },
	/** a toast's Undo: `change:<receipt>` or `send:<outgoing>` */
	PressedUndo: { toast: Schema.String },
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

const EmailNativeModel = Schema.Struct({ stack: RouterStack.Stack(MailRoute), now: Schema.String })

// inside the theme provider, so the toasts and the screens read the theme it shares
const EmailShell = Native.component({
	name: "EmailShell",
	props: Schema.Struct({ stack: RouterStack.Stack(MailRoute) }),
	model: EmailNativeModel,
	message: EmailNativeMessage,
	reads: { theme: themeSource },
}).make({
	init: ($) => ({ stack: $.props.stack, now: sampleNow }),
	update: {
		Navigated: ($, { navigation }) => $.evolve({ stack: (stack) => RouterStack.follow(MailRoute, stack, navigation) }),
		Ticked: ($, { now }) => $.evolve({ now }),
		PressedUndo: ($, { toast }) => $.run(UndoToast.make({ toast })),
	},
	subscriptions: ({ model }) => [
		RouterStack.subscription(MailRoute, model.stack, (navigation) => EmailNativeMessage.Navigated({ navigation })),
		clock((now) => EmailNativeMessage.Ticked({ now })),
	],
	view: (h, model) =>
		Toaster(h, {
			action: (toast) => (toast.id.startsWith("change:") || toast.id.startsWith("send:") ? { label: "Undo", message: EmailNativeMessage.PressedUndo({ toast: toast.id }) } : undefined),
			children: SafeArea(h).style({ flex: 1, backgroundColor: themeOf(h).color.app }).children(
				Stack(h, {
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
			),
		}),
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
