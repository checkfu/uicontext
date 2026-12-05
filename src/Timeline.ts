import { Component, Mount, UiSchema } from "effect/ui"
import { VirtualList } from "effect/ui/kit"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema, Stream } from "effect"
import * as Agent from "./agent/Agent.ts"
import { Outcome } from "./domain/Outcome.ts"
import { Item, Property, RecordViewEvents, Value, ViewInput, viewOf, visibleFields } from "./domain/Record.ts"
import { GlyphView } from "./Glyph.ts"
import { direction, inlineKey } from "./Direction.ts"
import { sx } from "./Sx.ts"
import { ToastProvider } from "./Toast.ts"
import { choice, color, corner, density, elevation, font, icon, motion, space, stroke } from "./tokens.stylex.ts"
import {
	BusyMark,
	Edit,
	fieldLocked,
	formatDate,
	formatValue,
	isEmpty,
	optionOf,
	prunePending,
	readValue,
	refusals,
	sameValue,
	shownEdit,
	sortItems,
	ValueView,
} from "./Property.ts"
import { CellHint, cellHintHost, cellHintId } from "./CellHint.ts"
import { filterItems } from "./Filter.ts"
import { recordName, RefusalToasts, refusalToasts, untoasted } from "./RecordKeys.ts"
import { makeRequestNonce } from "./RequestNonce.ts"

// Timeline: bars over time, one row per record, between two date fields (`view.start` and
// `view.end`: a project's start and target, a cycle's dates). `view.filter` and `view.sort` choose
// and order the rows; a bar's label is the title and the fields in `bar`, as their glyphs. A
// refused date also posts a Toast through the nearest ToastProvider. Dragging a bar moves it, dragging an edge changes one date; the bar
// follows the pointer at once and, on release, each changed date is a request as anywhere else in
// the kit, so a refusal puts the bar back with the reason. Every drag has a key: Left and Right move
// the focused bar a day (Shift: a week), Alt with them changes its end, Up and Down move between
// rows, Enter opens. Bars, ticks and lines are placed by the view, so server HTML has them.
//
// Rows are virtualized (VirtualList, a fixed 36px each), so a timeline of thousands of projects
// renders only what's on screen; give it a container with a bounded height. Dependencies ("this
// one must end before that one starts") are drawn as lines from one bar's end to the other's start,
// in red where the second starts before the first ends.

export const TimelineMilestone = Schema.Struct({ id: Schema.String, label: Schema.String, date: Schema.String })
export type TimelineMilestone = typeof TimelineMilestone.Type

/** `from` blocks `to`: `to` should start after `from` ends. Both are item ids. */
export const TimelineDependency = Schema.Struct({ from: Schema.String, to: Schema.String })
export type TimelineDependency = typeof TimelineDependency.Type

