import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Approval, ApprovalState } from "../../../../src/Approval.ts"
import { Channel, ChannelMessage } from "../../../../src/Channel.ts"
import { Composer } from "../../../../src/Composer.ts"
import { toggleReaction } from "../../../../src/Reactions.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, space } from "../../../../src/tokens.stylex.ts"
import { ada, ben, members, mira, now, scout } from "../_shared/team.ts"
import { channel, moveApproval } from "../_shared/triage.ts"
import { only } from "../../../../src/Emit.ts"

const styles = stylex.create({
	frame: {
		display: "grid",
		gridTemplateRows: "minmax(0, 1fr) auto",
		blockSize: 560,
		inlineSize: "min(100%, 44rem)",
		overflow: "hidden",
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.panel,
	},
	composer: { padding: space.lg },
})

const Message = UiSchema.TaggedEnum({
	ReactedChannel: { message: Schema.String, emoji: Schema.String, on: Schema.Boolean },
	DismissedChannelMessage: { message: Schema.String },
	EditedChannelMessage: { message: Schema.String, body: Schema.String },
	DeletedChannelMessage: { message: Schema.String },
	MarkedUnread: { message: Schema.String },
	PinnedChannelMessage: { message: Schema.String, on: Schema.Boolean },
	RequestedEditLast: {},
	PickedMove: { choice: Schema.String },
	SentMessage: { text: Schema.String },
})

export const TeamChannel = Html.component({
	name: "TeamChannel",
	model: Schema.Struct({
		messages: Schema.Array(ChannelMessage),
		move: ApprovalState,
		sent: Schema.Number,
		lastRead: Schema.String,
		editRequest: Schema.NullOr(Schema.Struct({ message: Schema.String, request: Schema.String })),
		edits: Schema.Number,
	}),
	message: Message,
}).make({
	init: () => ({ messages: channel, move: { _tag: "Pending" }, sent: 0, lastRead: "c4", editRequest: null, edits: 0 }),
	update: {
		// show each change at once; a real app also sends it to the server
		ReactedChannel: ($, { message, emoji, on }) => $.evolve({
			messages: (all) => all.map((m) => m.id === message ? { ...m, reactions: toggleReaction(m.reactions ?? [], emoji, on, ada.name) } : m),
		}),
		DismissedChannelMessage: ($, { message }) => $.evolve({ messages: (all) => all.filter((m) => m.id !== message) }),
		EditedChannelMessage: ($, { message, body }) => $.evolve({
			messages: (all) => all.map((m) => m.id === message ? { ...m, body, edited: true } : m),
		}),
		// a message with replies leaves a placeholder that keeps its thread; any other one goes
		DeletedChannelMessage: ($, { message }) => $.evolve({
			messages: (all) => all.flatMap((m) => m.id !== message ? [m] : m.replies === undefined ? [] : [{ ...m, body: "", deleted: true }]),
		}),
		// the "New" line moves up to start at this message
		MarkedUnread: ($, { message }) => {
			const at = $.model.messages.findIndex((m) => m.id === message)
			return at < 1 ? $.model : $.evolve({ lastRead: $.model.messages[at - 1]!.id })
		},
		PinnedChannelMessage: ($, { message, on }) => $.evolve({
			messages: (all) => all.map((m) => m.id === message ? { ...m, pinned: on } : m),
		}),
		// Up in an empty composer opens Ada's last message for editing
		RequestedEditLast: ($) => {
			const last = $.model.messages.findLast((m) => m.actor.id === ada.id)
			// each request is new, so pressing Up again reopens it
			return last === undefined
				? $.model
				: $.evolve({ edits: (n) => n + 1, editRequest: { message: last.id, request: `edit-${$.model.edits + 1}` } })
		},
		PickedMove: ($, { choice }) => $.evolve({ move: { _tag: "Answered", choice, actor: ada, at: "2026-12-01T09:48:00Z" } }),
		// ids come from a counter, never from the list's length, which shrinks when a message goes
		SentMessage: ($, { text }) => $.evolve({
			sent: (n) => n + 1,
			messages: (all) => [...all, { id: `ada-${$.model.sent + 1}`, actor: ada, at: "2026-12-01T09:50:00Z", body: text }],
		}),
	},
	view: (h, { messages, move, lastRead, editRequest }) =>
		h.div.attrs(sx(styles.frame)).children(
			Channel(h, {
				key: "triage",
				// Ada last read Scout's question: what came after it is marked New
				props: { label: "#triage", messages, me: ada.id, lastRead, readers: [{ actor: ben, lastRead: "c7" }, { actor: mira, lastRead: "c7" }], now, timeZone: "UTC", typing: [ben], can: ["react", "reply", "edit", "delete", "pin"], ...(editRequest === null ? {} : { editRequest }) },
				onEmit: only({
					RequestedReaction: ({ message, emoji, on }) => Message.ReactedChannel({ message, emoji, on }),
					RequestedDismiss: ({ message }) => Message.DismissedChannelMessage({ message }),
					RequestedEdit: ({ message, body }) => Message.EditedChannelMessage({ message, body }),
					RequestedDelete: ({ message }) => Message.DeletedChannelMessage({ message }),
					RequestedMarkUnread: ({ message }) => Message.MarkedUnread({ message }),
					RequestedPin: ({ message, on }) => Message.PinnedChannelMessage({ message, on }),
				}),
				// Scout's empty message is its approval card, inline in the channel
				renderBody: (message) => message.id !== "c4" ? undefined : Approval(h, {
					key: "move",
					props: { ...moveApproval, actor: scout, can: ["answer"], state: move, timeZone: "UTC", expires: "Expires in 30 min" },
					onEmit: { RequestedPick: ({ choice }) => Message.PickedMove({ choice }) },
				}),
			}),
			h.div.attrs(sx(styles.composer)).children(Composer(h, {
				props: { label: "Message #triage", placeholder: "Message #triage… @ to mention", mentionables: members, editLast: true },
				onEmit: only({ RequestedSend: ({ text }) => Message.SentMessage({ text }), RequestedEditLast: () => Message.RequestedEditLast() }),
			})),
		),
})

export const example = { title: "Team channel", uses: "approval composer" }
