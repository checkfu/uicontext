import * as stylex from "@stylexjs/stylex"
import { Component } from "effect/ui"
import { Html } from "effect/ui/html"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../Button.ts"
import { Switch } from "../../../Switch.ts"
import { liveRegion, sx } from "../../../Sx.ts"
import { color, font, space, stroke, weight } from "../../../tokens.stylex.ts"
import { localeOf } from "../../../Locale.ts"
import { deviceKindLabel } from "../domain/Notifications.ts"
import { whenLabel } from "../domain/Schedule.ts"
import { browserPushLayers, OtherDevicesLogic, OtherDevicesMessage } from "../push.ts"

// The reader's other devices in the browser, under this browser's push settings. What it does is in
// ../push.ts, shared with the phone.

const styles = stylex.create({
	list: { display: "flex", flexDirection: "column", margin: 0, padding: 0, listStyle: "none" },
	row: {
		display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto auto", alignItems: "center", gap: space.md, paddingBlock: space.sm,
		borderBlockStartWidth: { default: 0, ":not(:first-child)": stroke.hairline }, borderBlockStartStyle: "solid", borderBlockStartColor: color.line,
	},
	text: { display: "flex", flexDirection: "column", gap: space.xxs, minWidth: 0 },
	name: { margin: 0, fontSize: font.base, fontWeight: weight.medium, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	meta: { margin: 0, fontSize: font.sm, color: color.muted, fontVariantNumeric: "tabular-nums" },
	hint: { margin: 0, color: color.muted, fontSize: font.sm },
	notice: { margin: 0, fontSize: font.sm, color: color.success, minBlockSize: "1lh" },
	danger: { color: color.danger },
})

const OtherDevicesNoDeps = Html.component(OtherDevicesLogic).make({
	view: (h, model) => {
		const others = AsyncResult.isSuccess(h.queries.others) ? h.queries.others.value : null
		const locale = localeOf(h, undefined) ?? "en-US"
		const notice = h.p.attrs({ role: model.notice?.tone === "danger" ? "alert" : "status", ...sx(liveRegion.quiet, styles.notice, model.notice?.tone === "danger" && styles.danger) }).children(model.notice?.text ?? null)
		if (others === null) return h.p.attrs(sx(styles.hint)).children("Loading your devices…")
		if (others.devices.length === 0) return h.div.children(h.p.attrs(sx(styles.hint)).children("You aren’t signed in anywhere else."), notice)
		return h.div.children(
			h.ul.attrs({ "aria-label": "Your other devices", ...sx(styles.list) }).children(...others.devices.map((d) =>
				h.li.key(d.id).attrs(sx(styles.row)).children(
					h.div.attrs(sx(styles.text)).children(
						h.p.attrs(sx(styles.name)).children(d.name),
						h.p.attrs(sx(styles.meta)).children(`${deviceKindLabel[d.kind]} · last used ${whenLabel(d.lastActive, others.now, locale)}`),
					),
					Switch(h, { key: `push-${d.id}`, checked: d.on, disabled: model.busy === d.id, ariaLabel: `Notify me on ${d.name}`, onToggle: (on) => OtherDevicesMessage.ToggledDevice({ id: d.id, on }) }),
					Button(h, { size: "sm", emphasis: "ghost" }).attrs({ "aria-label": `Remove ${d.name}`, ...(model.busy === d.id ? { "aria-disabled": "true" } : {}) })
						.on("click", OtherDevicesMessage.PressedForget({ id: d.id })).children("Remove"),
				))),
			notice,
		)
	},
})

export const OtherDevices = OtherDevicesNoDeps.pipe(Component.provide(browserPushLayers))
