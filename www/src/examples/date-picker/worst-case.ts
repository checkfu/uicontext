import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { DatePicker } from "../../../../src/DatePicker.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"

const today = "2026-12-01"

const styles = stylex.create({ wrap: { display: "grid", gap: space.xl, inlineSize: "min(100%, 18rem)" } })

// every public holiday left in the year, besides the weekends
const holidays = ["2026-12-24", "2026-12-25", "2026-12-26", "2026-12-31", "2027-01-01"]

const cases = [
	// a label that wraps, weekends and holidays closed, today among them
	{ key: "closed", dir: "ltr", value: null, label: "Earliest day the replacement parts can be delivered to the Rotterdam warehouse", locale: "en-US", min: today, unavailable: { dates: holidays, weekdays: [0, 6] } },
	// a day far off, and a year menu that runs to it
	{ key: "far", dir: "ltr", value: "2099-12-31", label: "Domain expires", locale: "en-US", description: "Renews by itself unless someone turns renewal off." },
	// a window of one day
	{ key: "one", dir: "ltr", value: "2026-12-04", label: "Launch day", locale: "en-US", min: "2026-12-04", max: "2026-12-04" },
	// empty and required, with the app's long message
	{ key: "empty", dir: "ltr", value: null, label: "Due date", locale: "en-US", required: true, error: "Pick a due date before you assign this to someone outside your team." },
	// right to left, the week starting on Sunday
	{ key: "he", dir: "rtl", value: "2027-04-22", label: "תאריך החזרה מחופשה", locale: "he-IL", firstDayOfWeek: 0 },
] as const

const Message = UiSchema.TaggedEnum({ Picked: { key: Schema.String, value: Schema.NullOr(Schema.String) } })

// weekends and holidays closed, year 2099, a one-day window, an empty required field, Hebrew
export const DatePickerWorstCase = Html.component({
	name: "DatePickerWorstCase",
	model: Schema.Struct({ values: Schema.Record(Schema.String, Schema.NullOr(Schema.String)) }),
	message: Message,
}).make({
	init: () => ({ values: Object.fromEntries(cases.map((c) => [c.key, c.value])) }),
	update: { Picked: ($, { key, value }) => $.evolve({ values: { ...$.model.values, [key]: value } }) },
	view: (h, model) =>
		h.div.attrs(sx(styles.wrap)).children(
			cases.map(({ key, dir, ...rest }) =>
				h.div.key(key).attrs({ dir, lang: rest.locale }).children(
					DatePicker(h, {
						key,
						props: { ...rest, id: `worst-day-${key}`, value: model.values[key] ?? null, today },
						onEmit: { RequestedClose: () => undefined, RequestedChange: ({ value }) => Message.Picked({ key, value }) },
					}),
				)),
		),
})

export const example = { title: "Worst case" }
