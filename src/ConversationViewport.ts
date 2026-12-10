import { Mount, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Queue, Schema, Stream } from "effect"
import { Button } from "./Button.ts"
import { sx, varName } from "./Sx.ts"
import { color, corner, elevation, font, motion, space, density, weight, stroke } from "./tokens.stylex.ts"
import { iconStroke } from "./IconStroke.ts"
import { labels, localeSource } from "./Locale.ts"
import { conversationViewportLabels } from "./locale/en/conversationViewport.ts"

const { t } = labels(conversationViewportLabels)

// A conversation's scrolling region, anchored to the bottom: it follows new messages until the reader
// scrolls back, then offers "Jump to latest". Older messages loading above keep the reader's place
// (the row they were reading stays where it was), and reaching the top reports `ReachedStart` so the
// app can load more. Given the id of the unread line (`unread`), it opens with that line at the top,
// below any sticky header, so the first new message reads whole; while the line is above the view a
// pill leads back to it. When everything is read it opens flush at the bottom.
//
// Rows that should hold the reader's place carry `data-anchor`. A row that arrives at the bottom while
// the reader is there rises into place; rows drawn when it opens, or loaded above, just appear.

const styles = stylex.create({
	root: {
		position: "relative",
		display: "grid",
		gridTemplateRows: "minmax(0, 1fr)",
		minWidth: 0,
		minHeight: 0,
	},
	viewport: {
		minWidth: 0,
		minHeight: 0,
		overflowY: "auto",
		overscrollBehavior: "contain",
		// the observer keeps the place itself; the browser's own anchoring would move it twice
		overflowAnchor: "none",
		scrollBehavior: "auto",
		paddingInlineEnd: space.xxs,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	limit: (height: number) => ({ maxHeight: `${height}px` }),
	// keyboard focus and find-in-page keep rows out from under a sticky header too
	inset: (inset: number) => ({ scrollPaddingBlockStart: `${inset}px` }),
	content: { display: "flow-root" },
	actions: {
		position: "absolute",
		insetInline: 0,
		insetBlockEnd: space.md,
		display: "flex",
		justifyContent: "center",
		pointerEvents: "none",
	},
	top: { insetBlockEnd: "auto", insetBlockStart: space.md, zIndex: 4 },
	jump: {
		pointerEvents: "auto",
		borderRadius: corner.pill,
		backgroundColor: { default: color.overlay, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.raised } },
		boxShadow: elevation.raised,
		animationName: { default: stylex.keyframes({ from: { opacity: 0, transform: `translateY(${motion.shift}) scale(${motion.pop})` } }), "@media (prefers-reduced-motion: reduce)": stylex.keyframes({ from: { opacity: 0 } }) },
		animationDuration: motion.base,
		animationTimingFunction: motion.easeOut,
	},
	unread: {
		pointerEvents: "auto",
		display: "inline-flex",
		alignItems: "center",
		gap: space.sm,
		minBlockSize: { default: 30, "@media (pointer: coarse)": density.control },
		paddingInline: space.lg,
		borderWidth: 0,
		borderRadius: corner.pill,
		// new messages aren't an alarm: the ink color, not red
		backgroundColor: color.accent,
		color: color.accentFg,
		boxShadow: elevation.raised,
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: weight.semibold,
		fontVariantNumeric: "tabular-nums",
		cursor: "pointer",
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "transform",
		transitionDuration: motion.fast,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
		animationName: { default: stylex.keyframes({ from: { opacity: 0, transform: `translateY(calc(-1 * ${motion.shift})) scale(${motion.pop})` } }), "@media (prefers-reduced-motion: reduce)": stylex.keyframes({ from: { opacity: 0 } }) },
		animationDuration: motion.base,
		animationTimingFunction: motion.easeOut,
	},
	icon: { flexShrink: 0 },
})

const Message = /* @__PURE__ */ UiSchema.TaggedEnum({
	FollowingChanged: { following: Schema.Boolean },
	UnreadAboveChanged: { above: Schema.Boolean },
	ReachedTop: {},
	ReachedBottom: {},
	ClickedJump: {},
	ClickedJumpToUnread: {},
})

