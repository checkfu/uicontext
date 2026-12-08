import { Image } from "@effect/ui-native/kit/Image"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import type { ChannelMessage } from "../../../Channel.core.ts"
import { formatTime } from "../../../domain/Time.ts"
import { Avatar } from "../../../native/Avatar.ts"
import { Prose } from "../../../native/Prose.ts"
import { Reactions } from "../../../native/Reactions.ts"
import { Button } from "../../../native/Button.ts"
import { Icon } from "../../../native/Icon.ts"
import { themed, themeOf, pressFeedback } from "../../../native/Theme.ts"

// One message in a channel or a thread on a phone: who wrote it, when, what Scout did (its run's
// status), the words, an approval it holds, its reactions, and a button into its thread. A long
// press (or a screen reader's action) opens the emoji to react with. A message only the reader
// can see says so, with Dismiss. A run of messages from one author within five minutes shows the
// name once.

const styles = themed((t) => ({
	row: { flexDirection: "row", gap: t.space.md, paddingHorizontal: t.space.lg, paddingTop: t.space.md },
	follow: { paddingTop: t.space.xxs },
	gutter: { width: 32 },
	body: { flex: 1, minWidth: 0, gap: t.space.xs },
	head: { flexDirection: "row", alignItems: "baseline", gap: t.space.sm },
	name: { ...t.type.cardTitle, color: t.color.fg, flexShrink: 1 },
	time: { ...t.type.meta, color: t.color.faint },
	status: { ...t.type.meta, color: t.color.muted },
	running: { color: t.color.accent },
	private: { ...t.type.meta, color: t.color.muted, fontStyle: "italic" },
	privateRow: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	pending: { opacity: 0.6 },
	failed: { ...t.type.meta, color: t.color.danger },
	replies: { flexDirection: "row", alignSelf: "flex-start", alignItems: "center", minHeight: t.density.control, gap: t.space.sm },
	repliesPressed: { opacity: 0.6 },
	repliesText: { ...t.type.control, color: t.color.accent },
	repliesMeta: { ...t.type.meta, color: t.color.faint },
	reactions: { ...t.type.meta, color: t.color.muted },
	files: { flexDirection: "row", flexWrap: "wrap", gap: t.space.xs, marginTop: t.space.xxs },
	photo: { width: 160, height: 120, borderRadius: t.corner.control, borderCurve: "continuous", borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.raised },
	file: { flexDirection: "row", alignItems: "center", gap: t.space.xs, maxWidth: 240, minHeight: 32, paddingHorizontal: t.space.sm, borderRadius: t.corner.control, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.raised },
	fileName: { ...t.type.meta, color: t.color.fg, flexShrink: 1 },
} as const))

const FIVE_MINUTES = 5 * 60 * 1000

const follows = (message: ChannelMessage, before: ChannelMessage | undefined) =>
	before !== undefined && before.actor.id === message.actor.id && message.status === undefined &&
	Date.parse(message.at) - Date.parse(before.at) < FIVE_MINUTES

/** stable, so a row's accessibility actions don't change on every draw */
const reactAction = [{ name: "react", label: "Add a reaction" }]
const none: ReadonlyArray<{ readonly name: string; readonly label: string }> = []

const marks = { running: "…", succeeded: "✓", failed: "✕", stopped: "■", queued: "…" } as const

export interface MessageRowOptions<M, R = never> {
	/** what a press on the message's replies sends; leave it out in a thread */
	readonly onOpenThread?: ((id: string) => M) | undefined
	/** what Dismiss sends, on a message only the reader can see */
	readonly onDismiss?: ((id: string) => M) | undefined
	/** messages still sending, by id: null while it goes, or why it failed */
	readonly sending?: ReadonlyMap<string, string | null> | undefined
	/** what the message holds below its words: Scout's approval */
	readonly extra?: ((message: ChannelMessage) => Native.NoTextInput<M, R> | undefined) | undefined
	/** what a press on a reaction, or a pick in the sheet, sends; plain counts without it */
	readonly onReact?: ((id: string, emoji: string, on: boolean) => M) | undefined
	/** the message whose emoji sheet is open, and what opening or closing one sends */
	readonly picker?: { readonly open: string | null; readonly onOpenChange: (id: string, open: boolean) => M } | undefined
}

