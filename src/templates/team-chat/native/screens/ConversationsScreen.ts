import { Pressable } from "@effect/ui-native/kit/Pressable"
import { VirtualList } from "@effect/ui-native/kit/VirtualList"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Option, Schema } from "effect"
import type { SidebarRow, SidebarSection } from "../../../../Channel.core.ts"
import { localeSource } from "../../../../locale/key.ts"
import { Avatar } from "../../../../native/Avatar.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import { formatStamp } from "../../../../domain/Time.ts"
import { localeRead } from "../../../../locale/labels.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ReloadChat } from "../../queries/ReloadChat.ts"
import { channelsHref, newMessageHref, savedHref, scheduledHref, workflowsHref, searchHref, TeamChatRoute, threadsHref, unreadsHref } from "../../routes.ts"
import { Icon, type IconName } from "../../../../native/Icon.ts"
import { DevicePush } from "../DevicePush.ts"
import { Loaded } from "../Loaded.ts"
import { formatCount, formatNumber } from "../../../../domain/Format.ts"

// Home and DMs on a phone: the workspace's conversations by section, each a row that opens it.
// Home starts with Search, Unreads, Threads, Saved and Scheduled.
// Unread names are bold and mentions are counted; muted ones stay grey. DMs shows only the
// direct and group messages, each a taller row with its last message and when it came. The rows
// sit in a virtual list, so a workspace with hundreds of channels builds a screenful.

export const ConversationsScreenMessage = UiSchema.TaggedEnum({
	PressedRow: { href: Schema.String },
	PressedRetry: {},
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.panel },
	list: { flex: 1 },
	content: { paddingBottom: t.space.xl },
	// the platform's margin, so names and counts sit on the same 16-point lines as the bars above
	section: { ...t.type.meta, color: t.color.faint, paddingHorizontal: t.space.xl, paddingTop: t.space.lg, paddingBottom: t.space.xs },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row, paddingHorizontal: t.space.xl },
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
		borderRadius: t.corner.pill,
		backgroundColor: t.color.badge,
		alignItems: "center",
		justifyContent: "center",
	},
	jump: { paddingTop: t.space.sm, paddingBottom: t.space.xs, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	jumpCount: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	countText: { ...t.type.meta, color: t.color.badgeFg, fontWeight: t.weight.semibold, fontVariant: ["tabular-nums"] },
	dm: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.listRow, paddingHorizontal: t.space.xl, paddingVertical: t.space.sm },
	dmText: { flex: 1, minWidth: 0, gap: t.space.xxs },
	dmTop: { flexDirection: "row", alignItems: "baseline", gap: t.space.sm },
	dmBottom: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	when: { ...t.type.meta, color: t.color.faint, fontVariant: ["tabular-nums"] },
	preview: { ...t.type.meta, fontSize: t.font.sm, color: t.color.muted, flex: 1, minWidth: 0 },
	previewUnread: { color: t.color.fg },
} as const))

/** A section's heading and a DM's taller row, in points, until each lays out. */
const SECTION = 36
const DM = 64

const isDm = (row: SidebarRow) => row.kind === "dm" || row.kind === "group"

/** What a screen reader hears for a row: "design-crit, unread, 1 mention". */
const said = (row: SidebarRow) =>
	[
		row.kind === "dm" || row.kind === "group" || row.kind === "app" ? row.name : `${row.kind === "private" ? "private channel" : "channel"} ${row.name}`,
		row.unread === true ? "unread" : undefined,
		row.mentions !== undefined && row.mentions > 0 ? formatCount(row.mentions, "mention") : undefined,
		row.inCall === true ? "in a call" : undefined,
		row.muted === true ? "muted" : undefined,
		row.draft === true ? "draft" : undefined,
	].filter((part) => part !== undefined).join(", ")

