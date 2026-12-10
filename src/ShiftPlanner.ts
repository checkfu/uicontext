import { Component, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { direction, inlineKey } from "./Direction.ts"
import { formatCount, formatNumber } from "./domain/Format.ts"
import { Input } from "./FormControls.ts"
import { sx, visuallyHidden } from "./Sx.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { touchArea } from "./touch.stylex.ts"
import { labels, localeOf, localeSource } from "./Locale.ts"
import { shiftPlannerLabels } from "./locale/en/shiftPlanner.ts"

const { t } = labels(shiftPlannerLabels)

// ShiftPlanner: who works when, for a week: a café's rota, a support desk's cover, a clinic's
// nurses. People down the side, days across; each shift is a block in its cell with its hours.
// Press an empty cell to add the usual shift there, press a shift to change its times or remove
// it. The grid is one tab stop: arrows move between cells, Enter adds or opens, Delete removes,
// and Alt with an arrow moves a shift to the next day or person. Each person's week adds up at
// the row's start, marked past `maxHours`; each day's head counts who's on against `needs`; two
// shifts for one person that overlap are marked on both.
//
//   ShiftPlanner(h, { props: { label: "Week of 2 March", days, people, value: rota.shifts,
//     needs: { "2026-03-07": 4 } },
//     onEmit: { RequestedChange: ({ value }) => Msg.EditedRota({ shifts: value }) } })
//
// `shiftHours`, `weekHours` and `dayCover` do the same sums for payroll or a reminder.

export const Shift = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	person: Schema.String,
	/** "2026-03-02" */
	day: Schema.String,
	/** "09:00"; an end before the start runs past midnight. */
	start: Schema.String,
	end: Schema.String,
})
export type Shift = typeof Shift.Type

export const ShiftPerson = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	/** "Barista", "Shift lead" */
	role: Schema.optional(Schema.String),
})
export type ShiftPerson = typeof ShiftPerson.Type

const minutes = (hhmm: string) => {
	const [h, m] = hhmm.split(":").map(Number)
	return (h ?? 0) * 60 + (m ?? 0)
}

/** A shift's length in hours; an end at or before the start runs past midnight. */
export const shiftHours = (shift: Pick<Shift, "start" | "end">): number => {
	const span = minutes(shift.end) - minutes(shift.start)
	return (span <= 0 ? span + 24 * 60 : span) / 60
}

/** Each person's hours over the shifts, by person id. */
export const weekHours = (shifts: ReadonlyArray<Shift>): ReadonlyMap<string, number> => {
	const out = new Map<string, number>()
	for (const s of shifts) out.set(s.person, (out.get(s.person) ?? 0) + shiftHours(s))
	return out
}

/** How many people work on each day, by day. */
export const dayCover = (shifts: ReadonlyArray<Shift>): ReadonlyMap<string, number> => {
	const people = new Map<string, Set<string>>()
	for (const s of shifts) people.set(s.day, (people.get(s.day) ?? new Set()).add(s.person))
	return new Map([...people].map(([day, set]) => [day, set.size]))
}

/** Ids of shifts that overlap another of the same person's on the same day. */
export const clashes = (shifts: ReadonlyArray<Shift>): ReadonlySet<string> => {
	const out = new Set<string>()
	for (const a of shifts) {
		for (const b of shifts) {
			if (a.id >= b.id || a.person !== b.person || a.day !== b.day) continue
			const a0 = minutes(a.start)
			const b0 = minutes(b.start)
			if (a0 < b0 + shiftHours(b) * 60 && b0 < a0 + shiftHours(a) * 60) {
				out.add(a.id)
				out.add(b.id)
			}
		}
	}
	return out
}

