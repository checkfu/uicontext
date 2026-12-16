import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { BurnChart, type BurnDay } from "./charts/Burn.ts"
import { formatRange } from "./dates/DateMath.ts"
import { type CycleBreakdown, type CycleEntry, cycleState, type CycleState, daysBetween, percentOf, shareOf } from "./domain/Cycle.ts"
import { formatNumber } from "./domain/Format.ts"
import { formatTime } from "./domain/Time.ts"
import { GlyphView } from "./Glyph.ts"
import { labels, localeOf } from "./Locale.ts"
import { cyclesLabels } from "./locale/en/cycles.ts"
import type { CycleSay } from "./Cycles.core.ts"
import { sx } from "./Sx.ts"
import { Tabs } from "./Tabs.ts"
import { tint } from "./tints.stylex.ts"
import { touchArea } from "./touch.stylex.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "./tokens.stylex.ts"

export { type CycleSay, type ScheduleSetting, scheduleItems, scheduleNote, withScheduleChoice } from "./Cycles.core.ts"
export { cooldownWeeks, CycleSchedule, cycleSpan, cyclesAhead, cycleWeeks, plannedCycles, scheduleAt } from "./domain/Cycle.ts"
export { type CycleBreakdown, type CycleBreakdownRow, type CycleEntry, CyclePlan, cycleState, type CycleState, CycleTotals, timelineOrder } from "./domain/Cycle.ts"

const { t } = labels(cyclesLabels)

// Cycles: a team's planned stretches of work.
// - CycleTimeline lists them down a line through time, newest first: each with how far along it is,
//   how full against capacity and how much is in it. The running one can open up beneath its row
//   (a burn-up, say) through `detail`.
// - CyclePanel is one cycle beside its records: when it runs, its burn-up while it runs or once it's
//   done, or its plan before it starts, and how it splits by person, label or anything else.
// - Breakdown is that split on its own, for any body of work (a project, a release): a row per person
//   or label with a ring for how much of theirs is done, and tabs between the ways to split it.
// The app adds up its own records into each cycle's totals (src/domain/Cycle.ts).
//
//   CycleTimeline(h, { label: "Cycles", cycles: timelineOrder(entries), now, href: (c) => `/cycles/${c.id}`,
//     detail: (c) => BurnChart(h, { label: c.name, start: c.start, end: c.end, days, height: 160 }) })
//   CyclePanel(h, { cycle, now, days, breakdowns, breakdown: model.split, onBreakdown: (id) => Msg.PickedSplit({ id }) })
//   Breakdown(h, { breakdowns, breakdown: model.split, onBreakdown: (id) => Msg.PickedSplit({ id }), title: "Progress" })

