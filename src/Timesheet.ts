import { Component, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { formatNumber } from "./domain/Format.ts"
import { Input, Select } from "./FormControls.ts"
import { sx } from "./Sx.ts"
import { tint } from "./tints.stylex.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { touchArea } from "./touch.stylex.ts"
import { labels, localeOf, localeSource } from "./Locale.ts"
import { timesheetLabels } from "./locale/en/timesheet.ts"

const { t } = labels(timesheetLabels)

// Timesheet: a week of hours by project, the way people fill them in on a Friday. A row per project
// with a field per day; type "1.5", "1:30", "90m" or "1h 30m" and it reads them all. Totals run
// down each day and across each row, and the week counts toward a target, with billable hours
// beside it. Up, Down and Enter move between rows, like a sheet; Escape puts a field back. Add a
// project from the list, copy last week's projects, then Submit week, which asks the app. Once
// submitted or approved, `readOnly` shows the same week without fields.
//
//   Timesheet(h, { props: { label: "Week of 2 March", days, projects, value: entries, target: 40 },
//     onEmit: { RequestedChange: ({ value }) => Msg.Edited({ entries: value }),
//       RequestedSubmit: ({ value }) => Msg.Submit({ entries: value }) } })
//
// `parseHours`, `formatHours` and `weekTotals` work alone, on a server too.

export const TimeProject = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	/** Shown under the name: a client, or a task. */
	detail: Schema.optional(Schema.String),
	/** Counts toward billable hours. */
	billable: Schema.optional(Schema.Boolean),
})
export type TimeProject = typeof TimeProject.Type

export const TimeRow = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	project: Schema.String,
	/** Hours for each day, in the order of `days`. */
	hours: Schema.Array(Schema.Number),
})
export type TimeRow = typeof TimeRow.Type

/** Hours from what people type: "1.5", "1,5", "1:30", "90m", "2h", "1h 30m". Empty is 0; null when it can't be read. */
export const parseHours = (text: string): number | null => {
	const t = text.trim().toLowerCase().replace(",", ".")
	if (t === "") return 0
	let m = /^(\d{1,2}):([0-5]\d)$/.exec(t)
	if (m !== null) return Number(m[1]) + Number(m[2]) / 60
	m = /^(?:(\d+(?:\.\d+)?)\s*h)?\s*(?:(\d+)\s*m(?:in)?)?$/.exec(t)
	if (m !== null && (m[1] !== undefined || m[2] !== undefined)) return Number(m[1] ?? 0) + Number(m[2] ?? 0) / 60
	m = /^\d+(?:\.\d+)?$/.exec(t)
	return m === null ? null : Number(t)
}

