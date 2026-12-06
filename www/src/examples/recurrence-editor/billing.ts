import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Recurrence, RecurrenceEditor } from "../../../../src/RecurrenceEditor.ts"
import { sx } from "../../../../src/Sx.ts"

const styles = stylex.create({ wrap: { inlineSize: "min(100%, 34rem)" } })

const invoice: Recurrence = {
	frequency: "monthly",
	interval: 1,
	starts: "2026-01-01",
	times: ["16:00"],
	weekdays: [5],
	monthBy: "weekday",
	monthDay: 1,
	nth: -1,
	nthWeekday: 5,
	ends: "after",
	until: "",
	count: 12,
}

const Message = UiSchema.TaggedEnum({ Scheduled: { rule: Recurrence } })

// a retainer invoice: the last Friday of every month, twelve times; cron can't say it, so it's hidden
export const RetainerInvoice = Html.component({
	name: "RetainerInvoice",
	model: Schema.Struct({ rule: Recurrence }),
	message: Message,
}).make({
	init: () => ({ rule: invoice }),
	update: { Scheduled: ($, { rule }) => $.evolve({ rule }) },
	view: (h, model) =>
		h.div.attrs(sx(styles.wrap)).children(
			RecurrenceEditor(h, {
				key: "invoice",
				props: { id: "invoice", label: "Retainer invoice", from: "2026-03-04T10:30", cron: false, weekStart: 0, value: model.rule },
				onEmit: { RequestedChange: ({ value }) => Message.Scheduled({ rule: value }) },
			}),
		),
})

export const example = { title: "The last Friday, twelve times", description: "Monthly by weekday, with an end; cron: false hides the cron line and weekStart: 0 starts weeks on Sunday.", order: 1 }
