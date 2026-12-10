import { Command, Component, Mount, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../../Button.ts"
import { Avatar } from "../../../../Glyph.ts"
import { Kbd } from "../../../../Kbd.ts"
import { Prose } from "../../../../Prose.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, density, font, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { since } from "../../../shared/clock.ts"
import { MessagesTag, WorkspaceTag } from "../../domain/Chat.ts"
import { GetUnreads } from "../../queries/GetUnreads.ts"
import { ReloadChat } from "../../queries/ReloadChat.ts"
import { conversationHref } from "../../routes.ts"
import { Chat, ChatLive } from "../../services/Chat.ts"
import { pageKeys } from "../../../../PageKeys.ts"
import { formatCount } from "../../../../domain/Format.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/unreads`: everything new, one conversation at a time, in the sidebar's order. "Catch up" asks
// Dispatch to summarize all of it in the side panel; each conversation marks read on its own, or all
// at once. Keys: J and K move between conversations, E marks the focused one read.

export const UnreadsPageMessage = UiSchema.TaggedEnum({
	ClickedMarkRead: { conversation: Schema.String, message: Schema.String },
	ClickedMarkAllRead: {},
	ClickedCatchUp: {},
	PressedUnreadKey: { key: Schema.String },
	FocusedGroup: { conversation: Schema.String },
	ClickedRetry: {},
})

export const UnreadsPageEvents = UiSchema.TaggedEnum({
	/** summarize everything unread */
	RequestedCatchUp: {},
})

export class MarkConversationRead extends Command.Service<MarkConversationRead>()("team-chat/MarkConversationRead", {
	args: { conversation: Schema.String, message: Schema.String }, invalidates: () => [WorkspaceTag, MessagesTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => ({ conversation, message }) => chat.markRead({ conversation, message })))
}

export class MarkAllRead extends Command.Service<MarkAllRead>()("team-chat/MarkAllRead", { invalidates: () => [WorkspaceTag, MessagesTag] }) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => () => chat.markAllRead))
}

const styles = stylex.create({
	page: { containerType: "inline-size", display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", backgroundColor: color.panel },
	head: {
		position: "sticky", insetBlockStart: 0, zIndex: 1, display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.md, minHeight: density.header, boxSizing: "border-box", paddingInline: space.xl, paddingBlock: space.sm,
		backgroundColor: color.panel, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line,
	},
	title: { margin: 0, fontSize: font.sm, fontWeight: weight.medium, color: color.fg },
	count: { color: color.faint, fontSize: font.meta, fontVariantNumeric: "tabular-nums" },
	actions: { display: "flex", gap: space.sm, marginInlineStart: "auto" },
	keys: { display: { default: "flex", "@media (pointer: coarse)": "none", "@container (max-width: 560px)": "none" }, alignItems: "center", gap: space.xs, color: color.faint, fontSize: font.xs },
	group: {
		// a conversation's unread messages under a filled band, as a list groups its rows
		marginInline: space.md, marginBlockStart: space.md, borderRadius: corner.control,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: stroke.focusGap,
	},
	groupHead: { display: "flex", alignItems: "center", gap: space.sm, minHeight: density.row, boxSizing: "border-box", paddingInline: space.md, paddingBlock: space.xs, borderRadius: corner.control, backgroundColor: color.raised },
	where: { fontWeight: weight.medium, fontSize: font.sm, color: color.fg, textDecoration: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } }, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	newCount: { flexShrink: 0, color: color.faint, fontSize: font.meta, fontVariantNumeric: "tabular-nums" },
	markRead: { marginInlineStart: "auto", flexShrink: 0 },
	list: { margin: 0, padding: 0, listStyle: "none" },
	row: { display: "grid", gridTemplateColumns: "auto minmax(0, 1fr)", gap: space.sm, paddingInline: space.md, paddingBlock: space.sm },
	who: { display: "flex", alignItems: "baseline", gap: space.sm, fontSize: font.sm },
	name: { fontWeight: weight.semibold },
	time: { color: color.faint, fontSize: font.xs, fontVariantNumeric: "tabular-nums" },
	body: { fontSize: font.sm, overflowWrap: "anywhere" },
	more: { margin: 0, paddingInline: space.md, paddingBlockEnd: space.sm, fontSize: font.xs, color: color.muted },
	empty: { padding: space.xl },
	end: { blockSize: space.xl, flexShrink: 0 },
})

const SHOWN = 5

/** Moves focus to the conversation J or K chose, each time it becomes the chosen one. */
const FocusWhen = Mount.make("team-chat/FocusUnreadGroup", { args: { on: Schema.Boolean } }, (node: HTMLElement, _args, changes) =>
	Stream.runForEach(changes, ({ on }) => Effect.sync(() => {
		if (on && node.ownerDocument.activeElement !== node) node.focus()
	})).pipe(Effect.as(Component.noop)))

