import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { addDays, epochDay, type IsoDate, wallTime } from "../dates/DateMath.ts"
import { sx } from "../Sx.ts"
import { color, corner, density, font, motion, space, stroke, weight, leading } from "../tokens.stylex.ts"
import { eventAnchor, millis, type Occurrence } from "./Events.ts"
import { allDayRange, dayStart } from "./Layout.ts"
import { eventTints } from "./TimeGrid.ts"
import { anchorName } from "../Anchor.ts"
import { labels, localeOf, localeSource, timeZoneOf } from "../Locale.ts"
import { agendaLabels } from "../locale/en/agenda.ts"

const { t } = labels(agendaLabels)

// Agenda: what's coming, as a list grouped by day. Each day says when it is ("Today", "Tomorrow",
// then the date) and lists its events in order: all-day ones first, then each with its times, place
// and a mark for a repeat. An event over several days shows on each, saying which day of how many it
// is. Days with nothing are left out; a period with nothing says so and offers the next step. Every
// event is a button that asks to open it.
//
//   Agenda(h, { occurrences, from: today, days: 14, timeZone, now, onOpen: (id) => Msg.OpenedEvent({ id }) })

export interface AgendaOptions<M, E extends View.Input<M, unknown>> {
	readonly occurrences: ReadonlyArray<Occurrence>
	/** the first day listed, and how many */
	readonly from: IsoDate
	readonly days: number
	/** the zone days and times read in */
	readonly timeZone: string
	/** the app's current instant (ISO) */
	readonly now: string
	readonly locale?: string | undefined
	readonly hour12?: boolean | undefined
	readonly onOpen: (occurrence: string) => M
	/** the occurrence whose details are open */
	readonly selected?: string | null | undefined
	/** what an empty period shows under "Nothing scheduled": a button to add an event */
	readonly empty?: E | undefined
	/** names the list: "Upcoming" */
	readonly label?: string | undefined
}

const styles = stylex.create({
	list: { margin: 0, padding: 0, listStyle: "none", display: "grid", containerType: "inline-size", inlineSize: "100%" },
	day: { display: "grid" },
	dayHead: {
		position: "sticky", insetBlockStart: 0, zIndex: 1, display: "flex", alignItems: "baseline", gap: space.sm, margin: 0,
		paddingBlock: space.sm, paddingInline: space.lg, backgroundColor: color.panel, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg,
		borderBlockEndWidth: stroke.hairline, borderBlockEndStyle: "solid", borderBlockEndColor: color.line,
	},
	dayWhen: { color: color.muted, fontWeight: weight.medium },
	today: { color: color.accent },
	events: { margin: 0, padding: 0, listStyle: "none", display: "grid", paddingBlock: space.xs },
	row: {
		display: "grid", gridTemplateColumns: { default: "5.5rem 4px minmax(0, 1fr)", "@container (max-width: 360px)": "4.5rem 4px minmax(0, 1fr)" }, alignItems: "start",
		columnGap: space.md, inlineSize: "100%", boxSizing: "border-box", minBlockSize: { default: `calc(${density.row} + 8px)`, "@media (pointer: coarse)": 52 },
		paddingBlock: space.sm, paddingInline: space.lg, borderWidth: 0, backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } },
		color: color.fg, fontFamily: "inherit", textAlign: "start", cursor: "pointer",
		transitionProperty: "background-color", transitionDuration: motion.fast,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	selected: { backgroundColor: { default: color.selected, "@media (hover: hover) and (pointer: fine)": color.selected } },
	past: { color: color.muted },
	time: { display: "grid", fontSize: font.xs, lineHeight: leading.prose, color: color.muted, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	timeEnd: { color: color.faint },
	bar: { alignSelf: "stretch", borderRadius: corner.pill, minBlockSize: 18, borderInlineStartWidth: 4, borderInlineStartStyle: "solid" },
	main: { display: "grid", gap: space.xxs, minWidth: 0 },
	title: { fontSize: font.sm, fontWeight: weight.semibold, lineHeight: leading.label, overflowWrap: "anywhere" },
	meta: { fontSize: font.xs, color: color.muted, lineHeight: leading.body, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	declined: { textDecoration: "line-through" },
	empty: { display: "grid", justifyItems: "center", gap: space.md, paddingBlock: space.xxl, paddingInline: space.lg, textAlign: "center" },
	emptyTitle: { margin: 0, fontSize: font.base, fontWeight: weight.semibold },
	emptyHint: { margin: 0, fontSize: font.sm, color: color.muted },
})

interface Entry {
	readonly occurrence: Occurrence
	readonly allDay: boolean
	/** "Day 2 of 3" for a stay over several days */
	readonly part: string | null
	readonly start: number
}

/** The occurrences under each day they touch, in `zone`, from `from` for `days` days. */
export const agendaDays = (occurrences: ReadonlyArray<Occurrence>, from: IsoDate, days: number, zone: string): ReadonlyArray<{ readonly day: IsoDate; readonly entries: ReadonlyArray<Entry> }> => {
	const out: Array<{ day: IsoDate; entries: Array<Entry> }> = []
	for (let i = 0; i < days; i++) {
		const day = addDays(from, i)
		const lo = dayStart(day, zone)
		const hi = dayStart(addDays(day, 1), zone)
		const entries: Array<Entry> = []
		for (const o of occurrences) {
			const range = allDayRange(o, zone)
			if (range !== null) {
				if (day < range.start || day > range.end) continue
				const total = epochDay(range.end) - epochDay(range.start) + 1
				entries.push({ occurrence: o, allDay: true, part: total > 1 ? `Day ${epochDay(day) - epochDay(range.start) + 1} of ${total}` : null, start: lo })
				continue
			}
			const start = millis(o.start)
			const end = millis(o.end)
			if (!(start < hi && (end > lo || (start === end && start >= lo)))) continue
			entries.push({ occurrence: o, allDay: false, part: start < lo ? "Continues" : null, start: Math.max(start, lo) })
		}
		entries.sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start - b.start || a.occurrence.title.localeCompare(b.occurrence.title))
		if (entries.length > 0) out.push({ day, entries })
	}
	return out
}

