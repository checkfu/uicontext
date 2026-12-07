import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import type { ChannelMessage } from "../../../Channel.core.ts"
import { formatTime } from "../../../domain/Time.ts"
import { Avatar } from "../../../native/Avatar.ts"
import { Bubble, BubbleGroup } from "../../../native/Messaging.ts"
import { Reactions } from "../../../native/Reactions.ts"
import { themed, themeOf } from "../../../native/Theme.ts"
import { plain } from "../../shared/plain.ts"

// A conversation's messages on a phone: who wrote each, when, what, its reactions, and a button
// into its thread. A run of messages from one person within five minutes shows their name once.
// A conversation with an agent reads as bubbles. A long press opens the emoji sheet. Plain view
// functions, so a richer native channel can take their place without touching the screens.

const styles = themed((t) => ({
	row: { flexDirection: "row", gap: t.space.md, paddingHorizontal: t.space.lg, paddingTop: t.space.md },
	follow: { paddingTop: t.space.xxs },
	gutter: { width: 32 },
	body: { flex: 1, minWidth: 0, gap: t.space.xxs },
	head: { flexDirection: "row", alignItems: "baseline", gap: t.space.sm },
	name: { ...t.type.cardTitle, color: t.color.fg, flexShrink: 1 },
	time: { ...t.type.meta, color: t.color.faint },
	text: { ...t.type.body, color: t.color.fg },
	muted: { ...t.type.body, color: t.color.muted, fontStyle: "italic" },
	pending: { opacity: 0.6 },
	bubbleRow: { paddingHorizontal: t.space.lg, paddingTop: t.space.sm, gap: t.space.xxs },
	bubbleMine: { alignItems: "flex-end" },
	replies: { flexDirection: "row", alignSelf: "flex-start", alignItems: "center", minHeight: t.density.control, gap: t.space.sm },
	repliesPressed: { opacity: 0.6 },
	repliesText: { ...t.type.control, color: t.color.accent },
	repliesMeta: { ...t.type.meta, color: t.color.faint },
} as const))

const FIVE_MINUTES = 5 * 60 * 1000

/** The message continues the one before it: same author, within five minutes. */
const follows = (message: ChannelMessage, before: ChannelMessage | undefined) =>
	before !== undefined && before.actor.id === message.actor.id && before.deleted !== true &&
	Date.parse(message.at) - Date.parse(before.at) < FIVE_MINUTES

export interface MessageRowOptions<M> {
	/** what a press on a message's replies sends; leave it out in a thread */
	readonly onOpenThread?: ((id: string) => M) | undefined
	/** messages still sending, by id: null while it goes, or why it failed */
	readonly sending?: ReadonlyMap<string, string | null> | undefined
	readonly timeZone?: string | undefined
	/** a conversation with an agent: bubbles, the reader's (`me`) on the end side */
	readonly bubbles?: { readonly me: string; readonly mentions: ReadonlyArray<string> } | undefined
	/** reacting: a chip toggles the reader's reaction; the sheet is open for the `picking` message */
	readonly react?: {
		readonly picking: string | null
		readonly onToggle: (id: string, emoji: string, on: boolean) => M
		readonly onPicker: (id: string, open: boolean) => M
	} | undefined
	/** under the message: where it got to, or who has seen it */
	readonly below?: Native.NoTextInput<M> | undefined
}

/** One message, under `before`: the name and time show unless it continues `before`. */
export const MessageRow = <M>(h: Native.H<M>, message: ChannelMessage, before: ChannelMessage | undefined, options: MessageRowOptions<M>) => {
	const s = styles(themeOf(h))
	const time = (at: string) => formatTime(at, options.timeZone === undefined ? {} : { timeZone: options.timeZone }, { timeStyle: "short" })
	const joined = follows(message, before)
	const state = options.sending?.get(message.id)
	const replies = message.replies
	const open = options.onOpenThread
	const count = replies === undefined ? "" : `${replies.count} ${replies.count === 1 ? "reply" : "replies"}`
	const react = options.react
	const picking = react !== undefined && react.picking === message.id
	const reactions = message.deleted !== true && react !== undefined && ((message.reactions ?? []).length > 0 || picking) &&
		Reactions(h, {
			reactions: message.reactions ?? [],
			onToggle: (emoji, on) => react.onToggle(message.id, emoji, on),
			picker: { id: `react-${message.id}`, open: picking, onOpenChange: (open) => react.onPicker(message.id, open) },
		})
	const thread = replies !== undefined && replies.count > 0 && open !== undefined &&
		Pressable(h, { onPress: open(message.id), props: { pressedStyle: s.repliesPressed } })
			.style(s.replies)
			.prop("role", "button")
			.prop("accessibilityLabel", `${count} to ${message.actor.name}`)
			.children(
				h.text.style(s.repliesText).children(count),
				h.text.style(s.repliesMeta).children(`Last ${time(replies.lastAt)}`),
			)
	const text = message.deleted === true
		? h.text.style(s.muted).children("This message was deleted.")
		: h.text.style(s.text).prop("selectable", true).children(plain(message.body))
	const row = Pressable(h, {
		...(react === undefined || message.deleted === true ? {} : { onLongPress: react.onPicker(message.id, true) }),
		props: { delayLongPress: 400 },
	}).key(message.id).prop("testID", `message-${message.id}`)
	const bubbles = options.bubbles
	if (bubbles !== undefined) {
		const mine = message.actor.id === bubbles.me
		return row
			.style({ ...s.bubbleRow, ...(mine ? s.bubbleMine : {}), ...(state === null ? s.pending : {}) })
			.children(
				!joined && !mine && h.text.style(s.time).children(`${message.actor.name} · ${time(message.at)}`),
				BubbleGroup(h, {
					mine,
					children: message.deleted === true
						? Bubble(h, { mine, children: text })
						: Bubble(h, { mine, tone: "tint", text: plain(message.body), mentions: bubbles.mentions }),
				}),
				reactions,
				thread,
				options.below,
			)
	}
	return row
		.style({ ...s.row, ...(joined ? s.follow : {}), ...(state === null ? s.pending : {}) })
		.children(
			joined
				? h.view.style(s.gutter)
				: Avatar(h, { id: message.actor.id, name: message.actor.name, agent: message.actor.kind === "agent", size: "md", decorative: true }),
			h.view.style(s.body).children(
				!joined &&
					h.view.style(s.head).children(
						h.text.style(s.name).prop("numberOfLines", 1).children(message.actor.name),
						h.text.style(s.time).children(time(message.at)),
					),
				text,
				reactions,
				thread,
				options.below,
			),
		)
}
