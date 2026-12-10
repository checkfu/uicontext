import type { BurnDay } from "../../../../src/charts/Burn.ts"
import type { CycleBreakdown, CycleEntry } from "../../../../src/domain/Cycle.ts"

// a small app team's two-week cycles around the holidays, sized in points
export const now = "2026-12-10T15:00:00Z"

export const cycles: ReadonlyArray<CycleEntry> = [
	{ id: "c16", number: 16, start: "2027-01-04", end: "2027-01-15", capacity: 26, totals: { scope: 6, started: 0, completed: 0 } },
	{ id: "c15", number: 15, name: "Holiday freeze", start: "2026-12-21", end: "2027-01-01", capacity: 10, totals: { scope: 8, started: 0, completed: 0 } },
	{ id: "c14", number: 14, start: "2026-12-07", end: "2026-12-18", capacity: 26, totals: { scope: 29, started: 7, completed: 11 } },
	{ id: "c13", number: 13, start: "2026-11-23", end: "2026-12-04", capacity: 26, totals: { scope: 24, started: 0, completed: 22 } },
]

export const days: ReadonlyArray<BurnDay> = [
	{ date: "2026-12-07", scope: 24, started: 4, completed: 0 },
	{ date: "2026-12-08", scope: 24, started: 9, completed: 3 },
	{ date: "2026-12-09", scope: 27, started: 14, completed: 7 },
	{ date: "2026-12-10", scope: 29, started: 18, completed: 11 },
]

export const breakdowns: ReadonlyArray<CycleBreakdown> = [
	{
		id: "people",
		label: "People",
		rows: [
			{ id: "noor", label: "Noor Haddad", mark: "NH", done: 6, total: 11 },
			{ id: "otto", label: "Otto Lind", mark: "OL", done: 3, total: 9 },
			{ id: "ama", label: "Ama Owusu", mark: "AO", done: 2, total: 6 },
			{ id: "none", label: "No one", mark: "–", done: 0, total: 3 },
		],
	},
	{
		id: "labels",
		label: "Labels",
		rows: [
			{ id: "bug", label: "Bug", mark: "●", color: "#e5484d", done: 4, total: 7 },
			{ id: "polish", label: "Polish", mark: "●", color: "#3e9b4f", done: 5, total: 12 },
			{ id: "offline", label: "Offline mode", mark: "●", color: "#8e4ec6", done: 2, total: 10 },
		],
	},
	{ id: "priority", label: "Priority", rows: [{ id: "high", label: "High", done: 5, total: 9 }, { id: "medium", label: "Medium", done: 4, total: 12 }, { id: "low", label: "Low", done: 2, total: 8 }] },
]
