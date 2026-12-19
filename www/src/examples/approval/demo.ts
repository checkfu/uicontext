import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import type { Actor } from "../../../../src/domain/Actor.ts"
import { Approval } from "../../../../src/Approval.ts"
import { sx } from "../../../../src/Sx.ts"

const styles = stylex.create({
	frame: { inlineSize: "min(100%, 30rem)" },
})

const me: Actor = { id: "ada", name: "Ada Lovelace", kind: "person" }

const Message = UiSchema.TaggedEnum({ PickedRefund: { choice: Schema.String } })

export const RefundApproval = Html.component({
	name: "RefundApproval",
	model: Schema.Struct({ choice: Schema.NullOr(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ choice: null }),
	update: { PickedRefund: ($, { choice }) => $.evolve({ choice }) },
	view: (h, { choice }) =>
		h.div.attrs(sx(styles.frame)).children(
			Approval(h, {
				props: {
					id: "refund-4471",
					title: "Refund order #4471 to the customer's card",
					tool: "payments.refund",
					fields: [
						{ label: "Customer", value: "Grace Hopper" },
						{ label: "Amount", value: "$129.00" },
						{ label: "Reason", value: "Arrived damaged. Photo attached to the ticket.", kind: "long" },
					],
					digest: "refund:4471:12900",
					actor: { id: "scout", name: "Scout", kind: "agent" },
					choices: [
						// with the card focused, ⌘↵ refunds; no key denies
						{ id: "deny", label: "Deny", dismiss: true },
						{ id: "allow", label: "Refund", primary: true },
					],
					can: ["answer"],
					timeZone: "UTC",
					expires: "Expires in 30 minutes",
					state: choice === null ? { _tag: "Pending" } : { _tag: "Answered", choice, actor: me, at: "2026-12-01T09:45:00Z" },
				},
				onEmit: { RequestedPick: ({ choice }) => Message.PickedRefund({ choice }) },
			}),
		),
})

export const example = { title: "An approval card" }
