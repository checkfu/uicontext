import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { formatDate, IsoDate, IsoTime, minutesOf, timeOfMinutes, zoneCity } from "../../../../dates/DateMath.ts"
import { Button } from "../../../../native/Button.ts"
import { Callout } from "../../../../native/Callout.ts"
import { DatePicker } from "../../../../native/DatePicker.ts"
import { Switch } from "../../../../native/Switch.ts"
import { TimePicker } from "../../../../native/TimePicker.ts"
import { Skeleton } from "../../../../native/Skeleton.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { drawsLargeTitle, LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { Availability, type HoursRange, hoursOn } from "../../../../schedule/Availability.ts"
import { me } from "../../domain/Scheduling.ts"
import { ListAvailability } from "../../queries/ListAvailability.ts"
import { SaveAvailability } from "../../writes.ts"

// Your hours on a phone: each weekday on or off, with its stretches of hours to change, add or take
// away; dates that differ from their weekday (other hours, or a day off); and the gaps kept around a booking and how soon and how far ahead people can book. Each
// change saves as it's made; one the service refuses goes back, and says why.

const AvailabilityMessage = UiSchema.TaggedEnum({
	ToggledDay: { day: Schema.Number, on: Schema.Boolean },
	PickedTime: { day: Schema.Number, index: Schema.Number, edge: Schema.Literals(["start", "end"]), value: Schema.NullOr(IsoTime) },
	PressedAddHours: { day: Schema.Number },
	PressedRemoveHours: { day: Schema.Number, index: Schema.Number },
	PickedOverrideDate: { date: Schema.NullOr(Schema.String) },
	ToggledOverrideOff: { date: Schema.String, off: Schema.Boolean },
	PickedOverrideTime: { date: Schema.String, edge: Schema.Literals(["start", "end"]), value: Schema.NullOr(IsoTime) },
	PressedRemoveOverride: { date: Schema.String },
	Saved: { seq: Schema.Number },
	Refused: { seq: Schema.Number, reason: Schema.String },
})

/** A working day's hours when it's turned on: 9 to 5. */
const WORKDAY: ReadonlyArray<HoursRange> = [{ start: 540, end: 1020 }]

/** Why a day's hours can't be saved: one that ends before it starts, or two that overlap. */
const problemOf = (ranges: ReadonlyArray<HoursRange>): string | null => {
	if (ranges.some((r) => r.end <= r.start)) return "End after the start."
	const sorted = [...ranges].sort((a, b) => a.start - b.start)
	return sorted.some((r, i) => i > 0 && r.start < sorted[i - 1]!.end) ? "These hours overlap." : null
}

const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { paddingVertical: t.space.lg, gap: t.space.lg },
	group: { backgroundColor: t.color.panel, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: t.space.md, minHeight: t.density.control + t.space.sm, paddingHorizontal: t.space.xl },
	label: { ...t.type.body, color: t.color.fg },
	value: { ...t.type.body, flexShrink: 1, textAlign: "right", color: t.color.muted, fontVariant: ["tabular-nums"] },
	note: { ...t.type.meta, paddingHorizontal: t.space.xl, color: t.color.muted },
	heading: { ...t.type.section, paddingHorizontal: t.space.xl, paddingTop: t.space.md, color: t.color.fg },
	loading: { padding: t.space.xl, gap: t.space.lg },
	notice: { paddingHorizontal: t.space.xl },
	day: { paddingHorizontal: t.space.xl, paddingVertical: t.space.sm, gap: t.space.sm },
	range: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	time: { flex: 1, minWidth: 0 },
	to: { ...t.type.meta, color: t.color.muted },
	remove: { ...t.type.control, color: t.color.muted },
	problem: { ...t.type.meta, color: t.color.danger },
	add: { alignItems: "flex-start" },
} as const))

const minutes = (n: number) => (n === 0 ? "None" : n % 60 === 0 ? `${n / 60} h` : `${n} min`)

