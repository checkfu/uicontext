import { Component, Mount, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import { type Item, viewOf, visibleFields } from "./domain/Record.ts"
import { calendarVars } from "./calendar.stylex.ts"
import { slot } from "./Slot.ts"
import { sx, visuallyHidden } from "./Sx.ts"
import { ToastProvider } from "./Toast.ts"
import { tint } from "./tints.stylex.ts"
import { color, corner, density, font, leading, motion, space, stroke, tracking, weight } from "./tokens.stylex.ts"
import {
	Edit,
	formatValue,
	isEmpty,
	prunePending,
	refusals,
	shownEdit,
	ValueView,
} from "./Property.ts"
import { titleOf } from "./Gallery.ts"
import { recordName, RefusalToasts, refusalToasts, untoasted } from "./RecordKeys.ts"
import { makeRequestNonce } from "./RequestNonce.ts"
import { EmptyState } from "./EmptyState.ts"
import { direction, inlineKey } from "./Direction.ts"
import { labels, localeOf, localeSource, withLocale } from "./Locale.ts"
import { calendarLabels } from "./locale/en/calendar.ts"
import { dragSort, dragSortAttrs } from "./DragSort.ts"
import {
	byDay,
	CalendarEvents,
	CalendarProps,
	chipFields,
	DAY_TEXT,
	dateProperty,
	localToday,
	lockedReason,
	MONTH,
	planReschedule,
	shiftDay,
	shiftMonth,
	shownDate,
	shownRecords,
	weeksOf,
} from "./Calendar.core.ts"

export { CalendarEvents, CalendarProps, monthOf, onDay, shiftDay, shiftMonth, weeksOf } from "./Calendar.core.ts"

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

// The month and its records come from props. `today` is the device's date when the app doesn't pass one.
// The view never reads the clock: a server or build-time render would bake in its own date and the client
// could disagree on hydration. So `init` leaves it null and the `ReadToday` mount, which runs only in the
// browser after hydration, fills it in. Until then no day is marked as today.
const CalendarModel = /* @__PURE__ */ Schema.Struct({
	today: Schema.NullOr(Schema.String),
	nonce: Schema.String,
	seq: Schema.Number,
	pending: Schema.Array(Edit),
	dismissed: Schema.Array(Schema.String),
	/** refused requests already posted as toasts */
	toasted: Schema.Array(Schema.String),
	/** the chip being dragged */
	dragging: Schema.NullOr(Schema.String),
	/** the day whose every record shows, after its "more" */
	expanded: Schema.NullOr(Schema.String),
	/** a sentence for screen readers about the last move */
	said: Schema.String,
	/** the day the month's one tab stop is on; arrow keys move it */
	focusDay: Schema.optional(Schema.NullOr(Schema.String)),
})
type CalendarModel = typeof CalendarModel.Type

export const CalendarMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ActivatedRecord: { item: Schema.String },
	PickedMonth: { month: Schema.String },
	PressedPageKey: { key: Schema.String, shift: Schema.Boolean },
	CompletedReadToday: { today: Schema.String },
	/** a record's new day: a drop, an arrow key or an agent */
	MovedRecord: { item: Schema.String, day: Schema.String },
	PressedChipKey: { item: Schema.String, key: Schema.String },
	StartedDrag: { item: Schema.String },
	DroppedRecord: { item: Schema.String, day: Schema.String },
	EndedDrag: {},
	ClickedCreate: { day: Schema.String },
	ToggledDay: { day: Schema.String },
	PressedDayKey: { day: Schema.String, key: Schema.String },
	FocusedDay: { day: Schema.String },
	ClickedDismissRefusal: { request: Schema.String },
	RefusedEdits: { requests: Schema.Array(Schema.String) },
})

/** A chip dragged by pointer onto another day, or put back. */
const ChipDrag = dragSort("Calendar.Drag", (event) =>
	event.phase === "start"
		? CalendarMessage.StartedDrag({ item: event.item })
		: event.phase === "drop"
			? CalendarMessage.DroppedRecord({ item: event.item, day: event.zone })
			: event.phase === "cancel"
				? CalendarMessage.EndedDrag()
				: undefined,
)