const styles = stylex.create({
	timeline: { display: "grid", margin: 0, padding: 0, listStyle: "none", minWidth: 0 },
	entry: {
		display: "grid",
		gridTemplateColumns: `minmax(3.5rem, auto) ${space.xl} minmax(0, 1fr)`,
		columnGap: space.md,
		minWidth: 0,
	},
	when: {
		paddingBlockStart: `calc((${density.listRow} - ${font.sm} * 1.4) / 2)`,
		color: color.faint,
		fontSize: font.sm,
		fontVariantNumeric: "tabular-nums",
		textAlign: "end",
		whiteSpace: "nowrap",
	},
	whenCurrent: { color: color.fg, fontWeight: weight.medium },
	// the line through time: the part already lived in takes the accent
	rail: { position: "relative", display: "flex", justifyContent: "center" },
	line: { position: "absolute", insetBlock: 0, insetInlineStart: "50%", width: stroke.control, marginInlineStart: `calc(${stroke.control} / -2)`, backgroundColor: color.line },
	lineLived: { backgroundColor: color.accent },
	dot: {
		position: "relative",
		marginBlockStart: `calc(${density.listRow} / 2 - 4px)`,
		width: 8,
		height: 8,
		boxSizing: "border-box",
		borderRadius: corner.pill,
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: color.lineStrong,
		backgroundColor: color.panel,
	},
	dotLived: { borderColor: color.accent },
	dotCurrent: { borderColor: color.accent, backgroundColor: color.accent, boxShadow: `0 0 0 3px ${tint.accentSoft}` },
	body: { display: "grid", minWidth: 0, paddingBlockEnd: space.md },
	row: {
		display: "flex",
		flexWrap: "wrap",
		alignItems: "center",
		columnGap: space.md,
		rowGap: space.xxs,
		minHeight: density.listRow,
		paddingInline: space.md,
		borderRadius: corner.control,
		minWidth: 0,
	},
	name: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.md,
		minWidth: 0,
		color: color.fg,
		fontSize: font.base,
		fontWeight: weight.medium,
		textDecoration: "none",
		borderRadius: corner.tag,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
		textDecorationLine: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } },
		// a finger gets 44px around it
		position: { default: null, "@media (pointer: coarse)": "relative" },
		"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
		textUnderlineOffset: 3,
		transitionProperty: "color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	nameText: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	chip: {
		display: "inline-flex",
		alignItems: "center",
		height: density.chip,
		paddingInline: space.md,
		borderRadius: corner.pill,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.lineStrong,
		color: color.muted,
		fontSize: font.sm,
		fontWeight: weight.medium,
		whiteSpace: "nowrap",
		fontVariantNumeric: "tabular-nums",
	},
	chipCurrent: { borderColor: "transparent", backgroundColor: tint.accentWash, color: color.accent },
	figures: { display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: space.lg, marginInlineStart: "auto", color: color.muted, fontSize: font.sm, fontVariantNumeric: "tabular-nums" },
	figure: { display: "inline-flex", alignItems: "center", gap: space.sm, whiteSpace: "nowrap" },
	over: { color: color.danger },
	detail: { paddingInline: space.md, paddingBlock: space.sm, minWidth: 0 },

	panel: { display: "grid", gap: space.xl, alignContent: "start", minWidth: 0 },
	chips: { display: "flex", flexWrap: "wrap", gap: space.sm },
	head: { display: "flex", alignItems: "center", gap: space.md, minWidth: 0 },
	title: { flexGrow: 1, minWidth: 0, margin: 0, color: color.fg, fontSize: font.lg, fontWeight: weight.semibold, overflowWrap: "anywhere" },
	section: { display: "grid", gap: space.md, minWidth: 0 },
	sectionTitle: { margin: 0, color: color.muted, fontSize: font.sm, fontWeight: weight.medium },
	stats: { display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: space.md, margin: 0 },
	stat: { display: "grid", gap: space.xxs, margin: 0, minWidth: 0 },
	statLabel: { color: color.muted, fontSize: font.sm },
	statValue: { margin: 0, color: color.fg, fontSize: font.lg, fontWeight: weight.semibold, fontVariantNumeric: "tabular-nums" },
	rows: { display: "grid", margin: 0, padding: 0, listStyle: "none" },
	split: { display: "flex", alignItems: "center", gap: space.md, minHeight: density.row, paddingInline: space.md, borderRadius: corner.control, minWidth: 0 },
	mark: {
		display: "inline-grid",
		placeItems: "center",
		flexShrink: 0,
		width: density.chip,
		height: density.chip,
		borderRadius: corner.pill,
		backgroundColor: color.hover,
		color: color.muted,
		fontSize: font.xxs,
		fontWeight: weight.semibold,
	},
	markColor: (tone: string) => ({ color: tone }),
	splitLabel: { flexGrow: 1, minWidth: 0, color: color.fg, fontSize: font.base, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	splitShare: { display: "inline-flex", alignItems: "center", gap: space.sm, flexShrink: 0, color: color.muted, fontSize: font.sm, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	quiet: { margin: 0, paddingInline: space.md, color: color.muted, fontSize: font.sm },
})

/** The cycle labels, bound to this view: what `scheduleItems` and `scheduleNote` take. */
export const cycleSay = <M>(h: Html.H<M>): CycleSay => (key, params) => t(h, key, params)

/** "Dec 9" */
const day = (iso: string, locale: string | undefined) =>
	formatTime(`${iso.slice(0, 10)}T12:00:00.000Z`, locale === undefined ? {} : { locale }, { month: "short", day: "numeric", timeZone: "UTC" })

/** "Dec 9 – 22", in the reader's own way of writing a range */
export const cycleDays = (cycle: Pick<CycleEntry, "start" | "end">, locale?: string) =>
	formatRange({ start: cycle.start.slice(0, 10), end: cycle.end.slice(0, 10) }, locale, { month: "short", day: "numeric" })

/** The cycle's own name, or "Cycle 14". */
export const cycleTitle = <M>(h: Html.H<M>, cycle: Pick<CycleEntry, "number" | "name">) =>
	cycle.name !== undefined && cycle.name.trim() !== "" ? cycle.name : t(h, "cycles.numbered", { n: cycle.number })

const ring = <M>(h: Html.H<M>, cycle: CycleEntry, state: CycleState) => {
	const done = shareOf(cycle.totals.completed, cycle.totals.scope)
	return GlyphView(h, { _tag: "Ring", color: color.accent, progress: done, dashed: state === "upcoming", label: t(h, "cycles.done", { percent: percentOf(cycle.totals.completed, cycle.totals.scope) }) })
}

const stateChip = <M>(h: Html.H<M>, state: CycleState) =>
	h.span.attrs(sx(styles.chip, state === "current" && styles.chipCurrent)).children(t(h, `cycles.state.${state}`))

