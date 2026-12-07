import { Component, Mount, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import { Outcome } from "./domain/Outcome.ts"
import { Item, Property, RecordViewEvents, type Value, ViewInput, viewOf, visibleFields } from "./domain/Record.ts"
import { calendarVars } from "./calendar.stylex.ts"
import { slot } from "./Slot.ts"
import { sx } from "./Sx.ts"
import { ToastProvider } from "./Toast.ts"
import { color, corner, density, font, motion, space, stroke } from "./tokens.stylex.ts"
import { filterItems } from "./Filter.ts"
import {
	Edit,
	fieldLocked,
	formatValue,
	isEmpty,
	prunePending,
	readValue,
	refusals,
	shownEdit,
	sortItems,
	ValueView,
} from "./Property.ts"
import { titleOf } from "./Gallery.ts"
import { recordName, RefusalToasts, refusalToasts, untoasted } from "./RecordKeys.ts"
import { makeRequestNonce } from "./RequestNonce.ts"
import { EmptyState } from "./States.ts"
import { direction, inlineKey } from "./Direction.ts"
import { labels, localeOf, localeSource, withLocale } from "./Locale.ts"
import { calendarLabels } from "./locale/en/calendar.ts"

const { t } = labels(calendarLabels)

// Calendar: records on a month of days, by a date field (`view.start`, a database's calendar
// view). The month is the app's (usually in the URL): Previous, Today and Next ask for another month
// with `RequestedMonth`, and so do PageUp and PageDown (Shift for a year) anywhere in the calendar.
// When the app prints `links`, the three are real links instead. Each record is a link to its page
// (a button that asks to open it when it has no href). A native table: a caption-like heading,
// weekday column headers (Intl, in the locale's words), one row per week. `view.filter` and
// `view.sort` choose and order a day's records; each chip shows the title and a few fields as their
// glyphs, and every visible field in its tooltip. A day shows `perDay` chips and a "more" button for
// the rest.
//
// Rescheduling is an edit of the date field, sent as a request: drag a chip to another day, or
// press Alt with the arrow keys on a focused chip (a day; Up and Down a week). The chip moves at
// once, keeps a date's time of day, and a refusal puts it back with the reason and a Toast. With
// `create`, each day's number is a button that asks for a record on that day (`RequestedCreate` with
// the date in `values`). Agents see the month's records and can open, reschedule or ask for another
// month.

export const CalendarProps = Schema.Struct({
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

// The month and its records come from props. `today` is the device's date when the app doesn't pass one.
// The view never reads the clock: a server or build-time render would bake in its own date and the client
// could disagree on hydration. So `init` leaves it null and the `ReadToday` mount, which runs only in the
// browser after hydration, fills it in. Until then no day is marked as today.
const CalendarModel = Schema.Struct({
	today: Schema.NullOr(Schema.String),
	nonce: Schema.String,
	seq: Schema.Number,
	pending: Schema.Array(Edit),
	dismissed: Schema.Array(Schema.String),
	/** refused requests already posted as toasts */
	toasted: Schema.Array(Schema.String),
	/** the chip being dragged, and the day it's over */
	dragging: Schema.NullOr(Schema.String),
	over: Schema.NullOr(Schema.String),
	/** the day whose every record shows, after its "more" */
	expanded: Schema.NullOr(Schema.String),
	/** a sentence for screen readers about the last move */
	said: Schema.String,
	/** the day the month's one tab stop is on; arrow keys move it */
	focusDay: Schema.optional(Schema.NullOr(Schema.String)),
})
type CalendarModel = typeof CalendarModel.Type

export const CalendarMessage = UiSchema.TaggedEnum({
	ActivatedRecord: { item: Schema.String },
	PickedMonth: { month: Schema.String },
	PressedPageKey: { key: Schema.String, shift: Schema.Boolean },
	CompletedReadToday: { today: Schema.String },
	/** a record's new day: a drop, an arrow key or an agent */
	MovedRecord: { item: Schema.String, day: Schema.String },
	PressedChipKey: { item: Schema.String, key: Schema.String },
	StartedDrag: { item: Schema.String },
	DraggedOver: { day: Schema.String },
	DroppedRecord: { item: Schema.String, day: Schema.String },
	EndedDrag: {},
	ClickedCreate: { day: Schema.String },
	ToggledDay: { day: Schema.String },
	PressedDayKey: { day: Schema.String, key: Schema.String },
	FocusedDay: { day: Schema.String },
	ClickedDismissRefusal: { request: Schema.String },
	RefusedEdits: { requests: Schema.Array(Schema.String) },
})

/** What a calendar asks of its host: to open, reschedule or add a record, or show another month. */
export const CalendarEvents = UiSchema.TaggedEnum({
	/** a record moved to another day, by drag or arrow key; answer through `outcomes` with the same `request` */
	RequestedEdit: RecordViewEvents.RequestedEdit,
	/** open the record's page: `$.run(Router.push(AppRoute, AppRoute.Deal({ params: { id: item } })))` */
	RequestedOpen: RecordViewEvents.RequestedOpen,
	/** a new record from a day's add button: `values` holds that day under the view's `start` key */
	RequestedCreate: RecordViewEvents.RequestedCreate,
	/** asks for another month ("2027-01"): from Previous, Today or Next, PageUp or PageDown, or an agent */
	RequestedMonth: { month: Schema.String },
})

const DRAG_TYPE = "application/x-calendar-record"
const pad = (n: number) => String(n).padStart(2, "0")
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/u
const DAY_TEXT = /^\d{4}-\d{2}-\d{2}/u

/** "2026-12" for a month; the current month when the text isn't one. */
export const monthOf = (text: string | undefined | null, now = new Date()): string =>
	text !== undefined && text !== null && MONTH.test(text) ? text : `${now.getFullYear()}-${pad(now.getMonth() + 1)}`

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

const dateProperty = (props: CalendarProps) => {
	const start = props.view?.start
	return props.fields.find((p) => (start === undefined ? p.kind === "date" : p.key === start))
}

/** A record's date as shown: a pending move's, or the app's. */
const shownDate = (model: CalendarModel, props: CalendarProps, item: Item, key: string): Value => {
	const shown = shownEdit(model.pending, props.outcomes, item, key)
	return shown._tag === "Pending" ? shown.value : readValue(item, key)
}

/** The records the view's filter lets through, in its order. */
const shownRecords = (props: CalendarProps) => {
	const view = viewOf(props.view, "calendar")
	return sortItems(filterItems(props.records, view.filter, props.fields), props.fields, view.sort, props.locale)
}

/** The fields a chip shows after its title. */
const chipFields = (props: CalendarProps, date: Property) => {
	const visible = visibleFields(props.fields, viewOf(props.view, "calendar")).filter((f) => f.key !== date.key)
	if (props.chip === undefined) return visible.filter((f) => f.kind === "select").slice(0, 1)
	return props.chip.flatMap((key) => visible.filter((f) => f.key === key))
}

/** Each record's day ("YYYY-MM-DD") on the date field, moves in flight included; records without one are left out. */
const byDay = (model: CalendarModel, props: CalendarProps, key: string) => {
	const days = new Map<string, Array<Item>>()
	for (const item of shownRecords(props)) {
		const v = shownDate(model, props, item, key)
		if (typeof v !== "string" || !DAY_TEXT.test(v)) continue
		const day = v.slice(0, 10)
		days.set(day, [...(days.get(day) ?? []), item])
	}
	return days
}

/** Why a record can't be rescheduled here, or undefined when it can. */
const lockedReason = (props: CalendarProps, item: Item, date: Property) =>
	props.readOnly ?? item.locked ?? fieldLocked(date) ?? item.cells?.[date.key]?.locked

const SNAPSHOT_RECORDS = 20

const CalendarAgent = Agent.contract({
	component: "Calendar",
	message: CalendarMessage,
	id: (props: CalendarProps) => props.agentId ?? `calendar:${props.label}`,
	label: (_model: CalendarModel, props) => props.label,
	snapshot: {
		schema: Schema.Struct({
			/** the records the view's filter lets through, dated or not */
			records: Schema.Number,
			month: Schema.String,
			dateField: Schema.NullOr(Schema.String),
			shown: Schema.Array(Schema.Struct({ id: Schema.String, title: Schema.String, date: Schema.String })),
			more: Schema.Number,
			undated: Schema.Number,
			refused: Schema.Array(Schema.Struct({ item: Schema.String, message: Schema.String })),
			readOnly: Schema.NullOr(Schema.String),
		}),
		from: (model, props) => {
			const date = dateProperty(props)
			const records = shownRecords(props).length
			const refused = refusals(model.pending, props.records, props.outcomes).map(({ item, message }) => ({ item, message }))
			const readOnly = props.readOnly ?? null
			if (date === undefined) {
				return { records, month: props.month, dateField: null, shown: [], more: 0, undated: records, refused, readOnly }
			}
			const days = byDay(model, props, date.key)
			const inMonth = [...days.entries()]
				.filter(([day]) => day.startsWith(props.month))
				.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
				.flatMap(([day, items]) => items.map((i) => ({ id: i.id, title: titleOf(i), date: day })))
			const dated = [...days.values()].reduce((n, items) => n + items.length, 0)
			return {
				records,
				month: props.month,
				dateField: date.label,
				shown: inMonth.slice(0, SNAPSHOT_RECORDS),
				more: Math.max(0, inMonth.length - SNAPSHOT_RECORDS),
				undated: records - dated,
				refused,
				readOnly,
			}
		},
	},
	choices: (_model, props) => props.records.map((i) => ({ value: i.id, label: titleOf(i) })),
	actions: {
		ActivatedRecord: {
			description: "Open a record by id",
			check: (_model, props, m: { readonly item: string }) =>
				props.records.some((i) => i.id === m.item) ? undefined : `There's no record ${m.item}.`,
		},
		PickedMonth: {
			description: 'Show another month, "YYYY-MM"',
			check: (_model, _props, m: { readonly month: string }) =>
				MONTH.test(m.month) ? undefined : `${m.month} isn't a month like 2026-12.`,
			settled: (_model, props, m: { readonly month: string }) => props.month === m.month,
		},
		MovedRecord: {
			description: 'Reschedule a record to another day, "YYYY-MM-DD"; a date with a time keeps its time',
			enabled: (_model, props) => props.readOnly === undefined && dateProperty(props) !== undefined,
			check: (_model, props, m: { readonly item: string; readonly day: string }) => {
				const item = props.records.find((i) => i.id === m.item)
				const date = dateProperty(props)
				if (item === undefined) return `There's no record ${m.item}.`
				if (date === undefined) return "This calendar has no date field."
				if (!/^\d{4}-\d{2}-\d{2}$/u.test(m.day)) return `${m.day} isn't a day like 2026-12-04.`
				return lockedReason(props, item, date)
			},
			settled: (model, props, m: { readonly item: string }) => {
				const date = dateProperty(props)
				return (
					date === undefined ||
					shownEdit(model.pending, props.outcomes, props.records.find((i) => i.id === m.item), date.key)._tag !== "Pending"
				)
			},
		},
		ClickedCreate: {
			description: 'Start a new record on a day, "YYYY-MM-DD"',
			enabled: (_model, props) => props.create !== undefined && props.readOnly === undefined,
			check: (_model, _props, m: { readonly day: string }) =>
				/^\d{4}-\d{2}-\d{2}$/u.test(m.day) ? undefined : `${m.day} isn't a day like 2026-12-04.`,
		},
	},
})

// A calendar narrower than this shows dots on its days and lists the month's records under the grid,
// since a day is too narrow for a title.
const NARROW = "@container calendar (max-width: 520px)"
const COARSE = "@media (pointer: coarse)"

const styles = stylex.create({
	root: {
		display: "flex",
		flexDirection: "column",
		flexGrow: 1,
		minHeight: 0,
		padding: { default: space.lg, [NARROW]: space.sm },
		gap: space.md,
		containerType: "inline-size",
		containerName: "calendar",
	},
	rootCompact: { padding: { default: space.md, [NARROW]: space.sm }, gap: space.sm, [calendarVars.dayHeight]: "84px" },
	head: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: space.md },
	title: { margin: 0, marginInlineEnd: "auto", fontSize: font.lg, fontWeight: 600, letterSpacing: "-0.01em", color: color.fg },
	navGroup: { display: "inline-flex", alignItems: "center", gap: space.xxs },
	nav: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		boxSizing: "border-box",
		height: { default: 28, [COARSE]: density.control },
		minWidth: { default: 28, [COARSE]: density.control },
		margin: 0,
		paddingInline: space.sm,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: "transparent",
		borderRadius: corner.control,
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg }, ":disabled": color.faint },
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: 500,
		lineHeight: 1,
		textDecoration: "none",
		cursor: { default: "pointer", ":disabled": "default" },
		backgroundColor: { default: "transparent", ":hover:not(:disabled)": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: 1,
	},
	navToday: { borderColor: color.line, color: color.fg, paddingInline: space.md },
	arrow: { fontSize: font.lg, lineHeight: 1, marginTop: -2 },
	refusal: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		paddingBlock: space.xs,
		paddingInline: space.md,
		borderRadius: corner.control,
		backgroundColor: `color-mix(in srgb, ${color.danger} 8%, transparent)`,
		color: color.danger,
		fontSize: font.sm,
	},
	dismiss: {
		marginInlineStart: "auto",
		minWidth: { default: 24, [COARSE]: density.control },
		minHeight: { default: 24, [COARSE]: density.control },
		borderWidth: 0,
		padding: 0,
		backgroundColor: "transparent",
		color: "inherit",
		cursor: "pointer",
		fontSize: font.base,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	table: {
		// on a touch screen the month runs to the edges, so seven days fit a finger each on a phone
		width: { default: "100%", [COARSE]: `calc(100% + ${space.lg} * 2)` },
		marginInline: { default: null, [COARSE]: `calc(${space.lg} * -1)` },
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
		paddingInline: { default: space.sm, [NARROW]: space.xxs },
	},
	day: {
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: stylex.firstThatWorks(calendarVars.line, color.line),
		position: "relative",
		height: { default: calendarVars.dayHeight, [NARROW]: 52 },
		padding: space.xs,
		// on a touch screen the day's button runs edge to edge, so a finger gets the whole width
		paddingInline: { default: space.xs, [COARSE]: 0 },
		verticalAlign: "top",
		backgroundColor: stylex.firstThatWorks(calendarVars.dayBackground, color.panel),
		overflow: "hidden",
		transitionProperty: "background-color, box-shadow",
		transitionDuration: motion.fast,
	},
	outside: { backgroundColor: color.raised },
	dayOver: { backgroundColor: color.hover, boxShadow: `inset 0 0 0 2px ${color.focusRing}` },
	// the day's number, or a button with it that adds a record on that day
	dayHead: {
		display: "flex",
		alignItems: "center",
		gap: space.xs,
		boxSizing: "border-box",
		width: "100%",
		minHeight: { default: 22, [COARSE]: density.control, [NARROW]: { default: 40, [COARSE]: density.control } },
		margin: 0,
		marginBottom: space.xxs,
		padding: 0,
		borderWidth: 0,
		borderRadius: `calc(${corner.control} - 2px)`,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: "inherit",
		fontFamily: "inherit",
		textAlign: "start",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	dayHeadStatic: { cursor: "default", backgroundColor: "transparent" },
	plus: {
		marginInlineStart: "auto",
		paddingInline: space.xs,
		color: color.muted,
		fontSize: font.sm,
		lineHeight: 1,
		// shows on the day's hover or focus, always on a touch screen; a phone's days are too narrow
		opacity: { default: 0, ":is(td:hover *)": { default: null, "@media (hover: hover) and (pointer: fine)": 1 }, ":is(button:focus-visible *)": 1, [COARSE]: 1 },
		display: { default: "inline", [NARROW]: "none" },
	},
	number: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		// wide enough for two digits, so today's mark is a circle on the 18th as on the 8th
		minWidth: 22,
		height: 22,
		boxSizing: "border-box",
		paddingInline: 0,
		borderRadius: corner.pill,
		fontSize: font.xs,
		fontWeight: 500,
		fontVariantNumeric: "tabular-nums",
		color: color.muted,
	},
	outsideNumber: { color: color.faint, fontVariantNumeric: "tabular-nums" },
	today: { backgroundColor: color.fg, color: color.accentFg, fontWeight: 600 },
	chips: { display: { default: "flex", [NARROW]: "none" }, flexDirection: "column", gap: space.xxs, margin: 0, padding: 0, listStyle: "none" },
	// on a narrow calendar a day shows a dot per record (up to three); the agenda below names them
	dots: { display: { default: "none", [NARROW]: "flex" }, flexWrap: "wrap", gap: 3, paddingInline: space.xxs },
	dot: { width: 6, height: 6, borderRadius: corner.pill, backgroundColor: color.accent },
	agenda: { display: { default: "none", [NARROW]: "grid" }, gridTemplateColumns: "minmax(0, 1fr)", gap: space.md, margin: 0, padding: 0, listStyle: "none" },
	agendaDay: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: space.xs },
	agendaDate: { margin: 0, fontSize: font.xs, fontWeight: 600, color: color.muted },
	agendaToday: { color: color.fg },
	agendaList: { display: "flex" },
	agendaChip: { height: `calc(${density.control} + 8px)`, lineHeight: "40px", paddingInline: space.md, fontSize: font.sm },
	chip: {
		display: "flex",
		alignItems: "center",
		gap: space.xs,
		width: "100%",
		boxSizing: "border-box",
		height: 22,
		lineHeight: "22px",
		paddingInline: { default: space.sm, "@media (max-width: 560px)": space.xs },
		paddingBlock: 0,
		borderWidth: 0,
		borderRadius: corner.tag,
		fontFamily: "inherit",
		fontSize: font.xs,
		textAlign: "start",
		color: color.fg,
		textDecoration: "none",
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap",
		cursor: "pointer",
		transitionProperty: "background-color, opacity, box-shadow",
		transitionDuration: motion.fast,
		backgroundColor: { default: color.raised, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.selected } },
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	chipPending: { opacity: 0.6 },
	chipDragging: { opacity: 0.4 },
	chipRefused: { boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.danger}` },
	chipTime: { color: color.muted, fontVariantNumeric: "tabular-nums" },
	chipTitle: { flexGrow: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	// on a phone a day is too narrow for glyphs: the title alone
	chipMark: { display: { default: "inline-flex", "@media (max-width: 560px)": "none" }, flexShrink: 0, alignItems: "center" },
	agendaMark: { display: "inline-flex", flexShrink: 0, alignItems: "center" },
	more: {
		height: 20,
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: `calc(${corner.control} - 2px)`,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.muted,
		fontFamily: "inherit",
		fontSize: font.xs,
		fontWeight: 500,
		textAlign: "start",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	live: { position: "absolute", width: 1, height: 1, overflow: "hidden", clipPath: "inset(50%)", whiteSpace: "nowrap" },
})

const Chip = Html.ref("Calendar.chip", "button")
const DayHead = Html.ref("Calendar.day", "button")
const DAY_KEYS = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"])
const CHIP_KEYS = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"])
const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 } as Record<string, number>

/** A month of days with each record on its date, and links to the months around it. */
export const Calendar = Html.component({
	name: "Calendar",
	props: CalendarProps,
	model: CalendarModel,
	message: CalendarMessage,
	events: CalendarEvents,
	reads: { locale: localeSource, toast: { owner: ToastProvider, optional: true }, direction },
	slots: ["empty"],
	restore: (model) => ({ ...model, nonce: makeRequestNonce(), dragging: null, over: null }),
}).make({
	init: () => ({
		today: null,
		nonce: makeRequestNonce(),
		seq: 0,
		pending: [],
		dismissed: [],
		toasted: [],
		dragging: null,
		over: null,
		expanded: null,
		said: "",
	}),
	subscriptions: ($) => [
		CalendarAgent($),
		RefusalToasts(untoasted($.model.pending, $.props.records, $.props.outcomes, $.model.toasted), (requests) =>
			CalendarMessage.RefusedEdits({ requests }),
		),
	],
	update: ($, message) => {
		const props = $.props
		const model = $.model
		const pending = prunePending(model.pending, props.records, props.outcomes, model.dismissed)
		const date = dateProperty(props)

		/** asks to put a record on `day`; nothing when it's locked or already there */
		const reschedule = (itemId: string, day: string, refocus: boolean) => {
			const item = props.records.find((i) => i.id === itemId)
			const cleared = { dragging: null, over: null }
			if (item === undefined || date === undefined || lockedReason(props, item, date) !== undefined) {
				return $.evolve(cleared)
			}
			const current = shownDate(model, props, item, date.key)
			const value = onDay(current, day)
			if (current === value) return $.evolve(cleared)
			const request = `${model.nonce}.${model.seq}`
			const dayName = new Intl.DateTimeFormat(localeOf($, props.locale), { dateStyle: "full", timeZone: "UTC" }).format(
				new Date(`${day}T00:00:00Z`),
			)
			const step = $.evolve({
				...cleared,
				seq: model.seq + 1,
				pending: [...pending, { request, item: itemId, key: date.key, value }],
				said: `Moved ${recordName(item)} to ${dayName}.`,
			}).emit(CalendarEvents.RequestedEdit({ request, item: itemId, key: date.key, value }))
			// a move to another month shows that month, so the chip stays in view
			const month = day.slice(0, 7)
			const followed = refocus && month !== props.month ? step.emit(CalendarEvents.RequestedMonth({ month })) : step
			return refocus ? followed.run(HtmlCommand.focus(Chip.at(itemId), () => Component.noop)) : followed
		}

		return CalendarMessage.match(message, {
			ActivatedRecord: ({ item }) =>
				props.records.some((i) => i.id === item) ? $.emit(CalendarEvents.RequestedOpen({ item })) : $.model,
			PickedMonth: ({ month }) =>
				MONTH.test(month) && month !== props.month ? $.emit(CalendarEvents.RequestedMonth({ month })) : $.model,
			PressedPageKey: ({ key, shift }) => {
				const today = props.today ?? model.today
				const from = MONTH.test(props.month) ? props.month : today?.slice(0, 7)
				if (from === undefined) return $.model
				const months = (key === "PageUp" ? -1 : 1) * (shift ? 12 : 1)
				return $.emit(CalendarEvents.RequestedMonth({ month: shiftMonth(from, months) }))
			},
			CompletedReadToday: ({ today }) => $.evolve({ today }),
			MovedRecord: ({ item, day }) => (/^\d{4}-\d{2}-\d{2}$/u.test(day) ? reschedule(item, day, false) : $.model),
			PressedChipKey: ({ item, key }) => {
				const record = props.records.find((i) => i.id === item)
				const step = by[inlineKey(key, $.reads.direction)]
				if (record === undefined || date === undefined || step === undefined) return $.model
				const current = shownDate(model, props, record, date.key)
				if (typeof current !== "string" || !DAY_TEXT.test(current)) return $.model
				return reschedule(item, shiftDay(current, step), true)
			},
			StartedDrag: ({ item }) => $.evolve({ dragging: item }),
			DraggedOver: ({ day }) => (model.over === day ? $.model : $.evolve({ over: day })),
			DroppedRecord: ({ item, day }) => reschedule(item, day, false),
			EndedDrag: () => (model.dragging === null && model.over === null ? $.model : $.evolve({ dragging: null, over: null })),
			ClickedCreate: ({ day }) =>
				props.create === undefined || props.readOnly !== undefined || date === undefined
					? $.model
					: $.emit(CalendarEvents.RequestedCreate({ values: { [date.key]: day } })),
			ToggledDay: ({ day }) => $.evolve({ expanded: model.expanded === day ? null : day }),
			// the month is one tab stop: arrows move a day or a week, Home and End to the week's ends
			PressedDayKey: ({ day, key }) => {
				const start = Math.min(6, Math.max(0, Math.trunc(props.weekStart ?? 0)))
				const weekday = (new Date(`${day}T00:00:00Z`).getUTCDay() - start + 7) % 7
				const step = key === "Home" ? -weekday : key === "End" ? 6 - weekday : (by[inlineKey(key, $.reads.direction)] ?? 0)
				const next = shiftDay(day, step)
				const shown = MONTH.test(props.month) ? weeksOf(props.month, start).flat() : []
				if (step === 0 || !shown.includes(next)) return $.model
				return $.evolve({ focusDay: next }).run(HtmlCommand.focus(DayHead.at(next), () => Component.noop))
			},
			FocusedDay: ({ day }) => (model.focusDay === day ? $.model : $.evolve({ focusDay: day })),
			ClickedDismissRefusal: ({ request }) =>
				$.evolve({
					dismissed: [...model.dismissed.slice(-49), request],
					pending: pending.filter((e) => e.request !== request),
				}),
			RefusedEdits: ({ requests }) => {
				const base = $.evolve({
					toasted: [...model.toasted, ...requests.filter((r) => !model.toasted.includes(r))].slice(-50),
				})
				const [first, ...rest] = refusalToasts(requests, model.pending, props.records, props.fields, props.outcomes)
				if (first === undefined) return base
				let step = base.send(ToastProvider, first)
				for (const toast of rest) step = step.send(ToastProvider, toast)
				return step
			},
		})
	},
	view: (h, model) => {
		const props = h.props
		const date = dateProperty(props)
		if (date === undefined) {
			return EmptyState(h, {
				title: t(h, "calendar.noDateField"),
				hint: t(h, "calendar.aCalendarPlacesRecords"),
			})
		}
		const today = props.today ?? model.today
		// a month that isn't one falls back to today's; before the date is known, to January 1970
		const month = MONTH.test(props.month) ? props.month : (today?.slice(0, 7) ?? "1970-01")
		const weekStart = Math.min(6, Math.max(0, Math.trunc(props.weekStart ?? 0)))
		const weeks = weeksOf(month, weekStart)
		const days = byDay(model, withLocale(h, props), date.key)
		const marks = chipFields(props, date)
		const perDay = Math.max(1, Math.trunc(props.perDay ?? 3))
		const canCreate = props.create !== undefined && props.readOnly === undefined
		const shownDays = weeks.flat()
		const tabDay = [model.focusDay, today, `${month}-01`].find((d) => d !== null && d !== undefined && shownDays.includes(d)) ?? shownDays[0]
		const tipFields = visibleFields(props.fields, viewOf(props.view, "calendar")).filter((f) => f.key !== date.key)
		const refused = refusals(model.pending, props.records, props.outcomes).filter((r) => !model.dismissed.includes(r.request))
		// a record with a time of day says it before its title: "9:00", in the reader's clock
		const clock = new Intl.DateTimeFormat(localeOf(h, props.locale), { hour: "numeric", minute: "2-digit", timeZone: "UTC" })
		const timeOf = (item: Item) => {
			const v = shownDate(model, props, item, date.key)
			const time = typeof v === "string" ? /^\d{4}-\d{2}-\d{2}T(\d{2}):(\d{2})/u.exec(v) : null
			return time === null ? undefined : clock.format(Date.UTC(1970, 0, 1, Number(time[1]), Number(time[2])))
		}
		// the fields' glyphs lead and the title takes the rest, so a narrow day still reads the title
		const chipBody = (item: Item, mark: typeof styles.chipMark = styles.chipMark) => [
			...marks
				.filter((f) => !isEmpty(item.values[f.key]) || f.error !== undefined)
				.map((f) =>
					h.span
						.key(f.key)
						.attrs({ "aria-hidden": "true", ...sx(mark) })
						.children(ValueView(h, { property: f, value: item.values[f.key], iconOnly: true, locale: localeOf(h, props.locale) })),
				),
			// the time sits in the title's text, so what the chip shows is what it's named
			h.span.attrs(sx(styles.chipTitle)).children(
				timeOf(item) !== undefined && h.span.attrs(sx(styles.chipTime)).children(timeOf(item)),
				timeOf(item) !== undefined && " ",
				item.title === "" ? t(h, "calendar.unnamedRecord") : item.title,
			),
		]
		const tip = (item: Item, locked: string | undefined) =>
			[
				titleOf(item),
				...tipFields.flatMap((f) => {
					const text = formatValue(f, item.values[f.key], localeOf(h, props.locale))
					return text === "" ? [] : [`${f.label}: ${text}`]
				}),
				...(locked === undefined || locked === props.readOnly ? [] : [locked]),
			].join("\n")
		const [y = 1970, m = 1] = month.split("-").map(Number)
		const title = new Intl.DateTimeFormat(localeOf(h, props.locale), { month: "long", year: "numeric", timeZone: "UTC" }).format(
			new Date(Date.UTC(y, m - 1, 1)),
		)
		const weekday = (style: "short" | "long") => new Intl.DateTimeFormat(localeOf(h, props.locale), { weekday: style, timeZone: "UTC" })
		const dayLabel = new Intl.DateTimeFormat(localeOf(h, props.locale), { dateStyle: "full", timeZone: "UTC" })
		const chip = (item: Item, agenda: boolean) => {
			const locked = lockedReason(props, item, date)
			const shown = shownEdit(model.pending, props.outcomes, item, date.key)
			const movable = locked === undefined
			const look = sx(
				styles.chip,
				agenda && styles.agendaChip,
				shown._tag === "Pending" && styles.chipPending,
				shown._tag === "Refused" && styles.chipRefused,
				model.dragging === item.id && styles.chipDragging,
			)
			const base = {
				title: tip(item, locked),
				"aria-label": [timeOf(item), titleOf(item)].filter((part) => part !== undefined).join(" "),
				"aria-keyshortcuts": movable ? "Alt+ArrowLeft Alt+ArrowRight Alt+ArrowUp Alt+ArrowDown" : undefined,
				"aria-busy": shown._tag === "Pending" ? "true" : undefined,
				...look,
			} satisfies Html.Attributes
			// a chip's own handler keeps its keys from the calendar's, so it pages the month itself
			const keys = ({ key, shift, alt, ctrl, meta }: Html.KeyPayload) =>
				movable && alt && !ctrl && !meta && CHIP_KEYS.has(key)
					? CalendarMessage.PressedChipKey({ item: item.id, key })
					: (key === "PageUp" || key === "PageDown") && !alt && !ctrl && !meta
						? CalendarMessage.PressedPageKey({ key, shift })
						: undefined
			const drag = <B extends { draggable: (data: Readonly<Record<string, string>>) => B }>(b: B) =>
				movable && !agenda ? b.draggable({ [DRAG_TYPE]: item.id }) : b
			return item.href === undefined
				? drag(h.button.ref(agenda ? Chip.at(`agenda:${item.id}`) : Chip.at(item.id)))
						.attrs({ type: "button", ...base })
						.on("click", CalendarMessage.ActivatedRecord({ item: item.id }))
						.on("keydown", keys, { preventDefault: true })
						.on("dragstart", CalendarMessage.StartedDrag({ item: item.id }))
						.on("dragend", CalendarMessage.EndedDrag())
						.children(...chipBody(item, agenda ? styles.agendaMark : styles.chipMark))
				: (movable && !agenda ? h.a.draggable({ [DRAG_TYPE]: item.id }) : h.a)
						.attrs({ href: item.href, ...base })
						.on("keydown", keys, { preventDefault: true })
						.on("dragstart", CalendarMessage.StartedDrag({ item: item.id }))
						.on("dragend", CalendarMessage.EndedDrag())
						.children(...chipBody(item, agenda ? styles.agendaMark : styles.chipMark))
		}
		const agendaDays = weeks.flat().filter((day) => day.startsWith(month) && (days.get(day)?.length ?? 0) > 0)
		const agendaLabel = new Intl.DateTimeFormat(localeOf(h, props.locale), { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" })
		const titleId = h.id("calendar-title")
		const arrow = (glyph: string) => h.span.attrs({ "aria-hidden": "true", ...sx(styles.arrow) }).children(glyph)
		const nav =
			props.links !== undefined
				? h.div.attrs({ role: "group", "aria-label": t(h, "calendar.month"), ...sx(styles.navGroup) }).children(
						h.a
							.attrs({ href: props.links.previous, "aria-label": t(h, "calendar.previousMonth"), "aria-keyshortcuts": "PageUp", ...sx(styles.nav) })
							.children(arrow("‹")),
						h.a.attrs({ href: props.links.today, ...sx(styles.nav, styles.navToday) }).children(t(h, "calendar.today")),
						h.a
							.attrs({ href: props.links.next, "aria-label": t(h, "calendar.nextMonth"), "aria-keyshortcuts": "PageDown", ...sx(styles.nav) })
							.children(arrow("›")),
					)
				: props.controls !== false &&
					h.div.attrs({ role: "group", "aria-label": t(h, "calendar.month"), ...sx(styles.navGroup) }).children(
						h.button
							.attrs({ type: "button", "aria-label": t(h, "calendar.previousMonth"), "aria-keyshortcuts": "PageUp", ...sx(styles.nav) })
							.on("click", CalendarMessage.PickedMonth({ month: shiftMonth(month, -1) }))
							.children(arrow("‹")),
						h.button
							.attrs({
								type: "button",
								// the device's date is read once the calendar is in the page
								disabled: today === null ? "" : undefined,
								...sx(styles.nav, styles.navToday),
							})
							.on("click", CalendarMessage.PickedMonth({ month: today?.slice(0, 7) ?? month }))
							.children(t(h, "calendar.today")),
						h.button
							.attrs({ type: "button", "aria-label": t(h, "calendar.nextMonth"), "aria-keyshortcuts": "PageDown", ...sx(styles.nav) })
							.on("click", CalendarMessage.PickedMonth({ month: shiftMonth(month, 1) }))
							.children(arrow("›")),
					)
		return h.section
			.attrs({ "aria-label": t(h, "calendar.labelByLabel", { label: props.label, label2: date.label }), ...sx(styles.root, props.density === "compact" && styles.rootCompact) })
			.on(
				"keydown",
				({ key, shift, alt, ctrl, meta, editable }) =>
					(key === "PageUp" || key === "PageDown") && !alt && !ctrl && !meta && !editable
						? CalendarMessage.PressedPageKey({ key, shift })
						: undefined,
				{ preventDefault: true },
			)
			.on("dragend", CalendarMessage.EndedDrag())
			.children(
				h.div.attrs(sx(styles.head, props.controls === false && props.links === undefined && styles.live)).children(h.h2.attrs({ id: titleId, ...sx(styles.title) }).children(title), nav),
				h.div.attrs({ "aria-live": "polite", ...sx(styles.live) }).children(refused.at(-1)?.message ?? model.said),
				...refused.slice(-2).map((r) =>
					h.div
						.key(r.request)
						.attrs(sx(styles.refusal))
						.children(
							h.span.children(`${recordName(props.records.find((i) => i.id === r.item))}: ${r.message}`),
							h.button
								.attrs({ type: "button", "aria-label": t(h, "calendar.dismiss"), ...sx(styles.dismiss) })
								.on("click", CalendarMessage.ClickedDismissRefusal({ request: r.request }))
								.children("×"),
						),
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
										const outside = !day.startsWith(month)
										const number = h.time
											.attrs({
												datetime: day,
												"aria-label": dayLabel.format(d),
												"aria-current": day === today ? "date" : undefined,
												...sx(styles.number, outside && styles.outsideNumber, day === today && styles.today),
											})
											.children(String(d.getUTCDate()))
										const open = model.expanded === day
										const shown = open || records.length <= perDay ? records : records.slice(0, perDay - 1)
										const hidden = records.length - shown.length
										const cell = h.td.key(day)
										return (props.readOnly === undefined ? cell.dropTarget({ accepts: [DRAG_TYPE], dropEffect: "move" }) : cell)
											.attrs(sx(styles.day, outside && styles.outside, model.over === day && model.dragging !== null && styles.dayOver))
											.on("dragover", () => CalendarMessage.DraggedOver({ day }))
											.on("drop", ({ data }) =>
												data[DRAG_TYPE] === undefined ? undefined : CalendarMessage.DroppedRecord({ item: data[DRAG_TYPE], day }),
											)
											.children(
												canCreate
													? h.button
															.ref(DayHead.at(day))
															.attrs({
																type: "button",
																tabindex: day === tabDay ? "0" : "-1",
																"aria-label": t(h, "calendar.createOnFormat", { create: props.create, format: dayLabel.format(d) }),
																"aria-keyshortcuts": "ArrowLeft ArrowRight ArrowUp ArrowDown Home End",
																title: props.create,
																...sx(styles.dayHead),
															})
															.on("click", CalendarMessage.ClickedCreate({ day }))
															.on("focus", CalendarMessage.FocusedDay({ day }))
															.on(
																"keydown",
																({ key, alt, ctrl, meta, shift }) =>
																	DAY_KEYS.has(key) && !alt && !ctrl && !meta && !shift ? CalendarMessage.PressedDayKey({ day, key }) : undefined,
																{ preventDefault: true },
															)
															.children(number, h.span.attrs({ "aria-hidden": "true", ...sx(styles.plus) }).children("+"))
													: h.div.attrs(sx(styles.dayHead, styles.dayHeadStatic)).children(number),
												records.length > 0 &&
													h.ul.attrs(sx(styles.chips)).children(
														...shown.map((item) => h.li.key(item.id).children(chip(item, false))),
														(hidden > 0 || open) &&
															records.length > perDay &&
															h.li.key(":more").children(
																h.button
																	.attrs({
																		type: "button",
																		"aria-expanded": open ? "true" : "false",
																		"aria-label": open ? t(h, "calendar.showFewerOnFormat", { format: dayLabel.format(d) }) : t(h, "calendar.hiddenMoreOnFormat", { hidden, format: dayLabel.format(d) }),
																		...sx(styles.more),
																	})
																	.on("click", CalendarMessage.ToggledDay({ day }))
																	.children(open ? t(h, "calendar.showLess") : t(h, "calendar.hiddenMore", { hidden })),
															),
													),
												records.length > 0 &&
													h.span
														.attrs({ "aria-hidden": "true", ...sx(styles.dots) })
														.children(...records.slice(0, 3).map((item) => h.span.key(item.id).attrs(sx(styles.dot)))),
											)
									}),
								),
							),
						),
					),
				// a month with nothing on it: the caller's own empty state, when it passes `slots.empty`
				agendaDays.length === 0 && h.div.attrs(sx(slot.box)).children(h.slots.empty),
				agendaDays.length > 0 &&
					h.ol.attrs({ "aria-label": t(h, "calendar.titleAgenda", { title }), ...sx(styles.agenda) }).children(
						...agendaDays.map((day) =>
							h.li.key(day).attrs(sx(styles.agendaDay)).children(
								h.h3
									.attrs(sx(styles.agendaDate, day === today && styles.agendaToday))
									.children(h.time.attrs({ datetime: day }).children(agendaLabel.format(new Date(`${day}T00:00:00Z`)))),
								h.ul
									.attrs(sx(styles.chips, styles.agendaList))
									.children(...(days.get(day) ?? []).map((item) => h.li.key(item.id).children(chip(item, true)))),
							),
						),
					),
			)
	},
})
