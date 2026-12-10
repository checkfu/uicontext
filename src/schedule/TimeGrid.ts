import { Component, Mount, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Queue, Schema, Stream } from "effect"
import * as Agent from "../agent/Agent.ts"
import { addDays, epochDay, firstDayOfWeek, IsoDate, TimeZoneId, wallTime, weekdayOf, zoneName } from "../dates/DateMath.ts"
import { Outcome } from "../domain/Outcome.ts"
import { makeRequestNonce } from "../RequestNonce.ts"
import { SegmentedControl } from "../SegmentedControl.ts"
import { direction, inlineKey } from "../Direction.ts"
import { Spoken } from "../Spoken.ts"
import { sx, visuallyHidden } from "../Sx.ts"
import { tint } from "../tints.stylex.ts"
import { choice, color, corner, density, elevation, font, leading, motion, space, stroke, tracking, weight, state } from "../tokens.stylex.ts"
import { HoursRange } from "./Availability.ts"
import { daysOf, periodDays, periodTitle, TimeGridView } from "./Period.ts"
import { durationMinutes, eventAnchor, type EventColor, millis, Occurrence } from "./Events.ts"
import { allDayBars, clockMinutes, dayLength, dayStart, instantAt, isTimed, layoutDay, type PlacedSegment, segmentsOfDay } from "./Layout.ts"
import { iconStroke } from "../IconStroke.ts"
import { anchorName } from "../Anchor.ts"
import { labels, localeOf, localeSource, timeZoneOf, withLocale, withNotes } from "../Locale.ts"
import { timeGridLabels } from "../locale/en/timeGrid.ts"

export { daysOf, periodDays, periodTitle, TimeGridView } from "./Period.ts"

const { t } = labels(timeGridLabels)

// TimeGrid: a day, three days, a work week or a week of hours, with the events on them. Overlapping
// events sit side by side; an event past midnight shows on both days; all-day events and trips sit
// in a row above the hours. Drag on empty hours to make an event, drag an event to move it, drag its
// top or bottom edge to change its times; each snaps to `step` minutes, shows where it will land, and
// Escape cancels. On a touch screen, press and hold to make or move, and swipe to change days. From
// the keyboard the hours are one tab stop: the arrow keys move a slot and land on events in the way,
// Shift with Up or Down grows the slot or an event, Alt with an arrow moves an event, Enter makes one
// or opens one, Delete asks to remove it.
//
// The grid never writes. It asks: `RequestedCreate`, `RequestedChange` (with the times it had, for
// an Undo) and `RequestedDelete`, shows a change at once, and settles when the app answers through
// `outcomes` or the occurrence comes back with the new times. It draws times in `timeZone`, with an
// optional second zone beside the hours, and shades the time outside `workingHours`. A narrow grid
// (a phone) shows one day whatever the view.
//
//   TimeGrid(h, { props: { label: "Calendar", occurrences, date, view: "week", timeZone, now },
//     onEmit: { RequestedChange: (change) => Msg.RequestedChangeEvent(change), ... } })

export const TimeGridProps = /* @__PURE__ */ Schema.Struct({
	/** what the grid shows: "Team calendar" */
	label: Schema.String,
	/** the occurrences to draw (see `expandEvents`); the grid picks the ones on its days */
	occurrences: Schema.Array(Occurrence),
	/** a day in the period shown */
	date: IsoDate,
	view: TimeGridView,
	/** the spans the view switch offers, such as ["day", "week"]; all four by default, and no switch for one */
	views: Schema.optional(Schema.Array(TimeGridView)),
	/** the zone times are drawn in */
	timeZone: TimeZoneId,
	/** a second zone, its hours beside the first */
	secondZone: Schema.optional(TimeZoneId),
	/** the app's current instant (ISO): today and the line across it */
	now: Schema.String,
	/** the first day of the week, 0 (Sunday) to 6; the locale's by default */
	weekStart: Schema.optional(Schema.Number),
	/** minutes a drag or an arrow key snaps to; 15 by default */
	step: Schema.optional(Schema.Int),
	/** minutes a click or Enter makes; 30 by default */
	defaultDuration: Schema.optional(Schema.Int),
	/** working hours per weekday, Sunday first, in `timeZone`; the rest is shaded */
	workingHours: Schema.optional(Schema.Array(Schema.Array(HoursRange))),
	/** the occurrence whose details are open: it's marked, and an EventPopover anchors to it */
	selected: Schema.optional(Schema.NullOr(Schema.String)),
	/** why nothing can be changed here: "You can view this calendar, not edit it" */
	readOnly: Schema.optional(Schema.String),
	/** the answers to its requests */
	outcomes: Schema.optional(Schema.Array(Outcome)),
	/** draw the title, Today, Previous, Next and the view switch; true by default */
	controls: Schema.optional(Schema.Boolean),
	locale: Schema.optional(Schema.String),
	hour12: Schema.optional(Schema.Boolean),
	/** the minute to scroll to as it opens; an hour before working hours by default */
	scrollTo: Schema.optional(Schema.Int),
	agentId: Schema.optional(Schema.String),
})
export type TimeGridProps = typeof TimeGridProps.Type

const DragKind = /* @__PURE__ */ Schema.Literals(["create", "move", "start", "end"])
type DragKind = typeof DragKind.Type

const Pending = /* @__PURE__ */ Schema.Struct({ request: Schema.String, occurrence: Schema.String, start: Schema.String, end: Schema.String })

const TimeGridModel = /* @__PURE__ */ Schema.Struct({
	nonce: Schema.String,
	seq: Schema.Number,
	/** changes asked for and not yet settled, shown at once */
	pending: Schema.Array(Pending),
	/** refusals the person closed */
	dismissed: Schema.Array(Schema.String),
	/** what a drag will make or change: the ghost */
	drag: Schema.NullOr(Schema.Struct({ kind: DragKind, occurrence: Schema.NullOr(Schema.String), start: Schema.String, end: Schema.String })),
	/** the keyboard's slot: a day, a minute and how many steps it covers */
	cursor: Schema.Struct({ day: Schema.NullOr(IsoDate), minute: Schema.Number, span: Schema.Number }),
	/** the occurrence the keyboard is on, or null for the slot */
	focused: Schema.NullOr(Schema.String),
	/** the grid is phone-narrow: one day, swipes */
	narrow: Schema.NullOr(Schema.Boolean),
	/** shows every all-day row */
	allDayOpen: Schema.Boolean,
	/** a sentence for screen readers about the last change */
	said: Schema.String,
})
type TimeGridModel = typeof TimeGridModel.Type

export const TimeGridMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	MeasuredWidth: { narrow: Schema.Boolean },
	/** a drag moved to another slot: where it started and where the pointer is, as day indexes and floored minutes */
	DraggedGhost: { kind: DragKind, occurrence: Schema.NullOr(Schema.String), fromDay: Schema.Number, fromMinute: Schema.Number, day: Schema.Number, minute: Schema.Number },
	DroppedGhost: {},
	CancelledGhost: {},
	ClickedSlot: { day: Schema.Number, minute: Schema.Number },
	SwipedDay: { by: Schema.Number },
	ClickedEvent: { occurrence: Schema.String },
	FocusedEvent: { occurrence: Schema.String },
	FocusedCursor: {},
	PressedEventKey: { occurrence: Schema.String, key: Schema.String, shift: Schema.Boolean, alt: Schema.Boolean },
	PressedCursorKey: { key: Schema.String, shift: Schema.Boolean, alt: Schema.Boolean },
	PickedDate: { date: IsoDate },
	PickedView: { view: TimeGridView },
	ClickedDayHeader: { date: IsoDate },
	ClickedAllDay: { date: IsoDate },
	ToggledAllDay: {},
	ClickedDismissRefusal: { request: Schema.String },
	/** an agent makes an event: two ISO instants */
	RequestedCreateEvent: { start: Schema.String, end: Schema.String },
	/** an agent moves or retimes an occurrence */
	RequestedMoveEvent: { occurrence: Schema.String, start: Schema.String, end: Schema.String },
})
type TimeGridMessage = typeof TimeGridMessage.Type

export const TimeGridEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** show another period: a day in it */
	RequestedDate: { date: IsoDate },
	RequestedView: { view: TimeGridView },
	/** open an occurrence's details */
	RequestedOpen: { occurrence: Schema.String },
	/** a new event over these times (ISO instants), or these days when `allDay` */
	RequestedCreate: { start: Schema.String, end: Schema.String, allDay: Schema.Boolean },
	/** new times for an occurrence; `previous` are the times it had, for an Undo. Answer through `outcomes` */
	RequestedChange: {
		request: Schema.String,
		occurrence: Schema.String,
		start: Schema.String,
		end: Schema.String,
		previous: Schema.Struct({ start: Schema.String, end: Schema.String }),
	},
	RequestedDelete: { occurrence: Schema.String },
})

const DAY_MS = 86_400_000

const viewsOf = (props: TimeGridProps): ReadonlyArray<TimeGridView> => {
	const views = TimeGridView.literals.filter((v) => props.views === undefined || props.views.includes(v))
	return views.length === 0 ? [props.view] : views
}

const viewLabels: Record<TimeGridView, string> = { day: "Day", "3day": "3 days", workweek: "Work week", week: "Week" }

const weekStartOf = (props: TimeGridProps) => Math.min(6, Math.max(0, Math.trunc(props.weekStart ?? firstDayOfWeek(props.locale))))
const stepOf = (props: TimeGridProps) => Math.min(60, Math.max(5, props.step ?? 15))
const lengthOf = (props: TimeGridProps) => Math.max(stepOf(props), props.defaultDuration ?? 30)
const todayOf = (props: TimeGridProps) => wallTime(millis(props.now), props.timeZone).date

/** The occurrences as shown: a change in flight in its new place. */
const shownOccurrences = (model: TimeGridModel, props: TimeGridProps): ReadonlyArray<Occurrence> =>
	model.pending.length === 0
		? props.occurrences
		: props.occurrences.map((o) => {
				const moved = model.pending.findLast((p) => p.occurrence === o.id)
				return moved === undefined ? o : { ...o, start: moved.start, end: moved.end }
			})

/** Pending changes the app has answered, or that came back in the occurrences, dropped. */
const settle = (pending: TimeGridModel["pending"], props: TimeGridProps) =>
	pending.filter((p) => {
		const outcome = props.outcomes?.find((o) => o.request === p.request)
		if (outcome !== undefined && outcome._tag !== "Pending") return false
		const now = props.occurrences.find((o) => o.id === p.occurrence)
		return now !== undefined && !(millis(now.start) === millis(p.start) && millis(now.end) === millis(p.end))
	})

