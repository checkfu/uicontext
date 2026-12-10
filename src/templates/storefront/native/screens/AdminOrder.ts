import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { formatTime } from "../../../../domain/Time.ts"
import { Badge } from "../../../../native/Badge.ts"
import { Button } from "../../../../native/Button.ts"
import { Checkbox } from "../../../../native/Checkbox.ts"
import { NumberInput } from "../../../../native/NumberInput.ts"
import { Combobox } from "../../../../native/Picker.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { Stepper } from "../../../../native/Stepper.ts"
import { TextField } from "../../../../native/TextField.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { carriers, changeSummary, fulfillmentFlow, fulfillmentStatus, nextStep, type OrderChange, paymentStatus, refundable } from "../../domain/Orders.ts"
import { addressLines, count, moneyExact, refundAmount, shippingRefunded, variantLabel } from "../../domain/Shop.ts"
import type { Order } from "../../domain/Store.ts"
import { GetOrder } from "../../queries/GetOrder.ts"
import { ReloadStore } from "../../queries/ReloadStore.ts"
import { ChangeOrder } from "../../writes.ts"
import { Tile } from "./Bits.ts"

// One order for the merchant on a phone: where it stands, what's in it, what was paid, and who it
// goes to. Fulfill takes a carrier and a tracking number, then the order moves to In transit and
// Delivered; Refund picks units and shipping and says what goes back; Cancel works until it ships.
// Notes and everything that happened sit in the timeline, as the browser's.

const AdminOrderMessage = UiSchema.TaggedEnum({
	PressedFulfill: {},
	PickedCarrier: { carrier: Schema.String },
	TypedTracking: { number: Schema.String },
	ToggledNotify: { checked: Schema.Boolean },
	PressedConfirmFulfill: {},
	PressedAdvance: {},
	PressedRefund: {},
	PickedRefundQuantity: { variant: Schema.String, quantity: Schema.Number },
	ToggledRefundShipping: { checked: Schema.Boolean },
	ToggledRestock: { checked: Schema.Boolean },
	TypedReason: { reason: Schema.String },
	PressedConfirmRefund: {},
	PressedCancelOrder: {},
	PressedConfirmCancel: {},
	ClosedSheet: {},
	TypedNote: { text: Schema.String },
	PressedPostNote: {},
	Changed: { kind: Schema.String, text: Schema.String },
	Refused: { reason: Schema.String },
	PressedRetry: {},
})

const Sheets = Schema.Union([
	Schema.TaggedStruct("Fulfill", { carrier: Schema.String, number: Schema.String, notify: Schema.Boolean }),
	Schema.TaggedStruct("Refund", { quantities: Schema.Record(Schema.String, Schema.Number), shipping: Schema.Boolean, restock: Schema.Boolean, reason: Schema.String }),
	Schema.TaggedStruct("Cancel", { restock: Schema.Boolean }),
])

const noGlyph = { _tag: "Text", text: "" } as const
const carrierOptions = carriers.map((c) => ({ value: c, label: c, glyph: noGlyph }))

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { padding: t.space.xl, gap: t.space.lg, paddingBottom: t.space.xxl * 2, width: "100%", maxWidth: t.density.prose, alignSelf: "center" },
	head: { gap: t.space.xs },
	title: { ...t.type.pageTitle, color: t.color.fg, fontVariant: ["tabular-nums"] },
	meta: { ...t.type.meta, color: t.color.muted },
	card: { gap: t.space.md, padding: t.space.lg, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	cardHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: t.space.sm },
	cardTitle: { ...t.type.cardTitle, color: t.color.fg },
	line: { flexDirection: "row", gap: t.space.md, alignItems: "center" },
	lineText: { flex: 1, minWidth: 0, gap: t.space.xxs },
	body: { ...t.type.body, color: t.color.fg },
	refunded: { ...t.type.meta, color: t.color.danger },
	struck: { textDecorationLine: "line-through", color: t.color.faint },
	value: { ...t.type.body, color: t.color.fg, fontVariant: ["tabular-nums"] },
	sum: { flexDirection: "row", justifyContent: "space-between", gap: t.space.md },
	label: { ...t.type.body, color: t.color.muted, flexShrink: 1 },
	strong: { fontWeight: t.weight.semibold, color: t.color.fg },
	actions: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
	mono: { ...t.type.code, color: t.color.fg },
	event: { gap: t.space.xxs, paddingVertical: t.space.xs },
	sheet: { gap: t.space.lg },
	field: { gap: t.space.xs },
	fieldLabel: { ...t.type.control, color: t.color.fg },
	control: { minHeight: t.density.control, justifyContent: "center", borderWidth: t.stroke.control, borderColor: t.color.controlLine, borderRadius: t.corner.control, backgroundColor: t.color.panel },
	error: { ...t.type.meta, color: t.color.danger },
	preview: { flexDirection: "row", justifyContent: "space-between", paddingTop: t.space.sm, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	footer: { flexDirection: "row", justifyContent: "flex-end", gap: t.space.sm },
} as const))

