import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"
import { WeeklyHours, WeeklyHoursValue } from "../../../../src/WeeklyHours.ts"

const styles = stylex.create({ wrap: { display: "grid", gap: space.xxl, inlineSize: "min(100%, 26rem)" } })

const cases = [
	// overnight, ending the next morning
	{ key: "night", dir: "ltr", lang: "en-US", label: "Quiet hours", value: { days: [0, 1, 2, 3, 4, 5, 6], from: "22:00", to: "07:00" } },
	// no days at all, on a German week that starts on Monday
	{ key: "none", dir: "ltr", lang: "de-DE", label: "Bereitschaft für den Rechenzentrumsbetrieb am Standort Frankfurt", value: { days: [], from: "00:00", to: "00:00" } },
	// right to left, Saturday first
	{ key: "ar", dir: "rtl", lang: "ar-EG", label: "ساعات الرد", value: { days: [0, 1, 2, 3, 4], from: "09:00", to: "17:00" }, firstDay: 6 },
	// locked
	{ key: "locked", dir: "ltr", lang: "en-GB", label: "Support hours", value: { days: [1, 2, 3, 4, 5], from: "08:00", to: "20:00" }, disabled: true },
] as const

const Message = UiSchema.TaggedEnum({ Changed: { key: Schema.String, hours: WeeklyHoursValue } })

// overnight hours, no days and a long German name, Arabic from Saturday, and a locked one
export const WeeklyHoursWorstCase = Html.component({
	name: "WeeklyHoursWorstCase",
	model: Schema.Struct({ values: Schema.Record(Schema.String, WeeklyHoursValue) }),
	message: Message,
}).make({
	init: () => ({ values: Object.fromEntries(cases.map((c) => [c.key, c.value])) }),
	update: { Changed: ($, { key, hours }) => $.evolve({ values: { ...$.model.values, [key]: hours } }) },
	view: (h, model) =>
		h.div.attrs(sx(styles.wrap)).children(
			cases.map((c) =>
				h.div.key(c.key).attrs({ dir: c.dir, lang: c.lang }).children(
					WeeklyHours(h, {
						key: c.key,
						label: c.label,
						value: model.values[c.key] ?? c.value,
						onChange: (hours) => Message.Changed({ key: c.key, hours }),
						...("firstDay" in c ? { firstDay: c.firstDay } : {}),
						...("disabled" in c ? { disabled: c.disabled } : {}),
					}),
				)),
		),
})

export const example = { title: "Worst case" }
