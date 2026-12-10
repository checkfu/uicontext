import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { sx } from "../../../../src/Sx.ts"
import { font, space, color } from "../../../../src/tokens.stylex.ts"
import { hoursSummary, WeeklyHours, WeeklyHoursValue } from "../../../../src/WeeklyHours.ts"
import { Schema } from "effect"
import { localeSource } from "../../../../src/locale/key.ts"

const styles = stylex.create({
	wrap: { display: "grid", gap: space.lg, inlineSize: "min(100%, 26rem)" },
	summary: { margin: 0, fontSize: font.sm, color: color.muted },
})

const Message = UiSchema.TaggedEnum({ Changed: { hours: WeeklyHoursValue } })

// when a team's alerts reach people's phones: weekdays in working hours; the line under it is what a
// settings row would show
export const DeliveryHours = Html.component({
	name: "DeliveryHours",
	model: Schema.Struct({ hours: WeeklyHoursValue }),
	message: Message,
	reads: { locale: localeSource },
}).make({
	init: () => ({ hours: { days: [1, 2, 3, 4, 5], from: "08:30", to: "18:00" } }),
	update: { Changed: ($, { hours }) => $.evolve({ hours }) },
	view: (h, model) =>
		h.div.attrs(sx(styles.wrap)).children(
			WeeklyHours(h, {
				label: "Deliver alerts",
				description: "Alerts outside these hours wait for the next one.",
				value: model.hours,
				onChange: (hours) => Message.Changed({ hours }),
			}),
			h.p.attrs({ "aria-live": "polite", ...sx(styles.summary) }).children(hoursSummary(h, model.hours)),
		),
})

export const example = { title: "Delivery hours", description: "Days as round buttons, then the hours between. The line under it is the summary a settings row shows." }
