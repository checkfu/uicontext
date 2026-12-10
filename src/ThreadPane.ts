import { Mount, UiSchema } from "effect/ui"
import { Html, HtmlSubscription } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Queue, Schema, Stream } from "effect"
import { buttonStyle } from "./Button.ts"
import { Sheet } from "./Sheet.ts"
import { sx } from "./Sx.ts"
import { color, density, font, motion, space, stroke, tracking, weight } from "./tokens.stylex.ts"
import { mirrorInRtl } from "./Direction.ts"
import { iconStroke } from "./IconStroke.ts"
import { labels, localeSource } from "./Locale.ts"
import { threadPaneLabels } from "./locale/en/threadPane.ts"

const { t } = labels(threadPaneLabels)

// Thread Pane: a reply thread opened beside a channel. Where there's room it's a panel at the
// channel's side: focus moves to its reply field when it opens (its heading on a touch screen, or
// with no field) and goes back to what opened it when it closes, and Escape or the close button asks to close. Where the space it sits in is narrower than
// `breakpoint` (a phone), it opens as a bottom Sheet instead, a modal that keeps focus inside, or
// with `compactAs: "screen"` as a screen of its own that fills the row, with a Back button (hide the
// channel beside it while it's open, as a phone app shows one screen at a time).
//
// It measures the element it's placed in, so put it in the same row as the channel:
//
//   h.div.attrs(sx(layout.row)).children(
//     Channel(h, { ... onEmit: { RequestedOpenThread: ({ message }) => Msg.OpenedThread({ message }) } }),
//     ThreadPane(h, { props: { open: model.thread !== null, title: "Thread", subtitle: "#triage" },
//       onEmit: { RequestedClose: () => Msg.ClosedThread() },
//       slots: { content: Channel(h, { key: "thread", props: { thread: true, ... } }), composer: Composer(h, { ... }) } }),
//   )

const ThreadPaneMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	Resized: { compact: Schema.Boolean },
	ClickedClose: {},
	PressedEscape: {},
})

export const ThreadPaneEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** the person closed the pane: its close button, Escape, or the sheet's backdrop */
	RequestedClose: {},
})

/** Reports whether the element the pane sits in is narrower than the breakpoint, as it changes. */
const WatchWidth = /* @__PURE__ */ Mount.makeStream("ThreadPane.WatchWidth", { args: { breakpoint: Schema.Number } },
	(node: HTMLElement, initial) => Stream.callback<typeof ThreadPaneMessage.Type>(Effect.fnUntraced(function* (queue) {
		const host = node.parentElement ?? node
		let compact: boolean | null = null
		const sync = () => {
			const width = host.getBoundingClientRect().width
			if (width === 0) return
			const next = width < initial.breakpoint
			if (next === compact) return
			compact = next
			Queue.offerUnsafe(queue, ThreadPaneMessage.Resized({ compact: next }))
		}
		yield* Effect.acquireRelease(
			Effect.sync(() => {
				const observer = new ResizeObserver(sync)
				observer.observe(host)
				sync()
				return observer
			}),
			(observer) => Effect.sync(() => observer.disconnect()),
		)
	})),
)

/** Moves focus into the pane when it opens, and back to what opened it when it closes. */
const HoldFocus = /* @__PURE__ */ Mount.makeStream("ThreadPane.HoldFocus", {}, (node: HTMLElement) =>
	Stream.callback<never>(() =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const before = document.activeElement instanceof HTMLElement && document.activeElement !== document.body
					? document.activeElement
					: null
				// a pane that's open as the page loads leaves focus alone; one a person opened takes it, at the
				// reply field so they can write, or at the heading where a keyboard would cover the thread
				const touch = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches
				const field = touch ? null : node.querySelector<HTMLElement>("textarea:not(:disabled), [contenteditable=true]")
				if (before !== null) (field ?? node.querySelector<HTMLElement>("[data-pane-heading]"))?.focus({ preventScroll: true })
				return before
			}),
			(before) => Effect.sync(() => {
				const active = document.activeElement
				const lost = active === null || active === document.body || !active.isConnected || node.contains(active)
				if (!lost) return
				if (before !== null && before.isConnected) return before.focus({ preventScroll: true })
				// opened with the page (a deep link), so nothing opened it: go to the channel beside it, its
				// composer or else its newest message, rather than leave focus on the page
				const row = node.closest("[data-thread-pane]")?.parentElement
				const outside = (selector: string) =>
					[...(row?.querySelectorAll<HTMLElement>(selector) ?? [])].filter((el) => !node.contains(el) && !el.matches(":disabled"))
				const target = outside("textarea, input:not([type=hidden]), [contenteditable=true]")[0] ?? outside("[data-anchor][tabindex]").at(-1)
				target?.focus({ preventScroll: true })
			}),
		),
	),
)

