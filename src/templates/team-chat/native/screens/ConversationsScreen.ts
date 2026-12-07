import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Option, Schema } from "effect"
import type { SidebarRow, SidebarSection } from "../../../../Channel.core.ts"
import { localeSource } from "../../../../locale/key.ts"
import { Avatar } from "../../../../native/Avatar.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ReloadChat } from "../../queries/ReloadChat.ts"
import { TeamChatRoute } from "../../routes.ts"
import { Loaded } from "../Loaded.ts"

// Home and DMs on a phone: the workspace's conversations by section, each a row that opens it.
// Unread names are bold and mentions are counted; muted ones stay grey. DMs shows only the
// direct and group messages.

export const ConversationsScreenMessage = UiSchema.TaggedEnum({
	PressedRow: { href: Schema.String },
	PressedRetry: {},
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.panel },
	list: { flex: 1 },
	content: { paddingBottom: t.space.xl },
	section: { ...t.type.meta, color: t.color.faint, paddingHorizontal: t.space.lg, paddingTop: t.space.lg, paddingBottom: t.space.xs },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row, paddingHorizontal: t.space.lg },
	pressed: { backgroundColor: t.color.hover },
	mark: { width: 24, alignItems: "center" },
	hash: { ...t.type.control, fontSize: t.font.lg, color: t.color.muted },
	name: { ...t.type.body, fontSize: t.font.base, color: t.color.fg, flex: 1, minWidth: 0 },
	unread: { fontWeight: t.weight.semibold },
	muted: { color: t.color.faint },
	count: {
		minWidth: 20,
		height: 20,
		paddingHorizontal: t.space.xs,
		borderRadius: 10,
		backgroundColor: t.color.danger,
		alignItems: "center",
		justifyContent: "center",
	},
	countText: { ...t.type.meta, color: t.color.accentFg, fontWeight: t.weight.semibold },
} as const))

const isDm = (row: SidebarRow) => row.kind === "dm" || row.kind === "group"

/** What a screen reader hears for a row: "design-crit, unread, 1 mention". */
const said = (row: SidebarRow) =>
	[
		row.kind === "dm" || row.kind === "group" || row.kind === "app" ? row.name : `${row.kind === "private" ? "private channel" : "channel"} ${row.name}`,
		row.unread === true ? "unread" : undefined,
		row.mentions !== undefined && row.mentions > 0 ? `${row.mentions} ${row.mentions === 1 ? "mention" : "mentions"}` : undefined,
		row.muted === true ? "muted" : undefined,
		row.draft === true ? "draft" : undefined,
	].filter((part) => part !== undefined).join(", ")

export const ConversationsScreen = Native.component({
	name: "ConversationsScreen",
	props: Schema.Struct({ only: Schema.Literals(["all", "dms"]) }),
	model: Schema.Null,
	message: ConversationsScreenMessage,
	reads: { theme: themeSource, locale: localeSource },
	queries: { workspace: { query: GetWorkspace, args: () => ({}) } },
}).make({
	init: () => null,
	update: {
		PressedRow: ($, { href }) =>
			Option.match(TeamChatRoute.parse(href), {
				onNone: () => $.model,
				onSome: (route) => $.run(Router.push(TeamChatRoute, route).pipe(Command.asNoop)),
			}),
		PressedRetry: ($) => $.run(ReloadChat.make()),
	},
	view: (h) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const row = (item: SidebarRow) => {
			const ink = item.muted === true ? s.muted : {}
			return Pressable(h, { onPress: ConversationsScreenMessage.PressedRow({ href: item.href }), props: { pressedStyle: s.pressed } })
				.key(item.id)
				.style(s.row)
				.prop("role", "link")
				.prop("accessibilityLabel", said(item))
				.children(
					h.view.style(s.mark).children(
						isDm(item)
							? Avatar(h, { id: item.people?.[0]?.id ?? item.id, name: item.people?.[0]?.name ?? item.name, size: "xs", decorative: true, ...(item.presence === undefined ? {} : { presence: item.presence }) })
							: h.text.style({ ...s.hash, ...ink }).children(item.kind === "private" ? "🔒" : item.kind === "app" ? "✦" : "#"),
					),
					h.text.style({ ...s.name, ...(item.unread === true ? s.unread : {}), ...ink }).prop("numberOfLines", 1).children(
						item.status === undefined ? item.name : `${item.name} ${item.status}`,
					),
					item.mentions !== undefined && item.mentions > 0 &&
						h.view.style(s.count).children(h.text.style(s.countText).children(String(item.mentions))),
				)
		}
		const section = (group: SidebarSection) => {
			const rows = h.props.only === "dms" ? group.rows.filter(isDm) : group.rows
			return rows.length === 0 ? null : h.view.key(group.id).children(
				h.text.style(s.section).prop("role", "heading").children(group.label),
				...rows.map(row),
			)
		}
		return h.view.style(s.screen).children(
			Loaded(h, h.queries.workspace, {
				label: "Loading conversations",
				failed: "Couldn't load your conversations.",
				retry: ConversationsScreenMessage.PressedRetry(),
				ready: (workspace) => {
					const sections = workspace.sections.map(section).filter((group) => group !== null)
					return sections.length === 0
						? EmptyState(h, { title: h.props.only === "dms" ? "No direct messages yet" : "No conversations yet", headingLevel: 2 })
						: h.scroll.style(s.list).contentContainerStyle(s.content).children(...sections)
				},
			}),
		)
	},
})
