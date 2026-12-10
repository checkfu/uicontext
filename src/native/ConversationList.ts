import { Pressable } from "@effect/ui-native/kit/Pressable"
import { a11yState } from "./AccessibilityState.ts"
import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { groupByDate, matchesQuery } from "../chat/ConversationList.core.ts"
import { ConversationSummary } from "../domain/Chat.ts"
import type { MenuEntry } from "../Menu.core.ts"
import { labels } from "../locale/labels.ts"
import { conversationListLabels } from "../locale/en/conversationList.ts"
import { Button } from "./Button.ts"
import { ContextMenu, contextMenuClosed, ContextMenuState } from "./ContextMenu.ts"
import { ConfirmDialog } from "./Dialog.ts"
import { Icon } from "./Icon.ts"
import { RowSeparator } from "./Separator.ts"
import { Sheet } from "./Sheet.ts"
import { TextField } from "./TextField.ts"
import { pressFeedback, themed, themeOf, themeSource } from "./Theme.ts"
import { EmptyState } from "./EmptyState.ts"

const { t } = labels(conversationListLabels)

// Conversation List on a phone: past chats, pinned ones first, then the rest under date headings
// (Today, Yesterday, Previous 7 days...), as the browser's list (../chat/ConversationList.ts). A tap
// opens a chat (`RequestedOpen`); a long press or the row's ⋯ opens its actions in a sheet: Rename (a
// sheet with the title selected), Pin or Unpin, Share, and Delete after a confirmation. Past six
// chats a search field narrows them by title. The app owns the list: each change arrives as a request.
//
//   ConversationList(h, { key: "chats", props: { conversations, current: chat.id, now },
//     onEmit: { RequestedOpen: ({ id }) => Msg.Opened({ id }), RequestedRename: ({ id, title }) => Msg.Renamed({ id, title }) } })

export const ConversationListProps = /* @__PURE__ */ Schema.Struct({
	conversations: Schema.Array(ConversationSummary),
	/** the open conversation's id */
	current: Schema.optional(Schema.String),
	/** the present, ISO, for the date headings; the app's clock, never read here */
	now: Schema.String,
	/** the time zone the date headings follow; the device's own when left out */
	timeZone: Schema.optional(Schema.String),
	/** offers Share in each row's actions; on by default */
	share: Schema.optional(Schema.Boolean),
	/** a search field over the titles past this many chats; 6 by default */
	searchFrom: Schema.optional(Schema.Number),
})

export const ConversationListEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** a tap on a row */
	RequestedOpen: { id: Schema.String },
	RequestedRename: { id: Schema.String, title: Schema.String },
	RequestedPin: { id: Schema.String, pinned: Schema.Boolean },
	RequestedShare: { id: Schema.String },
	RequestedDelete: { id: Schema.String },
})

const ConversationListMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ChangedQuery: { query: Schema.String },
	PressedRow: { id: Schema.String },
	ChangedMenu: { menu: ContextMenuState },
	PickedAction: { value: Schema.String, id: Schema.NullOr(Schema.String) },
	ChangedRenameDraft: { draft: Schema.String },
	PressedSaveRename: {},
	ClosedRename: {},
	PressedConfirmDelete: {},
	PressedCancelDelete: {},
})

const styles = themed((t) => ({
	root: { gap: t.space.md },
	group: { gap: t.space.xs },
	heading: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.medium, paddingHorizontal: t.space.xs },
	card: { backgroundColor: t.color.panel, borderRadius: t.corner.card, borderCurve: "continuous", borderWidth: t.stroke.hairline, borderColor: t.color.line, overflow: "hidden" },
	row: { flexDirection: "row", alignItems: "center", minHeight: t.density.row, paddingStart: t.space.lg },
	pressed: { backgroundColor: t.color.hover },
	current: { backgroundColor: t.color.selected },
	title: { ...t.type.body, flex: 1, minWidth: 0, color: t.color.fg },
	currentTitle: { fontWeight: t.weight.semibold },
	more: { width: t.density.control, height: t.density.row, alignItems: "center", justifyContent: "center" },
	empty: { ...t.type.body, color: t.color.muted, textAlign: "center", paddingVertical: t.space.xl },
	footer: { flexDirection: "row", justifyContent: "flex-end", gap: t.space.sm },
} as const))