const styles = stylex.create({
	host: { display: "contents" },
	pane: {
		boxSizing: "border-box",
		display: "flex",
		flexDirection: "column",
		// a share of the row it sits in, not of the window, so it fits a split view as well as a page
		width: "clamp(280px, 42%, 440px)",
		flexShrink: 0,
		minWidth: 0,
		height: "100%",
		minHeight: 0,
		borderInlineStartWidth: stroke.hairline,
		borderInlineStartStyle: "solid",
		borderInlineStartColor: color.line,
		backgroundColor: color.panel,
		// slides in from the edge it docks to; with reduced motion it fades
		animationName: {
			default: stylex.keyframes({ from: { opacity: 0, transform: `translateX(calc(${motion.shift} * 2))` } }),
			":dir(rtl)": stylex.keyframes({ from: { opacity: 0, transform: `translateX(calc(${motion.shift} * -2))` } }),
		},
		animationDuration: motion.enter,
		animationTimingFunction: motion.easeOut,
	},
	header: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		minHeight: density.header,
		paddingInline: space.xl,
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
	},
	headings: { display: "flex", alignItems: "baseline", gap: space.sm, flexGrow: 1, minWidth: 0 },
	title: { margin: 0, fontSize: font.base, fontWeight: weight.semibold, color: color.fg, letterSpacing: tracking.title, outline: "none" },
	subtitle: { fontSize: font.sm, color: color.faint, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	content: { display: "grid", gridTemplateRows: "minmax(0, 1fr)", flexGrow: 1, minHeight: 0 },
	composer: { padding: space.lg, paddingBlockStart: space.sm },
	screen: { width: "100%", borderInlineStartWidth: 0, animationName: {
		default: stylex.keyframes({ from: { transform: "translateX(24px)", opacity: 0 } }),
		":dir(rtl)": stylex.keyframes({ from: { transform: "translateX(-24px)", opacity: 0 } }),
		"@media (prefers-reduced-motion: reduce)": stylex.keyframes({ from: { opacity: 0 } }),
	} },
	back: { marginInlineStart: `calc(-1 * ${space.sm})` },
	sheetBody: { display: "flex", flexDirection: "column", gap: space.md, minHeight: "50dvh" },
	x: { width: 14, height: 14 },
})