const at = (iso: string) => formatTime(iso, {}, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })

export const AdminOrderScreen = Native.component({
	name: "AdminOrderScreen",
	props: Schema.Struct({ id: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({ sheet: Schema.NullOr(Sheets), busy: Schema.Boolean, error: Schema.NullOr(Schema.String), note: Schema.String }),
	message: AdminOrderMessage,
	reads: { theme: themeSource },
	queries: { order: { query: GetOrder, args: ({ props }) => ({ id: props.id }) } },
}).make({
	init: () => ({ sheet: null, busy: false, error: null, note: "" }),
	update: ($, message) => {
		const order = AsyncResult.isSuccess($.queries.order) ? $.queries.order.value : undefined
		const sheet = $.model.sheet
		const run = (change: OrderChange) => $.evolve({ busy: true, error: null }).run(ChangeOrder.make({ id: $.props.id, change }).pipe(Command.match({
			onSuccess: (o) => AdminOrderMessage.Changed({ kind: change._tag, text: changeSummary(change._tag, o) }),
			onFailure: ({ reason }) => AdminOrderMessage.Refused({ reason }),
		})))
		return AdminOrderMessage.match(message, {
			PressedFulfill: () => $.evolve({ sheet: { _tag: "Fulfill", carrier: carriers[0]!, number: "", notify: true }, error: null }),
			PickedCarrier: ({ carrier }) => $.evolve({ sheet: sheet?._tag === "Fulfill" ? { ...sheet, carrier } : sheet }),
			TypedTracking: ({ number }) => $.evolve({ sheet: sheet?._tag === "Fulfill" ? { ...sheet, number } : sheet, error: null }),
			ToggledNotify: ({ checked }) => $.evolve({ sheet: sheet?._tag === "Fulfill" ? { ...sheet, notify: checked } : sheet }),
			PressedConfirmFulfill: () => {
				if (sheet?._tag !== "Fulfill" || $.model.busy) return $.model
				if (sheet.number.trim() === "") return $.evolve({ error: "Enter the tracking number from the label." })
				return run({ _tag: "Fulfill", carrier: sheet.carrier, number: sheet.number.trim(), notify: sheet.notify })
			},
			PressedAdvance: () => ($.model.busy ? $.model : run({ _tag: "Advance" })),
			PressedRefund: () => order === undefined ? $.model
				: $.evolve({ sheet: { _tag: "Refund", quantities: Object.fromEntries(refundable(order).map((l) => [l.variant, l.quantity - l.refunded])), shipping: false, restock: order.fulfillment === "unfulfilled", reason: "" }, error: null }),
			PickedRefundQuantity: ({ variant, quantity }) => $.evolve({ sheet: sheet?._tag === "Refund" ? { ...sheet, quantities: { ...sheet.quantities, [variant]: quantity } } : sheet, error: null }),
			ToggledRefundShipping: ({ checked }) => $.evolve({ sheet: sheet?._tag === "Refund" ? { ...sheet, shipping: checked } : sheet, error: null }),
			ToggledRestock: ({ checked }) => $.evolve({ sheet: sheet?._tag === "Refund" || sheet?._tag === "Cancel" ? { ...sheet, restock: checked } : sheet }),
			TypedReason: ({ reason }) => $.evolve({ sheet: sheet?._tag === "Refund" ? { ...sheet, reason } : sheet }),
			PressedConfirmRefund: () => {
				if (sheet?._tag !== "Refund" || $.model.busy) return $.model
				const lines = Object.entries(sheet.quantities).filter(([, q]) => q > 0).map(([variant, quantity]) => ({ variant, quantity }))
				if (lines.length === 0 && !sheet.shipping) return $.evolve({ error: "Choose items or shipping to refund." })
				return run({ _tag: "Refund", request: { lines, shipping: sheet.shipping, restock: sheet.restock, reason: sheet.reason } })
			},
			PressedCancelOrder: () => $.evolve({ sheet: { _tag: "Cancel", restock: true }, error: null }),
			PressedConfirmCancel: () => (sheet?._tag !== "Cancel" || $.model.busy ? $.model : run({ _tag: "Cancel", restock: sheet.restock })),
			ClosedSheet: () => ($.model.busy ? $.model : $.evolve({ sheet: null, error: null })),
			TypedNote: ({ text }) => $.evolve({ note: text }),
			PressedPostNote: () => ($.model.note.trim() === "" || $.model.busy ? $.model : run({ _tag: "Note", text: $.model.note.trim() })),
			Changed: ({ kind, text }) => {
				const step = $.evolve({ busy: false, sheet: null, error: null, ...(kind === "Note" ? { note: "" } : {}) })
				return kind === "Note" ? step : step.send(ToastProvider, showToast({ id: `order:${kind}:${$.props.id}`, title: text, variant: "success" }))
			},
			Refused: ({ reason }) => $.evolve({ busy: false, error: reason }),
			PressedRetry: () => $.run(ReloadStore.make()),
		})
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const result = h.queries.order
		if (!AsyncResult.isSuccess(result)) {
			return h.view.style(s.screen).children(QueryView(h, result, {
				label: "Loading the order",
				fill: true,
				retry: AdminOrderMessage.PressedRetry(),
				copy: { StoreNotFound: { sentence: "This order doesn't exist.", nextStep: "Check the number, or find it in the list." } },
				ready: () => null,
			}))
		}
		const order = result.value
		const f = fulfillmentStatus(order.fulfillment)
		const p = paymentStatus(order.payment)
		const left = order.total - order.refunded
		const next = nextStep(order)
		const sum = (label: string, value: string, strong = false) =>
			h.view.key(label).style(s.sum).prop("accessible", true).prop("accessibilityLabel", `${label}, ${value}`).children(
				h.text.style({ ...s.label, ...(strong ? s.strong : {}) }).children(label),
				h.text.style({ ...s.value, ...(strong ? s.strong : {}) }).children(value),
			)
		const card = (title: string, badge: { readonly label: string; readonly tone: "neutral" | "info" | "success" | "warning" | "danger" } | null, ...children: ReadonlyArray<Native.NoTextInput<typeof AdminOrderMessage.Type, never>>) =>
			h.view.key(title).style(s.card).children(
				h.view.style(s.cardHead).children(h.text.style(s.cardTitle).prop("role", "heading").children(title), badge !== null && Badge(h, { label: badge.label, tone: badge.tone, size: "sm" })),
				...children,
			)

		return h.view.style(s.screen).children(
			h.scroll.style(s.screen).contentContainerStyle(s.content).keyboardShouldPersistTaps("handled").prop("testID", `admin-order-screen-${order.id}`).pipe(pageScroll(h, h.props.page)).children(
				h.view.style(s.head).children(
					h.text.style(s.title).prop("role", "heading").children(order.number),
					h.text.style(s.meta).children(`${at(order.placedAt)} · ${order.address.name}`),
				),
				order.fulfillment !== "canceled" && h.view.key("path").style(s.card).children(Stepper(h, {
					steps: fulfillmentFlow,
					label: "Fulfillment",
					current: order.fulfillment === "delivered" ? "__done" : order.fulfillment,
					completed: order.fulfillment === "delivered" ? fulfillmentFlow.map((x) => x.id) : [],
				})),
				card("Items", f,
					...order.lines.map((l) => h.view.key(l.variant).style(s.line).children(
						Tile(h, theme, l, 44),
						h.view.style(s.lineText).children(
							h.text.style(s.body).children(l.title),
							h.text.style(s.meta).children([variantLabel(l), l.sku, `${moneyExact(l.price)} × ${l.quantity}`].filter(Boolean).join(" · ")),
							l.refunded > 0 && h.text.style(s.refunded).children(`${l.refunded} refunded`),
						),
						h.text.style({ ...s.value, ...(l.refunded === l.quantity ? s.struck : {}) }).children(moneyExact(l.price * l.quantity)),
					)),
					order.tracking !== null && h.text.style(s.meta).children(`${order.tracking.carrier} · `, h.text.style(s.mono).children(order.tracking.number)),
					(order.fulfillment === "unfulfilled" || next !== null) && h.view.style(s.actions).children(
						order.fulfillment === "unfulfilled" && Button(h, { label: "Fulfill items", tone: "primary", onPress: AdminOrderMessage.PressedFulfill(), testID: "order-fulfill" }),
						next !== null && Button(h, { label: next, busy: model.busy && model.sheet === null, onPress: AdminOrderMessage.PressedAdvance(), testID: "order-advance" }),
					),
				),
				card("Payment", p,
					sum(`Subtotal · ${count(order.lines.reduce((n, l) => n + l.quantity, 0), "item", "items")}`, moneyExact(order.subtotal)),
					order.discount > 0 && sum(`Discount${order.discountCode === null ? "" : ` (${order.discountCode})`}`, `−${moneyExact(order.discount)}`),
					sum(`Shipping · ${order.delivery.label}`, moneyExact(order.shipping)),
					sum("Tax", moneyExact(order.tax)),
					sum("Total", moneyExact(order.total), true),
					order.refunded > 0 && sum("Refunded", `−${moneyExact(order.refunded)}`),
					order.refunded > 0 && sum("Net", moneyExact(left), true),
					left > 0 && order.fulfillment !== "canceled" && h.view.style(s.actions).children(Button(h, { label: "Refund", onPress: AdminOrderMessage.PressedRefund(), testID: "order-refund" })),
				),
				card("Customer", null,
					h.text.style(s.body).children(`${order.address.name}\n${order.email}${order.address.phone === "" ? "" : `\n${order.address.phone}`}`),
				),
				card("Ship to", null,
					h.text.style(s.body).children(addressLines(order.address).join("\n")),
					h.text.style(s.meta).children(`${order.delivery.label}, ${order.delivery.days[0]}–${order.delivery.days[1]} business days`),
				),
				card("Timeline", null,
					TextField(h, { key: "note", label: "Note", value: model.note, placeholder: "Leave a note for the team…", multiline: true, onChange: (text) => AdminOrderMessage.TypedNote({ text }), testID: "order-note" }),
					h.view.style(s.actions).children(Button(h, { label: "Post note", size: "sm", disabled: model.note.trim() === "", onPress: AdminOrderMessage.PressedPostNote() })),
					...order.events.map((e, i) => h.view.key(e.id).style(s.event).children(
						h.text.style(s.body).children(e.text),
						h.text.style(s.meta).children([at(e.at), e.by].filter(Boolean).join(" · ")),
						i < order.events.length - 1 && RowSeparator(h, { inset: 0 }),
					)),
				),
				order.fulfillment === "unfulfilled" && Button(h, { label: "Cancel order", tone: "danger", emphasis: "ghost", onPress: AdminOrderMessage.PressedCancelOrder(), testID: "order-cancel" }),
			),
			OrderSheet(h, order, model),
		)
	},
})

type H = Native.H<typeof AdminOrderMessage.Type>
type Model = { readonly sheet: typeof Sheets.Type | null; readonly busy: boolean; readonly error: string | null }

const OrderSheet = (h: H, order: Order, model: Model) => {
	const s = styles(themeOf(h))
	const d = model.sheet
	const close = (open: boolean) => (open ? undefined : AdminOrderMessage.ClosedSheet())
	const error = model.error !== null && h.text.style(s.error).prop("role", "alert").children(model.error)
	const footer = (cancel: string, confirm: string, busyLabel: string, onConfirm: typeof AdminOrderMessage.Type, tone: "primary" | "danger" = "primary", disabled = false) =>
		h.view.style(s.footer).children(
			Button(h, { label: cancel, disabled: model.busy, onPress: AdminOrderMessage.ClosedSheet() }),
			Button(h, { label: confirm, tone, busy: model.busy, busyLabel, disabled, onPress: onConfirm, testID: "sheet-confirm" }),
		)
	const left = order.total - order.refunded
	if (d?._tag === "Fulfill") {
		return Sheet(h, {
			key: "fulfill", open: true, title: `Fulfill ${order.number}`,
			description: `${count(order.lines.reduce((n, l) => n + l.quantity - l.refunded, 0), "item", "items")} to ${order.address.name}, ${order.address.city}`,
			onOpenChange: close,
			children: h.view.style(s.sheet).children(
				h.view.style(s.field).children(
					h.text.style(s.fieldLabel).prop("importantForAccessibility", "no").children("Carrier"),
					h.view.style(s.control).children(Combobox(h, { key: "carrier", props: { name: "Carrier", options: carrierOptions, selected: d.carrier, empty: { value: "", label: "Choose a carrier", glyph: noGlyph } }, onEmit: { RequestedChange: ({ value }) => AdminOrderMessage.PickedCarrier({ carrier: value }) } })),
				),
				TextField(h, { key: "tracking", label: "Tracking number", required: true, value: d.number, placeholder: "1Z 999 AA1 01 2345 6784", autoCapitalize: "characters", onChange: (number) => AdminOrderMessage.TypedTracking({ number }), ...(model.error === null ? {} : { error: model.error }), testID: "tracking-number" }),
				Checkbox(h, { checked: d.notify, label: "Email the customer the tracking link", onToggle: (checked) => AdminOrderMessage.ToggledNotify({ checked }) }),
			),
			footer: footer("Cancel", "Fulfill", "Fulfilling…", AdminOrderMessage.PressedConfirmFulfill()),
		})
	}
	if (d?._tag === "Refund") {
		const lines = Object.entries(d.quantities).map(([variant, quantity]) => ({ variant, quantity }))
		const amount = Math.min(refundAmount(order, lines, d.shipping), left)
		return Sheet(h, {
			key: "refund", open: true, title: `Refund ${order.number}`, description: `${moneyExact(left)} can still be refunded.`,
			onOpenChange: close,
			children: h.view.style(s.sheet).children(
				...refundable(order).map((l) => NumberInput(h, {
					key: `refund-${l.variant}`,
					label: [l.title, variantLabel(l)].filter(Boolean).join(", "),
					description: `${moneyExact(l.price)} each, ${l.quantity - l.refunded} left`,
					value: d.quantities[l.variant] ?? 0,
					min: 0,
					max: l.quantity - l.refunded,
					buttons: true,
					onChange: (n) => AdminOrderMessage.PickedRefundQuantity({ variant: l.variant, quantity: n ?? 0 }),
					testID: `refund-${l.variant}`,
				})),
				!shippingRefunded(order) && order.shipping > 0 && Checkbox(h, { checked: d.shipping, label: `Refund shipping (${moneyExact(order.shipping)})`, onToggle: (checked) => AdminOrderMessage.ToggledRefundShipping({ checked }) }),
				Checkbox(h, { checked: d.restock, label: "Put the items back in stock", onToggle: (checked) => AdminOrderMessage.ToggledRestock({ checked }) }),
				TextField(h, { key: "reason", label: "Reason", optional: true, description: "Only your team sees it.", value: d.reason, placeholder: "Damaged in transit", onChange: (reason) => AdminOrderMessage.TypedReason({ reason }) }),
				h.view.style(s.preview).prop("accessible", true).prop("accessibilityLiveRegion", "polite").prop("accessibilityLabel", `Refund ${moneyExact(amount)}`).children(
					h.text.style(s.body).children("Refund"),
					h.text.style({ ...s.value, ...s.strong }).children(moneyExact(amount)),
				),
				error,
			),
			footer: footer("Cancel", `Refund ${moneyExact(amount)}`, "Refunding…", AdminOrderMessage.PressedConfirmRefund(), "primary", amount <= 0),
		})
	}
	if (d?._tag === "Cancel") {
		return Sheet(h, {
			key: "cancel", open: true, title: `Cancel ${order.number}?`,
			description: order.payment === "authorized" ? "The payment hold is released and the customer is emailed." : `${moneyExact(order.total)} is refunded and the customer is emailed.`,
			onOpenChange: close,
			children: h.view.style(s.sheet).children(
				Checkbox(h, { checked: d.restock, label: "Put the items back in stock", onToggle: (checked) => AdminOrderMessage.ToggledRestock({ checked }) }),
				error,
			),
			footer: footer("Keep order", "Cancel order", "Canceling…", AdminOrderMessage.PressedConfirmCancel(), "danger"),
		})
	}
	return null
}
