import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Schema } from "effect"
import { CopyActions } from "../../../../src/CopyActions.ts"

const Message = UiSchema.TaggedEnum({ Copied: { id: Schema.String }, CopyFailed: { id: Schema.String } })

// `Copied` comes once the value is on the clipboard, `CopyFailed` when it can't get there: places to show a toast
export const TicketCopy = (h: Html.H<typeof Message.Type>, ticket: { readonly id: string; readonly url: string }) =>
	CopyActions(h, {
		props: {
			label: "Copy",
			items: [
				{ id: "link", label: "Copy link", value: ticket.url, icon: "link", keys: { key: ",", mod: true, shift: true } },
				{ id: "number", label: "Copy ticket number", value: ticket.id, icon: "tag", keys: { key: ".", mod: true } },
			],
		},
		onEmit: { Copied: ({ id }) => Message.Copied({ id }), CopyFailed: ({ id }) => Message.CopyFailed({ id }) },
	})
