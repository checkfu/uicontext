import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Avatar } from "../../../Avatar.ts"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { ConversationList } from "../../../chat/ConversationList.ts"
import type { ConversationSummary } from "../../../domain/Chat.ts"
import { QueryView } from "../../../QueryView.ts"
import { SkeletonList } from "../../../Skeleton.ts"
import { sx } from "../../../Sx.ts"
import { showToast, ToastProvider } from "../../../Toast.ts"
import { color, corner, font, motion, space, stroke, density, weight } from "../../../tokens.stylex.ts"
import { FrameIcon } from "../../../AppFrame.ts"
import { ChatsTag } from "../domain/Chat.ts"
import { ListChats } from "../queries/ListChats.ts"
import { ReloadChats } from "../queries/ReloadChats.ts"
import { AiChatRoute, chatPattern, homeHref, projectPattern } from "../routes.ts"
import { Chats, ChatsLive } from "../services/Chats.ts"
import { localeSource } from "../../../Locale.ts"

// The sidebar: New chat, the chats with their search and ⋯ menus, and the person with Settings.
// Every change shows at once and settles from the list; a delete can be undone from its toast.

export const SidebarMessage = UiSchema.TaggedEnum({
	RequestedRenameList: { id: Schema.String, title: Schema.String },
	RequestedPinList: { id: Schema.String, pinned: Schema.Boolean },
	RequestedMoveList: { id: Schema.String, project: Schema.NullOr(Schema.String) },
	RequestedShareList: { id: Schema.String },
	RequestedDeleteList: { id: Schema.String },
	ClickedSettings: {},
	SettledChange: { id: Schema.String },
	FailedChange: { id: Schema.String },
	ClickedRetry: {},
})

export const SidebarEvents = UiSchema.TaggedEnum({
	RequestedSettings: {},
	/** open the chat's share dialog */
	RequestedShare: { id: Schema.String },
})

const Edit = Schema.Struct({
	id: Schema.String,
	title: Schema.optional(Schema.String),
	pinned: Schema.optional(Schema.Boolean),
	project: Schema.optional(Schema.NullOr(Schema.String)),
	deleted: Schema.optional(Schema.Boolean),
})
type Edit = typeof Edit.Type

export class ChangeChat extends Command.Service<ChangeChat>()("ai-chat/ChangeChat", {
	args: { edit: Edit },
	success: SidebarMessage,
	mode: "queue",
	invalidates: () => [ChatsTag],
}) {
	static readonly layer = this.toLayer(Chats.useSync((chats) => ({ edit }) => {
		const run = edit.deleted === true ? chats.remove(edit.id)
			: edit.title !== undefined ? chats.rename(edit.id, edit.title)
				: edit.pinned !== undefined ? chats.pin(edit.id, edit.pinned)
					: edit.project !== undefined ? chats.move(edit.id, edit.project)
						: Effect.void
		return run.pipe(Effect.match({
			onSuccess: () => SidebarMessage.SettledChange({ id: edit.id }),
			onFailure: () => SidebarMessage.FailedChange({ id: edit.id }),
		}))
	}))
}

const styles = stylex.create({
	body: { display: "flex", flexDirection: "column", gap: space.md, flexGrow: 1, minHeight: 0, paddingInline: space.md, paddingBlock: space.md },
	scroll: { display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0 },
	new: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		minHeight: { default: 36, "@media (pointer: coarse)": 44 },
		paddingInline: space.md,
		borderRadius: corner.control,
		color: color.fg,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		fontSize: font.sm,
		fontWeight: weight.medium,
		textDecoration: "none",
		transitionProperty: "background-color",
		transitionDuration: motion.fast,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: -2,
	},
	newLabel: { flexGrow: 1 },
	footer: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		paddingTop: space.md,
		borderTopWidth: stroke.hairline,
		borderTopStyle: "solid",
		borderTopColor: color.line,
	},
	who: { display: "grid", flexGrow: 1, minWidth: 0, lineHeight: 1.3, fontSize: font.sm },
	whoName: { fontWeight: weight.medium, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	whoMeta: { color: color.faint, fontSize: font.xs },
	settings: {
		display: "grid",
		placeItems: "center",
		flexShrink: 0,
		width: { default: 32, "@media (pointer: coarse)": density.control },
		height: { default: 32, "@media (pointer: coarse)": density.control },
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
})

const SidebarModel = Schema.Struct({
	/** changes the list doesn't have yet */
	edits: Schema.Array(Edit),
})

const apply = (conversations: ReadonlyArray<ConversationSummary>, edits: ReadonlyArray<Edit>) =>
	conversations.flatMap((c) => {
		let next: ConversationSummary | undefined = c
		for (const edit of edits) {
			if (next === undefined || edit.id !== c.id) continue
			if (edit.deleted === true) next = undefined
			else next = {
				...next,
				...(edit.title === undefined ? {} : { title: edit.title }),
				...(edit.pinned === undefined ? {} : { pinned: edit.pinned }),
				...(edit.project === undefined ? {} : { project: edit.project }),
			}
		}
		return next === undefined ? [] : [next]
	})

