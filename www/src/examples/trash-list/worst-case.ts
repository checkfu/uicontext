import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { TrashList } from "../../../../src/TrashList.ts"
import { sx } from "../../../../src/Sx.ts"

// a heading with no spaces, an untitled one, one on its last day and one already past its window,
// in a column as narrow as a phone's
const styles = stylex.create({ column: { inlineSize: 300 } })

const Message = UiSchema.TaggedEnum({ Restored: { id: Schema.String }, Opened: { id: Schema.String } })

export const TrashListWorstCase = (h: Html.H<typeof Message.Type>) =>
	h.div.attrs(sx(styles.column)).children(TrashList(h, {
		label: "Deleted",
		now: "2026-12-10T12:00:00Z",
		entries: [
			{ id: "a", heading: "quarterly_inventory_reconciliation_final_FINAL_v7_do_not_edit.xlsx", meta: "Deleted by Marguerite Okonkwo-Lindqvist", at: "2026-12-10T11:58:00Z" },
			{ id: "b", heading: null, at: "2026-12-01T10:00:00Z" },
			{ id: "c", heading: "Walk-in fridge checklist", meta: "Deleted by Tomas", at: "2026-11-10T18:00:00Z" },
			{ id: "d", heading: "Gone already", at: "2026-10-01T09:00:00Z" },
		],
		onRestore: (id) => Message.Restored({ id }),
		onOpen: (id) => Message.Opened({ id }),
	}))

export const example = { title: "Worst case" }
