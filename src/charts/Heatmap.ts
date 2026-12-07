import { Mount, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { sx } from "../Sx.ts"
import { color, corner, font, space } from "../tokens.stylex.ts"
import { chart } from "./chart.stylex.ts"
import { ChartDay, ChartFormat, ChartStatus } from "./Data.ts"
import { formatTime, formatValue } from "./Format.ts"
import { Announce, ChartState, DataTable, fallbackWidth, frameStyles, MeasureBox, navigationKeys, type TableData, Tooltip } from "./Frame.ts"
import { labels, localeOf, localeSource } from "../Locale.ts"
import { heatmapLabels } from "../locale/en/heatmap.ts"
import { EnterNew } from "../Motion.ts"

const { t } = labels(heatmapLabels)

// Activity Heatmap: a year of daily activity as a calendar: a column per week, a row per weekday, each day
// shaded by how much happened. Darker is more, in one hue, with a Less–More key. On a narrow screen
// it shows the latest weeks that fit, and says which; the table has every day.
//
//   Heatmap(h, { props: { label: "Deploys", days, noun: { one: "deploy", other: "deploys" } }, onEmit: { … } })

export const HeatmapProps = Schema.Struct({
	label: Schema.String,
	days: Schema.Array(ChartDay),
	/** the last day shown, "2026-11-30"; the latest day in `days` by default */
	end: Schema.optional(Schema.String),
	/** how many weeks back; 53 by default, a year */
	weeks: Schema.optional(Schema.Number),
	/** what a value counts: { one: "deploy", other: "deploys" } */
	noun: Schema.optional(Schema.Struct({ one: Schema.String, other: Schema.String })),
	format: Schema.optional(ChartFormat),
	tableToggle: Schema.optional(Schema.Boolean),
	status: Schema.optional(ChartStatus),
	error: Schema.optional(Schema.String),
	locale: Schema.optional(Schema.String),
})
export type HeatmapProps = typeof HeatmapProps.Type

const HeatmapMessage = UiSchema.TaggedEnum({
	ResizedGrid: { width: Schema.Number },
	HoveredDay: { date: Schema.String, x: Schema.Number, y: Schema.Number },
	LeftGrid: {},
	BlurredGrid: {},
	PressedKey: { key: Schema.String },
	ClickedDay: { date: Schema.String },
	ClickedTableToggle: {},
	ClickedRetry: {},
})

export const HeatmapEvents = UiSchema.TaggedEnum({
	Highlighted: { date: Schema.NullOr(Schema.String) },
	RequestedSelect: { date: Schema.String },
	RequestedRetry: {},
})
export type HeatmapEvents = typeof HeatmapEvents.Type

const HeatmapModel = Schema.Struct({
	width: Schema.Number,
	/** the day being read, "2026-11-30": a date, so a resize that shows fewer weeks keeps it */
	active: Schema.NullOr(Schema.String),
	keyboard: Schema.Boolean,
	/** where the pointer last was, "x,y", to tell a real move from one the page reports again */
	pointer: Schema.String,
	table: Schema.Boolean,
})

const day = 86_400_000
const isoOf = (ms: number) => new Date(ms).toISOString().slice(0, 10)
const msOf = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`)

const gap = 3
const labelWidth = 30
const top = 18

interface Grid {
	readonly first: number
	readonly count: number
	readonly weeks: number
	readonly shownWeeks: number
	readonly cell: number
	readonly values: ReadonlyMap<string, number>
	readonly thresholds: ReadonlyArray<number>
	readonly total: number
	readonly width: number
	readonly height: number
}

/** The four steps between none and the most, from the spread of the days that had any. */
export const heatLevels = (values: ReadonlyArray<number>): ReadonlyArray<number> => {
	const nonzero = values.filter((v) => v > 0).sort((a, b) => a - b)
	if (nonzero.length === 0) return [1, 2, 3]
	const at = (q: number) => nonzero[Math.min(nonzero.length - 1, Math.floor(q * nonzero.length))] ?? 0
	return [at(0.25), at(0.5), at(0.75)]
}

/** 0 for none, then 1–4 by the steps. */
export const levelOf = (value: number, thresholds: ReadonlyArray<number>) =>
	value <= 0 ? 0 : value <= (thresholds[0] ?? 0) ? 1 : value <= (thresholds[1] ?? 0) ? 2 : value <= (thresholds[2] ?? 0) ? 3 : 4

const gridOf = (props: HeatmapProps, width: number): Grid => {
	const values = new Map(props.days.map((d) => [d.date.slice(0, 10), d.value]))
	const latest = props.end ?? [...values.keys()].sort().at(-1) ?? "2026-01-01"
	const end = msOf(latest)
	const weeks = Math.max(1, props.weeks ?? 53)
	// weeks start on Monday; the grid ends with the week holding the last day
	const endMonday = end - ((new Date(end).getUTCDay() + 6) % 7) * day
	const room = Math.max(0, width - labelWidth)
	const fits = Math.max(4, Math.floor(room / (9 + gap)))
	const shownWeeks = Math.min(weeks, fits)
	const cell = Math.max(9, Math.min(15, Math.floor(room / shownWeeks) - gap))
	const first = endMonday - (shownWeeks - 1) * 7 * day
	const count = Math.round((end - first) / day) + 1
	let total = 0
	const shown: Array<number> = []
	for (let i = 0; i < count; i++) {
		const v = values.get(isoOf(first + i * day)) ?? 0
		shown.push(v)
		total += v
	}
	return { first, count, weeks, shownWeeks, cell, values, thresholds: heatLevels(shown), total, width: labelWidth + shownWeeks * (cell + gap), height: top + 7 * (cell + gap) }
}

const styles = stylex.create({
	scroller: { minWidth: 0, inlineSize: "100%" },
	grid: { position: "relative", inlineSize: "fit-content", maxInlineSize: "100%", outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` }, outlineOffset: 4, borderRadius: `calc(${corner.tag} - 2px)`, touchAction: "manipulation" },
	svg: { display: "block", overflow: "visible" },
	cell: { shapeRendering: "geometricPrecision", cursor: "default" },
	l0: { fill: chart.q0 },
	l1: { fill: chart.q1 },
	l2: { fill: chart.q2 },
	l3: { fill: chart.q3 },
	l4: { fill: chart.q4 },
	active: { stroke: color.fg, strokeWidth: 1.5 },
	foot: { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: space.md, fontSize: font.xs, color: color.muted },
	key: { display: "inline-flex", alignItems: "center", gap: 3 },
	keyCell: { inlineSize: 10, blockSize: 10, borderRadius: `calc(${corner.tag} - 4px)` },
	k0: { backgroundColor: chart.q0 },
	k1: { backgroundColor: chart.q1 },
	k2: { backgroundColor: chart.q2 },
	k3: { backgroundColor: chart.q3 },
	k4: { backgroundColor: chart.q4 },
	keyText: { marginInline: space.xs },
})