export interface CycleTimelineOptions<M, D extends View.Input<M, unknown> = never> {
	/** the list's name: "Cycles" */
	readonly label: string
	/** newest first: `timelineOrder` sorts them */
	readonly cycles: ReadonlyArray<CycleEntry>
	/** today, an ISO day or time */
	readonly now: string
	/** where a cycle's name links to */
	readonly href?: ((cycle: CycleEntry) => string) | undefined
	/** what opens beneath a cycle's row: the running one's burn-up. Nothing for the rest. */
	readonly detail?: ((cycle: CycleEntry, state: CycleState) => D) | undefined
	readonly locale?: string | undefined
}

/** The cycles down a line through time: a dot and a start day each, the lived part in the accent. */
export const CycleTimeline = <M, const D extends View.Input<M, unknown> = never>(h: Html.H<M>, options: CycleTimelineOptions<M, D>) => {
	const locale = localeOf(h, options.locale)
	const today = options.now.slice(0, 10)
	return h.ol.attrs({ "aria-label": options.label, ...sx(styles.timeline) }).children(
		...options.cycles.map((cycle) => {
			const state = cycleState(cycle, options.now)
			const name = cycleTitle(h, cycle)
			const lived = cycle.start <= today
			const capacity = cycle.capacity
			const full = capacity === undefined ? 0 : shareOf(cycle.totals.scope, capacity)
			const detail = options.detail?.(cycle, state)
			const href = options.href?.(cycle)
			return h.li.key(cycle.id).attrs({ "aria-current": state === "current" ? "true" : undefined, "data-cycle-state": state, ...sx(styles.entry) }).children(
				h.time.attrs({ dateTime: cycle.start.slice(0, 10), ...sx(styles.when, state === "current" && styles.whenCurrent) }).children(day(cycle.start, locale)),
				h.span.attrs({ "aria-hidden": "true", ...sx(styles.rail) }).children(
					h.span.attrs(sx(styles.line, lived && styles.lineLived)),
					h.span.attrs(sx(styles.dot, lived && styles.dotLived, state === "current" && styles.dotCurrent)),
				),
				h.div.attrs(sx(styles.body)).children(
					h.div.attrs(sx(styles.row)).children(
						(href === undefined ? h.span : h.a.attrs({ href })).attrs(sx(styles.name)).children(ring(h, cycle, state), h.span.attrs(sx(styles.nameText)).children(name)),
						stateChip(h, state),
						h.span.attrs(sx(styles.figures)).children(
							capacity !== undefined &&
								h.span.attrs(sx(styles.figure, full > 1 && styles.over)).children(t(h, "cycles.ofCapacity", { percent: percentOf(cycle.totals.scope, capacity) })),
							h.span.attrs(sx(styles.figure)).children(t(h, "cycles.inScope", { n: formatNumber(cycle.totals.scope, locale) })),
						),
					),
					detail !== undefined && detail !== null && detail !== false && h.div.attrs(sx(styles.detail)).children(detail),
				),
			)
		}),
	)
}

export interface CyclePanelOptions<M, A extends View.Input<M, unknown> = never> {
	readonly cycle: CycleEntry
	/** today, an ISO day or time */
	readonly now: string
	/** the burn-up's days, from the start to today (or the end) */
	readonly days: ReadonlyArray<BurnDay>
	/** what's counted, one and many: points by default */
	readonly unit?: { readonly one: string; readonly other: string } | undefined
	/** ways to split the cycle; the first shows unless `breakdown` picks another */
	readonly breakdowns?: ReadonlyArray<CycleBreakdown> | undefined
	/** the split shown; the caller keeps it */
	readonly breakdown?: string | null | undefined
	readonly onBreakdown?: ((id: string) => M) | undefined
	/** controls after the title: a menu, a favorite star */
	readonly actions?: A | undefined
	/** the title's level, 2 by default */
	readonly headingLevel?: 2 | 3 | undefined
	readonly locale?: string | undefined
}

