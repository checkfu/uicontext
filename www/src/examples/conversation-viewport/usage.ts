import type { Html } from "effect/ui/html"
import { ConversationViewport } from "../../../../src/ConversationViewport.ts"
import { Conversation, type ConversationMessage } from "../../../../src/Conversation.ts"

// Put the transcript in the `content` slot and keep the composer outside the scroll area.
// `latest` is the id of the reader's own newest message: when it changes, the view jumps down.
// `loading` keeps Jump to latest hidden until the first message is here, and the `Following` event
// says when the newest is in view. `openAt` names any row to open at instead, a third of the way down.
export const Transcript = <M>(h: Html.H<M>, messages: ReadonlyArray<ConversationMessage>, me: string) =>
	ConversationViewport(h, {
		props: {
			label: "Conversation with Scout",
			maxHeight: 480,
			latest: messages.filter((m) => m.actor.id === me).at(-1)?.id,
		},
		slots: { content: Conversation(h, { messages, me }) },
	})
