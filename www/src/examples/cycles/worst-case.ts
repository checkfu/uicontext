import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { CyclePanel, CycleTimeline } from "../../../../src/Cycles.ts"
import type { CycleEntry } from "../../../../src/domain/Cycle.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"

// a very long name, far over capacity, nothing planned, no capacity at all, at a phone's width
const styles = stylex.create({ column: { inlineSize: 340, display: "grid", gap: space.xxl } })
const now = "2026-12-10T12:00:00Z"
const cycles: ReadonlyArray<CycleEntry> = [
	{ id: "b", number: 9, start: "2026-12-14", end: "2026-12-25", totals: { scope: 0, started: 0, completed: 0 } },
	{ id: "a", number: 8, name: "Stabilise the offline sync engine before the year-end release train leaves", start: "2026-12-01", end: "2026-12-12", capacity: 10, totals: { scope: 48, started: 20, completed: 2 } },
]

export const CyclesWorstCase = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.column)).children(
		CycleTimeline(h, { label: "Cycles", cycles, now }),
		CyclePanel(h, { cycle: cycles[1]!, now, days: [], breakdowns: [{ id: "people", label: "People", rows: [] }] }),
	)

export const example = { title: "Worst case" }
