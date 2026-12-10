import { UiSchema } from "effect/ui"
import { iconStroke } from "./IconStroke.ts"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { DatePicker } from "./DatePicker.ts"
import { sx, liveRegion, visuallyHidden } from "./Sx.ts"
import { TimePicker } from "./TimePicker.ts"
import { localZoneOf, TimeZonePicker } from "./TimeZonePicker.ts"
import { tint } from "./tints.stylex.ts"
import { color, corner, font, space, weight } from "./tokens.stylex.ts"
import {
	describeZone,
	formatDate,
	formatTimeOfDay,
	instantMillis,
	isoInstant,
	IsoDate,
	IsoDateTime,
	isIsoDate,
	isIsoTime,
	TimeZoneId,
	UnavailableDates,
	wallTime,
	zonedInstant,
	zoneCity,
} from "./dates/DateMath.ts"
import { labels, localeSource, withLocale } from "./Locale.ts"
import { dateTimePickerLabels } from "./locale/en/dateTimePicker.ts"

const { t } = labels(dateTimePickerLabels)

// DateTimePicker: a day, a time and, when it matters, a time zone: a meeting, a booking, a release.
// The value is the wall-clock time in `timeZone` ("2026-12-04T09:30"), and every pick also reports
// the instant it names, so the app stores one unambiguous moment. On the night the clocks change, a
// time that doesn't happen moves to the one that does and a time that happens twice is the first;
// either way a note says so. When the zone isn't the reader's, a note gives the time in theirs.
//
//   DateTimePicker(h, {
//     props: { label: "Starts", value: model.start, timeZone: model.zone, now: model.now, zonePicker: true },
//     onEmit: { RequestedChange: ({ value, timeZone }) => Msg.PickedStart({ value, timeZone }) },
//   })

const styles = stylex.create({
	// a container, so the day and the time sit side by side only where there's room
	root: { display: "grid", gap: space.sm, inlineSize: "100%", minInlineSize: 0, margin: 0, padding: 0, borderWidth: 0, containerType: "inline-size" },
	notes: { display: "grid", gap: space.sm },
	legend: { padding: 0, marginBottom: space.sm, fontWeight: weight.semibold, fontSize: font.sm, color: color.fg },
	// the day and the time side by side, and stacked in a narrow column
	row: {
		display: "grid",
		gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 26rem)": "minmax(0, 3fr) minmax(0, 2fr)" },
		gap: space.md,
		alignItems: "start",
	},
	note: {
		display: "flex",
		gap: space.sm,
		margin: 0,
		paddingBlock: space.sm,
		paddingInline: space.md,
		borderRadius: `calc(${corner.card} - 4px)`,
		backgroundColor: color.raised,
		fontSize: font.sm,
		color: color.muted,
		fontVariantNumeric: "tabular-nums",
	},
	warn: { color: color.warning, backgroundColor: tint.warningWash },
	noteIcon: { flexShrink: 0, marginTop: 2 },
})

export const DateTimePickerProps = /* @__PURE__ */ Schema.Struct({
	/** the wall-clock time in `timeZone`, as YYYY-MM-DDTHH:mm, or null for none */
	value: Schema.NullOr(IsoDateTime),
	/** the zone the value is in; the reader's when left out */
	timeZone: Schema.optional(TimeZoneId),
	/** the app's current instant (ISO): today, and each zone's offset, come from it */
	now: Schema.String,
	/** show the time zone menu */
	zonePicker: Schema.optional(Schema.Boolean),
	/** the reader's own zone, for the note and the zone list; the browser's when left out */
	localZone: Schema.optional(TimeZoneId),
	locale: Schema.optional(Schema.String),
	/** names the group: "Starts", "Delivery" */
	label: Schema.String,
	hideLabel: Schema.optional(Schema.Boolean),
	/** minutes between the times listed; 30 by default */
	step: Schema.optional(Schema.Int),
	hour12: Schema.optional(Schema.Boolean),
	min: Schema.optional(IsoDate),
	max: Schema.optional(IsoDate),
	unavailable: Schema.optional(UnavailableDates),
	/** the app's message about the value */
	error: Schema.optional(Schema.NullOr(Schema.String)),
	id: Schema.optional(Schema.String),
	disabled: Schema.optional(Schema.Boolean),
	readOnly: Schema.optional(Schema.Boolean),
})
export type DateTimePickerProps = typeof DateTimePickerProps.Type

