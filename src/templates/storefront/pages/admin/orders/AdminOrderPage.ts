import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../../agent/Agent.ts"
import { Button } from "../../../../../Button.ts"
import { Checkbox } from "../../../../../Checkbox.ts"
import { Dialog } from "../../../../../Dialog.ts"
import { FormField, Input, Select, Textarea } from "../../../../../FormControls.ts"
import { QueryView } from "../../../../../QueryView.ts"
import { EmptyState } from "../../../../../States.ts"
import { SkeletonList } from "../../../../../Skeleton.ts"
import { Stepper } from "../../../../../Stepper.ts"
import { sx } from "../../../../../Sx.ts"
import { showToast, ToastProvider } from "../../../../../Toast.ts"
import { color, corner, font, space, stroke, weight, family } from "../../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../../../AppFrame.ts"
import { fulfillmentStatus, moment, paymentStatus, Pill } from "../../../components/Account.ts"
import { admin } from "../../../components/admin.ts"
import { ProductArt } from "../../../components/ProductArt.ts"
import { addressLines, count, countryOf, moneyExact, refundAmount, shippingRefunded, variantLabel } from "../../../domain/Shop.ts"
import { AccountTag, CatalogTag, type Order, OrdersTag, RefundRequest } from "../../../domain/Store.ts"
import { GetOrder } from "../../../queries/GetOrder.ts"
import { isMissing, ReloadStore } from "../../../queries/ReloadStore.ts"
import { ordersHref, SIDEBAR } from "../../../routes.ts"
import { Store, StoreLive } from "../../../services/Store.ts"
import { localeOf, localeSource } from "../../../../../Locale.ts"

// `/admin/orders/:id`: one order, for the person packing and answering. The status path on top says
// where it stands; Fulfill takes a carrier and a tracking number, then the order moves to In transit
// and Delivered. Refund picks units and shipping and shows what goes back before it goes; Cancel
// works until it ships. Notes and everything that happened sit in the timeline.

export const carriers = ["Parcelway", "Northline Post", "Swift Courier", "Local courier"]

export const AdminOrderPageMessage = UiSchema.TaggedEnum({
	ClickedFulfill: {},
	PickedCarrier: { carrier: Schema.String },
	UpdatedTracking: { number: Schema.String },
	ToggledNotify: { checked: Schema.Boolean },
	SubmittedFulfill: {},
	ClickedAdvance: {},
	ClickedRefund: {},
	PickedRefundQuantity: { variant: Schema.String, quantity: Schema.Number },
	ToggledRefundShipping: { checked: Schema.Boolean },
	ToggledRestock: { checked: Schema.Boolean },
	UpdatedRefundReason: { reason: Schema.String },
	SubmittedRefund: {},
	ClickedCancelOrder: {},
	ToggledCancelRestock: { checked: Schema.Boolean },
	ClickedConfirmCancel: {},
	RequestedCloseDialog: {},
	UpdatedNote: { text: Schema.String },
	SubmittedNote: {},
	SucceededOrderAction: { kind: Schema.String, text: Schema.String },
	FailedOrderAction: { reason: Schema.String },
	ClickedRetry: {},
})

const Change = Schema.Union([
	Schema.TaggedStruct("Fulfill", { carrier: Schema.String, number: Schema.String, notify: Schema.Boolean }),
	Schema.TaggedStruct("Advance", {}),
	Schema.TaggedStruct("Refund", { request: RefundRequest }),
	Schema.TaggedStruct("Cancel", { restock: Schema.Boolean }),
	Schema.TaggedStruct("Note", { text: Schema.String }),
])

export class ChangeOrder extends Command.Service<ChangeOrder>()("store/ChangeOrder", {
	args: { id: Schema.String, change: Change },
	success: AdminOrderPageMessage,
	mode: "queue",
	invalidates: () => [OrdersTag, AccountTag, CatalogTag],
}) {
	static readonly layer = this.toLayer(Store.useSync((store) => ({ id, change }) => {
		const run = change._tag === "Fulfill" ? store.fulfill(id, change)
			: change._tag === "Advance" ? store.advance(id)
			: change._tag === "Refund" ? store.refund(id, change.request)
			: change._tag === "Cancel" ? store.cancel(id, change.restock)
			: store.addNote(id, change.text)
		return run.pipe(Effect.match({
			onSuccess: (order) => AdminOrderPageMessage.SucceededOrderAction({ kind: change._tag, text: summary(change._tag, order) }),
			onFailure: ({ reason }) => AdminOrderPageMessage.FailedOrderAction({ reason }),
		}))
	}))
}

