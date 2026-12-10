import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Actor } from "../../../../domain/Actor.ts"
import { Button } from "../../../../Button.ts"
import { ChannelMessage } from "../../../../Channel.core.ts"
import { Composer } from "../../../../Composer.ts"
import { only } from "../../../../Emit.ts"
import { Avatar } from "../../../../Glyph.ts"
import { Prose } from "../../../../Prose.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, density, font, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { formatCount, formatNumber } from "../../../../domain/Format.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"
import { since } from "../../../shared/clock.ts"
import { MessagesTag, type ThreadSummary, WorkspaceTag } from "../../domain/Chat.ts"
import { GetThreads, ReadAllThreads, ReadThread } from "../../queries/Threads.ts"
import { ReloadChat } from "../../queries/ReloadChat.ts"
import { conversationHref, threadHref } from "../../routes.ts"
import { Chat, ChatLive } from "../../services/Chat.ts"

// `/threads`: the threads the reader follows, newest reply first. Each card shows what started the
// thread and its newest reply, marks replies the reader hasn't read, and takes a reply right there:
// replying reads the thread. Mark read reads one; Mark all read reads them all.

export const ThreadsPageMessage = UiSchema.TaggedEnum({
	ClickedMarkRead: { parent: Schema.String },
	ClickedMarkAllRead: {},
	SentReply: { conversation: Schema.String, parent: Schema.String, text: Schema.String, replies: Schema.Number },
	SucceededReply: { id: Schema.String },
	FailedReply: { id: Schema.String, reason: Schema.String },
	ClickedRetryReply: { id: Schema.String },
	ClickedRetry: {},
})

export class ReplyInThread extends Command.Service<ReplyInThread>()("team-chat/ReplyInThread", {
	args: { conversation: Schema.String, parent: Schema.String, id: Schema.String, body: Schema.String, at: Schema.String },
	success: ThreadsPageMessage,
	mode: "queue",
	invalidates: () => [WorkspaceTag, MessagesTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => (reply) =>
		chat.post(reply).pipe(Effect.match({
			onSuccess: () => ThreadsPageMessage.SucceededReply({ id: reply.id }),
			onFailure: ({ reason }) => ThreadsPageMessage.FailedReply({ id: reply.id, reason }),
		}))))
}

/** A reply on its way: shown under its thread until the thread's count takes it in. */
const Pending = Schema.Struct({
	conversation: Schema.String,
	parent: Schema.String,
	message: ChannelMessage,
	/** the thread's reply count when it went */
	replies: Schema.Number,
	failed: Schema.NullOr(Schema.String),
})
type Pending = typeof Pending.Type

const styles = stylex.create({
	page: { containerType: "inline-size", display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", backgroundColor: color.panel },
	head: {
		position: "sticky", insetBlockStart: 0, zIndex: 1, display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.md, minHeight: density.header, boxSizing: "border-box", paddingInline: space.xl, paddingBlock: space.sm,
		backgroundColor: color.panel, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line,
	},
	title: { margin: 0, fontSize: font.sm, fontWeight: weight.medium, color: color.fg },
	count: { color: color.faint, fontSize: font.meta, fontVariantNumeric: "tabular-nums" },
	actions: { display: "flex", gap: space.sm, marginInlineStart: "auto" },
	card: {
		marginInline: { default: space.lg, "@container (max-width: 560px)": space.md }, marginBlockStart: space.lg,
		borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, overflow: "clip",
	},
	cardHead: { display: "flex", alignItems: "center", gap: space.sm, paddingInline: space.md, paddingBlock: space.sm, backgroundColor: color.raised, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	where: {
		fontWeight: weight.semibold, fontSize: font.sm, color: color.fg, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
		textDecoration: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } },
	},
	newCount: { flexShrink: 0, color: color.accent, fontSize: font.xs, fontWeight: weight.semibold, fontVariantNumeric: "tabular-nums" },
	markRead: { marginInlineStart: "auto", flexShrink: 0 },
	row: { display: "grid", gridTemplateColumns: "auto minmax(0, 1fr)", gap: space.sm, paddingInline: space.md, paddingBlock: space.sm },
	unreadRow: { boxShadow: `inset 3px 0 0 ${color.accent}` },
	text: { minWidth: 0 },
	who: { display: "flex", alignItems: "baseline", gap: space.sm, fontSize: font.sm, minWidth: 0 },
	name: { fontWeight: weight.semibold, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	time: { flexShrink: 0, color: color.faint, fontSize: font.xs, fontVariantNumeric: "tabular-nums" },
	body: { fontSize: font.sm, overflowWrap: "anywhere" },
	clamp: { display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: 3, overflow: "hidden" },
	more: {
		display: "flex", alignItems: "center", gap: space.sm, minBlockSize: density.control, paddingInline: space.md, fontSize: font.xs, fontWeight: weight.medium, color: color.accent,
		textDecoration: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } },
	},
	faces: { display: "flex" },
	face: { marginInlineStart: `calc(-1 * ${space.xs})`, borderRadius: corner.pill, boxShadow: `0 0 0 2px ${color.panel}` },
	firstFace: { marginInlineStart: 0 },
	sending: { color: color.faint },
	failed: { display: "flex", alignItems: "center", gap: space.sm, color: color.danger, fontSize: font.xs },
	reply: { paddingInline: space.md, paddingBlockEnd: space.md, paddingBlockStart: space.xs },
	empty: { padding: space.xl },
	end: { blockSize: space.xl, flexShrink: 0 },
})

