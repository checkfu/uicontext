import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, Component, Renderer, UiSchema } from "effect/ui"
import { Effect, Option, Schema } from "effect"
import { localeSource } from "../locale/key.ts"
import { labels } from "../locale/labels.ts"
import { conversationViewportLabels } from "../locale/en/conversationViewport.ts"
import { themed, themeOf, themeSource, pressFeedback } from "./Theme.ts"

// A conversation's scroll on a phone, anchored to the bottom, as the browser's ConversationViewport:
// it opens at the newest and follows what arrives (a streaming answer, a tool call, an approval)
// while the reader is at the end. Scrolling back stops the following and shows "Jump to latest";
// reaching the end again, or pressing it, follows once more, as does sending: a new `latest`.
//
//   ConversationViewport(h, { key: "chat", props: { label: "Chat" }, slots: { content: turns } })

const ConversationViewportMessage = UiSchema.TaggedEnum({
	Scrolled: { y: Schema.Number, viewport: Schema.Number, content: Schema.Number },
	GrewContent: { content: Schema.Number },
	PressedJump: {},
})

const styles = themed((t) => ({
	root: { flex: 1, minHeight: 0 },
	scroll: { flex: 1 },
	actions: { position: "absolute", start: 0, end: 0, bottom: t.space.md, alignItems: "center" },
	jump: {
		flexDirection: "row",
		alignItems: "center",
		gap: t.space.xs,
		minHeight: t.density.control,
		paddingHorizontal: t.space.lg,
		borderRadius: t.corner.pill,
		backgroundColor: t.color.overlay,
		borderWidth: t.stroke.hairline,
		borderColor: t.color.line,
		...t.shadow.raised,
	},
	jumpPressed: { backgroundColor: t.color.hover, transform: [{ scale: t.motion.press }] },
	jumpText: { ...t.type.body, fontWeight: t.weight.medium, color: t.color.fg },
	arrow: { ...t.type.body, color: t.color.muted },
} as const))

const { t } = labels(conversationViewportLabels)

/** Within this many points of the end counts as at it: a last line half in view still follows. */
const NEAR_END = 32

const Scroll = Native.ref("ConversationViewport.scroll")

/** Scrolls the conversation to its newest line. */
export const ScrollToLatest = Command.make("ConversationViewport.scrollToLatest", { args: { animated: Schema.Boolean } }, ({ animated }) =>
	Effect.gen(function* () {
		const node = yield* Renderer.Refs.use((refs) => refs.lookup(Scroll))
		const host = yield* Effect.serviceOption(Native.Host)
		if (Option.isSome(node) && Option.isSome(host)) host.value.scrollToEnd(node.value, animated)
		return Component.noop
	}))

export const ConversationViewportProps = /* @__PURE__ */ Schema.Struct({
	/** what the scroll holds, for screen readers: "Chat with the agent" */
	label: Schema.optional(Schema.String),
	/** the id of the reader's own newest message: when it changes (they sent something), the view follows again */
	latest: Schema.optional(Schema.String),
	/** names it for tests: `Locator.testId(...)` */
	testID: Schema.optional(Schema.String),
})
export type ConversationViewportProps = typeof ConversationViewportProps.Type

export const ConversationViewport = Native.component({
	name: "ConversationViewport",
	props: ConversationViewportProps,
	model: Schema.Struct({ following: Schema.Boolean, content: Schema.Number, viewport: Schema.Number, latest: Schema.NullOr(Schema.String), y: Schema.NullOr(Schema.Number) }),
	message: ConversationViewportMessage,
	slots: ["content"],
	reads: { theme: themeSource, locale: localeSource },
}).make({
	init: ($) => ({ following: true, content: 0, viewport: 0, latest: $.props.latest ?? null, y: null }),
	update: {
		// only the reader moving up stops the following: a scroll that reports taller content or a
		// shorter view (the stream grew, the keyboard rose) before it reaches the end keeps it, and
		// goes to the end; one that ends near the bottom follows again
		Scrolled: ($, { y, viewport, content }) => {
			const atEnd = y + viewport >= content - NEAR_END
			const movedUp = $.model.y === null ? !atEnd : $.model.y - y > 1
			const following = atEnd || ($.model.following && !movedUp)
			const next = $.evolve({ following, viewport, content, y })
			return following && !atEnd ? next.run(ScrollToLatest.make({ animated: false })) : next
		},
		// new words below: keep the end in view while following, without a glide that lags the stream
		GrewContent: ($, { content }) => {
			const latest = $.props.latest ?? null
			const sent = latest !== $.model.latest
			const grew = $.evolve({ content, following: $.model.following || sent, latest })
			return ($.model.following || sent) && content > $.model.content ? grew.run(ScrollToLatest.make({ animated: false })) : grew
		},
		PressedJump: ($) => $.evolve({ following: true }).run(ScrollToLatest.make({ animated: true })),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const behind = !model.following && model.content > model.viewport
		return h.view.style(s.root).children(
			h.scroll
				.ref(Scroll)
				.style(s.scroll)
				.keyboardShouldPersistTaps("handled")
				.prop("scrollEventThrottle", 32)
				.prop("accessibilityLabel", h.props.label)
				.prop("testID", h.props.testID)
				.on("scroll", (e) => ConversationViewportMessage.Scrolled({ y: e.y, viewport: e.height, content: e.contentHeight }))
				.on("contentSizeChange", (e) => ConversationViewportMessage.GrewContent({ content: e.height }))
				.children(h.slots.content),
			behind && JumpToLatest(h, ConversationViewportMessage.PressedJump()),
		)
	},
})

/**
 * "Jump to latest", floating over the bottom of a conversation the reader scrolled back through.
 * ConversationViewport draws it; a conversation on a VirtualList draws it while the list isn't at
 * its end, and scrolls there when it's pressed.
 */
export const JumpToLatest = <M>(h: Native.H<M>, onPress: M) => {
	const s = styles(themeOf(h))
	return h.view.key("jump").style(s.actions).prop("pointerEvents", "box-none").children(
		Pressable(h, { onPress, props: { ...pressFeedback(s.jumpPressed), hitSlop: 6 } })
			.style(s.jump)
			.prop("role", "button")
			.prop("accessibilityLabel", t(h, "conversationViewport.jumpToLatest"))
			.prop("testID", "jump-to-latest")
			.children(
				h.text.style(s.arrow).prop("importantForAccessibility", "no").children("↓"),
				h.text.style(s.jumpText).children(t(h, "conversationViewport.jumpToLatest")),
			),
	)
}