const refusals = (model: TimeGridModel, props: TimeGridProps) =>
	(props.outcomes ?? []).flatMap((o) => (o._tag === "Refused" && !model.dismissed.includes(o.request) ? [o] : []))

const lockedOf = (props: TimeGridProps, o: Occurrence | undefined) => props.readOnly ?? o?.locked

const timeFormat = (props: TimeGridProps, zone = props.timeZone) =>
	new Intl.DateTimeFormat(props.locale, { hour: "numeric", minute: "2-digit", timeZone: zone, ...(props.hour12 === undefined ? {} : { hour12: props.hour12 }) })

/** "9:00 – 10:30 AM" in the grid's zone. */
const rangeText = (props: TimeGridProps, start: string, end: string) => {
	const a = millis(start)
	const b = Math.max(a, millis(end))
	// across midnight the days say which side is which: "Thu 10:30 PM – Fri 1:00 AM"
	if (b - a >= 60_000 && wallTime(a, props.timeZone).date !== wallTime(b - 60_000, props.timeZone).date) {
		const f = new Intl.DateTimeFormat(props.locale, { weekday: "short", hour: "numeric", minute: "2-digit", timeZone: props.timeZone, ...(props.hour12 === undefined ? {} : { hour12: props.hour12 }) })
		return `${f.format(a)} – ${f.format(b)}`
	}
	return timeFormat(props).formatRange(a, b)
}

const dayFormat = (props: TimeGridProps, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(props.locale, { ...options, timeZone: "UTC" })
const dayName = (props: TimeGridProps, day: IsoDate) => dayFormat(props, { weekday: "long", month: "long", day: "numeric" }).format(epochDay(day) * DAY_MS)

const describe = (props: TimeGridProps, o: Occurrence) =>
	[
		o.title === "" ? "Untitled event" : o.title,
		o.allDay === true ? "all day" : rangeText(props, o.start, o.end),
		o.allDay === true ? undefined : dayName(props, wallTime(millis(o.start), props.timeZone).date),
		o.location,
		o.repeats === true ? "repeats" : undefined,
		o.response === "declined" ? "declined" : o.response === "tentative" ? "maybe" : undefined,
	].filter((part) => part !== undefined && part !== "").join(", ")

/** The pieces of each shown day, laid out. */
const placedDays = (occurrences: ReadonlyArray<Occurrence>, days: ReadonlyArray<IsoDate>, zone: TimeZoneId) => {
	const timed = occurrences.filter((o) => isTimed(o, zone))
	return days.map((day) => layoutDay(segmentsOfDay(timed, day, zone)))
}

/** The occurrence the keyboard should land on at `minute` of a day: the first column's that covers it. */
const coveringAt = (placed: ReadonlyArray<PlacedSegment>, minute: number) =>
	placed.filter((p) => p.top <= minute && minute < p.bottom).sort((a, b) => a.column - b.column)[0]

const SNAPSHOT_EVENTS = 30

const TimeGridAgent = Agent.contract({
	component: "TimeGrid",
	message: TimeGridMessage,
	id: (props: TimeGridProps) => props.agentId ?? `time-grid:${props.label}`,
	label: (_model: TimeGridModel, props) => props.label,
	snapshot: {
		schema: Schema.Struct({
			view: Schema.String,
			timeZone: Schema.String,
			days: Schema.Array(Schema.String),
			events: Schema.Array(Schema.Struct({ id: Schema.String, title: Schema.String, start: Schema.String, end: Schema.String, allDay: Schema.Boolean })),
			more: Schema.Number,
			readOnly: Schema.NullOr(Schema.String),
		}),
		from: (model, props) => {
			const days = daysOf(props.date, props.view, weekStartOf(props), model.narrow === true)
			const lo = dayStart(days[0]!, props.timeZone)
			const hi = dayStart(addDays(days.at(-1)!, 1), props.timeZone)
			const shown = shownOccurrences(model, props).filter((o) => o.allDay === true ? o.end >= days[0]! && o.start <= days.at(-1)! : millis(o.start) < hi && millis(o.end) > lo)
			return {
				view: model.narrow === true ? "day" : props.view,
				timeZone: props.timeZone,
				days,
				events: shown.slice(0, SNAPSHOT_EVENTS).map((o) => ({ id: o.id, title: o.title, start: o.start, end: o.end, allDay: o.allDay === true })),
				more: Math.max(0, shown.length - SNAPSHOT_EVENTS),
				readOnly: props.readOnly ?? null,
			}
		},
	},
	choices: (_model, props) => props.occurrences.map((o) => ({ value: o.id, label: o.title })),
	actions: {
		PickedDate: { description: 'Show the period around a day, "YYYY-MM-DD"' },
		PickedView: {
			description: "Show a day, 3 days, the work week or the week",
			check: (_model, props, m: { readonly view: TimeGridView }) => (viewsOf(props).includes(m.view) ? undefined : `Pick one of: ${viewsOf(props).join(", ")}.`),
		},
		ClickedEvent: {
			description: "Open an event's details by its id",
			check: (_model, props, m: { readonly occurrence: string }) => (props.occurrences.some((o) => o.id === m.occurrence) ? undefined : `There's no event ${m.occurrence}.`),
		},
		RequestedCreateEvent: {
			description: "Make an event over two ISO instants; the app asks for its title",
			enabled: (_model, props) => props.readOnly === undefined,
			check: (_model, _props, m: { readonly start: string; readonly end: string }) =>
				Number.isNaN(millis(m.start)) || Number.isNaN(millis(m.end)) ? "Give two ISO instants." : millis(m.end) <= millis(m.start) ? "The end comes after the start." : undefined,
		},
		RequestedMoveEvent: {
			description: "Give an event new times: its id and two ISO instants",
			enabled: (_model, props) => props.readOnly === undefined,
			check: (_model, props, m: { readonly occurrence: string; readonly start: string; readonly end: string }) => {
				const o = props.occurrences.find((x) => x.id === m.occurrence)
				if (o === undefined) return `There's no event ${m.occurrence}.`
				if (Number.isNaN(millis(m.start)) || millis(m.end) <= millis(m.start)) return "Give two ISO instants, the end after the start."
				return lockedOf(props, o)
			},
		},
	},
})

// ── Gestures ─────────────────────────────────────────────────────────────────────────────────────

const HOLD_MS = 450
const SLOP = 6

/**
 * The pointer on the hours, as messages: a drag to make, move or resize, a click on an empty slot, a
 * press-and-hold on touch, and a sideways swipe. Reports a drag only when it reaches another slot, so
 * a drag re-renders a few times an hour of travel, not on every pixel. The grid's config is read from
 * the element's data attributes as each press starts.
 */
const TrackGestures = /* @__PURE__ */ Mount.makeStream("TimeGrid.TrackGestures", {}, (node: HTMLElement) =>
	Stream.callback<TimeGridMessage>((queue) =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const send = (m: TimeGridMessage) => Queue.offerUnsafe(queue, m)
				type Press = {
					pointer: number
					touch: boolean
					kind: DragKind
					occurrence: string | null
					x: number
					y: number
					lastX: number
					lastY: number
					fromDay: number
					fromMinute: number
					day: number
					minute: number
					mode: "pending" | "drag" | "swipe" | "done"
					timer: number | undefined
					startedAt: number
				}
				let press: Press | null = null
				let swallowClick = false
				let frame: number | undefined
				const columns = () => [...node.querySelectorAll<HTMLElement>("[data-tg-day]")]
				const scroller = () => node.closest<HTMLElement>("[data-tg-scroller]")
				const step = () => Number(node.dataset["tgStep"] ?? 15)
				const editable = () => node.dataset["tgEditable"] === "true"
				/** the day index and floored slot minute under a point */
				const slotAt = (x: number, y: number): { day: number; minute: number } | null => {
					const list = columns()
					if (list.length === 0) return null
					let best = 0
					let bestDistance = Number.POSITIVE_INFINITY
					list.forEach((column, index) => {
						const rect = column.getBoundingClientRect()
						const distance = x < rect.left ? rect.left - x : x > rect.right ? x - rect.right : 0
						if (distance < bestDistance) {
							bestDistance = distance
							best = index
						}
					})
					const rect = list[best]!.getBoundingClientRect()
					const raw = ((y - rect.top) / rect.height) * 1440
					const s = step()
					return { day: Number(list[best]!.dataset["tgDay"]), minute: Math.min(1440 - s, Math.max(0, Math.floor(raw / s) * s)) }
				}
				const report = (p: Press) => {
					const slot = slotAt(p.lastX, p.lastY)
					if (slot === null) return
					// a resize stays on its own day; a create too
					const day = p.kind === "move" ? slot.day : p.fromDay
					if (p.mode === "drag" && day === p.day && slot.minute === p.minute) return
					p.day = day
					p.minute = slot.minute
					send(TimeGridMessage.DraggedGhost({ kind: p.kind, occurrence: p.occurrence, fromDay: p.fromDay, fromMinute: p.fromMinute, day, minute: slot.minute }))
				}
				// near the scroller's top or bottom edge a drag scrolls, faster the closer it is
				const autoscroll = () => {
					frame = undefined
					const p = press
					const box = scroller()
					if (p === null || p.mode !== "drag" || box === null) return
					const rect = box.getBoundingClientRect()
					const head = box.querySelector<HTMLElement>("[data-tg-head]")?.getBoundingClientRect().height ?? 0
					const top = rect.top + head
					const edge = 40
					const speed = p.lastY < top + edge ? -Math.ceil((top + edge - p.lastY) / 4) : p.lastY > rect.bottom - edge ? Math.ceil((p.lastY - rect.bottom + edge) / 4) : 0
					if (speed !== 0) {
						box.scrollTop += speed
						report(p)
						frame = requestAnimationFrame(autoscroll)
					}
				}
				const swipeTargets = () => [...(node.closest("[data-tg-frame]")?.querySelectorAll<HTMLElement>("[data-tg-swipe]") ?? [])]
				const setSwipe = (dx: number, settle: boolean) => {
					for (const target of swipeTargets()) {
						target.style.transition = settle ? `transform ${motion.move} ${motion.easeOut}` : "none"
						target.style.transform = dx === 0 ? "" : `translateX(${dx}px)`
					}
				}
				const startDrag = (p: Press) => {
					p.mode = "drag"
					node.dataset["tgDragging"] = ""
					if (node.hasPointerCapture(p.pointer) === false) node.setPointerCapture(p.pointer)
					if (p.touch) navigator.vibrate?.(8)
					report(p)
				}
				const end = (cancelled: boolean) => {
					const p = press
					if (p === null) return
					press = null
					if (p.timer !== undefined) clearTimeout(p.timer)
					if (frame !== undefined) cancelAnimationFrame(frame)
					frame = undefined
					delete node.dataset["tgDragging"]
					if (p.mode === "drag") {
						// only the click this release makes, if it makes one (a touch drag makes none)
						swallowClick = true
						setTimeout(() => { swallowClick = false }, 0)
						send(cancelled ? TimeGridMessage.CancelledGhost() : TimeGridMessage.DroppedGhost())
					} else if (p.mode === "swipe") {
						const dx = p.lastX - p.x
						const velocity = Math.abs(dx) / Math.max(1, performance.now() - p.startedAt)
						const width = node.getBoundingClientRect().width
						if (!cancelled && (Math.abs(dx) > width * 0.25 || velocity > 0.11) && Math.abs(dx) > 24) {
							// right to left goes forward; the other way in a right-to-left page
							const rtl = getComputedStyle(node).direction === "rtl"
							send(TimeGridMessage.SwipedDay({ by: (dx < 0) !== rtl ? 1 : -1 }))
							setSwipe(0, false)
						} else setSwipe(0, true)
					} else if (p.mode === "pending" && !p.touch && !cancelled && p.occurrence === null && editable()) {
						const slot = slotAt(p.x, p.y)
						if (slot !== null) send(TimeGridMessage.ClickedSlot(slot))
					}
				}
				const down = (event: PointerEvent) => {
					if (press !== null || (event.pointerType === "mouse" && event.button !== 0)) return
					const target = event.target instanceof Element ? event.target : null
					if (target === null || target.closest("[data-tg-cursor]") !== null) return
					const occurrenceElement = target.closest<HTMLElement>("[data-tg-occurrence]")
					const handle = target.closest<HTMLElement>("[data-tg-handle]")?.dataset["tgHandle"]
					const movable = occurrenceElement?.dataset["tgMovable"] === "true"
					const slot = slotAt(event.clientX, event.clientY)
					if (slot === null) return
					const touch = event.pointerType !== "mouse"
					const kind: DragKind = occurrenceElement === null ? "create" : handle === "start" ? "start" : handle === "end" ? "end" : "move"
					const p: Press = {
						pointer: event.pointerId, touch, kind,
						occurrence: occurrenceElement?.dataset["tgOccurrence"] ?? null,
						x: event.clientX, y: event.clientY, lastX: event.clientX, lastY: event.clientY,
						fromDay: slot.day, fromMinute: slot.minute, day: -1, minute: -1,
						mode: "pending", timer: undefined, startedAt: performance.now(),
					}
					const canDrag = editable() && (occurrenceElement === null || movable)
					press = p
					if (touch) {
						// hold still to make or move; a move before then scrolls or swipes
						if (canDrag) p.timer = window.setTimeout(() => {
							if (press === p && p.mode === "pending") startDrag(p)
						}, HOLD_MS)
					} else if (canDrag) {
						// no text selection while dragging; the capture waits for a real drag, so a click still lands on its event
						event.preventDefault()
					}
				}
				const move = (event: PointerEvent) => {
					const p = press
					if (p === null || event.pointerId !== p.pointer) return
					p.lastX = event.clientX
					p.lastY = event.clientY
					const dx = p.lastX - p.x
					const dy = p.lastY - p.y
					if (p.mode === "pending") {
						if (Math.hypot(dx, dy) < SLOP) return
						if (p.touch) {
							if (p.timer !== undefined) clearTimeout(p.timer)
							p.timer = undefined
							if (Math.abs(dx) > Math.abs(dy) * 1.2) {
								p.mode = "swipe"
								node.setPointerCapture(p.pointer)
							} else {
								// a vertical move is the browser's scroll
								press = null
								return
							}
						} else if (editable() && (p.occurrence === null || node.querySelector(`[data-tg-occurrence="${CSS.escape(p.occurrence)}"]`)?.getAttribute("data-tg-movable") === "true")) {
							startDrag(p)
						} else {
							return
						}
					}
					if (p.mode === "swipe") {
						// past a quarter of the width it resists, as an edge does
						const width = node.getBoundingClientRect().width
						const limit = width * 0.35
						const damped = Math.abs(dx) <= limit ? dx : Math.sign(dx) * (limit + (Math.abs(dx) - limit) * 0.3)
						setSwipe(damped, false)
						return
					}
					if (p.mode === "drag") {
						report(p)
						if (frame === undefined) frame = requestAnimationFrame(autoscroll)
					}
				}
				const up = (event: PointerEvent) => {
					if (press !== null && event.pointerId === press.pointer) end(false)
				}
				const cancel = (event: PointerEvent) => {
					if (press !== null && event.pointerId === press.pointer) end(true)
				}
				// once a hold has started a drag, the finger moves it instead of scrolling the page
				const touchmove = (event: TouchEvent) => {
					if (press !== null && (press.mode === "drag" || press.mode === "swipe") && event.cancelable) event.preventDefault()
				}
				const keydown = (event: KeyboardEvent) => {
					if (event.key === "Escape" && press !== null && press.mode === "drag") {
						event.preventDefault()
						event.stopPropagation()
						end(true)
					}
				}
				// the click that ends a drag isn't a click on what it ended over
				const click = (event: MouseEvent) => {
					if (!swallowClick) return
					swallowClick = false
					event.preventDefault()
					event.stopPropagation()
				}
				const contextmenu = (event: Event) => {
					if (press !== null && press.touch) event.preventDefault()
				}
				node.addEventListener("pointerdown", down)
				node.addEventListener("pointermove", move)
				node.addEventListener("pointerup", up)
				node.addEventListener("pointercancel", cancel)
				// eslint-disable-next-line no-restricted-syntax -- touch-action can't change once a finger is down, and the hold decides mid-gesture
				node.addEventListener("touchmove", touchmove, { passive: false })
				node.addEventListener("click", click, { capture: true })
				node.addEventListener("contextmenu", contextmenu)
				document.addEventListener("keydown", keydown, { capture: true })
				return () => {
					if (press?.timer !== undefined) clearTimeout(press.timer)
					if (frame !== undefined) cancelAnimationFrame(frame)
					node.removeEventListener("pointerdown", down)
					node.removeEventListener("pointermove", move)
					node.removeEventListener("pointerup", up)
					node.removeEventListener("pointercancel", cancel)
					node.removeEventListener("touchmove", touchmove)
					node.removeEventListener("click", click, { capture: true })
					node.removeEventListener("contextmenu", contextmenu)
					document.removeEventListener("keydown", keydown, { capture: true })
				}
			}),
			(cleanup) => Effect.sync(cleanup),
		),
	),
)

