import * as stylex from "@stylexjs/stylex"
import { Component } from "effect/ui"
import { Html } from "effect/ui/html"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../Button.ts"
import { RadioGroup } from "../../../RadioGroup.ts"
import { Switch } from "../../../Switch.ts"
import { liveRegion, sx } from "../../../Sx.ts"
import { color, font, space } from "../../../tokens.stylex.ts"
import { pushSentence, PushWhat, pushWhatLabel } from "../domain/Notifications.ts"
import { browserPushLayers, PushLogic, PushMessage } from "../push.ts"

// The settings for push to this browser: on or off, what it covers, whether it shows the message,
// and a test. It loads with the Notifications page; the prompt and pushes are ./DevicePush.ts.

const styles = stylex.create({
	settings: { display: "grid", gap: space.md },
	hint: { margin: 0, color: color.muted, fontSize: font.sm },
	notice: { margin: 0, fontSize: font.sm, color: color.success, minBlockSize: "1lh" },
	danger: { color: color.danger },
})

const DevicePushSettingsNoDeps = Html.component(PushLogic).make({
	view: (h, model) => {
		const device = AsyncResult.isSuccess(h.queries.device) ? h.queries.device.value : null
		const notice = model.notice === null ? null : h.p.attrs({ role: model.notice.tone === "danger" ? "alert" : "status", ...sx(styles.notice, model.notice.tone === "danger" && styles.danger) }).children(model.notice.text)
		if (device === null) return h.div.attrs(sx(styles.settings)).children(h.p.attrs(sx(styles.hint)).children("Loading…"))
		const granted = device.permission === "granted"
		return h.div.attrs(sx(styles.settings)).children(
			Switch(h, { key: "push-on", checked: granted && device.on, disabled: device.permission === "unsupported", label: "Notify me on this browser", onToggle: (on) => PushMessage.ToggledOn({ on }) }),
			h.p.attrs(sx(styles.hint)).children(pushSentence(device)),
			granted && device.on && RadioGroup(h, {
				id: "push-what", value: device.what, label: "Notify me about",
				options: PushWhat.literals.map((w) => ({ value: w, label: pushWhatLabel[w] })),
				onChange: (value) => PushMessage.PickedWhat({ value }), disabled: model.busy,
			}),
			granted && device.on && Switch(h, { key: "push-preview", checked: device.preview, label: "Show who wrote and what they said", onToggle: (preview) => PushMessage.ToggledPreview({ preview }) }),
			granted && device.on && h.div.children(Button(h, { size: "sm" }).attrs(model.busy ? { "aria-disabled": "true" } : {}).on("click", PushMessage.PressedTest()).children("Send a test notification")),
			notice ?? h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.notice) }),
		)
	},
})

export const DevicePushSettings = DevicePushSettingsNoDeps.pipe(Component.provide(browserPushLayers))
