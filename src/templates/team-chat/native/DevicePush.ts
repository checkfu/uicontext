import * as Native from "@effect/ui-native/Native"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import { SafeArea } from "@effect/ui-native/kit/SafeArea"
import { Subscription } from "effect/ui"
import { Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../native/Button.ts"
import { iconPaths, PathIcon } from "../../../native/Icon.ts"
import { RadioGroup } from "../../../native/RadioGroup.ts"
import { Switch } from "../../../native/Switch.ts"
import { pressFeedback, themed, themeOf } from "../../../native/Theme.ts"
import { pushSentence, PushWhat, pushWhatLabel } from "../domain/Notifications.ts"
import { devicePushes } from "../queries/Push.ts"
import { PushLogic, PushMessage, showsPrompt } from "../push.ts"

// Push to this device on a phone: the prompt in the conversation list, each push as a card over the
// top of the app, and the settings for this phone. What it does is in ../push.ts, shared with the browser.

const styles = themed((t) => ({
	stack: { position: "absolute", top: 0, start: 0, end: 0, zIndex: 40 },
	inner: { padding: t.space.sm, gap: t.space.sm },
	inline: { gap: t.space.sm, padding: t.space.md, marginHorizontal: t.space.xl, marginVertical: t.space.sm, borderRadius: t.corner.card, borderCurve: "continuous", borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.raised },
	push: { flexDirection: "row", alignItems: "flex-start", gap: t.space.sm, padding: t.space.md, borderRadius: t.corner.card, borderCurve: "continuous", backgroundColor: t.color.raised, ...t.shadow.raised },
	pressed: { opacity: t.state.pressed, transform: [{ scale: t.motion.press }] },
	text: { flex: 1, gap: t.space.xxs },
	title: { ...t.type.body, fontWeight: t.weight.semibold, color: t.color.fg },
	body: { ...t.type.meta, color: t.color.muted },
	actions: { flexDirection: "row", justifyContent: "flex-end", gap: t.space.xs },
	settings: { gap: t.space.md },
	hint: { ...t.type.meta, color: t.color.muted },
	notice: { ...t.type.meta, color: t.color.success },
	danger: { color: t.color.danger },
} as const))

const DevicePushNoDeps = Native.component(PushLogic).make({
	subscriptions: ($) => $.props.place === "banner" ? [Subscription.make("device-pushes", devicePushes.pipe(Stream.map((push) => PushMessage.Heard({ push }))))] : [],
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const device = AsyncResult.isSuccess(h.queries.device) ? h.queries.device.value : null
		// the prompt sits in the conversation list, where it covers nothing
		if (h.props.place === "prompt") {
			if (!showsPrompt(device)) return h.view
			return h.view.style(s.inline).prop("testID", "push-prompt").children(
				h.text.style(s.title).prop("role", "heading").children("Get notified on this phone"),
				h.text.style(s.body).children("Hear about direct messages, mentions and keywords when the app isn’t open."),
				h.view.style(s.actions).children(
					Button(h, { label: "Not now", size: "sm", emphasis: "ghost", onPress: PushMessage.PressedNotNow() }),
					Button(h, { label: "Turn on", size: "sm", tone: "primary", busy: model.busy, onPress: PushMessage.PressedTurnOn(), testID: "push-turn-on" }),
				),
			)
		}
		if (h.props.place === "banner") {
			const push = model.shown
			// nothing to show: an empty layer that lets presses through
			if (push === null) return h.view.prop("pointerEvents", "none")
			return SafeArea(h).style(s.stack).prop("pointerEvents", "box-none").children(h.view.style(s.inner).prop("pointerEvents", "box-none").children(
				push !== null && h.view.key(push.id).style(s.push).prop("testID", "push").children(
					Pressable(h, { onPress: PushMessage.PressedPush(), props: { ...pressFeedback(s.pressed) } })
						.style(s.text).prop("role", "button").prop("accessibilityLabel", `${push.title}: ${push.body}. Open`).prop("testID", "push-open").children(
						h.text.style(s.title).prop("numberOfLines", 1).children(push.title),
						h.text.style(s.body).prop("numberOfLines", 2).children(push.body),
					),
					Button(h, { label: "Dismiss", icon: PathIcon(h, iconPaths.close, { size: 14, color: theme.color.muted }), iconOnly: true, size: "sm", emphasis: "ghost", onPress: PushMessage.PressedDismiss() }),
				),
			))
		}
		if (device === null) return h.view
		const granted = device.permission === "granted"
		return h.view.style(s.settings).children(
			Switch(h, { key: "push-on", checked: granted && device.on, disabled: device.permission === "unsupported" || model.busy, label: "Notify me on this phone", onToggle: (on) => PushMessage.ToggledOn({ on }), testID: "push-on" }),
			h.text.style(s.hint).children(pushSentence(device)),
			granted && device.on && RadioGroup(h, { key: "push-what", label: "Notify me about", value: device.what, options: PushWhat.literals.map((w) => ({ value: w, label: pushWhatLabel[w] })), onChange: (value) => PushMessage.PickedWhat({ value }), disabled: model.busy }),
			granted && device.on && Switch(h, { key: "push-preview", checked: device.preview, label: "Show who wrote and what they said", onToggle: (preview) => PushMessage.ToggledPreview({ preview }) }),
			granted && device.on && h.view.style({ flexDirection: "row" }).children(Button(h, { label: "Send a test notification", size: "sm", busy: model.busy, onPress: PushMessage.PressedTest(), testID: "push-test" })),
			model.notice !== null && h.text.style({ ...s.notice, ...(model.notice.tone === "danger" ? s.danger : {}) }).prop("role", model.notice.tone === "danger" ? "alert" : "none").children(model.notice.text),
		)
	},
})

/** Its queries and commands come from the app's root: `phonePushLayers`. */
export const DevicePush = DevicePushNoDeps
