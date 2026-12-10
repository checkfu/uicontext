import * as stylex from "@stylexjs/stylex"
import { Component, Subscription } from "effect/ui"
import { Html } from "effect/ui/html"
import { Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../Button.ts"
import { sx } from "../../../Sx.ts"
import { color, corner, elevation, font, motion, space, stroke, weight } from "../../../tokens.stylex.ts"
import { devicePushes } from "../queries/Push.ts"
import { browserPushLayers, PushLogic, PushMessage, showsPrompt } from "../push.ts"

// Push to this device in the browser: the prompt in the sidebar (`place: "prompt"`), each push in a
// corner (`banner`). The settings for this browser are ./DevicePushSettings.ts. What both do is in ../push.ts, shared with the phone.

const enter = stylex.keyframes({ from: { opacity: 0, transform: `translateY(-8px) scale(${motion.pop})` }, to: { opacity: 1, transform: "none" } })

const styles = stylex.create({
	stack: {
		position: "fixed", zIndex: 40, insetBlockStart: space.lg, insetInlineEnd: { default: space.lg, "@media (max-width: 639px)": space.md },
		insetInlineStart: { default: "auto", "@media (max-width: 639px)": space.md },
		display: "grid", gap: space.sm, inlineSize: { default: 360, "@media (max-width: 639px)": "auto" }, pointerEvents: "none",
	},
	inline: {
		display: "grid", gap: space.sm, marginInline: space.sm, marginBlock: space.sm, padding: space.md, borderRadius: corner.card,
		borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, backgroundColor: color.raised,
		animationName: enter, animationDuration: motion.enter, animationTimingFunction: motion.easeOut,
	},
	push: {
		pointerEvents: "auto", position: "relative", display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", alignItems: "start", gap: space.sm,
		padding: space.md, borderRadius: corner.popover, backgroundColor: color.raised, boxShadow: elevation.menu,
		animationName: enter, animationDuration: motion.enter, animationTimingFunction: motion.easeOut,
	},
	open: {
		appearance: "none", backgroundColor: "transparent", borderWidth: 0, padding: 0, margin: 0, font: "inherit", color: "inherit", textAlign: "start", cursor: "pointer", display: "grid", gap: space.xxs, minWidth: 0, borderRadius: corner.control,
		transitionProperty: "transform", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut,
		transform: { default: "none", ":active": `scale(${motion.press})` },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: stroke.focusGap,
	},
	title: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	body: { margin: 0, fontSize: font.sm, color: color.muted, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden", overflowWrap: "anywhere" },
	lead: { margin: 0, fontSize: font.sm, color: color.muted },
	actions: { display: "flex", justifyContent: "flex-end", gap: space.xs },
})

const DevicePushNoDeps = Html.component(PushLogic).make({
	subscriptions: ($) => $.props.place === "banner" ? [Subscription.make("device-pushes", devicePushes.pipe(Stream.map((push) => PushMessage.Heard({ push }))))] : [],
	view: (h, model) => {
		const device = AsyncResult.isSuccess(h.queries.device) ? h.queries.device.value : null
		// the prompt sits in the sidebar, where it covers nothing; pushes arrive in the corner
		if (h.props.place === "prompt") {
			return showsPrompt(device)
				? h.section.attrs({ "aria-labelledby": "push-prompt", ...sx(styles.inline) }).children(
					h.p.attrs({ id: "push-prompt", ...sx(styles.title) }).children("Get notified on this device"),
					h.p.attrs(sx(styles.lead)).children("Hear about direct messages, mentions and keywords when the app isn’t open."),
					h.div.attrs(sx(styles.actions)).children(
						Button(h, { size: "sm", emphasis: "ghost" }).on("click", PushMessage.PressedNotNow()).children("Not now"),
						Button(h, { size: "sm", tone: "primary" }).attrs(model.busy ? { "aria-disabled": "true" } : {}).on("click", PushMessage.PressedTurnOn()).children("Turn on"),
					),
				)
				: h.div.children()
		}
		const push = model.shown
		return h.div.attrs({ "aria-live": "polite", ...sx(styles.stack) }).children(
			push !== null && h.div.key(push.id).attrs({ "data-push": push.id, ...sx(styles.push) }).children(
				h.button.attrs({ type: "button", "aria-label": `${push.title}: ${push.body}. Open`, ...sx(styles.open) }).on("click", PushMessage.PressedPush()).children(
					h.p.attrs(sx(styles.title)).children(push.title),
					h.p.attrs(sx(styles.body)).children(push.body),
				),
				Button(h, { size: "sm", emphasis: "ghost", iconOnly: true }).attrs({ "aria-label": "Dismiss" }).on("click", PushMessage.PressedDismiss()).children("✕"),
			),
		)
	},
})

export const DevicePush = DevicePushNoDeps.pipe(Component.provide(browserPushLayers))
