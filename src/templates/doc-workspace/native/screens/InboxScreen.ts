import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Avatar } from "../../../../native/Avatar.ts"
import { Button } from "../../../../native/Button.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { since } from "../../../shared/clock.ts"
import { type InboxItem, isNotice, nameOf, roleVerb, unreadNotices } from "../../domain/Doc.ts"
import { GetInbox } from "../../queries/GetInbox.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { DocWorkspaceRoute, pageRoute } from "../../routes.ts"
import { ReloadDocs } from "../../queries/ReloadDocs.ts"
import { AnswerRequest, ReadNotices } from "../../writes.ts"
import { ContextMenu, contextMenuClosed, ContextMenuState } from "../../../../native/ContextMenu.ts"
import { listStyles, PageRow } from "../rows.ts"

// What waits on you: people asking for access to a page, to let in or decline; your pages whose
// verification runs out; then mentions of you. A row opens the page, at the mention, and reads it;
// unread notices are bold with a dot, and Mark all as read reads them all.

const InboxMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PressedItem: { page: Schema.String, block: Schema.NullOr(Schema.String), read: Schema.optional(Schema.String) },
	PressedMarkAllRead: { ids: Schema.Array(Schema.String) },
	PressedAnswer: { request: Schema.String, role: Schema.NullOr(Schema.String) },
	ChangedMenu: { menu: ContextMenuState },
	PickedAction: { action: Schema.String, item: Schema.String },
})

const styles = themed((t) => ({
	ask: { gap: t.space.sm, paddingHorizontal: t.space.xl, paddingVertical: t.space.md, backgroundColor: t.color.panel },
	askTop: { flexDirection: "row", alignItems: "flex-start", gap: t.space.md },
	askText: { flex: 1, minWidth: 0, gap: t.space.xxs },
	askTitle: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	note: { ...t.type.body, color: t.color.muted },
	when: { ...t.type.meta, color: t.color.muted },
	answers: { flexDirection: "row", gap: t.space.sm, paddingStart: 28 + t.space.md },
	tools: { flexDirection: "row", justifyContent: "flex-end", paddingHorizontal: t.space.lg },
} as const))

