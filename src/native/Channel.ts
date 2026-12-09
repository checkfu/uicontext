import { Pressable } from "@effect/ui-native/kit/Pressable"
import { Open } from "@effect/ui-native/kit/Linking"
import { ProseLine } from "./Prose.ts"
import { VirtualList } from "@effect/ui-native/kit/VirtualList"
import * as Native from "@effect/ui-native/Native"
import { Command, Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import {
	actionable,
	actionsOf,
	canDelete,
	canEdit,
	canReact,
	canReply,
	canForward,
	canLink,
	canPin,
	canSave,
	type ChannelMessage,
	ChannelEventFields,
	ChannelProps,
	channelDays,
	channelNow,
	findMessage,
	firstUnread,
	readersAt,
	uniqueMessages,
} from "../Channel.core.ts"
import type { Grouped } from "../Conversation.core.ts"
import { formatTime, relativeTime } from "../domain/Time.ts"
import { linkHost } from "../domain/MessageCard.ts"
import { labels, localeRead } from "../locale/labels.ts"
import { localeSource } from "../locale/key.ts"
import { channelLabels } from "../locale/en/channel.ts"
import { themeSource } from "../theme/key.ts"
import { CopyText } from "../Clipboard.ts"
import { Avatar } from "./Avatar.ts"
import { Button } from "./Button.ts"
import { deviceClipboard } from "./Clipboard.ts"
import { Reactions } from "./Reactions.ts"
import { Receipt, SeenBy } from "./ReadReceipts.ts"
import { Sheet } from "./Sheet.ts"
import { alpha, themed, themeOf, pressFeedback } from "./Theme.ts"
import { a11yState } from "./AccessibilityState.ts"
import type { MessageAttachment } from "../Conversation.core.ts"
import { PathIcon } from "./Icon.ts"


export { ChannelEvents, ChannelProps } from "../Channel.core.ts"

/**
 * The channel's props on a phone, and `earlier`: older messages the app can still load. The list
 * asks for them (`RequestedEarlier`) when the reader scrolls to the top, and keeps their place as
 * they arrive above.
 */
export const ChannelNativeProps = /* @__PURE__ */ Schema.Struct({
	...ChannelProps.fields,
	earlier: Schema.optional(Schema.Boolean),
	/** newer messages the app can still load, as in a window around a linked message: the end asks (`RequestedLater`), and the list doesn't follow it */
	later: Schema.optional(Schema.Boolean),
})
export type ChannelNativeProps = typeof ChannelNativeProps.Type
export const ChannelNativeEvents = /* @__PURE__ */ UiSchema.TaggedEnum({ ...ChannelEventFields, RequestedEarlier: {}, RequestedLater: {} })
export type ChannelNativeEvents = typeof ChannelNativeEvents.Type

const { t } = labels(channelLabels)

// A channel on a phone: the same timeline, rules and requests as the browser's Channel, from
// ../Channel.core.ts. Messages sit in a virtual list under day labels, opening at the newest; a "New"
// line marks the first unread one. A run from one person shares a name line. Reactions sit under a
// message as chips; a thread shows its replies and opens it. A long press opens the message's actions as
// a sheet: quick reactions, reply in thread, copy text, save, edit, mark unread, delete and the app's own;
// the text isn't selectable, so a long press is the sheet's alone. Put it in `ChatScreen`
// (./Conversation.ts) to pin a composer under it.
//
//   Channel(h, { props: { label: "#triage", messages, me: me.id }, onEmit: { RequestedReaction: (r) => ..., RequestedOpenThread: (t) => ... } })

const ChannelMessages = UiSchema.TaggedEnum({
	LongPressed: { message: Schema.String },
	ClosedSheet: {},
	PressedReaction: { message: Schema.String, emoji: Schema.String, on: Schema.Boolean },
	ToggledPicker: { message: Schema.String, open: Schema.Boolean },
	PressedReplies: { message: Schema.String },
	PressedThreadLink: { message: Schema.String },
	PressedLinkPreview: { url: Schema.String },
	PickedEdit: { message: Schema.String },
	ChangedEditDraft: { draft: Schema.String },
	SubmittedEdit: {},
	CancelledEdit: {},
	PickedSave: { message: Schema.String, on: Schema.Boolean },
	PickedDelete: { message: Schema.String },
	PickedMarkUnread: { message: Schema.String },
	PickedPin: { message: Schema.String, on: Schema.Boolean },
	PickedCopyLink: { message: Schema.String },
	PickedCopyText: { message: Schema.String },
	PickedForward: { message: Schema.String },
	PickedAction: { message: Schema.String, action: Schema.String },
	PressedRetry: { message: Schema.String },
	PressedDismiss: { message: Schema.String },
	ScrolledList: { atStart: Schema.Boolean, atEnd: Schema.Boolean, height: Schema.Number, length: Schema.Number, scrolling: Schema.Boolean },
})

const ChannelModel = Schema.Struct({
	/** the message whose actions sheet is open */
	sheet: Schema.NullOr(Schema.String),
	/** the message whose emoji sheet is open */
	picker: Schema.NullOr(Schema.String),
	/** the reader's own message open for editing, with the text so far */
	editing: Schema.NullOr(Schema.Struct({ message: Schema.String, draft: Schema.String })),
	/** whether the list was at its newest, and how tall it was then */
	/** whether the newest is held in view: set as the reader scrolls, kept while the list shortens */
	seen: Schema.Struct({ pinned: Schema.Boolean, height: Schema.Number }),
	/** the newest kept in view after the list shrank, as for the keyboard: how many times, and where its end was */
	follow: Schema.Struct({ times: Schema.Number, offset: Schema.Number }),
	/** the first message when the list last asked for earlier ones, so it asks once for each page */
	asked: Schema.NullOr(Schema.String),
	/** the last message when the list last asked for later ones */
	askedLater: Schema.NullOr(Schema.String),
})

/** The tallest and widest a picture or video shows in a message, in points. */
const MEDIA = { height: 260, width: 280 } as const
/** A play mark: a triangle on the icon grid. */
const PLAY = "M8 5v14l11-7z"

/** A picture or video's box from its known size: its own shape, within MEDIA; 16:10 (16:9 for video) when unknown. */
const mediaSize = (width: number | undefined, height: number | undefined, video: boolean) => {
	const ratio = width !== undefined && height !== undefined && width > 0 && height > 0 ? width / height : video ? 16 / 9 : 16 / 10
	return { aspectRatio: ratio, width: Math.min(MEDIA.width, Math.round(MEDIA.height * ratio)) }
}

// a link's picture: the platform's image view, clipped by its frame
const picture = Native.defineView(() => new Native.Element<any, never, {}, "linkPicture">("linkPicture"), {
	viewName: "RCTImageView",
	defaults: { resizeMode: "cover", overflow: "hidden" },
})

const styles = themed((t) => ({
	list: { flex: 1 },
	listBody: { paddingVertical: t.space.md },
	start: { ...t.type.body, color: t.color.muted, paddingHorizontal: t.space.lg, paddingVertical: t.space.lg },
	earlier: { ...t.type.meta, color: t.color.faint, textAlign: "center", paddingVertical: t.space.md },
	day: { flexDirection: "row", alignItems: "center", gap: t.space.md, paddingHorizontal: t.space.lg, paddingTop: t.space.lg, paddingBottom: t.space.xs },
	dayRule: { flex: 1, height: t.stroke.hairline, backgroundColor: t.color.line },
	dayText: { ...t.type.meta, fontWeight: t.weight.semibold, color: t.color.muted },
	unread: { flexDirection: "row", alignItems: "center", gap: t.space.md, paddingHorizontal: t.space.lg, paddingVertical: t.space.xs },
	unreadRule: { flex: 1, height: t.stroke.hairline, backgroundColor: t.color.danger },
	unreadText: { ...t.type.meta, fontWeight: t.weight.semibold, color: t.color.danger },
	row: { flexDirection: "row", gap: t.space.md, paddingHorizontal: t.space.lg, paddingTop: t.space.xxs, paddingBottom: t.space.xxs },
	rowFirst: { paddingTop: t.space.md },
	rowPressed: { backgroundColor: t.color.hover },
	mentioned: { backgroundColor: alpha(t.color.warning, 0.08), borderStartWidth: 2, borderColor: t.color.warning },
	// the message a link led to
	linked: { backgroundColor: alpha(t.color.info, 0.08), borderStartWidth: 2, borderColor: t.color.info },
	pending: { opacity: 0.55 },
	gutter: { width: 36, alignItems: "center" },
	main: { flex: 1, minWidth: 0, gap: t.space.xs },
	head: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", gap: t.space.sm },
	name: { ...t.type.control, fontSize: t.font.base, fontWeight: t.weight.semibold, color: t.color.fg },
	agentName: { color: t.color.agent },
	meta: { ...t.type.meta, color: t.color.faint },
	marks: { ...t.type.meta, color: t.color.muted },
	status: { ...t.type.meta, color: t.color.muted },
	body: { ...t.type.body, fontSize: 16, lineHeight: 23, color: t.color.fg },
	deleted: { ...t.type.body, color: t.color.faint, fontStyle: "italic" },
	from: { ...t.type.meta, color: t.color.muted },
	quote: { gap: 2, marginTop: t.space.xxs, paddingStart: t.space.md, borderStartWidth: 3, borderColor: t.color.line },
	quoteHead: { ...t.type.meta, color: t.color.faint },
	quoteBody: { ...t.type.body, color: t.color.fg },
	card: { gap: t.space.xs, padding: t.space.md, borderWidth: t.stroke.hairline, borderColor: t.color.line, borderRadius: t.corner.control, backgroundColor: t.color.panel },
	cardSuccess: { borderStartWidth: 3, borderStartColor: t.color.success },
	cardDanger: { borderStartWidth: 3, borderStartColor: t.color.danger },
	cardWarning: { borderStartWidth: 3, borderStartColor: t.color.warning },
	cardInfo: { borderStartWidth: 3, borderStartColor: t.color.info },
	cardTitle: { ...t.type.control, fontSize: t.font.base, fontWeight: t.weight.semibold, color: t.color.fg },
	cardText: { ...t.type.body, color: t.color.muted },
	field: { flexDirection: "row", gap: t.space.sm },
	fieldLabel: { ...t.type.meta, color: t.color.faint, minWidth: 72 },
	fieldValue: { ...t.type.meta, color: t.color.fg, flex: 1 },
	actions: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
	link: { flexDirection: "row", gap: t.space.md, padding: t.space.md, borderStartWidth: 3, borderColor: t.color.line, backgroundColor: t.color.raised, borderRadius: t.corner.control },
	linkPressed: { opacity: 0.7 },
	linkBody: { flex: 1, minWidth: 0, gap: 2 },
	pendingBar: { height: 10, borderRadius: t.corner.pill, backgroundColor: t.color.line, marginVertical: 3 },
	linkPicture: { width: 56, height: 56, borderRadius: t.corner.control, backgroundColor: t.color.line },
	linkTitle: { ...t.type.control, fontSize: t.font.base, color: t.color.info },
	linkText: { ...t.type.meta, color: t.color.muted },
	file: { ...t.type.meta, color: t.color.muted },
	media: { maxWidth: "100%", overflow: "hidden", borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.raised, alignItems: "center", justifyContent: "center" },
	mediaPicture: { position: "absolute", top: 0, start: 0, end: 0, bottom: 0 },
	play: { width: 44, height: 44, borderRadius: 22, backgroundColor: "rgba(0, 0, 0, 0.55)", alignItems: "center", justifyContent: "center" },
	replies: { flexDirection: "row", alignItems: "center", gap: t.space.sm, alignSelf: "flex-start", minHeight: t.density.control },
	repliesText: { ...t.type.control, color: t.color.info, fontWeight: t.weight.semibold },
	repliesMeta: { ...t.type.meta, color: t.color.faint },
	faces: { flexDirection: "row", gap: 2 },
	ephemeral: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	input: {
		...t.type.body,
		fontSize: 16,
		lineHeight: undefined,
		color: t.color.fg,
		backgroundColor: t.color.panel,
		minHeight: t.density.control,
		maxHeight: 200,
		paddingHorizontal: t.space.lg,
		paddingVertical: t.space.sm,
		borderWidth: t.stroke.control,
		borderColor: t.color.controlLine,
		borderRadius: t.corner.control,
		textAlignVertical: "top",
	},
	typing: { ...t.type.meta, color: t.color.muted, paddingHorizontal: t.space.lg, paddingVertical: t.space.sm },
	quick: { flexDirection: "row", justifyContent: "space-around", paddingBottom: t.space.md },
	quickChoice: { width: 52, height: 52, borderRadius: 26, alignItems: "center", justifyContent: "center", backgroundColor: t.color.hover },
	quickText: { fontSize: 26, lineHeight: 32 },
	option: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row, paddingHorizontal: t.space.md, borderRadius: t.corner.control },
	optionPressed: { backgroundColor: t.color.hover },
	optionText: { ...t.type.control, fontSize: t.font.lg, color: t.color.fg, flex: 1 },
	danger: { color: t.color.danger },
	options: { marginHorizontal: -t.space.md },
} as const))

