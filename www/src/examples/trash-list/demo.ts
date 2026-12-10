import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { TrashList, type TrashEntry } from "../../../../src/TrashList.ts"

// a kitchen's shared notes: three deleted this month, one on its last day
const now = "2026-12-10T12:00:00Z"
const deleted: ReadonlyArray<TrashEntry> = [
	{ id: "menu", heading: "Spring menu", meta: "Deleted by Ines", at: "2026-12-09T17:20:00Z" },
	{ id: "prep", heading: "Prep list for Saturday", meta: "Deleted by Tomas", at: "2026-11-21T08:05:00Z" },
	{ id: "old", heading: "Supplier phone numbers", meta: "Deleted by Ines", at: "2026-11-11T09:00:00Z" },
]

const Message = UiSchema.TaggedEnum({ Restored: { id: Schema.String }, Deleted: { id: Schema.String } })

export const TrashListDemo = Html.component({
	name: "TrashListDemo",
	model: Schema.Struct({ gone: Schema.Array(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ gone: [] }),
	update: {
		Restored: ($, { id }) => $.evolve({ gone: (all) => [...all, id] }),
		Deleted: ($, { id }) => $.evolve({ gone: (all) => [...all, id] }),
	},
	view: (h, model) =>
		h.div.children(TrashList(h, {
			label: "Deleted notes",
			entries: deleted.filter((e) => !model.gone.includes(e.id)),
			now,
			onRestore: (id) => Message.Restored({ id }),
			onDelete: (id) => Message.Deleted({ id }),
			empty: h.p.children("Nothing deleted."),
		})),
})

export const example = { title: "Deleted notes", description: "Each note can come back for 30 days; the one on its last day says so." }
