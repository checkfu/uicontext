import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { Outcome } from "./domain/Outcome.ts"
import { Item, Property, RecordViewEvents, type Value, ViewInput, viewOf, visibleFields } from "./domain/Record.ts"
import { type Edit, fieldLocked, filterItems, readValue, recordName, shownEdit, sortItems } from "./domain/RecordQuery.ts"

// The calendar's shared rules, with no host: its props and events, the month's weeks, each record's
// day with moves in flight, and what a move asks for. The browser draws a month table with drag and
// keys (./Calendar.ts); a phone a month grid and the picked day's records (./native/Calendar.ts).

export const CalendarProps = /* @__PURE__ */ Schema.Struct({
	/** what these records are: "Tasks" */
	label: Schema.String,
	/** the records to show, in the order the app gives them */
	records: Schema.Array(Item),
	/** the fields the records share: their kinds, choices and formats */
	fields: Schema.Array(Property),
	/** how records show: `start` is the date field they sit on (the first date field by default), with `filter`, `sort` and `hidden` */
	view: Schema.optional(ViewInput),
	/** the fields a chip shows before its title, as marks; the first visible select field by default. A date with a time shows the time first */
	chip: Schema.optional(Schema.Array(Schema.String)),
	/** the month shown, "2026-12" (see `monthOf`) */
	month: Schema.String,
	/** the links to the months around this one, printed by the app (see `shiftMonth`); without them the buttons ask with `RequestedMonth` */
	links: Schema.optional(Schema.Struct({ previous: Schema.String, next: Schema.String, today: Schema.String })),
	/** draw the month's title, Previous, Today and Next above it; true by default. Off when the app draws its own (the title stays for screen readers) */
	controls: Schema.optional(Schema.Boolean),
	/** today, "2026-12-03"; the device's date by default, read once the calendar is in the page */
	today: Schema.optional(Schema.String),
	/** the first day of the week, 0 (Sunday) to 6; Sunday by default */
	weekStart: Schema.optional(Schema.Number),
	/** how many chips a day shows before "N more"; 3 by default */
	perDay: Schema.optional(Schema.Number),
	/** how tightly days sit: `comfortable` (the default) or `compact`, with shorter days and less padding */
	density: Schema.optional(Schema.Literals(["comfortable", "compact"])),
	/** each day's number becomes a button with this label ("New task"), asking for a record on that day */
	create: Schema.optional(Schema.String),
	/** why records can't be rescheduled here: "You can view this calendar, not edit it" */
	readOnly: Schema.optional(Schema.String),
	/** how each requested change settled: pending, accepted, or refused with a reason */
	outcomes: Schema.optional(Schema.Array(Outcome)),
	/** the locale numbers and dates are formatted in; the browser's by default */
	locale: Schema.optional(Schema.String),
	/** the id agents know this view by; the label by default */
	agentId: Schema.optional(Schema.String),
})
export type CalendarProps = typeof CalendarProps.Type

/** What a calendar asks of its host: to open, reschedule or add a record, or show another month. */
export const CalendarEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** a record moved to another day, by drag or arrow key; answer through `outcomes` with the same `request` */
	RequestedEdit: RecordViewEvents.RequestedEdit,
	/** open the record's page: `$.run(Router.push(AppRoute, AppRoute.Deal({ params: { id: item } })))` */
	RequestedOpen: RecordViewEvents.RequestedOpen,
	/** a new record from a day's add button: `values` holds that day under the view's `start` key */
	RequestedCreate: RecordViewEvents.RequestedCreate,
	/** asks for another month ("2027-01"): from Previous, Today or Next, PageUp or PageDown, or an agent */
	RequestedMonth: { month: Schema.String },
})

const pad = (n: number) => String(n).padStart(2, "0")
export const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/u
export const DAY_TEXT = /^\d{4}-\d{2}-\d{2}/u

/** "2026-12" for a month; the current month when the text isn't one. */
export const monthOf = (text: string | undefined | null, now = new Date()): string =>
	text !== undefined && text !== null && MONTH.test(text) ? text : `${now.getFullYear()}-${pad(now.getMonth() + 1)}`