const change = (edit: Edit) => ChangeChat.make({ edit }).pipe(Command.afterRefetch("3 seconds"))

export const SidebarNoDeps = Html.component({
	name: "Sidebar",
	props: Schema.Struct({
		current: Schema.optional(Schema.String),
		/** the open project's home */
		currentProject: Schema.optional(Schema.String),
		now: Schema.String,
		account: Schema.Struct({ name: Schema.String, meta: Schema.String }),
	}),
	model: SidebarModel,
	message: SidebarMessage,
	events: SidebarEvents,
	queries: { list: { query: ListChats, args: () => ({}) } },
	reads: { locale: localeSource, toast: { owner: ToastProvider, optional: true } },
	restore: () => ({ edits: [] }),
}).make({
	init: () => ({ edits: [] }),
	update: {
		ClickedRetry: ($) => $.run(ReloadChats.make()),
		RequestedRenameList: ($, { id, title }) => $.evolve({ edits: (all) => [...all, { id, title }] }).run(change({ id, title })),
		RequestedPinList: ($, { id, pinned }) => $.evolve({ edits: (all) => [...all, { id, pinned }] }).run(change({ id, pinned })),
		RequestedMoveList: ($, { id, project }) => $.evolve({ edits: (all) => [...all, { id, project }] }).run(change({ id, project })),
		RequestedShareList: ($, { id }) => $.emit(SidebarEvents.RequestedShare({ id })),
		RequestedDeleteList: ($, { id }) => {
			const title = AsyncResult.getOrElse($.queries.list, () => undefined)?.conversations.find((c) => c.id === id)?.title ?? "Chat"
			const step = $.send(ToastProvider, showToast({ id: `deleted:${id}`, title: "Chat deleted", description: title, timeout: 8_000 }))
				.evolve({ edits: (all) => [...all, { id, deleted: true }] })
				.run(change({ id, deleted: true }))
			// deleting the open chat leaves for a new one
			return $.props.current === id ? step.run(Router.push(AiChatRoute, AiChatRoute.Home()).pipe(Command.asNoop)) : step
		},
		ClickedSettings: ($) => $.emit(SidebarEvents.RequestedSettings()),
		SettledChange: ($, { id }) => {
			const index = $.model.edits.findIndex((e) => e.id === id)
			return index < 0 ? $.model : $.evolve({ edits: (all) => all.filter((_, i) => i !== index) })
		},
		FailedChange: ($, { id }) => {
			return $.send(ToastProvider, showToast({ id: `failed:${id}`, title: "That change didn't save", variant: "danger" }))
				.evolve({ edits: (all) => all.filter((e) => e.id !== id) })
		},
	},
	view: (h, model) => {
		const result = h.queries.list
		return h.div.attrs(sx(styles.body)).children(
			h.a.attrs({ href: homeHref(), ...sx(styles.new) }).children(
				FrameIcon(h, "plus"),
				h.span.attrs(sx(styles.newLabel)).children("New chat"),
			),
			h.div.attrs(sx(styles.scroll)).children(
				QueryView(h, result, {
					label: "Loading chats",
					loading: () => SkeletonList(h, { label: "Loading chats", shape: "rows", count: 8 }),
					copy: { Unreachable: "Couldn’t load your chats." },
					retry: SidebarMessage.ClickedRetry(),
					ready: (list) => ConversationList(h, {
						props: {
							conversations: apply(list.conversations, model.edits),
							projects: list.projects,
							...(h.props.current === undefined ? {} : { current: h.props.current }),
							now: h.props.now,
							href: chatPattern(),
							projectHref: projectPattern(),
							...(h.props.currentProject === undefined ? {} : { currentProject: h.props.currentProject }),
							agentId: "ai-chat-conversations",
						},
						onEmit: {
							RequestedRename: ({ id, title }) => SidebarMessage.RequestedRenameList({ id, title }),
							RequestedPin: ({ id, pinned }) => SidebarMessage.RequestedPinList({ id, pinned }),
							RequestedMove: ({ id, project }) => SidebarMessage.RequestedMoveList({ id, project }),
							RequestedShare: ({ id }) => SidebarMessage.RequestedShareList({ id }),
							RequestedDelete: ({ id }) => SidebarMessage.RequestedDeleteList({ id }),
						},
					}),
				}),
			),
			h.div.attrs(sx(styles.footer)).children(
				Avatar(h, { id: h.props.account.name, name: h.props.account.name, size: "sm", decorative: true }),
				h.span.attrs(sx(styles.who)).children(
					h.span.attrs(sx(styles.whoName)).children(h.props.account.name),
					h.span.attrs(sx(styles.whoMeta)).children(h.props.account.meta),
				),
				h.button
					.attrs({ type: "button", "aria-label": "Settings", title: "Settings", ...sx(styles.settings) })
					.on("click", SidebarMessage.ClickedSettings())
					.children(FrameIcon(h, "settings", 16)),
			),
		)
	},
})

export const Sidebar = SidebarNoDeps.pipe(Component.provide(
	Layer.mergeAll(ListChats.layer, ChangeChat.layer).pipe(Layer.provide(ChatsLive)),
))
