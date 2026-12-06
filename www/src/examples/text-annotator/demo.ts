import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { AnnotationSpan, TextAnnotator } from "../../../../src/TextAnnotator.ts"
import { sx } from "../../../../src/Sx.ts"

const styles = stylex.create({ wrap: { inlineSize: "100%" } })

const text = `Hi team,

I'm Ada Okafor from Harbor Street Bakery. On 3 March we were charged $1,284.00 twice for invoice INV-2041, once on the card ending 4417 and once by bank transfer.

Could you refund one of them? Tomás García in our accounts team can confirm, on +44 20 7946 0321.

Thanks,
Ada`

const at = (phrase: string, label: string, from = 0) => {
	const start = text.indexOf(phrase, from)
	return { start, end: start + phrase.length, label }
}

const start: ReadonlyArray<AnnotationSpan> = [at("Ada Okafor", "person"), at("Harbor Street Bakery", "org"), at("$1,284.00", "money")]

const Message = UiSchema.TaggedEnum({ Labeled: { spans: Schema.Array(AnnotationSpan) } })

// labeling a support email to train a model: three done, the rest left to find
export const SupportEmail = Html.component({
	name: "SupportEmail",
	model: Schema.Struct({ spans: Schema.Array(AnnotationSpan) }),
	message: Message,
}).make({
	init: () => ({ spans: start }),
	update: { Labeled: ($, { spans }) => $.evolve({ spans }) },
	view: (h, model) =>
		h.div.attrs(sx(styles.wrap)).children(
			TextAnnotator(h, {
				key: "email",
				props: {
					label: "Ticket 4821",
					text,
					labels: [
						{ id: "person", name: "Person" },
						{ id: "org", name: "Organization" },
						{ id: "money", name: "Amount" },
						{ id: "date", name: "Date" },
						{ id: "ref", name: "Reference" },
					],
					value: model.spans,
				},
				onEmit: { RequestedChange: ({ value }) => Message.Labeled({ spans: value }) },
			}),
		),
})

export const example = { title: "Labeling a support email", description: "Select “3 March” and press Date, or click into the text and use the arrows, Shift and a number." }
