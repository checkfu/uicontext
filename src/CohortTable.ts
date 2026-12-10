import { Component, UiSchema } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { direction, inlineKey } from "./Direction.ts"
import { formatCount, formatNumber, formatPercent } from "./domain/Format.ts"
import { sx } from "./Sx.ts"
import { tint } from "./tints.stylex.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { labels, localeOf, localeSource } from "./Locale.ts"
import { cohortTableLabels } from "./locale/en/cohortTable.ts"

const { t } = labels(cohortTableLabels)

// CohortTable: how many of each group came back: customers by the month they signed up, still
// paying a month, two, three on; users still active each week; revenue kept. A row per cohort, a
// column per period, each cell shaded by its share, so a good month reads as a darker row and a
// drop shows as a pale column. An average row weighs each cohort by its size. Show the share or
// the people. From the keyboard it's a grid: arrows, Home and End, Ctrl with Home and End; the
// line under it reads out the cell in full, and Enter asks the app to open it.
//
//   CohortTable(h, { props: { label: "Paying customers by signup month", cohorts, period: "Month" },
//     onEmit: { RequestedOpen: ({ cohort, period }) => Msg.Drill({ cohort, period }) } })
//
// `retention` and `averageRetention` work on the cohorts alone.

export const Cohort = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** "Jan 2026", "Week of 2 Mar". */
	label: Schema.String,
	/** How many started. */
	size: Schema.Number,
	/** How many were left at each period from the start: period 0 first. Later periods are missing for newer cohorts. */
	values: Schema.Array(Schema.Number),
})
export type Cohort = typeof Cohort.Type

/** Each period's share of the cohort, 0 to 1. */
export const retention = (cohort: Cohort): ReadonlyArray<number> => cohort.values.map((v) => (cohort.size > 0 ? v / cohort.size : 0))

/** Each period's share across cohorts that reached it, weighted by size. */
export const averageRetention = (cohorts: ReadonlyArray<Cohort>): ReadonlyArray<number> => {
	const periods = Math.max(0, ...cohorts.map((c) => c.values.length))
	return Array.from({ length: periods }, (_, k) => {
		const reached = cohorts.filter((c) => c.values.length > k && c.size > 0)
		const size = reached.reduce((n, c) => n + c.size, 0)
		return size === 0 ? 0 : reached.reduce((n, c) => n + c.values[k]!, 0) / size
	})
}

export const CohortTableProps = /* @__PURE__ */ Schema.Struct({
	/** What the table shows: "Paying customers by signup month". */
	label: Schema.String,
	cohorts: Schema.Array(Cohort),
	/** The period's name, for headers: "Month", "Week". "Month" by default. */
	period: Schema.optional(Schema.String),
	/** What the people are, for counts: "customer". "person" by default. */
	noun: Schema.optional(Schema.String),
	/** Start showing shares ("percent") or people ("count"); "percent" by default. */
	show: Schema.optional(Schema.Literals(["percent", "count"])),
	/** Starts the ids inside it, unique on the page; "cohorts" by default. */
	id: Schema.optional(Schema.String),
	/** For numbers; the browser's by default. */
	locale: Schema.optional(Schema.String),
})
export type CohortTableProps = typeof CohortTableProps.Type

export const CohortTableEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** Enter or a double-click on a cell: the cohort's id and the period from 0. */
	RequestedOpen: { cohort: Schema.String, period: Schema.Number },
})

const CohortTableMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	PressedKey: { key: Schema.String, mod: Schema.Boolean },
	ClickedCell: { row: Schema.Number, col: Schema.Number },
	OpenedCell: { row: Schema.Number, col: Schema.Number },
	PickedShow: { show: Schema.Literals(["percent", "count"]) },
})

const CellRef = /* @__PURE__ */ Html.ref("CohortTable.cell", "td")
const silent = () => Component.noop

