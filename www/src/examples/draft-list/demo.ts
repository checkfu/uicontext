import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { changeDrafts, Draft, draftHeading, draftPreview, DraftList } from "../../../../src/DraftList.ts"

// what a person left half-written on a support desk: one with a title, one with only notes
const kept: ReadonlyArray<Draft> = [
	{ id: "d2", title: "", body: "Customer can't export invoices from the mobile app.\nAsked for a screen recording.", values: {}, template: null, at: "2026-12-09T09:40:00Z" },
	{ id: "d1", title: "Refund stuck in pending for three days", body: "Order 88-1042. Bank says it was sent.", values: {}, template: null, at: "2026-12-08T16:05:00Z" },
]

const Message = UiSchema.TaggedEnum({ Opened: { id: Schema.String }, Discarded: { id: Schema.String } })

export const DraftListDemo = Html.component({
	name: "DraftListDemo",
	model: Schema.Struct({ drafts: Schema.Array(Draft), opened: Schema.NullOr(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ drafts: kept, opened: null }),
	update: {
		Opened: ($, { id }) => $.evolve({ opened: id }),
		Discarded: ($, { id }) => $.evolve({ drafts: (all) => changeDrafts(all, { _tag: "Discard", ids: [id] }) }),
	},
	view: (h, model) =>
		h.div.children(DraftList(h, {
			label: "Ticket drafts",
			drafts: model.drafts.map((d) => ({ id: d.id, heading: draftHeading(d), preview: draftPreview(d), meta: d.id === model.opened ? "Opened" : d.at.slice(5, 10) })),
			onOpen: (id) => Message.Opened({ id }),
			onDiscard: (id) => Message.Discarded({ id }),
			empty: h.p.children("No drafts left."),
		})),
})

export const example = { title: "Half-written tickets", description: "`changeDrafts` keeps the list; a card opens its draft and its trash throws it away." }
