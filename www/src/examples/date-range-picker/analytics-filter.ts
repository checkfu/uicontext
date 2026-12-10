import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { addDays, DateRange, epochDay, previousPeriod } from "../../../../src/dates/DateMath.ts"
import { DateRangePicker } from "../../../../src/DateRangePicker.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, font, space, tracking } from "../../../../src/tokens.stylex.ts"

// A dashboard's period. Presets apply at once; a range picked on the calendar applies with Apply,
// so the numbers reload once. Turn on the comparison to see the change against the period before.

const today = "2026-12-02"

const styles = stylex.create({
	page: { display: "grid", gap: space.xl, inlineSize: "min(100%, 40rem)" },
	bar: { display: "flex", flexWrap: "wrap", alignItems: "end", justifyContent: "space-between", gap: space.lg },
	heading: { margin: 0, fontSize: font.xl, fontWeight: 600, letterSpacing: tracking.display },
	stats: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(9rem, 1fr))", gap: space.md },
	stat: { display: "grid", gap: space.xs, padding: space.lg, borderWidth: 1, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel },
	statLabel: { fontSize: font.sm, color: color.muted },
	statValue: { fontSize: font.xxl, fontWeight: 600, fontVariantNumeric: "tabular-nums", letterSpacing: tracking.display },
	up: { fontSize: font.sm, color: color.success, fontVariantNumeric: "tabular-nums" },
	down: { fontSize: font.sm, color: color.danger, fontVariantNumeric: "tabular-nums" },
	flat: { fontSize: font.sm, color: color.muted },
})

const Message = UiSchema.TaggedEnum({ PickedPeriod: { value: DateRange, compare: Schema.Boolean } })

// made-up daily numbers that stay the same for a day, so the totals change only with the period
const daily = (day: number, salt: number) => 40 + ((day * 2654435761 + salt * 97) % 61)
const total = (range: DateRange, salt: number) => {
	let sum = 0
	for (let day = epochDay(range.start); day <= epochDay(range.end); day++) sum += daily(day, salt)
	return sum
}

const metrics = [
	{ label: "Signups", salt: 1 },
	{ label: "Active teams", salt: 2 },
	{ label: "Issues closed", salt: 3 },
]

export const AnalyticsPeriod = Html.component({
	name: "AnalyticsPeriod",
	model: Schema.Struct({ period: DateRange, compare: Schema.Boolean }),
	message: Message,
}).make({
	init: () => ({ period: { start: addDays(today, -29), end: today }, compare: true }),
	update: { PickedPeriod: ($, { value, compare }) => $.evolve({ period: value, compare }) },
	view: (h, { period, compare }) => {
		const number = new Intl.NumberFormat("en-US")
		const percent = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 1, signDisplay: "exceptZero" })
		return h.div.attrs(sx(styles.page)).children(
			h.div.attrs(sx(styles.bar)).children(
				h.h3.attrs(sx(styles.heading)).children("Growth"),
				DateRangePicker(h, {
					props: { label: "Period", hideLabel: true, value: period, today, locale: "en-US", offerCompare: true, compare, max: today },
					onEmit: { RequestedChange: ({ value, compare: against }) => Message.PickedPeriod({ value, compare: against !== null }) },
				}),
			),
			h.div.attrs(sx(styles.stats)).children(
				metrics.map((metric) => {
					const now = total(period, metric.salt)
					const before = total(previousPeriod(period), metric.salt)
					const change = before === 0 ? 0 : (now - before) / before
					return h.div.key(metric.label).attrs(sx(styles.stat)).children(
						h.span.attrs(sx(styles.statLabel)).children(metric.label),
						h.span.attrs(sx(styles.statValue)).children(number.format(now)),
						compare && h.span.attrs(sx(change > 0 ? styles.up : change < 0 ? styles.down : styles.flat)).children(`${percent.format(change)} vs the period before`),
					)
				}),
			),
		)
	},
})

export const example = {
	title: "Analytics range filter",
	description: "Presets apply at once. A range picked on the calendar or typed into Start and End applies with Apply, so the numbers reload once.",
	order: 1,
}