export const UnreadsPageNoDeps = Html.component({
	name: "UnreadsPage",
	props: Schema.Struct({ now: Schema.String }),
	model: Schema.Struct({ read: Schema.Array(Schema.String), focused: Schema.NullOr(Schema.String) }),
	message: UnreadsPageMessage,
	events: UnreadsPageEvents,
	reads: { locale: localeSource },
	queries: { unreads: { query: GetUnreads, args: () => ({}) } },
}).make({
	init: () => ({ read: [], focused: null }),
	subscriptions: ($) => [
		pageKeys(["j", "k", "e"].map((key) => ({ key, message: UnreadsPageMessage.PressedUnreadKey({ key }) }))),
	],
	update: {
		ClickedMarkRead: ($, { conversation, message }) => $.evolve({ read: (all) => [...all, conversation] }).run(MarkConversationRead.make({ conversation, message })),
		ClickedMarkAllRead: ($) => {
			const all = AsyncResult.getOrElse($.queries.unreads, () => []).map((g) => g.conversation.id)
			return $.evolve({ read: (read) => [...read, ...all] }).run(MarkAllRead.make({}))
		},
		ClickedCatchUp: ($) => $.emit(UnreadsPageEvents.RequestedCatchUp()),
		FocusedGroup: ($, { conversation }) => $.evolve({ focused: conversation }),
		ClickedRetry: ($) => $.run(ReloadChat.make()),
		PressedUnreadKey: ($, { key }) => {
			const groups = AsyncResult.getOrElse($.queries.unreads, () => []).filter((g) => !$.model.read.includes(g.conversation.id))
			if (groups.length === 0) return $.model
			const at = groups.findIndex((g) => g.conversation.id === $.model.focused)
			if (key === "e") {
				const group = groups[Math.max(0, at)]!
				const last = group.messages.at(-1)
				const next = groups[Math.max(0, at) + 1] ?? groups[Math.max(0, at) - 1]
				return last === undefined ? $.model
					: $.evolve({ read: (all) => [...all, group.conversation.id], focused: next?.conversation.id ?? null })
						.run(MarkConversationRead.make({ conversation: group.conversation.id, message: last.id }))
			}
			const index = key === "j" ? Math.min(groups.length - 1, at + 1) : Math.max(0, at - 1)
			return $.evolve({ focused: groups[index]!.conversation.id })
		},
	},
	view: (h, model) => {
		const result = h.queries.unreads
		const now = h.props.now
		const groups = AsyncResult.getOrElse(result, () => []).filter((g) => !model.read.includes(g.conversation.id))
		const total = groups.reduce((n, g) => n + g.messages.length, 0)
		const locale = localeOf(h, undefined) ?? "en-US"
		return h.div.attrs(sx(styles.page)).children(
			h.div.attrs(sx(styles.head)).children(
				h.h1.attrs(sx(styles.title)).children("Unreads"),
				groups.length > 0 && h.span.attrs(sx(styles.count)).children(`${formatCount(groups.length, "conversation", undefined, locale)} · ${formatCount(total, "new message", undefined, locale)}`),
				groups.length > 0 && h.span.attrs({ "aria-hidden": "true", ...sx(styles.keys) }).children(Kbd(h, "j", { size: "sm" }), Kbd(h, "k", { size: "sm" }), "move", Kbd(h, "e", { size: "sm" }), "mark read"),
				groups.length > 0 && h.div.attrs(sx(styles.actions)).children(
					Button(h, { size: "sm", tone: "primary" }).on("click", UnreadsPageMessage.ClickedCatchUp()).children("Catch up"),
					Button(h, { size: "sm" }).on("click", UnreadsPageMessage.ClickedMarkAllRead()).children("Mark all read"),
				),
			),
			QueryView(h, result, {
				label: "Loading unread messages",
				fill: true,
				loading: () => h.div.attrs(sx(styles.empty)).children(SkeletonList(h, { label: "Loading unread messages", shape: "rows", count: 4 })),
				isEmpty: () => groups.length === 0,
				empty: () => h.div.attrs(sx(styles.empty)).children(EmptyState(h, { headingLevel: 2, art: "tray", title: "You’re all caught up", hint: "New messages in your channels and DMs show up here." })),
				copy: { Unreachable: "Couldn’t load your unread messages." },
				retry: UnreadsPageMessage.ClickedRetry(),
				ready: () => h.div.children(...groups.map((g) => {
					const c = g.conversation
					const label = c.kind === "public" || c.kind === "private" ? `#${c.name}` : c.name
					const last = g.messages.at(-1)!
					const hidden = g.messages.length - SHOWN
					return h.section.key(c.id).attrs({
						tabindex: "0",
						"aria-label": `${label}, ${g.messages.length} new`,
						"aria-current": model.focused === c.id ? "true" : undefined,
						...sx(styles.group),
					}).onMount(FocusWhen({ on: model.focused === c.id })).on("focus", UnreadsPageMessage.FocusedGroup({ conversation: c.id })).children(
						h.div.attrs(sx(styles.groupHead)).children(
							h.a.attrs({ href: conversationHref(c.id), ...sx(styles.where) }).children(label),
							h.span.attrs(sx(styles.newCount)).children(`${g.messages.length} new`),
							Button(h, { size: "sm", emphasis: "ghost", style: styles.markRead }).attrs({ "aria-label": `Mark ${label} read` })
								.on("click", UnreadsPageMessage.ClickedMarkRead({ conversation: c.id, message: last.id })).children("Mark read"),
						),
						h.ul.attrs(sx(styles.list)).children(...g.messages.slice(-SHOWN).map((m) => h.li.key(m.id).attrs(sx(styles.row)).children(
							Avatar(h, { id: m.actor.id, name: m.actor.name, agent: m.actor.kind !== "person" }, 28),
							h.div.children(
								h.div.attrs(sx(styles.who)).children(h.span.attrs(sx(styles.name)).children(m.actor.name), h.span.attrs(sx(styles.time)).children(since(m.at, now, localeOf(h, undefined) ?? "en-US"))),
								h.div.attrs(sx(styles.body)).children(Prose(h, m.body || m.card?.title || "")),
							),
						))),
						hidden > 0 && h.p.attrs(sx(styles.more)).children(`${formatCount(hidden, "earlier message")} in the conversation`),
					)
				}), h.div.attrs({ "aria-hidden": "true", ...sx(styles.end) })),
			}),
		)
	},
})

export const UnreadsPage = UnreadsPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(GetUnreads.layer, MarkConversationRead.layer, MarkAllRead.layer).pipe(Layer.provide(ChatLive)),
))
