import { Component, Mount, type View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { ToastProvider, type ToastItem } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema, Stream } from "effect"
import { buttonStyle } from "./Button.ts"
import { type Style, sx, varName } from "./Sx.ts"
import { toastVars } from "./toast.stylex.ts"
import { color, corner, elevation, font, icon, motion, space, stroke } from "./tokens.stylex.ts"
import { safeArea } from "./safeArea.stylex.ts"
import { labels, localeSource } from "./Locale.ts"
import { toastLabels } from "./locale/en/toast.ts"

const { t } = labels(toastLabels)

// Toast: a short note that something happened ("Issue archived", "Couldn't save"), shown at the
// bottom right of the screen (across the bottom on a phone) and gone after a few seconds. It's read
// out politely, without interrupting, and never takes focus. The timer pauses while the pointer is
// on the stack or focus is in it, and F6 moves focus to the stack and back. The stack sits in the top
// layer and raises itself over a Dialog or Sheet that opens later, so a toast stays visible and its
// action stays pressable while a modal is open. A swipe sideways dismisses a toast, on a touch screen
// or with a mouse.
//
// createApp renders a Toaster around the app (`toaster: false` to draw your own). Otherwise render
// it once, around the app's body. Any component inside it posts a toast by sending to the provider:
//
//   Toaster(h, { children: [App(h, {})], action: (toast) => toast.id.startsWith("archived:")
//     ? { label: "Undo", message: Msg.ClickedUndo({ id: toast.id }) } : undefined })
//
//   // in App's update
//   $.send(ToastProvider, showToast({ id: `archived:${issue.id}`, title: "Issue archived", variant: "success" }))
//
// An action, such as Undo, is one button on the toast. Pressing it closes the toast and sends its
// message to the component that renders the Toaster, which knows the toast by its id.

export { ToastProvider, type ToastItem }

export const ToastVariant = Schema.Literals(["neutral", "success", "danger"])
export type ToastVariant = typeof ToastVariant.Type

export interface ToastInput {
	/** names the toast, so a later toast with the same id replaces it: build it from domain data */
	readonly id: string
	readonly title: string
	readonly description?: string
	readonly variant?: ToastVariant
	/** milliseconds before it closes on its own, 5000 by default; 0 keeps it until it's closed */
	readonly timeout?: number
}

/** The message that shows a toast: `$.send(ToastProvider, showToast({ ... }))`. */
export const showToast = (input: ToastInput) => ({
	_tag: "RequestedAdd" as const,
	toast: {
		id: input.id,
		title: input.title,
		type: input.variant ?? "neutral",
		...(input.description === undefined ? {} : { description: input.description }),
		...(input.timeout === undefined ? {} : { timeout: input.timeout }),
	},
})

/** The message that closes a toast before its time: `$.send(ToastProvider, closeToast(id))`. */
export const closeToast = (id: string) => ({ _tag: "RequestedClose" as const, id })

/** The variant a toast was posted with. */
export const variantOf = (toast: { readonly type?: string | undefined }): ToastVariant =>
	toast.type === "success" || toast.type === "danger" ? toast.type : "neutral"

