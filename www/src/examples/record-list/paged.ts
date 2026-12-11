import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { RecordList } from "../../../../src/RecordList.ts"
import type { Item } from "../../../../src/Property.ts"
import { sx } from "../../../../src/Sx.ts"
import { issueFields } from "../_shared/issues.ts"
import { only } from "../../../../src/Emit.ts"

// A workspace too big to load at once: the server sends a page at a time, in the view's order (by
// status here), and counts each status. The list asks for the next page as the reader nears the end,
// and each header says the server's count, not what has loaded.

const styles = stylex.create({ frame: { blockSize: 360, inlineSize: "100%" } })

const PAGE = 40
const STATUSES = ["todo", "doing", "done"] as const
const SIZES = { todo: 70, doing: 25, done: 145 }
// the server's records, sorted by status as the view groups them
const server: ReadonlyArray<Item> = STATUSES.flatMap((status) =>
	Array.from({ length: SIZES[status] }, (_, i) => ({
		id: `${status}-${i}`,
		title: `${status === "done" ? "Shipped" : status === "doing" ? "Building" : "Planned"} change ${i + 1}`,
		values: { status, priority: ["urgent", "high", "medium", "low"][i % 4]! },
	})),
).map((item, i) => ({ ...item, prefix: `ENG-${1000 + i}` }))

const Message = UiSchema.TaggedEnum({ RequestedMore: {} })

export const PagedList = Html.component({
	name: "PagedList",
	model: Schema.Struct({ loaded: Schema.Number }),
	message: Message,
}).make({
	init: () => ({ loaded: PAGE }),
	// a real app fetches the next page here and appends it when it arrives
	update: { RequestedMore: ($) => $.evolve({ loaded: (n) => Math.min(server.length, n + PAGE) }) },
	view: (h, { loaded }) =>
		h.div.attrs(sx(styles.frame)).children(
			RecordList(h, {
				props: {
					label: "Issues",
					records: server.slice(0, loaded),
					fields: issueFields,
					columns: [{ key: "priority", at: "start", iconOnly: true }],
					view: { groupBy: "status" },
					more: loaded < server.length,
					totals: SIZES,
				},
				onEmit: only({ RequestedMore: () => Message.RequestedMore() }),
			}),
		),
})

export const example = {
	title: "A page at a time",
	description: "Pass `more` while the server has more, and `totals` for each group's count. The list sends `RequestedMore` once per page as the reader nears the end.",
	stage: "fill",
}
