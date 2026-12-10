import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import type { BurnDay } from "../charts/Data.ts"
import { formatRange } from "../dates/DateMath.ts"
import { type CycleBreakdown, type CycleEntry, cycleState, type CycleState, daysBetween, percentOf, shareOf } from "../domain/Cycle.ts"
import { formatCount, formatNumber } from "../domain/Format.ts"
import { formatTime } from "../domain/Time.ts"
import { labels, localeRead } from "../locale/labels.ts"
import { cyclesLabels } from "../locale/en/cycles.ts"
import type { CycleSay } from "../Cycles.core.ts"
import { Chart } from "./Chart.ts"
import { GlyphView } from "./Glyph.ts"
import { SegmentedControl } from "./SegmentedControl.ts"
import { alpha, pressFeedback, themed, themeOf } from "./Theme.ts"

export { type CycleBreakdown, type CycleEntry, CycleSchedule, timelineOrder } from "../domain/Cycle.ts"
export { scheduleItems, scheduleNote, withScheduleChoice } from "../Cycles.core.ts"

const { t: say } = labels(cyclesLabels)

// Cycles on a phone: the same two pieces as the browser's (src/Cycles.ts).
// - CycleTimeline: the cycles down a line through time, newest first; a tap opens one.
// - CyclePanel: one cycle's state and days, what's in it, its burn-up, and how it splits.
//
//   CycleTimeline(h, { label: "Cycles", cycles: timelineOrder(entries), now, onOpen: (id) => Msg.OpenedCycle({ id }) })
//   CyclePanel(h, { cycle, now, days, breakdowns, breakdown: model.split, onBreakdown: (id) => Msg.PickedSplit({ id }), width })
//   Breakdown(h, { breakdowns, breakdown: model.split, onBreakdown: (id) => Msg.PickedSplit({ id }), title: "Progress" })

const styles = themed((t) => ({
	list: { gap: 0 },
	entry: { flexDirection: "row", gap: t.space.md },
	when: { ...t.type.meta, color: t.color.faint, minWidth: t.space.xxl * 2, textAlign: "right", paddingTop: (t.density.listRow - t.type.meta.lineHeight) / 2, fontVariant: ["tabular-nums"] },
	whenCurrent: { color: t.color.fg, fontWeight: t.weight.medium },
	rail: { width: t.space.xl, alignItems: "center" },
	line: { position: "absolute", top: 0, bottom: 0, width: t.stroke.control, backgroundColor: t.color.line },
	lineLived: { backgroundColor: t.color.accent },
	dot: { marginTop: t.density.listRow / 2 - 4, width: 8, height: 8, borderRadius: t.corner.pill, borderWidth: t.stroke.control, borderColor: t.color.lineStrong, backgroundColor: t.color.panel },
	dotLived: { borderColor: t.color.accent },
	dotCurrent: { borderColor: t.color.accent, backgroundColor: t.color.accent },
	body: { flex: 1, minWidth: 0, paddingBottom: t.space.md },
	row: { minHeight: t.density.listRow, justifyContent: "center", gap: t.space.xxs, paddingHorizontal: t.space.md, borderRadius: t.corner.control },
	pressed: { backgroundColor: t.color.selected },
	top: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	name: { ...t.type.control, color: t.color.fg, flexShrink: 1 },
	figures: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	over: { color: t.color.danger },
	chip: { flexDirection: "row", alignItems: "center", minHeight: t.density.chip, paddingHorizontal: t.space.md, borderRadius: t.corner.pill, borderWidth: t.stroke.hairline, borderColor: t.color.lineStrong },
	chipCurrent: { borderColor: "transparent", backgroundColor: alpha(t.color.accent, 0.1) },
	chipText: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.medium },
	chipTextCurrent: { color: t.color.accent },
	detail: { paddingHorizontal: t.space.md, paddingTop: t.space.sm },

	panel: { gap: t.space.xl },
	chips: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
	head: { flexDirection: "row", alignItems: "center", gap: t.space.md },
	title: { ...t.type.cardTitle, color: t.color.fg, flex: 1 },
	section: { gap: t.space.md },
	sectionTitle: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.medium },
	stats: { flexDirection: "row", gap: t.space.md },
	stat: { flex: 1, gap: t.space.xxs },
	statLabel: { ...t.type.meta, color: t.color.muted },
	statValue: { ...t.type.cardTitle, color: t.color.fg, fontVariant: ["tabular-nums"] },
	split: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row, paddingHorizontal: t.space.md },
	mark: { width: t.density.chip, height: t.density.chip, borderRadius: t.corner.pill, alignItems: "center", justifyContent: "center", backgroundColor: t.color.hover },
	markText: { fontSize: t.font.xxs, fontWeight: t.weight.semibold, color: t.color.muted },
	splitLabel: { ...t.type.body, color: t.color.fg, flex: 1 },
	splitShare: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	quiet: { ...t.type.meta, color: t.color.muted, paddingHorizontal: t.space.md },
} as const))

