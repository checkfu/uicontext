import * as AccessibilityInfo from "@effect/ui-native/kit/AccessibilityInfo"
import * as Animation from "@effect/ui-native/kit/Animation"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import { SafeArea } from "@effect/ui-native/kit/SafeArea"
import * as Native from "@effect/ui-native/Native"
import { Command, type Component, UiSchema, type View } from "effect/ui"
import { Effect, Schema } from "effect"
import { labels } from "../locale/labels.ts"
import { toastLabels } from "../locale/en/toast.ts"
import { showToast, type ToastPost, variantOf } from "../Toast.core.ts"
import { Icon } from "./Icon.ts"
import { themed, themeOf, pressFeedback } from "./Theme.ts"

export { closeToast, postToast, showToast, type ToastInput, ToastPost, ToastVariant, variantOf } from "../Toast.core.ts"

const { t } = labels(toastLabels)

// Toast on a phone: a short note that something happened ("Issue archived"), shown above the bottom
// edge and gone after a few seconds. A screen reader announces it without moving focus. The app wraps
// its screens in a Toaster once; any component inside posts a toast by sending to the provider, the
// same message as in the browser:
//
//   Toaster(h, { children: [App(h, {})], action: (toast) => toast.id.startsWith("archived:")
//     ? { label: "Undo", message: Msg.ClickedUndo({ id: toast.id }) } : undefined })
//
//   // in App's update
//   $.send(ToastProvider, showToast({ id: `archived:${issue.id}`, title: "Issue archived", variant: "success" }))
//
// An action, such as Undo, is one button on the toast: a press closes the toast and sends its message
// to the component that renders the Toaster. That component sits outside the provider, so it posts
// its own toasts (from AppFrame's drawer, say) through the Toaster's `post` instead:
//
//   Copied: ($) => $.evolve({ toast: (post) => postToast(post, { id: "link-copied", title: "Link copied" }) })
//   Toaster(h, { post: model.toast, children: ... })

/** A toast's content, as `showToast` posts it. */
export const ToastData = Schema.Struct({
	id: Schema.String,
	title: Schema.optional(Schema.String),
	description: Schema.optional(Schema.String),
	type: Schema.optional(Schema.String),
	timeout: Schema.optional(Schema.Number),
})
export type ToastData = typeof ToastData.Type

/** A toast as the Toaster draws it: its content, and whether it waits behind the limit. */
export interface ToastItem extends ToastData {
	readonly limited: boolean
}

const ToastProviderProps = Schema.Struct({
	/** milliseconds before a toast without its own closes, 5000 by default; 0 keeps them */
	timeout: Schema.optional(Schema.Number),
	/** how many show at once, 3 by default */
	limit: Schema.optional(Schema.Number),
	/** a toast from the component that renders the provider, which can't send to it: shown each time `n` changes */
	post: Schema.optional(Schema.Struct({ n: Schema.Number, toast: ToastData })),
})

const ToastMessage = UiSchema.TaggedEnum({
	RequestedAdd: { toast: ToastData },
	RequestedUpdate: ToastData.fields,
	RequestedClose: { id: Schema.String },
	PressedClose: { id: Schema.String },
	PressedAction: { id: Schema.String },
	CompletedWait: { id: Schema.String },
	Announced: {},
})

const ToastEvents = UiSchema.TaggedEnum({
	/** the person closed the toast, or its time ran out */
	Dismissed: { id: Schema.String },
	/** the person pressed the toast's action; it has closed */
	Acted: { toast: ToastData },
})

const Wait = Command.make("Toast.Wait", { args: { id: Schema.String, timeout: Schema.Number }, mode: "switch", group: ["id"] }, ({ id, timeout }) =>
	Effect.as(Effect.sleep(timeout), ToastMessage.CompletedWait({ id })),
)

const announce = (toast: ToastData) =>
	AccessibilityInfo.Announce.make({ announcement: [toast.title, toast.description].filter((s) => s !== undefined).join(". ") }).pipe(
		Command.as(ToastMessage.Announced()),
	)

type ToastModel = { readonly toasts: ReadonlyArray<ToastData> }
type Step = { readonly props: typeof ToastProviderProps.Type; readonly model: ToastModel }

const timeoutOf = ($: Step, toast: ToastData) => toast.timeout ?? $.props.timeout ?? 5000
const timer = ($: Step, toast: ToastData) =>
	timeoutOf($, toast) > 0 ? Wait.make({ id: toast.id, timeout: timeoutOf($, toast) }) : Command.interrupt(Wait, { id: toast.id })
const shown = ($: Step, id: string) => $.model.toasts.find((toast) => toast.id === id)
const close = <S extends Step & { evolve: (f: { toasts: ReadonlyArray<ToastData> }) => any }>($: S, id: string) =>
	$.evolve({ toasts: $.model.toasts.filter((toast) => toast.id !== id) }).run(Command.interrupt(Wait, { id }))

