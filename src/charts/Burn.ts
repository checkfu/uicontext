import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { formatCount, formatNumber } from "../domain/Format.ts"
import { formatTime } from "../domain/Time.ts"
import { type Style, sx } from "../Sx.ts"
import { tint } from "../tints.stylex.ts"
import { color, corner, font, leading, space, weight } from "../tokens.stylex.ts"
import { Chart } from "./Chart.ts"
import { chart } from "./chart.stylex.ts"
import type { BurnDay, ChartSeries } from "./Data.ts"
import { labels, localeOf } from "../Locale.ts"
import { burnLabels } from "../locale/en/burn.ts"

const { t } = labels(burnLabels)

// BurnChart: a sprint, cycle or milestone between two dates, as work done against work planned. Above
// the chart, the scope (and how much it grew), what's done and what's left, and a forecast in words:
// at the pace so far, when it finishes, and how many would be left on the last day if that's late.
// Burn-up (the default) draws the scope and what's done climbing toward it, so added work shows as
// the scope line stepping up; burn-down draws what's left falling to zero. Both have the steady pace
// as a dashed line and, while it's running, the forecast as another. Weekends don't count toward the
// pace; `weekend: []` counts every day. The chart is the kit's line chart, so it reads by hover and
// arrow keys and has a table.
//
//   BurnChart(h, { label: "Cycle 14", start: "2026-11-23", end: "2026-12-04",
//     days: [{ date: "2026-11-23", scope: 40, completed: 3 }, …] })
//
// `burnForecast` works out the forecast from the same input, for a cycles list or a status line.

// one day's numbers live with the chart data, so a phone can take them without the browser's styles
export type { BurnDay } from "./Data.ts"

/** What the forecast reads: the dates, the days and the weekend. */
export type BurnInput = Pick<BurnChartOptions, "start" | "end" | "days" | "weekend">

export type BurnVerdict = "empty" | "done" | "early" | "onPace" | "late" | "stalled" | "ended"

export interface BurnForecast {
	readonly verdict: BurnVerdict
	readonly scope: number
	/** Scope added (or taken out, below zero) since the first day. */
	readonly scopeChange: number
	readonly completed: number
	readonly remaining: number
	/** The last day with numbers. */
	readonly today: string
	/** Done per working day so far. */
	readonly pace: number
	/** When the rest would be done at that pace; null when it can't be said. */
	readonly finish: string | null
	/** Working days the finish is before (above zero) or after (below) the last day. */
	readonly slack: number
	/** What would be left on the last day at that pace. */
	readonly leftAtEnd: number
}

