import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import type { Actor } from "../../../../src/domain/Actor.ts"
import { Outcome } from "../../../../src/domain/Outcome.ts"
import { Composer } from "../../../../src/Composer.ts"
import { Conversation, ConversationMessage } from "../../../../src/Conversation.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"
import { only } from "../../../../src/Emit.ts"

const styles = stylex.create({
	frame: { display: "grid", gap: space.xl, inlineSize: "min(100%, 36rem)" },
})

const me: Actor = { id: "ada", name: "Ada Lovelace", kind: "person" }
const scout: Actor = { id: "scout", name: "Scout", kind: "agent" }
// who "@" offers: the channel's members and its agent
const members: ReadonlyArray<Actor> = [
	scout,
	{ id: "ben", name: "Ben Okafor", kind: "person" },
	{ id: "mira", name: "Mira Patel", kind: "person" },
	me,
]

const Message = UiSchema.TaggedEnum({
	SentMessage: {
		text: Schema.String,
		files: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String, size: Schema.Number, type: Schema.String })),
		request: Schema.optional(Schema.String),
	},
	RequestedStopScout: {},
})

export const AskAgent = Html.component({
	name: "AskAgent",
	model: Schema.Struct({ sent: Schema.Array(ConversationMessage), outcome: Schema.NullOr(Outcome), running: Schema.Boolean }),
	message: Message,
}).make({
	// Scout is still working on the last request, so the send button starts as Stop
	init: () => ({ sent: [], outcome: null, running: true }),
	update: {
		// The app takes the message: `outcome` names its request, and the composer lets go of the words it kept to put back
		SentMessage: ($, { text, files, request }) =>
			$.evolve({
				// a real app stamps the time where it stores the message; the example counts minutes
				sent: (sent) => [
					...sent,
					{
						id: `m${sent.length + 1}`,
						actor: me,
						at: `2026-12-01T09:${String(40 + sent.length).padStart(2, "0")}:00Z`,
						body: text,
						// the files sent with it show as chips; a real app links each to where it uploaded it
						attachments: files,
					},
				],
				outcome: request === undefined ? null : { _tag: "Accepted", request },
			}),
		RequestedStopScout: ($) => $.evolve({ running: false }),
	},
	view: (h, { sent, outcome, running }) =>
		h.div.attrs(sx(styles.frame)).children(
			sent.length > 0 && Conversation(h, { messages: sent, me: me.id, label: "Sent messages" }),
			Composer(h, {
				props: {
					label: "Message Scout",
					placeholder: "Ask Scout to triage, draft or look something up… @ to mention",
					modes: [
						{ id: "agent", label: "Agent" },
						{ id: "ask", label: "Ask" },
					],
					attachments: true,
					mentionables: members,
					running,
					outcome,
				},
				onEmit: only({
					// `mentions` lists who the message names, to notify them or start the agent
					RequestedSend: ({ text, files, request }) =>
						Message.SentMessage({ text, files: (files ?? []).map(({ id, name, size, type }) => ({ id, name, size, type })), request }),
					RequestedStop: () => Message.RequestedStopScout(),
				}),
			}),
		),
})

export const example = { title: "Modes and files", uses: "conversation" }
