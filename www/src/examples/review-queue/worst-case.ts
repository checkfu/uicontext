import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { type QueueItem, ReviewQueue } from "../../../../src/ReviewQueue.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"
import { germanLabel, longTitle } from "../_shared/worst-data.ts"

export const example = {
	title: "Worst case",
	description: "A long title and repository, every stage, a year-old pull request, 120 waiting, and an empty view.",
}

const states = ["open", "open", "open", "draft", "merged", "closed"] as const
const reviews = [undefined, "changes", "approved", undefined, undefined, undefined] as const
const items: ReadonlyArray<QueueItem> = [
	{ id: "long", title: longTitle, repository: `${germanLabel}/${germanLabel}`, number: 120_431, author: germanLabel, state: "open", requested: ["Rosa"], checks: "failed", updated: "2025-11-02T10:00:00Z", unread: true },
	...states.map((state, i) => ({ id: `s${i}`, title: `${germanLabel} ${i}`, repository: "fieldwork/web", number: 400 + i, author: "Sam", state, ...(reviews[i] === undefined ? {} : { review: reviews[i] }), requested: ["Rosa"], updated: "2026-12-10T09:59:30Z" })),
	...Array.from({ length: 120 }, (_, i) => ({ id: `w${i}`, title: `Bump dependency ${i + 1}`, repository: "fieldwork/api", number: 1000 + i, author: "Agent", state: "open" as const, requested: ["Rosa"], checks: "passed" as const, updated: "2026-12-01T09:00:00Z" })),
]

const Message = UiSchema.TaggedEnum({ Did: {} })
const styles = stylex.create({ rows: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 20rem), 1fr))", gap: space.xl, minWidth: 0, maxBlockSize: 520, overflow: "auto", overscrollBehavior: "contain" } })

export const Worst = Html.component({ name: "ReviewQueueWorst", model: Schema.Struct({}), message: Message }).make({
	init: () => ({}),
	update: { Did: ($) => $.model },
	view: (h) => h.div.attrs(sx(styles.rows)).children(
		ReviewQueue(h, { key: "busy", items, me: "Rosa", view: "review", now: "2026-12-10T10:00:00Z", selected: "long", onView: () => Message.Did(), onOpen: () => Message.Did() }),
		ReviewQueue(h, { key: "none", items: [], me: "Rosa", view: "created", now: "2026-12-10T10:00:00Z", onView: () => Message.Did(), onOpen: () => Message.Did() }),
	),
})
