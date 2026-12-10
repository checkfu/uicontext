import type { Html } from "effect/ui/html"
import { type PaceRecord, paceOf, TeamPace } from "../../../../src/TeamPace.ts"

// a community bike shop's repair bench: each repair is sized in hours, and each mechanic holds a few
const now = "2026-12-10T17:00:00Z"
const mechanics = [{ id: "ines", name: "Ines Varga" }, { id: "tomas", name: "Tomás Reyes" }, { id: "jun", name: "Jun Abe" }] as const
const day = (back: number, hour = 10) => new Date(Date.parse(now) - back * 86_400_000).toISOString().slice(0, 11) + `${String(hour).padStart(2, "0")}:00:00Z`

// done repairs spread over the last weeks, a few longer than a week; then the open bench
const done: ReadonlyArray<PaceRecord> = Array.from({ length: 34 }, (_, n) => {
	const doneBack = (n * 5) % 41
	const took = [0.3, 1.5, 2, 4, 0.5, 9, 2.5][n % 7]!
	return { id: `r${n}`, state: "done", size: 1 + (n % 4), owner: mechanics[n % 3], startedAt: day(doneBack + took, 9), doneAt: day(doneBack, 16) }
})
const bench: ReadonlyArray<PaceRecord> = [
	{ id: "o1", state: "started", size: 3, owner: mechanics[0], startedAt: day(2) },
	{ id: "o2", state: "started", size: 2, owner: mechanics[1], startedAt: day(1) },
	{ id: "o3", state: "open", size: 4, owner: mechanics[0] },
	{ id: "o4", state: "open", size: 1, owner: mechanics[2] },
	{ id: "o5", state: "open", size: 2 },
	{ id: "o6", state: "dropped", size: 2, owner: mechanics[1] },
]

export const TeamPaceDemo = <M>(h: Html.H<M>) =>
	TeamPace(h, { pace: paceOf([...done, ...bench], now), sizeLabel: "Hours", countLabel: "Repairs" })

export const example = { title: "A repair bench", description: "`paceOf` adds up the bench's repairs: hours closed each week, how long a repair takes, and what each mechanic holds." }