const typingWords = (h: object, names: ReadonlyArray<string>) =>
	names.length === 1
		? t(h, "channel.isTyping", { name: names[0]! })
		: names.length === 2
			? t(h, "channel.twoTyping", { name: names[0]!, other: names[1]! })
			: t(h, "channel.manyTyping", { name: names[0]!, others: String(names.length - 1) })

export const Channel = Native.component({
	name: "Channel",
	props: ChannelNativeProps,
	model: ChannelModel,
	message: ChannelMessages,
	events: ChannelNativeEvents,
	reads: { locale: localeSource, theme: themeSource },
}).make({
	init: () => ({ sheet: null, picker: null, editing: null, seen: { pinned: false, height: 0 }, follow: { times: 0, offset: 0 }, asked: null, askedLater: null }),
	update: ($, message) => {
		const props = $.props
		const closed = { sheet: null, picker: null }
		return ChannelMessages.match(message, {
			LongPressed: ({ message: id }) => {
				const found = findMessage(props, id)
				return found === undefined || !actionable(found) || $.model.editing !== null ? $.model : $.evolve({ sheet: id, picker: null })
			},
			ClosedSheet: () => $.evolve(closed),
			PressedReaction: ({ message: id, emoji, on }) =>
				!canReact(props) || findMessage(props, id) === undefined ? $.model : $.evolve(closed).emit(ChannelNativeEvents.RequestedReaction({ message: id, emoji, on })),
			ToggledPicker: ({ message: id, open }) => (open && canReact(props) ? $.evolve({ sheet: null, picker: id }) : $.evolve(closed)),
			PressedReplies: ({ message: id }) =>
				!canReply(props) || findMessage(props, id) === undefined ? $.model : $.evolve(closed).emit(ChannelNativeEvents.RequestedOpenThread({ message: id })),
			PressedThreadLink: ({ message: id }) => $.emit(ChannelNativeEvents.RequestedOpenThread({ message: id })),
			PressedLinkPreview: ({ url }) => $.run(Open.make({ url }).pipe(Command.asNoop)),
			PickedEdit: ({ message: id }) => {
				const found = findMessage(props, id)
				return found === undefined || !canEdit(props, found) ? $.evolve(closed) : $.evolve({ ...closed, editing: { message: id, draft: found.body } })
			},
			ChangedEditDraft: ({ draft }) => ($.model.editing === null ? $.model : $.evolve({ editing: { message: $.model.editing.message, draft } })),
			SubmittedEdit: () => {
				const editing = $.model.editing
				if (editing === null) return $.model
				const body = editing.draft.trim()
				if (body === "") return $.model
				const done = $.evolve({ editing: null })
				return body === findMessage(props, editing.message)?.body.trim() ? done : done.emit(ChannelNativeEvents.RequestedEdit({ message: editing.message, body }))
			},
			CancelledEdit: () => $.evolve({ editing: null }),
			PickedSave: ({ message: id, on }) =>
				canSave(props) && findMessage(props, id) !== undefined ? $.evolve(closed).emit(ChannelNativeEvents.RequestedSave({ message: id, on })) : $.model,
			PickedForward: ({ message: id }) => {
				const found = findMessage(props, id)
				return found !== undefined && canForward(props, found) ? $.evolve(closed).emit(ChannelNativeEvents.RequestedForward({ message: id })) : $.model
			},
			PickedCopyLink: ({ message: id }) => {
				const found = findMessage(props, id)
				return found !== undefined && canLink(props, found) ? $.evolve(closed).emit(ChannelNativeEvents.RequestedCopyLink({ message: id })) : $.model
			},
			PickedCopyText: ({ message: id }) => {
				const found = findMessage(props, id)
				return found === undefined ? $.model : $.evolve(closed).run(CopyText.make({ text: found.body }).pipe(Command.map(() => Component.noop)))
			},
			PickedPin: ({ message: id, on }) => {
				const found = findMessage(props, id)
				return found !== undefined && canPin(props, found) ? $.evolve(closed).emit(ChannelNativeEvents.RequestedPin({ message: id, on })) : $.model
			},
			PickedDelete: ({ message: id }) => {
				const found = findMessage(props, id)
				return found !== undefined && canDelete(props, found) ? $.evolve(closed).emit(ChannelNativeEvents.RequestedDelete({ message: id })) : $.model
			},
			PickedMarkUnread: ({ message: id }) =>
				findMessage(props, id) === undefined ? $.model : $.evolve(closed).emit(ChannelNativeEvents.RequestedMarkUnread({ message: id })),
			PickedAction: ({ message: id, action }) => {
				const found = findMessage(props, id)
				return found !== undefined && actionsOf(found).some((a) => a.id === action) ? $.evolve(closed).emit(ChannelNativeEvents.RequestedAction({ message: id, action })) : $.model
			},
			PressedRetry: ({ message: id }) => (findMessage(props, id)?.delivery === "failed" ? $.emit(ChannelNativeEvents.RequestedRetry({ message: id })) : $.model),
			PressedDismiss: ({ message: id }) => (findMessage(props, id)?.ephemeral === true ? $.emit(ChannelNativeEvents.RequestedDismiss({ message: id })) : $.model),
			// the keyboard (or a growing composer) shortens the list while the newest is in view: it stays
			// in view. The list's top would stay put, so it scrolls to where its end now is. The keyboard
			// shortens it in steps as it rises, each before the last scroll lands: only the reader's own
			// scrolling lets go of the end.
			// scrolled to the top, with earlier messages to load: ask once for the page above the first.
			// Only the reader's scrolling asks: the list sits at the top for a moment as it opens.
			ScrolledList: ({ atStart, atEnd, height, length, scrolling }) => {
				const { pinned } = $.model.seen
				const shrank = !scrolling && pinned && !atEnd && height < $.model.seen.height - 1
				const follow = { times: $.model.follow.times + 1, offset: Math.max(0, length - height) }
				const first = props.messages[0]?.id ?? null
				const last = props.messages.at(-1)?.id ?? null
				const ask = atStart && scrolling && props.earlier === true && first !== null && first !== $.model.asked
				const askLater = atEnd && props.later === true && last !== null && last !== $.model.askedLater
				const next = $.evolve({
					seen: { pinned: props.later === true ? false : scrolling ? atEnd : pinned || atEnd, height },
					...(shrank && props.later !== true ? { follow } : {}),
					...(ask ? { asked: first } : {}),
					...(askLater ? { askedLater: last } : {}),
				})
				const asked = ask ? next.emit(ChannelNativeEvents.RequestedEarlier()) : next
				return askLater ? asked.emit(ChannelNativeEvents.RequestedLater()) : asked
			},
		})
	},
	view: (h, model) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		// a picture holds its own shape before it loads; a video shows its poster with a play mark. Either opens
		// in the phone's own viewer.
		const media = (f: MessageAttachment) => {
			const video = f.type?.startsWith("video/") === true
			const source = video ? f.preview : f.href
			if (f.href === undefined || (!video && f.type?.startsWith("image/") !== true)) return undefined
			const size = mediaSize(f.width, f.height, video)
			return Pressable(h, { onPress: ChannelMessages.PressedLinkPreview({ url: f.href }), props: { ...pressFeedback(s.linkPressed) } })
				.key(f.id)
				.style({ ...s.media, ...size })
				.prop("role", "button")
				.prop("accessibilityLabel", video ? t(h, "channel.playName", { name: f.name }) : f.name)
				.prop("testID", `media-${f.id}`)
				.children(
					source !== undefined && (picture as Native.Element<typeof ChannelMessages.Type, never, {}, "linkPicture">).style(s.mediaPicture).prop("source", [{ uri: source }]),
					video && h.view.style(s.play).prop("importantForAccessibility", "no-hide-descendants").children(PathIcon(h, PLAY, { size: 20, color: "white" })),
				)
		}
		const format = { locale: props.locale ?? localeRead(h)?.locale, timeZone: props.timeZone ?? localeRead(h)?.timeZone }
		const messages = uniqueMessages(props.messages).filter((m) => m.ephemeral !== true || props.me !== undefined)
		const now = channelNow(props.now, messages)
		const unreadAt = firstUnread(messages, props.lastRead, props.me)
		const unreadId = unreadAt === -1 ? undefined : messages[unreadAt]?.id

		const card = (m: ChannelMessage) => {
			const c = m.card
			if (c === undefined) return null
			const tone = c.tone === "success" ? s.cardSuccess : c.tone === "danger" ? s.cardDanger : c.tone === "warning" ? s.cardWarning : c.tone === "info" ? s.cardInfo : {}
			return h.view.key("card").style({ ...s.card, ...tone }).children(
				h.text.style(s.cardTitle).children(c.title),
				c.text !== undefined && h.text.style(s.cardText).children(c.text),
				...(c.fields ?? []).map((f) => h.view.key(f.label).style(s.field).children(h.text.style(s.fieldLabel).children(f.label), h.text.style(s.fieldValue).children(f.value))),
				(c.actions ?? []).length > 0 &&
					h.view.style(s.actions).children(
						...(c.actions ?? []).map((a) =>
							Button(h, { label: a.label, size: "sm", ...(a.primary === true ? { tone: "primary" as const } : { emphasis: "outline" as const }), onPress: ChannelMessages.PickedAction({ message: m.id, action: a.id }) }).key(a.id),
						),
					),
				c.footer !== undefined && h.text.style(s.meta).children(c.footer),
			)
		}

		const row = (g: Grouped<ChannelMessage>) => {
			const m = g.message
			const agent = m.actor.kind !== "person"
			const time = formatTime(m.at, format, { timeStyle: "short" })
			const editing = model.editing?.message === m.id ? model.editing : null
			const readers = readersAt(props, m)
			const marks = [m.pinned === true && t(h, "channel.pinned"), m.saved === true && t(h, "channel.savedForLater")].filter((x) => x !== false).join(" · ")
			const reactions = m.reactions ?? []
			return Pressable(h, { ...(actionable(m) ? { onLongPress: ChannelMessages.LongPressed({ message: m.id }) } : {}), props: { ...pressFeedback(s.rowPressed), delayLongPress: 350 } })
				.key(m.id)
				.style({ ...s.row, ...(g.first ? s.rowFirst : {}), ...(m.mentioned === true ? s.mentioned : {}), ...(props.focus === m.id ? s.linked : {}), ...(m.delivery === "pending" ? s.pending : {}) })
				.prop("testID", `message-${m.id}`)
				.prop("accessibilityHint", m.mentioned === true ? t(h, "channel.mentionsYou") : undefined)
				.prop(
					"accessibilityActions",
					actionable(m) ? [{ name: "actions", label: t(h, "channel.actionsForNameS", { name: m.actor.name }) }] : [],
				)
				.on("accessibilityAction", ({ actionName }) => (actionName === "actions" ? ChannelMessages.LongPressed({ message: m.id }) : undefined))
				.children(
					h.view.style(s.gutter).children(g.first && Avatar(h, { id: m.actor.id, name: m.actor.name, agent, size: "sm", decorative: true })),
					h.view.style(s.main).children(
						g.first &&
							h.view.style(s.head).children(
								h.text.style({ ...s.name, ...(agent ? s.agentName : {}) }).children(m.actor.name),
								m.onBehalfOf !== undefined && h.text.style(s.meta).children(t(h, "channel.forName", { name: m.onBehalfOf.name })),
								h.text.style(s.meta).children(time),
							),
						marks !== "" && h.text.style(s.marks).children(marks),
						m.fromThread !== undefined &&
							Pressable(h, { onPress: ChannelMessages.PressedThreadLink({ message: m.fromThread.parent }) })
								.prop("role", "link")
								.children(h.text.style(s.from).prop("numberOfLines", 1).children(`${t(h, "channel.repliedToAThread")} ${m.fromThread.snippet}`)),
						m.status !== undefined && h.text.style(s.status).children(m.status.detail === undefined ? m.status.label : `${m.status.label} · ${m.status.detail}`),
						m.deleted === true
							? h.text.style(s.deleted).children(t(h, "channel.thisMessageWasDeleted"))
							: editing !== null
								? h.view.style(s.main).children(
										h.input
											.style(s.input)
											.value(editing.draft)
											.prop("multiline", true)
											.prop("autoFocus", true)
											.prop("accessibilityLabel", t(h, "channel.editMessage"))
											.prop("testID", "channel-edit")
											.on("input", ({ value }) => ChannelMessages.ChangedEditDraft({ draft: value })),
										h.view.style(s.actions).children(
											Button(h, { label: t(h, "channel.cancel"), size: "sm", emphasis: "ghost", onPress: ChannelMessages.CancelledEdit() }),
											Button(h, { label: t(h, "channel.save"), size: "sm", tone: "primary", disabled: editing.draft.trim() === "", onPress: ChannelMessages.SubmittedEdit() }),
										),
									)
								: m.body.trim() !== "" &&
									h.text.style(s.body).children(ProseLine(h, m.body, { style: s.body, breaks: true }), m.edited === true && h.text.style(s.meta).children(` ${t(h, "channel.edited")}`)),
									m.translated !== undefined && h.text.style(s.meta).children(` · ${t(h, "channel.translatedFrom", { language: m.translated.from })}`),
						m.deleted !== true && m.forwarded !== undefined &&
							h.view.style(s.quote).prop("accessibilityLabel", t(h, "channel.forwardedFrom", { where: m.forwarded.where })).children(
								h.text.style(s.quoteHead).prop("numberOfLines", 1).children(
									`${m.forwarded.actor.name} · ${m.forwarded.where} · ${formatTime(m.forwarded.at, format, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}`,
								),
								m.forwarded.body.trim() !== "" && h.text.style(s.quoteBody).prop("numberOfLines", 8).children(m.forwarded.body),
							),
						...(m.links ?? []).map((l) =>
							Pressable(h, { onPress: ChannelMessages.PressedLinkPreview({ url: l.url }), props: { ...pressFeedback(s.linkPressed) } })
								.key(l.url).style(s.link).prop("role", "link").prop("accessibilityLabel", `${l.title}, ${l.site}`).children(
									h.view.style(s.linkBody).children(
										h.text.style(s.linkText).prop("numberOfLines", 1).children(l.site),
										h.text.style(s.linkTitle).prop("numberOfLines", 2).children(l.title),
										l.description !== undefined && h.text.style(s.linkText).prop("numberOfLines", 2).children(l.description),
									),
									l.image !== undefined && (picture as Native.Element<typeof ChannelMessages.Type, never, {}, "linkPicture">).style(s.linkPicture).prop("source", [{ uri: l.image }]),
								),
						),
						// a preview on its way: its site, and a quiet bar where the title will be
						...(m.unfurling ?? []).map((url) =>
							h.view.key(`pending:${url}`).style(s.link).prop("accessible", true).prop("accessibilityLabel", t(h, "channel.loadingPreview", { site: linkHost(url) }))
								.prop("accessibilityState", a11yState({ busy: true })).prop("testID", "link-pending").children(
									h.view.style(s.linkBody).children(
										h.text.style(s.linkText).prop("numberOfLines", 1).children(linkHost(url)),
										h.view.style({ ...s.pendingBar, width: "70%" }),
									),
								),
						),
						...(m.attachments ?? []).map((f) => media(f) ?? h.text.key(f.id).style(s.file).prop("numberOfLines", 1).children(`📎 ${f.name}`)),
						card(m),
						m.ephemeral === true &&
							h.view.style(s.ephemeral).children(
								h.text.style(s.meta).children(t(h, "channel.onlyYouCanSee")),
								Button(h, { label: t(h, "channel.dismiss"), size: "sm", emphasis: "ghost", onPress: ChannelMessages.PressedDismiss({ message: m.id }) }),
							),
						m.delivery === "pending" && Receipt(h, { status: "sending", start: true }),
						m.delivery === "failed" && Receipt(h, { status: "failed", start: true, onRetry: ChannelMessages.PressedRetry({ message: m.id }) }),
						actionable(m) &&
							(reactions.length > 0 || model.picker === m.id) &&
							Reactions(h, {
								reactions,
								can: canReact(props) ? ["react"] : [],
								onToggle: (emoji, on) => ChannelMessages.PressedReaction({ message: m.id, emoji, on }),
								picker: { id: `react-${m.id}`, open: model.picker === m.id, onOpenChange: (open) => ChannelMessages.ToggledPicker({ message: m.id, open }) },
							}),
						m.replies !== undefined &&
							m.replies.count > 0 &&
							props.thread !== true &&
							Pressable(h, { onPress: ChannelMessages.PressedReplies({ message: m.id }), props: { ...pressFeedback(s.rowPressed) } })
								.style(s.replies)
								.prop("role", "button")
								.prop("accessibilityLabel", `${m.replies.count} ${t(h, "channel.replies")}, ${t(h, "channel.lastReplyValue", { value: relativeTime(m.replies.lastAt, now, format) })}`)
								.prop("testID", `replies-${m.id}`)
								.children(
									h.view.style(s.faces).children(...m.replies.participants.slice(0, 3).map((p) => Avatar(h, { id: p.id, name: p.name, agent: p.kind !== "person", size: "xs", decorative: true, key: p.id }))),
									h.text.style(s.repliesText).children(`${m.replies.count} ${m.replies.count === 1 ? "reply" : "replies"}`),
									h.text.style(s.repliesMeta).children(t(h, "channel.lastReplyValue", { value: relativeTime(m.replies.lastAt, now, format) })),
								),
						readers.length > 0 && SeenBy(h, { people: readers, start: true, ...(format.locale === undefined ? {} : { locale: format.locale }) }),
					),
				)
		}

		// the timeline as one list: the start, each day's label, the New line, the messages, who's typing.
		// Each item is built only when the list draws it: a history of thousands builds a screenful.
		const keys: Array<string> = []
		const items: Array<() => Native.NoTextInput<typeof ChannelMessages.Type, never>> = []
		const push = (key: string, item: () => Native.NoTextInput<typeof ChannelMessages.Type, never>) => {
			keys.push(key)
			items.push(item)
		}
		if (props.earlier === true) push(":earlier", () => h.text.style(s.earlier).prop("role", "status").children(t(h, "channel.loadingEarlierMessages")))
		else if (props.start !== undefined) push(":start", () => h.text.style(s.start).children(props.start))
		if (messages.length === 0) push(":empty", () => h.text.style(s.start).children(t(h, "channel.noMessagesYet")))
		for (const day of channelDays(messages, now, format)) {
			push(`:day:${day.key}`, () => h.view.style(s.day).prop("role", "heading").children(h.view.style(s.dayRule), h.text.style(s.dayText).children(day.label), h.view.style(s.dayRule)))
			for (const g of day.messages) {
				if (g.message.id === unreadId) {
					push(":new", () => h.view.style(s.unread).children(h.view.style(s.unreadRule), h.text.style(s.unreadText).children(t(h, "channel.new"))))
				}
				push(g.message.id, () => row(g))
			}
		}
		const typing = (props.typing ?? []).filter((a) => a.id !== props.me)
		if (props.later === true) push(":later", () => h.text.style(s.earlier).prop("role", "status").children(t(h, "channel.loadingNewerMessages")))
		else if (typing.length > 0) push(":typing", () => h.text.style(s.typing).prop("accessibilityLiveRegion", "polite").children(typingWords(h, typing.map((a) => a.name))))

		// it opens at the message a link led to, or else at the New line
		const linked = props.focus !== undefined && messages.some((m) => m.id === props.focus)
		const open = model.sheet === null ? undefined : findMessage(props, model.sheet)
		const option = (label: string, onPress: typeof ChannelMessages.Type, key: string, danger = false) =>
			Pressable(h, { onPress, props: { ...pressFeedback(s.optionPressed) } })
				.key(key)
				.style(s.option)
				.prop("role", "menuitem")
				.prop("accessibilityLabel", label)
				.children(h.text.style({ ...s.optionText, ...(danger ? s.danger : {}) }).children(label))
		const sheetItems = (m: ChannelMessage) => [
			canReact(props) &&
				h.view.key(":quick").style(s.quick).prop("role", "group").prop("accessibilityLabel", t(h, "channel.reactions")).children(
					...(props.quickReactions ?? ["👍", "🎉", "👀"]).slice(0, 4).map((emoji) => {
						const mineAlready = m.reactions?.some((r) => r.emoji === emoji && r.mine) === true
						return Pressable(h, { onPress: ChannelMessages.PressedReaction({ message: m.id, emoji, on: !mineAlready }), props: { ...pressFeedback(s.optionPressed) } })
							.key(emoji)
							.style(s.quickChoice)
							.prop("role", "button")
							.prop("accessibilityLabel", t(h, "channel.reactWithEmoji", { emoji }))
							.prop("accessibilityState", a11yState({ selected: mineAlready }))
							.children(h.text.style(s.quickText).prop("importantForAccessibility", "no").children(emoji))
					}),
				),
			canReact(props) && option(t(h, "channel.addAReaction"), ChannelMessages.ToggledPicker({ message: m.id, open: true }), ":react"),
			canReply(props) && option(t(h, "channel.replyInThread"), ChannelMessages.PressedReplies({ message: m.id }), ":reply"),
			m.body.trim() !== "" && option(t(h, "channel.copyText"), ChannelMessages.PickedCopyText({ message: m.id }), ":copy"),
			canSave(props) && option(m.saved === true ? t(h, "channel.removeFromSaved") : t(h, "channel.saveForLater"), ChannelMessages.PickedSave({ message: m.id, on: m.saved !== true }), ":save"),
			canEdit(props, m) && option(t(h, "channel.editMessage"), ChannelMessages.PickedEdit({ message: m.id }), ":edit"),
			option(t(h, "channel.markUnread"), ChannelMessages.PickedMarkUnread({ message: m.id }), ":unread"),
			canForward(props, m) && option(t(h, "channel.forward"), ChannelMessages.PickedForward({ message: m.id }), ":forward"),
			canLink(props, m) && option(t(h, "channel.copyLink"), ChannelMessages.PickedCopyLink({ message: m.id }), ":link"),
			canPin(props, m) && option(m.pinned === true ? t(h, "channel.unpin") : t(h, "channel.pinToChannel"), ChannelMessages.PickedPin({ message: m.id, on: m.pinned !== true }), ":pin"),
			...(m.actions ?? []).map((a) => option(a.label, ChannelMessages.PickedAction({ message: m.id, action: a.id }), a.id, a.tone === "danger")),
			canDelete(props, m) && option(t(h, "channel.deleteMessage"), ChannelMessages.PickedDelete({ message: m.id }), ":delete", true),
		]

		return h.view.style(s.list).prop("accessibilityLabel", t(h, "channel.messagesLabel", { label: props.label })).children(
			VirtualList(h, {
				props: {
					keys,
					itemSize: 64,
					initialCount: 24,
					overscan: 6,
					followEnd: props.later !== true,
					scrollTo: model.follow.times > 0 && !linked
						? { target: { _tag: "Offset", offset: model.follow.offset }, id: `end:${model.follow.times}` }
						: { target: linked ? { _tag: "Key", key: props.focus! } : unreadId === undefined ? { _tag: "End" } : { _tag: "Key", key: ":new" }, id: linked ? `open:${props.focus}` : "open", align: "start" },
				},
				onEmit: { Scrolled: ({ atStart, atEnd, height, length, scrolling }) => ChannelMessages.ScrolledList({ atStart, atEnd, height, length, scrolling }) },
				view: (list) =>
					list
						.list(h.scroll.style(s.list).contentContainerStyle(s.listBody).keyboardShouldPersistTaps("handled"))
						.children(list.items.map((index) => list.item({ element: h.view.key(keys[index]!).children(items[index]!()), index }))),
			}),
			Sheet(h, {
				key: "actions",
				open: open !== undefined,
				title: open === undefined ? "" : t(h, "channel.actionsForNameS", { name: open.actor.name }),
				onOpenChange: (isOpen) => (isOpen ? undefined : ChannelMessages.ClosedSheet()),
				children: h.view.style(s.options).prop("role", "menu").children(...(open === undefined ? [] : sheetItems(open))),
			}),
		)
	},
}).pipe(Component.provide(deviceClipboard))