const styles = stylex.create({
	// the browser's popover box, reset and placed at the bottom right
	viewport: {
		position: "fixed",
		// `toastVars.lift` is how far the bottom's taken by a sheet or a footer marked `data-toast-avoid`
		// and rises above it by a transform, which moves on the GPU where a changing inset would lay out
		inset: { default: "auto 16px 16px auto", "@media (max-width: 640px)": "auto 0 0 0" },
		translate: { default: `0 calc(max(0px, ${toastVars.lift} - 8px) * -1)`, "@media (max-width: 640px)": `0 calc(${toastVars.lift} * -1)` },
		transitionProperty: "translate",
		transitionDuration: motion.enter,
		transitionTimingFunction: motion.easeOut,
		boxSizing: "border-box",
		display: "flex",
		flexDirection: "column-reverse",
		gap: space.md,
		width: { default: 360, "@media (max-width: 640px)": "100%" },
		maxWidth: "100vw",
		margin: 0,
		padding: { default: 0, "@media (max-width: 640px)": `0 ${space.md} max(${space.md}, ${safeArea.bottom})` },
		borderWidth: 0,
		backgroundColor: "transparent",
		color: color.fg,
		overflow: "visible",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: 4,
		pointerEvents: "none",
	},
	toast: {
		boxSizing: "border-box",
		position: "relative",
		display: "grid",
		gridTemplateColumns: "auto minmax(0, 1fr) auto",
		alignItems: "start",
		columnGap: space.md,
		paddingBlock: space.lg,
		paddingInlineStart: space.lg,
		paddingInlineEnd: space.md,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.popover,
		backgroundColor: color.overlay,
		boxShadow: elevation.menu,
		fontFamily: font.sans,
		pointerEvents: "auto",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: 2,
		// rises and fades in, and leaves the same way, faster: transitions, so a toast that arrives while
		// another is still moving picks up from where it is
		opacity: { default: 1, ":is([data-starting-style], [data-ending-style])": 0 },
		translate: {
			default: "0 0",
			":is([data-starting-style])": `0 calc(${motion.shift} * 3)`,
			":is([data-ending-style])": `0 calc(${motion.shift} * 1.5)`,
		},
		scale: { default: 1, ":is([data-ending-style])": motion.pop },
		transitionProperty: { default: "opacity, translate, scale, transform", ":is([data-swiping])": "none" },
		transitionDuration: { default: motion.drawer, ":is([data-ending-style])": motion.slow },
		transitionTimingFunction: motion.easeOut,
		// a sideways swipe moves it, and fades it as it goes
		transform: `translateX(${toastVars.swipe})`,
		touchAction: "pan-y",
		cursor: { default: null, ":is([data-swiping])": "grabbing" },
	},
	// past the limit: kept, inert and hidden until newer ones close
	limited: { display: "none" },
	noIcon: { gridTemplateColumns: "minmax(0, 1fr) auto" },
	icon: { width: 16, height: 16, marginBlockStart: 1, flexShrink: 0 },
	success: { color: color.success },
	danger: { color: color.danger },
	text: { display: "flex", flexDirection: "column", gap: space.xxs, minWidth: 0 },
	title: { margin: 0, fontSize: font.sm, fontWeight: 500, lineHeight: 1.4, color: color.fg, overflowWrap: "anywhere" },
	description: { margin: 0, fontSize: font.sm, lineHeight: 1.45, color: color.muted, overflowWrap: "anywhere" },
	actions: { display: "flex", alignItems: "center", gap: space.xs, marginBlock: -2 },
	close: { color: color.muted },
	x: { width: 14, height: 14 },
	// a preview: the stack drawn in place, at rest
	stillStack: { display: "flex", flexDirection: "column", gap: space.md, width: "min(100%, 360px)" },
	stillToast: { transitionProperty: "none" },
	stroke: { fill: "none", stroke: "currentColor", strokeWidth: icon.stroke, strokeLinecap: "round", strokeLinejoin: "round" },
})

/** How far a toast travels sideways before letting go dismisses it, in pixels. */
const SWIPE_DISMISS = 56

/**
 * Lets a toast be swiped away sideways. It follows the pointer through a CSS variable set with the
 * CSSOM (no inline style attribute), and past the threshold, or on a quick flick, it slides out and
 * presses its own close button, so the provider hears an ordinary dismissal. Presses on its buttons
 * aren't swipes.
 */
/**
 * Keeps the stack clear of what sits at the bottom of the screen: an open bottom sheet, a phone's
 * dialog, a compose window's footer. Anything marked `data-toast-avoid` that reaches the bottom
 * under the stack lifts it above its top edge; a full-height panel doesn't. It measures as the page
 * changes, at most once a frame.
 */