const renaming = (id: string, draft: string) => ({ id, draft })

export const ConversationList = /* @__PURE__ */ Native.component({
	name: "ConversationList",
	props: ConversationListProps,
	model: Schema.Struct({
		query: Schema.String,
		menu: ContextMenuState,
		renaming: Schema.NullOr(Schema.Struct({ id: Schema.String, draft: Schema.String })),
		/** the chat waiting on its delete confirmation */
		deleting: Schema.NullOr(Schema.String),
	}),
	message: ConversationListMessage,
	events: ConversationListEvents,
	reads: { theme: themeSource },
	restore: false,
}).make({
	init: () => ({ query: "", menu: contextMenuClosed, renaming: null, deleting: null }),
	update: {
		ChangedQuery: ($, { query }) => $.evolve({ query }),
		PressedRow: ($, { id }) => $.emit(ConversationListEvents.RequestedOpen({ id })),
		ChangedMenu: ($, { menu }) => $.evolve({ menu }),
		PickedAction: ($, { value, id }) => {
			const closed = $.evolve({ menu: contextMenuClosed })
			const conversation = $.props.conversations.find((c) => c.id === id)
			if (conversation === undefined) return closed
			if (value === "rename") return $.evolve({ menu: contextMenuClosed, renaming: renaming(conversation.id, conversation.title) })
			if (value === "delete") return $.evolve({ menu: contextMenuClosed, deleting: conversation.id })
			if (value === "pin" || value === "unpin") return closed.emit(ConversationListEvents.RequestedPin({ id: conversation.id, pinned: value === "pin" }))
			if (value === "share") return closed.emit(ConversationListEvents.RequestedShare({ id: conversation.id }))
			return closed
		},
		ChangedRenameDraft: ($, { draft }) => ($.model.renaming === null ? $.model : $.evolve({ renaming: renaming($.model.renaming.id, draft) })),
		PressedSaveRename: ($) => {
			const open = $.model.renaming
			if (open === null) return $.model
			const title = open.draft.trim()
			const before = $.props.conversations.find((c) => c.id === open.id)?.title
			if (title === "") return $.model
			return title === before ? $.evolve({ renaming: null }) : $.evolve({ renaming: null }).emit(ConversationListEvents.RequestedRename({ id: open.id, title }))
		},
		ClosedRename: ($) => $.evolve({ renaming: null }),
		PressedConfirmDelete: ($) => ($.model.deleting === null ? $.model : $.evolve({ deleting: null }).emit(ConversationListEvents.RequestedDelete({ id: $.model.deleting }))),
		PressedCancelDelete: ($) => $.evolve({ deleting: null }),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const { conversations, current, now, timeZone } = h.props
		const query = model.query.trim()
		const shown = query === "" ? conversations : conversations.filter((c) => matchesQuery(c.title, query))
		const pinned = shown.filter((c) => c.pinned === true)
		const groups = [
			...(pinned.length === 0 ? [] : [{ label: "Pinned", items: pinned }]),
			...groupByDate(shown.filter((c) => c.pinned !== true), now, timeZone),
		]
		const target = conversations.find((c) => c.id === model.menu.target)
		const entries: ReadonlyArray<MenuEntry> = target === undefined ? [] : [
			{ _tag: "Item", value: "rename", label: t(h, "conversationList.rename") },
			{ _tag: "Item", value: target.pinned === true ? "unpin" : "pin", label: target.pinned === true ? t(h, "conversationList.unpin") : t(h, "conversationList.pin") },
			...(h.props.share === false ? [] : [{ _tag: "Item", value: "share", label: t(h, "conversationList.share") } as const]),
			{ _tag: "Separator" },
			{ _tag: "Item", value: "delete", label: t(h, "conversationList.delete"), tone: "danger" },
		]
		const opened = (id: string) => ConversationListMessage.ChangedMenu({ menu: { open: true, target: id, submenu: null } })
		const row = (c: ConversationSummary, last: boolean) => {
			const here = c.id === current
			return h.view.key(c.id).children(
				h.view.style({ ...s.row, ...(here ? s.current : {}) }).children(
					Pressable(h, { onPress: ConversationListMessage.PressedRow({ id: c.id }), onLongPress: opened(c.id), props: { ...pressFeedback(s.pressed) } })
						.style({ flex: 1, minWidth: 0, minHeight: theme.density.row, justifyContent: "center" })
						.prop("role", "button")
						.prop("accessibilityLabel", c.title)
						.prop("accessibilityState", a11yState({ selected: here }))
						.prop("accessibilityHint", "Long press for actions")
						.children(h.text.style({ ...s.title, ...(here ? s.currentTitle : {}) }).prop("numberOfLines", 1).children(c.title)),
					Pressable(h, { onPress: opened(c.id), props: { ...pressFeedback(s.pressed) } })
						.style(s.more)
						.prop("role", "button")
						.prop("accessibilityLabel", t(h, "conversationList.optionsForTitle", { title: c.title }))
						.children(Icon(h, "more", { size: 18, color: theme.color.muted })),
				),
				!last && RowSeparator(h, { inset: theme.space.lg }),
			)
		}
		const renameOpen = model.renaming
		const deleting = conversations.find((c) => c.id === model.deleting)
		return h.view.style(s.root).children(
			conversations.length > (h.props.searchFrom ?? 6) && TextField(h, {
				key: "search",
				label: t(h, "conversationList.searchChats"),
				hideLabel: true,
				placeholder: t(h, "conversationList.searchChats"),
				value: model.query,
				onChange: (query) => ConversationListMessage.ChangedQuery({ query }),
				returnKey: "search",
				size: "sm",
				testID: "conversation-search",
			}),
			groups.length === 0
				? query === "" ? EmptyState(h, { title: t(h, "conversationList.noChatsYet"), hint: t(h, "conversationList.chatsShowHere"), density: "compact" }) : h.text.style(s.empty).children(t(h, "conversationList.noChatsMatchQuery", { query }))
				: h.view.style(s.root).children(groups.map((g) =>
					h.view.key(`group:${g.label}`).style(s.group).children(
						h.text.style(s.heading).prop("role", "heading").children(g.label),
						h.view.style(s.card).children(g.items.map((c, i) => row(c, i === g.items.length - 1))),
					))),
			ContextMenu(h, {
				key: "actions",
				state: model.menu,
				title: target?.title,
				onStateChange: (menu) => ConversationListMessage.ChangedMenu({ menu }),
				entries,
				onSelect: (event, id) => (event._tag === "RequestedPick" ? ConversationListMessage.PickedAction({ value: event.value, id }) : undefined),
				view: () => h.view,
			}),
			Sheet(h, {
				key: "rename",
				open: renameOpen !== null,
				title: t(h, "conversationList.rename"),
				onOpenChange: (open) => (open ? undefined : ConversationListMessage.ClosedRename()),
				children: TextField(h, {
					key: "title",
					label: t(h, "conversationList.chatTitle"),
					value: renameOpen?.draft ?? "",
					onChange: (draft) => ConversationListMessage.ChangedRenameDraft({ draft }),
					onSubmit: ConversationListMessage.PressedSaveRename(),
					returnKey: "done",
					autoFocus: true,
					testID: "conversation-title",
				}),
				footer: h.view.style(s.footer).children(
					Button(h, { label: "Cancel", emphasis: "ghost", onPress: ConversationListMessage.ClosedRename() }),
					Button(h, { label: "Save", tone: "primary", disabled: (renameOpen?.draft.trim() ?? "") === "", onPress: ConversationListMessage.PressedSaveRename() }),
				),
			}),
			ConfirmDialog(h, {
				key: "delete",
				open: deleting !== undefined,
				title: `Delete “${deleting?.title ?? ""}”?`,
				description: "The chat and its answers go for good.",
				confirmLabel: "Delete chat",
				onCancel: ConversationListMessage.PressedCancelDelete(),
				onConfirm: ConversationListMessage.PressedConfirmDelete(),
			}),
		)
	},
})