export const ConversationViewportEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** the reader scrolled to the top: load older messages, if there are any */
	ReachedStart: {},
	/** the reader neared the bottom while newer messages wait (`later`): load them */
	ReachedEnd: {},
	/** the reader asked for the newest while newer messages wait (`later`): show the newest */
	RequestedLatest: {},
})

const bottomTolerance = 2

const watchScrollport = (viewport: HTMLElement, resized: () => void, scrolled: () => void) => {
	const resize = new ResizeObserver(resized)
	resize.observe(viewport)
	const content = viewport.firstElementChild
	if (content !== null) resize.observe(content)
	// rows added or removed: put the reader back before a scroll event can take the moved rows for their place
	const rows = new MutationObserver(resized)
	if (content !== null) rows.observe(content, { childList: true, subtree: true })
	viewport.addEventListener("scroll", scrolled, { passive: true })
	return () => {
		resize.disconnect()
		rows.disconnect()
		viewport.removeEventListener("scroll", scrolled)
	}
}

const jumpToBottom = (viewport: HTMLElement, focus: boolean) => {
	viewport.scrollTop = viewport.scrollHeight
	if (focus) viewport.focus({ preventScroll: true })
}

export interface ConversationScrollState {
	readonly following: boolean
	readonly canJump: boolean
}

function attachScrollport(viewport: HTMLElement, report: (state: ConversationScrollState) => void) {
	let following = false
	let lastTop = viewport.scrollTop
	let lastState: ConversationScrollState | undefined

	const sync = (scrolled: boolean) => {
		if (viewport.clientHeight === 0) return
		const top = viewport.scrollTop
		const bottom = viewport.scrollHeight - viewport.clientHeight
		const atBottom = bottom - top <= bottomTolerance
		if (!atBottom && lastTop - top > bottomTolerance) following = false
		// Growing a page that initially fits must leave it at the top. A resize or an
		// upward clamp from shrinking content doesn't count as arriving at the end.
		if (scrolled && atBottom && bottom > bottomTolerance && top > lastTop) following = true
		if (following && !atBottom) viewport.scrollTop = bottom
		if (scrolled || following) lastTop = viewport.scrollTop
		const canJump = !following && bottom > bottomTolerance
		if (lastState?.following === following && lastState.canJump === canJump) return
		lastState = { following, canJump }
		report(lastState)
	}

	const dispose = watchScrollport(viewport, () => sync(false), () => sync(true))
	sync(false)
	return {
		jump: () => {
			following = true
			jumpToBottom(viewport, true)
			sync(false)
		},
		dispose,
	}
}

/**
 * Attach follow behavior to an existing named, focusable overflow region. Its stable first
 * child should contain the growing content. Map the reported state with `Mount.map` and
 * increment `jump` on activation of the app's Jump to latest button when `canJump` is true.
 * Mounting preserves the initial scroll position. Only an explicit jump moves focus.
 */
export const AttachConversationViewport = /* @__PURE__ */ Mount.makeStream("ConversationViewport.Attach", { args: { jump: Schema.Number } },
	(viewport: HTMLElement, initial, changes) => Stream.callback<ConversationScrollState>(Effect.fnUntraced(function* (queue) {
		const observer = yield* Effect.acquireRelease(
			Effect.sync(() => attachScrollport(viewport, (state) => Queue.offerUnsafe(queue, state))),
			(observer) => Effect.sync(observer.dispose),
		)
		let lastJump = initial.jump
		yield* Stream.runForEach(changes, ({ jump }) => Effect.sync(() => {
			if (jump === lastJump) return
			lastJump = jump
			observer.jump()
		})).pipe(Effect.forkScoped)
	})),
)

/** how close to the top counts as reaching it, so older messages arrive before the reader gets there */
const startDistance = 240

interface Options {
	readonly unread: string | undefined
	/** how much of the top a sticky header in the content covers, in CSS pixels */
	readonly inset: number
	/** newer messages wait below the last row: the view doesn't follow the bottom, and nearing it reports */
	readonly later: boolean
	readonly report: (message: typeof Message.Type) => void
}

/**
 * The room above the unread line, so it doesn't touch the top edge. A sticky header's fade gives that
 * room already, and hides the message before the line.
 */
const roomAbove = (inset: number) => (inset > 0 ? inset : 12)