/** "7:30" or "7.5"; nothing for 0, so an empty week stays quiet. */
export const formatHours = (hours: number, style: "clock" | "decimal" = "clock", locale?: string): string => {
	if (hours === 0) return ""
	if (style === "decimal") return formatNumber(hours, locale, { maximumFractionDigits: 2 })
	const minutes = Math.round(hours * 60)
	return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`
}

/** Each day's hours, the week's, and the billable part. */
export const weekTotals = (rows: ReadonlyArray<TimeRow>, projects: ReadonlyArray<TimeProject>, days: number) => {
	const billable = new Set(projects.filter((p) => p.billable === true).map((p) => p.id))
	const byDay = Array.from({ length: days }, (_, d) => rows.reduce((n, r) => n + (r.hours[d] ?? 0), 0))
	const week = byDay.reduce((a, b) => a + b, 0)
	const billed = rows.filter((r) => billable.has(r.project)).reduce((n, r) => n + r.hours.reduce((a, b) => a + b, 0), 0)
	return { byDay, week, billable: billed }
}

export const TimesheetProps = /* @__PURE__ */ Schema.Struct({
	/** The week: "Week of 2 March". */
	label: Schema.String,
	/** The days, "2026-03-02", usually seven. */
	days: Schema.Array(Schema.String),
	/** Projects people can log time to. */
	projects: Schema.Array(TimeProject),
	/** The rows; the app keeps them and hears each change. */
	value: Schema.Array(TimeRow),
	/** Last week's rows, for Copy last week. */
	previous: Schema.optional(Schema.Array(TimeRow)),
	/** Hours the week should come to, such as 40. */
	target: Schema.optional(Schema.Number),
	/** How hours read: "clock" (7:30) or "decimal" (7.5); "clock" by default. */
	format: Schema.optional(Schema.Literals(["clock", "decimal"])),
	/** Submitted or approved: hours show, but can't change. */
	readOnly: Schema.optional(Schema.Boolean),
	/** Says why it's read-only, such as "Submitted on 6 March". */
	note: Schema.optional(Schema.String),
	/** Starts the ids inside it, unique on the page; "timesheet" by default. */
	id: Schema.optional(Schema.String),
	/** For days and numbers; the browser's by default. */
	locale: Schema.optional(Schema.String),
})
export type TimesheetProps = typeof TimesheetProps.Type

export const TimesheetEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** The rows changed. */
	RequestedChange: { value: Schema.Array(TimeRow) },
	/** Submit week was pressed. */
	RequestedSubmit: { value: Schema.Array(TimeRow), total: Schema.Number },
})

const TimesheetMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ChangedCell: { row: Schema.String, day: Schema.Number, text: Schema.String },
	BlurredCell: { row: Schema.String, day: Schema.Number },
	PressedCellKey: { row: Schema.String, day: Schema.Number, key: Schema.String },
	PickedProject: { project: Schema.String },
	ClickedRemoveRow: { row: Schema.String },
	ClickedCopyPrevious: {},
	ClickedSubmit: {},
})

const Cell = /* @__PURE__ */ Html.ref("Timesheet.cell", "input")
const silent = () => Component.noop
const cellKey = (row: string, day: number) => `${row}|${day}`

const styles = stylex.create({
	root: { display: "grid", gap: space.md, minInlineSize: 0 },
	head: { display: "flex", flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between", gap: space.sm },
	title: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg },
	note: { margin: 0, fontSize: font.xs, color: color.muted },
	scroll: {
		overflowX: "auto",
		overscrollBehavior: "contain",
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.panel,
	},
	table: { inlineSize: "100%", minInlineSize: "40rem", borderCollapse: "collapse", fontSize: font.sm, fontVariantNumeric: "tabular-nums" },
	th: {
		paddingBlock: space.sm,
		paddingInline: space.sm,
		borderBlockEndWidth: stroke.hairline,
		borderBlockEndStyle: "solid",
		borderBlockEndColor: color.line,
		backgroundColor: color.app,
		fontSize: font.xs,
		fontWeight: weight.medium,
		color: color.muted,
		textAlign: "center",
		whiteSpace: "nowrap",
	},
	thStart: { textAlign: "start", inlineSize: "26%", minInlineSize: "10rem" },
	rowHead: { textAlign: "start" },
	thEnd: { textAlign: "end" },
	weekend: { backgroundColor: `color-mix(in srgb, ${color.muted} 5%, transparent)` },
	dayName: { display: "block", color: color.fg, fontWeight: weight.semibold },
	td: {
		paddingBlock: space.xs,
		paddingInline: space.xs,
		borderBlockEndWidth: stroke.hairline,
		borderBlockEndStyle: "solid",
		borderBlockEndColor: color.line,
		textAlign: "center",
	},
	project: { display: "flex", alignItems: "center", gap: space.sm, paddingInlineStart: space.sm, minInlineSize: 0 },
	projectText: { display: "grid", minInlineSize: 0 },
	projectName: { color: color.fg, fontWeight: weight.medium, overflowWrap: "anywhere" },
	projectMeta: { display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: space.sm, rowGap: space.xxs, minInlineSize: 0 },
	projectDetail: { fontSize: font.xs, color: color.muted, fontWeight: weight.regular },
	billable: {
		flexShrink: 0,
		paddingInline: space.xs,
		borderRadius: `calc(${corner.tag} / 2)`,
		backgroundColor: tint.successWash,
		color: color.success,
		fontSize: font.xs,
		fontWeight: weight.medium,
	},
	cell: {
		inlineSize: "100%",
		// room for "12:00" at a phone's 16px too
		minInlineSize: "3.75rem",
		paddingInline: space.xs,
		textAlign: "center",
		fontVariantNumeric: "tabular-nums",
	},
	shown: { display: "block", minBlockSize: density.control, lineHeight: density.control, color: color.fg },
	total: { paddingInline: space.sm, textAlign: "end", fontWeight: weight.semibold, color: color.fg, whiteSpace: "nowrap" },
	over: { color: color.danger },
	remove: {
		position: "relative",
		display: "inline-grid",
		placeItems: "center",
		inlineSize: `calc(${density.control} - 4px)`,
		blockSize: `calc(${density.control} - 4px)`,
		marginInlineStart: "auto",
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.muted,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
	},
	foot: { backgroundColor: color.app, fontWeight: weight.semibold },
	footLabel: { paddingInline: space.md, textAlign: "start", fontSize: font.xs, fontWeight: weight.medium, color: color.muted },
	empty: { paddingBlock: space.xl, paddingInline: space.md, textAlign: "center", color: color.muted },
	bar: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm },
	add: { inlineSize: "auto", maxInlineSize: "16rem" },
	button: {
		position: "relative",
		minBlockSize: { default: density.control, "@media (pointer: coarse)": 44 },
		paddingInline: space.md,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.control,
		backgroundColor: { default: color.panel, ":hover:not(:disabled)": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.fg, ":disabled": color.faint },
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: weight.medium,
		cursor: { default: "pointer", ":disabled": "default" },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
		transform: { default: "none", ":active:not(:disabled)": `scale(${motion.press})` },
		transitionProperty: "transform, background-color",
		transitionDuration: motion.fast,
	},
	primary: {
		borderColor: "transparent",
		backgroundColor: { default: color.accent, ":disabled": color.raised },
		color: { default: color.accentFg, ":disabled": color.muted },
	},
	grow: { flexGrow: 1 },
	plain: { unicodeBidi: "plaintext" },
	progress: { display: "grid", gap: space.xs, minInlineSize: "12rem", fontSize: font.xs, color: color.muted },
	track: { blockSize: space.xs, borderRadius: corner.tag, backgroundColor: color.raised, overflow: "hidden" },
	fillBar: {
		blockSize: "100%",
		backgroundColor: color.fg,
		transformOrigin: { default: "left", ":dir(rtl)": "right" },
		transitionProperty: "transform",
		transitionDuration: motion.fast,
	},
	fill: (fraction: string) => ({ transform: `scaleX(${fraction})` }),
	fillOver: { backgroundColor: color.warning },
})

const dayNames = (day: string, locale: string | undefined) => {
	const t = Date.parse(`${day}T00:00:00Z`)
	if (Number.isNaN(t)) return { short: day, number: "", long: day, weekend: false }
	const at = new Date(t)
	return {
		short: new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" }).format(at),
		number: new Intl.DateTimeFormat(locale, { day: "numeric", timeZone: "UTC" }).format(at),
		long: new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(at),
		weekend: at.getUTCDay() === 0 || at.getUTCDay() === 6,
	}
}

const freshId = (rows: ReadonlyArray<TimeRow>, project: string) => {
	const taken = new Set(rows.map((r) => r.id))
	let n = 1
	while (taken.has(`${project}-${n}`)) n++
	return `${project}-${n}`
}

/** A week of hours by project and day, with totals, a target and Submit week. */
export const Timesheet = /* @__PURE__ */ Html.component({
	name: "Timesheet",
	props: TimesheetProps,
	// the rows are the app's: drawn from `value`, changed only by asking
	model: Schema.Struct({
		// what people typed: shown while it reads as the app's hours; invalid text stays here
		drafts: Schema.Record(Schema.String, Schema.String),
	}),
	message: TimesheetMessage,
	events: TimesheetEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({ drafts: {} }),
	update: {
		ChangedCell: ($, { row, day, text }) => {
			const drafts = { ...$.model.drafts, [cellKey(row, day)]: text }
			const hours = parseHours(text)
			if (hours === null || hours > 24) return $.evolve({ drafts })
			const rows = $.props.value.map((r) => (r.id !== row ? r : { ...r, hours: $.props.days.map((_, d) => (d === day ? hours : r.hours[d] ?? 0)) }))
			return $.evolve({ drafts }).emit(TimesheetEvents.RequestedChange({ value: rows }))
		},
		BlurredCell: ($, { row, day }) => {
			const key = cellKey(row, day)
			const text = $.model.drafts[key]
			if (text === undefined) return $.model
			const hours = parseHours(text)
			// text that can't be read stays, marked, until it's fixed or Escape puts it back
			if (hours === null || hours > 24) return $.model
			const { [key]: _, ...drafts } = $.model.drafts
			return $.evolve({ drafts })
		},
		PressedCellKey: ($, { row, day, key }) => {
			const at = $.props.value.findIndex((r) => r.id === row)
			if (key === "Escape") {
				const { [cellKey(row, day)]: _, ...drafts } = $.model.drafts
				return $.evolve({ drafts })
			}
			const to = key === "ArrowUp" ? at - 1 : key === "ArrowDown" || key === "Enter" ? at + 1 : -1
			const target = $.props.value[to]
			if (target === undefined) return $.model
			return $.evolve({}).run(HtmlCommand.focus(Cell.at(cellKey(target.id, day)), silent), HtmlCommand.select(Cell.at(cellKey(target.id, day)), silent))
		},
		PickedProject: ($, { project }) => {
			if (project === "" || $.props.readOnly === true) return $.model
			const id = freshId($.props.value, project)
			const rows = [...$.props.value, { id, project, hours: $.props.days.map(() => 0) }]
			return $.emit(TimesheetEvents.RequestedChange({ value: rows })).run(HtmlCommand.focus(Cell.at(cellKey(id, 0)), silent))
		},
		ClickedRemoveRow: ($, { row }) => {
			const rows = $.props.value.filter((r) => r.id !== row)
			const drafts = Object.fromEntries(Object.entries($.model.drafts).filter(([k]) => !k.startsWith(`${row}|`)))
			return $.evolve({ drafts }).emit(TimesheetEvents.RequestedChange({ value: rows }))
		},
		ClickedCopyPrevious: ($) => {
			const have = new Set($.props.value.map((r) => r.project))
			let rows = $.props.value
			for (const p of $.props.previous ?? []) {
				if (have.has(p.project)) continue
				have.add(p.project)
				rows = [...rows, { id: freshId(rows, p.project), project: p.project, hours: $.props.days.map(() => 0) }]
			}
			return rows === $.props.value ? $.model : $.emit(TimesheetEvents.RequestedChange({ value: rows }))
		},
		ClickedSubmit: ($) => {
			const total = weekTotals($.props.value, $.props.projects, $.props.days.length).week
			return total === 0 || $.props.readOnly === true || Object.keys($.model.drafts).some((k) => parseHours($.model.drafts[k]!) === null)
				? $.model
				: $.emit(TimesheetEvents.RequestedSubmit({ value: $.props.value, total }))
		},
	},
	view: (h, model) => {
		const props = h.props
		const base = props.id ?? "timesheet"
		const locale = localeOf(h, props.locale)
		const style = props.format ?? "clock"
		const readOnly = props.readOnly === true
		const days = props.days.map((d) => dayNames(d, locale))
		const projects = new Map(props.projects.map((p) => [p.id, p]))
		const totals = weekTotals(props.value, props.projects, props.days.length)
		const invalid = Object.entries(model.drafts).filter(([, t]) => {
			const n = parseHours(t)
			return n === null || n > 24
		}).length
		const hoursText = (n: number) => (n === 0 ? (style === "clock" ? "0:00" : "0") : formatHours(n, style, locale))
		const target = props.target
		const fraction = target === undefined || target <= 0 ? 0 : Math.min(1, totals.week / target)
		const used = new Set(props.value.map((r) => r.project))
		const copyable = (props.previous ?? []).some((r) => !used.has(r.project))
		const removeIcon = h.svg.attrs({ viewBox: "0 0 16 16", width: "14", height: "14", fill: "none", "aria-hidden": "true" }).children(
			h.path.attrs({ d: "M4 4l8 8M12 4l-8 8", stroke: "currentColor", "stroke-width": "1.4", "stroke-linecap": "round" }),
		)
		return h.section.attrs({ "aria-labelledby": `${base}-title`, ...sx(styles.root) }).children(
			h.div.attrs(sx(styles.head)).children(
				h.h3.attrs({ id: `${base}-title`, ...sx(styles.title) }).children(props.label),
				props.note === undefined ? null : h.p.attrs(sx(styles.note)).children(props.note),
			),
			h.div.attrs(sx(styles.scroll)).children(
				h.table.attrs({ "aria-labelledby": `${base}-title`, ...sx(styles.table) }).children(
					h.thead.children(
						h.tr.children(
							h.th.attrs({ scope: "col", ...sx(styles.th, styles.thStart) }).children(t(h, "timesheet.project")),
							days.map((d, i) =>
								h.th.key(`d${i}`).attrs({ scope: "col", abbr: d.long, ...sx(styles.th, d.weekend && styles.weekend) }).children(
									h.span.attrs(sx(styles.dayName)).children(d.short),
									d.number,
								)),
							h.th.attrs({ scope: "col", ...sx(styles.th, styles.thEnd) }).children(t(h, "timesheet.total")),
						),
					),
					h.tbody.children(
						props.value.length === 0
							? h.tr.children(h.td.attrs({ colspan: String(props.days.length + 2), ...sx(styles.td, styles.empty) }).children(readOnly ? t(h, "timesheet.noHoursThisWeek") : t(h, "timesheet.noProjectsYetAdd")))
							: props.value.map((r) => {
								const p = projects.get(r.project)
								const name = p?.name ?? r.project
								const rowTotal = r.hours.reduce((a, b) => a + b, 0)
								return h.tr.key(r.id).children(
									h.th.attrs({ scope: "row", ...sx(styles.td, styles.rowHead) }).children(
										h.div.attrs(sx(styles.project)).children(
											h.span.attrs(sx(styles.projectText)).children(
												h.span.attrs(sx(styles.projectName)).children(name),
												p?.detail === undefined && p?.billable !== true
													? null
													: h.span.attrs(sx(styles.projectMeta)).children(
														p?.detail === undefined ? null : h.span.attrs(sx(styles.projectDetail)).children(p.detail),
														p?.billable === true ? h.span.attrs(sx(styles.billable)).children(t(h, "timesheet.billable")) : null,
													),
											),
											readOnly
												? null
												: h.button
													.attrs({ type: "button", "aria-label": t(h, "timesheet.removeName", { name }), title: t(h, "timesheet.remove"), ...sx(styles.remove) })
													.on("click", TimesheetMessage.ClickedRemoveRow({ row: r.id }))
													.children(removeIcon),
										),
									),
									days.map((d, i) => {
										const key = cellKey(r.id, i)
										const hours = r.hours[i] ?? 0
										const typed = model.drafts[key]
										const parsed = typed === undefined ? 0 : parseHours(typed)
										const bad = typed !== undefined && (parsed === null || parsed > 24)
										// typed text shows while it's unreadable or still reads as the app's hours
										const draft = bad || parsed === hours ? typed : undefined
										return h.td.key(`c${i}`).attrs(sx(styles.td, d.weekend && styles.weekend)).children(
											readOnly
												? h.span.attrs(sx(styles.shown)).children(formatHours(hours, style, locale))
												: Input(h, { size: "sm", style: styles.cell })
													.ref(Cell.at(key))
													.attrs({
														type: "text",
														inputmode: "decimal",
														autocomplete: "off",
														"aria-label": `${name}, ${d.long}`,
														"aria-invalid": bad ? "true" : undefined,
														"aria-describedby": bad ? `${base}-problem` : undefined,
														placeholder: "–",
													})
													.value(draft ?? formatHours(hours, style, locale))
													.on("input", ({ value }) => TimesheetMessage.ChangedCell({ row: r.id, day: i, text: value }))
													.on("blur", TimesheetMessage.BlurredCell({ row: r.id, day: i }))
													.on("keydown", ({ key: k }) => (k === "ArrowUp" || k === "ArrowDown" || k === "Enter" || k === "Escape" ? TimesheetMessage.PressedCellKey({ row: r.id, day: i, key: k }) : undefined), { preventDefault: true }),
										)
									}),
									h.td.attrs(sx(styles.td, styles.total)).children(hoursText(rowTotal)),
								)
							}),
					),
					h.tfoot.children(
						h.tr.attrs(sx(styles.foot)).children(
							h.th.attrs({ scope: "row", ...sx(styles.td, styles.footLabel) }).children(t(h, "timesheet.dayTotal")),
							totals.byDay.map((n, i) =>
								h.td.key(`t${i}`).attrs(sx(styles.td, days[i]!.weekend && styles.weekend, n > 24 && styles.over)).children(n === 0 ? "" : formatHours(n, style, locale))),
							h.td.attrs({ ...sx(styles.td, styles.total) }).children(
								hoursText(totals.week),
							),
						),
					),
				),
			),
			h.p.attrs({ id: `${base}-problem`, role: "status", ...sx(styles.note, invalid > 0 && styles.over) }).children(
				invalid > 0 ? t(h, "timesheet.someHoursCanT") : (readOnly ? "" : t(h, "timesheet.typeOrHM")),
			),
			h.div.attrs(sx(styles.bar)).children(
				readOnly
					? null
					: Select(h, { style: styles.add })
						.attrs({ "aria-label": t(h, "timesheet.addAProject") })
						.value("")
						.on("change", ({ value }) => TimesheetMessage.PickedProject({ project: value }))
						.children(
							h.option.attrs({ value: "" }).children(t(h, "timesheet.addAProject2")),
							props.projects.map((p) => h.option.key(p.id).attrs({ value: p.id }).children(p.detail === undefined ? p.name : `${p.name} · ${p.detail}`)),
						),
				readOnly || props.previous === undefined
					? null
					: h.button.attrs({ type: "button", ...sx(styles.button) }).disabled(!copyable).on("click", TimesheetMessage.ClickedCopyPrevious()).children(t(h, "timesheet.copyLastWeek")),
				h.span.attrs(sx(styles.grow)),
				h.div.attrs(sx(styles.progress)).children(
					h.span.attrs(sx(styles.plain)).children(
						target === undefined ? t(h, "timesheet.hourstextThisWeek", { hoursText: hoursText(totals.week) }) : t(h, "timesheet.hourstextOfHourstext", { hoursText: hoursText(totals.week), hoursText2: hoursText(target) }),
						totals.billable > 0 ? t(h, "timesheet.hourstextBillable", { hoursText: hoursText(totals.billable) }) : "",
					),
					target === undefined
						? null
						: h.div.attrs({ "aria-hidden": "true", ...sx(styles.track) }).children(h.div.attrs(sx(styles.fillBar, styles.fill(String(fraction)), totals.week > target && styles.fillOver))),
				),
				readOnly
					? null
					: h.button
						.attrs({ type: "button", ...sx(styles.button, styles.primary) })
						.disabled(totals.week === 0 || invalid > 0)
						.on("click", TimesheetMessage.ClickedSubmit())
						.children(t(h, "timesheet.submitWeek")),
			),
		)
	},
})
