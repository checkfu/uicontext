import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../../Button.ts"
import { FormField, Select } from "../../../../FormControls.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { Skeleton, SkeletonGroup } from "../../../../Skeleton.ts"
import { Stepper } from "../../../../Stepper.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, font, space, stroke } from "../../../../tokens.stylex.ts"
import { AccountFrame, day, moment, Pill, shopperStatus } from "../../components/Account.ts"
import { BagLines, Summary } from "../../components/Bag.ts"
import { addressLines, arrival, countryOf, returnable, variantLabel, localDay } from "../../domain/Shop.ts"
import { AccountTag, type Order, OrdersTag, ReturnReason, type ReturnRequest, returnReasons } from "../../domain/Store.ts"
import { GetMyOrder } from "../../queries/GetMyOrder.ts"
import { ListReturns } from "../../queries/ListReturns.ts"
import { isMissing, ReloadStore } from "../../queries/ReloadStore.ts"
import { href, StoreRoute } from "../../routes.ts"
import { Store, StoreLive } from "../../services/Store.ts"
import { timeZone } from "../../../shared/clock.ts"
import { localeSource } from "../../../../Locale.ts"

// `/account/orders/:id`: one order. Tracking reads as steps with the time each happened and what's
// next; the carrier and number sit under it. A delivered order can start a return here: pick what
// goes back and why, and the label follows by email.

export const AccountOrderPageMessage = UiSchema.TaggedEnum({
	ClickedRetry: {},
	ClickedStartReturn: {},
	ClickedCancelReturn: {},
	PickedReturnQuantity: { variant: Schema.String, quantity: Schema.Number },
	PickedReturnReason: { reason: Schema.String },
	SubmittedReturn: {},
	SucceededReturn: {},
	FailedReturn: { reason: Schema.String },
})

export class RequestReturn extends Command.Service<RequestReturn>()("store/RequestReturn", {
	args: { order: Schema.String, lines: Schema.Array(Schema.Struct({ variant: Schema.String, quantity: Schema.Number })), reason: ReturnReason },
	success: AccountOrderPageMessage,
	invalidates: () => [AccountTag, OrdersTag],
}) {
	static readonly layer = this.toLayer(Store.useSync((store) => ({ order, lines, reason }) =>
		store.requestReturn({ order, lines, reason }).pipe(Effect.match({ onSuccess: () => AccountOrderPageMessage.SucceededReturn(), onFailure: ({ reason: why }) => AccountOrderPageMessage.FailedReturn({ reason: why }) }))))
}