/**
 * Keeps the app's toasts: `$.send(ToastProvider, showToast({ ... }))` from any component inside it.
 * Toaster draws them; use this directly only to draw your own.
 */
export const ToastProvider = Native.component({
	name: "ToastProvider",
	props: ToastProviderProps,
	model: Schema.Struct({ toasts: Schema.Array(ToastData) }),
	message: ToastMessage,
	events: ToastEvents,
	// senders only post, so there's nothing for them to read
	shares: { value: () => ({}), receives: ["RequestedAdd", "RequestedUpdate", "RequestedClose"] },
	restore: false,
}).make({
	init: () => ({ toasts: [] }),
	// the owner's post: a new count is a new toast, so the same toast can show again
	onPropsChange: (props, previous) =>
		props.post !== undefined && props.post.n !== previous.post?.n ? ToastMessage.RequestedAdd({ toast: props.post.toast }) : undefined,
	update: {
		// the newest first; a later toast with the same id takes the old one's place
		RequestedAdd: ($, { toast }) => {
			const toasts = shown($, toast.id) === undefined ? [toast, ...$.model.toasts] : $.model.toasts.map((t) => (t.id === toast.id ? toast : t))
			return $.evolve({ toasts }).run(timer($, toast), announce(toast))
		},
		RequestedUpdate: ($, { _tag, id, ...changes }) => {
			const toast = shown($, id)
			if (toast === undefined) return $.model
			const next = { ...toast, ...changes }
			const step = $.evolve({ toasts: $.model.toasts.map((t) => (t.id === id ? next : t)) })
			return changes.timeout === undefined ? step : step.run(timer($, next))
		},
		RequestedClose: ($, { id }) => (shown($, id) === undefined ? $.model : close($, id)),
		PressedClose: ($, { id }) => (shown($, id) === undefined ? $.model : close($, id).emit(ToastEvents.Dismissed({ id }))),
		PressedAction: ($, { id }) => {
			const toast = shown($, id)
			return toast === undefined ? $.model : close($, id).emit(ToastEvents.Acted({ toast }))
		},
		CompletedWait: ($, { id }) => (shown($, id) === undefined ? $.model : close($, id).emit(ToastEvents.Dismissed({ id }))),
		Announced: ($) => $.model,
	},
	parts: (p, model) => {
		const limit = p.props.limit ?? 3
		return {
			/** the toasts, newest first; past the limit they wait */
			toasts: model.toasts.map((toast, index): ToastItem => ({ ...toast, limited: index >= limit })),
			/** makes an element close the toast `id` on a press */
			close: p.part("view", (b, id: string, pressedStyle?: Native.ViewStyle) =>
				Pressable({ view: b }, { element: b, onPress: ToastMessage.PressedClose({ id }), props: { ...pressFeedback(pressedStyle) } })),
			/** makes an element close the toast `id` on a press, and send its action to the Toaster's caller */
			action: p.part("view", (b, id: string, pressedStyle?: Native.ViewStyle) =>
				Pressable({ view: b }, { element: b, onPress: ToastMessage.PressedAction({ id }), props: { ...pressFeedback(pressedStyle) } })),
		}
	},
})

/** The one action a toast offers, and the message its press sends to the component that renders the Toaster. */
export interface ToastAction<M> {
	readonly label: string
	readonly message: M
}

export interface ToasterOptions<M, R = never> {
	/**
	 * the app's body: components inside it can send to the provider. As a function it gets the toasts to
	 * place, such as AppFrame's `overlay`, which keeps them clear of the tab bar; otherwise they sit at the
	 * screen's bottom edge.
	 */
	readonly children: Native.NoTextInput<M, R> | ((toasts: Native.NoTextInput<M> | undefined) => Native.NoTextInput<M, R>)
	/** the action button a toast offers, from its id or variant; none by default */
	readonly action?: (toast: ToastItem) => ToastAction<M> | undefined
	/** a toast closed by the person or by its timer */
	readonly onDismissed?: (id: string) => M | undefined
	/** milliseconds before a toast closes on its own, 5000 by default */
	readonly timeout?: number | undefined
	/** how many show at once, 3 by default; older ones wait their turn */
	readonly limit?: number | undefined
	/** the stack's name, "Notifications" by default */
	readonly label?: string | undefined
	/**
	 * a toast from the component that renders the Toaster, which can't send to the provider it draws
	 * (such as an action in AppFrame's drawer): a `ToastPost` in its Model, set with `postToast`
	 */
	readonly post?: ToastPost | null | undefined
}