const summary = (kind: string, order: Order) =>
	kind === "Fulfill" ? `${order.number} fulfilled` : kind === "Advance" ? `${order.number} marked ${fulfillmentStatus(order.fulfillment).label.toLowerCase()}`
	: kind === "Refund" ? `Refunded ${order.number}` : kind === "Cancel" ? `${order.number} canceled` : "Note added"

const Dialogs = Schema.Union([
	Schema.TaggedStruct("Fulfill", { carrier: Schema.String, number: Schema.String, notify: Schema.Boolean }),
	Schema.TaggedStruct("Refund", { quantities: Schema.Record(Schema.String, Schema.Number), shipping: Schema.Boolean, restock: Schema.Boolean, reason: Schema.String }),
	Schema.TaggedStruct("Cancel", { restock: Schema.Boolean }),
])

const AdminOrderModel = Schema.Struct({
	dialog: Schema.NullOr(Dialogs),
	busy: Schema.Boolean,
	error: Schema.NullOr(Schema.String),
	note: Schema.String,
	/** counts notes posted, so the field starts empty after each */
	notes: Schema.Number,
})
type AdminOrderModel = typeof AdminOrderModel.Type

const AdminOrderProps = Schema.Struct({ id: Schema.String, now: Schema.String })

const OrderAgent = Agent.contract({
	component: "AdminOrderPage",
	message: AdminOrderPageMessage,
	id: (props: typeof AdminOrderProps.Type) => `storefront-admin-order:${props.id}`,
	label: (_model: AdminOrderModel, props) => `Order ${props.id}`,
	snapshot: { schema: Schema.Struct({ id: Schema.String }), from: (_model, props) => ({ id: props.id }) },
	actions: {
		ClickedFulfill: { description: "Open the fulfill dialog" },
		ClickedAdvance: { description: "Move a fulfilled order to in transit, or in transit to delivered" },
		ClickedRefund: { description: "Open the refund dialog" },
		SubmittedNote: { description: "Post the note typed in the timeline" },
	},
})