export const TimelineProps = Schema.Struct({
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

const Scale = Schema.Literals(["day", "week", "month"])

const Drag = Schema.Struct({
	item: Schema.String,
	mode: Schema.Literals(["move", "start", "end"]),
	x: Schema.Number,
	days: Schema.Number,
})

export const TimelineModel = Schema.Struct({
	nonce: Schema.String,
	seq: Schema.Number,
	focus: Schema.NullOr(Schema.String),
	pending: Schema.Array(Edit),
	dismissed: Schema.Array(Schema.String),
	/** refused requests already posted as toasts */
	toasted: Schema.Array(Schema.String),
	drag: Schema.NullOr(Drag),
	/** how many times Today was pressed: each press scrolls today into view again */
	reveal: Schema.Number,
	/** the dates each move replaced, newest last, for Mod+Z */
	undo: Schema.optional(Schema.Array(Schema.Struct({ item: Schema.String, start: Value, end: Value }))),
	/** what the last move or undo did, read out */
	said: Schema.optional(Schema.String),
})
export type TimelineModel = typeof TimelineModel.Type

export const TimelineMessage = UiSchema.TaggedEnum({
	ClickedToday: {},
	ClickedShift: { by: Schema.Literals([1, -1]) },
	ChoseScale: { scale: Scale },
	ArrowedScale: { scale: Scale },
	ClickedSchedule: { item: Schema.String },
	FocusedBar: { item: Schema.String },
	PressedKey: { key: Schema.String, shift: Schema.Boolean, alt: Schema.Boolean },
	PressedBar: { item: Schema.String, mode: Schema.Literals(["move", "start", "end"]), x: Schema.Number },
	MovedPointer: { x: Schema.Number },
	ReleasedPointer: {},
	MovedBar: { item: Schema.String, start: Schema.String, end: Schema.String },
	ActivatedBar: { item: Schema.String },
	ClickedDismiss: { request: Schema.String },
	RefusedEdits: { requests: Schema.Array(Schema.String) },
	CompletedFocus: { found: Schema.Boolean },
	PressedUndo: {},
})
export type TimelineMessage = typeof TimelineMessage.Type

/** The record-view events: a timeline asks for date edits (one per changed date) and to open a record. */
export const TimelineEvents = UiSchema.TaggedEnum({
	...RecordViewEvents,
	/** asks to show other days, as ISO dates: Previous, Next, or Today when today is outside the range */
	RequestedRange: { from: Schema.String, to: Schema.String },
	/** asks for another column width: a day, a week or a month */
	RequestedScale: { scale: Scale },
})
export type TimelineEvents = typeof TimelineEvents.Type

// --- days ----------------------------------------------------------------------------------------

const DAY = 86_400_000
const dayOf = (iso: string) => Math.floor(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / DAY)
const isoOf = (day: number) => new Date(day * DAY).toISOString().slice(0, 10)
const validDay = (value: Value) =>
	typeof value === "string" && !Number.isNaN(Date.parse(`${value.slice(0, 10)}T00:00:00Z`))

const widths = { day: 36, week: 14, month: 4 } as const

/** The date fields a bar runs between: the view's `start` and `end`, else the first two date fields. */
export const timelineDates = (props: Pick<TimelineProps, "view" | "fields">) => {
	const dates = props.fields.filter((f) => f.kind === "date")
	const start = props.view?.start ?? dates[0]?.key ?? ""
	const end = props.view?.end ?? dates.find((f) => f.key !== start)?.key ?? start
	return { start, end }
}

/** The rows the view's filter lets through, in its order. Cached per records array and view. */
const rowsCache = new WeakMap<ReadonlyArray<Item>, { readonly key: string; readonly rows: ReadonlyArray<Item> }>()
const rowsOf = (props: TimelineProps): ReadonlyArray<Item> => {
	const view = viewOf(props.view, "timeline")
	const key = JSON.stringify([view.filter, view.sort, props.locale])
	const cached = rowsCache.get(props.records)
	if (cached !== undefined && cached.key === key) return cached.rows
	const rows = sortItems(filterItems(props.records, view.filter, props.fields), props.fields, view.sort, props.locale)
	rowsCache.set(props.records, { key, rows })
	return rows
}

/** A bar's days as shown: the app's, a pending request's, or the drag's preview. */
const spanOf = (model: TimelineModel, props: TimelineProps, item: Item): { start: number; end: number } | null => {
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
	if (drag !== null && drag.item === item.id && drag.days !== 0) {
		if (drag.mode !== "end") start += drag.days
		if (drag.mode !== "start") end += drag.days
		if (start > end) [start, end] = drag.mode === "start" ? [end, end] : [start, start]
	}
	return { start, end }
}

const lockedReason = (props: TimelineProps, item: Item) => {
	const keys = timelineDates(props)
	const locked = (key: string) => {
		const field = props.fields.find((p) => p.key === key)
		return field === undefined ? undefined : fieldLocked(field)
	}
	return props.readOnly ?? item.locked ?? locked(keys.start) ?? locked(keys.end)
}

/** The dependencies as shown now (a drag's preview included), each with whether it's violated. */
const dependencyLines = (model: TimelineModel, props: TimelineProps) => {
	const byId = new Map(rowsOf(props).map((item, index) => [item.id, { item, index }]))
	return (props.dependencies ?? []).flatMap((dependency) => {
		const from = byId.get(dependency.from)
		const to = byId.get(dependency.to)
		if (from === undefined || to === undefined) return []
		const a = spanOf(model, props, from.item)
		const b = spanOf(model, props, to.item)
		if (a === null || b === null) return []
		return [{ ...dependency, fromRow: from.index, toRow: to.index, a, b, violated: b.start <= a.end }]
	})
}

// --- placing --------------------------------------------------------------------------------------

const place = stylex.create({
	// eslint-disable-next-line no-restricted-syntax -- the time axis runs left to right, as on a chart
	at: (left: string, width: string) => ({ left, width }),
	width: (width: string) => ({ width }),
})

/** A box on the time axis, `left` and `width` in px. */
const at = (left: number, width: number) => place.at(`${left}px`, `${width}px`)

const Bar = Html.ref("Timeline.bar", "div")
const ScaleButton = Html.ref("Timeline.scale", "button")

/** Scrolls the timeline sideways so today's line sits a third of the way in; again on each Today press. */
const centerToday = (line: HTMLElement) => {
	const scroller = line.closest<HTMLElement>("[role=grid]")
	if (scroller === null) return
	// the line sits in the tracks' box, which starts where the sticky titles end
	const titles = scroller.querySelector<HTMLElement>("[role=columnheader]")?.offsetWidth ?? 0
	const left = line.offsetLeft - (scroller.clientWidth - titles) / 3
	scroller.scrollTo({ left: Math.max(0, left), behavior: "instant" })
}

/** Brings today's line into view when the timeline opens and on each Today press. */
const RevealToday = Mount.make(
	"Timeline.RevealToday",
	{
		args: { reveal: Schema.Number },
	},
	(line: HTMLElement, args, changes) => {
		let reveal = args.reveal
		return Effect.sync(() => centerToday(line)).pipe(
			Effect.andThen(
				Stream.runForEach(changes, (next) =>
					Effect.sync(() => {
						if (next.reveal !== reveal) centerToday(line)
						reveal = next.reveal
					}),
				),
			),
			Effect.as(Component.noop),
		)
	},
)

// --- the agent contract ----------------------------------------------------------------------------

const TimelineAgent = Agent.contract({
	component: "Timeline",
	message: TimelineMessage,
	id: (props: TimelineProps) => props.agentId ?? `timeline:${props.label}`,
	label: (_model: TimelineModel, props) => props.label,
	snapshot: {
		schema: Schema.Struct({
			/** the rows the view's filter lets through */
			records: Schema.Number,
			from: Schema.String,
			to: Schema.String,
			rows: Schema.Array(
				Schema.Struct({
					id: Schema.String,
					title: Schema.String,
					start: Schema.NullOr(Schema.String),
					end: Schema.NullOr(Schema.String),
				}),
			),
			refused: Schema.Array(Schema.Struct({ item: Schema.String, message: Schema.String })),
			/** dependencies broken now: `to` starts on or before `from` ends */
			conflicts: Schema.Array(TimelineDependency),
			readOnly: Schema.NullOr(Schema.String),
		}),
		from: (model, props) => ({
			records: rowsOf(props).length,
			from: props.from,
			to: props.to,
			rows: rowsOf(props).slice(0, 30).map((item) => {
				const span = spanOf(model, props, item)
				return {
					id: item.id,
					title: recordName(item),
					start: span === null ? null : isoOf(span.start),
					end: span === null ? null : isoOf(span.end),
				}
			}),
			refused: refusals(model.pending, props.records, props.outcomes).map(({ item, message }) => ({ item, message })),
			conflicts: dependencyLines(model, props)
				.filter((line) => line.violated)
				.slice(0, 10)
				.map(({ from, to }) => ({ from, to })),
			readOnly: props.readOnly ?? null,
		}),
	},
	choices: (_model, props) => rowsOf(props).map((i) => ({ value: i.id, label: recordName(i) })),
	actions: {
		MovedBar: {
			description: "Set a bar's start and end, as ISO dates (YYYY-MM-DD); start on or before end",
			enabled: (_model, props) => props.readOnly === undefined,
			check: (_model, props, message: { readonly item: string; readonly start: string; readonly end: string }) => {
				const item = props.records.find((i) => i.id === message.item)
				if (item === undefined) return `There's no row ${message.item}.`
				const locked = lockedReason(props, item)
				if (locked !== undefined) return locked
				if (!validDay(message.start) || !validDay(message.end)) return "Dates are ISO dates, such as 2026-12-01."
				return dayOf(message.start) > dayOf(message.end) ? "The start comes on or before the end." : undefined
			},
			settled: (model, props, message: { readonly item: string }) => {
				const item = props.records.find((i) => i.id === message.item)
				const keys = timelineDates(props)
				return (
					shownEdit(model.pending, props.outcomes, item, keys.start)._tag !== "Pending" &&
					shownEdit(model.pending, props.outcomes, item, keys.end)._tag !== "Pending"
				)
			},
		},
		ActivatedBar: { description: "Open a row's item" },
	},
})

// --- styles ----------------------------------------------------------------------------------------------

const ROW = 36
const HEAD = 44
const TITLES = 240
// a phone-sized timeline gives the bars the width: the titles column narrows to this
const NARROW = "@container (max-width: 560px)"
const titlesWidth = { default: TITLES, [NARROW]: 136 } as const
const titlesPadding = { default: space.lg, [NARROW]: space.sm } as const

/** A bar colored by its choice's tone: a stripe at its start and a faint fill. */
const tones = stylex.create({
	gray: { boxShadow: `inset 3px 0 0 ${choice.gray}`, backgroundColor: `color-mix(in srgb, ${choice.gray} 10%, ${color.panel})` },
	red: { boxShadow: `inset 3px 0 0 ${choice.red}`, backgroundColor: `color-mix(in srgb, ${choice.red} 10%, ${color.panel})` },
	orange: { boxShadow: `inset 3px 0 0 ${choice.orange}`, backgroundColor: `color-mix(in srgb, ${choice.orange} 10%, ${color.panel})` },
	yellow: { boxShadow: `inset 3px 0 0 ${choice.yellow}`, backgroundColor: `color-mix(in srgb, ${choice.yellow} 10%, ${color.panel})` },
	green: { boxShadow: `inset 3px 0 0 ${choice.green}`, backgroundColor: `color-mix(in srgb, ${choice.green} 10%, ${color.panel})` },
	blue: { boxShadow: `inset 3px 0 0 ${choice.blue}`, backgroundColor: `color-mix(in srgb, ${choice.blue} 10%, ${color.panel})` },
	indigo: { boxShadow: `inset 3px 0 0 ${choice.indigo}`, backgroundColor: `color-mix(in srgb, ${choice.indigo} 10%, ${color.panel})` },
	purple: { boxShadow: `inset 3px 0 0 ${choice.purple}`, backgroundColor: `color-mix(in srgb, ${choice.purple} 10%, ${color.panel})` },
})

const styles = stylex.create({
	root: {
		position: "relative",
		display: "flex",
		flexDirection: "column",
		height: "100%",
		minHeight: 0,
		color: color.fg,
		fontSize: font.sm,
		isolation: "isolate",
		containerType: "inline-size",
	},
	scroller: {
		flexGrow: 1,
		minHeight: 0,
		overflow: "auto",
		overscrollBehavior: "contain",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: -2,
	},
	canvas: { position: "relative", width: "max-content", minWidth: "100%" },
	head: {
		position: "sticky",
		top: 0,
		zIndex: 3,
		display: "flex",
		height: HEAD,
		backgroundColor: color.panel,
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
	},
	corner: {
		position: "sticky",
		// eslint-disable-next-line no-restricted-syntax -- the time axis runs left to right, as on a chart
		left: 0,
		zIndex: 4,
		flexShrink: 0,
		width: titlesWidth,
		boxSizing: "border-box",
		paddingInline: titlesPadding,
		overflow: "hidden",
		whiteSpace: "nowrap",
		textOverflow: "ellipsis",
		display: "flex",
		alignItems: "center",
		backgroundColor: color.panel,
		borderInlineEndWidth: stroke.hairline,
		borderInlineEndStyle: "solid",
		borderInlineEndColor: color.line,
		color: color.muted,
		fontWeight: 500,
	},
	axis: { position: "relative", flexShrink: 0 },
	tick: {
		position: "absolute",
		top: 0,
		bottom: 0,
		display: "flex",
		flexDirection: "column",
		justifyContent: "center",
		paddingInlineStart: space.sm,
		boxSizing: "border-box",
		borderInlineStartWidth: stroke.hairline,
		borderInlineStartStyle: "solid",
		borderInlineStartColor: color.line,
		color: color.faint,
		fontSize: font.xs,
		whiteSpace: "nowrap",
		overflow: "hidden",
	},
	tickStrong: { color: color.muted, fontWeight: 500 },
	row: { position: "relative", display: "flex", height: ROW },
	rowFocus: { backgroundColor: color.hover },
	title: {
		position: "sticky",
		// eslint-disable-next-line no-restricted-syntax -- the time axis runs left to right, as on a chart
		left: 0,
		zIndex: 2,
		flexShrink: 0,
		width: titlesWidth,
		boxSizing: "border-box",
		display: "flex",
		alignItems: "center",
		gap: { default: space.sm, [NARROW]: space.xs },
		paddingInline: titlesPadding,
		backgroundColor: color.panel,
		borderInlineEndWidth: stroke.hairline,
		borderInlineEndStyle: "solid",
		borderInlineEndColor: color.line,
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		overflow: "hidden",
	},
	titleText: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	titleLink: {
		color: "inherit",
		textDecorationLine: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" }, ":focus-visible": "underline" },
		textUnderlineOffset: 2,
	},
	prefix: {
		display: { default: "inline", [NARROW]: "none" },
		flexShrink: 0,
		color: color.faint,
		fontVariantNumeric: "tabular-nums",
	},
	track: {
		position: "relative",
		flexShrink: 0,
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
	},
	bar: {
		position: "absolute",
		top: 7,
		height: ROW - 14,
		boxSizing: "border-box",
		display: "flex",
		alignItems: "center",
		gap: space.xs,
		paddingInline: space.sm,
		borderRadius: corner.tag,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: { default: color.line, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.lineStrong } },
		backgroundColor: color.overlay,
		boxShadow: elevation.card,
		fontWeight: 500,
		transitionProperty: "border-color, box-shadow",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		cursor: "grab",
		touchAction: "none",
		userSelect: "none",
		overflow: "hidden",
		whiteSpace: "nowrap",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: 1,
	},
	barLocked: { cursor: "default" },
	barDragging: { cursor: "grabbing", borderColor: color.lineStrong, boxShadow: elevation.raised },
	barPending: { opacity: 0.7 },
	barRefused: { borderColor: color.danger },
	barLabel: { overflow: "hidden", textOverflow: "ellipsis", flexShrink: 1, minWidth: 0 },
	barMark: { display: "inline-flex", alignItems: "center", flexShrink: 0, fontWeight: 400, color: color.muted },
	edge: {
		position: "absolute",
		top: 0,
		bottom: 0,
		// a finger needs a wider grip than a mouse
		width: { default: 8, "@media (pointer: coarse)": 16 },
		cursor: "ew-resize",
		touchAction: "none",
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.selected } },
	},
	// eslint-disable-next-line no-restricted-syntax -- the time axis runs left to right, as on a chart
	edgeStart: { left: 0 },
	// eslint-disable-next-line no-restricted-syntax -- the time axis runs left to right, as on a chart
	edgeEnd: { right: 0 },
	undatedOpen: { cursor: "pointer", color: { default: color.faint, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } } },
	schedule: { textDecorationLine: "underline", textUnderlineOffset: 2 },
	toolbar: {
		display: "flex",
		alignItems: "center",
		flexWrap: "wrap",
		gap: space.sm,
		paddingInline: { default: space.lg, [NARROW]: space.sm },
		paddingBlock: space.sm,
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
	},
	range: { marginInlineEnd: "auto", fontWeight: 600, color: color.fg, fontVariantNumeric: "tabular-nums" },
	group: { display: "inline-flex", alignItems: "center", gap: space.xxs },
	segments: { padding: 2, borderRadius: corner.control, backgroundColor: color.raised, boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}` },
	tool: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		boxSizing: "border-box",
		height: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		minWidth: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: `calc(${corner.control} - 2px)`,
		backgroundColor: { default: "transparent", ":hover:not(:disabled)": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg }, ":disabled": color.faint },
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: 500,
		cursor: { default: "pointer", ":disabled": "default" },
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	toolToday: { boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`, color: color.fg, paddingInline: space.md },
	segment: { height: { default: `calc(${density.control} - 8px)`, "@media (pointer: coarse)": density.control } },
	segmentOn: { backgroundColor: { default: color.overlay, ":hover:not(:disabled)": { default: null, "@media (hover: hover) and (pointer: fine)": color.overlay } }, color: color.fg, boxShadow: elevation.control },
	undated: {
		position: "absolute",
		top: 0,
		bottom: 0,
		display: "flex",
		alignItems: "center",
		color: color.faint,
		paddingInlineStart: space.md,
	},
	today: {
		position: "absolute",
		top: 0,
		bottom: 0,
		width: 1,
		zIndex: 1,
		backgroundColor: color.danger,
		pointerEvents: "none",
	},
	milestone: {
		position: "absolute",
		top: 0,
		bottom: 0,
		zIndex: 1,
		boxSizing: "border-box",
		borderInlineStartWidth: stroke.hairline,
		borderInlineStartStyle: "dashed",
		borderInlineStartColor: color.lineStrong,
		pointerEvents: "none",
	},
	milestoneLabel: {
		position: "absolute",
		bottom: 4,
		// eslint-disable-next-line no-restricted-syntax -- the time axis runs left to right, as on a chart
		left: 4,
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		height: 18,
		paddingInline: space.sm,
		borderRadius: corner.pill,
		backgroundColor: color.overlay,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
		color: color.muted,
		fontSize: font.xs,
		fontWeight: 500,
		whiteSpace: "nowrap",
	},
	refusal: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		paddingInline: space.lg,
		paddingBlock: space.sm,
		color: color.danger,
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
	},
	dismiss: {
		marginInlineStart: "auto",
		borderWidth: 0,
		padding: 0,
		backgroundColor: "transparent",
		color: "inherit",
		cursor: "pointer",
	},
	live: { position: "absolute", width: 1, height: 1, overflow: "hidden", clipPath: "inset(50%)", whiteSpace: "nowrap" },
	// the rows and what's drawn over them (today, dependency lines) share this box
	body: { position: "relative" },
	// eslint-disable-next-line no-restricted-syntax -- the time axis runs left to right, as on a chart
	lines: { position: "absolute", top: 0, left: 0, overflow: "visible", pointerEvents: "none" },
	// what's drawn over the tracks (today, dependency lines) starts where the titles end
	// eslint-disable-next-line no-restricted-syntax -- the time axis runs left to right, as on a chart
	over: { position: "absolute", top: 0, bottom: 0, left: titlesWidth, right: 0, pointerEvents: "none" },
	line: { fill: "none", stroke: color.faint, strokeWidth: icon.stroke },
	lineViolated: { stroke: color.danger },
})