export const AvailabilityScreen = Native.component({
	name: "SchedulingAvailability",
	props: Schema.Struct({ now: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({
		/** what you set, ahead of the saved hours until the save lands */
		draft: Schema.NullOr(Availability),
		/** the weekday (0 to 6) or the date whose hours can't be saved yet, and why */
		problem: Schema.NullOr(Schema.Struct({ day: Schema.Union([Schema.Number, Schema.String]), reason: Schema.String })),
		refused: Schema.NullOr(Schema.String),
		seq: Schema.Number,
	}),
	message: AvailabilityMessage,
	reads: { theme: themeSource },
	queries: { availability: { query: ListAvailability, args: () => ({}) } },
}).make({
	init: () => ({ draft: null, problem: null, refused: null, seq: 0 }),
	update: ($, message) => {
		const saved = AsyncResult.getOrElse($.queries.availability, () => ({}) as Readonly<Record<string, Availability>>)[me]
		const current = $.model.draft ?? saved
		if (current === undefined) return $.model
		/** Sets the hours; saves them unless the day's (a weekday or a date) can't be. */
		const commit = (next: Availability, day: number | string, ranges: ReadonlyArray<HoursRange>) => {
			const reason = problemOf(ranges)
			if (reason !== null) return $.evolve({ draft: next, problem: { day, reason } })
			const seq = $.model.seq + 1
			return $.evolve({ draft: next, problem: null, refused: null, seq }).run(SaveAvailability.make({ value: next }).pipe(Command.match({
				onSuccess: () => AvailabilityMessage.Saved({ seq }),
				onFailure: (e) => AvailabilityMessage.Refused({ seq, reason: e.reason }),
			})))
		}
		const setDay = (day: number, ranges: ReadonlyArray<HoursRange>) => commit({ ...current, weekly: current.weekly.map((r, i) => (i === day ? ranges : r)) }, day, ranges)
		const setDate = (date: string, ranges: ReadonlyArray<HoursRange>) =>
			commit({ ...current, overrides: [...current.overrides.filter((o) => o.date !== date), { date, ranges }].sort((a, b) => a.date.localeCompare(b.date)) }, date, ranges)
		const day = (d: number) => current.weekly[d] ?? []
		const onDate = (date: string) => current.overrides.find((o) => o.date === date)?.ranges ?? []
		return AvailabilityMessage.match(message, {
			ToggledDay: ({ day: d, on }) => setDay(d, on ? WORKDAY : []),
			PickedTime: ({ day: d, index, edge, value }) =>
				value === null ? $.model : setDay(d, day(d).map((r, i) => (i === index ? { ...r, [edge]: minutesOf(value) } : r))),
			// another stretch an hour after the last one ends
			PressedAddHours: ({ day: d }) => {
				const last = day(d).at(-1)
				const start = Math.min((last?.end ?? 480) + 60, 1380)
				return setDay(d, [...day(d), { start, end: Math.min(start + 120, 1440) }])
			},
			PressedRemoveHours: ({ day: d, index }) => setDay(d, day(d).filter((_, i) => i !== index)),
			// a new date starts as its weekday's hours, or a day off when the weekday has none
			PickedOverrideDate: ({ date }) => (date === null || !Schema.is(IsoDate)(date) || current.overrides.some((o) => o.date === date) ? $.model : setDate(date, hoursOn(current, date))),
			ToggledOverrideOff: ({ date, off }) => setDate(date, off ? [] : WORKDAY),
			PickedOverrideTime: ({ date, edge, value }) =>
				value === null ? $.model : setDate(date, onDate(date).map((r, i) => (i === 0 ? { ...r, [edge]: minutesOf(value) } : r))),
			PressedRemoveOverride: ({ date }) => {
				const next = { ...current, overrides: current.overrides.filter((o) => o.date !== date) }
				return commit(next, date, [])
			},
			// the draft stays what's shown, so a refetch landing late can't flash the old hours
			Saved: () => $.model,
			Refused: ({ seq, reason }) => (seq === $.model.seq ? $.evolve({ draft: null, refused: reason }) : $.model),
		})
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const all: Readonly<Record<string, Availability>> = AsyncResult.getOrElse(h.queries.availability, () => ({}))
		const hours = model.draft ?? all[me]
		const page = h.props.page
		if (hours === undefined) {
			return h.view.style(s.screen).children(LargeTitle(h, page), h.view.style(s.loading).children([0, 1, 2].map((i) => h.view.key(`s${i}`).children(Skeleton(h, { shape: "rect", height: 44 })))))
		}
		// rows set off from the text's edge; the last closes the group edge to edge
		const foot = (last: boolean) => RowSeparator(h, last ? { inset: 0 } : {})
		const row = (key: string, label: string, value: string, last = false) =>
			h.view.key(key).style(s.row).prop("accessible", true).prop("accessibilityLabel", `${label}: ${value}`).children(
				h.text.style(s.label).children(label),
				h.text.style(s.value).children(value),
				foot(last),
			)
		// the large title sits right under the bar, with no padding over it
		return h.scroll.style(s.screen).contentContainerStyle(drawsLargeTitle(h, page) ? { ...s.content, paddingTop: 0 } : s.content).pipe(pageScroll(h, page)).children(
			LargeTitle(h, page),
			h.text.style(s.note).children(`Times in ${zoneCity(hours.timeZone).city}.`),
			model.refused !== null && h.view.style(s.notice).children(Callout(h, { tone: "danger", title: "Couldn't save your hours" }, model.refused)),
			h.view.style(s.group).children(weekdays.map((day, i) => {
				const ranges = hours.weekly[i] ?? []
				const problem = model.problem?.day === i ? model.problem.reason : null
				return h.view.key(day).style(s.day).children(
					Switch(h, { label: day, checked: ranges.length > 0, onToggle: (on) => AvailabilityMessage.ToggledDay({ day: i, on }), testID: `day-${i}` }),
					...ranges.map((r, index) =>
						h.view.key(`r${index}`).style(s.range).children(
							h.view.style(s.time).children(TimePicker(h, { key: `start-${i}-${index}`, props: { label: `${day} from`, hideLabel: true, required: true, value: timeOfMinutes(r.start), step: 15 }, onEmit: { RequestedChange: ({ value }) => AvailabilityMessage.PickedTime({ day: i, index, edge: "start", value }) } })),
							h.text.style(s.to).children("to"),
							h.view.style(s.time).children(TimePicker(h, { key: `end-${i}-${index}`, props: { label: `${day} until`, hideLabel: true, required: true, value: timeOfMinutes(r.end % 1440), step: 15 }, onEmit: { RequestedChange: ({ value }) => AvailabilityMessage.PickedTime({ day: i, index, edge: "end", value }) } })),
							Button(h, { label: `Remove ${day} hours`, iconOnly: true, emphasis: "ghost", size: "sm", icon: h.text.style(s.remove).children("✕"), onPress: AvailabilityMessage.PressedRemoveHours({ day: i, index }) }),
						)),
					problem !== null && h.text.style(s.problem).prop("role", "alert").children(problem),
					ranges.length > 0 && h.view.style(s.add).children(Button(h, { label: "Add hours", size: "sm", emphasis: "ghost", onPress: AvailabilityMessage.PressedAddHours({ day: i }), testID: `add-hours-${i}` })),
					foot(i === weekdays.length - 1),
				)
			})),
			h.text.style(s.heading).prop("role", "heading").children("Date overrides"),
			h.text.style(s.note).children("Other hours on one date, or a day off."),
			hours.overrides.length > 0 && h.view.style(s.group).children(hours.overrides.map((o, n) => {
				const label = formatDate(o.date, "en-US", { weekday: "short", month: "short", day: "numeric" })
				const first = o.ranges[0]
				const problem = model.problem?.day === o.date ? model.problem.reason : null
				return h.view.key(o.date).style(s.day).children(
					h.view.style(s.range).children(
						h.view.style(s.time).children(Switch(h, { label, ...(o.ranges.length === 0 ? { description: "Day off" } : {}), checked: o.ranges.length > 0, onToggle: (on) => AvailabilityMessage.ToggledOverrideOff({ date: o.date, off: !on }), testID: `override-${o.date}` })),
						Button(h, { label: `Remove ${label}`, iconOnly: true, emphasis: "ghost", size: "sm", icon: h.text.style(s.remove).children("✕"), onPress: AvailabilityMessage.PressedRemoveOverride({ date: o.date }), testID: `override-${o.date}-remove` }),
					),
					first !== undefined && h.view.style(s.range).children(
						h.view.style(s.time).children(TimePicker(h, { key: `o-start-${o.date}`, props: { label: `${label} from`, hideLabel: true, required: true, value: timeOfMinutes(first.start), step: 15 }, onEmit: { RequestedChange: ({ value }) => AvailabilityMessage.PickedOverrideTime({ date: o.date, edge: "start", value }) } })),
						h.text.style(s.to).children("to"),
						h.view.style(s.time).children(TimePicker(h, { key: `o-end-${o.date}`, props: { label: `${label} until`, hideLabel: true, required: true, value: timeOfMinutes(first.end % 1440), step: 15 }, onEmit: { RequestedChange: ({ value }) => AvailabilityMessage.PickedOverrideTime({ date: o.date, edge: "end", value }) } })),
					),
					problem !== null && h.text.style(s.problem).prop("role", "alert").children(problem),
					foot(n === hours.overrides.length - 1),
				)
			})),
			h.view.style(s.notice).children(DatePicker(h, {
				key: "override-date",
				props: { label: "Add a date", value: null, today: h.props.now.slice(0, 10), min: h.props.now.slice(0, 10) },
				onEmit: { RequestedClose: () => undefined, RequestedChange: ({ value }) => AvailabilityMessage.PickedOverrideDate({ date: value }) },
			})),
			h.view.style(s.group).children(
				row("before", "Gap before", minutes(hours.bufferBefore)),
				row("after", "Gap after", minutes(hours.bufferAfter)),
				row("notice", "Soonest booking", minutes(hours.minimumNotice)),
				row("horizon", "Furthest ahead", hours.horizonDays === undefined ? "No limit" : `${hours.horizonDays} days`, true),
			),
		)
	},
})