const styles = stylex.create({
	path: { padding: space.lg, borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, backgroundColor: color.panel },
	layout: { display: "grid", gridTemplateColumns: { default: "minmax(0, 1fr) 300px", "@container (max-width: 900px)": "minmax(0, 1fr)" }, gap: space.lg, alignItems: "start" },
	main: { display: "grid", gap: space.lg, minInlineSize: 0 },
	side: { display: "grid", gap: space.lg, minInlineSize: 0 },
	lines: { listStyle: "none", margin: 0, padding: 0, display: "grid" },
	line: { display: "grid", gridTemplateColumns: "40px minmax(0, 1fr) auto", gap: space.md, alignItems: "center", paddingBlock: space.md, borderBlockEndWidth: stroke.hairline, borderBlockEndStyle: "solid", borderBlockEndColor: color.line, fontSize: font.sm },
	lineInfo: { display: "grid", minInlineSize: 0 },
	lineTitle: { fontWeight: weight.medium, overflowWrap: "anywhere" },
	lineMeta: { color: color.muted, fontSize: font.xs },
	lineTotal: { textAlign: "end", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	refunded: { color: color.danger, fontSize: font.xs },
	struck: { textDecorationLine: "line-through", color: color.faint },
	actions: { display: "flex", gap: space.sm, flexWrap: "wrap", justifyContent: "flex-end" },
	tracking: { margin: 0, fontSize: font.sm, color: color.muted, overflowWrap: "anywhere" },
	mono: { fontFamily: family.mono, color: color.fg },
	sums: { display: "grid", gap: space.sm, margin: 0, fontSize: font.sm },
	sumRow: { display: "flex", justifyContent: "space-between", gap: space.md, color: color.muted },
	sumValue: { margin: 0, color: color.fg, fontVariantNumeric: "tabular-nums" },
	sumTotal: { fontWeight: weight.semibold, color: color.fg, paddingBlockStart: space.sm, borderBlockStartWidth: stroke.hairline, borderBlockStartStyle: "solid", borderBlockStartColor: color.line },
	timeline: { listStyle: "none", margin: 0, padding: 0, display: "grid" },
	event: { position: "relative", display: "grid", gridTemplateColumns: "16px minmax(0, 1fr)", gap: space.md, paddingBlockEnd: space.lg },
	dot: { inlineSize: 9, blockSize: 9, borderRadius: corner.pill, backgroundColor: color.lineStrong, marginBlockStart: 5, marginInlineStart: 3, boxShadow: `0 0 0 3px ${color.panel}` },
	dotStrong: { backgroundColor: color.fg },
	eventText: { margin: 0, fontSize: font.sm, overflowWrap: "anywhere" },
	eventMeta: { margin: 0, fontSize: font.xs, color: color.muted },
	noteForm: { display: "grid", gap: space.sm },
	noteFoot: { display: "flex", justifyContent: "flex-end" },
	text: { margin: 0, fontSize: font.sm, lineHeight: 1.55, color: color.muted, whiteSpace: "pre-line", overflowWrap: "anywhere" },
	strong: { color: color.fg, fontWeight: weight.medium },
	dialogBody: { display: "grid", gap: space.lg, paddingInline: space.xxl, paddingBlock: space.lg },
	refundRow: { display: "grid", gridTemplateColumns: "minmax(0, 1fr) 5.5rem", alignItems: "center", gap: space.md, fontSize: font.sm },
	preview: { display: "flex", justifyContent: "space-between", alignItems: "baseline", paddingBlockStart: space.md, borderBlockStartWidth: stroke.hairline, borderBlockStartStyle: "solid", borderBlockStartColor: color.line, fontWeight: weight.semibold, fontVariantNumeric: "tabular-nums" },
	error: { margin: 0, color: color.danger, fontSize: font.sm },
	loading: { display: "grid", gap: space.sm },
})

const flow = [
	{ id: "unfulfilled", title: "Unfulfilled" },
	{ id: "fulfilled", title: "Fulfilled" },
	{ id: "in_transit", title: "In transit" },
	{ id: "delivered", title: "Delivered" },
]

/** What's left to refund for each line. */
const refundable = (order: Order) => order.lines.filter((l) => l.quantity > l.refunded)

export const AdminOrderPageNoDeps = Html.component({
	name: "AdminOrderPage",
	props: AdminOrderProps,
	model: AdminOrderModel,
	message: AdminOrderPageMessage,
	reads: { locale: localeSource },
	queries: { order: { query: GetOrder, args: ({ props }) => ({ id: props.id }) } },
	restore: (model) => ({ ...model, dialog: null, busy: false }),
}).make({
	init: () => ({ dialog: null, busy: false, error: null, note: "", notes: 0 }),
	subscriptions: ($) => [OrderAgent($)],
	update: ($, message) => {
		const order = AsyncResult.isSuccess($.queries.order) ? $.queries.order.value : undefined
		const run = (change: typeof Change.Type) => $.evolve({ busy: true, error: null }).run(ChangeOrder.make({ id: $.props.id, change }).pipe(Command.afterRefetch("3 seconds")))
		const dialog = $.model.dialog
		return AdminOrderPageMessage.match(message, {
			ClickedFulfill: () => $.evolve({ dialog: { _tag: "Fulfill", carrier: carriers[0]!, number: "", notify: true }, error: null }),
			PickedCarrier: ({ carrier }) => $.evolve({ dialog: dialog?._tag === "Fulfill" ? { ...dialog, carrier } : dialog }),
			UpdatedTracking: ({ number }) => $.evolve({ dialog: dialog?._tag === "Fulfill" ? { ...dialog, number } : dialog, error: null }),
			ToggledNotify: ({ checked }) => $.evolve({ dialog: dialog?._tag === "Fulfill" ? { ...dialog, notify: checked } : dialog }),
			SubmittedFulfill: () => {
				if (dialog?._tag !== "Fulfill" || $.model.busy) return $.model
				if (dialog.number.trim() === "") return $.evolve({ error: "Enter the tracking number from the label." })
				return run({ _tag: "Fulfill", carrier: dialog.carrier, number: dialog.number.trim(), notify: dialog.notify })
			},
			ClickedAdvance: () => ($.model.busy ? $.model : run({ _tag: "Advance" })),
			ClickedRefund: () => order === undefined ? $.model
				: $.evolve({ dialog: { _tag: "Refund", quantities: Object.fromEntries(refundable(order).map((l) => [l.variant, l.quantity - l.refunded])), shipping: false, restock: order.fulfillment === "unfulfilled", reason: "" }, error: null }),
			PickedRefundQuantity: ({ variant, quantity }) => $.evolve({ dialog: dialog?._tag === "Refund" ? { ...dialog, quantities: { ...dialog.quantities, [variant]: quantity } } : dialog, error: null }),
			ToggledRefundShipping: ({ checked }) => $.evolve({ dialog: dialog?._tag === "Refund" ? { ...dialog, shipping: checked } : dialog, error: null }),
			ToggledRestock: ({ checked }) => $.evolve({ dialog: dialog?._tag === "Refund" ? { ...dialog, restock: checked } : dialog }),
			UpdatedRefundReason: ({ reason }) => $.evolve({ dialog: dialog?._tag === "Refund" ? { ...dialog, reason } : dialog }),
			SubmittedRefund: () => {
				if (dialog?._tag !== "Refund" || $.model.busy) return $.model
				const lines = Object.entries(dialog.quantities).filter(([, q]) => q > 0).map(([variant, quantity]) => ({ variant, quantity }))
				if (lines.length === 0 && !dialog.shipping) return $.evolve({ error: "Choose items or shipping to refund." })
				return run({ _tag: "Refund", request: { lines, shipping: dialog.shipping, restock: dialog.restock, reason: dialog.reason } })
			},
			ClickedCancelOrder: () => $.evolve({ dialog: { _tag: "Cancel", restock: true }, error: null }),
			ToggledCancelRestock: ({ checked }) => $.evolve({ dialog: dialog?._tag === "Cancel" ? { restock: checked, _tag: "Cancel" } : dialog }),
			ClickedConfirmCancel: () => (dialog?._tag !== "Cancel" || $.model.busy ? $.model : run({ _tag: "Cancel", restock: dialog.restock })),
			RequestedCloseDialog: () => ($.model.busy ? $.model : $.evolve({ dialog: null, error: null })),
			UpdatedNote: ({ text }) => $.evolve({ note: text }),
			SubmittedNote: () => ($.model.note.trim() === "" || $.model.busy ? $.model : run({ _tag: "Note", text: $.model.note })),
			SucceededOrderAction: ({ kind, text }) => {
				const step = $.evolve({ busy: false, dialog: null, error: null, ...(kind === "Note" ? { note: "", notes: $.model.notes + 1 } : {}) })
				return kind === "Note" ? step : step.send(ToastProvider, showToast({ id: `order:${kind}:${$.props.id}`, title: text, variant: "success" }))
			},
			FailedOrderAction: ({ reason }) => $.evolve({ busy: false, error: reason }),
			ClickedRetry: () => $.run(ReloadStore.make()),
		})
	},
	view: (h, model) => {
		const result = h.queries.order
		const title = AsyncResult.isSuccess(result) ? result.value.number : "Order"
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR,
				trail: [{ label: "Orders", href: ordersHref() }, { label: title }],
				...(AsyncResult.isSuccess(result) && result.value.fulfillment === "unfulfilled" ? { actions: Button(h, { size: "sm", emphasis: "ghost", tone: "danger" }).on("click", AdminOrderPageMessage.ClickedCancelOrder()).children("Cancel order") } : {}),
			}),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(admin.body)).children(isMissing(result)
				? EmptyState(h, { headingLevel: 2, title: "This order doesn’t exist", hint: "Check the number, or find it in the list.", actions: [h.a.attrs({ href: ordersHref() }).children("All orders")] })
				: QueryView(h, result, {
					label: "Loading the order",
					fill: true,
					loading: () => h.div.attrs(sx(styles.loading)).children(SkeletonList(h, { label: "Loading the order", shape: "text", count: 8 })),
					copy: { Unreachable: "Couldn’t load this order." },
					retry: AdminOrderPageMessage.ClickedRetry(),
					ready: (order) => OrderView(h, order, model),
				}))),
		)
	},
})