export const Timeline = Html.component({
	name: "Timeline",
	props: TimelineProps,
	model: TimelineModel,
	message: TimelineMessage,
	events: TimelineEvents,
	reads: { toast: { owner: ToastProvider, optional: true }, direction },
	restore: (model) => ({ ...model, nonce: makeRequestNonce(), drag: null }),
}).make({
	init: () => ({ nonce: makeRequestNonce(), seq: 0, focus: null, pending: [], dismissed: [], toasted: [], drag: null, reveal: 0 }),
	subscriptions: ($) => [
		TimelineAgent($),
		RefusalToasts(untoasted($.model.pending, $.props.records, $.props.outcomes, $.model.toasted), (requests) =>
			TimelineMessage.RefusedEdits({ requests }),
		),
	],
	update: ($, message) => {
		const props = $.props
		const model = $.model
		const pending = prunePending(model.pending, props.records, props.outcomes, model.dismissed)
		const dayWidth = widths[props.scale ?? "week"]
		const keys = timelineDates(props)
		const rows = rowsOf(props)

		const shownDate = (item: Item, key: string) => {
			const shown = shownEdit(pending, props.outcomes, item, key)
			return shown._tag === "Pending" ? shown.value : readValue(item, key)
		}
		const spoken = (value: Value | undefined) => (typeof value === "string" && value !== "" ? formatDate(value.slice(0, 10), props.locale) : "no date")

		/** asks for new dates, one request per date that changed; an undo passes the history it leaves */
		const writeDates = (itemId: string, start: Value, end: Value, undo?: NonNullable<TimelineModel["undo"]>) => {
			const item = rows.find((i) => i.id === itemId)
			if (item === undefined || lockedReason(props, item) !== undefined) return $.evolve({ drag: null })
			let seq = model.seq
			const next: Array<Edit> = []
			const before = { start: shownDate(item, keys.start) ?? null, end: shownDate(item, keys.end) ?? null }
			for (const [key, value] of [
				[keys.start, start],
				[keys.end, end],
			] as const) {
				const current = before[key === keys.start ? "start" : "end"]
				if (sameValue(current, value) || (typeof current === "string" && typeof value === "string" && current.slice(0, 10) === value.slice(0, 10))) continue
				next.push({ request: `${model.nonce}.${seq}`, item: itemId, key, value })
				seq++
			}
			if (next.length === 0) return $.evolve({ drag: null })
			const said = `${undo === undefined ? "" : "Undid: "}${recordName(item)}, ${spoken(start)} to ${spoken(end)}.`
			let step = $.evolve({
				drag: null,
				seq,
				pending: [...pending, ...next],
				undo: undo ?? [...(model.undo ?? []), { item: itemId, ...before }].slice(-50),
				said,
			})
			for (const e of next) step = step.emit(TimelineEvents.RequestedEdit(e))
			return step
		}
		const setDates = (itemId: string, start: number, end: number) => writeDates(itemId, isoOf(start), isoOf(end))

		/** a first span for a row with no dates: from today (or the range's first day), as long as a column */
		const schedule = (itemId: string) => {
			const first = dayOf(props.from)
			const last = Math.max(first, dayOf(props.to))
			const today = props.today === undefined ? null : dayOf(props.today)
			const start = today !== null && today >= first && today <= last ? today : first
			const length = { day: 1, week: 7, month: 30 }[props.scale ?? "week"]
			return setDates(itemId, start, start + length - 1)
		}

		const focusOn = (id: string) =>
			$.evolve({ focus: id }).run(
				HtmlCommand.focus(Bar.at(id), ({ found }) => TimelineMessage.CompletedFocus({ found })),
			)

		return TimelineMessage.match(message, {
			ClickedToday: () => {
				if (props.today === undefined) return $.model
				const today = dayOf(props.today)
				const first = dayOf(props.from)
				const last = Math.max(first, dayOf(props.to))
				if (today >= first && today <= last) return $.evolve({ reveal: model.reveal + 1 })
				// today is outside: ask for a range of the same length that starts a little before it
				const lead = Math.floor((last - first) / 4)
				return $.evolve({ reveal: model.reveal + 1 }).emit(
					TimelineEvents.RequestedRange({ from: isoOf(today - lead), to: isoOf(today - lead + last - first) }),
				)
			},
			ClickedShift: ({ by }) => {
				const first = dayOf(props.from)
				const last = Math.max(first, dayOf(props.to))
				const span = last - first + 1
				return $.emit(TimelineEvents.RequestedRange({ from: isoOf(first + by * span), to: isoOf(last + by * span) }))
			},
			ChoseScale: ({ scale }) => ((props.scale ?? "week") === scale ? $.model : $.emit(TimelineEvents.RequestedScale({ scale }))),
			// the scale is a radio group: one tab stop, arrows pick and move focus along
			ArrowedScale: ({ scale }) => {
				const focus = HtmlCommand.focus(ScaleButton.at(scale), () => Component.noop)
				return (props.scale ?? "week") === scale ? $.run(focus) : $.emit(TimelineEvents.RequestedScale({ scale })).run(focus)
			},
			ClickedSchedule: ({ item }) => {
				const row = rows.find((i) => i.id === item)
				return row === undefined || lockedReason(props, row) !== undefined || spanOf(model, props, row) !== null
					? $.model
					: schedule(item)
			},
			FocusedBar: ({ item }) => (model.focus === item ? $.model : $.evolve({ focus: item })),
			// Mod+Z puts back the dates the last move replaced
			PressedUndo: () => {
				const last = (model.undo ?? []).at(-1)
				return last === undefined ? $.model : writeDates(last.item, last.start, last.end, (model.undo ?? []).slice(0, -1))
			},
			PressedKey: ({ key, shift, alt }) => {
				const at = Math.max(
					0,
					rows.findIndex((i) => i.id === model.focus),
				)
				const item = rows[at]
				if (item === undefined) return $.model
				const span = spanOf(model, props, item)
				switch (key) {
					case "ArrowDown":
					case "ArrowUp": {
						const next = rows[at + (key === "ArrowDown" ? 1 : -1)]
						return next === undefined ? $.model : focusOn(next.id)
					}
					case "Escape":
						// a drag let go of with Escape puts the bar back
						return model.drag === null ? $.model : $.evolve({ drag: null })
					// physical arrows: bars sit on a time axis that runs left to right in every direction
					case "ArrowLeft":
					case "ArrowRight": {
						if (span === null) return lockedReason(props, item) === undefined ? schedule(item.id) : $.model
						const days = (key === "ArrowRight" ? 1 : -1) * (shift ? 7 : 1)
						if (alt) return setDates(item.id, span.start, Math.max(span.start, span.end + days))
						return setDates(item.id, span.start + days, span.end + days)
					}
					case "Enter":
						return $.emit(TimelineEvents.RequestedOpen({ item: item.id }))
					default:
						return $.model
				}
			},
			PressedBar: ({ item, mode, x }) => {
				const row = rows.find((i) => i.id === item)
				return row === undefined || lockedReason(props, row) !== undefined
					? $.evolve({ focus: item })
					: $.evolve({ focus: item, drag: { item, mode, x, days: 0 } })
			},
			MovedPointer: ({ x }) => {
				if (model.drag === null) return $.model
				const days = Math.round((x - model.drag.x) / dayWidth)
				return days === model.drag.days ? $.model : $.evolve({ drag: { ...model.drag, days } })
			},
			ReleasedPointer: () => {
				const drag = model.drag
				if (drag === null) return $.model
				const item = rows.find((i) => i.id === drag.item)
				if (item === undefined || drag.days === 0) return $.evolve({ drag: null })
				const span = spanOf(model, props, item)
				return span === null ? $.evolve({ drag: null }) : setDates(item.id, span.start, span.end)
			},
			MovedBar: ({ item, start, end }) =>
				validDay(start) && validDay(end) && dayOf(start) <= dayOf(end)
					? setDates(item, dayOf(start), dayOf(end))
					: $.model,
			ActivatedBar: ({ item }) =>
				rows.some((i) => i.id === item) ? $.emit(TimelineEvents.RequestedOpen({ item })) : $.model,
			ClickedDismiss: ({ request }) =>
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
			CompletedFocus: () => $.model,
		})
	},
	view: (h, model) => {
		const props = h.props
		const scale = props.scale ?? "week"
		const dayWidth = widths[scale]
		const first = dayOf(props.from)
		const last = Math.max(first, dayOf(props.to))
		const days = last - first + 1
		const width = days * dayWidth
		const hintPrefix = h.id("hint")
		const x = (day: number) => (day - first) * dayWidth
		const rows = rowsOf(props)
		const keys = timelineDates(props)
		const view = viewOf(props.view, "timeline")
		const barFields = (props.bar ?? []).flatMap((key) =>
			visibleFields(props.fields, view).filter((f) => f.key === key),
		)
		const refused = refusals(model.pending, props.records, props.outcomes).filter(
			(r) => !model.dismissed.includes(r.request),
		)
		const focusId = rows.some((i) => i.id === model.focus) ? model.focus : (rows[0]?.id ?? null)
		const colorProperty =
			props.colorBy === undefined ? undefined : props.fields.find((p) => p.key === props.colorBy)
		const fmt = (day: number) => formatDate(isoOf(day), props.locale)

		// the axis: a tick per day, Monday or month start, by scale
		const ticks: Array<{ day: number; label: string; strong: boolean }> = []
		for (let d = first; d <= last; d++) {
			const date = new Date(d * DAY)
			const monthStart = date.getUTCDate() === 1
			const monthLabel = () =>
				new Intl.DateTimeFormat(props.locale, { month: "short", year: "numeric", timeZone: "UTC" }).format(date)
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
		const tickWidth = (i: number) => ((ticks[i + 1]?.day ?? last + 1) - ticks[i]!.day) * dayWidth

		const lines = dependencyLines(model, props)
		// for each bar, what blocks it: read with its dates
		const blockers = new Map<string, Array<string>>()
		for (const line of lines) {
			const from = rows[line.fromRow]!
			const text = line.violated ? `${from.title}, which ends after this starts` : from.title
			blockers.set(line.to, [...(blockers.get(line.to) ?? []), text])
		}

		/** a row's cells: its title and its track with the bar */
		const rowCells = (item: Item) => {
			const span = spanOf(model, props, item)
			const locked = lockedReason(props, item)
			const startShown = shownEdit(model.pending, props.outcomes, item, keys.start)
			const endShown = shownEdit(model.pending, props.outcomes, item, keys.end)
			const isPending = startShown._tag === "Pending" || endShown._tag === "Pending"
			const isRefused = startShown._tag === "Refused" || endShown._tag === "Refused"
			const dragging = model.drag?.item === item.id && model.drag.days !== 0
			const option =
				colorProperty === undefined ? undefined : optionOf(colorProperty, String(item.values[colorProperty.key] ?? ""))
			const name = `${item.prefix === undefined ? "" : `${item.prefix} `}${item.title}`
			const blockedBy = blockers.get(item.id)
			const marks = barFields.filter((f) => !isEmpty(item.values[f.key]) || f.error !== undefined)
			const said = marks.flatMap((f) => {
				const text = formatValue(f, item.values[f.key], props.locale)
				return text === "" ? [] : [`${f.label}: ${text}`]
			})
			const dates =
				(span === null ? "no dates" : `${fmt(span.start)} to ${fmt(span.end)}`) +
				(blockedBy === undefined ? "" : `, blocked by ${blockedBy.join(" and ")}`) +
				(said.length === 0 ? "" : `. ${said.join(". ")}`)
			// why the bar can't move, where keyboard and touch reach it
			const hint = locked === undefined ? undefined : cellHintId(hintPrefix, item.id)
			const press = (mode: "move" | "start" | "end") => (p: { readonly x: number }) =>
				TimelineMessage.PressedBar({ item: item.id, mode, x: p.x })
			return [
					h.div
						.attrs({ role: "rowheader", ...sx(styles.title) })
						.children(
							option?.glyph !== undefined && GlyphView(h, option.glyph, 14),
							item.prefix !== undefined && h.span.attrs(sx(styles.prefix)).children(item.prefix),
							item.href === undefined
								? h.span.attrs({ dir: "auto", ...sx(styles.titleText) }).children(item.title)
								: h.a.attrs({ href: item.href, tabindex: "-1", dir: "auto", ...sx(styles.titleText, styles.titleLink) }).children(item.title),
							item.busy !== undefined && BusyMark(h, item.busy),
						),
					h.div
						.attrs({ role: "gridcell", ...sx(styles.track, place.width(`${width}px`)) })
						.children(
							span === null
								? h.div
										.ref(Bar.at(item.id))
										.attrs({
											tabindex: item.id === focusId ? "0" : "-1",
											"aria-label": locked === undefined ? `${name}: no dates. Press an arrow key to schedule it` : `${name}: no dates`,
											...sx(styles.undated, locked === undefined && styles.undatedOpen),
										})
										.on("focusin", TimelineMessage.FocusedBar({ item: item.id }))
										.on("click", () => (locked === undefined ? TimelineMessage.ClickedSchedule({ item: item.id }) : undefined))
										.children(locked === undefined ? ["No dates · ", h.span.attrs(sx(styles.schedule)).children("Schedule")] : "No dates")
								: h.div
										.ref(Bar.at(item.id))
										.attrs({
											tabindex: item.id === focusId ? "0" : "-1",
											"aria-label": `${name}: ${dates}`,
											"aria-roledescription": "bar",
											"aria-busy": isPending ? "true" : undefined,
											"aria-disabled": locked === undefined ? undefined : "true",
											"aria-describedby": hint,
											title: locked === undefined ? dates : undefined,
											...sx(
												...cellHintHost,
												styles.bar,
												option?.tone !== undefined && tones[option.tone],
												locked !== undefined && styles.barLocked,
												dragging && styles.barDragging,
												isPending && styles.barPending,
												isRefused && styles.barRefused,
												at(x(span.start), Math.max(dayWidth, (span.end - span.start + 1) * dayWidth)),
											),
										})
										.on("focusin", TimelineMessage.FocusedBar({ item: item.id }))
										.on("pointerdown", press("move"), { capturePointer: true })
										.on("pointermove", ({ x: px }) =>
											model.drag?.item === item.id ? TimelineMessage.MovedPointer({ x: px }) : undefined,
										)
										.on("pointerup", TimelineMessage.ReleasedPointer())
										.on("pointercancel", TimelineMessage.ReleasedPointer())
										.on("dblclick", TimelineMessage.ActivatedBar({ item: item.id }))
										.children(
											locked === undefined &&
												h.span
													.attrs({ "aria-hidden": "true", ...sx(styles.edge, styles.edgeStart) })
													.on("pointerdown", press("start"), { capturePointer: true })
													.on("pointermove", ({ x: px }) =>
														model.drag?.item === item.id ? TimelineMessage.MovedPointer({ x: px }) : undefined,
													)
													.on("pointerup", TimelineMessage.ReleasedPointer()),
											option?.glyph !== undefined && GlyphView(h, option.glyph, 12),
											h.span
												.attrs(sx(styles.barLabel))
												.children(dragging && span !== null ? `${fmt(span.start)} to ${fmt(span.end)}` : item.title),
											!dragging &&
												marks.map((f) =>
													h.span
														.key(f.key)
														.attrs({ "aria-hidden": "true", ...sx(styles.barMark) })
														.children(
															ValueView(h, { property: f, value: item.values[f.key], compact: true, locale: props.locale }),
														),
												),
											locked === undefined &&
												h.span
													.attrs({ "aria-hidden": "true", ...sx(styles.edge, styles.edgeEnd) })
													.on("pointerdown", press("end"), { capturePointer: true })
													.on("pointermove", ({ x: px }) =>
														model.drag?.item === item.id ? TimelineMessage.MovedPointer({ x: px }) : undefined,
													)
													.on("pointerup", TimelineMessage.ReleasedPointer()),
											hint !== undefined && locked !== undefined && CellHint(h, hint, locked),
										),
						),
			] as const
		}

		const today = props.today === undefined ? null : dayOf(props.today)
		const scales = [
			["day", "Days"],
			["week", "Weeks"],
			["month", "Months"],
		] as const
		const toolbar =
			props.controls !== false &&
			h.div.attrs({ role: "toolbar", "aria-label": `${props.label} dates`, ...sx(styles.toolbar) }).children(
				h.span.attrs(sx(styles.range)).children(
					`${formatDate(isoOf(first), props.locale, new Date(first * DAY).getUTCFullYear() === new Date(last * DAY).getUTCFullYear() ? {} : { year: "numeric" })} – ${formatDate(isoOf(last), props.locale, { year: "numeric" })}`,
				),
				h.div.attrs(sx(styles.group)).children(
					h.button
						.attrs({ type: "button", "aria-label": "Earlier", title: "Earlier", ...sx(styles.tool) })
						.on("click", TimelineMessage.ClickedShift({ by: -1 }))
						.children(h.span.attrs({ "aria-hidden": "true" }).children("‹")),
					h.button
						.attrs({ type: "button", disabled: props.today === undefined ? "" : undefined, ...sx(styles.tool, styles.toolToday) })
						.on("click", TimelineMessage.ClickedToday())
						.children("Today"),
					h.button
						.attrs({ type: "button", "aria-label": "Later", title: "Later", ...sx(styles.tool) })
						.on("click", TimelineMessage.ClickedShift({ by: 1 }))
						.children(h.span.attrs({ "aria-hidden": "true" }).children("›")),
				),
				h.div.attrs({ role: "radiogroup", "aria-label": "Scale", ...sx(styles.group, styles.segments) }).children(
					...scales.map(([value, label], index) =>
						h.button
							.key(value)
							.ref(ScaleButton.at(value))
							.attrs({
								type: "button",
								role: "radio",
								"aria-checked": scale === value ? "true" : "false",
								tabindex: scale === value ? "0" : "-1",
								...sx(styles.tool, styles.segment, scale === value && styles.segmentOn),
							})
							.on("click", TimelineMessage.ChoseScale({ scale: value }))
							.on(
								"keydown",
								({ key: pressed }) => {
									const key = inlineKey(pressed, h.reads.direction)
									const step = key === "ArrowRight" || key === "ArrowDown" ? 1 : key === "ArrowLeft" || key === "ArrowUp" ? -1 : 0
									return step === 0 ? undefined : TimelineMessage.ArrowedScale({ scale: scales[(index + step + scales.length) % scales.length]![0] })
								},
								{ preventDefault: true },
							)
							.children(label),
					),
				),
			)
		return h.div.attrs(sx(styles.root)).children(
			toolbar,
			h.div.attrs({ "aria-live": "polite", ...sx(styles.live) }).children(refused.at(-1)?.message ?? model.said ?? ""),
			...refused.slice(-2).map((r) =>
				h.div
					.key(r.request)
					.attrs(sx(styles.refusal))
					.children(
						h.span.children(`${recordName(props.records.find((i) => i.id === r.item))}: ${r.message}`),
						h.button
							.attrs({ type: "button", "aria-label": "Dismiss", ...sx(styles.dismiss) })
							.on("click", TimelineMessage.ClickedDismiss({ request: r.request }))
							.children("×"),
					),
			),
			VirtualList(h, {
				key: "rows",
				props: {
					keys: rows.map((i) => i.id),
					itemSize: ROW,
					measure: false,
					initialCount: 40,
					// the header row is row 1
					firstPosition: 2,
				},
				onEmit: { Scrolled: () => undefined },
				view: (virtualList) =>
					virtualList
						.viewport(h.div)
						.attrs({
							role: "grid",
							// time runs left to right in every direction, as on a chart's axis; titles keep their own
							dir: "ltr",
							"aria-label": props.label,
							"aria-rowcount": String(rows.length + 1),
							"aria-readonly": props.readOnly === undefined ? undefined : "true",
							...sx(styles.scroller),
						})
						.on(
							"keydown",
							({ key, shift, alt, ctrl, meta, editable }) =>
								!editable && (ctrl || meta) && !shift && !alt && key.toLowerCase() === "z"
									? TimelineMessage.PressedUndo()
									: !editable && !ctrl && !meta && KEYS.has(key) && (key !== "Escape" || model.drag !== null)
										? TimelineMessage.PressedKey({ key, shift, alt })
										: undefined,
							{ preventDefault: true },
						)
						.children(
							h.div.attrs(sx(styles.canvas)).children(
								h.div.attrs({ role: "row", "aria-rowindex": "1", ...sx(styles.head) }).children(
									h.div.attrs({ role: "columnheader", ...sx(styles.corner) }).children(props.label),
									h.div
										.attrs({ role: "columnheader", "aria-label": `${fmt(first)} to ${fmt(last)}`, ...sx(styles.axis, place.width(`${width}px`)) })
										.children(
											...ticks.map((t, i) =>
												h.span
													.key(String(t.day))
													.attrs({ "aria-hidden": "true", ...sx(styles.tick, t.strong && styles.tickStrong, at(x(t.day), tickWidth(i))) })
													.children(t.label),
											),
											...(props.milestones ?? [])
												.filter((m) => validDay(m.date) && dayOf(m.date) >= first && dayOf(m.date) <= last)
												.map((m) =>
													h.span
														.key(m.id)
														.attrs({ title: `${m.label}, ${formatDate(m.date, props.locale)}`, ...sx(styles.milestone, at(x(dayOf(m.date)) + dayWidth / 2, 1)) })
														.children(h.span.attrs(sx(styles.milestoneLabel)).children(`◆ ${m.label}`)),
												),
										),
								),
								h.div.attrs(sx(styles.body)).children(
									h.div.attrs({ "aria-hidden": "true", ...sx(styles.over) }).children(
									today !== null &&
										today >= first &&
										today <= last &&
										h.div
											.attrs({ title: "Today", ...sx(styles.today, at(x(today) + dayWidth / 2, 2)) })
											.onMount(RevealToday({ reveal: model.reveal })),
									// drawn for every row, not only the rendered ones: a line's ends may be off screen
									lines.length > 0 &&
										h.svg
											.attrs({
												"aria-hidden": "true",
												width: String(width),
												height: String(rows.length * ROW),
												...sx(styles.lines),
											})
											.children(
												...lines.map((line) => {
													const x1 = x(line.a.start) + Math.max(dayWidth, (line.a.end - line.a.start + 1) * dayWidth)
													const y1 = line.fromRow * ROW + ROW / 2
													const x2 = x(line.b.start)
													const y2 = line.toRow * ROW + ROW / 2
													const gap = 8
													// around the rows when the second bar starts before the first ends
													const mid = y2 + (y2 > y1 ? -ROW / 2 : ROW / 2)
													const d =
														x2 - gap >= x1 + gap
															? `M${x1} ${y1} H${x1 + gap} V${y2} H${x2}`
															: `M${x1} ${y1} H${x1 + gap} V${mid} H${x2 - gap} V${y2} H${x2}`
													return h.g
														.key(`${line.from}>${line.to}`)
														.children(
															h.path.attrs({ d, ...sx(styles.line, line.violated && styles.lineViolated) }),
															h.path.attrs({
																d: `M${x2 - 5} ${y2 - 4} L${x2} ${y2} L${x2 - 5} ${y2 + 4}`,
																...sx(styles.line, line.violated && styles.lineViolated),
															}),
														)
												}),
											),
									),
									virtualList
										.list(h.div)
										.attrs({ role: "rowgroup" })
										.children(
											...virtualList.items.map((index) => {
												const item = rows[index]!
												return virtualList
													.item({ element: h.div.key(item.id), index })
													.attrs({
														role: "row",
														...sx(styles.row, item.id === focusId && model.focus !== null && styles.rowFocus),
													})
													.children(...rowCells(item))
											}),
										),
								),
							),
						),
			}),
		)
	},
})

const KEYS = new Set(["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "Enter", "Escape"])
