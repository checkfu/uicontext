import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Button } from "./Button.ts"
import { CopyButton } from "./CopyButton.ts"
import { labels } from "./Locale.ts"
import { triggerAddressLabels } from "./locale/en/triggerAddress.ts"
import { liveRegion, sx } from "./Sx.ts"
import { color, corner, font, motion, space, weight } from "./tokens.stylex.ts"
import { canRotate, TriggerAddressEvents, TriggerAddressLogic, TriggerAddressMessage, TriggerAddressProps } from "./TriggerAddress.core.ts"

// Trigger address: where an automation listens, a webhook URL or an email address, with Copy. Until
// something arrives it says it's waiting; after, when the last one came. New address asks first.
//
//   TriggerAddress(h, { props: { kind: "webhook", address: hook.url, waiting: hook.count === 0 },
//     onEmit: only({ RequestedNewAddress: () => Msg.RotatedAddress() }) })

export { TriggerAddressEvents, TriggerAddressProps }

const { t } = labels(triggerAddressLabels)

const pulse = stylex.keyframes({ "0%": { opacity: 1 }, "50%": { opacity: 0.35 }, "100%": { opacity: 1 } })

const styles = stylex.create({
	root: { display: "grid", gap: space.sm, padding: space.md, borderWidth: 1, borderStyle: "solid", borderColor: color.line, borderRadius: corner.control, backgroundColor: color.panel, minWidth: 0 },
	label: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg },
	row: { display: "flex", alignItems: "center", gap: space.sm, minWidth: 0 },
	value: { flexGrow: 1, minWidth: 0, overflowWrap: "anywhere", fontFamily: "ui-monospace, monospace", fontSize: font.sm, color: color.fg, paddingBlock: space.xs, paddingInline: space.sm, borderRadius: corner.control, backgroundColor: color.raised, userSelect: "all" },
	hint: { margin: 0, fontSize: font.xs, color: color.muted },
	status: { display: "flex", alignItems: "center", gap: space.xs, margin: 0, fontSize: font.xs, color: color.muted },
	dot: { inlineSize: 6, blockSize: 6, borderRadius: "50%", backgroundColor: color.accent, flexShrink: 0 },
	live: { animationName: { default: pulse, "@media (prefers-reduced-motion: reduce)": "none" }, animationDuration: "1.6s", animationIterationCount: "infinite", animationTimingFunction: motion.easeInOut },
	confirm: { display: "grid", gap: space.sm, padding: space.sm, borderRadius: corner.control, backgroundColor: color.raised, fontSize: font.sm, color: color.fg },
	actions: { display: "flex", gap: space.sm, flexWrap: "wrap" },
})

export const TriggerAddress = /* @__PURE__ */ Html.component(TriggerAddressLogic).make({
	view: (h, model) => {
		const p = h.props
		const showsStatus = p.address !== null && (p.waiting === true || p.last !== undefined)
		const name = p.kind === "webhook" ? t(h, "triggerAddress.webhook") : t(h, "triggerAddress.email")
		return h.section.attrs({ "aria-label": name, ...sx(styles.root) }).children(
			h.p.attrs(sx(styles.label)).children(name),
			p.address === null
				? h.p.attrs(sx(styles.hint)).children(p.unavailable ?? "…")
				: h.div.attrs(sx(styles.row)).children(
					h.code.attrs(sx(styles.value)).children(p.address),
					CopyButton(h, { key: "copy", props: { value: p.address, label: t(h, "triggerAddress.copy"), accessibleName: t(h, "triggerAddress.copyName", { name: name.toLowerCase() }) } }),
				),
			p.address !== null && h.p.attrs(sx(styles.hint)).children(p.kind === "webhook" ? t(h, "triggerAddress.webhookHint") : t(h, "triggerAddress.emailHint")),
			h.p.attrs({ role: "status", ...sx(showsStatus ? styles.status : liveRegion.quiet) }).children(
				showsStatus ? [
					h.span.attrs({ "aria-hidden": "true", ...sx(styles.dot, p.waiting === true && styles.live) }),
					p.waiting === true
						? (p.kind === "webhook" ? t(h, "triggerAddress.waitingWebhook") : t(h, "triggerAddress.waitingEmail"))
						: t(h, "triggerAddress.last", { when: p.last ?? "" }),
				] : null,
			),
			canRotate(p) && !model.confirming &&
				h.div.attrs(sx(styles.actions)).children(Button(h, { size: "sm", emphasis: "ghost" }).on("click", TriggerAddressMessage.ClickedNewAddress()).children(t(h, "triggerAddress.newAddress"))),
			model.confirming &&
				h.div.attrs({ role: "alertdialog", "aria-label": t(h, "triggerAddress.newAddress"), ...sx(styles.confirm) }).children(
					h.span.children(t(h, "triggerAddress.confirm")),
					h.div.attrs(sx(styles.actions)).children(
						Button(h, { size: "sm", tone: "danger" }).on("click", TriggerAddressMessage.ConfirmedNewAddress()).children(t(h, "triggerAddress.make")),
						Button(h, { size: "sm" }).on("click", TriggerAddressMessage.CancelledNewAddress()).children(t(h, "triggerAddress.cancel")),
					),
				),
		)
	},
})
