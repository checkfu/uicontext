import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import type { ChannelMessage } from "../../../Channel.core.ts"
import { formatTime } from "../../../domain/Time.ts"
import { Avatar } from "../../../native/Avatar.ts"
import { themed, themeOf } from "../../../native/Theme.ts"

// A conversation's messages on a phone: who wrote each, when, what, and a button into its thread.
// A run of messages from one person within five minutes shows their name once. Plain view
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
	failed: { ...t.type.meta, color: t.color.danger },
	replies: { flexDirection: "row", alignSelf: "flex-start", alignItems: "center", minHeight: t.density.control, gap: t.space.sm },
	repliesPressed: { opacity: 0.6 },
	repliesText: { ...t.type.control, color: t.color.accent },
	repliesMeta: { ...t.type.meta, color: t.color.faint },
} as const))

/** Markdown as a phone shows it for now: the words, without the marks. */
export const plain = (body: string) =>
	body
		.replace(/```[a-z]*\n?/gu, "")
		.replace(/\*\*(.+?)\*\*/gu, "$1")
		.replace(/(^|\W)[*_](.+?)[*_](?=\W|$)/gu, "$1$2")
		.replace(/`([^`]+)`/gu, "$1")
		.replace(/\[([^\]]+)\]\([^)]+\)/gu, "$1")
		.replace(/^#+\s+/gmu, "")
		.replace(/^>\s?/gmu, "")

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
	return h.view
		.key(message.id)
		.style({ ...s.row, ...(joined ? s.follow : {}), ...(state === null ? s.pending : {}) })
		.prop("testID", `message-${message.id}`)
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
				message.deleted === true
					? h.text.style(s.muted).children("This message was deleted.")
					: h.text.style(s.text).prop("selectable", true).children(plain(message.body)),
				typeof state === "string" && h.text.style(s.failed).prop("accessibilityLiveRegion", "polite").children(`Not sent: ${state}`),
				replies !== undefined && replies.count > 0 && open !== undefined &&
					Pressable(h, { onPress: open(message.id), props: { pressedStyle: s.repliesPressed } })
						.style(s.replies)
						.prop("role", "button")
						.prop("accessibilityLabel", `${count} to ${message.actor.name}`)
						.children(
							h.text.style(s.repliesText).children(count),
							h.text.style(s.repliesMeta).children(`Last ${time(replies.lastAt)}`),
						),
			),
		)
}
