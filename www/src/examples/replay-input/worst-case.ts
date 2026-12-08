import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { ReplayInput } from "../../../../src/ReplayInput.ts"
import { only } from "../../../../src/Emit.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"
import { germanLabel, longEmail, longTitle, longUrl } from "../_shared/worst-data.ts"

// A webhook's payload flattened into fourteen fields: dotted paths as labels, a German one, a URL
// and an email that don't break, Arabic and Chinese, an emoji, an empty value and a multi-line note.

const styles = stylex.create({
	frame: { display: "grid", gap: space.md, maxInlineSize: "24rem" },
})

const fields = [
	{ path: "event.id", label: "event.id", value: "evt_01JH7Q9K3M5XW2Z8B4C6D0F1G" },
	{ path: "event.type", label: "event.type", value: "invoice.payment_failed" },
	{ path: "customer.name", label: "customer.name", value: longTitle },
	{ path: "customer.email", label: "customer.billing_contact.primary_email_address", value: longEmail, type: "email" },
	{ path: "customer.locale", label: germanLabel, value: "de-DE" },
	{ path: "customer.city", label: "customer.address.city", value: "الدار البيضاء" },
	{ path: "customer.company", label: "customer.company", value: "北京云端科技有限公司" },
	{ path: "invoice.url", label: "invoice.hosted_url", value: longUrl },
	{ path: "invoice.amount", label: "invoice.amount_due", value: "1234567890.99", type: "number" },
	{ path: "invoice.currency", label: "invoice.currency", value: "EUR" },
	{ path: "invoice.memo", label: "invoice.memo", value: "First line of the memo.\nSecond line, after a break.\n🧾 Third line." },
	{ path: "invoice.po", label: "invoice.purchase_order", value: "" },
	{ path: "attempt", label: "attempt", value: "3", type: "number" },
	{ path: "x", label: "x", value: "y" },
]

const Message = UiSchema.TaggedEnum({ Replayed: {} })

export const WorstReplay = Html.component({
	name: "WorstReplayInput",
	model: Schema.Struct({}),
	message: Message,
}).make({
	init: () => ({}),
	update: { Replayed: ($) => $.model },
	view: (h) =>
		h.div.attrs(sx(styles.frame)).children(
			ReplayInput(h, {
				props: { label: "Replay the run of Dec 7 for Northwind’s failed invoice payment with changes", fields },
				onEmit: only({ RequestedReplay: () => Message.Replayed() }),
			}),
		),
})

export const example = { title: "Worst case" }
