import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { buttonStyle } from "../Button.ts"
import { DatePicker } from "../DatePicker.ts"
import { epochDay, firstDayOfWeek, IsoDate, wallTime } from "../dates/DateMath.ts"
import { FormField, Select } from "../FormControls.ts"
import { Switch } from "../Switch.ts"
import { sx, visuallyHidden } from "../Sx.ts"
import { TimeZonePicker } from "../TimeZonePicker.ts"
import { color, corner, density, font, space, stroke, weight } from "../tokens.stylex.ts"
import { Availability, formatHoursRange, formatMinute, type HoursRange, rangesProblem } from "./Availability.ts"
import { millis } from "./Events.ts"
import { iconStroke } from "../IconStroke.ts"
import { countLabel, given, labels, localeOf, localeSource } from "../Locale.ts"
import { availabilityEditorLabels } from "../locale/en/availabilityEditor.ts"

const { t } = labels(availabilityEditorLabels)

// AvailabilityEditor: when someone can be booked. Each weekday is on or off, with one or more
// stretches of hours ("9:00 AM – 12:00 PM, 1:00 – 5:00 PM"); a day's hours copy to the rest of the
// week in one press. Date overrides change one day: other hours, or a day off. Below are the zone the
// hours are in, the buffer kept free around each booking, the soonest a booking can start, and how
// far ahead people can book. The app owns the value: every change arrives as `RequestedChange` with
// the whole new value, and the editor shows a day's problem (an end before its start, two stretches
// that overlap) where it is.

export const AvailabilityEditorProps = /* @__PURE__ */ Schema.Struct({
	value: Availability,
	/** the app's current instant (ISO): today for the override picker, offsets for the zone list */
	now: Schema.String,
	locale: Schema.optional(Schema.String),
	hour12: Schema.optional(Schema.Boolean),
	/** minutes between the times offered; 15 by default */
	step: Schema.optional(Schema.Int),
	/** hide buffers, notice and the booking window: for a person's working hours rather than a booking page */
	hoursOnly: Schema.optional(Schema.Boolean),
	disabled: Schema.optional(Schema.Boolean),
})
export type AvailabilityEditorProps = typeof AvailabilityEditorProps.Type

const AvailabilityEditorModel = /* @__PURE__ */ Schema.Struct({
	/** the override being added: its day, and whether it's a day off */
	adding: Schema.NullOr(Schema.Struct({ date: Schema.NullOr(IsoDate), off: Schema.Boolean })),
	said: Schema.String,
})

const AvailabilityEditorMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ToggledDay: { day: Schema.Number, checked: Schema.Boolean },
	PickedRangeTime: { day: Schema.Number, index: Schema.Number, edge: Schema.Literals(["start", "end"]), value: Schema.String },
	ClickedAddRange: { day: Schema.Number },
	ClickedRemoveRange: { day: Schema.Number, index: Schema.Number },
	ClickedCopyDay: { day: Schema.Number },
	PickedZone: { value: Schema.String },
	PickedNumber: { field: Schema.Literals(["bufferBefore", "bufferAfter", "minimumNotice", "horizonDays"]), value: Schema.String },
	ClickedAddOverride: {},
	PickedOverrideDay: { value: Schema.NullOr(Schema.String) },
	ToggledOverrideOff: { checked: Schema.Boolean },
	ClickedSaveOverride: {},
	ClickedCancelOverride: {},
	PickedOverrideTime: { date: Schema.String, index: Schema.Number, edge: Schema.Literals(["start", "end"]), value: Schema.String },
	ClickedRemoveOverride: { date: Schema.String },
})

export const AvailabilityEditorEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** the whole new value: store it and pass it back as `value` */
	RequestedChange: { value: Availability },
})