export const MessageRow = <M, R = never>(h: Native.H<M>, message: ChannelMessage, before: ChannelMessage | undefined, options: MessageRowOptions<M, R>) => {
	const s = styles(themeOf(h))
	const time = (at: string) => formatTime(at, {}, { timeStyle: "short" })
	const joined = follows(message, before)
	const state = options.sending?.get(message.id)
	const replies = message.replies
	const open = options.onOpenThread
	const dismiss = options.onDismiss
	const count = replies === undefined ? "" : `${replies.count} ${replies.count === 1 ? "reply" : "replies"}`
	const status = message.status
	const extra = options.extra?.(message)
	const body = message.body.trim()
	const reactions = (message.reactions ?? []).filter((r) => r.count > 0)
	const react = options.onReact
	const picker = options.picker
	// a message still sending can't take reactions yet
	const reactable = react !== undefined && state === undefined
	const pick = reactable && picker !== undefined ? picker.onOpenChange(message.id, true) : undefined
	return Pressable(h, { ...(pick === undefined ? {} : { onLongPress: pick }), props: { delayLongPress: 350 } })
		.key(message.id)
		.style({ ...s.row, ...(joined ? s.follow : {}), ...(state === null ? s.pending : {}) })
		.prop("testID", `message-${message.id}`)
		.prop("accessibilityActions", pick === undefined ? none : reactAction)
		.on("accessibilityAction", ({ actionName }) => (actionName === "react" ? pick : undefined))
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
				status !== undefined &&
					h.text.style({ ...s.status, ...(status.status === "running" ? s.running : {}) })
						.prop("accessibilityLiveRegion", status.status === "running" ? "polite" : "none")
						.children(`${marks[status.status as keyof typeof marks] ?? "·"} ${status.label}${status.detail === undefined ? "" : ` · ${status.detail}`}`),
				body !== "" && Prose(h, { key: `text:${message.id}`, props: { text: body } }),
				(message.attachments ?? []).length > 0 && h.view.style(s.files).prop("role", "list").prop("accessibilityLabel", "Attachments").children(
					...(message.attachments ?? []).map((f) => f.preview !== undefined
						? Image(h, { source: { uri: f.preview }, resizeMode: "cover" }).key(f.id).style(s.photo).prop("accessible", true).prop("accessibilityLabel", f.name)
						: h.view.key(f.id).style(s.file).prop("accessible", true).prop("accessibilityLabel", f.name).children(
							Icon(h, "files", { size: 16, color: themeOf(h).color.muted }),
							h.text.style(s.fileName).prop("numberOfLines", 1).prop("ellipsizeMode", "middle").children(f.name),
						)),
				),
				extra ?? null,
				reactable
					? (reactions.length > 0 || picker?.open === message.id) && Reactions(h, {
						reactions,
						onToggle: (emoji, on) => react(message.id, emoji, on),
						can: ["react"],
						...(picker === undefined ? {} : { picker: { id: `react-${message.id}`, open: picker.open === message.id, onOpenChange: (open) => picker.onOpenChange(message.id, open) } }),
					})
					: reactions.length > 0 && h.text.style(s.reactions).children(reactions.map((r) => `${r.emoji} ${r.count}`).join("  ")),
				message.ephemeral === true &&
					h.view.style(s.privateRow).children(
						h.text.style(s.private).children("Only you can see this"),
						dismiss !== undefined && Button(h, { label: "Dismiss", size: "sm", emphasis: "ghost", onPress: dismiss(message.id) }),
					),
				typeof state === "string" && h.text.style(s.failed).prop("accessibilityLiveRegion", "polite").children(`Not sent: ${state}`),
				replies !== undefined && replies.count > 0 && open !== undefined &&
					Pressable(h, { onPress: open(message.id), props: { ...pressFeedback(s.repliesPressed) } })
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
