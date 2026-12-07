import * as Native from "@effect/ui-native/Native"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { zoneCity } from "../../../../dates/DateMath.ts"
import { Skeleton } from "../../../../native/Skeleton.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { type Availability, formatHoursRange } from "../../../../schedule/Availability.ts"
import { me } from "../../domain/Scheduling.ts"
import { ListAvailability } from "../../queries/ListAvailability.ts"

// Your hours on a phone, to check at a glance: each weekday's hours, the gaps kept around a
// booking, and how soon and how far ahead people can book. Change them in the browser.

const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { paddingVertical: t.space.lg, gap: t.space.lg },
	group: { backgroundColor: t.color.panel, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: t.space.md, minHeight: t.density.control + t.space.sm, paddingHorizontal: t.space.xl, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	label: { ...t.type.body, color: t.color.fg },
	value: { ...t.type.body, flexShrink: 1, textAlign: "right", color: t.color.muted, fontVariant: ["tabular-nums"] },
	note: { ...t.type.meta, paddingHorizontal: t.space.xl, color: t.color.muted },
	loading: { padding: t.space.xl, gap: t.space.lg },
} as const))

const minutes = (n: number) => (n === 0 ? "None" : n % 60 === 0 ? `${n / 60} h` : `${n} min`)

export const AvailabilityScreen = Native.component({
	name: "SchedulingAvailability",
	props: Schema.Struct({}),
	model: Schema.Struct({}),
	message: Schema.Never,
	reads: { theme: themeSource },
	queries: { availability: { query: ListAvailability, args: () => ({}) } },
}).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => {
		const s = styles(themeOf(h))
		const all: Readonly<Record<string, Availability>> = AsyncResult.getOrElse(h.queries.availability, () => ({}))
		const hours = all[me]
		if (hours === undefined) {
			return h.view.style(s.screen).children(h.view.style(s.loading).children([0, 1, 2].map((i) => h.view.key(`s${i}`).children(Skeleton(h, { shape: "rect", height: 44 })))))
		}
		const row = (key: string, label: string, value: string) =>
			h.view.key(key).style(s.row).prop("accessible", true).prop("accessibilityLabel", `${label}: ${value}`).children(
				h.text.style(s.label).children(label),
				h.text.style(s.value).children(value),
			)
		return h.scroll.style(s.screen).contentContainerStyle(s.content).children(
			h.text.style(s.note).children(`Times in ${zoneCity(hours.timeZone).city}.`),
			h.view.style(s.group).children(weekdays.map((day, i) => {
				const ranges = hours.weekly[i] ?? []
				return row(day, day, ranges.length === 0 ? "Unavailable" : ranges.map((r) => formatHoursRange(r, "en-US")).join(", "))
			})),
			h.view.style(s.group).children(
				row("before", "Gap before", minutes(hours.bufferBefore)),
				row("after", "Gap after", minutes(hours.bufferAfter)),
				row("notice", "Soonest booking", minutes(hours.minimumNotice)),
				row("horizon", "Furthest ahead", hours.horizonDays === undefined ? "No limit" : `${hours.horizonDays} days`),
			),
			h.text.style(s.note).children("Change your hours in the browser."),
		)
	},
})