/** The cycle labels, bound to this view: what `scheduleItems` and `scheduleNote` take. */
export const cycleSay = <M>(h: Native.H<M>): CycleSay => (key, params) => say(h, key, params)

const day = (iso: string, locale: string | undefined) =>
	formatTime(`${iso.slice(0, 10)}T12:00:00.000Z`, locale === undefined ? {} : { locale }, { month: "short", day: "numeric", timeZone: "UTC" })

const title = <M>(h: Native.H<M>, cycle: Pick<CycleEntry, "number" | "name">) =>
	cycle.name !== undefined && cycle.name.trim() !== "" ? cycle.name : say(h, "cycles.numbered", { n: cycle.number })

const chip = <M>(h: Native.H<M>, text: string, current: boolean) => {
	const s = styles(themeOf(h))
	return h.view.style({ ...s.chip, ...(current ? s.chipCurrent : {}) }).children(h.text.style({ ...s.chipText, ...(current ? s.chipTextCurrent : {}) }).children(text))
}

const ring = <M>(h: Native.H<M>, cycle: CycleEntry, state: CycleState) =>
	h.view.prop("importantForAccessibility", "no-hide-descendants").children(
		GlyphView(h, { _tag: "Ring", color: themeOf(h).color.accent, progress: shareOf(cycle.totals.completed, cycle.totals.scope), dashed: state === "upcoming", label: say(h, "cycles.done", { percent: percentOf(cycle.totals.completed, cycle.totals.scope) }) }),
	)

export interface CycleTimelineOptions<M> {
	readonly label: string
	/** newest first: `timelineOrder` sorts them */
	readonly cycles: ReadonlyArray<CycleEntry>
	readonly now: string
	/** what a tap on a cycle asks for */
	readonly onOpen?: ((id: string) => M) | undefined
	/** what opens beneath a cycle's row: the running one's chart */
	readonly detail?: ((cycle: CycleEntry, state: CycleState) => Native.NoTextInput<M>) | undefined
	readonly locale?: string | undefined
	readonly testID?: string | undefined
}

