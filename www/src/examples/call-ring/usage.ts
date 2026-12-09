import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Schema } from "effect"
import { CallRing } from "../../../../src/CallRing.ts"

const Message = UiSchema.TaggedEnum({ Answered: { accept: Schema.Boolean, video: Schema.Boolean } })

export const IncomingCall = (h: Html.H<typeof Message.Type>, caller: { readonly id: string; readonly name: string }) =>
	CallRing(h, {
		props: { direction: "incoming", person: caller, video: true, status: "ringing" },
		onEmit: {
			RequestedAccept: ({ video }) => Message.Answered({ accept: true, video }),
			RequestedDecline: () => Message.Answered({ accept: false, video: false }),
			RequestedCancel: () => undefined,
			RequestedCallAgain: () => undefined,
			RequestedMessage: () => undefined,
			RequestedDismiss: () => undefined,
		},
	})
