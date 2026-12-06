import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { type BurnDay, BurnChart } from "../../../../src/charts/Burn.ts"
import { sx } from "../../../../src/Sx.ts"

const styles = stylex.create({ wrap: { inlineSize: "min(100%, 44rem)" } })

// a two-week cycle, eight days in: six points came in on the fourth day, and the pace has slipped
export const cycle: ReadonlyArray<BurnDay> = [
	{ date: "2026-11-23", scope: 40, started: 8, completed: 2 },
	{ date: "2026-11-24", scope: 40, started: 12, completed: 5 },
	{ date: "2026-11-25", scope: 40, started: 15, completed: 8 },
	{ date: "2026-11-26", scope: 46, started: 19, completed: 10 },
	{ date: "2026-11-27", scope: 46, started: 22, completed: 13 },
	{ date: "2026-11-30", scope: 46, started: 26, completed: 15 },
	{ date: "2026-12-01", scope: 46, started: 29, completed: 18 },
	{ date: "2026-12-02", scope: 46, started: 31, completed: 21 },
]

export const CycleBurnUp = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.wrap)).children(
		BurnChart(h, { key: "cycle-14", label: "Cycle 14", start: "2026-11-23", end: "2026-12-04", days: cycle, locale: "en-US" }),
	)

export const example = {
	title: "A cycle, behind",
	description: "Six points came in on Thursday and the scope line steps up. Eight working days in, the forecast runs past the last day and says how much would be left. The weekend is flat and doesn't count toward the pace.",
}