/** Reports whether the grid is phone-narrow: as it mounts, then on each crossing. */
const TrackNarrow = /* @__PURE__ */ Mount.makeStream("TimeGrid.TrackNarrow", {}, (node: HTMLElement) =>
	Stream.callback<TimeGridMessage>((queue) =>
		Effect.acquireRelease(
			Effect.sync(() => {
				let last: boolean | undefined
				const check = (width: number) => {
					// a hidden copy measures nothing
					if (width === 0) return
					const narrow = width < 600
					if (narrow === last) return
					last = narrow
					Queue.offerUnsafe(queue, TimeGridMessage.MeasuredWidth({ narrow }))
				}
				// its layout width: a scaled-down preview of the grid is still the grid's full width
				check(node.offsetWidth)
				const observer = new ResizeObserver((entries) => {
					for (const entry of entries) check(entry.contentRect.width)
				})
				observer.observe(node)
				return observer
			}),
			(observer) => Effect.sync(() => observer.disconnect()),
		),
	),
)

/** Scrolls the hours to `minute` once, as the grid opens. */
const ScrollToMinute = /* @__PURE__ */ Mount.make("TimeGrid.ScrollToMinute", { args: { minute: Schema.Number } }, (node: HTMLElement, args) =>
	Effect.sync(() => {
		const body = node.querySelector<HTMLElement>("[data-tg-body]")
		const head = node.querySelector<HTMLElement>("[data-tg-head]")?.offsetHeight ?? 0
		if (body === null) return
		const top = body.getBoundingClientRect().top - node.getBoundingClientRect().top + node.scrollTop
		// half a label higher, so the hour at the top shows whole rather than cut through its middle
		node.scrollTop = Math.max(0, top - head + (body.offsetHeight * args.minute) / 1440 - 8)
	}).pipe(Effect.as(Component.noop)),
)

const Cursor = /* @__PURE__ */ Html.ref("TimeGrid.cursor", "div")
const EventButton = /* @__PURE__ */ Html.ref("TimeGrid.event", "button")

// ── Styles ───────────────────────────────────────────────────────────────────────────────────────

const NARROW = "@container time-grid (max-width: 599px)"
const COARSE = "@media (pointer: coarse)"
const HOVER = "@media (hover: hover) and (pointer: fine)"

