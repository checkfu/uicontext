import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import type { IsoDateTime } from "../../../../src/dates/DateMath.ts"
import { SnoozePicker } from "../../../../src/SnoozePicker.ts"

// Late on New Year's Eve, a long subject, something typed that doesn't read, and picks into next year.

const NOW: IsoDateTime = "2026-12-31T23:40"

const Message = UiSchema.TaggedEnum({ Typed: { text: Schema.String }, Snoozed: { until: Schema.String } })

export const SnoozePickerWorstCase = Html.component({
	name: "SnoozePickerWorstCase",
	model: Schema.Struct({ text: Schema.String }),
	message: Message,
}).make({
	init: () => ({ text: "after the offsite" }),
	update: { Typed: ($, { text }) => $.evolve({ text }), Snoozed: ($) => $.evolve({ text: "" }) },
	view: (h, { text }) =>
		SnoozePicker(h, {
			now: NOW,
			subject: "OPS-20418 · Billing export drops the last row when the account has more than ten thousand invoices in one month",
			text,
			onText: (next) => Message.Typed({ text: next }),
			onChange: (until) => Message.Snoozed({ until }),
		}),
})

export const example = { title: "Worst case" }