const styles = themed((t) => ({
	root: { flex: 1 },
	viewport: { position: "absolute", start: 0, end: 0, bottom: 0 },
	stack: { gap: t.space.md, paddingHorizontal: t.space.lg, paddingBottom: t.space.lg },
	toast: {
		flexDirection: "row",
		alignItems: "center",
		gap: t.space.md,
		minHeight: t.density.control + t.space.md,
		paddingStart: t.space.lg,
		paddingEnd: t.space.xs,
		paddingVertical: t.space.sm,
		backgroundColor: t.color.overlay,
		borderWidth: t.stroke.hairline,
		borderColor: t.color.line,
		borderRadius: t.corner.card,
		borderCurve: "continuous",
		...t.shadow.raised,
	},
	text: { flex: 1, minWidth: 0, gap: t.space.xxs },
	title: { ...t.type.control, fontSize: t.font.base, color: t.color.fg },
	description: { ...t.type.meta, color: t.color.muted },
	action: { minHeight: t.density.control, justifyContent: "center", paddingHorizontal: t.space.md, borderRadius: t.corner.control },
	actionLabel: { ...t.type.control, fontSize: t.font.sm, color: t.color.accent },
	close: { width: t.density.control, height: t.density.control, alignItems: "center", justifyContent: "center", borderRadius: t.corner.control },
	pressed: { backgroundColor: t.color.hover },
} as const))

/**
 * The app's toasts, drawn above the bottom edge over its screens. Render it once, around the app's
 * body, inside the ThemeProvider.
 */
/** What the Toaster's body may need, less the provider it gives it. */
type Inside<R> = Exclude<R, Component.Shared<"ToastProvider">>

export const Toaster = <M, R = never>(h: Native.H<M>, options: ToasterOptions<M, R>): View.Content<M, Inside<R>> =>
	ToastProvider(h, {
		props: {
			...(options.timeout === undefined ? {} : { timeout: options.timeout }),
			...(options.limit === undefined ? {} : { limit: options.limit }),
			...(options.post === undefined || options.post === null ? {} : { post: { n: options.post.n, toast: showToast(options.post.toast).toast } }),
		},
		onEmit: {
			Dismissed: ({ id }) => options.onDismissed?.(id),
			Acted: ({ toast }) => options.action?.({ ...toast, limited: false })?.message,
		},
		view: (provider) => {
			const theme = themeOf(h)
			const s = styles(theme)
			// newest at the bottom, nearest the thumb
			const shown = provider.toasts.filter((toast) => !toast.limited).reverse()
			if (shown.length === 0) return h.view.style(s.root).children(typeof options.children === "function" ? options.children(undefined) : options.children)
			const stack = h.view.style(s.stack).prop("pointerEvents", "box-none").children(
				shown.map((toast) => {
					const variant = variantOf(toast)
					const action = options.action?.(toast)
					return Animation.style(
						h.view.key(toast.id).style(s.toast).prop("testID", `toast-${toast.id}`),
						{ opacity: 1, transform: [{ translateY: 0 }] },
						Animation.timing({ duration: theme.motion.enter }),
						{ opacity: 0, transform: [{ translateY: theme.motion.shift * 2 }] },
					).children(
						variant === "success" && Icon(h, "check", { size: 18, color: theme.color.success }),
						variant === "danger" && Icon(h, "alert", { size: 18, color: theme.color.danger }),
						h.view.style(s.text).children(
							toast.title !== undefined && h.text.style(s.title).children(toast.title),
							toast.description !== undefined && h.text.style(s.description).children(toast.description),
						),
						action !== undefined &&
							provider
								.action(h.view, toast.id, s.pressed)
								.style(s.action)
								.prop("role", "button")
								.prop("accessibilityLabel", action.label)
								.children(h.text.style(s.actionLabel).children(action.label)),
						provider
							.close(h.view, toast.id, s.pressed)
							.style(s.close)
							.prop("role", "button")
							.prop("accessibilityLabel", t(h, "toast.dismissNotification"))
							.children(Icon(h, "close", { size: 16, color: theme.color.muted })),
					)
				}),
			)
			const viewport = (inset: boolean) =>
				h.view
					.style(s.viewport)
					.prop("pointerEvents", "box-none")
					.prop("accessibilityLabel", options.label ?? t(h, "toast.notifications"))
					.prop("accessibilityLiveRegion", "polite")
					.children(inset ? SafeArea(h).prop("pointerEvents", "box-none").children(stack) : stack)
			// placed by the body (over its page, clear of the tab bar), or at the screen's bottom edge
			return typeof options.children === "function"
				? h.view.style(s.root).children(options.children(viewport(false)))
				: h.view.style(s.root).children(options.children, viewport(true))
		},
	}) as View.Content<M, Inside<R>>
