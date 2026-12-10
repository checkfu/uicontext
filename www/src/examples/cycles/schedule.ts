import { only } from "../../../../src/Emit.ts"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { CycleSchedule, cycleSay, scheduleItems, scheduleNote, withScheduleChoice } from "../../../../src/Cycles.ts"
import { DatePicker } from "../../../../src/DatePicker.ts"
import { SettingList } from "../../../../src/SettingList.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"

// A team's cycle settings: the first start day on a two-month calendar with the weekends shaded,
// then the length, the rest between cycles and how many stay planned, as setting rows. The schedule
// is plain data; the sentence under the day says what runs now and when the next one starts.

const styles = stylex.create({
	root: { display: "grid", gap: space.lg, inlineSize: "100%", maxInlineSize: 560 },
	note: { margin: 0, color: color.muted, fontSize: font.sm },
})

const now = "2026-12-10"

const Message = UiSchema.TaggedEnum({
	PickedStart: { value: Schema.NullOr(Schema.String) },
	PickedSetting: { id: Schema.String, value: Schema.String },
})

export const CycleScheduleDemo = Html.component({ name: "CycleScheduleDemo", model: CycleSchedule, message: Message }).make({
	init: () => ({ weeks: 2, cooldown: 0, start: "2026-12-07", ahead: 2 }),
	update: {
		PickedStart: ($, { value }) => (value === null ? $.model : $.evolve({ start: value })),
		PickedSetting: ($, { id, value }) => withScheduleChoice($.model, id, value),
	},
	view: (h, schedule) =>
		h.div.attrs(sx(styles.root)).children(
			DatePicker(h, {
				props: { label: "First cycle starts", value: schedule.start, today: now, months: 2, weekends: true, typing: false, clearable: false, description: "Later cycles start on the same weekday." },
				onEmit: { RequestedClose: () => undefined, RequestedChange: ({ value }) => Message.PickedStart({ value }) },
			}),
			h.p.attrs({ "aria-live": "polite", ...sx(styles.note) }).children(scheduleNote(cycleSay(h), schedule, now)),
			SettingList(h, {
				props: { label: "Cycle schedule", items: scheduleItems(cycleSay(h), schedule) },
				onEmit: only({ RequestedChoice: ({ id, value }) => Message.PickedSetting({ id, value }) }),
			}),
		),
})

export const example = { title: "Schedule", description: "The settings behind a team's cycles. The start day opens two months at once, weekends shaded.", order: 2, stage: "fill", uses: "date-picker setting-list" }
