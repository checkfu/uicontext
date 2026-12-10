import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { Outcome } from "./domain/Outcome.ts"
import { Item, Property, RecordViewEvents, type Value, ViewInput, viewOf } from "./domain/Record.ts"
import { type Edit, fieldLocked, filterItems, formatDate, readValue, sameValue, shownEdit, sortItems } from "./domain/RecordQuery.ts"

// What a timeline is, on any host: its props and events, its days, and which rows it shows with
// which dates. The browser's view is Timeline.ts, the phone's native/Timeline.ts.

export const TimelineMilestone = /* @__PURE__ */ Schema.Struct({ id: Schema.String, label: Schema.String, date: Schema.String })
export type TimelineMilestone = typeof TimelineMilestone.Type

/** `from` blocks `to`: `to` should start after `from` ends. Both are item ids. */
export const TimelineDependency = /* @__PURE__ */ Schema.Struct({ from: Schema.String, to: Schema.String })
export type TimelineDependency = typeof TimelineDependency.Type

export const TimelineProps = /* @__PURE__ */ Schema.Struct({
	/** the view's accessible name, such as the collection's */
	label: Schema.String,
	/** the id agents know this view by; the label by default */
	agentId: Schema.optional(Schema.String),
	/** the records to show, in the order the app gives them */
	records: Schema.Array(Item),
	/** the fields the records share: their kinds, choices and formats */
	fields: Schema.Array(Property),
	/**
	 * how the records show: `start` and `end` are the date fields a bar runs between (the first and
	 * second date fields by default), with `filter`, `sort` and `hidden`
	 */
	view: Schema.optional(ViewInput),
	/** a select or person field whose glyph marks the bar's start ("status") */
	colorBy: Schema.optional(Schema.String),
	/** fields shown on each bar after its title, compactly (an assignee's avatar, a rating) */
	bar: Schema.optional(Schema.Array(Schema.String)),
	/** the first and last day shown, as ISO dates */
	from: Schema.String,
	/** the last day the timeline shows, as an ISO date */
	to: Schema.String,
	/** the width of one column: a day, a week or a month; week by default */
	scale: Schema.optional(Schema.Literals(["day", "week", "month"])),
	/** today, as an ISO date: a line marks it */
	today: Schema.optional(Schema.String),
	/** dated markers drawn across every row, such as a release */
	milestones: Schema.optional(Schema.Array(TimelineMilestone)),
	/** lines between bars; one that's violated (`to` starts on or before `from` ends) is red */
	dependencies: Schema.optional(Schema.Array(TimelineDependency)),
	/**
	 * a dot past each bar's end drags out a new dependency onto the bar it should block, asking with
	 * `RequestedDependency`; on the web L does the same from the focused bar
	 */
	linkable: Schema.optional(Schema.Boolean),
	/** why nothing can be edited; set, every value shows read-only with this reason */
	readOnly: Schema.optional(Schema.String),
	/** how each requested change settled: pending, accepted, or refused with a reason */
	outcomes: Schema.optional(Schema.Array(Outcome)),
	/** the locale numbers and dates are formatted in; the browser's by default */
	locale: Schema.optional(Schema.String),
	/**
	 * draw Previous, Today, Next and the scale above the timeline; true by default. Previous and Next
	 * ask for the range before or after with `RequestedRange`, the scale with `RequestedScale`
	 */
	controls: Schema.optional(Schema.Boolean),
})
export type TimelineProps = typeof TimelineProps.Type

export const TimelineScale = /* @__PURE__ */ Schema.Literals(["day", "week", "month"])

/** A drag in progress: which bar, which part of it, where it started and how many days it has moved. */
export const TimelineDrag = /* @__PURE__ */ Schema.Struct({
	item: Schema.String,
	mode: Schema.Literals(["move", "start", "end"]),
	x: Schema.Number,
	days: Schema.Number,
	/** the records that wait on it move along by the same days: a drag with Shift held */
	chain: Schema.optional(Schema.Boolean),
})
export type TimelineDrag = typeof TimelineDrag.Type

/**
 * A dependency being drawn from `from`'s end: where the press began (`x`, `y`), how far it has gone,
 * and the row it would block. From the keyboard there's no pointer: Up and Down move `target`.
 */
export const TimelineLink = /* @__PURE__ */ Schema.Struct({
	from: Schema.String,
	x: Schema.Number,
	y: Schema.Number,
	dx: Schema.Number,
	dy: Schema.Number,
	target: Schema.NullOr(Schema.String),
	keyboard: Schema.optional(Schema.Boolean),
})
export type TimelineLink = typeof TimelineLink.Type

/** The records that wait on `item` through `dependencies`, and those that wait on them, without `item`. */
export const dependentsOf = (props: Pick<TimelineProps, "dependencies">, item: string): ReadonlyArray<string> => {
	const found = new Set<string>([item])
	const queue = [item]
	while (queue.length > 0) {
		const from = queue.shift()!
		for (const d of props.dependencies ?? []) {
			if (d.from === from && !found.has(d.to)) {
				found.add(d.to)
				queue.push(d.to)
			}
		}
	}
	found.delete(item)
	return [...found]
}