export const CycleTimeline = <M>(h: Native.H<M>, options: CycleTimelineOptions<M>) => {
	const s = styles(themeOf(h))
	const locale = options.locale ?? localeRead(h)?.locale
	const today = options.now.slice(0, 10)
	return h.view.style(s.list).prop("accessibilityLabel", options.label).prop("role", "list").prop("testID", options.testID).children(
		...options.cycles.map((cycle) => {
			const state = cycleState(cycle, options.now)
			const name = title(h, cycle)
			const lived = cycle.start <= today
			const capacity = cycle.capacity
			const over = capacity !== undefined && shareOf(cycle.totals.scope, capacity) > 1
			const figures = [
				capacity === undefined ? undefined : say(h, "cycles.ofCapacity", { percent: percentOf(cycle.totals.scope, capacity) }),
				say(h, "cycles.inScope", { n: formatNumber(cycle.totals.scope, locale) }),
			].filter((x) => x !== undefined).join(" · ")
			const content = [
				h.view.style(s.top).children(ring(h, cycle, state), h.text.style(s.name).prop("numberOfLines", 1).children(name), chip(h, say(h, `cycles.state.${state}`), state === "current")),
				h.text.style(s.figures).children(
					capacity !== undefined && h.text.style(over ? s.over : {}).children(say(h, "cycles.ofCapacity", { percent: percentOf(cycle.totals.scope, capacity) })),
					capacity !== undefined && " · ",
					say(h, "cycles.inScope", { n: formatNumber(cycle.totals.scope, locale) }),
				),
			]
			// the words shown, in their order, then the start day the rail shows beside them
			const spoken = `${name}, ${say(h, `cycles.state.${state}`)}, ${figures}, ${day(cycle.start, locale)}`
			const row =
				options.onOpen === undefined
					? h.view.style(s.row).prop("accessible", true).prop("accessibilityLabel", spoken).children(...content)
					: Pressable(h, { onPress: options.onOpen(cycle.id), props: pressFeedback(s.pressed) })
							.style(s.row)
							.prop("role", "button")
							.prop("accessibilityLabel", spoken)
							.prop("testID", `cycle-${cycle.id}`)
							.children(...content)
			const detail = options.detail?.(cycle, state)
			return h.view.key(cycle.id).style(s.entry).children(
				h.text.style({ ...s.when, ...(state === "current" ? s.whenCurrent : {}) }).prop("importantForAccessibility", "no").children(day(cycle.start, locale)),
				h.view.style(s.rail).prop("importantForAccessibility", "no-hide-descendants").children(
					h.view.style({ ...s.line, ...(lived ? s.lineLived : {}) }),
					h.view.style({ ...s.dot, ...(lived ? s.dotLived : {}), ...(state === "current" ? s.dotCurrent : {}) }),
				),
				h.view.style(s.body).children(row, detail !== undefined && detail !== null && detail !== false && h.view.style(s.detail).children(detail)),
			)
		}),
	)
}

export interface CyclePanelOptions<M> {
	readonly cycle: CycleEntry
	readonly now: string
	/** the burn-up's days, from the start to today (or the end) */
	readonly days: ReadonlyArray<BurnDay>
	/** what's counted, one and many: the scope reads "24 points" with { one: "point", other: "points" } */
	readonly unit?: { readonly one: string; readonly other: string } | undefined
	readonly breakdowns?: ReadonlyArray<CycleBreakdown> | undefined
	/** the split shown; the caller keeps it */
	readonly breakdown?: string | null | undefined
	readonly onBreakdown?: ((id: string) => M) | undefined
	/** the width it has, for the chart; a phone's page (343) by default */
	readonly width?: number | undefined
	readonly locale?: string | undefined
	readonly testID?: string | undefined
}

