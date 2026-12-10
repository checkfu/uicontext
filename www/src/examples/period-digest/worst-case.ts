import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { type DigestRecord, digestOf, PeriodDigest } from "../../../../src/PeriodDigest.ts"
import { sx } from "../../../../src/Sx.ts"

// a title with no spaces, a long one, right-to-left words, records with no key, a week with
// hundreds shipped, one stuck for months, and nothing filed, in a column as narrow as a phone's
const styles = stylex.create({ column: { inlineSize: 300 } })

const now = "2026-12-10T12:00:00Z"
const shipped: ReadonlyArray<DigestRecord> = Array.from({ length: 240 }, (_, i) => ({ id: `s${i}`, meta: `BAKE-${1000 + i}`, title: `Morning batch ${i + 1}`, state: "done", doneAt: `2026-12-0${7 + (i % 3)}T06:00:00Z` }))
const records: ReadonlyArray<DigestRecord> = [
	{ id: "a", title: "ReplaceTheConveyorBeltMotorOnTheSecondLaminatorAtTheCentralCommissaryKitchen", state: "started", startedAt: "2026-12-08T07:00:00Z" },
	{ id: "b", meta: "OPS-2", title: "Move every shop's opening checklist, the cash count, the display case temperatures and the allergen board into one shared list the morning lead signs off on", state: "open", urgent: true },
	{ id: "c", title: "طلبية الكعك لفرع الميناء", state: "started", startedAt: "2026-12-09T07:00:00Z" },
	{ id: "d", meta: "OPS-1", title: "Rewire the old oven room", state: "started", startedAt: "2026-08-03T07:00:00Z" },
	...shipped,
]

export const PeriodDigestWorstCase = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.column)).children(PeriodDigest(h, {
		digest: digestOf(records, { start: "2026-12-07", end: "2026-12-13" }, now),
		summary: "A long week: the central kitchen ran double shifts while the laminator was down, and every shop took on part of its pastry. The oven room is still waiting on the electrician.",
	}))

export const example = { title: "Worst case" }
