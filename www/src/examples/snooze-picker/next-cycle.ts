import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { IsoDateTime } from "../../../../src/dates/DateMath.ts"
import { formatSnooze, SnoozePicker, type SnoozePreset } from "../../../../src/SnoozePicker.ts"

// Your own picks: words read like typed ones, or a moment you worked out, such as the next cycle's start.

const NOW: IsoDateTime = "2026-12-09T22:10"

const presets: ReadonlyArray<SnoozePreset> = [
	{ label: "Tomorrow morning", words: "tomorrow 8am" },
	{ label: "Monday", words: "next mon" },
	{ label: "Next cycle", until: "2026-12-21T09:00" },
]

const Message = UiSchema.TaggedEnum({ Typed: { text: Schema.String }, Snoozed: { until: IsoDateTime } })

export const SnoozeToCycle = Html.component({
	name: "SnoozePickerCycleExample",
	model: Schema.Struct({ text: Schema.String, until: Schema.NullOr(IsoDateTime) }),
	message: Message,
}).make({
	init: () => ({ text: "", until: null }),
	update: { Typed: ($, { text }) => $.evolve({ text }), Snoozed: ($, { until }) => $.evolve({ until, text: "" }) },
	view: (h, { text, until }) =>
		h.div.children(
			SnoozePicker(h, { now: NOW, text, presets, onText: (next) => Message.Typed({ text: next }), onChange: (at) => Message.Snoozed({ until: at }) }),
			h.p.attrs({ role: "status" }).children(until === null ? "" : `Back ${formatSnooze(until, NOW)}`),
		),
})

export const example = { title: "Your own picks" }