/** Reads the device's date. A mount, so it never runs on the server and the first client render matches it. */
const ReadToday = /* @__PURE__ */ Mount.make("Calendar.ReadToday", {}, (_node: HTMLElement) => Effect.sync(() => localToday()))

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
	title: { margin: 0, marginInlineEnd: "auto", fontSize: font.lg, fontWeight: weight.semibold, letterSpacing: tracking.title, color: color.fg },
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
		fontWeight: weight.medium,
		lineHeight: leading.solid,
		textDecoration: "none",
		cursor: { default: "pointer", ":disabled": "default" },
		backgroundColor: { default: "transparent", ":hover:not(:disabled)": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
	navToday: { borderColor: color.line, color: color.fg, paddingInline: space.md },
	arrow: { fontSize: font.lg, lineHeight: leading.solid, marginTop: -2 },
	refusal: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		paddingBlock: space.xs,
		paddingInline: space.md,
		borderRadius: corner.control,
		backgroundColor: tint.dangerWash,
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
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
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
		fontWeight: weight.medium,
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
	// the day a dragged chip is over
	dayOver: {
		backgroundColor: { default: null, ":is([data-drag-over])": color.hover },
		boxShadow: { default: null, ":is([data-drag-over])": `inset 0 0 0 ${stroke.focus} ${color.focusRing}` },
	},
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
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	dayHeadStatic: { cursor: "default", backgroundColor: "transparent" },
	plus: {
		marginInlineStart: "auto",
		paddingInline: space.xs,
		color: color.muted,
		fontSize: font.sm,
		lineHeight: leading.solid,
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
		fontWeight: weight.medium,
		fontVariantNumeric: "tabular-nums",
		color: color.muted,
	},
	outsideNumber: { color: color.faint, fontVariantNumeric: "tabular-nums" },
	today: { backgroundColor: color.fg, color: color.accentFg, fontWeight: weight.semibold },
	chips: { display: { default: "flex", [NARROW]: "none" }, flexDirection: "column", gap: space.xxs, margin: 0, padding: 0, listStyle: "none" },
	// on a narrow calendar a day shows a dot per record (up to three); the agenda below names them
	dots: { display: { default: "none", [NARROW]: "flex" }, flexWrap: "wrap", gap: 3, paddingInline: space.xxs },
	dot: { width: 6, height: 6, borderRadius: corner.pill, backgroundColor: color.accent },
	agenda: { display: { default: "none", [NARROW]: "grid" }, gridTemplateColumns: "minmax(0, 1fr)", gap: space.md, margin: 0, padding: 0, listStyle: "none" },
	agendaDay: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: space.xs },
	agendaDate: { margin: 0, fontSize: font.xs, fontWeight: weight.semibold, color: color.muted },
	agendaToday: { color: color.fg },
	agendaList: { display: "flex" },
	agendaMore: { height: `calc(${density.control} + 8px)`, fontSize: font.sm },
	agendaChip: { height: `calc(${density.control} + 8px)`, lineHeight: `calc(${density.control} + 8px)`, paddingInline: space.md, fontSize: font.sm },
	chip: {
		display: "flex",
		alignItems: "center",
		gap: space.xs,
		width: "100%",
		boxSizing: "border-box",
		height: 22,
		// eslint-disable-next-line no-restricted-syntax -- the line is the chip's height, so the text sits centered
		lineHeight: "22px",
		paddingInline: { default: space.sm, [NARROW]: space.xs },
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
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	chipPending: { opacity: 0.6 },
	// a finger resting on a chip picks it up rather than opening the link's preview
	chipMovable: { WebkitTouchCallout: "none", userSelect: "none" },
	chipRefused: { boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.danger}` },
	chipTime: { color: color.muted, fontVariantNumeric: "tabular-nums" },
	chipTitle: { flexGrow: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	// in a narrow calendar a day is too narrow for glyphs: the title alone
	chipMark: { display: { default: "inline-flex", [NARROW]: "none" }, flexShrink: 0, alignItems: "center" },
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
		fontWeight: weight.medium,
		textAlign: "start",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
})

const Chip = /* @__PURE__ */ Html.ref("Calendar.chip", "button")
const DayHead = /* @__PURE__ */ Html.ref("Calendar.day", "button")
const DAY_KEYS = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"])
const CHIP_KEYS = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"])
const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 } as Record<string, number>

/** A month of days with each record on its date, and links to the months around it. */
export const Calendar = /* @__PURE__ */ Html.component({
	name: "Calendar",
	props: CalendarProps,
	model: CalendarModel,
	message: CalendarMessage,
	events: CalendarEvents,
	reads: { locale: localeSource, toast: { provider: ToastProvider, optional: true }, direction },
	slots: ["empty"],
	restore: (model) => ({ ...model, nonce: makeRequestNonce(), dragging: null }),
}).make({
	init: () => ({
		today: null,
		nonce: makeRequestNonce(),
		seq: 0,
		pending: [],
		dismissed: [],
		toasted: [],
		dragging: null,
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
			const cleared = { dragging: null }
			const plan = planReschedule(model, props, { item: itemId, day, request: `${model.nonce}.${model.seq}`, locale: localeOf($, props.locale) })
			if (plan === null) return $.evolve(cleared)
			const step = $.evolve({
				...cleared,
				seq: model.seq + 1,
				pending: [...pending, plan.edit],
				said: plan.said,
			}).emit(CalendarEvents.RequestedEdit(plan.edit))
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
			DroppedRecord: ({ item, day }) => reschedule(item, day, false),
			EndedDrag: () => (model.dragging === null ? $.model : $.evolve({ dragging: null })),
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
				movable && !agenda && styles.chipMovable,
			)
			const base = {
				title: tip(item, locked),
				"aria-label": [timeOf(item), titleOf(item)].filter((part) => part !== undefined).join(" "),
				"aria-keyshortcuts": movable ? "Alt+ArrowLeft Alt+ArrowRight Alt+ArrowUp Alt+ArrowDown" : undefined,
				"aria-busy": shown._tag === "Pending" ? "true" : undefined,
				...(movable && !agenda ? dragSortAttrs.item(item.id) : {}),
				...look,
			} satisfies Html.Attributes
			// a chip's own handler keeps its keys from the calendar's, so it pages the month itself
			const keys = ({ key, shift, alt, ctrl, meta }: Html.KeyPayload) =>
				movable && alt && !ctrl && !meta && CHIP_KEYS.has(key)
					? CalendarMessage.PressedChipKey({ item: item.id, key })
					: (key === "PageUp" || key === "PageDown") && !alt && !ctrl && !meta
						? CalendarMessage.PressedPageKey({ key, shift })
						: undefined
			return item.href === undefined
				? h.button.ref(agenda ? Chip.at(`agenda:${item.id}`) : Chip.at(item.id))
						.attrs({ type: "button", ...base })
						.on("click", CalendarMessage.ActivatedRecord({ item: item.id }))
						.on("keydown", keys, { preventDefault: true })
						.children(...chipBody(item, agenda ? styles.agendaMark : styles.chipMark))
				: h.a
						.attrs({ href: item.href, ...base })
						.on("keydown", keys, { preventDefault: true })
						.children(...chipBody(item, agenda ? styles.agendaMark : styles.chipMark))
		}
		const agendaDays = weeks.flat().filter((day) => day.startsWith(month) && (days.get(day)?.length ?? 0) > 0)
		// a busy day names its first few, like a day in the grid, and the rest after its "more"
		const agendaPerDay = Math.max(perDay, 5)
		const agendaOf = (day: string) => {
			const records = days.get(day) ?? []
			const open = model.expanded === day
			const shown = open || records.length <= agendaPerDay ? records : records.slice(0, agendaPerDay - 1)
			const hidden = records.length - shown.length
			const d = new Date(`${day}T00:00:00Z`)
			return [
				...shown.map((item) => h.li.key(item.id).children(chip(item, true))),
				records.length > agendaPerDay && h.li.key(":more").children(
					h.button
						.attrs({
							type: "button",
							"aria-expanded": open ? "true" : "false",
							"aria-label": open ? t(h, "calendar.showFewerOnFormat", { format: dayLabel.format(d) }) : t(h, "calendar.hiddenMoreOnFormat", { hidden, format: dayLabel.format(d) }),
							...sx(styles.more, styles.agendaMore),
						})
						.on("click", CalendarMessage.ToggledDay({ day }))
						.children(open ? t(h, "calendar.showLess") : t(h, "calendar.hiddenMore", { hidden })),
				),
			]
		}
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
			.children(
				h.div.attrs(sx(styles.head, props.controls === false && props.links === undefined && visuallyHidden)).children(h.h2.attrs({ id: titleId, ...sx(styles.title) }).children(title), nav),
				h.div.attrs({ "aria-live": "polite", ...sx(visuallyHidden) }).children(refused.at(-1)?.message ?? model.said),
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
						(props.readOnly === undefined ? h.tbody.onMount(ChipDrag({})) : h.tbody).children(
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
										return cell
											.attrs({
												...(props.readOnly === undefined ? dragSortAttrs.zone(day, false) : {}),
												...sx(styles.day, outside && styles.outside, props.readOnly === undefined && styles.dayOver),
											})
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
									.children(...agendaOf(day)),
							),
						),
					),
			)
	},
})
