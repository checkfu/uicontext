import { Open } from "@effect/ui-native/kit/Linking"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { billingCan, BillingEvents, BillingMessage, BillingMessageFields, BillingModel, BillingProps, cancelReasons } from "../blocks/saas/Billing.core.ts"
import { formatCount, formatMoney, formatNumber } from "../domain/Format.ts"
import { pendingOf } from "../domain/Outcome.ts"
import { localeRead } from "../locale/labels.ts"
import { Badge } from "./Badge.ts"
import { Button } from "./Button.ts"
import { Callout } from "./Callout.ts"
import { Icon } from "./Icon.ts"
import { Meter } from "./Meter.ts"
import { RadioGroup } from "./RadioGroup.ts"
import { SettingsBody, SettingsSection } from "./Settings.ts"
import { Sheet } from "./Sheet.ts"
import { TextField } from "./TextField.ts"
import { themed, themeOf, themeSource } from "./Theme.ts"

// The billing page on a phone: the plan and what it costs, usage against its limits, the card and
// billing email, and every invoice, a press opening its PDF. Cancelling asks why in a sheet and says
// what happens first; a plan set to cancel offers to keep it. The app does every change and answers
// through `outcome`, as in the browser.
//
//   Billing(h, { key: "billing", props: { currency: "USD", plan, usage, card, billingEmail, invoices, outcome },
//     onEmit: { RequestedCancel: () => Msg.Cancel(), RequestedResume: () => Msg.Keep() } })

const NativeMessage = UiSchema.TaggedEnum({ ...BillingMessageFields, PressedInvoice: { href: Schema.String } })

const statusBadge = { paid: ["Paid", "success"], due: ["Due", "warning"], failed: ["Failed", "danger"], refunded: ["Refunded", "neutral"] } as const

const styles = themed((t) => ({
	plan: { gap: t.space.sm, padding: t.space.lg },
	line: { flexDirection: "row", alignItems: "center", gap: t.space.sm, flexWrap: "wrap" },
	planName: { ...t.type.cardTitle, fontSize: t.font.xl, color: t.color.fg },
	body: { ...t.type.body, color: t.color.muted, fontVariant: ["tabular-nums"] },
	actions: { flexDirection: "row", gap: t.space.sm, flexWrap: "wrap", paddingTop: t.space.xs },
	meters: { gap: t.space.lg, padding: t.space.lg },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row, paddingHorizontal: t.space.lg, paddingVertical: t.space.sm },
	rule: { borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	pressed: { backgroundColor: t.color.hover },
	mark: { width: 40, height: 28, borderRadius: t.corner.control, borderWidth: t.stroke.hairline, borderColor: t.color.line, alignItems: "center", justifyContent: "center" },
	text: { flex: 1, minWidth: 0, gap: 2 },
	main: { ...t.type.body, color: t.color.fg },
	sub: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	amount: { ...t.type.body, color: t.color.fg, fontVariant: ["tabular-nums"] },
	end: { alignItems: "flex-end", gap: 4 },
	empty: { ...t.type.body, color: t.color.muted, padding: t.space.lg },
	sheet: { gap: t.space.lg },
	points: { gap: t.space.xs },
	point: { ...t.type.body, color: t.color.muted },
} as const))

