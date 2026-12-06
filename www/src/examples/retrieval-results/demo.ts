import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { RetrievalResults, type RetrievedChunk } from "../../../../src/RetrievalResults.ts"
import { sx } from "../../../../src/Sx.ts"

const styles = stylex.create({ wrap: { inlineSize: "min(100%, 48rem)" } })

const query = "Can a customer get a refund on shipping for a late order?"

// why the assistant said no: the passage that says yes ranked under the cutoff
const chunks: ReadonlyArray<RetrievedChunk> = [
	{ id: "c1", source: "Refund policy.pdf", location: "page 2", score: 0.86, used: true, text: "Refunds cover the price of the item. Shipping costs are not refunded once an order has been dispatched, except where stated in section 4." },
	{ id: "c2", source: "Help center: Returns", location: "Returning an item", score: 0.81, used: true, text: "Start a return from your order page within 30 days. We email a prepaid label; the refund reaches your card 3 to 5 days after the item arrives back with us." },
	{ id: "c3", source: "Support macros", location: "Late delivery", score: 0.74, text: "Apologize for the delay and give the tracking link. If the order is more than 7 days late, offer a discount code for the next order." },
	{ id: "c4", source: "Refund policy.pdf", location: "page 4, § 4.1", score: 0.68, text: "Section 4. Late orders. Where an order arrives more than 7 days after the promised date, the customer is entitled to a full refund of the shipping charge on request, whether or not the item is returned. This applies to all standard and express orders shipped from our own warehouse, and to orders fulfilled by partners from 1 January." },
	{ id: "c5", source: "Help center: Shipping", location: "Delivery times", score: 0.61, text: "Standard shipping takes 3 to 5 working days; express takes 1 to 2. Orders placed before 2 pm ship the same day." },
	{ id: "c6", source: "Support macros", location: "Damaged item", score: 0.52, text: "Ask for a photo of the damage, then send a replacement or refund the item, whichever the customer prefers." },
]

const Message = UiSchema.TaggedEnum({ Excluded: { ids: Schema.Array(Schema.String) } })

export const WhyItSaidNo = Html.component({
	name: "WhyItSaidNo",
	model: Schema.Struct({ excluded: Schema.Array(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ excluded: [] }),
	update: { Excluded: ($, { ids }) => $.evolve({ excluded: ids }) },
	view: (h, model) =>
		h.div.attrs(sx(styles.wrap)).children(
			RetrievalResults(h, {
				key: "run",
				props: { label: "Sources for this answer", query, chunks, cutoff: 0.7, value: model.excluded },
				onEmit: { RequestedChange: ({ value }) => Message.Excluded({ ids: value }) },
			}),
		),
})

export const example = { title: "Why an answer was wrong", description: "The passage that allows the refund (#4) ranked under the cutoff, so the answer never saw it." }