const LiftOverBottomLayers = Mount.makeStream("Toast.LiftOverBottomLayers", {}, (node: HTMLElement) =>
	Stream.callback<never>(() =>
		Effect.acquireRelease(
			Effect.sync(() => {
				let frame = 0
				let lift = -1
				const sizes = new ResizeObserver(() => schedule())
				// each element is observed once: observing it again calls back, which would measure every frame
				const observed = new Set<Element>()
				const measure = () => {
					frame = 0
					const viewport = node.querySelector<HTMLElement>(":scope > [data-toast-viewport]")
					if (viewport === null) return
					// with no toast showing there is nothing to lift, and nothing to measure
					const avoid = viewport.childElementCount === 0 ? [] : [...node.ownerDocument.querySelectorAll<HTMLElement>("[data-toast-avoid]")]
					for (const element of observed) {
						if (avoid.includes(element as HTMLElement)) continue
						sizes.unobserve(element)
						observed.delete(element)
					}
					for (const element of avoid) {
						if (observed.has(element)) continue
						sizes.observe(element)
						observed.add(element)
					}
					const height = window.innerHeight
					let next = 0
					const stack = avoid.length === 0 ? null : viewport.getBoundingClientRect()
					if (stack !== null) for (const element of avoid) {
						const box = element.getBoundingClientRect()
						if (box.width === 0 || box.height === 0) continue
						const below = box.bottom >= height - 96 && box.top > height * 0.35
						const across = box.left < stack.right && box.right > stack.left
						if (below && across) next = Math.max(next, height - box.top)
					}
					if (next === lift) return
					lift = next
					if (next === 0) viewport.style.removeProperty(varName(toastVars.lift))
					else viewport.style.setProperty(varName(toastVars.lift), `${Math.round(next)}px`)
				}
				const schedule = () => {
					if (frame === 0) frame = requestAnimationFrame(measure)
				}
				const changes = new MutationObserver(schedule)
				changes.observe(node.ownerDocument.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-toast-avoid", "open", "hidden", "class"] })
				window.addEventListener("resize", schedule)
				schedule()
				return () => {
					cancelAnimationFrame(frame)
					changes.disconnect()
					sizes.disconnect()
					window.removeEventListener("resize", schedule)
				}
			}),
			(cleanup) => Effect.sync(cleanup),
		),
	),
)

const SwipeToDismiss = Mount.makeStream("Toast.SwipeToDismiss", {}, (text: HTMLElement) =>
	Stream.callback<never>(() =>
		Effect.acquireRelease(
			Effect.sync(() => {
				// mounted on the text, as the provider measures the toast itself with its own mount
				const node = text.parentElement
				if (node === null) return () => {}
				let start: { readonly x: number; readonly y: number; readonly t: number; readonly id: number } | null = null
				let dx = 0
				const set = (x: number) => node.style.setProperty(varName(toastVars.swipe), `${x}px`)
				const down = (event: PointerEvent) => {
					// a second finger mid-swipe doesn't restart it
					if (start !== null) return
					if (event.button !== 0 || (event.target instanceof Element && event.target.closest("button, a, input") !== null)) return
					start = { x: event.clientX, y: event.clientY, t: event.timeStamp, id: event.pointerId }
					dx = 0
				}
				const move = (event: PointerEvent) => {
					if (start === null || event.pointerId !== start.id) return
					const x = event.clientX - start.x
					// a mostly vertical drag is a scroll, not a swipe
					if (dx === 0 && Math.abs(event.clientY - start.y) > Math.abs(x)) {
						start = null
						return
					}
					if (dx === 0 && Math.abs(x) < 4) return
					if (dx === 0) {
						node.setPointerCapture(event.pointerId)
						node.dataset["swiping"] = ""
					}
					dx = x
					set(x)
				}
				const up = (event: PointerEvent) => {
					if (start === null || event.pointerId !== start.id) return
					const speed = Math.abs(dx) / Math.max(1, event.timeStamp - start.t)
					start = null
					delete node.dataset["swiping"]
					// far enough, or a quick flick: speed is in pixels per millisecond
					if (Math.abs(dx) >= SWIPE_DISMISS || (Math.abs(dx) > 8 && speed > 0.11)) {
						set(Math.sign(dx) * (node.offsetWidth + 32))
						node.querySelector<HTMLButtonElement>("[data-toast-close]")?.click()
					} else {
						set(0)
					}
					dx = 0
				}
				const cancel = () => {
					start = null
					dx = 0
					delete node.dataset["swiping"]
					set(0)
				}
				node.addEventListener("pointerdown", down)
				node.addEventListener("pointermove", move)
				node.addEventListener("pointerup", up)
				node.addEventListener("pointercancel", cancel)
				return () => {
					node.removeEventListener("pointerdown", down)
					node.removeEventListener("pointermove", move)
					node.removeEventListener("pointerup", up)
					node.removeEventListener("pointercancel", cancel)
				}
			}),
			(cleanup) => Effect.sync(cleanup),
		),
	),
)

const Icon = <M>(h: Html.H<M>, variant: ToastVariant) =>
	variant === "neutral"
		? null
		: h.svg
				.attrs({ viewBox: "0 0 16 16", "aria-hidden": "true", ...sx(styles.icon, styles[variant]) })
				.children(
					h.circle.attrs({ cx: "8", cy: "8", r: "6.75", ...sx(styles.stroke) }),
					h.path.attrs({ d: variant === "success" ? "M5.25 8.25l1.9 1.9 3.6-3.9" : "M8 4.75v3.75M8 11.1v.15", ...sx(styles.stroke) }),
				)

/** The one action a toast offers, and the message its press sends to the component that renders the Toaster. */
export interface ToastAction<M> {
	readonly label: string
	readonly message: M
}

export interface ToasterOptions<M, C extends View.Children<M>> {
	/** the app's body: components inside it can send to the provider */
	readonly children: C
	/** the action button a toast offers, from its id or variant; none by default */
	readonly action?: (toast: ToastItem) => ToastAction<M> | undefined
	/** a toast closed by the person or by its timer */
	readonly onDismissed?: (id: string) => M | undefined
	/** milliseconds before a toast closes on its own, 5000 by default */
	readonly timeout?: number
	/** how many show at once, 3 by default; older ones wait their turn */
	readonly limit?: number
	/** the stack's landmark name, "Notifications" by default */
	readonly label?: string
	/** styles for the element around the children: a flex column, when the body fills a frame */
	readonly style?: Style
}

export const Toaster = <M, C extends View.Children<M>>(h: Html.H<M>, options: ToasterOptions<M, C>) =>
	ToastProvider(h, {
		props: {
			...(options.timeout === undefined ? {} : { timeout: options.timeout }),
			...(options.limit === undefined ? {} : { limit: options.limit }),
		},
		onEmit: { Dismissed: ({ id }) => options.onDismissed?.(id) },
		view: (toastProvider) =>
			h.div.attrs(sx(options.style)).onMount(LiftOverBottomLayers({}).pipe(Mount.map(() => Component.noop))).children(
				options.children,
				toastProvider
					.viewport(h.div)
					.attrs({ "aria-label": options.label ?? t(h, "toast.notifications"), "data-toast-viewport": "", ...sx(styles.viewport) })
					.children(
						toastProvider.toasts.map((toast) => {
							const variant = variantOf(toast)
							const action = options.action?.(toast)
							return toastProvider
								.root({ element: h.div, toast })
								.attrs(sx(styles.toast, variant === "neutral" && styles.noIcon, toast.limited && styles.limited))
								.children(
									Icon(h, variant),
									h.div.attrs(sx(styles.text)).onMount(SwipeToDismiss({}).pipe(Mount.map(() => Component.noop))).children(
										toast.title !== undefined &&
											toastProvider.title({ element: h.p, toast }).attrs(sx(styles.title)).children(toast.title),
										toast.description !== undefined &&
											toastProvider
												.description({ element: h.p, toast })
												.attrs(sx(styles.description))
												.children(toast.description),
									),
									h.div.attrs(sx(styles.actions)).children(
										action !== undefined &&
											// the action closes the toast too, then its message goes to the app
											toastProvider
												.close({ element: toastProvider.action({ element: h.button, toast }), toast })
												.attrs(sx(...buttonStyle({ size: "sm", emphasis: "outline" })))
												.on("click", action.message)
												.children(action.label),
										toastProvider
											.close({ element: h.button, toast })
											.attrs({
												"data-toast-close": "",
												"aria-label": t(h, "toast.dismissNotification"),
												...sx(...buttonStyle({ size: "sm", emphasis: "ghost", iconOnly: true, style: styles.close })),
											})
											.children(
												h.svg
													.attrs({ viewBox: "0 0 14 14", "aria-hidden": "true", ...sx(styles.x) })
													.children(h.path.attrs({ d: "M3.5 3.5l7 7M10.5 3.5l-7 7", ...sx(styles.stroke) })),
											),
									),
								)
						}),
					),
			),
	})

/** One toast in a `ToastPreview`: what `showToast` takes, and the label of its action, if it has one. */
export interface ToastPreviewItem extends Omit<ToastInput, "timeout"> {
	readonly action?: string
}

/**
 * Toasts drawn as they look on screen, stacked oldest first, with no behaviour: for a docs page or a
 * picture of a feature. They're hidden from assistive technology and take no input. Use `Toaster` and
 * `showToast` for toasts people see.
 */
export const ToastPreview = <M>(
	h: Html.H<M>,
	options: {
		/** the toasts to draw, oldest first */
		readonly toasts: ReadonlyArray<ToastPreviewItem>
	},
) =>
	h.div.attrs({ "aria-hidden": "true", inert: "", "data-still": "", ...sx(styles.stillStack) }).children(
		options.toasts.map((toast) => {
			const variant = toast.variant ?? "neutral"
			return h.div
				.key(toast.id)
				.attrs(sx(styles.toast, styles.stillToast, variant === "neutral" && styles.noIcon))
				.children(
					Icon(h, variant),
					h.div.attrs(sx(styles.text)).children(
						h.p.attrs(sx(styles.title)).children(toast.title),
						toast.description !== undefined && h.p.attrs(sx(styles.description)).children(toast.description),
					),
					h.div.attrs(sx(styles.actions)).children(
						toast.action !== undefined &&
							h.span.attrs(sx(...buttonStyle({ size: "sm", emphasis: "outline" }))).children(toast.action),
						h.span
							.attrs(sx(...buttonStyle({ size: "sm", emphasis: "ghost", iconOnly: true, style: styles.close })))
							.children(
								h.svg
									.attrs({ viewBox: "0 0 14 14", ...sx(styles.x) })
									.children(h.path.attrs({ d: "M3.5 3.5l7 7M10.5 3.5l-7 7", ...sx(styles.stroke) })),
							),
					),
				)
		}),
	)