const styles = stylex.create({
	stack: { display: "grid", gap: space.xxl },
	head: { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: space.md },
	title: { margin: 0, fontSize: font.xl, fontWeight: 650, letterSpacing: "-0.02em", display: "flex", alignItems: "center", gap: space.md, flexWrap: "wrap" },
	meta: { margin: 0, color: color.muted, fontSize: font.sm },
	back: { color: color.muted, fontSize: font.sm, textDecoration: "none", borderRadius: corner.tag, outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` } },
	grid: { display: "grid", gridTemplateColumns: { default: "minmax(0, 1.2fr) minmax(0, 1fr)", "@container (max-width: 760px)": "minmax(0, 1fr)" }, gap: space.xxl, alignItems: "start" },
	card: { display: "grid", gap: space.lg, padding: space.xl, borderRadius: `calc(${corner.card} + 4px)`, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, backgroundColor: color.panel, minInlineSize: 0 },
	cardTitle: { margin: 0, fontSize: font.base, fontWeight: 600 },
	text: { margin: 0, color: color.muted, fontSize: font.sm, lineHeight: 1.55, overflowWrap: "anywhere" },
	lines: { whiteSpace: "pre-line" },
	tracking: { margin: 0, fontSize: font.sm, fontFamily: font.mono, overflowWrap: "anywhere" },
	stepWhen: { color: color.muted, fontSize: font.sm },
	returnRow: { display: "grid", gridTemplateColumns: "minmax(0, 1fr) 6.5rem", alignItems: "center", gap: space.md },
	returnLabel: { fontSize: font.sm, overflowWrap: "anywhere" },
	error: { margin: 0, color: color.danger, fontSize: font.sm },
	success: { margin: 0, padding: space.lg, borderRadius: corner.control, backgroundColor: `color-mix(in srgb, ${color.success} 10%, ${color.panel})`, color: color.fg, fontSize: font.sm, display: "grid", gap: space.xs },
	actions: { display: "flex", gap: space.sm, flexWrap: "wrap" },
	loading: { display: "grid", gap: space.lg },
	box: { blockSize: 220, borderRadius: `calc(${corner.card} + 4px)` },
})

const ReturnDraft = Schema.Struct({ quantities: Schema.Record(Schema.String, Schema.Number), reason: Schema.String, busy: Schema.Boolean, error: Schema.NullOr(Schema.String) })
const AccountOrderModel = Schema.Struct({ returning: Schema.NullOr(ReturnDraft), returned: Schema.Boolean })
type AccountOrderModel = typeof AccountOrderModel.Type

const RETURN_DAYS = 60

export const AccountOrderPageNoDeps = Html.component({
	name: "AccountOrderPage",
	props: Schema.Struct({ id: Schema.String, now: Schema.String }),
	model: AccountOrderModel,
	message: AccountOrderPageMessage,
	reads: { locale: localeSource },
	queries: { order: { query: GetMyOrder, args: ({ props }) => ({ id: props.id }) }, returns: { query: ListReturns, args: () => ({}) } },
	restore: (model) => ({ ...model, returning: model.returning === null ? null : { ...model.returning, busy: false } }),
}).make({
	init: () => ({ returning: null, returned: false }),
	update: {
		ClickedStartReturn: ($) => $.evolve({ returning: { quantities: {}, reason: "", busy: false, error: null }, returned: false }),
		ClickedCancelReturn: ($) => $.evolve({ returning: null }),
		PickedReturnQuantity: ($, { variant, quantity }) => $.evolve({ returning: (r) => (r === null ? r : { ...r, quantities: { ...r.quantities, [variant]: quantity }, error: null }) }),
		PickedReturnReason: ($, { reason }) => $.evolve({ returning: (r) => (r === null ? r : { ...r, reason, error: null }) }),
		SubmittedReturn: ($) => {
			const r = $.model.returning
			if (r === null || r.busy) return $.model
			const lines = Object.entries(r.quantities).filter(([, q]) => q > 0).map(([variant, quantity]) => ({ variant, quantity }))
			if (lines.length === 0) return $.evolve({ returning: { ...r, error: "Choose at least one item to send back." } })
			if (!Schema.is(ReturnReason)(r.reason)) return $.evolve({ returning: { ...r, error: "Tell us why it’s going back." } })
			return $.evolve({ returning: { ...r, busy: true, error: null } }).run(RequestReturn.make({ order: $.props.id, lines, reason: r.reason }))
		},
		SucceededReturn: ($) => $.evolve({ returning: null, returned: true }),
		FailedReturn: ($, { reason }) => $.evolve({ returning: (r) => (r === null ? r : { ...r, busy: false, error: reason }) }),
		ClickedRetry: ($) => $.run(ReloadStore.make()),
	},
	view: (h, model) => AccountFrame(h, "orders", isMissing(h.queries.order)
		? EmptyState(h, { heading: "h2", title: "We can’t find that order", hint: "It may belong to another account.", actions: [h.a.attrs({ href: href(StoreRoute.Account()) }).children("Your orders")] })
		: QueryView(h, h.queries.order, {
			label: "Loading the order",
			fill: true,
			loading: () => SkeletonGroup(h, { label: "Loading the order" }).children(h.div.attrs(sx(styles.loading)).children(Skeleton(h, { text: "xl" }), Skeleton(h, { style: styles.box }))),
			copy: { Unreachable: "Couldn’t load this order." },
			retry: AccountOrderPageMessage.ClickedRetry(),
			ready: (order) => h.div.attrs(sx(styles.stack)).children(OrderView(h, order, AsyncResult.getOrElse(h.queries.returns, () => []).filter((r) => r.order === order.id), model, h.props.now)),
		})),
})

type H = Html.H<typeof AccountOrderPageMessage.Type>

const OrderView = (h: H, order: Order, returns: ReadonlyArray<ReturnRequest>, model: AccountOrderModel, now: string) => {
	const status = shopperStatus(order.fulfillment)
	const at = (kind: string) => order.events.find((e) => e.kind === kind)?.at
	const stages = [
		{ id: "placed", title: "Ordered", when: order.placedAt },
		{ id: "fulfilled", title: "Packed", when: at("fulfilled") },
		{ id: "in_transit", title: "On its way", when: at("in_transit") },
		{ id: "delivered", title: "Delivered", when: at("delivered") },
	]
	const current = order.fulfillment === "unfulfilled" ? "fulfilled" : order.fulfillment === "fulfilled" ? "in_transit" : order.fulfillment === "in_transit" ? "delivered" : "delivered"
	const deliveredAt = at("delivered")
	const daysSince = deliveredAt === undefined ? 0 : (Date.parse(now) - Date.parse(deliveredAt)) / 86_400_000
	const canReturn = order.fulfillment === "delivered" && daysSince <= RETURN_DAYS && order.lines.some((l) => returnable(l, returns) > 0)
	const expected = arrival(localDay(order.placedAt, timeZone), order.delivery.days)
	const rules = countryOf(order.address.country)
	return [
		h.div.key("head").attrs(sx(styles.head)).children(
			h.div.children(
				h.h2.attrs(sx(styles.title)).children(`Order ${order.number}`, Pill(h, status.label, status.tone)),
				h.p.attrs(sx(styles.meta)).children(`Placed ${day(order.placedAt)}`),
			),
			h.a.attrs({ href: href(StoreRoute.Account()), ...sx(styles.back) }).children("← All orders"),
		),
		h.div.key("grid").attrs(sx(styles.grid)).children(
			h.div.attrs(sx(styles.card)).children(
				h.h3.attrs(sx(styles.cardTitle)).children(order.fulfillment === "canceled" ? "Canceled" : "Tracking"),
				order.fulfillment === "canceled"
					? h.p.attrs(sx(styles.text)).children("This order was canceled and nothing was charged. If you paid, the refund shows on your statement in 5 to 10 days.")
					: Stepper(h, {
							steps: stages.map((s) => ({ id: s.id, title: s.title, ...(s.when === undefined ? {} : { description: moment(s.when) }) })),
							current: order.fulfillment === "delivered" ? "__done" : current,
							completed: order.fulfillment === "delivered" ? stages.map((s) => s.id) : [],
							orientation: "vertical", label: "Tracking",
							content: (s) => h.span.attrs(sx(styles.stepWhen)).children(s.id === "delivered" ? `Expected ${expected}` : s.id === "in_transit" ? "Waiting for the carrier" : "We’re packing it now"),
						}),
				order.tracking !== null && h.div.children(
					h.p.attrs(sx(styles.text)).children(order.tracking.carrier),
					h.p.attrs(sx(styles.tracking)).children(order.tracking.number),
				),
			),
			h.div.attrs(sx(styles.card)).children(
				h.h3.attrs(sx(styles.cardTitle)).children("Shipping to"),
				h.p.attrs(sx(styles.text, styles.lines)).children(addressLines(order.address).join("\n")),
				h.h3.attrs(sx(styles.cardTitle)).children(order.delivery.label),
				h.p.attrs(sx(styles.text)).children(order.fulfillment === "delivered" && deliveredAt !== undefined ? `Delivered ${day(deliveredAt)}` : `Expected ${expected}`),
			),
		),
		h.section.key("items").attrs({ "aria-label": "Items", ...sx(styles.card) }).children(
			BagLines(h, { lines: order.lines.map((l) => ({ ...l, compareAt: null, stock: l.quantity })), readOnly: true }),
			Summary(h, { totals: { subtotal: order.subtotal, discount: order.discount, shipping: order.shipping, tax: order.tax, taxIncluded: rules.taxIncluded, total: order.total }, code: order.discountCode }),
		),
		model.returned && h.div.key("returned").attrs({ role: "status", ...sx(styles.success) }).children(
			h.strong.children("Return requested."),
			h.span.children(`We’ve emailed a free label to ${order.email}. Drop the parcel off within 14 days.`),
			h.a.attrs({ href: href(StoreRoute.Returns()) }).children("See your returns"),
		),
		canReturn && model.returning === null && !model.returned && h.div.key("start").attrs(sx(styles.actions)).children(
			Button(h, {}).on("click", AccountOrderPageMessage.ClickedStartReturn()).children("Start a return"),
			h.p.attrs(sx(styles.text)).children(`Free returns until ${day(new Date(Date.parse(deliveredAt!) + RETURN_DAYS * 86_400_000).toISOString())}.`),
		),
		returns.length > 0 && !model.returned && h.p.key("on-return").attrs(sx(styles.text)).children(`${returns.flatMap((r) => r.lines).reduce((n, l) => n + l.quantity, 0)} on a return. `, h.a.attrs({ href: href(StoreRoute.Returns()) }).children("See your returns")),
		model.returning !== null && ReturnForm(h, order, returns, model.returning),
	]
}

const ReturnForm = (h: H, order: Order, returns: ReadonlyArray<ReturnRequest>, draft: typeof ReturnDraft.Type) =>
	h.form.key("return").attrs({ novalidate: "", "aria-labelledby": "return-title", "aria-busy": draft.busy ? "true" : undefined, ...sx(styles.card) })
		.on("submit", AccountOrderPageMessage.SubmittedReturn(), { preventDefault: true }).children(
			h.h3.attrs({ id: "return-title", ...sx(styles.cardTitle) }).children("What’s going back?"),
			order.lines.filter((l) => returnable(l, returns) > 0).map((l) => {
				const left = returnable(l, returns)
				const label = [l.title, variantLabel(l)].filter(Boolean).join(", ")
				return h.div.key(l.variant).attrs(sx(styles.returnRow)).children(
					h.label.attrs({ for: `return-${l.variant}`, ...sx(styles.returnLabel) }).children(label),
					Select(h).attrs({ id: `return-${l.variant}` }).value(String(draft.quantities[l.variant] ?? 0))
						.on("change", ({ value }) => AccountOrderPageMessage.PickedReturnQuantity({ variant: l.variant, quantity: Number(value) }))
						.children(Array.from({ length: left + 1 }, (_, n) => h.option.key(String(n)).attrs({ value: String(n) }).children(n === 0 ? "None" : String(n)))),
				)
			}),
			FormField(h, { id: "return-reason", label: "Reason" }, (attrs) =>
				Select(h).attrs(attrs).value(draft.reason).on("change", ({ value }) => AccountOrderPageMessage.PickedReturnReason({ reason: value }))
					.children(h.option.attrs({ value: "", disabled: "" }).children("Choose a reason"), returnReasons.map((r) => h.option.key(r.value).attrs({ value: r.value }).children(r.label)))),
			draft.error !== null && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(draft.error),
			h.div.attrs(sx(styles.actions)).children(
				Button(h, { tone: "primary", type: "submit" }).attrs({ "aria-disabled": draft.busy ? "true" : undefined }).children(draft.busy ? "Requesting…" : "Request return"),
				Button(h, { emphasis: "ghost" }).on("click", AccountOrderPageMessage.ClickedCancelReturn()).children("Cancel"),
			),
		)

export const AccountOrderPage = AccountOrderPageNoDeps.pipe(Component.provide(Layer.mergeAll(GetMyOrder.layer, ListReturns.layer, RequestReturn.layer).pipe(Layer.provide(StoreLive))))