/** Lets rows that arrive at the bottom rise into place; the reader's own and others' alike. */
const arrivals = (viewport: HTMLElement, following: () => boolean) => {
	const rows = () => viewport.querySelectorAll<HTMLElement>("[data-anchor]")
	let last: HTMLElement | undefined = [...rows()].at(-1)
	const observer = new MutationObserver((records) => {
		const all = [...rows()]
		const before = last
		last = all.at(-1)
		if (before === undefined || !before.isConnected || !following()) return
		const added = new Set(records.flatMap((r) => [...r.addedNodes]))
		const fresh = all.slice(all.indexOf(before) + 1).filter((row) => added.has(row) || [...added].some((n) => n.contains(row)))
		if (fresh.length === 0) return
		const look = getComputedStyle(viewport)
		const enter = look.getPropertyValue(varName(motion.enter)).trim()
		const duration = (parseFloat(enter) || 0.2) * (enter.endsWith("ms") ? 1 : 1000)
		const easing = look.getPropertyValue(varName(motion.easeOut)).trim() || "ease-out"
		const still = viewport.ownerDocument.defaultView?.matchMedia("(prefers-reduced-motion: reduce)").matches === true
		for (const row of fresh) {
			row.animate(still ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration, easing })
		}
	})
	const content = viewport.firstElementChild
	if (content !== null) observer.observe(content, { childList: true, subtree: true })
	return () => observer.disconnect()
}

function observeViewport(viewport: HTMLElement, options: Options) {
	let following = true
	let unreadAbove = false
	let previousTop = viewport.scrollTop
	// the row the reader is reading, and how far below the viewport's top it sits
	let anchor: { readonly node: Element; readonly offset: number } | null = null
	let lastStartHeight = -1
	let lastEndHeight = -1
	let unread = options.unread
	let later = options.later

	const follow = (next: boolean) => {
		if (following === next) return
		following = next
		options.report(Message.FollowingChanged({ following: next }))
	}

	const unreadNode = () => (unread === undefined ? null : viewport.ownerDocument.getElementById(unread))

	const measureUnread = () => {
		const node = unreadNode()
		const above = node !== null && node.getBoundingClientRect().bottom < viewport.getBoundingClientRect().top + 4
		if (above === unreadAbove) return
		unreadAbove = above
		options.report(Message.UnreadAboveChanged({ above }))
	}

	// rows run top to bottom, so a binary search finds the first one in view: a few reads, not one
	// per row, which with thousands of rows made every scroll and resize slow
	const remember = () => {
		const top = viewport.getBoundingClientRect().top
		const rows = viewport.querySelectorAll("[data-anchor]")
		let low = 0
		let high = rows.length
		while (low < high) {
			const mid = (low + high) >>> 1
			if (rows[mid]!.getBoundingClientRect().bottom > top) high = mid
			else low = mid + 1
		}
		const node = rows[low]
		anchor = node === undefined ? null : { node, offset: node.getBoundingClientRect().top - top }
	}

	const sync = () => {
		if (viewport.clientHeight === 0) return
		const top = viewport.scrollTop
		const bottom = viewport.scrollHeight - viewport.clientHeight
		if (bottom - top <= bottomTolerance && !later) {
			follow(true)
			previousTop = bottom
		} else {
			// Growth alone leaves the previous scroll position in place. Only actual upward
			// movement pauses following, even when a scroll and a resize arrive in one frame.
			if (previousTop - top > bottomTolerance) {
				follow(false)
				// moved up by anything (Find in page, a screen reader, a script), not only a wheel or a key:
				// it stops opening where it opened, so older rows loading above keep this place
				settled = false
			}
			if (following) viewport.scrollTop = bottom
			previousTop = viewport.scrollTop
		}
		remember()
		measureUnread()
		if (viewport.scrollTop < startDistance && viewport.scrollHeight !== lastStartHeight && viewport.scrollHeight > viewport.clientHeight) {
			lastStartHeight = viewport.scrollHeight
			options.report(Message.ReachedTop())
		}
		if (later && bottom - viewport.scrollTop < startDistance && viewport.scrollHeight !== lastEndHeight) {
			lastEndHeight = viewport.scrollHeight
			options.report(Message.ReachedBottom())
		}
	}

	const resized = () => {
		if (settled) {
			open()
			return sync()
		}
		// content grew or shrank above the reader: put the row they were reading back where it was
		if (!following && anchor !== null && anchor.node.isConnected) {
			const shift = anchor.node.getBoundingClientRect().top - viewport.getBoundingClientRect().top - anchor.offset
			if (Math.abs(shift) > 0.5) {
				viewport.scrollTop += shift
				previousTop = viewport.scrollTop
			}
		}
		sync()
	}

	// until the reader moves the view, it keeps opening where it opened, as images and fonts settle
	let settled = true
	const offsetOf = (node: Element) => node.getBoundingClientRect().top - viewport.getBoundingClientRect().top + viewport.scrollTop

	const open = () => {
		if (viewport.clientHeight === 0) return
		const bottom = () => viewport.scrollHeight - viewport.clientHeight
		// where it opened stays put once the line is read and goes
		const start = options.unread === undefined ? null : viewport.ownerDocument.getElementById(options.unread)
		// the bottom wins while the line still shows whole there, below any sticky header: only the room
		// above it is lost, and a font that wraps one more line can't hide the newest message
		const whole = start === null || offsetOf(start) - options.inset >= bottom() - bottomTolerance
		const target = start === null ? Infinity : Math.max(0, offsetOf(start) - roomAbove(options.inset))
		if (!whole && target < bottom() - bottomTolerance) {
			viewport.scrollTop = target
			previousTop = viewport.scrollTop
			follow(false)
			return
		}
		viewport.scrollTop = bottom()
		previousTop = viewport.scrollTop
		follow(!later)
	}

	const unsettle = () => {
		settled = false
	}
	const moved = ["wheel", "touchstart", "keydown", "pointerdown"] as const
	for (const type of moved) viewport.addEventListener(type, unsettle, { passive: true })

	open()

	const stopWatching = watchScrollport(viewport, resized, sync)
	const stopArrivals = arrivals(viewport, () => following)
	sync()

	return {
		jump: (focus: boolean) => {
			settled = false
			// the Jump button disappears once following, so focus moves to the region it scrolled; a send
			// leaves focus in the composer
			jumpToBottom(viewport, focus)
			sync()
		},
		jumpToUnread: () => {
			const node = unreadNode()
			if (node === null) return
			settled = false
			viewport.scrollTop = offsetOf(node) - roomAbove(options.inset)
			previousTop = viewport.scrollTop
			follow(viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop <= bottomTolerance)
			viewport.focus({ preventScroll: true })
			sync()
		},
		setUnread: (next: string | undefined) => {
			unread = next
			measureUnread()
		},
		setLater: (next: boolean) => {
			later = next
			sync()
		},
		dispose: () => {
			stopWatching()
			stopArrivals()
			for (const type of moved) viewport.removeEventListener(type, unsettle)
		},
	}
}