const CloseIcon = <M>(h: Html.H<M>) =>
	h.svg.attrs({ viewBox: "0 0 14 14", "aria-hidden": "true", ...sx(styles.x) })
		.children(h.path.attrs({ d: "M3.5 3.5l7 7M10.5 3.5l-7 7", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", fill: "none", ...sx(iconStroke.w150) }))

const BackIcon = <M>(h: Html.H<M>) =>
	h.svg.attrs({ viewBox: "0 0 16 16", width: "16", height: "16", "aria-hidden": "true", ...sx(mirrorInRtl) })
		.children(h.path.attrs({ d: "M10 3.5 5.5 8l4.5 4.5", stroke: "currentColor", "stroke-width": "1.6", "stroke-linecap": "round", "stroke-linejoin": "round", fill: "none", ...sx(iconStroke.w160) }))

export const ThreadPane = /* @__PURE__ */ Html.component({
	name: "ThreadPane",
	props: Schema.Struct({
		/** whether the pane shows */
		open: Schema.Boolean,
		/** the pane's heading: "Thread" */
		title: Schema.String,
		/** where the thread is: "#triage" */
		subtitle: Schema.optional(Schema.String),
		/** below this width (in CSS pixels) of the space it sits in, the pane is a bottom Sheet; 720 by default */
		breakpoint: Schema.optional(Schema.Number),
		/** what it becomes below the breakpoint: a bottom sheet (the default), or a screen of its own */
		compactAs: Schema.optional(Schema.Literals(["sheet", "screen"])),
	}),
	model: Schema.Struct({ compact: Schema.Boolean }),
	message: ThreadPaneMessage,
	events: ThreadPaneEvents,
	reads: { locale: localeSource },
	slots: ["content", "composer"],
	restore: false,
}).make({
	init: () => ({ compact: false }),
	// Escape closes the side pane wherever focus is: a deep-linked thread opens without taking focus,
	// so a listener on the pane alone would never hear it. Escape something else already used (a
	// menu, a popup, a composer stopping an agent) or a modal dialog's Escape is left alone. As a
	// sheet, the Sheet handles its own Escape.
	subscriptions: ($) =>
		$.props.open && (!$.model.compact || $.props.compactAs === "screen")
			? [
					HtmlSubscription.onDocument("keydown", ({ key, defaultPrevented, modal, composing }) =>
						key === "Escape" && !defaultPrevented && !modal && !composing ? ThreadPaneMessage.PressedEscape() : undefined,
					),
				]
			: [],
	update: {
		Resized: ($, { compact }) => $.evolve({ compact }),
		ClickedClose: ($) => $.props.open ? $.emit(ThreadPaneEvents.RequestedClose()) : $.model,
		PressedEscape: ($) => $.props.open ? $.emit(ThreadPaneEvents.RequestedClose()) : $.model,
	},
	view: (h, model) => {
		const { open, title, subtitle } = h.props
		const screen = model.compact && h.props.compactAs === "screen"
		return h.div
			.attrs({ "data-thread-pane": "", ...sx(styles.host) })
			.onMount(WatchWidth({ breakpoint: h.props.breakpoint ?? 720 }))
			.children(
				open && model.compact && !screen &&
					Sheet(h, {
						key: "sheet",
						open: true,
						side: "bottom",
						title,
						...(subtitle === undefined ? {} : { description: subtitle }),
						onOpenChange: () => ThreadPaneMessage.ClickedClose(),
						children: [h.div.attrs(sx(styles.sheetBody)).children(h.div.attrs(sx(styles.content)).children(h.slots.content), h.slots.composer)],
					}),
				open && (!model.compact || screen) &&
					h.aside.key("pane")
						.attrs({ "aria-labelledby": h.id("title"), ...sx(styles.pane, screen && styles.screen) })
						.onMount(HoldFocus({}))
						.children(
							h.header.attrs(sx(styles.header)).children(
								screen && h.button
									.attrs({ type: "button", "aria-label": t(h, "threadPane.back"), title: t(h, "threadPane.back"), ...sx(...buttonStyle({ size: "sm", emphasis: "ghost", iconOnly: true }), styles.back) })
									.on("click", ThreadPaneMessage.ClickedClose())
									.children(BackIcon(h)),
								h.div.attrs(sx(styles.headings)).children(
									h.h2.attrs({ id: h.id("title"), tabindex: "-1", "data-pane-heading": "", ...sx(styles.title) }).children(title),
									subtitle !== undefined && h.span.attrs(sx(styles.subtitle)).children(subtitle),
								),
								!screen && h.button
									.attrs({ type: "button", "aria-label": t(h, "threadPane.closeThread"), title: t(h, "threadPane.close"), ...sx(...buttonStyle({ size: "sm", emphasis: "ghost", iconOnly: true })) })
									.on("click", ThreadPaneMessage.ClickedClose())
									.children(CloseIcon(h)),
							),
							h.div.attrs(sx(styles.content)).children(h.slots.content),
							h.div.attrs(sx(styles.composer)).children(h.slots.composer),
						),
			)
	},
})
