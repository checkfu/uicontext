import { Component, Mount, UiSchema } from "@effect/ui"
import { VirtualList } from "@effect/ui-kit"
import { Html, HtmlCommand } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema, Stream } from "effect"
import * as Agent from "../agent/Agent.ts"
import { GlyphView } from "../Glyph.ts"
import { sx } from "../Sx.ts"
import { color, font, motion, radius, shadow, space } from "../tokens.stylex.ts"
import {
	BusyMark,
	Edit,
	formatDate,
	Item,
	Outcome,
	optionOf,
	Property,
	prunePending,
	readValue,
	refusals,
	sameValue,
	shownEdit,
	Value,
} from "./Property.ts"
import { makeRequestNonce } from "./RequestNonce.ts"

// K-TIMELINE: bars over time, one row per item, between two date properties (a project's start and
// target, a cycle's dates). Dragging a bar moves it, dragging an edge changes one date; the bar
// follows the pointer at once and, on release, each changed date is a request as anywhere else in
// the kit, so a refusal puts the bar back with the reason. Every drag has a key: Left and Right move
// the focused bar a day (Shift: a week), Alt with them changes its end, Up and Down move between
// rows, Enter opens. Bars are placed through the CSSOM from a mount (their sizes are runtime
// values), so a strict CSP holds.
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
	label: Schema.String,
	agentId: Schema.optional(Schema.String),
	items: Schema.Array(Item),
	properties: Schema.Array(Property),
	/** the date properties a bar runs between */
	start: Schema.String,
	end: Schema.String,
	/** a select or person property whose glyph colors the bar's start ("status") */
	colorBy: Schema.optional(Schema.String),
	/** the first and last day shown, as ISO dates */
	from: Schema.String,
	to: Schema.String,
	scale: Schema.optional(Schema.Literals(["day", "week", "month"])),
	/** today, as an ISO date: a line marks it */
	today: Schema.optional(Schema.String),
	milestones: Schema.optional(Schema.Array(TimelineMilestone)),
	/** lines between bars; one that's violated (`to` starts on or before `from` ends) is red */
	dependencies: Schema.optional(Schema.Array(TimelineDependency)),
	readOnly: Schema.optional(Schema.String),
	outcomes: Schema.optional(Schema.Array(Outcome)),
	locale: Schema.optional(Schema.String),
})
export type TimelineProps = typeof TimelineProps.Type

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
	drag: Schema.NullOr(Drag),
})
export type TimelineModel = typeof TimelineModel.Type

export const TimelineMessage = UiSchema.TaggedEnum({
	FocusedBar: { item: Schema.String },
	PressedKey: { key: Schema.String, shift: Schema.Boolean, alt: Schema.Boolean },
	PressedBar: { item: Schema.String, mode: Schema.Literals(["move", "start", "end"]), x: Schema.Number },
	MovedPointer: { x: Schema.Number },
	ReleasedPointer: {},
	MovedBar: { item: Schema.String, start: Schema.String, end: Schema.String },
	ActivatedBar: { item: Schema.String },
	ClickedDismiss: { request: Schema.String },
	CompletedFocus: { found: Schema.Boolean },
})
export type TimelineMessage = typeof TimelineMessage.Type

export const TimelineEvents = UiSchema.TaggedEnum({
	/** one date's new value (start or end); answer through `outcomes` with the same `request` */
	RequestedEdit: { request: Schema.String, item: Schema.String, key: Schema.String, value: Value },
	RequestedOpen: { item: Schema.String },
})
export type TimelineEvents = typeof TimelineEvents.Type

// --- days ----------------------------------------------------------------------------------------

const DAY = 86_400_000
const dayOf = (iso: string) => Math.floor(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / DAY)
const isoOf = (day: number) => new Date(day * DAY).toISOString().slice(0, 10)
const validDay = (value: Value) =>
	typeof value === "string" && !Number.isNaN(Date.parse(`${value.slice(0, 10)}T00:00:00Z`))

const widths = { day: 36, week: 14, month: 4 } as const