const DateTimePickerModel = /* @__PURE__ */ Schema.Struct({
	/** a day or a time picked while the other is still missing */
	date: Schema.NullOr(Schema.String),
	time: Schema.NullOr(Schema.String),
	/** a time the clocks skip, and the one it became, for the note */
	moved: Schema.NullOr(Schema.Struct({ from: Schema.String, to: Schema.String })),
})

const DateTimePickerMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	PickedDate: { value: Schema.NullOr(Schema.String) },
	PickedTime: { value: Schema.NullOr(Schema.String) },
	PickedZone: { value: Schema.String },
})
type DateTimePickerMessage = typeof DateTimePickerMessage.Type

export const DateTimePickerEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/**
	 * a new day, time or zone: store `value` and `timeZone`; `instant` is the moment they name, as an
	 * ISO timestamp in UTC (null while the value is)
	 */
	RequestedChange: { value: Schema.NullOr(IsoDateTime), timeZone: TimeZoneId, instant: Schema.NullOr(Schema.String) },
})

const idOf = (props: DateTimePickerProps) => props.id ?? `when-${props.label.toLowerCase().replaceAll(/[^a-z0-9]+/gu, "-")}`
const zoneOf = (props: DateTimePickerProps) => props.timeZone ?? localZoneOf(props)

const split = (value: string | null) =>
	value === null ? { date: null, time: null } : { date: value.slice(0, 10), time: value.slice(11, 16) }

/** The instant a day and time name in a zone, and what happened on a night the clocks changed. */
export const resolveDateTime = (date: IsoDate, time: string, zone: TimeZoneId) => {
	const at = zonedInstant(date, time, zone)
	const wall = wallTime(at.epochMillis, zone)
	return { ...at, instant: isoInstant(at.epochMillis), wall: `${wall.date}T${wall.time}` }
}