const styles = stylex.create({
	root: { display: "grid", gap: space.xxl, containerType: "inline-size", inlineSize: "100%", minWidth: 0 },
	section: { display: "grid", gap: space.md, minWidth: 0 },
	heading: { margin: 0, fontSize: font.base, fontWeight: weight.semibold },
	hint: { margin: 0, fontSize: font.sm, color: color.muted, maxInlineSize: "65ch" },
	days: { margin: 0, padding: 0, listStyle: "none", display: "grid", borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: `calc(${corner.control} + 4px)`, overflow: "hidden" },
	day: {
		display: "grid", gridTemplateColumns: { default: "9rem minmax(0, 1fr) auto", "@container (max-width: 520px)": "minmax(0, 1fr) auto" }, alignItems: "start",
		gap: space.md, paddingBlock: space.md, paddingInline: space.lg, backgroundColor: color.panel,
		borderBlockStartWidth: { default: 1, ":first-child": 0 }, borderBlockStartStyle: "solid", borderBlockStartColor: color.line,
	},
	dayName: { display: "flex", alignItems: "center", minBlockSize: 32, fontSize: font.sm, fontWeight: weight.medium },
	ranges: { display: "grid", gap: space.sm, gridColumn: { default: "auto", "@container (max-width: 520px)": "1 / -1" }, gridRow: { default: "auto", "@container (max-width: 520px)": "2" }, minWidth: 0 },
	range: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm },
	time: { inlineSize: "7.5rem", minBlockSize: { default: 32, "@media (pointer: coarse)": density.control } },
	dash: { color: color.muted },
	off: { display: "flex", alignItems: "center", minBlockSize: 32, fontSize: font.sm, color: color.muted },
	tools: { display: "flex", gap: space.xs, alignItems: "center", gridColumn: { default: "auto", "@container (max-width: 520px)": "2" }, gridRow: { default: "auto", "@container (max-width: 520px)": "1" } },
	problem: { margin: 0, fontSize: font.sm, color: color.danger },
	grid: { display: "grid", gridTemplateColumns: { default: "repeat(2, minmax(0, 1fr))", "@container (max-width: 520px)": "minmax(0, 1fr)" }, gap: space.lg },
	overrides: { margin: 0, padding: 0, listStyle: "none", display: "grid", gap: space.sm },
	override: {
		display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", alignItems: "center", gap: space.md, paddingBlock: space.sm, paddingInline: space.md,
		borderRadius: corner.control, backgroundColor: color.raised, fontSize: font.sm,
	},
	overrideDay: { fontWeight: weight.medium },
	overrideHours: { color: color.muted },
	adding: { display: "grid", gap: space.md, padding: space.md, borderRadius: corner.control, borderWidth: stroke.hairline, borderStyle: "dashed", borderColor: color.lineStrong },
	row: { display: "flex", flexWrap: "wrap", gap: space.sm, alignItems: "center" },
	icon: { inlineSize: 14, blockSize: 14 },
})

const plusPath = "M8 3v10M3 8h10"
const copyPath = "M5.5 5.5V3h7.5v7.5h-2.5M3 5.5h7.5V13H3z"
const xPath = "M4 4l8 8M12 4l-8 8"

