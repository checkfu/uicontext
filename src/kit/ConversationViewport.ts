import { Mount, UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Queue, Schema, Stream } from "effect"
import { Button } from "../Button.ts"
import { sx } from "../Sx.ts"
import { color, radius, shadow, space } from "../tokens.stylex.ts"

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
		scrollBehavior: "auto",
		paddingInlineEnd: space.xxs,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: -2,
	},
	limit: (height: number) => ({ maxHeight: `${height}px` }),
	content: { display: "flow-root" },
	actions: {
		position: "absolute",
		insetInline: 0,
		insetBlockEnd: space.md,
		display: "flex",
		justifyContent: "center",
		pointerEvents: "none",
	},
	jump: {
		pointerEvents: "auto",
		borderRadius: radius.full,
		backgroundColor: { default: color.overlay, ":hover": color.raised },
		boxShadow: shadow.md,
	},
})

const Message = UiSchema.TaggedEnum({
	FollowingChanged: { following: Schema.Boolean },
	ClickedJump: {},
})

const bottomTolerance = 2

function observeViewport(viewport: HTMLElement, report: (following: boolean) => void) {
	let following = true
	let previousTop = viewport.scrollTop

	const follow = (next: boolean) => {
		if (following === next) return
		following = next
		report(next)
	}

	const sync = () => {
		if (viewport.clientHeight === 0) return
		const top = viewport.scrollTop
		const bottom = viewport.scrollHeight - viewport.clientHeight
		if (bottom - top <= bottomTolerance) {
			follow(true)
			previousTop = bottom
			return
		}
		// Growth alone leaves the previous scroll position in place. Only actual upward
		// movement pauses following, even when a scroll and a resize arrive in one frame.
		if (previousTop - top > bottomTolerance) follow(false)
		if (following) viewport.scrollTop = bottom
		previousTop = viewport.scrollTop
	}

	const resize = new ResizeObserver(sync)
	resize.observe(viewport)
	const content = viewport.firstElementChild
	if (content !== null) resize.observe(content)
	viewport.addEventListener("scroll", sync, { passive: true })
	sync()

	return {
		jump: () => {
			viewport.scrollTop = viewport.scrollHeight
			viewport.focus({ preventScroll: true })
			sync()
		},
		dispose: () => {
			resize.disconnect()
			viewport.removeEventListener("scroll", sync)
		},
	}
}

const ObserveViewport = Mount.makeStream("ConversationViewport.Observe", { args: { jump: Schema.Number } },
	(viewport: HTMLElement, initial, changes) => Stream.callback<typeof Message.Type>(Effect.fnUntraced(function* (queue) {
		const observer = yield* Effect.acquireRelease(
			Effect.sync(() => observeViewport(viewport, (following) => Queue.offerUnsafe(queue, Message.FollowingChanged({ following })))),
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

/** A bounded conversation region that follows new content until the reader scrolls back.
 * Place a chronological transcript in the content slot and the composer outside the viewport.
 * Set maxHeight in CSS pixels or let a constrained parent size the viewport.
 */
export const ConversationViewport = Html.component({
	name: "ConversationViewport",
	props: Schema.Struct({ label: Schema.String, maxHeight: Schema.optional(Schema.Number) }),
	model: Schema.Struct({ following: Schema.Boolean, jump: Schema.Number }),
	message: Message,
	slots: ["content"],
	restore: false,
}).make({
	init: () => ({ following: true, jump: 0 }),
	update: {
		FollowingChanged: ($, { following }) => $.evolve({ following }),
		ClickedJump: ($) => $.evolve({ jump: (jump) => jump + 1 }),
	},
	view: (h, model) => {
		const { label, maxHeight } = h.props
		return h.div.attrs(sx(styles.root)).children(
			h.div.key("viewport")
				.attrs({ role: "region", "aria-label": label, tabindex: "0", ...sx(styles.viewport, maxHeight !== undefined && styles.limit(maxHeight)) })
				.onMount(ObserveViewport({ jump: model.jump }))
				.children(h.div.attrs(sx(styles.content)).children(h.slots.content)),
			!model.following && h.div.key("actions").attrs(sx(styles.actions)).children(
				Button(h, { style: styles.jump }).on("click", Message.ClickedJump()).children("Jump to latest"),
			),
		)
	},
})