export const DateTimePicker = /* @__PURE__ */ Html.component({
	name: "DateTimePicker",
	props: DateTimePickerProps,
	model: DateTimePickerModel,
	message: DateTimePickerMessage,
	events: DateTimePickerEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({ date: null, time: null, moved: null }),
	update: ($, message: DateTimePickerMessage) => {
		const p = withLocale($, $.props)
		const zone = zoneOf(withLocale($, p))
		const current = split(p.value)
		const emit = (date: string | null, time: string | null, timeZone: TimeZoneId) => {
			if (date === null && time === null) {
				const cleared = $.evolve({ date: null, time: null, moved: null })
				return p.value === null ? cleared : cleared.emit(DateTimePickerEvents.RequestedChange({ value: null, timeZone, instant: null }))
			}
			if (date === null || time === null || !isIsoDate(date) || !isIsoTime(time)) return $.evolve({ date, time })
			// a time the clocks skip becomes the one that happens: the value says what will occur
			const resolved = resolveDateTime(date, time, timeZone)
			return $.evolve({ date: null, time: null, moved: resolved.gap ? { from: `${date}T${time}`, to: resolved.wall } : null })
				.emit(DateTimePickerEvents.RequestedChange({ value: resolved.wall, timeZone, instant: resolved.instant }))
		}
		switch (message._tag) {
			case "PickedDate":
				return emit(message.value, $.model.time ?? current.time, zone)
			case "PickedTime":
				return emit($.model.date ?? current.date, message.value, zone)
			case "PickedZone":
				return emit($.model.date ?? current.date, $.model.time ?? current.time, message.value)
		}
	},
	view: (h, model) => {
		const p = withLocale(h, h.props)
		const id = idOf(p)
		const zone = zoneOf(withLocale(h, p))
		const local = localZoneOf(p)
		const nowMillis = instantMillis(p.now) ?? 0
		const today = wallTime(nowMillis, zone).date
		const current = split(p.value)
		const date = model.date ?? current.date
		const time = model.time ?? current.time
		const resolved = date !== null && time !== null && isIsoDate(date) && isIsoTime(time) ? resolveDateTime(date, time, zone) : null
		const hour12 = p.hour12
		const say = (t: string) => formatTimeOfDay(t, p.locale, hour12)
		const day = (d: string) => formatDate(d, p.locale, { weekday: "short", month: "short", day: "numeric" })
		const city = zoneCity(zone).city
		const notes: Array<{ readonly text: string; readonly warn: boolean }> = []
		if (resolved !== null && date !== null && time !== null) {
			const moved = model.moved !== null && model.moved.to === `${date}T${time}` ? model.moved.from.slice(11) : resolved.gap ? time : null
			if (moved !== null) notes.push({ text: t(h, "dateTimePicker.sayDoesnTHappen", { say: say(moved), day: day(date), city, say2: say(resolved.wall.slice(11)) }), warn: true })
			if (resolved.repeated) {
				const name = describeZone(zone, resolved.epochMillis, p.locale).abbreviation
				notes.push({ text: t(h, "dateTimePicker.sayHappensTwiceOn", { say: say(time), day: day(date), city, name }), warn: true })
			}
			if (zone !== local) {
				const there = wallTime(resolved.epochMillis, local)
				notes.push({ text: t(h, "dateTimePicker.thatSDaySay", { day: day(there.date), say: say(there.time), city: zoneCity(local).city }), warn: false })
			}
		}
		const shared = {
			...(p.locale === undefined ? {} : { locale: p.locale }),
			...(p.disabled === undefined ? {} : { disabled: p.disabled }),
			...(p.readOnly === undefined ? {} : { readOnly: p.readOnly }),
		}
		const missing = p.error == null && (model.date !== null) !== (model.time !== null) && p.value === null
		return h.fieldset.attrs({ id, "aria-describedby": notes.length > 0 ? `${id}-notes` : undefined, ...sx(styles.root) }).children(
			h.legend.attrs(sx(styles.legend, p.hideLabel && visuallyHidden)).children(p.label),
			h.div.attrs(sx(styles.row)).children(
				DatePicker(h, {
					key: "date",
					props: {
						label: t(h, "dateTimePicker.date"),
						id: `${id}-date`,
						value: date !== null && isIsoDate(date) ? date : null,
						today,
						...shared,
						...(p.min === undefined ? {} : { min: p.min }),
						...(p.max === undefined ? {} : { max: p.max }),
						...(p.unavailable === undefined ? {} : { unavailable: p.unavailable }),
						...(p.error == null ? {} : { error: p.error }),
						...(missing && model.date === null ? { error: "Pick a day too." } : {}),
					},
					onEmit: { RequestedClose: () => undefined, RequestedChange: ({ value }) => DateTimePickerMessage.PickedDate({ value }) },
				}),
				TimePicker(h, {
					key: "time",
					props: {
						label: t(h, "dateTimePicker.time"),
						id: `${id}-time`,
						// a time the clocks skip shows as the one it becomes
						value: resolved !== null && resolved.gap ? resolved.wall.slice(11) : time !== null && isIsoTime(time) ? time : null,
						step: p.step ?? 30,
						...shared,
						...(hour12 === undefined ? {} : { hour12 }),
						...(missing && model.time === null ? { error: "Pick a time too." } : {}),
					},
					onEmit: { RequestedChange: ({ value }) => DateTimePickerMessage.PickedTime({ value }) },
				}),
			),
			p.zonePicker === true &&
				TimeZonePicker(h, {
					key: "zone",
					props: {
						label: t(h, "dateTimePicker.timeZone"),
						id: `${id}-zone`,
						value: zone,
						now: resolved?.instant ?? p.now,
						localZone: local,
						...(p.locale === undefined ? {} : { locale: p.locale }),
						...(p.disabled === undefined ? {} : { disabled: p.disabled }),
					},
					onEmit: { RequestedChange: ({ value }) => DateTimePickerMessage.PickedZone({ value }) },
				}),
			h.div.attrs({ id: `${id}-notes`, "aria-live": "polite", ...sx(liveRegion.quiet, styles.notes) }).children(
					notes.length > 0 ? notes.map((note, i) =>
						h.p.key(String(i)).attrs(sx(styles.note, note.warn && styles.warn)).children(
							h.svg.attrs({ width: "14", height: "14", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "aria-hidden": "true", ...sx(iconStroke.w150, styles.noteIcon) }).children(
								h.path.attrs({ d: note.warn ? "M8 5.5v3M8 11h.01M7.1 2.6 1.6 12a1 1 0 0 0 .9 1.5h11a1 1 0 0 0 .9-1.5L8.9 2.6a1 1 0 0 0-1.8 0z" : "M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12zM8 7.5V11M8 5h.01" }),
							),
							h.span.children(note.text),
						),
					) : null,
				),
		)
	},
})
