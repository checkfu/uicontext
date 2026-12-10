import * as Native from "@effect/ui-native/Native"
import { AsyncResult } from "effect/reactivity"
import { localeRead } from "../../../locale/labels.ts"
import { Button } from "../../../native/Button.ts"
import { Switch } from "../../../native/Switch.ts"
import { themed, themeOf } from "../../../native/Theme.ts"
import { deviceKindLabel } from "../domain/Notifications.ts"
import { whenLabel } from "../domain/Schedule.ts"
import { OtherDevicesLogic, OtherDevicesMessage } from "../push.ts"

// The reader's other devices on a phone, under this phone's push settings: one row each with its
// switch, and Remove under the name. What it does is in ../push.ts, shared with the browser.

const styles = themed((t) => ({
	list: { gap: t.space.xs },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, paddingVertical: t.space.sm, borderTopWidth: t.stroke.hairline, borderTopColor: t.color.line },
	text: { flex: 1, gap: t.space.xxs },
	name: { ...t.type.body, color: t.color.fg, fontWeight: t.weight.medium },
	meta: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	hint: { ...t.type.meta, color: t.color.muted },
	notice: { ...t.type.meta, color: t.color.success },
	danger: { color: t.color.danger },
} as const))

/** Its queries and commands come from the app's root: `phonePushLayers`. */
export const OtherDevices = Native.component(OtherDevicesLogic).make({
	view: (h, model) => {
		const s = styles(themeOf(h))
		const others = AsyncResult.isSuccess(h.queries.others) ? h.queries.others.value : null
		const locale = localeRead(h)?.locale
		const notice = model.notice !== null && h.text.style({ ...s.notice, ...(model.notice.tone === "danger" ? s.danger : {}) }).prop("role", model.notice.tone === "danger" ? "alert" : "none").children(model.notice.text)
		if (others === null) return h.text.style(s.hint).children("Loading your devices…")
		if (others.devices.length === 0) return h.view.children(h.text.style(s.hint).children("You aren't signed in anywhere else."), notice)
		return h.view.style(s.list).prop("testID", "other-devices").children(
			...others.devices.map((d) => h.view.key(d.id).style(s.row).prop("testID", `device-${d.id}`).children(
				h.view.style(s.text).children(
					h.text.style(s.name).prop("numberOfLines", 1).children(d.name),
					h.text.style(s.meta).children(`${deviceKindLabel[d.kind]} · last used ${whenLabel(d.lastActive, others.now, locale)}`),
					h.view.style({ flexDirection: "row" }).children(Button(h, { label: "Remove", size: "sm", emphasis: "ghost", tone: "danger", disabled: model.busy === d.id, onPress: OtherDevicesMessage.PressedForget({ id: d.id }), testID: `forget-${d.id}` })),
				),
				Switch(h, { key: `push-${d.id}`, checked: d.on, disabled: model.busy === d.id, ariaLabel: `Notify me on ${d.name}`, onToggle: (on) => OtherDevicesMessage.ToggledDevice({ id: d.id, on }), testID: `push-${d.id}` }),
			)),
			notice,
		)
	},
})