/** A bar's days as shown: the app's, a pending request's, or the drag's preview. */
const spanOf = (model: TimelineModel, props: TimelineProps, item: Item): { start: number; end: number } | null => {
	const read = (key: string) => {
		const shown = shownEdit(model.pending, props.outcomes, item, key)
		return shown._tag === "Pending" ? shown.value : readValue(item, key)
	}
	const s = read(props.start)
	const e = read(props.end)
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

const lockedReason = (props: TimelineProps, item: Item) =>
	props.readOnly ??
	item.locked ??
	props.properties.find((p) => p.key === props.start)?.readOnly ??
	props.properties.find((p) => p.key === props.end)?.readOnly

/** The dependencies as shown now (a drag's preview included), each with whether it's violated. */
const dependencyLines = (model: TimelineModel, props: TimelineProps) => {
	const byId = new Map(props.items.map((item, index) => [item.id, { item, index }]))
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

// --- placing through the CSSOM -------------------------------------------------------------------

const applyPlace = (node: HTMLElement, { left, width }: { readonly left: number; readonly width: number }) => {
	node.style.setProperty("left", `${left}px`)
	node.style.setProperty("width", `${width}px`)
}

const Place = Mount.make(
	"Timeline.Place",
	{
		args: { left: Schema.Number, width: Schema.Number },
		paint: (node: HTMLElement, args) => applyPlace(node, args),
		beforeCommit: true,
	},
	(node: HTMLElement, args, changes) =>
		Effect.sync(() => applyPlace(node, args)).pipe(
			Effect.andThen(Stream.runForEach(changes, (next) => Effect.sync(() => applyPlace(node, next)))),
			Effect.as(Component.noop),
		),
)

const Bar = Html.ref("Timeline.bar", "div")

// --- the agent contract ----------------------------------------------------------------------------

const TimelineAgent = Agent.contract({
	component: "Timeline",
	message: TimelineMessage,
	id: (props: TimelineProps) => props.agentId ?? `timeline:${props.label}`,
	label: (_model: TimelineModel, props) => props.label,
	snapshot: {
		schema: Schema.Struct({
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
			from: props.from,
			to: props.to,
			rows: props.items.slice(0, 30).map((item) => {
				const span = spanOf(model, props, item)
				return {
					id: item.id,
					title: item.prefix === undefined ? item.title : `${item.prefix} ${item.title}`,
					start: span === null ? null : isoOf(span.start),
					end: span === null ? null : isoOf(span.end),
				}
			}),
			refused: refusals(model.pending, props.items, props.outcomes).map(({ item, message }) => ({ item, message })),
			conflicts: dependencyLines(model, props)
				.filter((line) => line.violated)
				.slice(0, 10)
				.map(({ from, to }) => ({ from, to })),
			readOnly: props.readOnly ?? null,
		}),
	},
	choices: (_model, props) => props.items.map((i) => ({ value: i.id, label: i.title })),
	actions: {
		MovedBar: {
			description: "Set a bar's start and end, as ISO dates (YYYY-MM-DD); start on or before end",
			enabled: (_model, props) => props.readOnly === undefined,
			check: (_model, props, message: { readonly item: string; readonly start: string; readonly end: string }) => {
				const item = props.items.find((i) => i.id === message.item)
				if (item === undefined) return `There's no row ${message.item}.`
				const locked = lockedReason(props, item)
				if (locked !== undefined) return locked
				if (!validDay(message.start) || !validDay(message.end)) return "Dates are ISO dates, such as 2026-12-01."
				return dayOf(message.start) > dayOf(message.end) ? "The start comes on or before the end." : undefined
			},
			settled: (model, props, message: { readonly item: string }) => {
				const item = props.items.find((i) => i.id === message.item)
				return (
					shownEdit(model.pending, props.outcomes, item, props.start)._tag !== "Pending" &&
					shownEdit(model.pending, props.outcomes, item, props.end)._tag !== "Pending"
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
	},
	scroller: { flexGrow: 1, minHeight: 0, overflow: "auto", outline: { default: "none", ":focus": "2px solid transparent" } },
	canvas: { position: "relative", width: "max-content", minWidth: "100%" },
	head: {
		position: "sticky",
		top: 0,
		zIndex: 3,
		display: "flex",
		height: HEAD,
		backgroundColor: color.panel,
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
	},
	corner: {
		position: "sticky",
		left: 0,
		zIndex: 4,
		flexShrink: 0,
		width: TITLES,
		boxSizing: "border-box",
		paddingInline: space.lg,
		display: "flex",
		alignItems: "center",
		backgroundColor: color.panel,
		borderInlineEndWidth: 1,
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
		borderInlineStartWidth: 1,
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
		left: 0,
		zIndex: 2,
		flexShrink: 0,
		width: TITLES,
		boxSizing: "border-box",
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		paddingInline: space.lg,
		backgroundColor: color.panel,
		borderInlineEndWidth: 1,
		borderInlineEndStyle: "solid",
		borderInlineEndColor: color.line,
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		overflow: "hidden",
	},
	titleText: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	titleLink: {
		color: "inherit",
		textDecorationLine: { default: "none", ":hover": "underline", ":focus-visible": "underline" },
		textUnderlineOffset: 2,
	},
	prefix: { flexShrink: 0, color: color.faint, fontVariantNumeric: "tabular-nums" },
	track: {
		position: "relative",
		flexShrink: 0,
		borderBottomWidth: 1,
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
		borderRadius: radius.sm,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: { default: color.line, ":hover": color.lineStrong },
		backgroundColor: color.overlay,
		boxShadow: shadow.sm,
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
	barDragging: { cursor: "grabbing", borderColor: color.lineStrong, boxShadow: shadow.md },
	barPending: { opacity: 0.7 },
	barRefused: { borderColor: color.danger },
	barLabel: { overflow: "hidden", textOverflow: "ellipsis" },
	edge: {
		position: "absolute",
		top: 0,
		bottom: 0,
		width: 8,
		cursor: "ew-resize",
		touchAction: "none",
		backgroundColor: { default: "transparent", ":hover": color.selected },
	},
	edgeStart: { left: 0 },
	edgeEnd: { right: 0 },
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
		borderInlineStartWidth: 1,
		borderInlineStartStyle: "dashed",
		borderInlineStartColor: color.lineStrong,
		pointerEvents: "none",
	},
	milestoneLabel: {
		position: "absolute",
		bottom: 4,
		left: 4,
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		height: 18,
		paddingInline: space.sm,
		borderRadius: radius.full,
		backgroundColor: color.overlay,
		boxShadow: `inset 0 0 0 1px ${color.line}`,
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
		borderBottomWidth: 1,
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
	lines: { position: "absolute", top: 0, left: TITLES, overflow: "visible", pointerEvents: "none" },
	line: { fill: "none", stroke: color.faint, strokeWidth: 1.5 },
	lineViolated: { stroke: color.danger },
})

export const Timeline = Html.component({
	name: "Timeline",
	props: TimelineProps,
	model: TimelineModel,
	message: TimelineMessage,
	events: TimelineEvents,
	restore: (model) => ({ ...model, nonce: makeRequestNonce(), drag: null }),
}).make({
	init: () => ({ nonce: makeRequestNonce(), seq: 0, focus: null, pending: [], dismissed: [], drag: null }),
	subscriptions: ($) => [TimelineAgent($)],
	update: ($, message) => {
		const props = $.props
		const model = $.model
		const pending = prunePending(model.pending, props.items, props.outcomes, model.dismissed)
		const dayWidth = widths[props.scale ?? "week"]

		/** asks for new dates, one request per date that changed */
		const setDates = (itemId: string, start: number, end: number) => {
			const item = props.items.find((i) => i.id === itemId)
			if (item === undefined || lockedReason(props, item) !== undefined) return $.evolve({ drag: null })
			let seq = model.seq
			const next: Array<Edit> = []
			for (const [key, day] of [
				[props.start, start],
				[props.end, end],
			] as const) {
				const shown = shownEdit(pending, props.outcomes, item, key)
				const current = shown._tag === "Pending" ? shown.value : readValue(item, key)
				const value = isoOf(day)
				if (sameValue(current, value) || (typeof current === "string" && current.slice(0, 10) === value)) continue
				next.push({ request: `${model.nonce}.${seq}`, item: itemId, key, value })
				seq++
			}
			let step = $.evolve({ drag: null, seq, pending: [...pending, ...next] })
			for (const e of next) step = step.emit(TimelineEvents.RequestedEdit(e))
			return step
		}

		const focusOn = (id: string) =>
			$.evolve({ focus: id }).run(
				HtmlCommand.focus(Bar.at(id), ({ found }) => TimelineMessage.CompletedFocus({ found })),
			)

		return TimelineMessage.match(message, {
			FocusedBar: ({ item }) => (model.focus === item ? $.model : $.evolve({ focus: item })),
			PressedKey: ({ key, shift, alt }) => {
				const at = Math.max(
					0,
					props.items.findIndex((i) => i.id === model.focus),
				)
				const item = props.items[at]
				if (item === undefined) return $.model
				const span = spanOf(model, props, item)
				switch (key) {
					case "ArrowDown":
					case "ArrowUp": {
						const next = props.items[at + (key === "ArrowDown" ? 1 : -1)]
						return next === undefined ? $.model : focusOn(next.id)
					}
					case "ArrowLeft":
					case "ArrowRight": {
						if (span === null) return $.model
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
				const row = props.items.find((i) => i.id === item)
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
				const item = props.items.find((i) => i.id === drag.item)
				if (item === undefined || drag.days === 0) return $.evolve({ drag: null })
				const span = spanOf(model, props, item)
				return span === null ? $.evolve({ drag: null }) : setDates(item.id, span.start, span.end)
			},
			MovedBar: ({ item, start, end }) =>
				validDay(start) && validDay(end) && dayOf(start) <= dayOf(end)
					? setDates(item, dayOf(start), dayOf(end))
					: $.model,
			ActivatedBar: ({ item }) =>
				props.items.some((i) => i.id === item) ? $.emit(TimelineEvents.RequestedOpen({ item })) : $.model,
			ClickedDismiss: ({ request }) =>
				$.evolve({
					dismissed: [...model.dismissed.slice(-49), request],
					pending: pending.filter((e) => e.request !== request),
				}),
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
		const x = (day: number) => (day - first) * dayWidth
		const refused = refusals(model.pending, props.items, props.outcomes).filter(
			(r) => !model.dismissed.includes(r.request),
		)
		const focusId = props.items.some((i) => i.id === model.focus) ? model.focus : (props.items[0]?.id ?? null)
		const colorProperty =
			props.colorBy === undefined ? undefined : props.properties.find((p) => p.key === props.colorBy)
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
			const from = props.items[line.fromRow]!
			const text = line.violated ? `${from.title}, which ends after this starts` : from.title
			blockers.set(line.to, [...(blockers.get(line.to) ?? []), text])
		}

		/** a row's cells: its title and its track with the bar */
		const rowCells = (item: Item) => {
			const span = spanOf(model, props, item)
			const locked = lockedReason(props, item)
			const startShown = shownEdit(model.pending, props.outcomes, item, props.start)
			const endShown = shownEdit(model.pending, props.outcomes, item, props.end)
			const isPending = startShown._tag === "Pending" || endShown._tag === "Pending"
			const isRefused = startShown._tag === "Refused" || endShown._tag === "Refused"
			const dragging = model.drag?.item === item.id && model.drag.days !== 0
			const option =
				colorProperty === undefined ? undefined : optionOf(colorProperty, String(item.values[colorProperty.key] ?? ""))
			const name = `${item.prefix === undefined ? "" : `${item.prefix} `}${item.title}`
			const blockedBy = blockers.get(item.id)
			const dates =
				(span === null ? "no dates" : `${fmt(span.start)} to ${fmt(span.end)}`) +
				(blockedBy === undefined ? "" : `, blocked by ${blockedBy.join(" and ")}`)
			const press = (mode: "move" | "start" | "end") => (p: { readonly x: number }) =>
				TimelineMessage.PressedBar({ item: item.id, mode, x: p.x })
			return [
					h.div
						.attrs({ role: "rowheader", ...sx(styles.title) })
						.children(
							option?.glyph !== undefined && GlyphView(h, option.glyph, 14),
							item.prefix !== undefined && h.span.attrs(sx(styles.prefix)).children(item.prefix),
							item.href === undefined
								? h.span.attrs(sx(styles.titleText)).children(item.title)
								: h.a.attrs({ href: item.href, tabindex: "-1", ...sx(styles.titleText, styles.titleLink) }).children(item.title),
							item.busy !== undefined && BusyMark(h, item.busy),
						),
					h.div
						.attrs({ role: "gridcell", ...sx(styles.track) })
						.onMount(Place({ left: 0, width }))
						.children(
							span === null
								? h.div
										.ref(Bar.at(item.id))
										.attrs({
											tabindex: item.id === focusId ? "0" : "-1",
											"aria-label": `${name}: no dates`,
											...sx(styles.undated),
										})
										.on("focusin", TimelineMessage.FocusedBar({ item: item.id }))
										.children("No dates")
								: h.div
										.ref(Bar.at(item.id))
										.onMount(
											Place({ left: x(span.start), width: Math.max(dayWidth, (span.end - span.start + 1) * dayWidth) }),
										)
										.attrs({
											tabindex: item.id === focusId ? "0" : "-1",
											"aria-label": `${name}: ${dates}`,
											"aria-roledescription": "bar",
											"aria-busy": isPending ? "true" : undefined,
											"aria-disabled": locked === undefined ? undefined : "true",
											title: locked ?? dates,
											...sx(
												styles.bar,
												locked !== undefined && styles.barLocked,
												dragging && styles.barDragging,
												isPending && styles.barPending,
												isRefused && styles.barRefused,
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
											locked === undefined &&
												h.span
													.attrs({ "aria-hidden": "true", ...sx(styles.edge, styles.edgeEnd) })
													.on("pointerdown", press("end"), { capturePointer: true })
													.on("pointermove", ({ x: px }) =>
														model.drag?.item === item.id ? TimelineMessage.MovedPointer({ x: px }) : undefined,
													)
													.on("pointerup", TimelineMessage.ReleasedPointer()),
										),
						),
			] as const
		}

		const today = props.today === undefined ? null : dayOf(props.today)
		return h.div.attrs(sx(styles.root)).children(
			h.div.attrs({ "aria-live": "polite", ...sx(styles.live) }).children(refused.at(-1)?.message ?? ""),
			...refused.slice(-2).map((r) =>
				h.div
					.key(r.request)
					.attrs(sx(styles.refusal))
					.children(
						h.span.children(`${props.items.find((i) => i.id === r.item)?.title ?? r.item}: ${r.message}`),
						h.button
							.attrs({ type: "button", "aria-label": "Dismiss", ...sx(styles.dismiss) })
							.on("click", TimelineMessage.ClickedDismiss({ request: r.request }))
							.children("×"),
					),
			),
			VirtualList(h, {
				key: "rows",
				props: {
					keys: props.items.map((i) => i.id),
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
							"aria-label": props.label,
							"aria-rowcount": String(props.items.length + 1),
							"aria-readonly": props.readOnly === undefined ? undefined : "true",
							...sx(styles.scroller),
						})
						.on(
							"keydown",
							({ key, shift, alt, editable }) =>
								!editable && KEYS.has(key) ? TimelineMessage.PressedKey({ key, shift, alt }) : undefined,
							{ preventDefault: true },
						)
						.children(
							h.div.attrs(sx(styles.canvas)).children(
								h.div.attrs({ role: "row", "aria-rowindex": "1", ...sx(styles.head) }).children(
									h.div.attrs({ role: "columnheader", ...sx(styles.corner) }).children(props.label),
									h.div
										.attrs({ role: "columnheader", "aria-label": `${fmt(first)} to ${fmt(last)}`, ...sx(styles.axis) })
										.onMount(Place({ left: 0, width }))
										.children(
											...ticks.map((t, i) =>
												h.span
													.key(String(t.day))
													.attrs({ "aria-hidden": "true", ...sx(styles.tick, t.strong && styles.tickStrong) })
													.onMount(Place({ left: x(t.day), width: tickWidth(i) }))
													.children(t.label),
											),
											...(props.milestones ?? [])
												.filter((m) => validDay(m.date) && dayOf(m.date) >= first && dayOf(m.date) <= last)
												.map((m) =>
													h.span
														.key(m.id)
														.attrs({ title: `${m.label}, ${formatDate(m.date, props.locale)}`, ...sx(styles.milestone) })
														.onMount(Place({ left: x(dayOf(m.date)) + dayWidth / 2, width: 1 }))
														.children(h.span.attrs(sx(styles.milestoneLabel)).children(`◆ ${m.label}`)),
												),
										),
								),
								h.div.attrs(sx(styles.body)).children(
									today !== null &&
										today >= first &&
										today <= last &&
										h.div
											.attrs({ "aria-hidden": "true", title: "Today", ...sx(styles.today) })
											.onMount(Place({ left: TITLES + x(today) + dayWidth / 2, width: 2 })),
									// drawn for every row, not only the rendered ones: a line's ends may be off screen
									lines.length > 0 &&
										h.svg
											.attrs({
												"aria-hidden": "true",
												width: String(width),
												height: String(props.items.length * ROW),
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
									virtualList
										.list(h.div)
										.attrs({ role: "rowgroup" })
										.children(
											...virtualList.items.map((index) => {
												const item = props.items[index]!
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

const KEYS = new Set(["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "Enter"])