export const CyclePanel = <M>(h: Native.H<M>, options: CyclePanelOptions<M>) => {
	const s = styles(themeOf(h))
	const { cycle } = options
	const locale = options.locale ?? localeRead(h)?.locale
	const state = cycleState(cycle, options.now)
	const name = title(h, cycle)
	const { scope, started, completed } = cycle.totals
	const stat = (label: string, value: string) =>
		h.view.style(s.stat).prop("accessible", true).prop("accessibilityLabel", `${label}, ${value}`).children(
			h.text.style(s.statLabel).children(label),
			h.text.style(s.statValue).children(value),
		)
	const section = (key: string, heading: string, ...body: ReadonlyArray<Native.NoTextInput<M>>) =>
		h.view.key(key).style(s.section).children(h.text.style(s.sectionTitle).prop("role", "heading").children(heading), ...body)
	const n = (x: number) => formatNumber(x, locale)
	const plan =
		state === "upcoming"
			? section(
					"planning",
					say(h, "cycles.planning"),
					h.view.style(s.stats).children(
						stat(say(h, "cycles.capacity"), cycle.capacity === undefined ? say(h, "cycles.noCapacity") : percentOf(scope, cycle.capacity)),
						stat(say(h, "cycles.daysToStart"), n(Math.max(0, daysBetween(options.now, cycle.start)))),
						stat(say(h, "cycles.scope"), options.unit === undefined ? n(scope) : formatCount(scope, options.unit.one, options.unit.other, locale)),
					),
				)
			: section(
					"progress",
					say(h, "cycles.progress"),
					h.view.style(s.stats).children(
						stat(say(h, "cycles.scope"), options.unit === undefined ? n(scope) : formatCount(scope, options.unit.one, options.unit.other, locale)),
						stat(say(h, "cycles.started"), `${n(started)} · ${percentOf(started, scope)}`),
						stat(say(h, "cycles.completed"), `${n(completed)} · ${percentOf(completed, scope)}`),
					),
					options.days.length > 1 &&
						Chart(h, {
							type: "line",
							label: name,
							x: { kind: "time", unit: "day" },
							height: 160,
							width: options.width ?? 343,
							series: [
								{ id: "scope", label: say(h, "cycles.scope"), color: "quiet", points: options.days.map((d) => ({ x: d.date, y: d.scope })) },
								{ id: "completed", label: say(h, "cycles.completed"), color: 1, points: options.days.map((d) => ({ x: d.date, y: d.completed })) },
							],
							...(locale === undefined ? {} : { locale }),
						}),
				)
	return h.view.style(s.panel).prop("testID", options.testID).children(
		h.view.style(s.chips).children(
			chip(h, say(h, `cycles.state.${state}`), state === "current"),
			chip(h, formatRange({ start: cycle.start.slice(0, 10), end: cycle.end.slice(0, 10) }, locale, { month: "short", day: "numeric" }), false),
		),
		h.view.style(s.head).children(ring(h, cycle, state), h.text.style(s.title).prop("role", "heading").children(name)),
		plan,
		Breakdown(h, { breakdowns: options.breakdowns ?? [], breakdown: options.breakdown, onBreakdown: options.onBreakdown, locale }),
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
	readonly locale?: string | undefined
}

/** How a body of work splits: a row per person, label or priority with how much of it is done. Nothing when there's no split. */
export const Breakdown = <M>(h: Native.H<M>, options: BreakdownOptions<M>) => {
	const s = styles(themeOf(h))
	const locale = options.locale ?? localeRead(h)?.locale
	const splits = options.breakdowns
	const picked = splits.find((b) => b.id === options.breakdown) ?? splits[0]
	if (picked === undefined) return null
	const heading = options.title ?? say(h, "cycles.breakdown")
	const n = (x: number) => formatNumber(x, locale)
	const rows = (split: CycleBreakdown) =>
		split.rows.length === 0
			? h.text.style(s.quiet).children(say(h, "cycles.nothingYet"))
			: h.view.prop("role", "list").prop("accessibilityLabel", split.label).children(
					...split.rows.map((row) => {
						const share = say(h, "cycles.percentOf", { percent: percentOf(row.done, row.total), total: n(row.total) })
						return h.view.key(row.id).style(s.split).prop("accessible", true).prop("accessibilityLabel", `${row.label}, ${share}`).children(
							h.view.style(s.mark).children(h.text.style({ ...s.markText, ...(row.color === undefined ? {} : { color: row.color }) }).children(row.mark ?? row.label.slice(0, 1).toUpperCase())),
							h.text.style(s.splitLabel).prop("numberOfLines", 1).children(row.label),
							GlyphView(h, { _tag: "Ring", color: themeOf(h).color.accent, progress: shareOf(row.done, row.total), label: share }),
							h.text.style(s.splitShare).children(share),
						)
					}),
				)
	return h.view.key("breakdown").style(s.section).children(
		h.text.style(s.sectionTitle).prop("role", "heading").children(heading),
		splits.length > 1 && options.onBreakdown !== undefined &&
			SegmentedControl(h, { key: "breakdown", label: heading, value: picked.id, options: splits.map((b) => ({ value: b.id, label: b.label })), onChange: options.onBreakdown, size: "sm", testID: "breakdown" }),
		rows(picked),
	)
}