type H = Html.H<typeof AdminOrderPageMessage.Type>

const OrderView = (h: H, order: Order, model: AdminOrderModel) => {
	const f = fulfillmentStatus(order.fulfillment)
	const p = paymentStatus(order.payment)
	const rules = countryOf(order.address.country)
	const left = order.total - order.refunded
	const canRefund = left > 0 && order.fulfillment !== "canceled"
	const next = order.fulfillment === "fulfilled" ? "Mark in transit" : order.fulfillment === "in_transit" ? "Mark delivered" : null
	const sum = (label: string, value: string, strong = false) => h.div.key(label).attrs(sx(styles.sumRow, strong && styles.sumTotal)).children(h.dt.children(label), h.dd.attrs(sx(styles.sumValue)).children(value))
	return [
		order.fulfillment !== "canceled" && h.div.key("path").attrs(sx(styles.path)).children(Stepper(h, {
			steps: flow, label: "Fulfillment", current: order.fulfillment === "delivered" ? "__done" : order.fulfillment, completed: order.fulfillment === "delivered" ? flow.map((s) => s.id) : [],
		})),
		h.div.key("layout").attrs(sx(styles.layout)).children(
			h.div.attrs(sx(styles.main)).children(
				h.section.attrs({ "aria-labelledby": "items-title", ...sx(admin.card) }).children(
					h.div.attrs(sx(admin.cardHead)).children(h.h2.attrs({ id: "items-title", ...sx(admin.cardTitle) }).children("Items"), Pill(h, f.label, f.tone)),
					h.ul.attrs(sx(styles.lines)).children(order.lines.map((l) => h.li.key(l.variant).attrs(sx(styles.line)).children(
						h.span.attrs(sx(admin.thumb)).children(ProductArt(h, { kind: l.kind, color: l.color })),
						h.span.attrs(sx(styles.lineInfo)).children(
							h.span.attrs(sx(styles.lineTitle)).children(l.title),
							h.span.attrs(sx(styles.lineMeta)).children([variantLabel(l), l.sku, `${moneyExact(l.price, localeOf(h, undefined) ?? "en-US")} × ${l.quantity}`].filter(Boolean).join(" · ")),
							l.refunded > 0 && h.span.attrs(sx(styles.refunded)).children(`${l.refunded} refunded`),
						),
						h.span.attrs(sx(styles.lineTotal, l.refunded === l.quantity && styles.struck)).children(moneyExact(l.price * l.quantity, localeOf(h, undefined) ?? "en-US")),
					))),
					order.tracking !== null && h.p.attrs(sx(styles.tracking)).children(`${order.tracking.carrier} · `, h.span.attrs(sx(styles.mono)).children(order.tracking.number)),
					h.div.attrs(sx(styles.actions)).children(
						order.fulfillment === "unfulfilled" && Button(h, { tone: "primary" }).attrs({ "data-fulfill": "" }).on("click", AdminOrderPageMessage.ClickedFulfill()).children("Fulfill items"),
						next !== null && Button(h, {}).attrs({ "aria-disabled": model.busy ? "true" : undefined }).on("click", AdminOrderPageMessage.ClickedAdvance()).children(next),
					),
				),
				h.section.attrs({ "aria-labelledby": "payment-title", ...sx(admin.card) }).children(
					h.div.attrs(sx(admin.cardHead)).children(h.h2.attrs({ id: "payment-title", ...sx(admin.cardTitle) }).children("Payment"), Pill(h, p.label, p.tone)),
					h.dl.attrs(sx(styles.sums)).children(
						sum(`Subtotal · ${count(order.lines.reduce((n, l) => n + l.quantity, 0), "item", "items", localeOf(h, undefined) ?? "en-US")}`, moneyExact(order.subtotal, localeOf(h, undefined) ?? "en-US")),
						order.discount > 0 && sum(`Discount${order.discountCode === null ? "" : ` (${order.discountCode})`}`, `−${moneyExact(order.discount, localeOf(h, undefined) ?? "en-US")}`),
						sum(`Shipping · ${order.delivery.label}`, moneyExact(order.shipping, localeOf(h, undefined) ?? "en-US")),
						sum(rules.taxIncluded ? "Tax (included)" : "Tax", moneyExact(order.tax, localeOf(h, undefined) ?? "en-US")),
						sum("Total", moneyExact(order.total, localeOf(h, undefined) ?? "en-US"), true),
						order.refunded > 0 && sum("Refunded", `−${moneyExact(order.refunded, localeOf(h, undefined) ?? "en-US")}`),
						order.refunded > 0 && sum("Net", moneyExact(left, localeOf(h, undefined) ?? "en-US"), true),
					),
					canRefund && h.div.attrs(sx(styles.actions)).children(Button(h, {}).attrs({ "data-refund": "" }).on("click", AdminOrderPageMessage.ClickedRefund()).children("Refund")),
				),
				h.section.attrs({ "aria-labelledby": "timeline-title", ...sx(admin.card) }).children(
					h.h2.attrs({ id: "timeline-title", ...sx(admin.cardTitle) }).children("Timeline"),
					h.form.key(`note:${model.notes}`).attrs({ "aria-label": "Add a note", ...sx(styles.noteForm) }).on("submit", AdminOrderPageMessage.SubmittedNote(), { preventDefault: true }).children(
						Textarea(h).attrs({ "aria-label": "Note", placeholder: "Leave a note for the team…", rows: "2" }).value(model.note)
							.on("input", ({ value }) => AdminOrderPageMessage.UpdatedNote({ text: value }))
							.on("keydown", ({ key, meta, ctrl }) => (key === "Enter" && (meta || ctrl) ? AdminOrderPageMessage.SubmittedNote() : undefined)),
						h.div.attrs(sx(styles.noteFoot)).children(Button(h, { size: "sm", type: "submit" }).attrs({ "aria-disabled": model.note.trim() === "" ? "true" : undefined }).children("Post note")),
					),
					h.ol.attrs({ "aria-label": `History of ${order.number}`, ...sx(styles.timeline) }).children(order.events.map((e) => h.li.key(e.id).attrs(sx(styles.event)).children(
						h.span.attrs({ "aria-hidden": "true", ...sx(styles.dot, e.kind !== "note" && styles.dotStrong) }),
						h.div.children(
							h.p.attrs(sx(styles.eventText)).children(e.text),
							h.p.attrs(sx(styles.eventMeta)).children([moment(e.at, localeOf(h, undefined) ?? "en-US"), e.by].filter(Boolean).join(" · ")),
						),
					))),
				),
			),
			h.aside.attrs(sx(styles.side)).children(
				h.section.attrs({ "aria-labelledby": "customer-title", ...sx(admin.card) }).children(
					h.h2.attrs({ id: "customer-title", ...sx(admin.cardTitle) }).children("Customer"),
					h.p.attrs(sx(styles.text)).children(h.span.attrs(sx(styles.strong)).children(order.address.name), `\n${order.email}${order.address.phone === "" ? "" : `\n${order.address.phone}`}`),
				),
				h.section.attrs({ "aria-labelledby": "ship-title", ...sx(admin.card) }).children(
					h.h2.attrs({ id: "ship-title", ...sx(admin.cardTitle) }).children("Ship to"),
					h.p.attrs(sx(styles.text)).children(addressLines(order.address).join("\n")),
					h.p.attrs(sx(styles.text)).children(`${order.delivery.label}, ${order.delivery.days[0]}–${order.delivery.days[1]} business days`),
				),
			),
		),
		OrderDialogs(h, order, model),
	]
}

