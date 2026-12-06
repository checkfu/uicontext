import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Schema } from "effect"
import { only } from "../../../../src/Emit.ts"
import { SearchList } from "../../../../src/SearchList.ts"

const Message = UiSchema.TaggedEnum({ PickedTicket: { id: Schema.String } })

const tickets = [
	{ value: "1042", key: "#1042", label: "Refund for a double charge", detail: "Open · Same requester" },
	{ value: "1038", key: "#1038", label: "Can't sign in after reset", detail: "Pending · Another requester" },
]

export const MergeInto = (h: Html.H<typeof Message.Type>) =>
	SearchList(h, {
		key: "merge",
		props: { label: "Find a ticket", items: tickets },
		onEmit: only({ Picked: ({ value }) => Message.PickedTicket({ id: value }) }),
	})
