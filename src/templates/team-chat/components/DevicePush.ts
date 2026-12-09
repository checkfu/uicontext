import * as stylex from "@stylexjs/stylex"
import { Component, Subscription } from "effect/ui"
import { Html } from "effect/ui/html"
import { Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../Button.ts"
import { RadioGroup } from "../../../RadioGroup.ts"
import { Switch } from "../../../Switch.ts"
import { liveRegion, sx } from "../../../Sx.ts"
import { color, corner, elevation, font, motion, space, stroke, weight } from "../../../tokens.stylex.ts"
import { pushSentence, PushWhat, pushWhatLabel } from "../domain/Notifications.ts"
import { devicePushes } from "../queries/Push.ts"
import { browserPushLayers, PushLogic, PushMessage, showsPrompt } from "../push.ts"

// Push to this device in the browser: the prompt and each push in a corner, and the settings for
// this browser. What it does is in ../push.ts, shared with the phone.

const enter = stylex.keyframes({ from: { opacity: 0, transform: "translateY(-8px) scale(0.98)" }, to: { opacity: 1, transform: "none" } })

const styles = stylex.create({
	stack: {
		position: "fixed", zIndex: 40, insetBlockStart: space.lg, insetInlineEnd: { default: space.lg, "@media (max-width: 639px)": space.md },
		insetInlineStart: { default: "auto", "@media (max-width: 639px)": space.md },
		display: "grid", gap: space.sm, inlineSize: { default: 360, "@media (max-width: 639px)": "auto" }, pointerEvents: "none",
	},
	card: {
		pointerEvents: "auto", display: "grid", gap: space.sm, padding: space.md, borderRadius: corner.popover, backgroundColor: color.raised,
		boxShadow: elevation.menu, animationName: enter, animationDuration: motion.enter, animationTimingFunction: motion.easeOut,
	},
	push: {
		pointerEvents: "auto", position: "relative", display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", alignItems: "start", gap: space.sm,
		padding: space.md, borderRadius: corner.popover, backgroundColor: color.raised, boxShadow: elevation.menu,
		animationName: enter, animationDuration: motion.enter, animationTimingFunction: motion.easeOut,
	},
	open: {
		appearance: "none", backgroundColor: "transparent", borderWidth: 0, padding: 0, margin: 0, font: "inherit", color: "inherit", textAlign: "start", cursor: "pointer", display: "grid", gap: 2, minWidth: 0, borderRadius: corner.control,
		transitionProperty: "transform", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut,
		transform: { default: "none", ":active": `scale(${motion.press})` },
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` }, outlineOffset: 4,
	},
	title: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	body: { margin: 0, fontSize: font.sm, color: color.muted, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden", overflowWrap: "anywhere" },
	lead: { margin: 0, fontSize: font.sm, color: color.muted },
	actions: { display: "flex", justifyContent: "flex-end", gap: space.xs },
	settings: { display: "grid", gap: space.md },
	hint: { margin: 0, color: color.muted, fontSize: font.sm },
	notice: { margin: 0, fontSize: font.sm, color: color.success, minBlockSize: "1lh" },
	danger: { color: color.danger },
	rule: { borderBlockStartWidth: stroke.hairline, borderBlockStartStyle: "solid", borderBlockStartColor: color.line },
})

const DevicePushNoDeps = Html.component(PushLogic).make({
	subscriptions: ($) => $.props.place === "banner" ? [Subscription.make("device-pushes", devicePushes.pipe(Stream.map((push) => PushMessage.Heard({ push }))))] : [],
	view: (h, model) => {
		const device = AsyncResult.isSuccess(h.queries.device) ? h.queries.device.value : null
		const notice = model.notice === null ? null : h.p.attrs({ role: model.notice.tone === "danger" ? "alert" : "status", ...sx(styles.notice, model.notice.tone === "danger" && styles.danger) }).children(model.notice.text)
		if (h.props.place === "banner") {
			const push = model.shown
			return h.div.attrs({ "aria-live": "polite", ...sx(styles.stack) }).children(
				showsPrompt(device) && h.section.key("prompt").attrs({ "aria-labelledby": "push-prompt", ...sx(styles.card) }).children(
					h.p.attrs({ id: "push-prompt", ...sx(styles.title) }).children("Get notified on this device"),
					h.p.attrs(sx(styles.lead)).children("Hear about direct messages, mentions and keywords when the app isn’t open."),
					h.div.attrs(sx(styles.actions)).children(
						Button(h, { size: "sm", emphasis: "ghost" }).on("click", PushMessage.PressedNotNow()).children("Not now"),
						Button(h, { size: "sm", tone: "primary" }).attrs(model.busy ? { "aria-disabled": "true" } : {}).on("click", PushMessage.PressedTurnOn()).children("Turn on"),
					),
				),
				push !== null && h.div.key(push.id).attrs({ role: "status", "data-push": push.id, ...sx(styles.push) }).children(
					h.button.attrs({ type: "button", "aria-label": `${push.title}: ${push.body}. Open`, ...sx(styles.open) }).on("click", PushMessage.PressedPush()).children(
						h.p.attrs(sx(styles.title)).children(push.title),
						h.p.attrs(sx(styles.body)).children(push.body),
					),
					Button(h, { size: "sm", emphasis: "ghost", iconOnly: true }).attrs({ "aria-label": "Dismiss" }).on("click", PushMessage.PressedDismiss()).children("✕"),
				),
			)
		}
		if (device === null) return h.div.attrs(sx(styles.settings)).children(h.p.attrs(sx(styles.hint)).children("Loading…"))
		const granted = device.permission === "granted"
		return h.div.attrs(sx(styles.settings)).children(
			Switch(h, { key: "push-on", checked: granted && device.on, disabled: device.permission === "unsupported", label: "Notify me on this browser", onToggle: (on) => PushMessage.ToggledOn({ on }) }),
			h.p.attrs(sx(styles.hint)).children(pushSentence(device)),
			granted && device.on && RadioGroup(h, {
				value: device.what, label: "Notify me about",
				options: PushWhat.literals.map((w) => ({ value: w, label: pushWhatLabel[w] })),
				onChange: (value) => PushMessage.PickedWhat({ value }), disabled: model.busy,
			}),
			granted && device.on && Switch(h, { key: "push-preview", checked: device.preview, label: "Show who wrote and what they said", onToggle: (preview) => PushMessage.ToggledPreview({ preview }) }),
			granted && device.on && h.div.children(Button(h, { size: "sm" }).attrs(model.busy ? { "aria-disabled": "true" } : {}).on("click", PushMessage.PressedTest()).children("Send a test notification")),
			notice ?? h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.notice) }),
		)
	},
})

export const DevicePush = DevicePushNoDeps.pipe(Component.provide(browserPushLayers))