export const ShiftPlannerProps = /* @__PURE__ */ Schema.Struct({
	/** The week, for the grid's name: "Week of 2 March". */
	label: Schema.String,
	/** The days across, in order: "2026-03-02". */
	days: Schema.Array(Schema.String),
	people: Schema.Array(ShiftPerson),
	/** The shifts; the app keeps them and hears each change. */
	value: Schema.Array(Shift),
	/** People needed on a day, by day; a day short is marked. */
	needs: Schema.optional(Schema.Record(Schema.String, Schema.Number)),
	/** Hours in a week past which a person is marked; 40 by default. */
	maxHours: Schema.optional(Schema.Number),
	/** The times a new shift gets. Without it, new shifts run from 09:00 to 17:00. */
	defaultShift: Schema.optional(Schema.Struct({ start: Schema.String, end: Schema.String })),
	/** Starts the ids inside it, unique on the page; "shifts" by default. */
	id: Schema.optional(Schema.String),
	/** For day names and numbers; the browser's by default. */
	locale: Schema.optional(Schema.String),
})
export type ShiftPlannerProps = typeof ShiftPlannerProps.Type

export const ShiftPlannerEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** A shift was added, changed, moved or removed: every shift. */
	RequestedChange: { value: Schema.Array(Shift) },
})

const Cell = /* @__PURE__ */ Schema.Struct({ person: Schema.Number, day: Schema.Number })

const ShiftPlannerMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	FocusedCell: { person: Schema.Number, day: Schema.Number },
	PressedKey: { key: Schema.String, alt: Schema.Boolean },
	ClickedCell: { person: Schema.Number, day: Schema.Number },
	ClickedShift: { id: Schema.String },
	ChangedStart: { value: Schema.String },
	ChangedEnd: { value: Schema.String },
	ClickedRemove: {},
	ClickedDone: {},
})

const CellRef = /* @__PURE__ */ Html.ref("ShiftPlanner.cell", "td")
const StartRef = /* @__PURE__ */ Html.ref("ShiftPlanner.start", "input")
const silent = () => Component.noop

/** The first `s<n>` id from `next` up that no shift uses, and the counter to start from after it. */
export const freshId = (shifts: ReadonlyArray<Shift>, next: number): { id: string; next: number } => {
	const taken = new Set(shifts.map((s) => s.id))
	let n = next
	while (taken.has(`s${n}`)) n++
	return { id: `s${n}`, next: n + 1 }
}

const newShift = (props: ShiftPlannerProps, id: string, person: number, day: number): Shift | null => {
	const p = props.people[person]
	const d = props.days[day]
	if (p === undefined || d === undefined) return null
	const times = props.defaultShift ?? { start: "09:00", end: "17:00" }
	return { id, person: p.id, day: d, start: times.start, end: times.end }
}

const cellId = (c: { readonly person: number; readonly day: number }) => `${c.person}:${c.day}`
const changed = (shifts: ReadonlyArray<Shift>) => ShiftPlannerEvents.RequestedChange({ value: shifts })

const blockIn = stylex.keyframes({ from: { opacity: 0, transform: `scale(${motion.pop})` } })

const values = stylex.create({ minWidth: (width: string) => ({ minInlineSize: width }) })