// eight steps of shade: shares from 0 to 100% land in one. From the sixth on the cell is the accent,
// then deeper toward the text color, so its text keeps the accent's own contrast
const heat = stylex.create({
	h0: { backgroundColor: tint.accentWash },
	h1: { backgroundColor: tint.accentWash },
	h2: { backgroundColor: tint.accentStrong },
	h3: { backgroundColor: tint.accentStrong },
	h4: { backgroundColor: tint.accentEdge },
	h5: { backgroundColor: color.accent, color: color.accentFg },
	h6: { backgroundColor: `color-mix(in srgb, ${color.accent} 88%, ${color.fg})`, color: color.accentFg },
	h7: { backgroundColor: `color-mix(in srgb, ${color.accent} 76%, ${color.fg})`, color: color.accentFg },
})
const shades = [heat.h0, heat.h1, heat.h2, heat.h3, heat.h4, heat.h5, heat.h6, heat.h7] as const
const shade = (share: number) => shades[Math.max(0, Math.min(7, Math.floor(share * 8)))]!

const styles = stylex.create({
	root: { display: "grid", gap: space.sm, minInlineSize: 0 },
	head: { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: space.sm },
	title: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg },
	switch: { display: "inline-flex", padding: space.xxs, gap: space.xxs, borderRadius: corner.control, backgroundColor: color.raised },
	option: {
		position: "relative",
		minBlockSize: { default: `calc(${density.control} - 6px)`, "@media (pointer: coarse)": 44 },
		minInlineSize: { default: null, "@media (pointer: coarse)": 44 },
		paddingInline: space.md,
		borderWidth: 0,
		borderRadius: `calc(${corner.control} - 2px)`,
		backgroundColor: { default: "transparent", ":is([aria-pressed=true])": color.panel },
		boxShadow: { default: "none", ":is([aria-pressed=true])": `0 0 0 ${stroke.hairline} ${color.line}` },
		color: { default: color.muted, ":is([aria-pressed=true])": color.fg, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontFamily: "inherit",
		fontSize: font.xs,
		fontWeight: weight.medium,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "transform, background-color, color",
		transitionDuration: motion.fast,
	},
	scroll: {
		overflowX: "auto",
		overscrollBehavior: "contain",
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.panel,
	},
	table: { inlineSize: "100%", borderCollapse: "separate", borderSpacing: space.xxs, padding: space.xs, fontSize: font.xs, fontVariantNumeric: "tabular-nums" },
	th: { paddingBlock: space.xs, paddingInline: space.sm, fontWeight: weight.medium, color: color.muted, textAlign: "center", whiteSpace: "nowrap" },
	rowHead: { textAlign: "start", color: color.fg, fontWeight: weight.medium },
	size: { textAlign: "end", color: color.muted },
	cell: {
		minInlineSize: "3.25rem",
		blockSize: density.row,
		paddingInline: space.xs,
		borderRadius: `calc(${corner.tag} / 2)`,
		textAlign: "center",
		color: color.fg,
		cursor: "default",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
	none: { backgroundColor: "transparent", color: color.faint },
	picked: { boxShadow: `inset 0 0 0 2px ${color.fg}` },
	average: { fontWeight: weight.semibold },
	avgHead: { borderBlockStartWidth: stroke.hairline, borderBlockStartStyle: "solid", borderBlockStartColor: color.line },
	detail: { margin: 0, minBlockSize: "1.5em", fontSize: font.xs, color: color.muted },
	legend: { display: "flex", alignItems: "center", gap: space.xs, fontSize: font.xs, color: color.muted },
	swatch: { inlineSize: space.md, blockSize: space.md, borderRadius: `calc(${corner.tag} / 2)` },
	empty: { margin: 0, padding: space.xl, textAlign: "center", fontSize: font.sm, color: color.muted },
})

/** Cohorts by period, each cell shaded by the share still there, with an average row; a grid from the keyboard. */
export const CohortTable = /* @__PURE__ */ Html.component({
	name: "CohortTable",
	props: CohortTableProps,
	model: Schema.Struct({
		show: Schema.Literals(["percent", "count"]),
		// the focused cell; row -1 is the average row
		row: Schema.Number,
		col: Schema.Number,
		touched: Schema.Boolean,
	}),
	message: CohortTableMessage,
	events: CohortTableEvents,
	reads: { locale: localeSource, direction },
}).make({
	init: ({ props }) => ({ show: props.show ?? "percent", row: 0, col: 0, touched: false }),
	update: {
		PickedShow: ($, { show }) => $.evolve({ show }),
		ClickedCell: ($, { row, col }) => $.evolve({ row, col, touched: true }),
		OpenedCell: ($, { row, col }) => {
			const cohort = $.props.cohorts[row]
			return cohort === undefined ? $.model : $.evolve({ row, col, touched: true }).emit(CohortTableEvents.RequestedOpen({ cohort: cohort.id, period: col }))
		},
		PressedKey: ($, { key, mod }) => {
			const rows = $.props.cohorts.length
			const cols = Math.max(0, ...$.props.cohorts.map((c) => c.values.length))
			if (rows === 0 || cols === 0) return $.model
			// rows run 0..rows-1, then the average row as `rows`
			const at = { row: $.model.row === -1 ? rows : $.model.row, col: $.model.col }
			const k = inlineKey(key, $.reads.direction)
			const next =
				k === "ArrowDown" ? { ...at, row: Math.min(rows, at.row + 1) }
				: k === "ArrowUp" ? { ...at, row: Math.max(0, at.row - 1) }
				: k === "ArrowRight" ? { ...at, col: Math.min(cols - 1, at.col + 1) }
				: k === "ArrowLeft" ? { ...at, col: Math.max(0, at.col - 1) }
				: k === "Home" ? (mod ? { row: 0, col: 0 } : { ...at, col: 0 })
				: k === "End" ? (mod ? { row: rows, col: cols - 1 } : { ...at, col: cols - 1 })
				: null
			if (k === "Enter" && at.row < rows) {
				const cohort = $.props.cohorts[at.row]!
				return at.col < cohort.values.length ? $.evolve({ touched: true }).emit(CohortTableEvents.RequestedOpen({ cohort: cohort.id, period: at.col })) : $.model
			}
			if (next === null) return $.model
			const row = next.row === rows ? -1 : next.row
			return $.evolve({ row, col: next.col, touched: true }).run(HtmlCommand.focus(CellRef.at(`${row}:${next.col}`), silent))
		},
	},
	view: (h, model) => {
		const props = h.props
		const base = props.id ?? "cohorts"
		const locale = localeOf(h, props.locale)
		const period = props.period ?? "Month"
		const noun = props.noun ?? "person"
		const nouns = noun === "person" ? "people" : `${noun}s`
		const cols = Math.max(0, ...props.cohorts.map((c) => c.values.length))
		const avg = averageRetention(props.cohorts)
		const pct = (share: number) => formatPercent(share, share > 0 && share < 0.1 ? 1 : 0, {}, locale)
		const shown = (share: number, count: number | null) => (model.show === "percent" || count === null ? pct(share) : formatNumber(count, locale))
		const focusKey = `${model.row}:${model.col}`
		const cell = (row: number, col: number, share: number | null, count: number | null, name: string) => {
			const key = `${row}:${col}`
			const isFocus = key === focusKey
			const empty = share === null
			return h.td
				.key(`c${col}`)
				.ref(CellRef.at(key))
				.attrs({
					role: "gridcell",
					tabindex: isFocus ? "0" : "-1",
					"aria-selected": isFocus && model.touched ? "true" : undefined,
					"aria-label": empty ? t(h, "cohortTable.namePeriodColNot", { name, period, col }) : undefined,
					...sx(styles.cell, empty ? styles.none : shade(share), row === -1 && styles.average, isFocus && model.touched && styles.picked),
				})
				.on("click", CohortTableMessage.ClickedCell({ row, col }))
				.on("dblclick", CohortTableMessage.OpenedCell({ row, col }))
				.children(empty ? "" : shown(share, count))
		}
		const focused = (() => {
			if (!model.touched) return ""
			if (model.row === -1) {
				const share = avg[model.col]
				return share === undefined ? "" : `Average, ${period.toLocaleLowerCase()} ${model.col}: ${pct(share)} of ${nouns} still there`
			}
			const c = props.cohorts[model.row]
			if (c === undefined) return ""
			const v = c.values[model.col]
			if (v === undefined) return `${c.label}, ${period.toLocaleLowerCase()} ${model.col}: not reached yet`
			return `${c.label}, ${period.toLocaleLowerCase()} ${model.col}: ${formatNumber(v, locale)} of ${formatCount(c.size, noun, nouns, locale)} (${pct(c.size > 0 ? v / c.size : 0)})`
		})()
		return h.section.attrs({ "aria-labelledby": `${base}-title`, ...sx(styles.root) }).children(
			h.div.attrs(sx(styles.head)).children(
				h.h3.attrs({ id: `${base}-title`, ...sx(styles.title) }).children(props.label),
				h.div.attrs({ role: "group", "aria-label": t(h, "cohortTable.show"), ...sx(styles.switch) }).children(
					h.button.attrs({ type: "button", "aria-pressed": model.show === "percent" ? "true" : "false", ...sx(styles.option) }).on("click", CohortTableMessage.PickedShow({ show: "percent" })).children(t(h, "cohortTable.share")),
					h.button.attrs({ type: "button", "aria-pressed": model.show === "count" ? "true" : "false", ...sx(styles.option) }).on("click", CohortTableMessage.PickedShow({ show: "count" })).children(nouns.charAt(0).toLocaleUpperCase() + nouns.slice(1)),
				),
			),
			props.cohorts.length === 0
				? h.p.attrs(sx(styles.empty)).children(t(h, "cohortTable.noCohortsYet"))
				: h.div.attrs(sx(styles.scroll)).children(
					h.table
						.attrs({ role: "grid", "aria-labelledby": `${base}-title`, "aria-describedby": `${base}-detail`, ...sx(styles.table) })
						.on("keydown", ({ key, ctrl, meta }) => (key.startsWith("Arrow") || key === "Home" || key === "End" || key === "Enter" ? CohortTableMessage.PressedKey({ key, mod: ctrl || meta }) : undefined), { preventDefault: true })
						.children(
							h.thead.children(
								h.tr.children(
									h.th.attrs({ scope: "col", ...sx(styles.th, styles.rowHead) }).children(t(h, "cohortTable.cohort")),
									h.th.attrs({ scope: "col", ...sx(styles.th, styles.size) }).children(nouns.charAt(0).toLocaleUpperCase() + nouns.slice(1)),
									Array.from({ length: cols }, (_, k) => h.th.key(`p${k}`).attrs({ scope: "col", ...sx(styles.th) }).children(`${period} ${k}`)),
								),
							),
							h.tbody.children(
								props.cohorts.map((c, r) => {
									const shares = retention(c)
									return h.tr.key(c.id).children(
										h.th.attrs({ scope: "row", ...sx(styles.th, styles.rowHead) }).children(c.label),
										h.td.attrs(sx(styles.th, styles.size)).children(formatNumber(c.size, locale)),
										Array.from({ length: cols }, (_, k) => cell(r, k, shares[k] ?? null, c.values[k] ?? null, c.label)),
									)
								}),
								h.tr.key("avg").children(
									h.th.attrs({ scope: "row", ...sx(styles.th, styles.rowHead, styles.avgHead) }).children(t(h, "cohortTable.average")),
									h.td.attrs(sx(styles.th, styles.size, styles.avgHead)).children(formatNumber(props.cohorts.reduce((n, c) => n + c.size, 0), locale)),
									Array.from({ length: cols }, (_, k) => cell(-1, k, avg[k] ?? null, null, "Average")),
								),
							),
						),
				),
			h.div.attrs(sx(styles.head)).children(
				h.p.attrs({ id: `${base}-detail`, "aria-live": "polite", ...sx(styles.detail) }).children(focused),
				h.div.attrs({ "aria-hidden": "true", ...sx(styles.legend) }).children(
					"0%",
					shades.map((s, i) => h.span.key(`s${i}`).attrs(sx(styles.swatch, s))),
					"100%",
				),
			),
		)
	},
})