/** The records a drag moves: the bar, and with `chain` the ones that wait on it. */
export const draggedIds = (props: Pick<TimelineProps, "dependencies">, drag: TimelineDrag): ReadonlyArray<string> =>
	drag.chain === true && drag.mode !== "start" ? [drag.item, ...dependentsOf(props, drag.item)] : [drag.item]

/** What a timeline asks of its host: date edits (one per changed date), to open a record, or other days. */
export const TimelineEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** a bar moved or resized, by drag or key; answer through `outcomes` with the same `request` */
	RequestedEdit: RecordViewEvents.RequestedEdit,
	/** open the record's page */
	RequestedOpen: RecordViewEvents.RequestedOpen,
	/** asks to show other days, as ISO dates: Previous, Next, or Today when today is outside the range */
	RequestedRange: { from: Schema.String, to: Schema.String },
	/** asks for another column width: a day, a week or a month */
	RequestedScale: { scale: TimelineScale },
	/** asks for a new dependency: `from` blocks `to`. Add it to `dependencies` to draw it */
	RequestedDependency: { from: Schema.String, to: Schema.String },
})
export type TimelineEvents = typeof TimelineEvents.Type

// --- days ----------------------------------------------------------------------------------------

export const DAY = 86_400_000
export const dayOf = (iso: string) => Math.floor(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / DAY)
export const isoOf = (day: number) => new Date(day * DAY).toISOString().slice(0, 10)
export const validDay = (value: Value) =>
	typeof value === "string" && !Number.isNaN(Date.parse(`${value.slice(0, 10)}T00:00:00Z`))

/** A day's width at each scale, in pixels or points. */
export const widths = { day: 36, week: 14, month: 4 } as const

/** The date fields a bar runs between: the view's `start` and `end`, else the first two date fields. */
export const timelineDates = (props: Pick<TimelineProps, "view" | "fields">) => {
	const dates = props.fields.filter((f) => f.kind === "date")
	const start = props.view?.start ?? dates[0]?.key ?? ""
	const end = props.view?.end ?? dates.find((f) => f.key !== start)?.key ?? start
	return { start, end }
}

/** The rows the view's filter lets through, in its order. Cached per records array and view. */
const rowsCache = new WeakMap<ReadonlyArray<Item>, { readonly key: string; readonly rows: ReadonlyArray<Item> }>()
export const rowsOf = (props: TimelineProps): ReadonlyArray<Item> => {
	const view = viewOf(props.view, "timeline")
	const key = JSON.stringify([view.filter, view.sort, props.locale])
	const cached = rowsCache.get(props.records)
	if (cached !== undefined && cached.key === key) return cached.rows
	const rows = sortItems(filterItems(props.records, view.filter, props.fields), props.fields, view.sort, props.locale)
	rowsCache.set(props.records, { key, rows })
	return rows
}

/** A bar's days as shown: the app's, a pending request's, or the drag's preview. */
export const spanOf = (model: { readonly pending: ReadonlyArray<Edit>; readonly drag: TimelineDrag | null }, props: TimelineProps, item: Item): { start: number; end: number } | null => {
	const read = (key: string) => {
		const shown = shownEdit(model.pending, props.outcomes, item, key)
		return shown._tag === "Pending" ? shown.value : readValue(item, key)
	}
	const keys = timelineDates(props)
	const s = read(keys.start)
	const e = read(keys.end)
	if (!validDay(s) && !validDay(e)) return null
	let start = validDay(s) ? dayOf(String(s)) : dayOf(String(e))
	let end = validDay(e) ? dayOf(String(e)) : start
	const drag = model.drag
	// a chained drag carries the records that wait on the bar along, whole
	if (drag !== null && drag.item !== item.id && drag.days !== 0 && drag.chain === true && drag.mode !== "start" && dependentsOf(props, drag.item).includes(item.id)) {
		return { start: start + drag.days, end: end + drag.days }
	}
	if (drag !== null && drag.item === item.id && drag.days !== 0) {
		if (drag.mode !== "end") start += drag.days
		if (drag.mode !== "start") end += drag.days
		if (start > end) [start, end] = drag.mode === "start" ? [end, end] : [start, start]
	}
	return { start, end }
}

export const lockedReason = (props: TimelineProps, item: Item) => {
	const keys = timelineDates(props)
	const locked = (key: string) => {
		const field = props.fields.find((p) => p.key === key)
		return field === undefined ? undefined : fieldLocked(field)
	}
	return props.readOnly ?? item.locked ?? locked(keys.start) ?? locked(keys.end)
}