const labelOf = (t: ThreadSummary) => (t.conversation.kind === "public" || t.conversation.kind === "private" ? `#${t.conversation.name}` : t.conversation.name)

export const ThreadsPageNoDeps = Html.component({
	name: "ThreadsPage",
	props: Schema.Struct({ now: Schema.String, me: Schema.Struct({ id: Schema.String, name: Schema.String }), people: Schema.Array(Actor) }),
	model: Schema.Struct({
		/** threads marked read here, before the refetch says so */
		read: Schema.Array(Schema.String),
		pending: Schema.Array(Pending),
		sent: Schema.Number,
	}),
	message: ThreadsPageMessage,
	reads: { locale: localeSource },
	queries: { threads: { query: GetThreads, args: () => ({}) } },
}).make({
	init: () => ({ read: [], pending: [], sent: 0 }),
	update: {
		ClickedMarkRead: ($, { parent }) => $.evolve({ read: (all) => [...all, parent] }).run(ReadThread.make({ parent })),
		ClickedMarkAllRead: ($) => {
			const all = AsyncResult.getOrElse($.queries.threads, () => []).map((t) => t.parent.id)
			return $.evolve({ read: (read) => [...read, ...all] }).run(ReadAllThreads.make({}))
		},
		SentReply: ($, { conversation, parent, text, replies }) => {
			const body = text.trim()
			if (body === "") return $.model
			const id = `${parent}-reply-${Date.parse($.props.now)}-${$.model.sent}`
			const message: ChannelMessage = { id, actor: { id: $.props.me.id, name: $.props.me.name, kind: "person" }, at: $.props.now, body }
			return $.evolve({ sent: (n) => n + 1, read: (all) => [...all, parent], pending: (all) => [...all, { conversation, parent, message, replies, failed: null }] })
				.run(ReplyInThread.make({ conversation, parent, id, body, at: $.props.now }))
		},
		SucceededReply: ($) => $.model,
		FailedReply: ($, { id, reason }) => $.evolve({ pending: (all) => all.map((p) => (p.message.id === id ? { ...p, failed: reason } : p)) }),
		ClickedRetryReply: ($, { id }) => {
			const failed = $.model.pending.find((p) => p.message.id === id && p.failed !== null)
			return failed === undefined ? $.model
				: $.evolve({ pending: (all) => all.map((p) => (p.message.id === id ? { ...p, failed: null } : p)) })
					.run(ReplyInThread.make({ conversation: failed.conversation, parent: failed.parent, id, body: failed.message.body, at: failed.message.at }))
		},
		ClickedRetry: ($) => $.run(ReloadChat.make()),
	},
	view: (h, model) => {
		const { now, people, me } = h.props
		const locale = localeOf(h, undefined) ?? "en-US"
		const result = h.queries.threads
		const threads = AsyncResult.getOrElse(result, () => [])
		const read = new Set(model.read)
		const unreadOf = (t: ThreadSummary) => (read.has(t.parent.id) ? 0 : t.unread)
		const fresh = threads.filter((t) => unreadOf(t) > 0)
		const total = fresh.reduce((n, t) => n + unreadOf(t), 0)
		const mentionables = people.filter((p) => p.id !== me.id)
		const row = (m: ChannelMessage, options: { readonly unread?: boolean; readonly clamp?: boolean; readonly pending?: Pending } = {}) =>
			h.div.key(m.id).attrs(sx(styles.row, options.unread === true && styles.unreadRow)).children(
				Avatar(h, { id: m.actor.id, name: m.actor.name, agent: m.actor.kind !== "person" }, 28),
				h.div.attrs(sx(styles.text)).children(
					h.div.attrs(sx(styles.who)).children(
						h.span.attrs(sx(styles.name)).children(m.actor.name),
						options.pending === undefined
							? h.span.attrs(sx(styles.time)).children(since(m.at, now, locale))
							: options.pending.failed === null && h.span.attrs(sx(styles.time, styles.sending)).children("Sending…"),
					),
					h.div.attrs(sx(styles.body, options.clamp === true && styles.clamp)).children(Prose(h, m.deleted === true ? "This message was deleted." : m.body || m.card?.title || "")),
					options.pending?.failed != null && h.div.attrs({ role: "alert", ...sx(styles.failed) }).children(
						options.pending.failed,
						Button(h, { size: "sm", emphasis: "ghost" }).on("click", ThreadsPageMessage.ClickedRetryReply({ id: m.id })).children("Retry"),
					),
				),
			)
		const card = (t: ThreadSummary) => {
			const label = labelOf(t)
			const unread = unreadOf(t)
			const href = threadHref(t.conversation.id, t.parent.id)
			const waiting = model.pending.filter((p) => p.parent === t.parent.id && (p.failed !== null || t.replies <= p.replies))
			const earlier = t.replies - 1
			const faces = t.people.slice(0, 3)
			return h.section.key(t.parent.id).attrs({ "aria-label": `Thread in ${label}${unread > 0 ? `, ${unread} new` : ""}`, ...sx(styles.card) }).children(
				h.div.attrs(sx(styles.cardHead)).children(
					h.a.attrs({ href: conversationHref(t.conversation.id), ...sx(styles.where) }).children(label),
					unread > 0 && h.span.attrs(sx(styles.newCount)).children(`${formatNumber(unread, locale)} new`),
					unread > 0 && Button(h, { size: "sm", emphasis: "ghost", style: styles.markRead }).attrs({ "aria-label": `Mark the thread in ${label} read` })
						.on("click", ThreadsPageMessage.ClickedMarkRead({ parent: t.parent.id })).children("Mark read"),
				),
				row(t.parent, { clamp: true }),
				earlier > 0 && h.a.attrs({ href, ...sx(styles.more) }).children(
					h.span.attrs({ "aria-hidden": "true", ...sx(styles.faces) }).children(...faces.map((p, i) =>
						h.span.key(p.id).attrs(sx(styles.face, i === 0 && styles.firstFace)).children(Avatar(h, { id: p.id, name: p.name, agent: p.kind !== "person" }, 18)))),
					earlier === 1 ? "1 earlier reply" : `${formatNumber(earlier, locale)} earlier replies`,
				),
				row(t.last, { unread: unread > 0 && t.last.actor.id !== me.id }),
				...waiting.map((p) => row(p.message, { pending: p })),
				h.div.attrs(sx(styles.reply)).children(Composer(h, {
					key: `reply:${t.parent.id}`,
					props: {
						label: `Reply in the thread in ${label}`,
						agentId: `team-chat-threads-reply:${t.parent.id}`,
						placeholder: "Reply…",
						mentionables,
						emoji: true,
						hints: false,
						// one line at rest, so a page of threads reads as threads
						collapsible: true,
					},
					onEmit: only({
						RequestedSend: ({ text }) => ThreadsPageMessage.SentReply({ conversation: t.conversation.id, parent: t.parent.id, text, replies: t.replies }),
					}),
				})),
			)
		}
		return h.div.attrs(sx(styles.page)).children(
			h.div.attrs(sx(styles.head)).children(
				h.h1.attrs(sx(styles.title)).children("Threads"),
				fresh.length > 0 && h.span.attrs(sx(styles.count)).children(`${formatCount(fresh.length, "thread", undefined, locale)} · ${formatCount(total, "new reply", "new replies", locale)}`),
				fresh.length > 0 && h.div.attrs(sx(styles.actions)).children(
					Button(h, { size: "sm" }).on("click", ThreadsPageMessage.ClickedMarkAllRead()).children("Mark all read"),
				),
			),
			QueryView(h, result, {
				label: "Loading threads",
				fill: true,
				loading: () => h.div.attrs(sx(styles.empty)).children(SkeletonList(h, { label: "Loading threads", shape: "rows", count: 3 })),
				isEmpty: () => threads.length === 0,
				empty: () => h.div.attrs(sx(styles.empty)).children(EmptyState(h, { headingLevel: 2, title: "No threads yet", hint: "Threads you start, reply in or follow show up here." })),
				copy: { Unreachable: "Couldn’t load your threads." },
				retry: ThreadsPageMessage.ClickedRetry(),
				ready: () => h.div.children(...threads.map(card), h.div.attrs({ "aria-hidden": "true", ...sx(styles.end) })),
			}),
		)
	},
})

export const ThreadsPage = ThreadsPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(GetThreads.layer, ReadThread.layer, ReadAllThreads.layer, ReplyInThread.layer).pipe(Layer.provide(ChatLive)),
))
