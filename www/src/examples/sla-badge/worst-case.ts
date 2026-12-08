import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { SlaBadge } from "../../../../src/SlaBadge.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"

// the extremes: due this very minute, a breach of 400 days, a clock that ran out the moment it
// started, and one met at the last second, in a column as narrow as a list cell
const styles = stylex.create({ column: { display: "grid", gap: space.sm, inlineSize: 96, justifyItems: "start" } })

const now = "2026-12-07T12:00:00.000Z"

export const SlaBadgeWorstCase = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.column)).children(
		SlaBadge(h, { clock: { start: "2026-12-07T11:00:00.000Z", due: "2026-12-07T12:00:20.000Z" }, now }),
		SlaBadge(h, { clock: { start: "2025-11-01T12:00:00.000Z", due: "2025-11-02T12:00:00.000Z" }, now }),
		SlaBadge(h, { clock: { start: now, due: now }, now }),
		SlaBadge(h, { clock: { start: "2026-12-06T12:00:00.000Z", due: now, metAt: now }, now, long: true }),
	)

export const example = { title: "Worst case" }