const levelStyles = [styles.l0, styles.l1, styles.l2, styles.l3, styles.l4] as const
const keyStyles = [styles.k0, styles.k1, styles.k2, styles.k3, styles.k4] as const

/** The day's place in the grid, or null when it isn't shown. */
const indexOf = (grid: Grid, date: string | null) => {
	if (date === null) return null
	const i = Math.round((msOf(date) - grid.first) / day)
	return i >= 0 && i < grid.count ? i : null
}

const position = (grid: Grid, index: number) => {
	const weekday = (new Date(grid.first + index * day).getUTCDay() + 6) % 7
	const week = Math.floor(index / 7)
	return { x: labelWidth + week * (grid.cell + gap), y: top + weekday * (grid.cell + gap) }
}

export const Heatmap = Html.component({
	name: "Heatmap",
	props: HeatmapProps,
	model: HeatmapModel,
	message: HeatmapMessage,
	events: HeatmapEvents,
	reads: { locale: localeSource },
	restore: (model) => ({ ...model, width: 0, active: null, keyboard: false }),
}).make({
	init: () => ({ width: 0, active: null, keyboard: false, pointer: "", table: false }),
	update: {
		ResizedGrid: ($, { width }) => $.evolve({ width }),
		HoveredDay: ($, { date, x, y }) => {
			// a resting pointer reported again as the page changes under it is not a new hover
			if ($.model.keyboard && $.model.pointer === `${x},${y}`) return $.model
			if ($.model.active === date) return $.model
			return $.evolve({ active: date, keyboard: false, pointer: `${x},${y}` }).emit(HeatmapEvents.Highlighted({ date }))
		},
		LeftGrid: ($) => ($.model.active === null || $.model.keyboard ? $.model : $.evolve({ active: null }).emit(HeatmapEvents.Highlighted({ date: null }))),
		BlurredGrid: ($) => ($.model.active === null ? $.model : $.evolve({ active: null, keyboard: false }).emit(HeatmapEvents.Highlighted({ date: null }))),
		PressedKey: ($, { key }) => {
			const grid = gridOf($.props, $.model.width || fallbackWidth)
			const at = indexOf(grid, $.model.active)
			if (key === "Escape") return $.model.active === null ? $.model : $.evolve({ active: null, keyboard: false }).emit(HeatmapEvents.Highlighted({ date: null }))
			if (key === "Enter" || key === " ") return $.model.active === null ? $.model : $.emit(HeatmapEvents.RequestedSelect({ date: $.model.active }))
			const last = grid.count - 1
			const from = at ?? last
			// physical arrows: weeks run left to right along the chart's time axis in every direction
			const next = key === "ArrowRight" ? from + 7
				: key === "ArrowLeft" ? from - 7
				: key === "ArrowDown" ? from + 1
				: key === "ArrowUp" ? from - 1
				: key === "Home" ? 0
				: key === "End" ? last
				: key === "PageUp" ? from - 28
				: key === "PageDown" ? from + 28
				: undefined
			if (next === undefined) return $.model
			const clamped = at === null ? last : Math.max(0, Math.min(last, next))
			const date = isoOf(grid.first + clamped * day)
			return $.evolve({ active: date, keyboard: true }).emit(HeatmapEvents.Highlighted({ date }))
		},
		ClickedDay: ($, { date }) => $.emit(HeatmapEvents.RequestedSelect({ date })),
		ClickedTableToggle: ($) => $.evolve({ table: (t) => !t, active: null }),
		ClickedRetry: ($) => $.emit(HeatmapEvents.RequestedRetry()),
	},
	view: (h, model) => {
		const props = h.props
		const locale = localeOf(h, props.locale)
		const width = model.width || fallbackWidth
		const grid = gridOf(props, width)
		const status = props.status ?? "ready"
		const noun = (v: number) => (props.noun === undefined ? "" : ` ${new Intl.PluralRules(locale).select(v) === "one" ? props.noun.one : props.noun.other}`)
		const read = (v: number) => `${formatValue(v, props.format, locale)}${noun(v)}`
		const state = ChartState(h, { status, height: grid.height, empty: false, emptyText: "", error: props.error, retry: HeatmapMessage.ClickedRetry() })
		const toggle = props.tableToggle !== false && state === undefined && h.button
			.attrs({ type: "button", "aria-pressed": `${model.table}`, ...sx(frameStyles.tableToggle) })
			.on("click", HeatmapMessage.ClickedTableToggle())
			.children(model.table ? t(h, "heatmap.viewAsChart") : t(h, "heatmap.viewAsTable"))
		const range = `${formatTime(grid.first, "day", locale)} – ${formatTime(grid.first + (grid.count - 1) * day, "day", locale)}`
		const table: TableData = {
			caption: `${props.label}, ${range}.`,
			columns: ["Day", props.noun === undefined ? "Value" : props.noun.other.replace(/^./u, (c) => c.toUpperCase())],
			rows: Array.from({ length: grid.count }, (_, i) => {
				const iso = isoOf(grid.first + i * day)
				return { key: iso, head: formatTime(grid.first + i * day, "day", locale), cells: [formatValue(grid.values.get(iso) ?? 0, props.format, locale)] }
			}),
		}
		const measure = h.div.attrs(sx(styles.scroller)).onMount(MeasureBox({}).pipe(Mount.map((w) => HeatmapMessage.ResizedGrid({ width: w }))))
		if (state !== undefined) return h.figure.attrs({ "aria-label": props.label, ...sx(frameStyles.root) }).children(measure.children(state))
		if (model.table) return h.figure.attrs({ "aria-label": props.label, ...sx(frameStyles.root) }).children(h.div.attrs(sx(frameStyles.top)).children(h.span, toggle), measure.children(DataTable(h, table, true)))

		const months: Array<{ x: number; label: string }> = []
		let lastMonth = -1
		let lastX = -100
		for (let w = 0; w < grid.shownWeeks; w++) {
			const monday = new Date(grid.first + w * 7 * day)
			const month = monday.getUTCMonth()
			const x = labelWidth + w * (grid.cell + gap)
			if (month !== lastMonth && monday.getUTCDate() <= 7 && x - lastX >= 3 * (grid.cell + gap)) {
				months.push({ x, label: new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" }).format(monday) })
				lastX = x
			}
			lastMonth = month
		}
		const activeIndex = indexOf(grid, model.active)
		const cells = Array.from({ length: grid.count }, (_, i) => {
			const { x, y } = position(grid, i)
			const iso = isoOf(grid.first + i * day)
			const value = grid.values.get(iso) ?? 0
			const level = levelOf(value, grid.thresholds)
			return h.rect.key(String(i))
				.attrs({ x: String(x), y: String(y), width: String(grid.cell), height: String(grid.cell), rx: "2", ...sx(styles.cell, levelStyles[level], activeIndex === i && styles.active) })
				.on("pointermove", ({ x, y }) => HeatmapMessage.HoveredDay({ date: iso, x, y }))
				.on("pointerdown", ({ x, y }) => HeatmapMessage.HoveredDay({ date: iso, x, y }))
				.on("click", HeatmapMessage.ClickedDay({ date: iso }))
		})
		const active = activeIndex
		const reading = active === null ? undefined : { date: formatTime(grid.first + active * day, "day", locale), value: read(grid.values.get(isoOf(grid.first + active * day)) ?? 0) }
		const tip = reading !== undefined && active !== null && (() => {
			const { x, y } = position(grid, active)
			return Tooltip(h, { x: x + grid.cell / 2, y: Math.max(0, y - 52), width: grid.width, title: reading.date, rows: [{ id: "v", label: "", value: reading.value, color: 1, index: 0, shape: "box" }] })
		})()
		const weekdays = [0, 2, 4].map((row) => {
			const label = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2026, 10, 30 + row)))
			return h.svgText.key(`d${row}`).attrs({ x: "0", y: String(top + row * (grid.cell + gap) + grid.cell - 2), ...sx(frameStyles.tick) }).children(label)
		})
		return h.figure.attrs({ "aria-label": props.label, "aria-busy": `${status === "refreshing"}`, ...sx(frameStyles.root) }).children(
			h.div.attrs(sx(frameStyles.top)).children(h.span, toggle),
			measure.children(
				h.div
					.attrs({
						tabindex: "0",
						role: "application",
						"aria-roledescription": t(h, "heatmap.calendarHeatmap"),
						"aria-label": t(h, "heatmap.labelRangeUseThe", { label: props.label, range }),
						...sx(styles.grid, status === "refreshing" && frameStyles.busy),
					})
					.on("keydown", ({ key }) => (navigationKeys.has(key) || key === "Enter" || key === " " || (key === "Escape" && active !== null) ? HeatmapMessage.PressedKey({ key }) : undefined), { preventDefault: true })
					.on("pointerleave", HeatmapMessage.LeftGrid())
					.on("blur", HeatmapMessage.BlurredGrid())
					.children(
<<<<<<< HEAD
						h.svg.attrs({ direction: "ltr", width: String(grid.width), height: String(grid.height), viewBox: `0 0 ${grid.width} ${grid.height}`, "aria-hidden": "true", ...sx(styles.svg, frameStyles.enterFade) }).children(
=======
						h.svg.attrs({ width: String(grid.width), height: String(grid.height), viewBox: `0 0 ${grid.width} ${grid.height}`, "aria-hidden": "true", ...sx(styles.svg, frameStyles.enterFade) }).onMount(EnterNew({ key: "" })).children(
>>>>>>> 9b9abc83 (Lists and charts animate only what arrives after they're drawn)
							...months.map((m) => h.svgText.key(`m${m.x}`).attrs({ x: String(m.x), y: "11", ...sx(frameStyles.tick) }).children(m.label)),
							...weekdays,
							...cells,
						),
						tip,
					),
			),
			h.div.attrs(sx(styles.foot)).children(
				h.span.children(grid.shownWeeks < grid.weeks || grid.weeks !== 53 ? t(h, "heatmap.totalInLastWeeks", { total: read(grid.total), weeks: grid.shownWeeks < grid.weeks ? grid.shownWeeks : grid.weeks }) : t(h, "heatmap.totalInLastYear", { total: read(grid.total) })),
				h.span.attrs({ "aria-hidden": "true", ...sx(styles.key) }).children(
					h.span.attrs(sx(styles.keyText)).children(t(h, "heatmap.less")),
					...keyStyles.map((k, i) => h.span.key(String(i)).attrs(sx(styles.keyCell, k))),
					h.span.attrs(sx(styles.keyText)).children(t(h, "heatmap.more")),
				),
			),
			Announce(h, model.keyboard && reading !== undefined ? `${reading.date}: ${reading.value}.` : ""),
			DataTable(h, table, false),
		)
	},
})
