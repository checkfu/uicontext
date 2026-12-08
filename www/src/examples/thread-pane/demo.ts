import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Channel, ChannelMessage } from "../../../../src/Channel.ts"
import { Composer } from "../../../../src/Composer.ts"
import { toggleReaction } from "../../../../src/Reactions.ts"
import { ThreadPane } from "../../../../src/ThreadPane.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner } from "../../../../src/tokens.stylex.ts"
import { ada, members, now } from "../_shared/team.ts"
import { channel, thread } from "../_shared/triage.ts"
import { only } from "../../../../src/Emit.ts"

const styles = stylex.create({
	// the channel and the pane share one row; the pane measures it to choose a side panel or a sheet
	frame: {
		display: "flex",
		blockSize: 560,
		inlineSize: "100%",
		overflow: "hidden",
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.panel,
	},
	channel: { display: "grid", flexGrow: 1, minInlineSize: 0 },
})

const Message = UiSchema.TaggedEnum({
	OpenedThread: { message: Schema.String },
	ClosedThread: {},
	SentReply: { text: Schema.String },
	Reacted: { message: Schema.String, emoji: Schema.String, on: Schema.Boolean },
})

// Each message's replies, by the id of the message that started the thread.
const Replies = Schema.Record(Schema.String, Schema.Array(ChannelMessage))

export const TriageThread = Html.component({
	name: "TriageThread",
	model: Schema.Struct({
		messages: Schema.Array(ChannelMessage),
		replies: Replies,
		open: Schema.NullOr(Schema.String),
		sent: Schema.Number,
	}),
	message: Message,
}).make({
	init: () => ({ messages: channel.slice(0, 3), replies: { c2: thread.slice(1) }, open: "c2", sent: 0 }),
	update: {
		OpenedThread: ($, { message }) => $.evolve({ open: message }),
		ClosedThread: ($) => $.evolve({ open: null }),
		// the reply joins the open thread, and the parent's count and last reply follow
		SentReply: ($, { text }) => {
			const parent = $.model.open
			if (parent === null) return $.model
			const at = now
			const reply: ChannelMessage = { id: `r${$.model.sent + 1}`, actor: ada, at, body: text }
			const replies = [...($.model.replies[parent] ?? []), reply]
			return $.evolve({
				sent: (n) => n + 1,
				replies: (all) => ({ ...all, [parent]: replies }),
				messages: (all) => all.map((m) => m.id !== parent ? m : {
					...m,
					replies: {
						count: replies.length,
						participants: [...new Map(replies.map((r) => [r.actor.id, r.actor])).values()],
						lastAt: at,
					},
				}),
			})
		},
		// a reaction can land on the channel's messages or a thread's replies
		Reacted: ($, { message, emoji, on }) => {
			const react = (m: ChannelMessage) => m.id === message ? { ...m, reactions: toggleReaction(m.reactions ?? [], emoji, on, ada.name) } : m
			return $.evolve({
				messages: (all) => all.map(react),
				replies: (all) => Object.fromEntries(Object.entries(all).map(([k, v]) => [k, v.map(react)])),
			})
		},
	},
	view: (h, { messages, replies, open }) => {
		const parent = messages.find((m) => m.id === open)
		const onEmit = {
			RequestedOpenThread: ({ message }: { readonly message: string }) => Message.OpenedThread({ message }),
			RequestedReaction: ({ message, emoji, on }: { readonly message: string; readonly emoji: string; readonly on: boolean }) =>
				Message.Reacted({ message, emoji, on }),
			RequestedDismiss: () => undefined,
			RequestedEdit: () => undefined, RequestedSave: () => undefined, RequestedDelete: () => undefined, RequestedRetry: () => undefined, RequestedMarkUnread: () => undefined, RequestedPin: () => undefined, RequestedCopyLink: () => undefined, RequestedForward: () => undefined, FinishedEditRequest: () => undefined,
			RequestedAction: () => undefined,
		}
		return h.div.attrs(sx(styles.frame)).children(
			h.div.attrs(sx(styles.channel)).children(Channel(h, {
				key: "triage",
				props: { label: "#triage", agentId: "thread-pane-demo:channel", messages, me: ada.id, now, timeZone: "UTC" },
				onEmit,
			})),
			ThreadPane(h, {
				// open from the start, so in a narrow page it takes over the row rather than opening a modal sheet over the docs
				props: { open: parent !== undefined, title: "Thread", subtitle: "#triage", compactAs: "screen" },
				onEmit: { RequestedClose: () => Message.ClosedThread() },
				slots: {
					content: parent === undefined ? null : Channel(h, {
						key: `thread-${parent.id}`,
						props: {
							label: "Thread replies",
							agentId: "thread-pane-demo:thread",
							messages: [parent, ...(replies[parent.id] ?? [])],
							me: ada.id,
							now,
							timeZone: "UTC",
							thread: true,
						},
						onEmit,
					}),
					composer: Composer(h, {
						key: "reply",
						props: { label: "Reply in thread", agentId: "thread-pane-demo:reply", placeholder: "Reply…", mentionables: members, hints: false },
						onEmit: only({ RequestedSend: ({ text }) => Message.SentReply({ text }) }),
					}),
				},
			}),
		)
	},
})

export const example = { title: "Beside a channel", uses: "channel composer domain reactions" }