const ObserveViewport = /* @__PURE__ */ Mount.makeStream("ConversationViewport.Observe", {
	args: { jump: Schema.Number, toUnread: Schema.Number, inset: Schema.Number, later: Schema.Boolean, latest: Schema.optional(Schema.String), unread: Schema.optional(Schema.String) },
}, (viewport: HTMLElement, initial, changes) => Stream.callback<typeof Message.Type>(Effect.fnUntraced(function* (queue) {
	const observer = yield* Effect.acquireRelease(
		Effect.sync(() => observeViewport(viewport, { unread: initial.unread, inset: initial.inset, later: initial.later, report: (message) => Queue.offerUnsafe(queue, message) })),
		(observer) => Effect.sync(observer.dispose),
	)
	let last = initial
	yield* Stream.runForEach(changes, (next) => Effect.sync(() => {
		const previous = last
		last = next
		if (next.unread !== previous.unread) observer.setUnread(next.unread)
		if (next.later !== previous.later) observer.setLater(next.later)
		if (next.toUnread !== previous.toUnread) return observer.jumpToUnread()
		// the reader asked for the newest, or sent something of their own: either way, go there
		if (next.jump === previous.jump && next.latest === previous.latest) return
		observer.jump(next.jump !== previous.jump)
	})).pipe(Effect.forkScoped)
})))

