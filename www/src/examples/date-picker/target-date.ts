import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { DatePicker } from "../../../../src/DatePicker.ts"
import { DatePeriod } from "../../../../src/dates/Periods.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space, tracking } from "../../../../src/tokens.stylex.ts"

// A project's target: a day, or a looser month, quarter, half or year. The value is the span's last
// day, so targets still sort; the period says how to show it.

const today = "2026-12-02"

const styles = stylex.create({
	card: { display: "grid", gap: space.lg, inlineSize: "min(100%, 22rem)" },
	key: { margin: 0, fontSize: font.xs, color: color.muted },
	title: { margin: 0, fontSize: font.lg, fontWeight: 600, letterSpacing: tracking.title },
})

const Message = UiSchema.TaggedEnum({ PickedTarget: { value: Schema.NullOr(Schema.String), period: Schema.optional(DatePeriod) } })

export const TargetDate = Html.component({
	name: "TargetDate",
	model: Schema.Struct({ target: Schema.NullOr(Schema.String), period: DatePeriod }),
	message: Message,
}).make({
	init: () => ({ target: "2027-03-31", period: "quarter" as const }),
	update: { PickedTarget: ($, { value, period }) => $.evolve({ target: value, period: period ?? "day" }) },
	view: (h, { target, period }) =>
		h.div.attrs(sx(styles.card)).children(
			h.div.children(
				h.p.attrs(sx(styles.key)).children("Project"),
				h.h3.attrs(sx(styles.title)).children("Offline mode"),
			),
			DatePicker(h, {
				props: {
					label: "Target date",
					value: target,
					period,
					periods: ["day", "month", "quarter", "half", "year"],
					presets: [
						{ label: "Tomorrow", words: "tomorrow" },
						{ label: "End of this week", words: "end of week" },
						{ label: "In one week", words: "in 1 week" },
					],
					today,
					locale: "en-US",
				},
				onEmit: { RequestedClose: () => undefined, RequestedChange: ({ value, period: next }) => Message.PickedTarget({ value, ...(next === undefined ? {} : { period: next }) }) },
			}),
		),
})

export const example = {
	title: "Target date by quarter",
	description: "Pick a day, month, quarter, half-year or year, or type “Q4”, “H1 2027” or “May 2027”.",
	order: 2,
}