/** The range Previous (-1) or Next (1) asks for: the same length, just before or after. */
export const shiftedRange = (props: TimelineProps, by: 1 | -1) => {
	const first = dayOf(props.from)
	const last = Math.max(first, dayOf(props.to))
	const span = last - first + 1
	return TimelineEvents.RequestedRange({ from: isoOf(first + by * span), to: isoOf(last + by * span) })
}

/** What Today asks for: nothing when today is in range, else a range of the same length that starts a little before it. */
export const todayRange = (props: TimelineProps) => {
	if (props.today === undefined) return undefined
	const today = dayOf(props.today)
	const first = dayOf(props.from)
	const last = Math.max(first, dayOf(props.to))
	if (today >= first && today <= last) return undefined
	const lead = Math.floor((last - first) / 4)
	return TimelineEvents.RequestedRange({ from: isoOf(today - lead), to: isoOf(today - lead + last - first) })
}

/** A first span for a row with no dates: from today (or the range's first day), as long as a column. */
export const firstSpan = (props: TimelineProps) => {
	const first = dayOf(props.from)
	const last = Math.max(first, dayOf(props.to))
	const today = props.today === undefined ? null : dayOf(props.today)
	const start = today !== null && today >= first && today <= last ? today : first
	return { start, end: start + { day: 1, week: 7, month: 30 }[props.scale ?? "week"] - 1 }
}

/** The edits that give a row new dates: one per date that changed, numbered from `seq`. */
export const dateEdits = (
	props: TimelineProps,
	pending: ReadonlyArray<Edit>,
	request: (seq: number) => string,
	seq: number,
	item: Item,
	start: Value,
	end: Value,
) => {
	const keys = timelineDates(props)
	const shown = (key: string) => {
		const s = shownEdit(pending, props.outcomes, item, key)
		return s._tag === "Pending" ? s.value : readValue(item, key)
	}
	const before = { start: shown(keys.start) ?? null, end: shown(keys.end) ?? null }
	const edits: Array<Edit> = []
	for (const [key, value, current] of [
		[keys.start, start, before.start],
		[keys.end, end, before.end],
	] as const) {
		if (sameValue(current, value) || (typeof current === "string" && typeof value === "string" && current.slice(0, 10) === value.slice(0, 10))) continue
		edits.push({ request: request(seq + edits.length), item: item.id, key, value })
	}
	return { edits, before, seq: seq + edits.length }
}

/** The axis: a tick per day, Monday or month start, by scale. */
export const timelineTicks = (props: TimelineProps, locale: string | undefined) => {
	const scale = props.scale ?? "week"
	const first = dayOf(props.from)
	const last = Math.max(first, dayOf(props.to))
	const fmt = (day: number) => formatDate(isoOf(day), locale)
	const ticks: Array<{ day: number; label: string; strong: boolean }> = []
	for (let d = first; d <= last; d++) {
		const date = new Date(d * DAY)
		const monthStart = date.getUTCDate() === 1
		const monthLabel = () => new Intl.DateTimeFormat(locale, { month: "short", year: "numeric", timeZone: "UTC" }).format(date)
		const tick =
			scale === "day"
				? { day: d, label: String(date.getUTCDate()), strong: monthStart || d === first }
				: scale === "week" && (date.getUTCDay() === 1 || d === first)
					? { day: d, label: fmt(d), strong: monthStart }
					: scale === "month" && (monthStart || d === first)
						? { day: d, label: monthLabel(), strong: true }
						: null
		if (tick !== null) ticks.push(tick)
	}
	return ticks
}

// --- new dependencies ----------------------------------------------------------------------------

/** Whether `from` can be made to block `to`: two rows, not linked yet either way. */
export const canLink = (props: Pick<TimelineProps, "dependencies">, from: string, to: string) =>
	from !== to && !(props.dependencies ?? []).some((d) => (d.from === from && d.to === to) || (d.from === to && d.to === from))

/** The row a link drawn `dy` below `from`'s row lands on, when `from` can block it and `ok` agrees (it has dates). */
export const linkTargetAt = (props: Pick<TimelineProps, "dependencies">, rows: ReadonlyArray<Item>, from: string, dy: number, rowHeight: number, ok: (item: Item) => boolean = () => true): string | null => {
	const at = rows.findIndex((r) => r.id === from)
	const row = at < 0 ? undefined : rows[at + Math.round(dy / rowHeight)]
	return row !== undefined && canLink(props, from, row.id) && ok(row) ? row.id : null
}

/** The next row up (-1) or down (1) from `current` (from `from` at first) that `from` can block; `current` when there's none. */
export const stepLinkTarget = (props: Pick<TimelineProps, "dependencies">, rows: ReadonlyArray<Item>, from: string, current: string | null, by: 1 | -1, ok: (item: Item) => boolean = () => true): string | null => {
	for (let i = rows.findIndex((r) => r.id === (current ?? from)) + by; i >= 0 && i < rows.length; i += by) {
		const row = rows[i]!
		if (canLink(props, from, row.id) && ok(row)) return row.id
	}
	return current
}