export const Billing = Native.component({
	name: "Billing",
	props: BillingProps,
	model: BillingModel,
	message: NativeMessage,
	events: BillingEvents,
	reads: { theme: themeSource },
}).make({
	init: () => ({ cancelling: false, reason: null, note: "" }),
	update: {
		ClickedChangePlan: ($) => (pendingOf($.props.outcome) === null ? $.emit(BillingEvents.RequestedChangePlan()) : $.model),
		ClickedCancel: ($) => $.evolve({ cancelling: true }),
		ClosedCancel: ($) => $.evolve({ cancelling: false }),
		PickedReason: ($, { reason }) => $.evolve({ reason }),
		UpdatedNote: ($, { note }) => $.evolve({ note }),
		ConfirmedCancel: ($) =>
			pendingOf($.props.outcome) === null ? $.evolve({ cancelling: false }).emit(BillingEvents.RequestedCancel({ reason: $.model.reason, note: $.model.note.trim() })) : $.model,
		ClickedResume: ($) => (pendingOf($.props.outcome) === null ? $.emit(BillingEvents.RequestedResume()) : $.model),
		ClickedUpdateCard: ($) => $.emit(BillingEvents.RequestedUpdateCard()),
		ClickedEditEmail: ($) => $.emit(BillingEvents.RequestedEditEmail()),
		PressedInvoice: ($, { href }) => $.run(Open.make({ url: href }).pipe(Command.asNoop)),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const props = h.props
		const { plan } = props
		const locale = props.locale ?? localeRead(h)?.locale ?? "en-US"
		const money = (n: number) => formatMoney(n, props.currency, {}, locale)
		const busy = pendingOf(props.outcome)
		const refused = props.outcome?._tag === "Refused" ? props.outcome.reason : null
		const changed = props.outcome?._tag === "Accepted" && props.outcome.request === "plan"
		const ending = plan.cancelsOn !== undefined
		const perPeriod = plan.period === "yearly" ? "year" : "month"
		const row = (key: string, icon: "download" | "mail" | "bag", main: string, sub: string, action: Native.NoTextInput<typeof NativeMessage.Type> | false, first: boolean) =>
			h.view.key(key).style({ ...s.row, ...(first ? {} : s.rule) }).children(
				h.view.style(s.mark).prop("importantForAccessibility", "no-hide-descendants").children(Icon(h, icon, { size: 16, color: theme.color.muted })),
				h.view.style(s.text).prop("accessible", true).children(
					h.text.style(s.main).prop("numberOfLines", 1).children(main),
					h.text.style(s.sub).children(sub),
				),
				action,
			)
		return h.view.children(
			SettingsBody(h, {
				title: "Billing",
				// on a phone billing is a screen or a tab of its own, already named above it
				titleInBar: true,
				...(props.headingLevel === undefined ? {} : { headingLevel: props.headingLevel }),
				children: h.view.style({ gap: theme.space.xl }).children(
					refused !== null && Callout(h, { tone: "danger" }, refused),
					changed && Callout(h, { tone: "success" }, `You’re on ${plan.name}, billed ${plan.period === "yearly" ? "yearly" : "monthly"}.`),
					plan.status === "past_due" && Callout(h, { tone: "danger" }, billingCan(props, "updateCard") ? "The last payment failed. Update the card to keep the plan." : "The last payment failed."),
					SettingsSection(h, {
						title: "Plan",
						card: "flush",
						children: h.view.style(s.plan).children(
							h.view.style(s.line).children(
								h.text.style(s.planName).children(plan.name),
								plan.status === "trialing" && Badge(h, { label: "Trial", tone: "info", size: "sm", pill: true }),
								ending && Badge(h, { label: "Ending", tone: "warning", size: "sm", pill: true }),
							),
							h.text.style(s.body).children(`${money(plan.amount)} per ${perPeriod} · ${formatCount(plan.seats, "seat", undefined, locale)}`),
							h.text.style(s.body).children(ending ? `Ends on ${plan.cancelsOn}` : `${plan.status === "trialing" ? "Trial ends" : "Renews on"} ${plan.renews}`),
							h.view.style(s.actions).children(
								ending
									? Button(h, { label: "Keep my plan", tone: "primary", size: "sm", busy: busy === "resume", busyLabel: "Keeping…", onPress: BillingMessage.ClickedResume(), testID: "keep-plan" })
									: h.view.style(s.line).children(
										billingCan(props, "changePlan") && Button(h, { label: "Change plan", size: "sm", busy: busy === "plan", busyLabel: "Changing…", onPress: BillingMessage.ClickedChangePlan() }),
										Button(h, { label: "Cancel plan", emphasis: "ghost", tone: "danger", size: "sm", busy: busy === "cancel", busyLabel: "Cancelling…", onPress: BillingMessage.ClickedCancel(), testID: "cancel-plan" }),
									),
							),
						),
					}),
					props.usage.length > 0 && SettingsSection(h, {
						title: "Usage",
						card: "flush",
						children: h.view.style(s.meters).children(props.usage.map((u) =>
							Meter(h, {
								key: u.id,
								label: u.label,
								value: u.used,
								...(u.limit === null ? {} : { max: u.limit }),
								// as the browser's meter says it: "1,240 of 2,000 tasks this month"
								valueText: `${u.limit === null ? formatNumber(u.used, locale) : `${formatNumber(u.used, locale)} of ${formatNumber(u.limit, locale)}`} ${u.unit}${u.period === undefined ? "" : ` ${u.period}`}`,
								...(u.resets === undefined ? {} : { advice: u.resets }),
							}))),
					}),
					SettingsSection(h, {
						title: "Payment",
						card: "flush",
						children: h.view.children(
							row("card", "bag", props.card === null ? "No card on file" : `${props.card.brand} ending in ${props.card.last4}`,
								props.card === null ? "Add one before the trial ends to keep the plan." : `Expires ${props.card.expires}`,
								billingCan(props, "updateCard") && Button(h, { label: props.card === null ? "Add card" : "Update", size: "sm", onPress: BillingMessage.ClickedUpdateCard() }), true),
							row("email", "mail", props.billingEmail, "Invoices and receipts go here.",
								billingCan(props, "editEmail") && Button(h, { label: "Edit", size: "sm", onPress: BillingMessage.ClickedEditEmail() }), false),
						),
					}),
					SettingsSection(h, {
						title: "Invoices",
						card: "flush",
						children: props.invoices.length === 0
							? h.text.style(s.empty).children(props.firstInvoice === undefined ? "Invoices show here after each payment." : `The first invoice arrives on ${props.firstInvoice}.`)
							: h.view.children(props.invoices.map((invoice, i) => {
								const [label, tone] = statusBadge[invoice.status]
								return Pressable(h, { onPress: NativeMessage.PressedInvoice({ href: invoice.href }), props: { pressedStyle: s.pressed } })
									.key(invoice.id)
									.style({ ...s.row, ...(i === 0 ? {} : s.rule) })
									.prop("role", "link")
									.prop("accessibilityLabel", `${invoice.date}, ${invoice.number}, ${money(invoice.amount)}, ${label}`)
									.prop("accessibilityHint", "Opens the PDF")
									.children(
										h.view.style(s.text).children(
											h.text.style(s.main).prop("numberOfLines", 1).children(invoice.date),
											h.text.style(s.sub).prop("numberOfLines", 1).children(`${invoice.number} · ${invoice.description}`),
										),
										h.view.style(s.end).children(
											h.text.style(s.amount).children(money(invoice.amount)),
											Badge(h, { label, tone, size: "sm" }),
										),
									)
							})),
					}),
				),
			}),
			Sheet(h, {
				key: "cancel",
				open: model.cancelling,
				title: `Cancel ${plan.name}?`,
				description: `The plan ends on ${plan.renews}. Nothing changes before then.`,
				onOpenChange: (open) => (open ? undefined : BillingMessage.ClosedCancel()),
				children: [h.view.style(s.sheet).children(
					h.view.style(s.points).children(
						h.text.style(s.point).children(`Everyone keeps access until ${plan.renews}.`),
						h.text.style(s.point).children("After that, the workspace is read-only. Nothing is deleted for 90 days."),
						h.text.style(s.point).children("Restart any time from here."),
					),
					RadioGroup(h, { label: "Why are you cancelling? (optional)", value: model.reason, options: cancelReasons, onChange: (reason) => BillingMessage.PickedReason({ reason }) }),
					model.reason !== null && TextField(h, {
						label: model.reason === "features" ? "What’s missing?" : "Anything else? (optional)",
						value: model.note,
						multiline: true,
						onChange: (note) => BillingMessage.UpdatedNote({ note }),
					}),
				)],
				footer: h.view.style(s.actions).children(
					Button(h, { label: "Keep my plan", onPress: BillingMessage.ClosedCancel() }),
					Button(h, { label: `Cancel on ${plan.renews}`, tone: "danger", onPress: BillingMessage.ConfirmedCancel(), testID: "confirm-cancel" }),
				),
			}),
		)
	},
})
