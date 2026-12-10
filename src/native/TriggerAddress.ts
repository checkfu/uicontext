import * as Native from "@effect/ui-native/Native"
import { labels } from "../locale/labels.ts"
import { triggerAddressLabels } from "../locale/en/triggerAddress.ts"
import { canRotate, TriggerAddressLogic, TriggerAddressMessage } from "../TriggerAddress.core.ts"
import { Button } from "./Button.ts"
import { CopyButton } from "./CopyButton.ts"
import { themed, themeOf } from "./Theme.ts"

export { TriggerAddressEvents, TriggerAddressProps } from "../TriggerAddress.core.ts"

const { t } = labels(triggerAddressLabels)

// A trigger's address on a phone: the browser's card (../TriggerAddress.core.ts), the address
// selectable and copied with Copy, and New address asking in place.

const styles = themed((t) => ({
	card: { gap: t.space.sm, padding: t.space.lg, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	label: { ...t.type.body, fontWeight: t.weight.semibold, color: t.color.fg },
	value: { ...t.type.code, color: t.color.fg, paddingVertical: t.space.xs, paddingHorizontal: t.space.sm, borderRadius: t.corner.control, backgroundColor: t.color.raised },
	hint: { ...t.type.meta, color: t.color.muted },
	row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: t.space.sm },
	dot: { width: 6, height: 6, borderRadius: t.corner.pill, backgroundColor: t.color.accent },
	confirm: { gap: t.space.sm, padding: t.space.md, borderRadius: t.corner.control, backgroundColor: t.color.raised },
	body: { ...t.type.body, color: t.color.fg },
} as const))

export const TriggerAddress = /* @__PURE__ */ Native.component(TriggerAddressLogic).make({
	view: (h, model) => {
		const props = h.props
		const s = styles(themeOf(h))
		const name = props.kind === "webhook" ? t(h, "triggerAddress.webhook") : t(h, "triggerAddress.email")
		return h.view.style(s.card).prop("testID", `trigger-address-${props.kind}`).prop("accessibilityLabel", name).children(
			h.text.style(s.label).prop("role", "heading").children(name),
			props.address === null
				? h.text.style(s.hint).children(props.unavailable ?? "…")
				: h.text.style(s.value).prop("selectable", true).prop("numberOfLines", 2).children(props.address),
			props.address !== null && h.view.style(s.row).children(
				CopyButton(h, { key: "copy", props: { value: props.address, label: t(h, "triggerAddress.copy"), accessibleName: t(h, "triggerAddress.copyName", { name: name.toLowerCase() }) } }),
				canRotate(props) && !model.confirming && Button(h, { label: t(h, "triggerAddress.newAddress"), size: "sm", emphasis: "ghost", onPress: TriggerAddressMessage.ClickedNewAddress(), testID: "trigger-address-new" }),
			),
			props.address !== null && h.text.style(s.hint).children(props.kind === "webhook" ? t(h, "triggerAddress.webhookHint") : t(h, "triggerAddress.emailHint")),
			props.address !== null && (props.waiting === true || props.last !== undefined) &&
				h.view.style(s.row).prop("accessibilityLiveRegion", "polite").children(
					h.view.style(s.dot),
					h.text.style(s.hint).children(props.waiting === true
						? (props.kind === "webhook" ? t(h, "triggerAddress.waitingWebhook") : t(h, "triggerAddress.waitingEmail"))
						: t(h, "triggerAddress.last", { when: props.last ?? "" })),
				),
			model.confirming && h.view.style(s.confirm).children(
				h.text.style(s.body).children(t(h, "triggerAddress.confirm")),
				h.view.style(s.row).children(
					Button(h, { label: t(h, "triggerAddress.make"), size: "sm", tone: "danger", onPress: TriggerAddressMessage.ConfirmedNewAddress(), testID: "trigger-address-confirm" }),
					Button(h, { label: t(h, "triggerAddress.cancel"), size: "sm", onPress: TriggerAddressMessage.CancelledNewAddress() }),
				),
			),
		)
	},
})