const ArrowIcon = <M>(h: Html.H<M>, up: boolean) =>
	h.svg.attrs({ viewBox: "0 0 16 16", width: "14", height: "14", fill: "none", "aria-hidden": "true", ...sx(styles.icon) }).children(
		h.path.attrs({ d: up ? "M8 13V3M3.5 7.5 8 3l4.5 4.5" : "M8 3v10M3.5 8.5 8 13l4.5-4.5", stroke: "currentColor", "stroke-width": "1.6", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w160) }),
	)

/** A bounded conversation region that follows new content until the reader scrolls back.
 * Place a chronological transcript in the content slot and the composer outside the viewport.
 * Set maxHeight in CSS pixels or let a constrained parent size the viewport.
 */
export const ConversationViewport = /* @__PURE__ */ Html.component({
	name: "ConversationViewport",
	props: Schema.Struct({
		/** the region's accessible name: "Conversation with the agent" */
		label: Schema.String,
		/** the tallest the viewport grows, in CSS pixels; without it, a constrained parent sizes it */
		maxHeight: Schema.optional(Schema.Number),
		/**
		 * The id of the reader's own newest message. When it changes (they sent something), the view
		 * jumps to the bottom and follows again, even if they had scrolled back.
		 */
		latest: Schema.optional(Schema.String),
		/** the element id of the unread line: the view opens there, and a pill leads back to it */
		unread: Schema.optional(Schema.String),
		/** the pill's words while the unread line is above the view: "3 new messages" */
		unreadLabel: Schema.optional(Schema.String),
		/** how much of the top a sticky header in the content covers, in CSS pixels: rows open below it */
		inset: Schema.optional(Schema.Number),
		/**
		 * Newer messages wait below the last one shown, as in a window around a linked message: the view
		 * doesn't follow the bottom, nearing it reports `ReachedEnd`, and Jump to latest reports `RequestedLatest`.
		 */
		later: Schema.optional(Schema.Boolean),
	}),
	model: Schema.Struct({ following: Schema.Boolean, jump: Schema.Number, toUnread: Schema.Number, unreadAbove: Schema.Boolean }),
	message: Message,
	events: ConversationViewportEvents,
	reads: { locale: localeSource },
	slots: ["content"],
	restore: false,
}).make({
	init: () => ({ following: true, jump: 0, toUnread: 0, unreadAbove: false }),
	update: {
		FollowingChanged: ($, { following }) => $.evolve({ following }),
		UnreadAboveChanged: ($, { above }) => $.evolve({ unreadAbove: above }),
		ReachedTop: ($) => $.emit(ConversationViewportEvents.ReachedStart()),
		ReachedBottom: ($) => ($.props.later === true ? $.emit(ConversationViewportEvents.ReachedEnd()) : $.model),
		ClickedJump: ($) => ($.props.later === true ? $.emit(ConversationViewportEvents.RequestedLatest()) : $.evolve({ jump: (jump) => jump + 1 })),
		ClickedJumpToUnread: ($) => $.evolve({ toUnread: (n) => n + 1 }),
	},
	view: (h, model) => {
		const { label, maxHeight, unread, unreadLabel } = h.props
		const inset = h.props.inset ?? 0
		return h.div.attrs(sx(styles.root)).children(
			h.div.key("viewport")
				.attrs({ role: "region", "aria-label": label, tabindex: "0", ...sx(styles.viewport, maxHeight !== undefined && styles.limit(maxHeight), inset > 0 && styles.inset(inset)) })
				.onMount(ObserveViewport({ jump: model.jump, toUnread: model.toUnread, inset, later: h.props.later === true, latest: h.props.latest, unread }))
				.children(h.div.attrs(sx(styles.content)).children(h.slots.content)),
			unread !== undefined && model.unreadAbove && h.div.key("unread").attrs(sx(styles.actions, styles.top)).children(
				h.button.attrs({ type: "button", ...sx(styles.unread) }).on("click", Message.ClickedJumpToUnread()).children(
					ArrowIcon(h, true),
					unreadLabel ?? t(h, "conversationViewport.jumpToUnread"),
				),
			),
			(!model.following || h.props.later === true) && h.div.key("actions").attrs(sx(styles.actions)).children(
				Button(h, { style: styles.jump }).on("click", Message.ClickedJump()).children(ArrowIcon(h, false), t(h, "conversationViewport.jumpToLatest")),
			),
		)
	},
})
