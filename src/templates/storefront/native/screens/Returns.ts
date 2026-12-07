import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { formatTime } from "../../../../domain/Time.ts"
import { Badge } from "../../../../native/Badge.ts"
import { Button } from "../../../../native/Button.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { NumberInput } from "../../../../native/NumberInput.ts"
import { RadioGroup } from "../../../../native/RadioGroup.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { ToastProvider, showToast } from "../../../../native/Toast.ts"
import type { Tone } from "../../../../variants.ts"
import { returnable, variantLabel } from "../../domain/Shop.ts"
import { type Order, type OrderLine, ReturnReason, type ReturnRequest, returnReasons } from "../../domain/Store.ts"
import { ListMyOrders } from "../../queries/ListMyOrders.ts"
import { ListReturns } from "../../queries/ListReturns.ts"
import { Tile } from "./Bits.ts"
import { ReloadStore } from "../../queries/ReloadStore.ts"
import { RequestReturn } from "../../writes.ts"

// Returns on a phone: the ones under way, each with where it stands, then what can still go back
// from delivered orders. Return opens a sheet for how many and why; sent, the label is on its way
// and the return joins the list above.

const Starting = Schema.Struct({
	order: Schema.String,
	variant: Schema.String,
	title: Schema.String,
	/** the most that can go back */
	most: Schema.Number,
	quantity: Schema.Number,
	reason: Schema.NullOr(ReturnReason),
	/** shown once Send is pressed without a reason */
	checked: Schema.Boolean,
	busy: Schema.Boolean,
	problem: Schema.NullOr(Schema.String),
})
type Starting = typeof Starting.Type

const ReturnsMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PressedReturn: { order: Schema.String, variant: Schema.String },
	ChangedQuantity: { value: Schema.NullOr(Schema.Number) },
	PickedReason: { reason: Schema.String },
	PressedSend: {},
	Sent: { number: Schema.String },
	Failed: { reason: Schema.String },
	Closed: {},
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { padding: t.space.xl, gap: t.space.md, paddingBottom: t.space.xxl * 2 },
	heading: { ...t.type.section, color: t.color.fg, paddingTop: t.space.md },
	card: { gap: t.space.sm, padding: t.space.lg, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	top: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	title: { ...t.type.body, flex: 1, color: t.color.fg, fontWeight: t.weight.semibold },
	body: { ...t.type.body, color: t.color.fg },
	meta: { ...t.type.meta, color: t.color.muted },
	line: { flexDirection: "row", alignItems: "center", gap: t.space.md },
	lineText: { flex: 1, minWidth: 0, gap: t.space.xxs },
	error: { ...t.type.meta, color: t.color.danger },
} as const))

/** Where a return stands, for the shopper. */
const returnStatus = (status: ReturnRequest["status"]): { readonly label: string; readonly tone: Tone; readonly hint: string } =>
	status === "requested" ? { label: "Requested", tone: "warning", hint: "We'll email a label soon." }
	: status === "label_sent" ? { label: "Label sent", tone: "info", hint: "Print the label we emailed and drop it off." }
	: status === "received" ? { label: "Received", tone: "info", hint: "We have it. Your refund is next." }
	: { label: "Refunded", tone: "success", hint: "Refunded to your card." }

const reasonLabel = (reason: ReturnReason) => returnReasons.find((r) => r.value === reason)?.label ?? reason

