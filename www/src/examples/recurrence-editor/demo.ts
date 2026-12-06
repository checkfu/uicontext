import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Recurrence, RecurrenceEditor } from "../../../../src/RecurrenceEditor.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	wrap: { display: "grid", gap: space.md, inlineSize: "min(100%, 34rem)" },
	saved: { margin: 0, fontSize: font.xs, color: color.muted },
})

const report: Recurrence = {
	frequency: "weekly",
	interval: 1,
	starts: "2026-03-02",
	times: ["08:30"],
	weekdays: [1],
	monthBy: "day",
	monthDay: 1,
	nth: 1,
	nthWeekday: 1,
	ends: "never",
	until: "",
	count: 10,
}

const Message = UiSchema.TaggedEnum({ Scheduled: { rule: Recurrence } })

export const WeeklyReport = Html.component({
	name: "WeeklyReport",
	model: Schema.Struct({ rule: Recurrence }),
	message: Message,
}).make({
	init: () => ({ rule: report }),
	update: { Scheduled: ($, { rule }) => $.evolve({ rule }) },
	view: (h, model) =>
		h.div.attrs(sx(styles.wrap)).children(
			RecurrenceEditor(h, {
				key: "report",
				props: { label: "Pipeline report", value: model.rule, from: "2026-03-04T10:30", timeZone: "Europe/Berlin" },
				onEmit: { RequestedChange: ({ value }) => Message.Scheduled({ rule: value }) },
			}),
			h.p.attrs(sx(styles.saved)).children(`Saved: ${model.rule.frequency}, ${model.rule.times.join(", ")}`),
		),
})

export const example = { title: "A weekly report", description: "Pick days and times, or paste a cron line like 0 9 * * 1-5. The sentence and the next runs follow." }
