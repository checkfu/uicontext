import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { DatePicker } from "../../../../src/DatePicker.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"

// A delivery date: weekdays only, no holidays, from tomorrow to eight weeks out. Weekends and
// holidays are struck through and can't be picked; typing one says why. The week starts on Monday
// in the UK.

const today = "2026-12-02"

const styles = stylex.create({
	form: { display: "grid", gap: space.md, inlineSize: "min(100%, 20rem)" },
})

const Message = UiSchema.TaggedEnum({ PickedDelivery: { value: Schema.NullOr(Schema.String) } })

export const DeliveryDate = Html.component({
	name: "DeliveryDate",
	model: Schema.Struct({ delivery: Schema.NullOr(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ delivery: null }),
	update: { PickedDelivery: ($, { value }) => $.evolve({ delivery: value }) },
	view: (h, { delivery }) =>
		h.div.attrs(sx(styles.form)).children(
			DatePicker(h, {
				props: {
					label: "Delivery date",
					value: delivery,
					today,
					locale: "en-GB",
					min: "2026-12-03",
					max: "2027-01-27",
					unavailable: { weekdays: [0, 6], dates: ["2026-12-25", "2026-12-28", "2027-01-01"] },
					description: "Weekdays, from tomorrow. Not on bank holidays.",
					required: true,
				},
				onEmit: { RequestedClose: () => undefined, RequestedChange: ({ value }) => Message.PickedDelivery({ value }) },
			}),
		),
})

export const example = {
	title: "Weekends off",
	description: "Weekends and holidays are struck through and can't be picked; typing one says why. The UK week starts on Monday.",
	order: 3,
}