export const ReturnsScreen = Native.component({
	name: "ReturnsScreen",
	props: Schema.Struct({}),
	model: Schema.Struct({ starting: Schema.NullOr(Starting) }),
	message: ReturnsMessage,
	reads: { theme: themeSource },
	queries: {
		returns: { query: ListReturns, args: () => ({}) },
		orders: { query: ListMyOrders, args: () => ({}) },
	},
}).make({
	init: () => ({ starting: null }),
	update: {
		PressedRetry: ($) => $.run(ReloadStore.make()),
		PressedReturn: ($, { order: orderId, variant }) => {
			const order = AsyncResult.getOrElse($.queries.orders, () => []).find((o) => o.id === orderId)
			const line = order?.lines.find((l) => l.variant === variant)
			if (order === undefined || line === undefined) return $.model
			const most = returnable(line, AsyncResult.getOrElse($.queries.returns, () => []).filter((r) => r.order === order.id))
			return $.evolve({ starting: { order: order.id, variant, title: line.title, most, quantity: most, reason: null, checked: false, busy: false, problem: null } })
		},
		ChangedQuantity: ($, { value }) => $.evolve({ starting: (s) => (s === null ? s : { ...s, quantity: Math.max(1, Math.min(s.most, value ?? 1)) }) }),
		PickedReason: ($, { reason }) => $.evolve({ starting: (s) => (s === null ? s : { ...s, reason: returnReasons.find((r) => r.value === reason)?.value ?? s.reason }) }),
		PressedSend: ($) => {
			const s = $.model.starting
			if (s === null || s.busy) return $.model
			if (s.reason === null) return $.evolve({ starting: { ...s, checked: true } })
			return $.evolve({ starting: { ...s, checked: true, busy: true, problem: null } }).run(
				RequestReturn.make({ order: s.order, lines: [{ variant: s.variant, quantity: s.quantity }], reason: s.reason }).pipe(Command.match({
					onSuccess: (request) => ReturnsMessage.Sent({ number: request.number }),
					onFailure: (error) => ReturnsMessage.Failed({ reason: error.reason }),
				})),
			)
		},
		Sent: ($, { number }) =>
			$.evolve({ starting: null }).send(ToastProvider, showToast({ id: `return:${number}`, title: `Return started for order ${number}`, variant: "success" })),
		Failed: ($, { reason }) => $.evolve({ starting: (s) => (s === null ? s : { ...s, busy: false, problem: reason }) }),
		Closed: ($) => $.evolve({ starting: null }),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const loaded = AsyncResult.all([h.queries.returns, h.queries.orders])
		if (!AsyncResult.isSuccess(loaded)) return h.view.style({ flex: 1 }).children(QueryView(h, loaded, { label: "Loading returns", fill: true, retry: ReturnsMessage.PressedRetry(), ready: () => null }))
		const returns = [...AsyncResult.getOrElse(h.queries.returns, () => [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
		const orders = AsyncResult.getOrElse(h.queries.orders, () => [])
		// what can still go back: each delivered order's lines with units left
		const open = orders
			.filter((o) => o.fulfillment === "delivered")
			.flatMap((order) => order.lines.map((line) => ({ order, line, left: returnable(line, returns.filter((r) => r.order === order.id)) })))
			.filter((x) => x.left > 0)

		const request = (r: ReturnRequest) => {
			const status = returnStatus(r.status)
			return h.view.key(r.id).style(s.card).prop("testID", `return-${r.id}`).children(
				h.view.style(s.top).children(
					h.text.style(s.title).children(`Order ${r.number}`),
					Badge(h, { label: status.label, tone: status.tone, size: "sm" }),
				),
				h.text.style(s.body).children(r.lines.map((l) => (l.quantity > 1 ? `${l.title} × ${l.quantity}` : l.title)).join(", ")),
				h.text.style(s.meta).children(`${reasonLabel(r.reason)} · ${formatTime(r.createdAt, {}, { dateStyle: "medium" })}`),
				h.text.style(s.meta).children(status.hint),
			)
		}

		const candidate = ({ order, line, left }: { readonly order: Order; readonly line: OrderLine; readonly left: number }) => {
			const label = variantLabel(line)
			return h.view.key(`${order.id}:${line.variant}`).style(s.card).children(
				h.view.style(s.line).children(
					Tile(h, theme, { kind: line.kind, color: line.color }, 44),
					h.view.style(s.lineText).children(
						h.text.style(s.body).prop("numberOfLines", 2).children(line.title),
						h.text.style(s.meta).children([`Order ${order.number}`, label, left > 1 ? `${left} can go back` : undefined].filter((x) => x !== undefined && x !== "").join(" · ")),
					),
					Button(h, {
						label: "Return",
						size: "sm",
						onPress: ReturnsMessage.PressedReturn({ order: order.id, variant: line.variant }),
						testID: `return-start-${order.id}-${line.variant}`,
					}),
				),
			)
		}

		const sheet = (st: Starting) =>
			Sheet(h, {
				key: `return:${st.order}:${st.variant}`,
				open: true,
				title: `Return ${st.title}`,
				onOpenChange: (open) => (open ? undefined : ReturnsMessage.Closed()),
				children: [
					st.most > 1 && NumberInput(h, { key: "quantity", label: "How many", value: st.quantity, min: 1, max: st.most, onChange: (value) => ReturnsMessage.ChangedQuantity({ value }), testID: "return-quantity" }),
					RadioGroup(h, {
						key: "reason",
						label: "Why it's going back",
						value: st.reason,
						options: returnReasons.map((r) => ({ value: r.value, label: r.label })),
						onChange: (reason) => ReturnsMessage.PickedReason({ reason }),
						testID: "return-reason",
					}),
					st.checked && st.reason === null && h.text.key("no-reason").style(s.error).prop("role", "alert").children("Pick a reason."),
					st.problem !== null && h.text.key("problem").style(s.error).prop("role", "alert").children(st.problem),
					h.view.key("send").children(
						Button(h, { label: "Send it back", tone: "accent", busy: st.busy, busyLabel: "Sending…", onPress: ReturnsMessage.PressedSend(), testID: "return-send" }),
					),
				],
			})

		const empty = returns.length === 0 && open.length === 0
		return h.view.style(s.screen).children(
			empty
				? EmptyState(h, { title: "Nothing to return", hint: "Delivered orders can go back from here." })
				: h.scroll.style(s.screen).contentContainerStyle(s.content).children(
					returns.length > 0 && h.text.key("under-way").style(s.heading).prop("role", "heading").children("Under way"),
					...returns.map(request),
					open.length > 0 && h.text.key("can-go-back").style(s.heading).prop("role", "heading").children("Can go back"),
					...open.map(candidate),
					open.length === 0 && h.text.key("none").style(s.meta).children("Nothing else can go back. Items can go back once they're delivered."),
				),
			model.starting !== null && h.view.children(sheet(model.starting)),
		)
	},
})
