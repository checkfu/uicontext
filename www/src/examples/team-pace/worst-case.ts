import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { type PaceRecord, paceOf, TeamPace } from "../../../../src/TeamPace.ts"
import { sx } from "../../../../src/Sx.ts"

// a new team with nothing closed yet, a very long name, work no one holds, and a phone's width
const styles = stylex.create({ column: { inlineSize: 340 } })

const records: ReadonlyArray<PaceRecord> = [
	{ id: "a", state: "started", size: 13, owner: { id: "long", name: "Maximiliana-Bartholomea_Featherstonehaugh-Cholmondeley" }, startedAt: "2026-12-01T09:00:00Z" },
	{ id: "b", state: "open", size: 8 },
	{ id: "c", state: "open" },
]

export const TeamPaceWorstCase = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.column)).children(TeamPace(h, { pace: paceOf(records, "2026-12-10T12:00:00Z") }))

export const example = { title: "Worst case" }