/** One cycle at a glance: its state and days, its burn-up or plan, and how it splits. */
export const CyclePanel = <M, const A extends View.Input<M, unknown> = never>(h: Html.H<M>, options: CyclePanelOptions<M, A>) => {
	const { cycle } = options
	const locale = localeOf(h, options.locale)
	const state = cycleState(cycle, options.now)
	const name = cycleTitle(h, cycle)
	const heading = options.headingLevel === 3 ? h.h3 : h.h2
	const sub = options.headingLevel === 3 ? h.h4 : h.h3
	const stat = (label: string, value: string) =>
		h.div.attrs(sx(styles.stat)).children(h.dt.attrs(sx(styles.statLabel)).children(label), h.dd.attrs(sx(styles.statValue)).children(value))
	const plan =
		state === "upcoming"
			? h.section.attrs(sx(styles.section)).children(
					sub.attrs(sx(styles.sectionTitle)).children(t(h, "cycles.planning")),
					h.dl.attrs(sx(styles.stats)).children(
						stat(t(h, "cycles.capacity"), cycle.capacity === undefined ? t(h, "cycles.noCapacity") : percentOf(cycle.totals.scope, cycle.capacity)),
						stat(t(h, "cycles.daysToStart"), formatNumber(Math.max(0, daysBetween(options.now, cycle.start)), locale)),
						stat(t(h, "cycles.scope"), formatNumber(cycle.totals.scope, locale)),
					),
				)
			: h.section.attrs(sx(styles.section)).children(
					sub.attrs(sx(styles.sectionTitle)).children(t(h, "cycles.progress")),
					BurnChart(h, {
						key: `cycle:${cycle.id}`,
						label: name,
						start: cycle.start,
						end: cycle.end,
						days: options.days,
						height: 180,
						...(options.unit === undefined ? {} : { unit: options.unit }),
						...(locale === undefined ? {} : { locale }),
					}),
				)
	return h.div.attrs(sx(styles.panel)).children(
		h.div.attrs(sx(styles.chips)).children(
			stateChip(h, state),
			h.span.attrs({ "aria-label": t(h, "cycles.dates", { start: day(cycle.start, locale), end: day(cycle.end, locale) }), ...sx(styles.chip) }).children(cycleDays(cycle, locale)),
		),
		h.div.attrs(sx(styles.head)).children(ring(h, cycle, state), heading.attrs(sx(styles.title)).children(name), options.actions),
		plan,
		Breakdown(h, {
			breakdowns: options.breakdowns ?? [],
			breakdown: options.breakdown,
			onBreakdown: options.onBreakdown,
			headingLevel: options.headingLevel === 3 ? 4 : 3,
			locale,
		}),
	)
}

export interface BreakdownOptions<M> {
	/** the ways to split the work; the first shows unless `breakdown` picks another */
	readonly breakdowns: ReadonlyArray<CycleBreakdown>
	/** the split shown; the caller keeps it */
	readonly breakdown?: string | null | undefined
	readonly onBreakdown?: ((id: string) => M) | undefined
	/** the section's title: "Breakdown" by default */
	readonly title?: string | undefined
	/** the title's level, 3 by default */
	readonly headingLevel?: 2 | 3 | 4 | undefined
	readonly locale?: string | undefined
}

/** How a body of work splits: a row per person, label or priority with how much of it is done. Nothing when there's no split. */
export const Breakdown = <M>(h: Html.H<M>, options: BreakdownOptions<M>) => {
	const locale = localeOf(h, options.locale)
	const splits = options.breakdowns
	const picked = splits.find((b) => b.id === options.breakdown) ?? splits[0]
	if (picked === undefined) return null
	const heading = options.headingLevel === 2 ? h.h2 : options.headingLevel === 4 ? h.h4 : h.h3
	const title = options.title ?? t(h, "cycles.breakdown")
	const rows = (split: CycleBreakdown) =>
		split.rows.length === 0
			? h.p.attrs(sx(styles.quiet)).children(t(h, "cycles.nothingYet"))
			: h.ul.attrs({ "aria-label": split.label, ...sx(styles.rows) }).children(
					...split.rows.map((row) =>
						h.li.key(row.id).attrs(sx(styles.split)).children(
							h.span.attrs({ "aria-hidden": "true", ...sx(styles.mark, row.color !== undefined && styles.markColor(row.color)) }).children(row.mark ?? row.label.slice(0, 1).toUpperCase()),
							h.span.attrs(sx(styles.splitLabel)).children(row.label),
							h.span.attrs(sx(styles.splitShare)).children(
								h.span.attrs({ "aria-hidden": "true" }).children(GlyphView(h, { _tag: "Ring", color: color.accent, progress: shareOf(row.done, row.total), label: row.label })),
								t(h, "cycles.percentOf", { percent: percentOf(row.done, row.total), total: formatNumber(row.total, locale) }),
							),
						),
					),
				)
	return h.section.attrs(sx(styles.section)).children(
		heading.attrs(sx(styles.sectionTitle)).children(title),
		splits.length === 1 || options.onBreakdown === undefined
			? rows(picked)
			: Tabs(h, {
					label: title,
					value: picked.id,
					items: splits.map((s) => ({ value: s.id, label: s.label })),
					onChange: options.onBreakdown,
					panel: (id) => rows(splits.find((s) => s.id === id) ?? picked),
					panelMode: "shared",
				}),
	)
}
