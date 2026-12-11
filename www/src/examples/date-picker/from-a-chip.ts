import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { DatePicker, datePickerTrigger } from "../../../../src/DatePicker.ts"
import { formatDate } from "../../../../src/dates/DateMath.ts"
import { calendarIconPath } from "../../../../src/dates/CalendarParts.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, density, font, space, stroke, weight } from "../../../../src/tokens.stylex.ts"

// The day as a chip: the chip is the caller's own button, and it opens the calendar.

const today = "2026-12-02"

const styles = stylex.create({
	row: { display: "flex", flexWrap: "wrap", gap: space.sm },
	chip: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.sm,
		blockSize: density.control,
		paddingInline: space.md,
		borderRadius: corner.pill,
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.base,
		fontWeight: weight.medium,
		cursor: "pointer",
	},
	empty: { color: color.muted },
})

const Message = UiSchema.TaggedEnum({ Picked: { key: Schema.String, value: Schema.NullOr(Schema.String) } })

export const DateChips = Html.component({
	name: "DateChips",
	model: Schema.Struct({ start: Schema.NullOr(Schema.String), target: Schema.NullOr(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ start: null, target: "2027-03-31" }),
	update: { Picked: ($, { key, value }) => $.evolve(key === "start" ? { start: value } : { target: value }) },
	view: (h, model) => {
		const chip = (key: "start" | "target", label: string, value: string | null) => {
			const id = `chip-${key}`
			return DatePicker(h, {
				key,
				props: { label, id, look: "trigger", value, today, locale: "en-US" },
				onEmit: { RequestedChange: ({ value: next }) => Message.Picked({ key, value: next }), RequestedClose: () => undefined },
				slots: {
					trigger: h.button
						.attrs({ ...datePickerTrigger(id, styles.chip), "aria-label": `${label}: ${value === null ? "none" : formatDate(value, "en-US", { month: "short", day: "numeric" })}` })
						.children(
							h.svg.attrs({ width: "14", height: "14", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", "stroke-width": "1.5", "aria-hidden": "true", ...sx(value === null && styles.empty) }).children(h.path.attrs({ d: calendarIconPath })),
							h.span.attrs(sx(value === null && styles.empty)).children(value === null ? label : formatDate(value, "en-US", { month: "short", day: "numeric" })),
						),
				},
			})
		}
		return h.div.attrs(sx(styles.row)).children(chip("start", "Start", model.start), chip("target", "Target", model.target))
	},
})

export const example = {
	title: "From a chip",
	description: "With look: \"trigger\" there's no field. Your own button opens the calendar, so a chip or a property row keeps its look.",
	order: 4,
}