const OrderDialogs = (h: H, order: Order, model: AdminOrderModel) => {
	const d = model.dialog
	const close = AdminOrderPageMessage.RequestedCloseDialog()
	const error = model.error !== null && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(model.error)
	if (d?._tag === "Fulfill") {
		return Dialog(h, { key: "fulfill", open: true, onOpenChange: () => close, title: `Fulfill ${order.number}`, description: `${order.lines.reduce((n, l) => n + l.quantity - l.refunded, 0)} items to ${order.address.name}, ${order.address.city}`, onSubmit: AdminOrderPageMessage.SubmittedFulfill(), children: [h.div.attrs(sx(styles.dialogBody)).children(
				FormField(h, { id: "fulfill-carrier", label: "Carrier" }, (attrs) => Select(h).attrs(attrs).value(d.carrier).on("change", ({ value }) => AdminOrderPageMessage.PickedCarrier({ carrier: value }))
					.children(carriers.map((c) => h.option.key(c).attrs({ value: c }).children(c)))),
				FormField(h, { id: "fulfill-number", label: "Tracking number", required: true, ...(model.error === null ? {} : { error: model.error }) }, (attrs) =>
					Input(h, { invalid: model.error !== null }).attrs({ ...attrs, autocomplete: "off", spellcheck: "false", placeholder: "1Z 999 AA1 01 2345 6784" }).value(d.number)
						.on("input", ({ value }) => AdminOrderPageMessage.UpdatedTracking({ number: value }))),
				Checkbox(h, { key: "notify", checked: d.notify, label: "Email the customer the tracking link", onToggle: (checked) => AdminOrderPageMessage.ToggledNotify({ checked }) }),
			)], footer: [Button(h, {}).on("click", close).children("Cancel"), Button(h, { tone: "primary", type: "submit" }).attrs({ "aria-disabled": model.busy ? "true" : undefined }).children(model.busy ? "Fulfilling…" : "Fulfill")] })
	}
	if (d?._tag === "Refund") {
		const lines = Object.entries(d.quantities).map(([variant, quantity]) => ({ variant, quantity }))
		const amount = refundAmount(order, lines, d.shipping)
		const over = amount > order.total - order.refunded
		return Dialog(h, { key: "refund", open: true, onOpenChange: () => close, title: `Refund ${order.number}`, description: `${moneyExact(order.total - order.refunded, localeOf(h, undefined) ?? "en-US")} can still be refunded.`, onSubmit: AdminOrderPageMessage.SubmittedRefund(), children: [h.div.attrs(sx(styles.dialogBody)).children(
				refundable(order).map((l) => h.div.key(l.variant).attrs(sx(styles.refundRow)).children(
					h.label.attrs({ for: `refund-${l.variant}` }).children([l.title, variantLabel(l)].filter(Boolean).join(", "), h.span.attrs(sx(styles.lineMeta)).children(` · ${moneyExact(l.price, localeOf(h, undefined) ?? "en-US")} each`)),
					Select(h).attrs({ id: `refund-${l.variant}` }).value(String(d.quantities[l.variant] ?? 0))
						.on("change", ({ value }) => AdminOrderPageMessage.PickedRefundQuantity({ variant: l.variant, quantity: Number(value) }))
						.children(Array.from({ length: l.quantity - l.refunded + 1 }, (_, n) => h.option.key(String(n)).attrs({ value: String(n) }).children(`${n} of ${l.quantity - l.refunded}`))),
				)),
				!shippingRefunded(order) && order.shipping > 0 && Checkbox(h, { key: "shipping", checked: d.shipping, label: `Refund shipping (${moneyExact(order.shipping, localeOf(h, undefined) ?? "en-US")})`, onToggle: (checked) => AdminOrderPageMessage.ToggledRefundShipping({ checked }) }),
				Checkbox(h, { key: "restock", checked: d.restock, label: "Put the items back in stock", onToggle: (checked) => AdminOrderPageMessage.ToggledRestock({ checked }) }),
				FormField(h, { id: "refund-reason", label: "Reason", optional: true, description: "Only your team sees it." }, (attrs) =>
					Input(h).attrs({ ...attrs, autocomplete: "off", placeholder: "Damaged in transit" }).value(d.reason).on("input", ({ value }) => AdminOrderPageMessage.UpdatedRefundReason({ reason: value }))),
				h.div.attrs({ "aria-live": "polite", ...sx(styles.preview) }).children(h.span.children("Refund"), h.span.children(moneyExact(Math.min(amount, order.total - order.refunded), localeOf(h, undefined) ?? "en-US"))),
				over && h.p.attrs(sx(styles.error)).children("That’s more than what’s left; the refund is capped."),
				error,
			)], footer: [Button(h, {}).on("click", close).children("Cancel"), Button(h, { tone: "primary", type: "submit" }).attrs({ "aria-disabled": model.busy || amount <= 0 ? "true" : undefined }).children(model.busy ? "Refunding…" : `Refund ${moneyExact(Math.min(amount, order.total - order.refunded), localeOf(h, undefined) ?? "en-US")}`)] })
	}
	if (d?._tag === "Cancel") {
		return Dialog(h, { key: "cancel", open: true, alert: true, size: "sm", title: `Cancel ${order.number}?`, description: order.payment === "authorized" ? "The payment hold is released and the customer is emailed." : `${moneyExact(order.total, localeOf(h, undefined) ?? "en-US")} is refunded and the customer is emailed.`, onOpenChange: () => close, children: [
			h.div.attrs(sx(styles.dialogBody)).children(Checkbox(h, { key: "cancel-restock", checked: d.restock, label: "Put the items back in stock", onToggle: (checked) => AdminOrderPageMessage.ToggledCancelRestock({ checked }) }), error),
		], footer: [Button(h, {}).on("click", close).children("Keep order"), Button(h, { tone: "danger" }).on("click", AdminOrderPageMessage.ClickedConfirmCancel()).children(model.busy ? "Canceling…" : "Cancel order")] })
	}
	return null
}

export const AdminOrderPage = AdminOrderPageNoDeps.pipe(Component.provide(Layer.mergeAll(GetOrder.layer, ChangeOrder.layer).pipe(Layer.provide(StoreLive))))
