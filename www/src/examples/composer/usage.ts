import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Schema } from "effect"
import type { Outcome } from "../../../../src/domain/Outcome.ts"
import { Composer } from "../../../../src/Composer.ts"
import { only } from "../../../../src/Emit.ts"

const Message = UiSchema.TaggedEnum({ SentMessage: { text: Schema.String, request: Schema.optional(Schema.String) } })

// `outcome` is your app's answer to the latest send, by its `request`: the box empties at once, one
// message is on its way at a time (a send made meanwhile waits behind it), and Refused puts the words back
export const MessageBox = (h: Html.H<typeof Message.Type>, outcome: Outcome | null) =>
	Composer(h, {
		props: { label: "Message Scout", placeholder: "Ask anything…", outcome },
		onEmit: only({
			RequestedSend: ({ text, request }) => Message.SentMessage({ text, request }),
		}),
	})