const dayMs = 86_400_000
const msOf = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`)
const isoOf = (ms: number) => new Date(ms).toISOString().slice(0, 10)
export const addDays = (iso: string, n: number) => isoOf(msOf(iso) + n * dayMs)
const isWorkday = (iso: string, weekend: ReadonlyArray<number>) => !weekend.includes(new Date(msOf(iso)).getUTCDay())

/** Working days from `from` to `to`, both counted; 0 when `to` is before `from`. */
export const workdaysThrough = (from: string, to: string, weekend: ReadonlyArray<number> = [0, 6]): number => {
	let n = 0
	for (let d = from.slice(0, 10); d <= to.slice(0, 10); d = addDays(d, 1)) if (isWorkday(d, weekend)) n += 1
	return n
}

/** The day `n` working days after `from`. */
const addWorkdays = (from: string, n: number, weekend: ReadonlyArray<number>) => {
	if (weekend.length >= 7) return from
	let d = from
	for (let left = n; left > 0;) {
		d = addDays(d, 1)
		if (isWorkday(d, weekend)) left -= 1
	}
	return d
}

/** The day's numbers for every calendar day from the start through the last given, gaps filled from the day before. */
const filled = (input: BurnInput): ReadonlyArray<BurnDay> => {
	const sorted = [...input.days].filter((d) => d.date >= input.start).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
	const last = sorted[sorted.length - 1]
	if (last === undefined) return []
	const out: Array<BurnDay> = []
	let at = 0
	let prev: BurnDay | undefined
	for (let d = input.start; d <= last.date; d = addDays(d, 1)) {
		while (at < sorted.length && sorted[at]!.date <= d) prev = sorted[at++]
		if (prev !== undefined) out.push({ ...prev, date: d })
	}
	return out
}

/** The numbers above the chart, and when the work finishes at the pace so far. */
export const burnForecast = (input: BurnInput): BurnForecast => {
	const weekend = input.weekend ?? [0, 6]
	const days = filled(input)
	const first = days[0]
	const last = days[days.length - 1]
	const blank = { scope: 0, scopeChange: 0, completed: 0, remaining: 0, today: input.start, pace: 0, finish: null, slack: 0, leftAtEnd: 0 }
	if (first === undefined || last === undefined || last.scope <= 0) return { verdict: "empty", ...blank, scope: last?.scope ?? 0, today: last?.date ?? input.start }
	const today = last.date > input.end ? input.end : last.date
	const scope = last.scope
	const completed = Math.min(last.completed, scope)
	const remaining = Math.max(0, scope - completed)
	const worked = workdaysThrough(input.start, today, weekend)
	const pace = worked === 0 ? 0 : completed / worked
	const leftDays = workdaysThrough(addDays(today, 1), input.end, weekend)
	const base = { scope, scopeChange: scope - first.scope, completed, remaining, today, pace }
	if (remaining === 0) return { verdict: "done", ...base, finish: today, slack: leftDays, leftAtEnd: 0 }
	if (today >= input.end) return { verdict: "ended", ...base, finish: null, slack: 0, leftAtEnd: remaining }
	if (pace === 0) return { verdict: "stalled", ...base, finish: null, slack: 0, leftAtEnd: remaining }
	const need = Math.ceil(remaining / pace - 1e-9)
	const finish = addWorkdays(today, need, weekend)
	const slack = leftDays - need
	const leftAtEnd = Math.max(0, Math.round((remaining - pace * leftDays) * 10) / 10)
	return { verdict: slack > 0 ? "early" : slack === 0 ? "onPace" : "late", ...base, finish, slack, leftAtEnd }
}

export interface BurnChartOptions {
	/** What's being burned through: "Cycle 14". Names the chart. */
	readonly label: string
	/** First day, ISO. */
	readonly start: string
	/** Last day, ISO. */
	readonly end: string
	/** A day each from the start to today, oldest first; gaps carry the day before. */
	readonly days: ReadonlyArray<BurnDay>
	/** Days of the week that don't count toward the pace, 0 for Sunday. Saturday and Sunday by default. */
	readonly weekend?: ReadonlyArray<number> | undefined
	/** `up` (the default) climbs toward the scope; `down` falls to zero. */
	readonly mode?: "up" | "down" | undefined
	/** What's counted, one and many: points by default. */
	readonly unit?: { readonly one: string; readonly other: string } | undefined
	/** The chart's height in pixels; 240 by default. */
	readonly height?: number | undefined
	/** Keeps a chart's own state apart from another's on the page: the sprint's id. */
	readonly key?: string | undefined
	readonly locale?: string | undefined
	readonly style?: Style | undefined
}

const styles = stylex.create({
	root: { display: "grid", gap: space.lg, minInlineSize: 0 },
	stats: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(7.5rem, 1fr))", gap: space.md, margin: 0 },
	stat: { display: "grid", alignContent: "start", gap: space.xxs, margin: 0, minInlineSize: 0 },
	statLabel: { display: "flex", alignItems: "center", gap: space.sm, color: color.muted, fontSize: font.sm },
	// a note too long for its column ("+83 since the start") goes under the number, not into the next column
	statValue: { display: "flex", flexWrap: "wrap", alignItems: "baseline", columnGap: space.xs, margin: 0, fontSize: font.lg, fontWeight: weight.semibold, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	statNote: { minInlineSize: 0, color: color.muted, fontSize: font.sm, fontWeight: weight.regular, whiteSpace: "normal" },
	swatch: { inlineSize: 8, blockSize: 8, borderRadius: corner.tag, flexShrink: 0 },
	scope: { backgroundColor: chart.quiet },
	completed: { backgroundColor: chart.s1 },
	verdict: { margin: 0, display: "flex", alignItems: "baseline", gap: space.sm, fontSize: font.sm, color: color.fg },
	tag: { flexShrink: 0, paddingInline: space.sm, borderRadius: corner.pill, fontSize: font.xs, fontWeight: weight.semibold, lineHeight: leading.prose },
	good: { color: color.success, backgroundColor: tint.successSoft },
	bad: { color: color.danger, backgroundColor: tint.dangerSoft },
	plain: { color: color.muted, backgroundColor: color.hover },
})

/** "Dec 4" */
const shortDate = (iso: string, locale: string | undefined) =>
	formatTime(`${iso}T12:00:00.000Z`, locale === undefined ? {} : { locale }, { month: "short", day: "numeric", timeZone: "UTC" })

/** The forecast as a sentence, and how it reads at a glance. */
export const burnSentence = (f: BurnForecast, unit: { readonly one: string; readonly other: string } = { one: "point", other: "points" }, locale?: string) => {
	const n = (x: number) => formatCount(x, unit.one, unit.other, locale)
	const days = (x: number) => formatCount(Math.abs(x), "working day", "working days", locale)
	switch (f.verdict) {
		case "empty": return { tag: "Not started", tone: "plain" as const, text: `Nothing is planned in yet.` }
		case "done": return { tag: "Done", tone: "good" as const, text: `All ${n(f.scope)} are done${f.slack > 0 ? `, with ${days(f.slack)} to spare` : ""}.` }
		case "ended": return { tag: "Ended", tone: "bad" as const, text: `It ended with ${n(f.remaining)} not done.` }
		case "stalled": return { tag: "No pace yet", tone: "plain" as const, text: `Nothing is done yet, so there's no pace to forecast from.` }
		case "early": return { tag: "On track", tone: "good" as const, text: `At this pace, the rest is done around ${shortDate(f.finish!, locale)}, ${days(f.slack)} early.` }
		case "onPace": return { tag: "On track", tone: "good" as const, text: `At this pace, the rest is done on the last day.` }
		case "late": return { tag: "Behind", tone: "bad" as const, text: `At this pace, the rest is done around ${shortDate(f.finish!, locale)}, ${days(f.slack)} late: about ${n(Math.ceil(f.leftAtEnd))} would be left.` }
	}
}

