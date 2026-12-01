import { Mount, UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import * as Agent from "../agent/Agent.ts"
import { sx } from "../Sx.ts"
import { color, font, radius, space } from "../tokens.stylex.ts"
import { titleOf } from "./Gallery.ts"
import { Item, Property } from "./Property.ts"
import { Empty } from "./States.ts"

// K-CALENDAR: records on a month of days, by a date field (a database's calendar view). The month is
// the app's (usually in the URL): Previous, Today and Next are real links the app prints, and each
// record is a link to its page (a button that asks to open it when it has no href). A native table:
// a caption-like heading, weekday column headers (Intl, in the locale's words), one row per week.
// Agents see the month's records and can open one or ask for another month.

export const CalendarProps = Schema.Struct({
	/** what these records are: "Tasks" */
	label: Schema.String,
	items: Schema.Array(Item),
	properties: Schema.Array(Property),
	/** the month shown, "2026-12" (see `monthOf`) */
	month: Schema.String,
	/** the date property records sit on; the first date property by default */
	dateKey: Schema.optional(Schema.String),
	/** the links to the months around this one, printed by the app (see `shiftMonth`) */
	links: Schema.optional(Schema.Struct({ previous: Schema.String, next: Schema.String, today: Schema.String })),
	/** today, "2026-12-03"; the device's date by default, read once the calendar is in the page */
	today: Schema.optional(Schema.String),
	/** the first day of the week, 0 (Sunday) to 6; Sunday by default */
	weekStart: Schema.optional(Schema.Number),
	locale: Schema.optional(Schema.String),
	agentId: Schema.optional(Schema.String),
})
export type CalendarProps = typeof CalendarProps.Type

// The month and its records come from props. `today` is the device's date when the app doesn't pass one.
// The view never reads the clock: a server or build-time render would bake in its own date and the client
// could disagree on hydration. So `init` leaves it null and the `ReadToday` mount, which runs only in the
// browser after hydration, fills it in. Until then no day is marked as today.
const CalendarModel = Schema.Struct({ today: Schema.NullOr(Schema.String) })
type CalendarModel = typeof CalendarModel.Type

export const CalendarMessage =UiSchema.TaggedEnum({
	ActivatedRecord: { item: Schema.String },
	ChoseMonth: { month: Schema.String },
	CompletedReadToday: { today: Schema.String },
})

export const CalendarEvents = UiSchema.TaggedEnum({
	/** a record without an href was clicked, or an agent opened one */
	RequestedOpen: { item: Schema.String },
	/** an agent asked for another month ("2027-01"); people follow the links */
	RequestedMonth: { month: Schema.String },
})

const pad = (n: number) => String(n).padStart(2, "0")
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/u

/** "2026-12" for a month; the current month when the text isn't one. */
export const monthOf = (text: string | undefined | null, now = new Date()): string =>
	text !== undefined && text !== null && MONTH.test(text) ? text : `${now.getFullYear()}-${pad(now.getMonth() + 1)}`

/** The month `by` months after `month` ("2026-12", 1 → "2027-01"). */
export const shiftMonth = (month: string, by: number): string => {
	const [y = 1970, m = 1] = month.split("-").map(Number)
	const d = new Date(Date.UTC(y, m - 1 + by, 1))
	return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`
}

const localToday = (now = new Date()) => `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`

/** Reads the device's date. A mount, so it never runs on the server and the first client render matches it. */
const ReadToday = Mount.make("Calendar.ReadToday", {}, (_node: HTMLElement) => Effect.sync(() => localToday()))

/** The weeks shown for a month: whole weeks from `weekStart`, each seven "YYYY-MM-DD" days. */
export const weeksOf = (month: string, weekStart = 0): ReadonlyArray<ReadonlyArray<string>> => {
	const [y = 1970, m = 1] = month.split("-").map(Number)
	const first = new Date(Date.UTC(y, m - 1, 1))
	const lead = (first.getUTCDay() - weekStart + 7) % 7
	const days = new Date(Date.UTC(y, m, 0)).getUTCDate()
	const count = Math.ceil((lead + days) / 7) * 7
	const start = Date.UTC(y, m - 1, 1 - lead)
	const all = Array.from({ length: count }, (_, i) => new Date(start + i * 86_400_000).toISOString().slice(0, 10))
	return Array.from({ length: count / 7 }, (_, w) => all.slice(w * 7, w * 7 + 7))
}

const dateProperty = (props: CalendarProps) =>
	props.properties.find((p) => (props.dateKey === undefined ? p.kind === "date" : p.key === props.dateKey))

/** Each record's day ("YYYY-MM-DD") on the date property; records without one are left out. */
const byDay = (props: CalendarProps, key: string) => {
	const days = new Map<string, Array<Item>>()
	for (const item of props.items) {
		const v = item.values[key]
		if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}/u.test(v)) continue
		const day = v.slice(0, 10)
		days.set(day, [...(days.get(day) ?? []), item])
	}
	return days
}

const SNAPSHOT_RECORDS = 20

const CalendarAgent = Agent.contract({
	component: "Calendar",
	message: CalendarMessage,
	id: (props: CalendarProps) => props.agentId ?? `calendar:${props.label}`,
	label: (_model: CalendarModel, props) => props.label,
	snapshot: {
		schema: Schema.Struct({
			month: Schema.String,
			dateField: Schema.NullOr(Schema.String),
			shown: Schema.Array(Schema.Struct({ id: Schema.String, title: Schema.String, date: Schema.String })),
			more: Schema.Number,
			undated: Schema.Number,
		}),
		from: (_model, props) => {
			const date = dateProperty(props)
			if (date === undefined) return { month: props.month, dateField: null, shown: [], more: 0, undated: props.items.length }
			const days = byDay(props, date.key)
			const inMonth = [...days.entries()]
				.filter(([day]) => day.startsWith(props.month))
				.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
				.flatMap(([day, items]) => items.map((i) => ({ id: i.id, title: titleOf(i), date: day })))
			const dated = [...days.values()].reduce((n, items) => n + items.length, 0)
			return {
				month: props.month,
				dateField: date.label,
				shown: inMonth.slice(0, SNAPSHOT_RECORDS),
				more: Math.max(0, inMonth.length - SNAPSHOT_RECORDS),
				undated: props.items.length - dated,
			}
		},
	},
	choices: (_model, props) => props.items.map((i) => ({ value: i.id, label: titleOf(i) })),
	actions: {
		ActivatedRecord: {
			description: "Open a record by id",
			check: (_model, props, m: { readonly item: string }) =>
				props.items.some((i) => i.id === m.item) ? undefined : `There's no record ${m.item}.`,
		},
		ChoseMonth: {
			description: 'Show another month, "YYYY-MM"',
			check: (_model, _props, m: { readonly month: string }) =>
				MONTH.test(m.month) ? undefined : `${m.month} isn't a month like 2026-12.`,
			settled: (_model, props, m: { readonly month: string }) => props.month === m.month,
		},
	},
})

