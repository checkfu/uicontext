import { SlaBadge } from "../../../src/native/SlaBadge.ts"
import { row, screen } from "../demo.ts"

export default screen(row(
	(h) => SlaBadge(h, { clock: { start: "2026-12-07T10:00:00.000Z", due: "2026-12-08T10:00:00.000Z" }, now: "2026-12-07T12:00:00.000Z" }),
	(h) => SlaBadge(h, { clock: { start: "2026-12-06T10:00:00.000Z", due: "2026-12-07T12:40:00.000Z" }, now: "2026-12-07T12:00:00.000Z" }),
	(h) => SlaBadge(h, { clock: { start: "2026-12-05T10:00:00.000Z", due: "2026-12-06T10:00:00.000Z" }, now: "2026-12-07T12:00:00.000Z" }),
))