const styles = stylex.create({
	root: {
		display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0, minWidth: 0,
		containerType: "inline-size", containerName: "time-grid", color: color.fg, backgroundColor: color.panel,
	},
	toolbar: {
		display: "flex", alignItems: "center", flexWrap: "wrap", gap: space.md, flexShrink: 0,
		paddingBlock: space.md, paddingInline: { default: space.lg, [NARROW]: space.md },
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line,
	},
	title: { margin: 0, marginInlineEnd: "auto", minWidth: 0, fontSize: font.lg, fontWeight: weight.semibold, letterSpacing: tracking.title, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" },
	nav: { display: "inline-flex", alignItems: "center", gap: space.xxs },
	navButton: {
		display: "inline-flex", alignItems: "center", justifyContent: "center", boxSizing: "border-box",
		blockSize: { default: `calc(${density.control} - 2px)`, [COARSE]: density.control }, minInlineSize: { default: `calc(${density.control} - 2px)`, [COARSE]: density.control }, paddingInline: space.sm,
		borderWidth: stroke.control, borderStyle: "solid", borderColor: "transparent", borderRadius: corner.control,
		backgroundColor: { default: "transparent", [HOVER]: { default: "transparent", ":hover": color.hover } },
		color: color.muted, fontFamily: "inherit", fontSize: font.sm, fontWeight: weight.medium, cursor: "pointer",
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "background-color, transform", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: stroke.focusGap,
	},
	today: { borderColor: color.line, color: color.fg, paddingInline: space.md },
	chevron: { inlineSize: 16, blockSize: 16, flexShrink: 0 },
	flip: { transform: { default: "none", ":dir(rtl)": "scaleX(-1)" } },
	views: { display: { default: "inline-flex", [NARROW]: "none" } },
	refusal: {
		display: "flex", alignItems: "center", gap: space.sm, marginInline: space.lg, marginBlockStart: space.sm, paddingBlock: space.xs, paddingInline: space.md,
		borderRadius: corner.control, backgroundColor: tint.dangerWash, color: color.danger, fontSize: font.sm,
	},
	dismiss: {
		marginInlineStart: "auto", minInlineSize: { default: 24, [COARSE]: density.control }, minBlockSize: { default: 24, [COARSE]: density.control },
		borderWidth: 0, padding: 0, backgroundColor: "transparent", color: "inherit", cursor: "pointer", fontSize: font.base,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	frame: { position: "relative", display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0, overflow: "hidden" },
	scroller: { flexGrow: 1, minHeight: 0, overflowY: "auto", overflowX: "hidden", overscrollBehavior: "contain", scrollbarGutter: "stable" },
	head: {
		position: "sticky", insetBlockStart: 0, zIndex: 3, display: "grid", backgroundColor: color.panel,
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line,
	},
	row: { display: "grid", gridColumn: "2", minWidth: 0 },
	gutterHead: {
		gridColumn: "1", display: "flex", alignItems: "end", justifyContent: "end", gap: space.xs, paddingInlineEnd: space.sm, paddingBlockEnd: space.xs,
		fontSize: font.xxs, color: color.faint, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap",
	},
	zoneTag: { minInlineSize: 0, overflow: "hidden", textOverflow: "ellipsis", textAlign: "end" },
	dayHead: {
		display: "flex", alignItems: "baseline", justifyContent: "center", gap: space.xs, minWidth: 0,
		blockSize: { default: 44, [COARSE]: 48 }, paddingInline: space.xxs, borderWidth: 0, backgroundColor: "transparent",
		color: color.muted, fontFamily: "inherit", fontSize: font.sm, cursor: "pointer", whiteSpace: "nowrap", overflow: "hidden",
		borderInlineStartWidth: stroke.hairline, borderInlineStartStyle: "solid", borderInlineStartColor: color.line, alignContent: "center", alignSelf: "stretch",
		paddingBlockStart: space.lg,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	weekdayName: { fontSize: font.xs, textTransform: "uppercase", letterSpacing: tracking.caps },
	dateNumber: {
		display: "inline-grid", placeItems: "center", minInlineSize: 26, blockSize: 26, borderRadius: corner.pill, paddingInline: space.xxs,
		fontSize: font.lg, fontWeight: weight.semibold, color: color.fg, fontVariantNumeric: "tabular-nums",
		backgroundColor: { default: "transparent", [HOVER]: { default: "transparent", ":is(button:hover *)": color.hover } },
	},
	pickedNumber: { backgroundColor: { default: color.fg, [HOVER]: color.fg }, color: color.panel },
	// on a touch screen the week runs edge to edge, so each day is a whole target
	strip: { gridColumnStart: "1", gridColumnEnd: "-1", paddingBlock: space.xs, paddingInline: { default: space.sm, [COARSE]: 0 } },
	stripDay: {
		display: "flex", flexDirection: "column", alignItems: "center", gap: space.xxs, minBlockSize: 56, paddingBlock: space.xs, borderWidth: 0, borderRadius: corner.control,
		backgroundColor: "transparent", color: color.muted, fontFamily: "inherit", cursor: "pointer",
		transform: { default: "none", ":active": `scale(${motion.press})` }, transitionProperty: "transform", transitionDuration: motion.fast,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	stripDot: { inlineSize: 4, blockSize: 4, borderRadius: corner.pill, backgroundColor: "transparent" },
	stripDotOn: { backgroundColor: color.faint },
	// today is the accent, not red: red means something is wrong
	todayNumber: { backgroundColor: { default: color.accent, [HOVER]: color.accent }, color: color.accentFg },
	pastDay: { color: color.faint },
	allDay: { position: "relative", display: "grid", gridColumn: "2", minWidth: 0, paddingBlock: space.xxs, gap: space.xxs },
	allDayGutter: {
		gridColumn: "1", display: "flex", alignItems: "start", justifyContent: "end", paddingInlineEnd: space.sm, paddingBlockStart: space.xs,
		fontSize: font.xxs, color: color.faint, borderBlockStartWidth: stroke.hairline, borderBlockStartStyle: "solid", borderBlockStartColor: color.line,
	},
	allDayBorder: { borderBlockStartWidth: stroke.hairline, borderBlockStartStyle: "solid", borderBlockStartColor: color.line },
	allDayCell: {
		minBlockSize: { default: 26, [COARSE]: density.control }, borderWidth: 0, padding: 0, backgroundColor: { default: "transparent", [HOVER]: { default: "transparent", ":hover": color.hover } },
		borderInlineStartWidth: stroke.hairline, borderInlineStartStyle: "solid", borderInlineStartColor: color.line, cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	allDayCellStatic: { cursor: "default" },
	bar: {
		position: "relative", zIndex: 1, display: "flex", alignItems: "center", gap: space.xs, minWidth: 0, blockSize: { default: 22, [COARSE]: density.control },
		marginInline: space.xxs, paddingInline: space.sm, borderWidth: 0, borderRadius: corner.tag, fontFamily: "inherit", fontSize: font.xs, fontWeight: weight.medium,
		textAlign: "start", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: stroke.focusGap,
	},
	barCutStart: { borderStartStartRadius: 0, borderEndStartRadius: 0, marginInlineStart: 0 },
	barCutEnd: { borderStartEndRadius: 0, borderEndEndRadius: 0, marginInlineEnd: 0 },
	more: {
		position: "relative", zIndex: 1, blockSize: 20, marginInline: space.xxs, paddingInline: space.sm, borderWidth: 0, borderRadius: `calc(${corner.control} - 2px)`,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } }, color: color.muted, fontFamily: "inherit", fontSize: font.xs, fontWeight: weight.medium, textAlign: "start", cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	moreToggle: {
		borderWidth: 0, padding: 0, backgroundColor: "transparent", color: color.muted, cursor: "pointer", fontFamily: "inherit", fontSize: font.xxs,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	body: { display: "grid", position: "relative", blockSize: { default: 1152, [COARSE]: 1344 } },
	gutter: { position: "relative", gridColumn: "1" },
	hourLabel: {
		position: "absolute", insetInlineEnd: space.sm, transform: "translateY(-50%)", display: "flex", gap: space.xs,
		fontSize: font.xxs, color: color.faint, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", lineHeight: leading.solid,
	},
	secondLabel: { color: color.faint },
	columns: {
		position: "relative", gridColumn: "2", display: "grid", minWidth: 0, touchAction: "pan-y", userSelect: "none", WebkitUserSelect: "none",
		cursor: { default: "default", ":is([data-tg-dragging])": "grabbing" }, WebkitTouchCallout: "none",
	},
	column: {
		position: "relative", minWidth: 0, backgroundColor: color.raised,
		borderInlineStartWidth: stroke.hairline, borderInlineStartStyle: "solid", borderInlineStartColor: color.line,
		// an hour line, and a fainter line at the half hour
		backgroundImage: `linear-gradient(to bottom, ${color.line} 1px, transparent 1px), linear-gradient(to bottom, color-mix(in srgb, ${color.line} 55%, transparent) 1px, transparent 1px)`,
		backgroundSize: "100% calc(100% / 24), 100% calc(100% / 24)",
		backgroundPosition: "0 0, 0 calc(100% / 48)",
	},
	work: { position: "absolute", insetInline: 0, backgroundColor: color.panel, pointerEvents: "none" },
	workLines: {
		backgroundImage: `linear-gradient(to bottom, ${color.line} 1px, transparent 1px), linear-gradient(to bottom, color-mix(in srgb, ${color.line} 55%, transparent) 1px, transparent 1px)`,
	},
	gap: {
		position: "absolute", insetInline: 0, pointerEvents: "none",
		backgroundImage: `repeating-linear-gradient(135deg, ${tint.warningSoft} 0 4px, transparent 4px 8px)`,
	},
	pastTint: { position: "absolute", insetInline: 0, insetBlockStart: 0, backgroundColor: `color-mix(in srgb, ${color.app} 30%, transparent)`, pointerEvents: "none" },
	event: {
		position: "absolute", zIndex: 1, boxSizing: "border-box", display: "flex", flexDirection: "column", alignItems: "stretch", gap: 1, minWidth: 0, overflow: "hidden",
		margin: 0, paddingBlock: space.xxs, paddingInlineStart: space.sm, paddingInlineEnd: space.xs, borderWidth: 0, borderRadius: corner.tag,
		borderInlineStartWidth: 3, borderInlineStartStyle: "solid",
		fontFamily: "inherit", textAlign: "start", color: color.fg, cursor: "pointer",
		boxShadow: `0 0 0 ${stroke.hairline} ${color.panel}`,
		transitionProperty: "opacity, box-shadow, background-color", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: stroke.focusGap,
	},
	eventCutTop: { borderStartStartRadius: 0, borderStartEndRadius: 0 },
	eventCutBottom: { borderEndStartRadius: 0, borderEndEndRadius: 0 },
	eventMovable: { cursor: { default: "pointer", ":is([data-tg-dragging] *)": "grabbing" } },
	eventSelected: { boxShadow: `0 0 0 ${stroke.hairline} ${color.panel}, 0 0 0 3px ${color.focusRing}`, zIndex: 2 },
	eventDragging: { opacity: state.dragged },
	eventPending: { opacity: 0.75 },
	eventPast: { color: color.muted },
	eventFree: { backgroundImage: `repeating-linear-gradient(135deg, transparent 0 5px, color-mix(in srgb, ${color.panel} 55%, transparent) 5px 10px)` },
	eventDeclined: { textDecoration: "line-through", opacity: 0.65 },
	// eslint-disable-next-line no-restricted-syntax -- event text fits whole lines in its slot; the clamp counts assume this line
	eventTitle: { fontSize: font.xs, fontWeight: weight.semibold, lineHeight: "14px", overflow: "hidden", overflowWrap: "break-word", hyphens: "auto", display: "-webkit-box", WebkitBoxOrient: "vertical" },
	// eslint-disable-next-line no-restricted-syntax -- event text fits whole lines in its slot; the clamp counts assume this line
	eventLine: { fontSize: font.xs, lineHeight: "14px", color: color.muted, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", fontVariantNumeric: "tabular-nums" },
	// a 15-minute event is 10 to 12px tall: no padding, a tighter line, centered, and a corner small
	// enough that the color bar stays straight
	// eslint-disable-next-line no-restricted-syntax -- a 15-minute event is 10 to 12px tall
	eventTiny: { paddingBlock: 0, gap: 0, fontSize: font.xxs, lineHeight: "11px", justifyContent: "center", borderRadius: `calc(${corner.tag} / 2)` },
	// eslint-disable-next-line no-restricted-syntax -- a 15-minute event is 10 to 12px tall
	eventOneLineTiny: { fontSize: font.xxs, lineHeight: "11px" },
	// eslint-disable-next-line no-restricted-syntax -- event text fits whole lines in its slot; the clamp counts assume this line
	eventOneLine: { display: "flex", alignItems: "baseline", gap: space.xs, minWidth: 0, fontSize: font.xs, lineHeight: "14px", whiteSpace: "nowrap", overflow: "hidden" },
	eventOneTitle: { fontWeight: weight.semibold, overflow: "hidden", textOverflow: "ellipsis", minWidth: 0, flexShrink: 1, flexGrow: 0 },
	// the time gives way first, so a narrow column still reads the title
	eventOneTime: { color: color.muted, flexShrink: 100, minWidth: 0, overflow: "hidden", textOverflow: "clip", fontVariantNumeric: "tabular-nums" },
	clamp1: { WebkitLineClamp: 1 },
	clamp2: { WebkitLineClamp: 2 },
	clamp3: { WebkitLineClamp: 3 },
	clamp4: { WebkitLineClamp: 6 },
	handle: {
		position: "absolute", insetInline: 0, blockSize: { default: 8, [COARSE]: 14 }, cursor: "ns-resize", zIndex: 1,
	},
	handleStart: { insetBlockStart: -2 },
	handleEnd: { insetBlockEnd: -2 },
	repeatMark: { display: "inline-block", marginInlineStart: space.xxs, color: color.muted },
	ghost: {
		position: "absolute", zIndex: 4, boxSizing: "border-box", display: "flex", flexDirection: "column", gap: 1, overflow: "hidden", paddingBlock: space.xxs, paddingInline: space.sm,
		borderWidth: stroke.hairline, borderStyle: "solid", borderRadius: corner.tag, pointerEvents: "none", boxShadow: elevation.raised,
		// eslint-disable-next-line no-restricted-syntax -- event text fits whole lines in its slot; the clamp counts assume this line
		fontSize: font.xs, lineHeight: "14px", fontWeight: weight.semibold, fontVariantNumeric: "tabular-nums",
	},
	ghostTime: { fontWeight: weight.medium, color: color.muted },
	// beneath the events, so it never strikes through a title
	nowLine: { position: "absolute", insetInline: 0, zIndex: 0, blockSize: 2, marginBlockStart: -1, backgroundColor: color.danger, pointerEvents: "none" },
	nowDot: { position: "absolute", insetInlineStart: -5, insetBlockStart: -4, inlineSize: 10, blockSize: 10, borderRadius: corner.pill, backgroundColor: color.danger },
	cursor: {
		position: "absolute", zIndex: 2, boxSizing: "border-box", borderRadius: corner.tag, pointerEvents: "none", opacity: { default: 0, ":focus-visible": 1 },
		backgroundColor: tint.focusRingSoft, outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: `calc(-1 * ${stroke.focusGap})`,
		display: "flex", alignItems: "start", paddingInline: space.sm, paddingBlock: space.xxs, fontSize: font.xs, color: color.fg, fontVariantNumeric: "tabular-nums",
	},
	// both layouts before the grid has measured: the container picks
	both: { display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0, minWidth: 0, containerType: "inline-size", containerName: "time-grid-both" },
	wideOnly: { display: { default: "flex", "@container time-grid-both (max-width: 599px)": "none" } },
	phoneOnly: { display: { default: "none", "@container time-grid-both (max-width: 599px)": "flex" } },
	// the hours' gutter: wider with a second zone's times
	gutter1: { gridTemplateColumns: { default: "56px minmax(0, 1fr)", [NARROW]: "48px minmax(0, 1fr)" } },
	gutter2: { gridTemplateColumns: { default: "104px minmax(0, 1fr)", [NARROW]: "88px minmax(0, 1fr)" } },
})

const place = stylex.create({
	box: (top: string, height: string, start: string, size: string) => ({ insetBlockStart: top, blockSize: height, insetInlineStart: start, inlineSize: size }),
	block: (top: string, height: string) => ({ insetBlockStart: top, blockSize: height }),
	top: (top: string) => ({ insetBlockStart: top }),
	cells: (columns: string) => ({ gridTemplateColumns: columns }),
	area: (column: string, row: string) => ({ gridColumn: column, gridRow: row }),
	// on a touch screen the all-day row ends in a lane of its own for a new event, below the bars, so
	// a tap meant for a bar never starts an event and a tap there always does
	allDayLanes: (rows: string) => ({ gridTemplateRows: { default: "none", [COARSE]: rows } }),
	column: (column: string) => ({ gridColumn: column }),
})
const touchLane = stylex.create({
	cell: { gridRow: { default: "1 / -1", [COARSE]: "-2 / -1" } },
})

/** Each choice color as an event's tint, its edge and its text. */
const tints = stylex.create({
	gray: { backgroundColor: `color-mix(in srgb, ${choice.gray} 16%, ${color.panel})`, borderColor: choice.gray },
	red: { backgroundColor: `color-mix(in srgb, ${choice.red} 16%, ${color.panel})`, borderColor: choice.red },
	orange: { backgroundColor: `color-mix(in srgb, ${choice.orange} 16%, ${color.panel})`, borderColor: choice.orange },
	yellow: { backgroundColor: `color-mix(in srgb, ${choice.yellow} 18%, ${color.panel})`, borderColor: choice.yellow },
	green: { backgroundColor: `color-mix(in srgb, ${choice.green} 16%, ${color.panel})`, borderColor: choice.green },
	blue: { backgroundColor: `color-mix(in srgb, ${choice.blue} 16%, ${color.panel})`, borderColor: choice.blue },
	indigo: { backgroundColor: `color-mix(in srgb, ${choice.indigo} 16%, ${color.panel})`, borderColor: choice.indigo },
	purple: { backgroundColor: `color-mix(in srgb, ${choice.purple} 16%, ${color.panel})`, borderColor: choice.purple },
})
export const eventTints = tints

/** The clock minute the clocks jump from on a short day: 2:00 in New York, 1:00 in London. */
const skippedMinute = (day: IsoDate, zone: TimeZoneId) => {
	for (let hour = 0; hour < 24; hour++) if (clockMinutes(millis(instantAt(day, hour * 60, zone)), zone) !== hour * 60) return hour * 60
	return 120
}

const pct = (minute: number) => `${(minute / 1440) * 100}%`
const clamps = [styles.clamp1, styles.clamp1, styles.clamp2, styles.clamp3, styles.clamp4] as const

const chevron = <M>(h: Html.H<M>, d: string) =>
	h.svg.attrs({ viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", "stroke-width": "1.6", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", ...sx(iconStroke.w160, styles.chevron, styles.flip) })
		.children(h.path.attrs({ d }))

/** The title for the period shown: "December 2026", "Dec 28, 2026 – Jan 3, 2027", "Monday, December 7". */
/** A week, a day or a few days of hours with their events, to drag, resize and make events on. */
export const TimeGrid = /* @__PURE__ */ Html.component({
	name: "TimeGrid",
	props: TimeGridProps,
	model: TimeGridModel,
	message: TimeGridMessage,
	events: TimeGridEvents,
	reads: { locale: localeSource, direction },
	restore: (model) => ({ ...model, nonce: makeRequestNonce(), drag: null }),
}).make({
	init: () => ({
		nonce: makeRequestNonce(),
		seq: 0,
		pending: [],
		dismissed: [],
		drag: null,
		cursor: { day: null, minute: 540, span: 2 },
		focused: null,
		narrow: null,
		allDayOpen: false,
		said: "",
	}),
	subscriptions: ($) => [TimeGridAgent($)],
	update: ($, message) => {
		const props = $.props
		const model = $.model
		const step = stepOf(props)
		const zone = timeZoneOf($, props.timeZone)
		const weekStart = weekStartOf(withLocale($, props))
		const days = daysOf(props.date, props.view, weekStart, model.narrow === true)
		const pending = settle(model.pending, props)
		const occurrences = shownOccurrences({ ...model, pending }, props)
		const find = (id: string | null) => (id === null ? undefined : occurrences.find((o) => o.id === id))
		const canChange = (o: Occurrence | undefined) => o !== undefined && lockedOf(props, o) === undefined

		/** asks for new times, shows them at once, and says so */
		const change = (o: Occurrence, start: string, end: string, verb: string) => {
			if (millis(start) === millis(o.start) && millis(end) === millis(o.end)) return $.evolve({ drag: null, pending })
			const request = `${model.nonce}.${model.seq}`
			return $.evolve({
				drag: null,
				seq: model.seq + 1,
				pending: [...pending, { request, occurrence: o.id, start, end }],
				said: `${verb} ${o.title === "" ? "the event" : o.title} to ${rangeText(withLocale($, props), start, end)}, ${dayName(withLocale($, props), wallTime(millis(start), zone).date)}.`,
			}).emit(TimeGridEvents.RequestedChange({ request, occurrence: o.id, start, end, previous: { start: o.start, end: o.end } }))
		}
		const create = (start: string, end: string) =>
			props.readOnly !== undefined ? $.evolve({ drag: null }) : $.evolve({ drag: null, pending }).emit(TimeGridEvents.RequestedCreate({ start, end, allDay: false }))
		const focusEvent = (id: string) => HtmlCommand.focus(EventButton.at(id), () => Component.noop)
		const focusCursor = HtmlCommand.focus(Cursor, () => Component.noop)
		const goTo = (date: IsoDate) => (date === props.date ? $.model : $.emit(TimeGridEvents.RequestedDate({ date })))

		/** the keyboard's slot moved: land on an event that covers it, or on the slot */
		const landOn = (day: IsoDate, minute: number, span: number) => {
			const m = Math.min(1440 - step, Math.max(0, minute))
			const index = days.indexOf(day)
			const placed = index === -1 ? [] : placedDays(occurrences, [day], zone)[0]!
			const hit = coveringAt(placed, m)
			const base = $.evolve({ cursor: { day, minute: m, span }, focused: hit?.occurrence.id ?? null })
			const moved = index === -1 ? base.emit(TimeGridEvents.RequestedDate({ date: day })) : base
			return hit !== undefined ? moved.run(focusEvent(hit.occurrence.id)) : moved.run(focusCursor)
		}

		return TimeGridMessage.match(message, {
			MeasuredWidth: ({ narrow }) => (narrow === model.narrow ? $.model : $.evolve({ narrow })),
			DraggedGhost: ({ kind, occurrence, fromDay, fromMinute, day, minute }) => {
				const fromDate = days[fromDay]
				const toDate = days[day]
				if (fromDate === undefined || toDate === undefined) return $.model
				if (kind === "create") {
					if (props.readOnly !== undefined) return $.model
					const lo = Math.min(fromMinute, minute)
					const hi = Math.max(fromMinute, minute) + step
					return $.evolve({ drag: { kind, occurrence: null, start: instantAt(fromDate, lo, zone), end: instantAt(fromDate, hi, zone) } })
				}
				const o = find(occurrence)
				if (o === undefined || !canChange(o)) return $.model
				const start = millis(o.start)
				const end = millis(o.end)
				if (kind === "move") {
					// the same clock shift on the day it lands on, keeping the length
					const wall = wallTime(start, zone)
					const shift = (epochDay(toDate) - epochDay(fromDate)) * 1440 + (minute - fromMinute)
					const startMinute = clockMinutes(start, zone) + shift
					const next = instantAt(wall.date, startMinute, zone)
					return $.evolve({ drag: { kind, occurrence: o.id, start: next, end: new Date(millis(next) + (end - start)).toISOString() } })
				}
				if (kind === "end") {
					const next = millis(instantAt(fromDate, minute + step, zone))
					return $.evolve({ drag: { kind, occurrence: o.id, start: o.start, end: new Date(Math.max(start + step * 60_000, next)).toISOString() } })
				}
				const next = millis(instantAt(fromDate, minute, zone))
				return $.evolve({ drag: { kind, occurrence: o.id, start: new Date(Math.min(end - step * 60_000, next)).toISOString(), end: o.end } })
			},
			DroppedGhost: () => {
				const drag = model.drag
				if (drag === null) return $.model
				if (drag.kind === "create") return create(drag.start, drag.end)
				const o = find(drag.occurrence)
				return o === undefined ? $.evolve({ drag: null }) : change(o, drag.start, drag.end, drag.kind === "move" ? "Moved" : "Changed")
			},
			CancelledGhost: () => (model.drag === null ? $.model : $.evolve({ drag: null, said: "Cancelled." })),
			ClickedSlot: ({ day, minute }) => {
				const date = days[day]
				if (date === undefined || props.readOnly !== undefined) return $.model
				return create(instantAt(date, minute, zone), instantAt(date, minute + lengthOf(props), zone))
			},
			SwipedDay: ({ by }) => goTo(addDays(props.date, by * periodDays(props.view, model.narrow === true))),
			ClickedEvent: ({ occurrence }) =>
				props.occurrences.some((o) => o.id === occurrence) ? $.evolve({ focused: occurrence }).emit(TimeGridEvents.RequestedOpen({ occurrence })) : $.model,
			FocusedEvent: ({ occurrence }) => (model.focused === occurrence ? $.model : $.evolve({ focused: occurrence })),
			FocusedCursor: () => (model.focused === null ? $.model : $.evolve({ focused: null })),
			PressedCursorKey: ({ key: pressed, shift }) => {
				// days run in reading order, so Left is the next day in right-to-left text
				const key = inlineKey(pressed, $.reads.direction)
				const today = todayOf(withLocale($, props))
				const day = model.cursor.day !== null && days.includes(model.cursor.day) ? model.cursor.day : days.includes(today) ? today : days[0]!
				const { minute, span } = model.cursor
				switch (key) {
					case "ArrowUp":
						return shift ? $.evolve({ cursor: { day, minute, span: Math.max(1, span - 1) } }) : landOn(day, minute - step, span)
					case "ArrowDown":
						return shift ? $.evolve({ cursor: { day, minute, span: Math.min((1440 - minute) / step, span + 1) } }) : landOn(day, minute + step, span)
					case "ArrowLeft":
					case "ArrowRight": {
						const by = key === "ArrowRight" ? 1 : -1
						const index = days.indexOf(day) + by
						const next = days[index] ?? addDays(day, by * (props.view === "workweek" && model.narrow !== true && (weekdayOf(day) === 5 || weekdayOf(day) === 1) ? 3 : 1))
						return landOn(next, minute, span)
					}
					case "Home":
						return landOn(day, 0, span)
					case "End":
						return landOn(day, 1440 - span * step, span)
					case "PageUp":
					case "PageDown":
						return landOn(addDays(day, (key === "PageDown" ? 1 : -1) * periodDays(props.view, model.narrow === true)), minute, span)
					case "Enter":
					case " ":
						return create(instantAt(day, minute, zone), instantAt(day, minute + span * step, zone))
					default:
						return $.model
				}
			},
			PressedEventKey: ({ occurrence, key, shift, alt }) => {
				const o = find(occurrence)
				if (o === undefined) return $.model
				const start = millis(o.start)
				const end = millis(o.end)
				const wall = wallTime(start, zone)
				const top = clockMinutes(start, zone)
				const day = days.includes(wall.date) ? wall.date : days[0]!
				if (key === "Enter" || key === " ") return $.emit(TimeGridEvents.RequestedOpen({ occurrence }))
				if (key === "Delete" || key === "Backspace") return canChange(o) ? $.emit(TimeGridEvents.RequestedDelete({ occurrence })) : $.evolve({ said: lockedOf(props, o) ?? "" })
				if (key === "Escape") return $.model
				const vertical = key === "ArrowUp" ? -1 : key === "ArrowDown" ? 1 : 0
				const inline = inlineKey(key, $.reads.direction)
				const horizontal = inline === "ArrowLeft" ? -1 : inline === "ArrowRight" ? 1 : 0
				if (vertical === 0 && horizontal === 0) return $.model
				if (alt || (shift && vertical !== 0)) {
					if (!canChange(o)) return $.evolve({ said: lockedOf(props, o) ?? "" })
					const ms = vertical * step * 60_000
					if (shift) {
						// Shift grows or shrinks the end, never past the start
						const next = Math.max(start + step * 60_000, end + ms)
						return change(o, o.start, new Date(next).toISOString(), "Changed").run(focusEvent(occurrence))
					}
					const next = horizontal !== 0 ? millis(instantAt(addDays(wall.date, horizontal), top, zone)) : start + ms
					const moved = change(o, new Date(next).toISOString(), new Date(next + end - start).toISOString(), "Moved").run(focusEvent(occurrence))
					const landed = wallTime(next, zone).date
					return days.includes(landed) ? moved : moved.emit(TimeGridEvents.RequestedDate({ date: landed }))
				}
				const placed = placedDays(occurrences, [day], zone)[0]!
				if (vertical !== 0) {
					const piece = placed.find((p) => p.occurrence.id === occurrence)
					const bottom = piece?.bottom ?? top + durationMinutes(o)
					const pieceTop = piece?.top ?? top
					return vertical > 0
						? bottom >= 1440 ? $.model : landOn(day, Math.ceil(bottom / step) * step, model.cursor.span)
						: pieceTop <= 0 ? $.model : landOn(day, Math.floor((pieceTop - 1) / step) * step, model.cursor.span)
				}
				// beside it in the same clash first, then the next day
				const self = placed.find((p) => p.occurrence.id === occurrence)
				if (self !== undefined) {
					const neighbours = placed.filter((p) => p.top < self.bottom && self.top < p.bottom).sort((a, b) => a.column - b.column)
					const next = neighbours[neighbours.findIndex((p) => p.occurrence.id === occurrence) + horizontal]
					if (next !== undefined) return $.evolve({ focused: next.occurrence.id }).run(focusEvent(next.occurrence.id))
				}
				const index = days.indexOf(day) + horizontal
				return landOn(days[index] ?? addDays(day, horizontal), Math.floor(top / step) * step, model.cursor.span)
			},
			PickedDate: ({ date }) => goTo(date),
			PickedView: ({ view }) => (view === props.view || !viewsOf(props).includes(view) ? $.model : $.emit(TimeGridEvents.RequestedView({ view }))),
			ClickedDayHeader: ({ date }) => (props.view === "day" || !viewsOf(props).includes("day") ? goTo(date) : $.emit(TimeGridEvents.RequestedView({ view: "day" })).emit(TimeGridEvents.RequestedDate({ date }))),
			ClickedAllDay: ({ date }) => (props.readOnly !== undefined ? $.model : $.emit(TimeGridEvents.RequestedCreate({ start: date, end: date, allDay: true }))),
			ToggledAllDay: () => $.evolve({ allDayOpen: !model.allDayOpen }),
			ClickedDismissRefusal: ({ request }) => $.evolve({ dismissed: [...model.dismissed.slice(-49), request] }),
			RequestedCreateEvent: ({ start, end }) => create(start, end),
			RequestedMoveEvent: ({ occurrence, start, end }) => {
				const o = find(occurrence)
				return o === undefined || !canChange(o) ? $.model : change(o, start, end, "Moved")
			},
		})
	},
	// Until the grid has measured itself, it draws both layouts and a container query shows the one
	// that fits, so a phone never shows a week first (on the server's page and the first paint).
	view: (h, model) => {
		/** the grid, one day for a phone or the view's days; `primary` holds the keyboard's refs */
		const drawGrid = (narrow: boolean, primary: boolean) => {
			const props = h.props
			const zone = timeZoneOf(h, props.timeZone)
			const step = stepOf(props)
			const weekStart = weekStartOf(withLocale(h, props))
			const days = daysOf(props.date, props.view, weekStart, narrow)
			const nowMs = millis(props.now)
			const today = todayOf(withLocale(h, props))
			const pending = settle(model.pending, props)
			const occurrences = shownOccurrences({ ...model, pending }, props)
			const placed = placedDays(occurrences, days, zone)
			const bars = allDayBars(occurrences, days, zone)
			const lanes = bars.reduce((n, b) => Math.max(n, b.lane + 1), 0)
			const shownLanes = lanes > 3 && !model.allDayOpen ? 2 : lanes
			const refused = refusals(model, props)
			const editable = props.readOnly === undefined
			const timeLabel = timeFormat(withLocale(h, props))
			const hourLabel = new Intl.DateTimeFormat(localeOf(h, props.locale), { hour: "numeric", timeZone: zone, ...(props.hour12 === undefined ? {} : { hour12: props.hour12 }) })
			const secondLabel = props.secondZone === undefined ? undefined : new Intl.DateTimeFormat(localeOf(h, props.locale), { hour: "numeric", minute: "2-digit", timeZone: props.secondZone, ...(props.hour12 === undefined ? {} : { hour12: props.hour12 }) })
			const columnsTemplate = place.cells(`repeat(${days.length}, minmax(0, 1fr))`)
			const work = props.workingHours ?? [[], [{ start: 540, end: 1020 }], [{ start: 540, end: 1020 }], [{ start: 540, end: 1020 }], [{ start: 540, end: 1020 }], [{ start: 540, end: 1020 }], []]
			// opens an hour before the day starts: the working hours, or the first event if it comes earlier
			const firstEvent = placed.flat().filter((p) => !p.continuesBefore).reduce((m, p) => Math.min(m, p.top), 1440)
			const scrollMinute = props.scrollTo ?? Math.max(0, Math.min(firstEvent, work.flat().reduce((m, r) => Math.min(m, r.start), 1440) % 1440) - 60)
			const selected = props.selected ?? null
			const cursorDay = model.cursor.day !== null && days.includes(model.cursor.day) ? model.cursor.day : days.includes(today) ? today : days[0]!
			const cursorIndex = days.indexOf(cursorDay)
			const focusedShown = model.focused !== null && occurrences.some((o) => o.id === model.focused)
			const zoneShort = (z: string) => zoneName(z, nowMs, localeOf(h, props.locale), "short")
			const titleId = h.id(narrow ? "time-grid-title-phone" : "time-grid-title")
			const gutterColumns = props.secondZone === undefined ? styles.gutter1 : styles.gutter2

			const toolbar = props.controls !== false && h.div.attrs(sx(styles.toolbar)).children(
				h.h2.attrs({ id: titleId, ...sx(styles.title) }).children(periodTitle(days, localeOf(h, props.locale))),
				h.div.attrs({ role: "group", "aria-label": t(h, "timeGrid.dates"), ...sx(styles.nav) }).children(
					h.button.attrs({ type: "button", ...sx(styles.navButton, styles.today) }).on("click", TimeGridMessage.PickedDate({ date: today })).children(t(h, "timeGrid.today2")),
					h.button.attrs({ type: "button", "aria-label": narrow || props.view === "day" ? t(h, "timeGrid.previousDay") : t(h, "timeGrid.previous"), ...sx(styles.navButton) })
						.on("click", TimeGridMessage.PickedDate({ date: addDays(props.date, -periodDays(props.view, narrow)) }))
						.children(chevron(h, "M10 3.5 5.5 8l4.5 4.5")),
					h.button.attrs({ type: "button", "aria-label": narrow || props.view === "day" ? t(h, "timeGrid.nextDay") : t(h, "timeGrid.next"), ...sx(styles.navButton) })
						.on("click", TimeGridMessage.PickedDate({ date: addDays(props.date, periodDays(props.view, narrow)) }))
						.children(chevron(h, "M6 3.5 10.5 8 6 12.5")),
				),
				viewsOf(props).length > 1 && h.div.attrs(sx(styles.views)).children(SegmentedControl(h, {
					key: narrow ? "views-phone" : "views",
					label: t(h, "timeGrid.view"),
					size: "sm",
					value: props.view,
					options: viewsOf(props).map((value) => ({ value, label: viewLabels[value] })),
					onChange: (value) => TimeGridMessage.PickedView({ view: value as TimeGridView }),
				})),
			)

			// on a phone the header is the week, one day picked: a tap jumps, a dot says it has events
			const week = daysOf(props.date, "week", weekStart)
			const busyDays = new Set(occurrences.flatMap((o) => (o.allDay === true ? [o.start] : [wallTime(millis(o.start), zone).date])))
			const weekStrip = h.div.attrs({ role: "group", "aria-label": t(h, "timeGrid.week"), ...sx(styles.row, styles.strip, place.cells("repeat(7, minmax(0, 1fr))")) }).children(
				week.map((day) => {
					const d = epochDay(day) * DAY_MS
					const on = day === props.date
					return h.button.key(day).attrs({
						type: "button",
						// the letter and date it shows, then the day in full
						"aria-label": withNotes(h, `${dayFormat(withLocale(h, props), { weekday: "narrow" }).format(d)} ${dayFormat(withLocale(h, props), { day: "numeric" }).format(d)}, ${dayName(withLocale(h, props), day)}`, [day === today && t(h, "timeGrid.today")]),
						"aria-pressed": on ? "true" : "false",
						...sx(styles.stripDay),
					}).on("click", TimeGridMessage.PickedDate({ date: day })).children(
						h.span.attrs(sx(styles.weekdayName)).children(dayFormat(withLocale(h, props), { weekday: "narrow" }).format(d)),
						// a space between, so the letter and the date read as two words
						" ",
						h.span.attrs(sx(styles.dateNumber, day === today && styles.todayNumber, on && day !== today && styles.pickedNumber)).children(dayFormat(withLocale(h, props), { day: "numeric" }).format(d)),
						h.span.attrs({ "aria-hidden": "true", ...sx(styles.stripDot, busyDays.has(day) && styles.stripDotOn) }),
					)
				}),
			)
			const dayHeader = narrow ? weekStrip : h.div.attrs({ "data-tg-swipe": "", ...sx(styles.row, columnsTemplate) }).children(
				days.map((day) => {
					const d = epochDay(day) * DAY_MS
					return h.button.key(day).attrs({
						type: "button",
						// named by what it shows ("Mon 7"), so voice control can say it; the full date is its description
						title: props.view === "day" ? dayName(withLocale(h, props), day) : t(h, "timeGrid.showDay", { day: dayName(withLocale(h, props), day) }),
						"aria-current": day === today ? "date" : undefined,
						...sx(styles.dayHead, day < today && styles.pastDay),
					}).on("click", TimeGridMessage.ClickedDayHeader({ date: day })).children(
						h.span.attrs(sx(styles.weekdayName)).children(dayFormat(withLocale(h, props), { weekday: "short" }).format(d)),
						h.span.attrs(sx(styles.dateNumber, day === today && styles.todayNumber)).children(dayFormat(withLocale(h, props), { day: "numeric" }).format(d)),
					)
				}),
			)

			const hiddenByDay = days.map((_, i) => bars.filter((b) => b.lane >= shownLanes && b.from <= i && i <= b.to).length)
			const allDayRows = shownLanes + (hiddenByDay.some((n) => n > 0) ? 1 : 0)
			const allDayRow = h.div.attrs({ "data-tg-swipe": "", ...sx(styles.allDay, styles.allDayBorder, columnsTemplate, place.allDayLanes(`repeat(${allDayRows}, auto) ${density.control}`)) }).children(
				days.map((day, i) => (editable
					? h.button.key(`cell-${day}`).attrs({ type: "button", tabindex: "-1", "aria-label": t(h, "timeGrid.newAllDayEvent", { dayName: dayName(withLocale(h, props), day) }), ...sx(styles.allDayCell, place.column(`${i + 1}`), touchLane.cell) })
						.on("click", TimeGridMessage.ClickedAllDay({ date: day }))
					: h.div.key(`cell-${day}`).attrs(sx(styles.allDayCell, styles.allDayCellStatic, place.column(`${i + 1}`), touchLane.cell)))),
				bars.filter((b) => b.lane < shownLanes).map((b) => {
					const o = b.occurrence
					return (primary ? h.button.key(`bar-${o.id}`).ref(EventButton.at(o.id)) : h.button.key(`bar-${o.id}`)).attrs({
						type: "button",
						tabindex: "-1",
						"data-tg-occurrence": o.id,
						"aria-expanded": selected === o.id ? "true" : undefined,
						...sx(styles.bar, tints[o.color ?? "blue"], b.continuesBefore && styles.barCutStart, b.continuesAfter && styles.barCutEnd,
							selected === o.id && styles.eventSelected, selected === o.id && anchorName(eventAnchor), o.response === "declined" && styles.eventDeclined,
							place.area(`${b.from + 1} / ${b.to + 2}`, `${b.lane + 1}`)),
					}).on("click", TimeGridMessage.ClickedEvent({ occurrence: o.id }))
						.on("keydown", ({ key }) => (key === "Enter" || key === " " ? TimeGridMessage.ClickedEvent({ occurrence: o.id }) : undefined), { preventDefault: true })
						.children(...Spoken(h, describe(withLocale(h, props), o), o.title === "" ? "Untitled event" : o.title))
				}),
				hiddenByDay.map((n, i) => n > 0 && h.button.key(`more-${days[i]}`).attrs({ type: "button", "aria-expanded": "false", ...sx(styles.more, place.area(`${i + 1}`, `${shownLanes + 1}`)) })
					.on("click", TimeGridMessage.ToggledAllDay()).children(t(h, "timeGrid.nMore", { n }))),
			)

			const ghostOccurrence = model.drag === null ? null : { id: "ghost", event: "ghost", title: "", start: model.drag.start, end: model.drag.end }
			const dragged = model.drag?.occurrence ?? null
			const draggedOccurrence = dragged === null ? undefined : occurrences.find((o) => o.id === dragged)

			const eventBlock = (p: PlacedSegment, first: boolean) => {
				const o = p.occurrence
				const locked = lockedOf(props, o)
				const movable = locked === undefined
				const height = p.bottom - p.top
				const isPending = pending.some((x) => x.occurrence === o.id)
				const left = `calc(${(p.column * 100) / p.columns}% + 1px)`
				const width = `calc(${(p.span * 100) / p.columns}% - ${p.column + p.span === p.columns ? 6 : 2}px)`
				const short = height < 40
				const tiny = height < 25
				const lines = Math.max(1, Math.min(4, Math.floor(((height * (48 / 60)) - 18) / 14)))
				const time = rangeText(withLocale(h, props), o.start, o.end)
				// an event over midnight has a piece on each day; the keyboard and screen readers get the first
				const button = first && primary ? h.button.key(o.id).ref(EventButton.at(o.id)) : h.button.key(o.id)
				return button.attrs({
					type: "button",
					tabindex: first && focusedShown && model.focused === o.id ? "0" : "-1",
					"aria-hidden": first ? undefined : "true",
					"data-tg-occurrence": o.id,
					// as tall as its time: a short event can't grow without lying about when it is
					"data-small-target": "sized by its duration",
					"data-tg-movable": movable ? "true" : "false",
					"aria-expanded": selected === o.id ? "true" : undefined,
					"aria-busy": isPending ? "true" : undefined,
					"aria-keyshortcuts": movable ? "Alt+ArrowUp Alt+ArrowDown Alt+ArrowLeft Alt+ArrowRight Shift+ArrowUp Shift+ArrowDown Delete" : undefined,
					title: locked,
					...sx(
						styles.event, tints[o.color ?? "blue"], movable && styles.eventMovable, tiny && styles.eventTiny,
						p.continuesBefore && styles.eventCutTop, p.continuesAfter && styles.eventCutBottom,
						selected === o.id && styles.eventSelected, selected === o.id && first && anchorName(eventAnchor), dragged === o.id && styles.eventDragging, isPending && styles.eventPending,
						millis(o.end) <= nowMs && styles.eventPast, o.free && styles.eventFree, o.response === "declined" && styles.eventDeclined,
						place.box(pct(p.top), pct(height), left, width),
					),
				})
					.on("click", TimeGridMessage.ClickedEvent({ occurrence: o.id }))
					.on("focus", TimeGridMessage.FocusedEvent({ occurrence: o.id }))
					.on("keydown", ({ key, shift, alt, ctrl, meta }) =>
						!ctrl && !meta && ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Enter", " ", "Delete", "Backspace"].includes(key)
							? TimeGridMessage.PressedEventKey({ occurrence: o.id, key, shift, alt })
							: undefined, { preventDefault: true })
					.children(...Spoken(h, describe(withLocale(h, props), o),
						...(short
							? [h.span.attrs(sx(styles.eventOneLine, tiny && styles.eventOneLineTiny)).children(
								h.span.attrs(sx(styles.eventOneTitle)).children(o.title === "" ? t(h, "timeGrid.untitledEvent") : o.title),
								h.span.attrs(sx(styles.eventOneTime)).children(p.continuesBefore ? "" : timeLabel.format(millis(o.start))),
							)]
							: [
								h.span.key("t").attrs(sx(styles.eventTitle, clamps[lines])).children(o.title === "" ? t(h, "timeGrid.untitledEvent") : o.title, o.repeats === true && h.span.attrs({ "aria-hidden": "true", ...sx(styles.repeatMark) }).children("↻")),
								h.span.key("w").attrs(sx(styles.eventLine)).children(time),
								height >= 75 && o.location !== undefined && h.span.key("l").attrs(sx(styles.eventLine)).children(o.location),
							]),
						// a short event is all grip, for moving; its length changes from the keys or the editor
						movable && editable && !tiny && !p.continuesBefore && h.span.attrs({ "data-tg-handle": "start", "aria-hidden": "true", ...sx(styles.handle, styles.handleStart) }),
						movable && editable && !tiny && !p.continuesAfter && h.span.attrs({ "data-tg-handle": "end", "aria-hidden": "true", ...sx(styles.handle, styles.handleEnd) }),
					))
			}

			const nowMinute = clockMinutes(nowMs, zone)
			const columns = h.div
				.attrs({
					"data-tg-columns": "",
					"data-tg-swipe": "",
					"data-tg-step": String(step),
					"data-tg-editable": editable ? "true" : "false",
					...sx(styles.columns, columnsTemplate),
				})
				.onMount(TrackGestures({}))
				.children(
					days.map((day, index) => {
						const hours = work[weekdayOf(day)] ?? []
						const length = dayLength(day, zone)
						const ghost = ghostOccurrence === null ? [] : segmentsOfDay([ghostOccurrence], day, zone, step)
						return h.div.key(day).attrs({ "data-tg-day": String(index), ...sx(styles.column) }).children(
							hours.map((r) => h.div.key(`w${r.start}`).attrs({ "aria-hidden": "true", ...sx(styles.work, styles.workLines, place.block(pct(r.start), pct(r.end - r.start))) })),
							day < today && h.div.key("past").attrs({ "aria-hidden": "true", ...sx(styles.pastTint, place.block("0", "100%")) }),
							day === today && h.div.key("past").attrs({ "aria-hidden": "true", ...sx(styles.pastTint, place.block("0", pct(nowMinute))) }),
							// the hour the clocks skip on a 23-hour day
							length < 1440 && h.div.key("gap").attrs({ title: t(h, "timeGrid.theClocksGoForward"), ...sx(styles.gap, place.block(pct(skippedMinute(day, zone)), pct(1440 - length))) }),
							placed[index]!.map((p) => eventBlock(p, !p.continuesBefore || index === 0)),
							ghost.map((g) => h.div.key(`ghost-${g.top}`).attrs({ "aria-hidden": "true", ...sx(styles.ghost, tints[draggedOccurrence?.color ?? "blue"], place.box(pct(g.top), pct(g.bottom - g.top), "1px", "calc(100% - 6px)")) }).children(
								h.span.children(draggedOccurrence?.title ?? t(h, "timeGrid.newEvent")),
								h.span.attrs(sx(styles.ghostTime)).children(rangeText(withLocale(h, props), model.drag!.start, model.drag!.end)),
							)),
							day === today && h.div.key("now").attrs({ "aria-hidden": "true", "data-tg-now": "", ...sx(styles.nowLine, place.top(pct(nowMinute))) }).children(h.span.attrs(sx(styles.nowDot))),
						)
					}),
					cursorIndex !== -1 && (primary ? h.div.ref(Cursor) : h.div).attrs({
						"data-tg-cursor": "",
						// the keyboard's place in the grid; a finger presses the grid itself
						"data-small-target": "the keyboard cursor, sized by its time span",
						tabindex: focusedShown ? "-1" : "0",
						role: "button",
						// the start it shows, then the span and the day
						"aria-label": `${timeLabel.format(millis(instantAt(cursorDay, model.cursor.minute, zone)))}, ${rangeText(withLocale(h, props), instantAt(cursorDay, model.cursor.minute, zone), instantAt(cursorDay, model.cursor.minute + model.cursor.span * step, zone))}, ${dayName(withLocale(h, props), cursorDay)}`,
						"aria-description": editable ? t(h, "timeGrid.arrowKeysMoveShift") : t(h, "timeGrid.arrowKeysMove"),
						"aria-keyshortcuts": "ArrowUp ArrowDown ArrowLeft ArrowRight Shift+ArrowUp Shift+ArrowDown Enter",
						...sx(styles.cursor, place.box(pct(model.cursor.minute), pct(model.cursor.span * step), `calc(${(cursorIndex * 100) / days.length}% + 2px)`, `calc(${100 / days.length}% - 4px)`)),
					})
						.on("focus", TimeGridMessage.FocusedCursor())
						.on("keydown", ({ key, shift, alt, ctrl, meta }) =>
							!ctrl && !meta && ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End", "PageUp", "PageDown", "Enter", " "].includes(key)
								? TimeGridMessage.PressedCursorKey({ key, shift, alt })
								: undefined, { preventDefault: true })
						.children(timeLabel.format(millis(instantAt(cursorDay, model.cursor.minute, zone)))),
				)

			const gutter = h.div.attrs({ "aria-hidden": "true", ...sx(styles.gutter) }).children(
				Array.from({ length: 23 }, (_, i) => i + 1).map((hour) => {
					const at = millis(instantAt(days[0]!, hour * 60, zone))
					return h.div.key(String(hour)).attrs(sx(styles.hourLabel, place.top(pct(hour * 60)))).children(
						secondLabel !== undefined && h.span.attrs(sx(styles.secondLabel)).children(secondLabel.format(at)),
						h.span.children(hourLabel.format(at)),
					)
				}),
			)

			return h.section
				.attrs({ "aria-label": props.label, ...sx(styles.root) })
				.onMount(TrackNarrow({}))
				.children(
					toolbar,
					h.div.attrs({ "aria-live": "polite", ...sx(visuallyHidden) }).children(refused.at(-1)?.reason ?? model.said),
					refused.slice(-2).map((r) =>
						h.div.key(r.request).attrs({ role: "alert", ...sx(styles.refusal) }).children(
							h.span.children(r.reason),
							h.button.attrs({ type: "button", "aria-label": t(h, "timeGrid.dismiss"), ...sx(styles.dismiss) }).on("click", TimeGridMessage.ClickedDismissRefusal({ request: r.request })).children("×"),
						)),
					h.div.attrs({ "data-tg-frame": "", ...sx(styles.frame) }).children(
						h.div.attrs({ "data-tg-scroller": "", ...sx(styles.scroller) }).onMount(ScrollToMinute({ minute: scrollMinute })).children(
							h.div.attrs({ "data-tg-head": "", ...sx(styles.head, gutterColumns) }).children(
								!narrow && h.div.attrs(sx(styles.gutterHead)).children(
									props.secondZone !== undefined && h.span.attrs({ title: props.secondZone, ...sx(styles.zoneTag) }).children(zoneShort(props.secondZone)),
									h.span.attrs({ title: zone, ...sx(styles.zoneTag) }).children(zoneShort(zone)),
								),
								dayHeader,
								(bars.length > 0 || editable) && [
									h.div.key("adg").attrs(sx(styles.allDayGutter)).children(
										lanes > 3 ? h.button.attrs({ type: "button", "aria-expanded": model.allDayOpen ? "true" : "false", ...sx(styles.moreToggle) }).on("click", TimeGridMessage.ToggledAllDay()).children(model.allDayOpen ? t(h, "timeGrid.fewer") : t(h, "timeGrid.allDay")) : t(h, "timeGrid.allDay"),
									),
									allDayRow,
								],
							),
							h.div.attrs({ "data-tg-body": "", ...sx(styles.body, gutterColumns) }).children(gutter, columns),
						),
					),
				)
		}
		return model.narrow === null
			? h.div.attrs(sx(styles.both)).children(
				h.div.key("wide").attrs(sx(styles.both, styles.wideOnly)).children(drawGrid(false, true)),
				h.div.key("phone").attrs(sx(styles.both, styles.phoneOnly)).children(drawGrid(true, false)),
			)
			: drawGrid(model.narrow, true)
	},
})

export type { EventColor }