/** Scope, done and left, the forecast in words, and the burn-up (or burn-down) chart. */
export const BurnChart = <M>(h: Html.H<M>, options: BurnChartOptions) => {
	const weekend = options.weekend ?? [0, 6]
	const unit = options.unit ?? { one: "point", other: "points" }
	const locale = localeOf(h, options.locale)
	const down = options.mode === "down"
	const days = filled(options)
	const f = burnForecast(options)
	const sentence = burnSentence(f, unit, locale)
	const total = Math.max(1, workdaysThrough(options.start, options.end, weekend))
	const w = (d: string) => workdaysThrough(options.start, d, weekend)
	const span: Array<string> = []
	for (let d = options.start; d <= options.end; d = addDays(d, 1)) span.push(d)
	const round = (y: number) => Math.round(y * 10) / 10
	const startScope = days[0]?.scope ?? 0
	// the pace that finishes today's scope on the last day; burning down, it starts from the first day's
	const ideal = span.map((d) => ({ x: d, y: round(down ? startScope * (1 - w(d) / total) : f.scope * (w(d) / total)) }))
	const running = f.pace > 0 && f.remaining > 0 && f.today < options.end
	const forecast = running
		? span.filter((d) => d >= f.today).map((d) => {
			const done = Math.min(f.scope, f.completed + f.pace * (w(d) - w(f.today)))
			return { x: d, y: round(down ? f.scope - done : done) }
		})
		: []
	const hasStarted = days.some((d) => d.started !== undefined)
	const series: Array<ChartSeries> = down
		? [
			{ id: "left", label: t(h, "burn.left"), color: 1, points: days.map((d) => ({ x: d.date, y: Math.max(0, d.scope - d.completed) })) },
			{ id: "pace", label: t(h, "burn.steadyPace"), color: "quiet", line: "dashed", points: ideal },
		]
		: [
			{ id: "scope", label: t(h, "burn.scope"), color: "quiet", points: days.map((d) => ({ x: d.date, y: d.scope })) },
			...(hasStarted ? [{ id: "started", label: t(h, "burn.started"), color: 4 as const, points: days.map((d) => ({ x: d.date, y: d.started ?? null })) }] : []),
			{ id: "completed", label: t(h, "burn.completed"), color: 1, points: days.map((d) => ({ x: d.date, y: d.completed })) },
			{ id: "pace", label: t(h, "burn.steadyPace"), color: "quiet", line: "dashed", points: ideal },
		]
	if (forecast.length > 1) series.push({ id: "forecast", label: t(h, "burn.forecast"), color: 1, line: "dashed", points: forecast })
	const share = f.scope === 0 ? "" : `· ${formatNumber(f.completed / f.scope, locale, { style: "percent" })}`
	// a swatch only where the number is a line on the chart
	const stat = (label: string, swatch: stylex.StyleXStyles | null, value: string, note: string) =>
		h.div.key(label).attrs(sx(styles.stat)).children(
			h.dt.attrs(sx(styles.statLabel)).children(swatch !== null && h.span.attrs({ "aria-hidden": "true", ...sx(styles.swatch, swatch) }), label),
			h.dd.attrs(sx(styles.statValue)).children(value, note !== "" && h.span.attrs(sx(styles.statNote)).children(note)),
		)
	const changed = f.scopeChange === 0 ? "" : `${f.scopeChange > 0 ? "+" : "−"}${formatNumber(Math.abs(f.scopeChange), locale)} since the start`
	return h.div.attrs({ "data-burn-chart": options.key ?? options.label, ...sx(styles.root, options.style) }).children(
		h.dl.key("stats").attrs(sx(styles.stats)).children(
			stat("Scope", down ? null : styles.scope, formatNumber(f.scope, locale), changed),
			stat("Completed", down ? null : styles.completed, formatNumber(f.completed, locale), share),
			stat("Left", down ? styles.completed : null, formatNumber(f.remaining, locale), ""),
		),
		h.p.key("verdict").attrs(sx(styles.verdict)).children(
			h.span.attrs(sx(styles.tag, styles[sentence.tone])).children(sentence.tag),
			h.span.children(sentence.text),
		),
		Chart(h, {
			key: `burn:${options.key ?? options.label}`,
			props: {
				type: "line",
				label: t(h, "burn.labelValueInOther", { label: options.label, value: (down ? t(h, "burn.burnDown") : t(h, "burn.burnUp")), other: unit.other }),
				x: { kind: "time", unit: "day" },
				curve: "linear",
				height: options.height ?? 240,
				locale: locale ?? "en-US",
				empty: t(h, "burn.nothingIsPlannedIn"),
				series,
			},
		}),
	)
}