/** The device's date, "2026-12-03". */
export const localToday = (now = new Date()) => `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`

/** The month `by` months after `month` ("2026-12", 1 → "2027-01"). */
export const shiftMonth = (month: string, by: number): string => {
	const [y = 1970, m = 1] = month.split("-").map(Number)
	const d = new Date(Date.UTC(y, m - 1 + by, 1))
	return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`
}

/** The day `by` days after `day` ("2026-12-31", 1 → "2027-01-01"). */
export const shiftDay = (day: string, by: number): string =>
	new Date(Date.parse(`${day.slice(0, 10)}T00:00:00Z`) + by * 86_400_000).toISOString().slice(0, 10)

/** A date value moved to `day`, keeping its time of day: "2026-12-04T15:00" → "2026-12-08T15:00". */
export const onDay = (value: Value, day: string): string =>
	typeof value === "string" && DAY_TEXT.test(value) ? `${day}${value.slice(10)}` : day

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

export const dateProperty = (props: CalendarProps) => {
	const start = props.view?.start
	return props.fields.find((p) => (start === undefined ? p.kind === "date" : p.key === start))
}

/** The edits in flight a calendar shows. */
export interface CalendarState {
	readonly pending: ReadonlyArray<Edit>
}

/** A record's date as shown: a pending move's, or the app's. */
export const shownDate = (state: CalendarState, props: CalendarProps, item: Item, key: string): Value => {
	const shown = shownEdit(state.pending, props.outcomes, item, key)
	return shown._tag === "Pending" ? shown.value : readValue(item, key)
}

/** The records the view's filter lets through, in its order. */
export const shownRecords = (props: CalendarProps) => {
	const view = viewOf(props.view, "calendar")
	return sortItems(filterItems(props.records, view.filter, props.fields), props.fields, view.sort, props.locale)
}

/** The fields a chip shows after its title. */
export const chipFields = (props: CalendarProps, date: Property) => {
	const visible = visibleFields(props.fields, viewOf(props.view, "calendar")).filter((f) => f.key !== date.key)
	if (props.chip === undefined) return visible.filter((f) => f.kind === "select").slice(0, 1)
	return props.chip.flatMap((key) => visible.filter((f) => f.key === key))
}

/** Each record's day ("YYYY-MM-DD") on the date field, moves in flight included; records without one are left out. */
export const byDay = (state: CalendarState, props: CalendarProps, key: string) => {
	const days = new Map<string, Array<Item>>()
	for (const item of shownRecords(props)) {
		const v = shownDate(state, props, item, key)
		if (typeof v !== "string" || !DAY_TEXT.test(v)) continue
		const day = v.slice(0, 10)
		days.set(day, [...(days.get(day) ?? []), item])
	}
	return days
}

/** Why a record can't be rescheduled here, or undefined when it can. */
export const lockedReason = (props: CalendarProps, item: Item, date: Property) =>
	props.readOnly ?? item.locked ?? fieldLocked(date) ?? item.cells?.[date.key]?.locked

/** A move of a record to `day`: the edit to ask for and the sentence that says so, or null when the
 * record is locked, has no date field, or is already on that day. A date's time of day stays. */
export const planReschedule = (
	state: CalendarState,
	props: CalendarProps,
	move: { readonly item: string; readonly day: string; readonly request: string; readonly locale: string | undefined },
): { readonly edit: Edit; readonly said: string } | null => {
	const item = props.records.find((i) => i.id === move.item)
	const date = dateProperty(props)
	if (item === undefined || date === undefined || lockedReason(props, item, date) !== undefined) return null
	const current = shownDate(state, props, item, date.key)
	const value = onDay(current, move.day)
	if (current === value) return null
	const dayName = new Intl.DateTimeFormat(move.locale, { dateStyle: "full", timeZone: "UTC" }).format(new Date(`${move.day}T00:00:00Z`))
	return { edit: { request: move.request, item: move.item, key: date.key, value }, said: `Moved ${recordName(item)} to ${dayName}.` }
}
