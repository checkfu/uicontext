import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { JsonViewer } from "../../../../src/JsonViewer.ts"
import { sx } from "../../../../src/Sx.ts"

const styles = stylex.create({ wrap: { inlineSize: "min(100%, 40rem)" } })

// a payment webhook as it arrived, searchable: try "card", "4242" or "true"
const payload = {
	id: "evt_1Q8vR2",
	type: "invoice.payment_failed",
	created: 1764926043,
	livemode: false,
	data: {
		invoice: {
			id: "in_7HkQ2",
			number: "INV-20419",
			customer: { id: "cus_N8x", name: "Harborview Supply", email: "billing@harborview.example" },
			amount_due: 480000,
			currency: "usd",
			attempt_count: 3,
			next_payment_attempt: null,
			lines: [
				{ description: "Business plan × 12 seats", amount: 432000, period: { start: "2026-12-01", end: "2027-11-30" } },
				{ description: "SSO add-on", amount: 48000, period: { start: "2026-12-01", end: "2027-11-30" } },
			],
			payment_method: { type: "card", card: { brand: "acme", last4: "4242", exp_month: 11, exp_year: 2026 } },
			last_error: { code: "card_declined", decline_code: "expired_card", message: "Your card has expired." },
		},
	},
	request: { id: "req_Z1", idempotency_key: null },
}

export const WebhookPayload = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.wrap)).children(
		JsonViewer(h, { key: "webhook", props: { label: "Webhook payload", value: payload, depth: 3, searchable: true } }),
	)

export const example = { title: "A webhook's payload" }