const line = { borderWidth: 1, borderStyle: "solid", borderColor: color.line } as const

const styles = stylex.create({
	root: { display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0, padding: space.lg, gap: space.md },
	head: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: space.md },
	title: { margin: 0, marginInlineEnd: "auto", fontSize: font.lg, fontWeight: 600, letterSpacing: "-0.01em", color: color.fg },
	nav: {
		display: "inline-flex",
		alignItems: "center",
		height: 28,
		paddingInline: space.md,
		borderRadius: radius.md,
		color: { default: color.muted, ":hover": color.fg },
		fontSize: font.sm,
		fontWeight: 500,
		textDecoration: "none",
		backgroundColor: { default: "transparent", ":hover": color.hover },
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	table: {
		width: "100%",
		flexGrow: 1,
		tableLayout: "fixed",
		borderCollapse: "collapse",
	},
	weekday: {
		paddingBlock: space.sm,
		fontSize: font.xs,
		fontWeight: 500,
		color: color.muted,
		textAlign: "start",
		paddingInline: space.sm,
	},
	day: {
		...line,
		height: 96,
		padding: space.xs,
		verticalAlign: "top",
		backgroundColor: color.panel,
		overflow: "hidden",
	},
	outside: { backgroundColor: color.raised },
	outsideNumber: { color: color.faint },
	number: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		minWidth: 20,
		height: 20,
		boxSizing: "border-box",
		paddingInline: space.xs,
		marginBottom: space.xxs,
		borderRadius: radius.full,
		fontSize: font.xs,
		fontWeight: 500,
		fontVariantNumeric: "tabular-nums",
		color: color.muted,
	},
	today: { backgroundColor: color.fg, color: color.accentFg, fontWeight: 600 },
	chips: { display: "flex", flexDirection: "column", gap: space.xxs, margin: 0, padding: 0, listStyle: "none" },
	chip: {
		display: "block",
		width: "100%",
		boxSizing: "border-box",
		height: 20,
		lineHeight: "20px",
		paddingInline: space.sm,
		paddingBlock: 0,
		borderWidth: 0,
		borderRadius: radius.sm,
		fontFamily: "inherit",
		fontSize: font.xs,
		textAlign: "start",
		color: color.fg,
		textDecoration: "none",
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap",
		cursor: "pointer",
		backgroundColor: { default: color.raised, ":hover": color.selected },
		boxShadow: `inset 0 0 0 1px ${color.line}`,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
})

