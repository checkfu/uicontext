import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { BurnChart } from "../../../charts/Burn.ts"
import type { Item } from "../../../domain/Record.ts"
import { GlyphView } from "../../../Glyph.ts"
import { sx } from "../../../Sx.ts"
import { color, font, space } from "../../../tokens.stylex.ts"
import { burnUp, type Cycle, cycleState, cycleTotals, weekdaysLeft } from "../domain/Workspace.ts"
import { formatTime } from "../../../domain/Time.ts"

// A cycle's progress, as the cycles list and the cycle page show it: how full it is against the
// team's capacity, and the kit's burn chart: scope, done and left, the forecast, and the burn-up day
// by day against a steady pace.

const styles = stylex.create({
	capacity: { display: "flex", alignItems: "center", gap: space.sm, color: color.muted, fontSize: font.sm, whiteSpace: "nowrap" },
	capacityValue: { color: color.fg, fontWeight: 500, fontVariantNumeric: "tabular-nums" },
})

const percent = (part: number, whole: number) => (whole === 0 ? "0%" : `${Math.round((part / whole) * 100)}%`)

/** "Nov 23 → Dec 6" */
export const cycleDates = (cycle: Cycle) => {
	const day = (iso: string) => formatTime(`${iso}T12:00:00.000Z`, { locale: "en-US" }, { month: "short", day: "numeric", timeZone: "UTC" })
	return `${day(cycle.start)} → ${day(cycle.end)}`
}

/** "62% of capacity", with its ring: red past the team's capacity. */
export const CapacityMeter = <M>(h: Html.H<M>, cycle: Cycle, issues: ReadonlyArray<Item>) => {
	const totals = cycleTotals(cycle, issues)
	const share = cycle.capacity === 0 ? 0 : totals.scope / cycle.capacity
	return h.span.attrs(sx(styles.capacity)).children(
		// past capacity, the ring fills and turns red
		GlyphView(h, { _tag: "Ring", color: share > 1 ? "#ef4444" : "#6366f1", progress: Math.min(1, share), label: "Capacity" }),
		h.span.attrs(sx(styles.capacityValue)).children(percent(totals.scope, cycle.capacity)),
		"of capacity",
	)
}

/** Weekdays left in a current cycle, "Starts in 4 days" for an upcoming one, "Ended" otherwise. */
export const cycleWhen = (cycle: Cycle, now: string) => {
	const state = cycleState(cycle, now)
	if (state === "current") {
		const left = weekdaysLeft(cycle, now)
		return left === 1 ? "1 weekday left" : `${left} weekdays left`
	}
	return state === "upcoming" ? "Upcoming" : "Completed"
}

/** The cycle's burn-up: scope, done and left, the forecast in words, and the chart. */
export const CycleProgress = <M>(h: Html.H<M>, options: { readonly cycle: Cycle; readonly issues: ReadonlyArray<Item>; readonly now: string; readonly height?: number }) =>
	BurnChart(h, {
		key: `burnup:${options.cycle.id}`,
		label: `Cycle ${options.cycle.number}`,
		start: options.cycle.start,
		end: options.cycle.end,
		days: burnUp(options.cycle, options.issues, options.now),
		height: options.height ?? 220,
		locale: "en-US",
	})