const Glyph = <M>(h: Html.H<M>, d: string) =>
	h.svg.attrs({ viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", ...sx(iconStroke.w150, styles.icon) })
		.children(h.path.attrs({ d }))

const replaceAt = <A>(list: ReadonlyArray<A>, index: number, value: A) => list.map((x, i) => (i === index ? value : x))

/** A new stretch after the last: an hour past its end, as long as the day allows. */
const nextRange = (ranges: ReadonlyArray<HoursRange>): HoursRange => {
	const last = ranges.at(-1)
	if (last === undefined) return { start: 540, end: 1020 }
	const start = Math.min(1380, last.end + 60)
	return { start, end: Math.min(1440, start + 120) }
}

/** The hours, the overrides and the booking rules a booking page reads. */
export const AvailabilityEditor = /* @__PURE__ */ Html.component({
	name: "AvailabilityEditor",
	props: AvailabilityEditorProps,
	model: AvailabilityEditorModel,
	message: AvailabilityEditorMessage,
	events: AvailabilityEditorEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({ adding: null, said: "" }),
	update: ($, message) => {
		const value = $.props.value
		const change = (next: Availability, said = "") => ($.props.disabled === true ? $.model : $.evolve({ said }).emit(AvailabilityEditorEvents.RequestedChange({ value: next })))
		const setDay = (day: number, ranges: ReadonlyArray<HoursRange>) => ({ ...value, weekly: replaceAt(value.weekly.length === 7 ? value.weekly : [[], [], [], [], [], [], []], day, ranges) })
		const dayName = (day: number) => new Intl.DateTimeFormat(localeOf($, $.props.locale), { weekday: "long", timeZone: "UTC" }).format(Date.UTC(2026, 10, 1 + day))
		return AvailabilityEditorMessage.match(message, {
			ToggledDay: ({ day, checked }) => change(setDay(day, checked ? [{ start: 540, end: 1020 }] : [])),
			PickedRangeTime: ({ day, index, edge, value: v }) => {
				const ranges = value.weekly[day] ?? []
				const range = ranges[index]
				return range === undefined ? $.model : change(setDay(day, replaceAt(ranges, index, { ...range, [edge]: Number(v) })))
			},
			ClickedAddRange: ({ day }) => change(setDay(day, [...(value.weekly[day] ?? []), nextRange(value.weekly[day] ?? [])])),
			ClickedRemoveRange: ({ day, index }) => change(setDay(day, (value.weekly[day] ?? []).filter((_, i) => i !== index))),
			ClickedCopyDay: ({ day }) => {
				const ranges = value.weekly[day] ?? []
				// to every other day that's on, or to the weekdays when none are
				const targets = [0, 1, 2, 3, 4, 5, 6].filter((d) => d !== day && (value.weekly[d] ?? []).length > 0)
				const to = targets.length > 0 ? targets : [1, 2, 3, 4, 5].filter((d) => d !== day)
				return change({ ...value, weekly: value.weekly.map((r, d) => (to.includes(d) ? ranges : r)) }, `Copied ${dayName(day)}'s hours to ${countLabel($, to.length, "day")}.`)
			},
			PickedZone: ({ value: zone }) => change({ ...value, timeZone: zone }),
			PickedNumber: ({ field, value: v }) => {
				if (field === "horizonDays") {
					const { horizonDays: _, ...rest } = value
					return change(v === "" ? rest : { ...rest, horizonDays: Number(v) })
				}
				return change({ ...value, [field]: Number(v) })
			},
			ClickedAddOverride: () => $.evolve({ adding: { date: null, off: true } }),
			PickedOverrideDay: ({ value: date }) => ($.model.adding === null ? $.model : $.evolve({ adding: { ...$.model.adding, date } })),
			ToggledOverrideOff: ({ checked }) => ($.model.adding === null ? $.model : $.evolve({ adding: { ...$.model.adding, off: checked } })),
			ClickedSaveOverride: () => {
				const adding = $.model.adding
				if (adding === null || adding.date === null) return $.model
				const ranges = adding.off ? [] : [{ start: 540, end: 1020 }]
				const overrides = [...value.overrides.filter((o) => o.date !== adding.date), { date: adding.date, ranges }].sort((a, b) => (a.date < b.date ? -1 : 1))
				return $.evolve({ adding: null }).emit(AvailabilityEditorEvents.RequestedChange({ value: { ...value, overrides } }))
			},
			ClickedCancelOverride: () => $.evolve({ adding: null }),
			PickedOverrideTime: ({ date, index, edge, value: v }) =>
				change({ ...value, overrides: value.overrides.map((o) => (o.date === date ? { ...o, ranges: replaceAt(o.ranges, index, { ...o.ranges[index]!, [edge]: Number(v) }) } : o)) }),
			ClickedRemoveOverride: ({ date }) => change({ ...value, overrides: value.overrides.filter((o) => o.date !== date) }, "Override removed."),
		})
	},
	view: (h, model) => {
		const props = h.props
		const value = props.value
		const step = Math.max(5, props.step ?? 15)
		const disabled = props.disabled === true
		const first = firstDayOfWeek(localeOf(h, props.locale))
		const order = [0, 1, 2, 3, 4, 5, 6].map((i) => (first + i) % 7)
		const dayName = (day: number) => new Intl.DateTimeFormat(localeOf(h, props.locale), { weekday: "long", timeZone: "UTC" }).format(Date.UTC(2026, 10, 1 + day))
		const times = (from: number, to: number) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step)
		const today = wallTime(millis(props.now), value.timeZone).date
		const timeSelect = (label: string, current: number, from: number, to: number, toMessage: (v: string) => typeof AvailabilityEditorMessage.Type) =>
			Select(h, { style: styles.time }).attrs({ "aria-label": label, value: String(current), disabled: disabled ? "" : undefined }).on("change", ({ value: v }) => toMessage(v)).children(
				// the value it has stays listed even off the step, so a stored 9:10 isn't lost
				[...new Set([...times(from, to), current])].sort((a, b) => a - b).map((m) =>
					h.option.key(String(m)).attrs({ value: String(m), selected: m === current ? "" : undefined }).children(m === 1440 ? t(h, "availabilityEditor.formatminuteNextDay", { formatMinute: formatMinute(0, localeOf(h, props.locale), props.hour12) }) : formatMinute(m, localeOf(h, props.locale), props.hour12))),
			)
		const iconButton = (label: string, d: string, message: typeof AvailabilityEditorMessage.Type) =>
			h.button.attrs({ type: "button", "aria-label": label, title: label, disabled: disabled ? "" : undefined, ...sx(...buttonStyle({ size: "sm", emphasis: "ghost", iconOnly: true })) }).on("click", message).children(Glyph(h, d))
		const numberField = (field: "bufferBefore" | "bufferAfter" | "minimumNotice" | "horizonDays", label: string, choices: ReadonlyArray<readonly [string, string]>, current: string, description?: string) =>
			FormField(h, { id: `availability-${field}`, label, ...(description === undefined ? {} : { description }) }, (attrs) =>
				Select(h).attrs({ ...attrs, value: current, disabled: disabled ? "" : undefined }).on("change", ({ value: v }) => AvailabilityEditorMessage.PickedNumber({ field, value: v })).children(
					[...choices, ...(choices.some(([v]) => v === current) ? [] : [[current, current] as const])].map(([v, text]) => h.option.key(v).attrs({ value: v, selected: v === current ? "" : undefined }).children(text)),
				))
		const minutes = (n: number) => (n === 0 ? "None" : n < 60 ? `${n} minutes` : n % 1440 === 0 ? `${n / 1440} ${n === 1440 ? "day" : "days"}` : n % 60 === 0 ? `${n / 60} ${n === 60 ? "hour" : "hours"}` : `${n} minutes`)
		const longDate = (date: string) => new Intl.DateTimeFormat(localeOf(h, props.locale), { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(epochDay(date) * 86_400_000)
		return h.div.attrs(sx(styles.root)).children(
			h.div.attrs({ "aria-live": "polite", ...sx(visuallyHidden) }).children(model.said),
			h.section.attrs({ "aria-labelledby": "availability-weekly", ...sx(styles.section) }).children(
				h.h3.attrs({ id: "availability-weekly", ...sx(styles.heading) }).children(t(h, "availabilityEditor.weeklyHours")),
				h.ul.attrs(sx(styles.days)).children(order.map((day) => {
					const ranges = value.weekly[day] ?? []
					const on = ranges.length > 0
					const problem = rangesProblem(ranges)
					const name = dayName(day)
					return h.li.key(String(day)).attrs({ "aria-label": name, ...sx(styles.day) }).children(
						h.div.attrs(sx(styles.dayName)).children(Switch(h, { key: `day-${day}`, checked: on, label: name, size: "sm", disabled, onToggle: (checked) => AvailabilityEditorMessage.ToggledDay({ day, checked }) })),
						h.div.attrs(sx(styles.ranges)).children(
							on
								? ranges.map((range, index) => h.div.key(String(index)).attrs(sx(styles.range)).children(
									timeSelect(`${name}, from`, range.start, 0, 1440 - step, (v) => AvailabilityEditorMessage.PickedRangeTime({ day, index, edge: "start", value: v })),
									h.span.attrs({ "aria-hidden": "true", ...sx(styles.dash) }).children("–"),
									timeSelect(`${name}, to`, range.end, step, 1440, (v) => AvailabilityEditorMessage.PickedRangeTime({ day, index, edge: "end", value: v })),
									iconButton(`Remove ${formatHoursRange(range, localeOf(h, props.locale), props.hour12)} on ${name}`, xPath, AvailabilityEditorMessage.ClickedRemoveRange({ day, index })),
								))
								: h.span.attrs(sx(styles.off)).children(t(h, "availabilityEditor.unavailable")),
							problem !== null && h.p.attrs({ role: "alert", ...sx(styles.problem) }).children(problem),
						),
						h.div.attrs(sx(styles.tools)).children(
							iconButton(`Add hours on ${name}`, plusPath, AvailabilityEditorMessage.ClickedAddRange({ day })),
							on && iconButton(`Copy ${name}'s hours to the other days`, copyPath, AvailabilityEditorMessage.ClickedCopyDay({ day })),
						),
					)
				})),
			),
			h.section.attrs({ "aria-labelledby": "availability-overrides", ...sx(styles.section) }).children(
				h.h3.attrs({ id: "availability-overrides", ...sx(styles.heading) }).children(t(h, "availabilityEditor.dateOverrides")),
				h.p.attrs(sx(styles.hint)).children(t(h, "availabilityEditor.daysWithOtherHours")),
				value.overrides.length > 0 && h.ul.attrs(sx(styles.overrides)).children(value.overrides.map((o) => h.li.key(o.date).attrs(sx(styles.override)).children(
					h.div.attrs(sx(styles.range)).children(
						h.span.attrs(sx(styles.overrideDay)).children(longDate(o.date), o.date < today ? t(h, "availabilityEditor.past") : ""),
						o.ranges.length === 0
							? h.span.attrs(sx(styles.overrideHours)).children(t(h, "availabilityEditor.unavailable"))
							: o.ranges.map((r, index) => h.span.key(String(index)).attrs(sx(styles.range)).children(
								timeSelect(`${longDate(o.date)}, from`, r.start, 0, 1440 - step, (v) => AvailabilityEditorMessage.PickedOverrideTime({ date: o.date, index, edge: "start", value: v })),
								h.span.attrs({ "aria-hidden": "true", ...sx(styles.dash) }).children("–"),
								timeSelect(`${longDate(o.date)}, to`, r.end, step, 1440, (v) => AvailabilityEditorMessage.PickedOverrideTime({ date: o.date, index, edge: "end", value: v })),
							)),
					),
					iconButton(`Remove the override on ${longDate(o.date)}`, xPath, AvailabilityEditorMessage.ClickedRemoveOverride({ date: o.date })),
				))),
				model.adding === null
					? h.div.children(h.button.attrs({ type: "button", disabled: disabled ? "" : undefined, ...sx(...buttonStyle({ size: "sm" })) }).on("click", AvailabilityEditorMessage.ClickedAddOverride()).children(Glyph(h, plusPath), t(h, "availabilityEditor.addAnOverride")))
					: h.div.attrs({ role: "group", "aria-label": t(h, "availabilityEditor.newOverride"), ...sx(styles.adding) }).children(
						DatePicker(h, { key: "override-day", props: { label: t(h, "availabilityEditor.day"), value: model.adding.date, today, min: today, id: "availability-override-day", ...given("locale", localeOf(h, props.locale)) }, onEmit: { RequestedClose: () => undefined, RequestedChange: ({ value: v }) => AvailabilityEditorMessage.PickedOverrideDay({ value: v }) } }),
						Switch(h, { key: "override-off", checked: model.adding.off, label: t(h, "availabilityEditor.unavailableAllDay"), size: "sm", onToggle: (checked) => AvailabilityEditorMessage.ToggledOverrideOff({ checked }) }),
						h.div.attrs(sx(styles.row)).children(
							h.button.attrs({ type: "button", disabled: model.adding.date === null ? "" : undefined, ...sx(...buttonStyle({ size: "sm", tone: "primary" })) }).on("click", AvailabilityEditorMessage.ClickedSaveOverride()).children(model.adding.off ? t(h, "availabilityEditor.addDayOff") : t(h, "availabilityEditor.addThenSetHours")),
							h.button.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) }).on("click", AvailabilityEditorMessage.ClickedCancelOverride()).children(t(h, "availabilityEditor.cancel")),
						),
					),
			),
			h.section.attrs({ "aria-labelledby": "availability-rules", ...sx(styles.section) }).children(
				h.h3.attrs({ id: "availability-rules", ...sx(styles.heading) }).children(props.hoursOnly === true ? t(h, "availabilityEditor.timeZone") : t(h, "availabilityEditor.bookingRules")),
				h.div.attrs(sx(styles.grid)).children(
					TimeZonePicker(h, { key: "zone", props: { label: t(h, "availabilityEditor.timeZone"), value: value.timeZone, now: props.now, description: "The zone these hours are in.", ...given("locale", localeOf(h, props.locale)), ...(disabled ? { disabled } : {}) }, onEmit: { RequestedChange: ({ value: v }) => AvailabilityEditorMessage.PickedZone({ value: v }) } }),
					props.hoursOnly !== true && [
						numberField("minimumNotice", "Minimum notice", [0, 60, 120, 240, 720, 1440, 2880].map((n) => [String(n), minutes(n)] as const), String(value.minimumNotice), "The soonest a booking can start."),
						numberField("horizonDays", "Booking window", [["7", "1 week ahead"], ["14", "2 weeks ahead"], ["30", "30 days ahead"], ["60", "60 days ahead"], ["90", "90 days ahead"], ["", "No limit"]], value.horizonDays === undefined ? "" : String(value.horizonDays)),
						numberField("bufferBefore", "Buffer before", [0, 5, 10, 15, 30, 60].map((n) => [String(n), minutes(n)] as const), String(value.bufferBefore), "Free time kept before each booking."),
						numberField("bufferAfter", "Buffer after", [0, 5, 10, 15, 30, 60].map((n) => [String(n), minutes(n)] as const), String(value.bufferAfter), "Free time kept after each booking."),
					],
				),
			),
		)
	},
})