export const InboxScreen = Native.component({
	name: "InboxScreen",
	props: Schema.Struct({ now: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({ menu: ContextMenuState }),
	message: InboxMessage,
	reads: { theme: themeSource },
	queries: {
		inbox: { query: GetInbox, args: () => ({}) },
		workspace: { query: GetWorkspace, args: () => ({}) },
	},
}).make({
	init: () => ({ menu: contextMenuClosed }),
	update: {
		PressedRetry: ($) => $.run(ReloadDocs.make()),
		PressedItem: ($, { page, block, read }) => {
			const open = Router.push(DocWorkspaceRoute, pageRoute(page, block)).pipe(Command.asNoop)
			return read === undefined ? $.run(open) : $.run(ReadNotices.make({ ids: [read], read: true }), open)
		},
		PressedMarkAllRead: ($, { ids }) => $.run(ReadNotices.make({ ids, read: true })),
		ChangedMenu: ($, { menu }) => $.evolve({ menu }),
		// a long press on a notice: open it, or mark it read or unread without opening it
		PickedAction: ($, { action, item }) => {
			const closed = $.evolve({ menu: contextMenuClosed })
			const found = AsyncResult.getOrElse($.queries.inbox, () => []).find((i) => i.id === item)
			if (found === undefined) return closed
			if (action === "read" || action === "unread") return closed.run(ReadNotices.make({ ids: [item], read: action === "read" }))
			const open = Router.push(DocWorkspaceRoute, pageRoute(found.page, found.block ?? null)).pipe(Command.asNoop)
			return found.read === true || !isNotice(found) ? closed.run(open) : closed.run(ReadNotices.make({ ids: [item], read: true }), open)
		},
		PressedAnswer: ($, { request, role }) => $.run(AnswerRequest.make({ request, role })),
	},
	view: (h, model) => {
		const s = listStyles(themeOf(h))
		const theme = themeOf(h)
		const a = styles(theme)
		const { now, page } = h.props
		const result = h.queries.inbox
		if (!AsyncResult.isSuccess(result)) return h.view.style(s.screen).children(LargeTitle(h, page), QueryView(h, result, { label: "Loading your inbox", fill: true, retry: InboxMessage.PressedRetry(), ready: () => null }))
		const items = result.value
		if (items.length === 0) return h.view.style(s.screen).children(LargeTitle(h, page), EmptyState(h, { title: "Nothing waiting on you", hint: "Requests for access, your reminders, what automations tell you, pages to verify, and mentions of you show up here.", headingLevel: 2 }))
		const tree = AsyncResult.getOrElse(h.queries.workspace, () => null)?.pages ?? []
		const headline = (item: InboxItem) => {
			const title = item.title ?? (tree.find((p) => p.id === item.page)?.title || "Untitled")
			return item.kind === "mention" ? `${nameOf(item.actor ?? "")} mentioned you in ${title}` : item.kind === "reminder" ? `Reminder in ${title}` : item.kind === "automation" ? `Automation on ${title}` : title
		}
		const row = (item: InboxItem) => {
			const page = tree.find((p) => p.id === item.page)
			const mention = item.kind === "mention"
			const reminder = item.kind === "reminder"
			const told = item.kind === "automation"
			const unread = isNotice(item) && item.read !== true
			return PageRow(h, {
				unread,
				key: item.id,
				icon: reminder ? "⏰" : told ? "⚡" : (page?.icon ?? "📄"),
				title: headline(item),
				detail: mention || reminder || told ? item.excerpt : `Verification ${item.kind === "expired" ? "ran" : "runs"} out ${since(item.at, now)}. Check it, then verify it again.`,
				onPress: InboxMessage.PressedItem({ page: item.page, block: item.block ?? null, ...(unread ? { read: item.id } : {}) }),
				...(isNotice(item) ? { onLongPress: InboxMessage.ChangedMenu({ menu: { open: true, target: item.id, submenu: null } }) } : {}),
				testID: `inbox-${item.id}`,
			})
		}
		const ask = (item: InboxItem, last: boolean) => {
			const page = tree.find((p) => p.id === item.page)
			const access = item.access!
			const who = nameOf(item.actor ?? "")
			return h.view.key(item.id).style(a.ask).prop("testID", `access-${item.id}`).children(
				h.view.style(a.askTop).children(
					Avatar(h, { id: item.actor ?? "", name: who, size: "sm", decorative: true }),
					h.view.style(a.askText).children(
						h.text.style(a.askTitle).children(`${who} asks to ${roleVerb(access.role)} ${page?.icon === undefined ? "" : `${page.icon} `}${page?.title || "Untitled"}`),
						item.excerpt !== undefined && h.text.style(a.note).children(`“${item.excerpt}”`),
						h.text.style(a.when).children(since(item.at, now)),
					),
				),
				h.view.style(a.answers).children(
					Button(h, { label: "Let in", size: "sm", tone: "primary", onPress: InboxMessage.PressedAnswer({ request: access.request, role: access.role }), testID: `access-let-in-${access.request}` }),
					Button(h, { label: "Decline", size: "sm", emphasis: "ghost", onPress: InboxMessage.PressedAnswer({ request: access.request, role: null }) }),
					Button(h, { label: "Open page", size: "sm", emphasis: "ghost", onPress: InboxMessage.PressedItem({ page: item.page, block: null }) }),
				),
				!last && RowSeparator(h, { inset: theme.space.xl + 24 + theme.space.md }),
			)
		}
		const asks = items.filter((i) => i.kind === "access" && i.access !== undefined)
		const reminders = items.filter((i) => i.kind === "expiring" || i.kind === "expired")
		const mentions = items.filter((i) => i.kind === "mention")
		const due = items.filter((i) => i.kind === "reminder")
		const told = items.filter((i) => i.kind === "automation")
		const unread = unreadNotices(items)
		const held = items.find((i) => i.id === model.menu.target)
		const list = h.scroll.style(s.screen).contentContainerStyle(s.content).pipe(pageScroll(h, page)).children(
			LargeTitle(h, page),
			unread.length > 0 && h.view.key("tools").style(a.tools).children(Button(h, { label: "Mark all as read", size: "sm", emphasis: "ghost", onPress: InboxMessage.PressedMarkAllRead({ ids: unread }), testID: "mark-all-read" })),
			asks.length > 0 && h.text.key("access").style(s.group).prop("role", "heading").children("Access requests"),
			...asks.map((i, n) => ask(i, n === asks.length - 1)),
			due.length > 0 && h.text.key("reminders").style(s.group).prop("role", "heading").children("Reminders"),
			...due.map(row),
			told.length > 0 && h.text.key("automations").style(s.group).prop("role", "heading").children("From automations"),
			...told.map(row),
			reminders.length > 0 && h.text.key("verify").style(s.group).prop("role", "heading").children("Pages to verify"),
			...reminders.map(row),
			mentions.length > 0 && h.text.key("mentions").style(s.group).prop("role", "heading").children("Mentions"),
			...mentions.map(row),
		)
		return h.view.style(s.screen).children(ContextMenu(h, {
			state: model.menu,
			title: held === undefined ? undefined : headline(held),
			onStateChange: (menu) => InboxMessage.ChangedMenu({ menu }),
			entries: [
				{ _tag: "Item", value: "open", label: "Open" },
				held?.read === true ? { _tag: "Item", value: "unread", label: "Mark as unread" } : { _tag: "Item", value: "read", label: "Mark as read" },
			],
			onSelect: (event, target) => (event._tag === "RequestedPick" && target !== null ? InboxMessage.PickedAction({ action: event.value, item: target }) : undefined),
			fill: true,
			view: () => list,
		}))
	},
})