/** A month of days with each record on its date, and links to the months around it. */
export const Calendar = Html.component({
	name: "Calendar",
	props: CalendarProps,
	model: CalendarModel,
	message: CalendarMessage,
	events: CalendarEvents,
}).make({
	init: () => ({ today: null }),
	subscriptions: ($) => [CalendarAgent($)],
	update: {
		ActivatedRecord: ($, { item }) =>
			$.props.items.some((i) => i.id === item) ? $.emit(CalendarEvents.RequestedOpen({ item })) : $.model,
		ChoseMonth: ($, { month }) =>
			MONTH.test(month) && month !== $.props.month ? $.emit(CalendarEvents.RequestedMonth({ month })) : $.model,
		CompletedReadToday: ($, { today }) => $.evolve({ today }),
	},
	view: (h, model) => {
		const props = h.props
		const date = dateProperty(props)
		if (date === undefined) {
			return Empty(h, {
				title: "No date field",
				hint: "A calendar places records on a date field. Add one to see these records by date.",
			})
		}
		const today = props.today ?? model.today
		// a month that isn't one falls back to today's; before the date is known, to January 1970
		const month = MONTH.test(props.month) ? props.month : (today?.slice(0, 7) ?? "1970-01")
		const weekStart = Math.min(6, Math.max(0, Math.trunc(props.weekStart ?? 0)))
		const weeks = weeksOf(month, weekStart)
		const days = byDay(props, date.key)
		const [y = 1970, m = 1] = month.split("-").map(Number)
		const title = new Intl.DateTimeFormat(props.locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(
			new Date(Date.UTC(y, m - 1, 1)),
		)
		const weekday = (style: "short" | "long") => new Intl.DateTimeFormat(props.locale, { weekday: style, timeZone: "UTC" })
		const dayLabel = new Intl.DateTimeFormat(props.locale, { dateStyle: "full", timeZone: "UTC" })
		const titleId = h.id("calendar-title")
		return h.section.attrs({ "aria-label": `${props.label} by ${date.label}`, ...sx(styles.root) }).children(
			h.div.attrs(sx(styles.head)).children(
				h.h2.attrs({ id: titleId, ...sx(styles.title) }).children(title),
				props.links !== undefined && [
					h.a.attrs({ href: props.links.previous, "aria-label": "Previous month", ...sx(styles.nav) }).children("← Previous"),
					h.a.attrs({ href: props.links.today, ...sx(styles.nav) }).children("Today"),
					h.a.attrs({ href: props.links.next, "aria-label": "Next month", ...sx(styles.nav) }).children("Next →"),
				],
			),
			h.table
				.attrs({ "aria-labelledby": titleId, ...sx(styles.table) })
				.onMount(ReadToday({}).pipe(Mount.map((today) => CalendarMessage.CompletedReadToday({ today }))))
				.children(
				h.thead.children(
					h.tr.children(
						...weeks[0]!.map((day) => {
							const d = new Date(`${day}T00:00:00Z`)
							return h.th
								.key(`h-${d.getUTCDay()}`)
								.attrs({ scope: "col", abbr: weekday("long").format(d), ...sx(styles.weekday) })
								.children(weekday("short").format(d))
						}),
					),
				),
				h.tbody.children(
					...weeks.map((week) =>
						h.tr.key(week[0]!).children(
							...week.map((day) => {
								const records = days.get(day) ?? []
								const d = new Date(`${day}T00:00:00Z`)
								return h.td
									.key(day)
									.attrs(sx(styles.day, !day.startsWith(month) && styles.outside))
									.children(
										h.time
											.attrs({
												datetime: day,
												"aria-label": dayLabel.format(d),
												"aria-current": day === today ? "date" : undefined,
												...sx(styles.number, !day.startsWith(month) && styles.outsideNumber, day === today && styles.today),
											})
											.children(String(d.getUTCDate())),
										records.length > 0 &&
											h.ul.attrs(sx(styles.chips)).children(
												...records.map((item) =>
													h.li
														.key(item.id)
														.children(
															item.href === undefined
																? h.button
																		.attrs({ type: "button", ...sx(styles.chip) })
																		.on("click", CalendarMessage.ActivatedRecord({ item: item.id }))
																		.children(titleOf(item))
																: h.a.attrs({ href: item.href, ...sx(styles.chip) }).children(titleOf(item)),
														),
												),
											),
									)
							}),
						),
					),
				),
			),
		)
	},
})