export const ConversationsScreen = Native.component({
	name: "ConversationsScreen",
	props: Schema.Struct({ only: Schema.Literals(["all", "dms"]), now: Schema.String, page: Schema.optional(PageProp) }),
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
		const locale = localeRead(h)?.locale
		// a DM on its own list: the face, the name and when, and the last message under them
		const dm = (item: SidebarRow) => {
			const ink = item.muted === true ? s.muted : {}
			const unread = item.unread === true && item.muted !== true
			return Pressable(h, { onPress: ConversationsScreenMessage.PressedRow({ href: item.href }), props: { ...pressFeedback(s.pressed) } })
				.key(item.id)
				.style(s.dm)
				.prop("role", "link")
				.prop("accessibilityLabel", [said(item), item.preview].filter((part) => part !== undefined).join(". "))
				.children(
					Avatar(h, { id: item.people?.[0]?.id ?? item.id, name: item.people?.[0]?.name ?? item.name, size: "md", decorative: true, inCall: item.inCall === true, ...(item.presence === undefined ? {} : { presence: item.presence }) }),
					h.view.style(s.dmText).children(
						h.view.style(s.dmTop).children(
							h.text.style({ ...s.name, ...(unread ? s.unread : {}), ...ink }).prop("numberOfLines", 1).children(item.status === undefined ? item.name : `${item.name} ${item.status}`),
							item.at !== undefined && h.text.style(s.when).children(formatStamp(item.at, h.props.now, locale === undefined ? {} : { locale })),
						),
						h.view.style(s.dmBottom).children(
							h.text.style({ ...s.preview, ...(unread ? s.previewUnread : {}), ...ink }).prop("numberOfLines", 1).children(item.draft === true ? "Draft" : (item.preview ?? "No messages yet")),
							item.mentions !== undefined && item.mentions > 0 &&
								h.view.style(s.count).children(h.text.style(s.countText).children(String(item.mentions))),
						),
					),
				)
		}
		const row = (item: SidebarRow) => {
			if (h.props.only === "dms" && isDm(item)) return dm(item)
			const ink = item.muted === true ? s.muted : {}
			return Pressable(h, { onPress: ConversationsScreenMessage.PressedRow({ href: item.href }), props: { ...pressFeedback(s.pressed) } })
				.key(item.id)
				.style(s.row)
				.prop("role", "link")
				.prop("accessibilityLabel", said(item))
				.children(
					h.view.style(s.mark).children(
						isDm(item)
							? Avatar(h, { id: item.people?.[0]?.id ?? item.id, name: item.people?.[0]?.name ?? item.name, size: "xs", decorative: true, inCall: item.inCall === true, ...(item.presence === undefined ? {} : { presence: item.presence }) })
							: item.kind === "private"
								? Icon(h, "lock", { size: 17, color: item.muted === true ? theme.color.faint : theme.color.muted })
								: h.text.style({ ...s.hash, ...ink }).children(item.kind === "app" ? "✦" : "#"),
					),
					h.text.style({ ...s.name, ...(item.unread === true ? s.unread : {}), ...ink }).prop("numberOfLines", 1).children(
						item.status === undefined ? item.name : `${item.name} ${item.status}`,
					),
					item.mentions !== undefined && item.mentions > 0 &&
						h.view.style(s.count).children(h.text.style(s.countText).children(String(item.mentions))),
				)
		}
		// a count says what it counts: Unreads counts conversations, as its screen does
		const jump = (label: string, href: string, icon: IconName, count = 0, noun = "item") =>
			Pressable(h, { onPress: ConversationsScreenMessage.PressedRow({ href }), props: { ...pressFeedback(s.pressed) } })
				.key(href)
				.style(s.row)
				.prop("role", "link")
				.prop("accessibilityLabel", count === 0 ? label : `${label}, ${formatCount(count, noun)}`)
				.children(
					h.view.style(s.mark).children(Icon(h, icon, { size: 18, color: theme.color.muted })),
					h.text.style({ ...s.name, ...(count > 0 ? s.unread : {}) }).children(label),
					count > 0 && h.text.style(s.jumpCount).children(formatNumber(count, "en-US")),
				)
		const rowsOf = (group: SidebarSection) => (h.props.only === "dms" ? group.rows.filter(isDm) : group.rows)
		const heading = (group: SidebarSection) => h.text.style(s.section).prop("role", "heading").children(group.label)
		return h.view.style(s.screen).children(
			Loaded(h, h.queries.workspace, {
				label: "Loading conversations",
				failed: "Couldn't load your conversations.",
				retry: ConversationsScreenMessage.PressedRetry(),
				ready: (workspace) => {
					const top = h.props.only === "all"
						? [DevicePush(h, { key: "push-prompt", props: { place: "prompt", system: "sample", open: null } }), h.view.key("jump").style(s.jump).children(
								jump("Search", searchHref(), "search"),
								jump("Unreads", unreadsHref(), "inbox", workspace.unreads, "conversation"),
								jump("Threads", threadsHref(), "thread", workspace.threads, "thread"),
								jump("Saved", savedHref(), "flag", workspace.saved),
								jump("Scheduled", scheduledHref(), "clock", workspace.scheduled, "message"),
								jump("Workflows", workflowsHref(), "flow"),
								jump("Browse channels", channelsHref(), "grid"),
							)]
						: [h.view.key("jump").style(s.jump).children(jump("New message", newMessageHref(), "pencil"))]
					const groups = workspace.sections.map((group) => ({ group, rows: rowsOf(group) })).filter((g) => g.rows.length > 0)
					// a lone group needs no heading: the screen's title names it
					const headed = groups.length > 1
					const entries = groups.flatMap(({ group, rows }) => [
						...(headed ? [{ key: `section:${group.id}`, group } as const] : []),
						...rows.map((item) => ({ key: item.id, item }) as const),
					])
					const dms = h.props.only === "dms"
					return VirtualList(h, {
						key: h.props.only,
						props: {
							keys: entries.map((e) => e.key),
							itemSize: theme.density.row,
							sizes: entries.map((e) => ("group" in e ? SECTION : dms && isDm(e.item) ? DM : theme.density.row)),
							initialCount: 40,
						},
						view: (vl) =>
							vl.list(h.scroll.style(s.list).contentContainerStyle(s.content).prop("testID", `conversations-${h.props.only}`).pipe(pageScroll(h, h.props.page))).children(
								LargeTitle(h, h.props.page),
								...top,
								entries.length === 0 && EmptyState(h, { title: dms ? "No direct messages yet" : "No conversations yet", headingLevel: 2 }),
								...vl.items.map((index) => {
									const entry = entries[index]!
									return vl.item({ element: h.view.key(entry.key), index }).children("group" in entry ? heading(entry.group) : row(entry.item))
								}),
							),
					})
				},
			}),
		)
	},
})