/** A list of the days ahead with their events. */
export const Agenda = <M, E extends View.Input<M, unknown> = []>(h: Html.H<M>, options: AgendaOptions<M, E>) => {
	const zone = timeZoneOf(h, options.timeZone)
	const nowMs = millis(options.now)
	const today = wallTime(nowMs, zone).date
	const groups = agendaDays(options.occurrences, options.from, options.days, zone)
	const hours = { hour: "numeric", minute: "2-digit", timeZone: zone, ...(options.hour12 === undefined ? {} : { hour12: options.hour12 }) } as const
	const time = new Intl.DateTimeFormat(localeOf(h, options.locale), hours)
	const dateLabel = new Intl.DateTimeFormat(localeOf(h, options.locale), { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" })
	const relative = new Intl.RelativeTimeFormat(localeOf(h, options.locale), { numeric: "auto" })
	const say = (day: IsoDate) => {
		const diff = epochDay(day) - epochDay(today)
		if (diff === 0 || diff === 1 || diff === -1) {
			const word = relative.format(diff, "day")
			return word.charAt(0).toLocaleUpperCase(localeOf(h, options.locale)) + word.slice(1)
		}
		return null
	}
	if (groups.length === 0) {
		return h.div.attrs({ role: "status", ...sx(styles.empty) }).children(
			h.p.attrs(sx(styles.emptyTitle)).children(t(h, "agenda.nothingScheduled")),
			h.p.attrs(sx(styles.emptyHint)).children(options.days === 1 ? t(h, "agenda.thisDayIsFree") : t(h, "agenda.theNextDaysDays", { days: options.days })),
			options.empty,
		)
	}
	return h.ol.attrs({ "aria-label": options.label ?? t(h, "agenda.agenda"), ...sx(styles.list) }).children(
		groups.map(({ day, entries }) => {
			const word = say(day)
			const dateText = dateLabel.format(epochDay(day) * 86_400_000)
			return h.li.key(day).attrs(sx(styles.day)).children(
				h.h3.attrs(sx(styles.dayHead, day === today && styles.today)).children(
					h.time.attrs({ datetime: day }).children(word ?? dateText),
					word !== null && h.span.attrs(sx(styles.dayWhen)).children(dateText),
				),
				h.ul.attrs(sx(styles.events)).children(entries.map((entry) => {
					const o = entry.occurrence
					const past = millis(o.end) <= nowMs && o.allDay !== true
					const meta = [entry.part, o.location, o.video === undefined ? null : "Video call", o.repeats === true ? "Repeats" : null].filter((x): x is string => x !== null && x !== undefined && x !== "")
					const start = entry.allDay ? "All day" : entry.part === "Continues" ? "Until" : time.format(millis(o.start))
					const end = entry.allDay ? null : entry.part === "Continues" ? time.format(millis(o.end)) : time.format(millis(o.end))
					return h.li.key(o.id).children(
						h.button.attrs({
							type: "button",
							"aria-expanded": options.selected === o.id ? "true" : undefined,
							"data-tg-occurrence": o.id,
							...sx(styles.row, options.selected === o.id && styles.selected, options.selected === o.id && anchorName(eventAnchor), past && styles.past),
						}).on("click", options.onOpen(o.id)).children(
							h.span.attrs(sx(styles.time)).children(h.span.children(start), end !== null && h.span.attrs(sx(styles.timeEnd)).children(end)),
							h.span.attrs({ "aria-hidden": "true", ...sx(styles.bar, eventTints[o.color ?? "blue"]) }),
							h.span.attrs(sx(styles.main)).children(
								h.span.attrs(sx(styles.title, o.response === "declined" && styles.declined)).children(o.title === "" ? t(h, "agenda.untitledEvent") : o.title),
								meta.length > 0 && h.span.attrs(sx(styles.meta)).children(meta.join(" · ")),
							),
						),
					)
				})),
			)
		}),
	)
}