const styles = stylex.create({
	root: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: space.md, minInlineSize: 0 },
	frame: { overflowX: "auto", overscrollBehavior: "contain", borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel },
	table: { inlineSize: "100%", borderCollapse: "collapse", tableLayout: "fixed", fontSize: font.sm },
	corner: { inlineSize: "10rem", paddingBlock: space.sm, paddingInline: space.md, textAlign: "start", fontSize: font.xs, fontWeight: weight.medium, color: color.muted, backgroundColor: color.app, borderBlockEndWidth: stroke.hairline, borderBlockEndStyle: "solid", borderBlockEndColor: color.line },
	dayHead: { paddingBlock: space.sm, paddingInline: space.sm, textAlign: "start", fontWeight: weight.medium, backgroundColor: color.app, borderBlockEndWidth: stroke.hairline, borderBlockEndStyle: "solid", borderBlockEndColor: color.line, borderInlineStartWidth: stroke.hairline, borderInlineStartStyle: "solid", borderInlineStartColor: color.line },
	dayName: { display: "block", fontSize: font.sm, color: color.fg },
	cover: { display: "block", fontSize: font.xs, fontWeight: weight.regular, color: color.muted, fontVariantNumeric: "tabular-nums" },
	short: { color: color.danger, fontWeight: weight.semibold },
	personHead: { paddingBlock: space.sm, paddingInline: space.md, textAlign: "start", fontWeight: weight.regular, verticalAlign: "top", borderBlockStartWidth: stroke.hairline, borderBlockStartStyle: "solid", borderBlockStartColor: color.line },
	name: { display: "block", fontWeight: weight.medium, color: color.fg, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	meta: { display: "block", fontSize: font.xs, color: color.muted, fontVariantNumeric: "tabular-nums" },
	over: { color: color.danger, fontWeight: weight.semibold },
	cell: {
		position: "relative",
		blockSize: 64,
		padding: space.xs,
		verticalAlign: "top",
		cursor: "pointer",
		borderBlockStartWidth: stroke.hairline,
		borderBlockStartStyle: "solid",
		borderBlockStartColor: color.line,
		borderInlineStartWidth: stroke.hairline,
		borderInlineStartStyle: "solid",
		borderInlineStartColor: color.line,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	add: { display: "grid", placeItems: "center", blockSize: "100%", minBlockSize: 52, fontSize: font.lg, color: color.faint, opacity: { default: 0, ":is(td:hover *)": { default: 0, "@media (hover: hover) and (pointer: fine)": 1 }, ":is(td:focus-visible *)": 1 } },
	stack: { display: "grid", gap: space.xs },
	shift: {
		position: "relative",
		display: "grid",
		gap: 0,
		inlineSize: "100%",
		minBlockSize: { default: density.control, "@media (pointer: coarse)": 44 },
		paddingBlock: space.xs,
		paddingInline: space.sm,
		borderWidth: 0,
		borderInlineStartWidth: 3,
		borderInlineStartStyle: "solid",
		borderInlineStartColor: color.accent,
		borderRadius: corner.control,
		backgroundColor: { default: `color-mix(in srgb, ${color.accent} 10%, ${color.panel})`, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": `color-mix(in srgb, ${color.accent} 16%, ${color.panel})` } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.xs,
		textAlign: "start",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "background-color, transform",
		transitionDuration: motion.fast,
		animationName: { default: blockIn, "@media (prefers-reduced-motion: reduce)": "none" },
		animationDuration: motion.base,
		animationTimingFunction: motion.easeOut,
	},
	shiftOpen: { backgroundColor: `color-mix(in srgb, ${color.accent} 22%, ${color.panel})` },
	shiftClash: { borderInlineStartColor: color.danger, backgroundColor: `color-mix(in srgb, ${color.danger} 8%, ${color.panel})` },
	times: { whiteSpace: "nowrap", fontWeight: weight.semibold, fontVariantNumeric: "tabular-nums", direction: "ltr", unicodeBidi: "isolate", textAlign: "start" },
	length: { color: color.muted, fontVariantNumeric: "tabular-nums" },
	clashNote: { color: color.danger, fontWeight: weight.medium },
	editor: {
		display: "flex",
		flexWrap: "wrap",
		alignItems: "end",
		gap: space.md,
		padding: space.md,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.raised,
	},
	editorTitle: { flexBasis: "100%", margin: 0, fontSize: font.sm, fontWeight: weight.semibold },
	field: { display: "grid", gap: space.xs, fontSize: font.xs, fontWeight: weight.medium, color: color.muted },
	timeInput: { inlineSize: "8rem", fontVariantNumeric: "tabular-nums" },
	editorHours: { alignSelf: "center", fontSize: font.sm, color: color.muted, fontVariantNumeric: "tabular-nums" },
	spacer: { flexGrow: 1 },
	button: {
		position: "relative",
		minBlockSize: density.control,
		paddingInline: space.md,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.control,
		backgroundColor: { default: color.panel, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: weight.medium,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "background-color, transform",
		transitionDuration: motion.fast,
		"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
	},
	danger: { color: color.danger },
	primary: { borderColor: "transparent", backgroundColor: color.accent, color: color.accentFg },
	hint: { margin: 0, fontSize: font.xs, color: color.muted },
})

const dayParts = (iso: string, locale: string | undefined) => {
	const [y, m, d] = iso.split("-").map(Number)
	const date = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1))
	return {
		short: new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", timeZone: "UTC" }).format(date),
		long: new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(date),
	}
}

const hoursText = (n: number, locale: string | undefined) => `${formatNumber(n, locale, { maximumFractionDigits: 2 })}h`
const spokenHours = (n: number, locale: string | undefined) => formatCount(Math.round(n * 100) / 100, "hour", undefined, locale)

/** A week's shifts on a grid of people by days, with hours, cover and clashes counted. */
export const ShiftPlanner = /* @__PURE__ */ Html.component({
	name: "ShiftPlanner",
	props: ShiftPlannerProps,
	model: Schema.Struct({ focus: Cell, open: Schema.NullOr(Schema.String), next: Schema.Number }),
	message: ShiftPlannerMessage,
	events: ShiftPlannerEvents,
	reads: { locale: localeSource, direction },
}).make({
	// the shifts are the app's: drawn from `value`, changed only by asking
	init: ({ props }) => ({ focus: { person: 0, day: 0 }, open: null, next: props.value.length + 1 }),
	update: {
		FocusedCell: ($, { person, day }) => $.evolve({ focus: { person, day } }),
		ClickedCell: ($, { person, day }) => {
			const fresh = freshId($.props.value, $.model.next)
			const shift = newShift($.props, fresh.id, person, day)
			if (shift === null) return $.model
			const shifts = [...$.props.value, shift]
			return $.evolve({ next: fresh.next, focus: { person, day }, open: shift.id }).emit(changed(shifts)).run(HtmlCommand.focus(StartRef, silent))
		},
		ClickedShift: ($, { id }) => {
			const s = $.props.value.find((x) => x.id === id)
			if (s === undefined) return $.model
			const focus = { person: $.props.people.findIndex((p) => p.id === s.person), day: $.props.days.indexOf(s.day) }
			return $.evolve({ open: id, focus }).run(HtmlCommand.focus(StartRef, silent))
		},
		PressedKey: ($, { key, alt }) => {
			const people = $.props.people.length
			const days = $.props.days.length
			const { person, day } = $.model.focus
			const k = inlineKey(key, $.reads.direction)
			const step = k === "ArrowRight" ? [0, 1] : k === "ArrowLeft" ? [0, -1] : k === "ArrowDown" ? [1, 0] : k === "ArrowUp" ? [-1, 0] : null
			const here = $.props.value.filter((s) => s.person === $.props.people[person]?.id && s.day === $.props.days[day])
			if (step !== null) {
				const to = { person: Math.min(people - 1, Math.max(0, person + step[0]!)), day: Math.min(days - 1, Math.max(0, day + step[1]!)) }
				if (alt) {
					// Alt moves the cell's last shift along with the focus
					const moving = here.at(-1)
					if (moving === undefined || (to.person === person && to.day === day)) return $.model
					const shifts = $.props.value.map((s) => (s.id === moving.id ? { ...s, person: $.props.people[to.person]!.id, day: $.props.days[to.day]! } : s))
					return $.evolve({ focus: to }).emit(changed(shifts)).run(HtmlCommand.focus(CellRef.at(cellId(to)), silent))
				}
				return $.evolve({ focus: to }).run(HtmlCommand.focus(CellRef.at(cellId(to)), silent))
			}
			if (k === "Home" || k === "End") {
				const to = { person, day: k === "Home" ? 0 : days - 1 }
				return $.evolve({ focus: to }).run(HtmlCommand.focus(CellRef.at(cellId(to)), silent))
			}
			if (k === "Enter" || k === " ") {
				const last = here.at(-1)
				if (last !== undefined) return $.evolve({ open: last.id }).run(HtmlCommand.focus(StartRef, silent))
				const fresh = freshId($.props.value, $.model.next)
				const shift = newShift($.props, fresh.id, person, day)
				if (shift === null) return $.model
				const shifts = [...$.props.value, shift]
				return $.evolve({ next: fresh.next, open: shift.id }).emit(changed(shifts)).run(HtmlCommand.focus(StartRef, silent))
			}
			if (k === "Delete" || k === "Backspace") {
				const last = here.at(-1)
				if (last === undefined) return $.model
				const shifts = $.props.value.filter((s) => s.id !== last.id)
				return $.evolve({ open: $.model.open === last.id ? null : $.model.open }).emit(changed(shifts))
			}
			return $.model
		},
		ChangedStart: ($, { value }) => {
			if ($.model.open === null || value === "") return $.model
			const shifts = $.props.value.map((s) => (s.id === $.model.open ? { ...s, start: value } : s))
			return $.emit(changed(shifts))
		},
		ChangedEnd: ($, { value }) => {
			if ($.model.open === null || value === "") return $.model
			const shifts = $.props.value.map((s) => (s.id === $.model.open ? { ...s, end: value } : s))
			return $.emit(changed(shifts))
		},
		ClickedRemove: ($) => {
			const shifts = $.props.value.filter((s) => s.id !== $.model.open)
			return $.evolve({ open: null }).emit(changed(shifts)).run(HtmlCommand.focus(CellRef.at(cellId($.model.focus)), silent))
		},
		ClickedDone: ($) => $.evolve({ open: null }).run(HtmlCommand.focus(CellRef.at(cellId($.model.focus)), silent)),
	},
	view: (h, model) => {
		const props = h.props
		const base = props.id ?? "shifts"
		const max = props.maxHours ?? 40
		const hours = weekHours(props.value)
		const cover = dayCover(props.value)
		const clash = clashes(props.value)
		const days = props.days.map((d) => ({ iso: d, ...dayParts(d, localeOf(h, props.locale)) }))
		const open = model.open === null ? undefined : props.value.find((s) => s.id === model.open)
		const openPerson = open === undefined ? undefined : props.people.find((p) => p.id === open.person)
		const openDay = open === undefined ? undefined : days.find((d) => d.iso === open.day)
		const keys = ({ key, alt }: { readonly key: string; readonly alt: boolean }) =>
			key.startsWith("Arrow") || key === "Home" || key === "End" || key === "Enter" || key === " " || key === "Delete" || key === "Backspace"
				? ShiftPlannerMessage.PressedKey({ key, alt })
				: undefined
		return h.div.attrs(sx(styles.root)).children(
			h.div.attrs(sx(styles.frame)).children(
				h.table.attrs({ role: "grid", "aria-labelledby": `${base}-caption`, // room for a shift's times on one line in every day: wider weeks scroll inside the frame
					...sx(styles.table, values.minWidth(`calc(10rem + ${days.length} * 6.5rem)`)) })
					.children(
					h.caption.attrs({ id: `${base}-caption`, ...sx(visuallyHidden) }).children(t(h, "shiftPlanner.labelShiftsByPerson", { label: props.label })),
					h.thead.children(h.tr.children(
						h.th.attrs({ scope: "col", ...sx(styles.corner) }).children(t(h, "shiftPlanner.person")),
						...days.map((d) => {
							const on = cover.get(d.iso) ?? 0
							const need = props.needs?.[d.iso]
							const short = need !== undefined && on < need
							return h.th.key(d.iso).attrs({ scope: "col", ...sx(styles.dayHead) }).children(
								h.span.attrs({ "aria-hidden": "true", ...sx(styles.dayName) }).children(d.short),
								h.span.attrs(sx(visuallyHidden)).children(d.long),
								h.span.attrs(sx(styles.cover, short && styles.short)).children(need === undefined ? t(h, "shiftPlanner.formatnumberOn", { formatNumber: formatNumber(on, localeOf(h, props.locale)) }) : t(h, "shiftPlanner.formatnumberOfFormatnumberValue", { formatNumber: formatNumber(on, localeOf(h, props.locale)), formatNumber2: formatNumber(need, localeOf(h, props.locale)), value: (short ? t(h, "shiftPlanner.short") : "") })),
							)
						}),
					)),
					h.tbody.children(
						props.people.map((p, pi) => {
							const total = hours.get(p.id) ?? 0
							return h.tr.key(p.id).children(
								h.th.attrs({ scope: "row", ...sx(styles.personHead) }).children(
									h.span.attrs(sx(styles.name)).children(p.name),
									h.span.attrs(sx(styles.meta, total > max && styles.over)).children(
										p.role === undefined ? "" : `${p.role} · `,
										h.span.attrs({ "aria-hidden": "true" }).children(hoursText(total, localeOf(h, props.locale))),
										h.span.attrs(sx(visuallyHidden)).children(t(h, "shiftPlanner.spokenhoursThisWeek", { spokenHours: spokenHours(total, localeOf(h, props.locale)) })),
										total > max ? t(h, "shiftPlanner.overFormatnumber", { formatNumber: formatNumber(max, localeOf(h, props.locale)) }) : "",
									),
								),
								...days.map((d, di) => {
									const here = props.value.filter((s) => s.person === p.id && s.day === d.iso)
									const focused = model.focus.person === pi && model.focus.day === di
									return h.td
										.key(d.iso)
										.ref(CellRef.at(`${pi}:${di}`))
										.attrs({
											role: "gridcell",
											tabindex: focused ? "0" : "-1",
											"aria-label": here.length === 0 ? t(h, "shiftPlanner.nameLongNoShift", { name: p.name, long: d.long }) : undefined,
											...sx(styles.cell),
										})
										.on("focus", ShiftPlannerMessage.FocusedCell({ person: pi, day: di }))
										.on("keydown", keys, { preventDefault: true })
										.on("click", here.length === 0 ? ShiftPlannerMessage.ClickedCell({ person: pi, day: di }) : ShiftPlannerMessage.FocusedCell({ person: pi, day: di }))
										.children(
											here.length === 0
												? h.span.attrs({ "aria-hidden": "true", ...sx(styles.add) }).children("+")
												: h.div.attrs(sx(styles.stack)).children(
													h.span.attrs(sx(visuallyHidden)).children(`${p.name}, ${d.long}: `),
													...here.map((s) =>
														h.button
															.key(s.id)
															.attrs({
																type: "button",
																tabindex: "-1",
																"aria-expanded": model.open === s.id ? "true" : "false",
																"aria-controls": model.open === s.id ? `${base}-editor` : undefined,
																...sx(styles.shift, model.open === s.id && styles.shiftOpen, clash.has(s.id) && styles.shiftClash),
															})
															.on("click", ShiftPlannerMessage.ClickedShift({ id: s.id }))
															.children(
																h.span.attrs(sx(styles.times)).children(`${s.start}–${s.end}`),
																h.span.attrs({ "aria-hidden": "true", ...sx(clash.has(s.id) ? styles.clashNote : styles.length) }).children(clash.has(s.id) ? t(h, "shiftPlanner.overlaps") : hoursText(shiftHours(s), localeOf(h, props.locale))),
																h.span.attrs(sx(visuallyHidden)).children(`, ${spokenHours(shiftHours(s), localeOf(h, props.locale))}${(clash.has(s.id) ? t(h, "shiftPlanner.overlapsAnotherShift") : "")}`),
															)),
												),
										)
								}),
							)
						}),
					),
				),
			),
			open === undefined
				? h.p.attrs(sx(styles.hint)).children(t(h, "shiftPlanner.arrowsMoveBetweenCells"))
				: h.div.attrs({ id: `${base}-editor`, role: "group", "aria-labelledby": `${base}-editor-title`, ...sx(styles.editor) }).children(
					h.p.attrs({ id: `${base}-editor-title`, ...sx(styles.editorTitle) }).children(`${openPerson?.name ?? ""}, ${openDay?.long ?? open.day}`),
					h.label.attrs(sx(styles.field)).children(
						t(h, "shiftPlanner.starts"),
						Input(h, { size: "sm", style: styles.timeInput })
							.ref(StartRef)
							.attrs({ type: "time", step: "900" })
							.value(open.start)
							.on("change", ({ value }) => ShiftPlannerMessage.ChangedStart({ value })),
					),
					h.label.attrs(sx(styles.field)).children(
						t(h, "shiftPlanner.ends"),
						Input(h, { size: "sm", style: styles.timeInput })
							.attrs({ type: "time", step: "900" })
							.value(open.end)
							.on("change", ({ value }) => ShiftPlannerMessage.ChangedEnd({ value })),
					),
					h.span.attrs({ "aria-live": "polite", ...sx(styles.editorHours) }).children(spokenHours(shiftHours(open), localeOf(h, props.locale))),
					h.span.attrs(sx(styles.spacer)),
					h.button.attrs({ type: "button", ...sx(styles.button, styles.danger) }).on("click", ShiftPlannerMessage.ClickedRemove()).children(t(h, "shiftPlanner.removeShift")),
					h.button.attrs({ type: "button", ...sx(styles.button, styles.primary) }).on("click", ShiftPlannerMessage.ClickedDone()).children(t(h, "shiftPlanner.done")),
				),
		)
	},
})
