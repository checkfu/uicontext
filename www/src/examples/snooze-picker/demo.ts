import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { IsoDateTime } from "../../../../src/dates/DateMath.ts"
import { formatSnooze, SnoozePicker } from "../../../../src/SnoozePicker.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, font, space, stroke } from "../../../../src/tokens.stylex.ts"

// Type “4 pm”, “in 2 days” or “fri 9:30”, or take a quick pick. Enter takes the first row.

const NOW: IsoDateTime = "2026-12-09T22:10"

const styles = stylex.create({
	stage: { display: "grid", gap: space.md, justifyItems: "start" },
	panel: { padding: space.xs, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel },
	result: { margin: 0, fontSize: font.sm, color: color.muted },
})

const Message = UiSchema.TaggedEnum({ Typed: { text: Schema.String }, Snoozed: { until: IsoDateTime } })

export const SnoozeIssue = Html.component({
	name: "SnoozePickerExample",
	model: Schema.Struct({ text: Schema.String, until: Schema.NullOr(IsoDateTime) }),
	message: Message,
}).make({
	init: () => ({ text: "", until: null }),
	update: {
		Typed: ($, { text }) => $.evolve({ text }),
		Snoozed: ($, { until }) => $.evolve({ until, text: "" }),
	},
	view: (h, { text, until }) =>
		h.div.attrs(sx(styles.stage)).children(
			h.div.attrs(sx(styles.panel)).children(
				SnoozePicker(h, {
					now: NOW,
					subject: "LAB-151 · Export drops the last row",
					text,
					onText: (next) => Message.Typed({ text: next }),
					onChange: (at) => Message.Snoozed({ until: at }),
				}),
			),
			h.p.attrs({ role: "status", ...sx(styles.result) }).children(until === null ? "Not snoozed" : `Back ${formatSnooze(until, NOW)}`),
		),
})

export const example = { title: "Snooze an issue" }
