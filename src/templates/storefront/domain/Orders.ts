import { Schema } from "effect"
import { type Fulfillment, type Order, type Payment, RefundRequest } from "./Store.ts"

// The merchant's orders with no host: the status tabs and search over the list, where an order
// stands and how it was paid, and the changes the person packing can make to one.

export type OrderTab = Fulfillment | "refunded" | undefined

/** The list's tabs, the day's work first after All. */
export const orderTabs: ReadonlyArray<{ readonly id: OrderTab; readonly label: string }> = [
	{ id: undefined, label: "All" },
	{ id: "unfulfilled", label: "Unfulfilled" },
	{ id: "fulfilled", label: "Fulfilled" },
	{ id: "in_transit", label: "In transit" },
	{ id: "delivered", label: "Delivered" },
	{ id: "refunded", label: "Refunded" },
	{ id: "canceled", label: "Canceled" },
]

export const inTab = (order: Order, status: OrderTab) =>
	status === undefined ? true : status === "refunded" ? order.payment === "refunded" || order.payment === "partially_refunded" : order.fulfillment === status

/** Every word of the search in the order's number, name or email. */
export const matchesOrder = (order: Order, q: string) => {
	const words = q.toLowerCase().split(/\s+/u).filter(Boolean)
	const text = `${order.number} ${order.address.name} ${order.email}`.toLowerCase()
	return words.every((w) => text.includes(w))
}

export type StatusTone = "neutral" | "info" | "success" | "warning" | "danger"

/** Where an order stands, for the merchant. */
export const fulfillmentStatus = (f: Fulfillment): { readonly label: string; readonly tone: StatusTone } =>
	f === "unfulfilled" ? { label: "Unfulfilled", tone: "warning" } : f === "fulfilled" ? { label: "Fulfilled", tone: "info" } : f === "in_transit" ? { label: "In transit", tone: "info" } : f === "delivered" ? { label: "Delivered", tone: "success" } : { label: "Canceled", tone: "neutral" }

export const paymentStatus = (p: Payment): { readonly label: string; readonly tone: StatusTone } =>
	p === "authorized" ? { label: "Authorized", tone: "warning" } : p === "paid" ? { label: "Paid", tone: "neutral" } : p === "partially_refunded" ? { label: "Partly refunded", tone: "info" } : p === "refunded" ? { label: "Refunded", tone: "neutral" } : { label: "Voided", tone: "neutral" }

export const carriers = ["Parcelway", "Northline Post", "Swift Courier", "Local courier"]

/** The path an order takes, for its status steps. */
export const fulfillmentFlow = [
	{ id: "unfulfilled", title: "Unfulfilled" },
	{ id: "fulfilled", title: "Fulfilled" },
	{ id: "in_transit", title: "In transit" },
	{ id: "delivered", title: "Delivered" },
] as const

/** The lines with units left to refund. */
export const refundable = (order: Order) => order.lines.filter((l) => l.quantity > l.refunded)

/** The next step for an order that's shipped, or null. */
export const nextStep = (order: Order) => order.fulfillment === "fulfilled" ? "Mark in transit" : order.fulfillment === "in_transit" ? "Mark delivered" : null

/** What the merchant can do to an order. */
export const OrderChange = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Fulfill", { carrier: Schema.String, number: Schema.String, notify: Schema.Boolean }),
	Schema.TaggedStruct("Advance", {}),
	Schema.TaggedStruct("Refund", { request: RefundRequest }),
	Schema.TaggedStruct("Cancel", { restock: Schema.Boolean }),
	Schema.TaggedStruct("Note", { text: Schema.String }),
])
export type OrderChange = typeof OrderChange.Type

/** What a change did, for a toast. */
export const changeSummary = (kind: OrderChange["_tag"], order: Order) =>
	kind === "Fulfill" ? `${order.number} fulfilled` : kind === "Advance" ? `${order.number} marked ${fulfillmentStatus(order.fulfillment).label.toLowerCase()}`
	: kind === "Refund" ? `Refunded ${order.number}` : kind === "Cancel" ? `${order.number} canceled` : "Note added"
