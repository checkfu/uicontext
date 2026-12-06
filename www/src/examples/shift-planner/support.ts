import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Shift, ShiftPlanner, weekHours } from "../../../../src/ShiftPlanner.ts"
import { formatCount } from "../../../../src/domain/Format.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	wrap: { display: "grid", gap: space.md, inlineSize: "100%" },
	note: { margin: 0, fontSize: font.sm, color: color.muted },
})

const days = ["2026-03-09", "2026-03-10", "2026-03-11", "2026-03-12", "2026-03-13"]
const people = [
	{ id: "noor", name: "Noor Haddad", role: "Nights" },
	{ id: "sam", name: "Sam Lindqvist" },
	{ id: "keiko", name: "Keiko Mori" },
]

// a support desk that runs through the night: shifts ending before they start run past midnight
const start: ReadonlyArray<Shift> = [
	...days.map((day, i) => ({ id: `n${i}`, person: "noor", day, start: "22:00", end: "06:00" })),
	...days.map((day, i) => ({ id: `s${i}`, person: "sam", day, start: "06:00", end: "15:00" })),
	{ id: "s9", person: "sam", day: days[2]!, start: "14:00", end: "18:00" },
	...days.slice(0, 3).map((day, i) => ({ id: `k${i}`, person: "keiko", day, start: "14:00", end: "22:00" })),
]

const Message = UiSchema.TaggedEnum({ Edited: { shifts: Schema.Array(Shift) } })

export const SupportDesk = Html.component({
	name: "SupportDesk",
	model: Schema.Struct({ shifts: Schema.Array(Shift) }),
	message: Message,
}).make({
	init: () => ({ shifts: start }),
	update: { Edited: ($, { shifts }) => $.evolve({ shifts }) },
	view: (h, model) => {
		const total = [...weekHours(model.shifts).values()].reduce((a, b) => a + b, 0)
		return h.div.attrs(sx(styles.wrap)).children(
			ShiftPlanner(h, {
				key: "desk",
				props: { id: "desk", label: "Support desk, week 11", days, people, value: model.shifts, maxHours: 40, needs: Object.fromEntries(days.map((d) => [d, 3])), defaultShift: { start: "14:00", end: "22:00" } },
				onEmit: { RequestedChange: ({ value }) => Message.Edited({ shifts: value }) },
			}),
			h.p.attrs(sx(styles.note)).children(`${formatCount(total, "hour")} to pay this week.`),
		)
	},
})

export const example = { title: "Nights, overtime and a clash", description: "Night shifts run past midnight; Sam's Wednesday overlaps and his week runs past `maxHours`. Thursday and Friday are short.", order: 1 }
