import { Link } from "@effect/ui-native/kit/Link"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import { VirtualList } from "@effect/ui-native/kit/VirtualList"
import * as Native from "@effect/ui-native/Native"
import { ActivityFilter, ActivityInboxLogic, ActivityInboxMessage, type ActivityItem, type ActivityKind, activityShown, filterLabels, kindsOf, verb } from "../ActivityInbox.core.ts"
import { formatNumber } from "../domain/Format.ts"
import { relativeTime } from "../domain/Time.ts"
import { labels, localeRead } from "../locale/labels.ts"
import { activityInboxLabels } from "../locale/en/activityInbox.ts"
import { Button } from "./Button.ts"
import { GlyphView } from "./Glyph.ts"
import { Icon } from "./Icon.ts"
import { alpha, themed, themeOf, pressFeedback, lineOf } from "./Theme.ts"
import { a11yState } from "./AccessibilityState.ts"

export { ActivityFilter, ActivityInboxEvents, ActivityInboxProps, ActivityItem } from "../ActivityInbox.core.ts"

const { t } = labels(activityInboxLabels)

// Activity Inbox on a phone: mentions, thread replies and reactions aimed at the reader. Filters
// wrap onto a second line when they don't fit, each with its unread count; a row says who, where and what,
// and a tap opens the message at its `href` through the app's router and marks it read. The same
// rules and events as the browser's (../ActivityInbox.core.ts). Past 50 rows the list draws only
// what's on screen.
//
//   ActivityInbox(h, { props: { items, filter: "all", now }, onEmit: { RequestedFilter: ..., RequestedMarkRead: ..., RequestedMarkAllRead: ... } })

const styles = themed((t) => ({
	root: { flex: 1, minHeight: 0 },
	// the bar, the items and the empty line start at the screen's gutter, in line with the large title
	bar: { flexDirection: "row", alignItems: "flex-start", gap: t.space.sm, paddingVertical: t.space.md, paddingHorizontal: t.space.xl, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	// the chips wrap rather than scroll, so none is cut at the edge
	filters: { flex: 1, minWidth: 0, flexDirection: "row", flexWrap: "wrap", gap: t.space.xs },
	filter: {
		flexDirection: "row",
		alignItems: "center",
		gap: t.space.xs,
		minHeight: t.density.control,
		minWidth: t.density.control,
		justifyContent: "center",
		paddingHorizontal: t.space.lg,
		borderWidth: t.stroke.hairline,
		borderColor: t.color.line,
		borderRadius: t.corner.pill,
	},
	filterOn: { backgroundColor: t.color.fg, borderColor: t.color.fg },
	filterPressed: { backgroundColor: t.color.hover },
	filterText: { ...t.type.control, color: t.color.fg },
	filterTextOn: { color: t.color.panel },
	filterCount: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	filterCountOn: { color: t.color.panel },
	markAll: { flexShrink: 0 },
	list: { flex: 1 },
	open: { flex: 1, flexDirection: "row", alignItems: "flex-start", gap: t.space.md, minWidth: 0 },
	item: { flexDirection: "row", alignItems: "flex-start", gap: t.space.md, paddingVertical: t.space.md, paddingHorizontal: t.space.xl, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	unread: { backgroundColor: alpha(t.color.info, 0.05) },
	pressed: { backgroundColor: t.color.hover },
	face: { width: 36, height: 36 },
	kindMark: {
		position: "absolute",
		end: -4,
		bottom: -4,
		width: 18,
		height: 18,
		borderRadius: t.corner.pill,
		alignItems: "center",
		justifyContent: "center",
		backgroundColor: t.color.panel,
		borderWidth: t.stroke.hairline,
		borderColor: t.color.line,
	},
	kindText: { fontSize: t.font.xs, lineHeight: lineOf(t, "title", t.font.xs), color: t.color.fg },
	text: { flex: 1, minWidth: 0, gap: t.space.xxs },
	what: { ...t.type.body, color: t.color.muted },
	whatUnread: { color: t.color.fg, fontWeight: t.weight.semibold },
	snippet: { ...t.type.body, color: t.color.fg },
	side: { alignItems: "flex-end", gap: t.space.xs },
	time: { ...t.type.meta, color: t.color.faint, fontVariant: ["tabular-nums"] },
	dot: { width: 8, height: 8, borderRadius: t.corner.pill, backgroundColor: t.color.info },
	empty: { ...t.type.body, color: t.color.muted, textAlign: "center", paddingVertical: t.space.xxl, paddingHorizontal: t.space.xl },
} as const))

const kindGlyph: Record<ActivityKind, string> = { mention: "@", thread: "💬", reaction: "", app: "⚙️" }

export const ActivityInbox = Native.component(ActivityInboxLogic).make({
	view: (h) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		const locale = localeRead(h)?.locale
		const timeZone = localeRead(h)?.timeZone
		const shown = activityShown(props.items, props.filter)
		const unread = shown.filter((i) => i.unread).length

		const filter = (f: ActivityFilter) => {
			const on = f === props.filter
			const n = props.items.filter((i) => i.unread && kindsOf[f].includes(i.kind)).length
			return Pressable(h, { onPress: ActivityInboxMessage.ClickedFilter({ filter: f }), props: { ...pressFeedback(on ? {} : s.filterPressed) } })
				.key(f)
				.style({ ...s.filter, ...(on ? s.filterOn : {}) })
				.prop("role", "button")
				.prop("accessibilityLabel", n > 0 ? `${filterLabels[f]}${t(h, "activityInbox.nUnread", { n })}` : filterLabels[f])
				.prop("accessibilityState", a11yState({ selected: on }))
				.children(
					h.text.style({ ...s.filterText, ...(on ? s.filterTextOn : {}) }).children(filterLabels[f]),
					n > 0 && h.text.style({ ...s.filterCount, ...(on ? s.filterCountOn : {}) }).children(formatNumber(n, locale)),
				)
		}

		const row = (item: ActivityItem) => {
			const what = verb(item)
			const format = { ...(locale === undefined ? {} : { locale }), ...(timeZone === undefined ? {} : { timeZone }) }
			// "5m ago" fits beside the row; a screen reader hears it, then says it in full
			const when = relativeTime(item.at, props.now, format, "narrow")
			return h.view.key(item.id).style({ ...s.item, ...(item.unread ? s.unread : {}) }).children(
				Link(h, { href: item.href, onPress: ActivityInboxMessage.ClickedItem({ id: item.id }), props: { ...pressFeedback(s.pressed) } })
					.style(s.open)
					.prop("role", "link")
					.prop("accessibilityLabel", `${what}. ${item.snippet}. ${when}, ${relativeTime(item.at, props.now, format)}${item.unread ? `. ${t(h, "activityInbox.unread")}` : ""}`)
					.prop("testID", `activity-${item.id}`)
					.children(
						// the face and its mark repeat who and what the row says
						h.view.style(s.face).prop("importantForAccessibility", "no-hide-descendants").prop("accessibilityElementsHidden", true).children(
							GlyphView(h, { _tag: "Person", id: item.actor.id, name: item.actor.name, agent: item.actor.kind !== "person" }, 36),
							h.view.style(s.kindMark).children(h.text.style(s.kindText).prop("allowFontScaling", false).children(item.kind === "reaction" ? ((item.emoji ?? "").split(" ")[0] ?? "") : kindGlyph[item.kind])),
						),
						h.view.style(s.text).children(
							h.text.style({ ...s.what, ...(item.unread ? s.whatUnread : {}) }).children(what),
							h.text.style(s.snippet).prop("numberOfLines", 2).children(item.snippet),
						),
						h.view.style(s.side).children(h.text.style(s.time).children(when), item.unread && h.view.style(s.dot)),
					),
				item.unread &&
					Button(h, {
						label: t(h, "activityInbox.markReadVerb", { verb: what }),
						iconOnly: true,
						emphasis: "ghost",
						size: "sm",
						icon: Icon(h, "check", { size: 16, color: theme.color.muted }),
						onPress: ActivityInboxMessage.ClickedMarkRead({ id: item.id }),
					}),
			)
		}

		const empty = shown.length === 0
			? props.filter === "all" ? t(h, "activityInbox.nothingYetMentionsReplies") : t(h, "activityInbox.noTolowercaseYet", { toLowerCase: filterLabels[props.filter].toLowerCase() })
			: null

		return h.view.style(s.root).prop("accessibilityLabel", t(h, "activityInbox.activity")).children(
			h.view.style(s.bar).children(
				h.view
					.style(s.filters)
					.prop("role", "group")
					.prop("accessibilityLabel", t(h, "activityInbox.show"))
					.children(ActivityFilter.literals.map(filter)),
				h.view.style(s.markAll).children(Button(h, { label: t(h, "activityInbox.markAllRead"), size: "sm", emphasis: "ghost", disabled: unread === 0, onPress: ActivityInboxMessage.ClickedMarkAllRead() })),
			),
			empty !== null
				? h.text.style(s.empty).prop("role", "status").prop("accessibilityLiveRegion", "polite").children(empty)
				: shown.length <= 50
					? h.scroll.style(s.list).prop("accessibilityLabel", filterLabels[props.filter]).children(shown.map(row))
					: VirtualList(h, {
							props: { keys: shown.map((i) => i.id), itemSize: 84 },
							view: (list) =>
								list
									.list(h.scroll.style(s.list).prop("accessibilityLabel", filterLabels[props.filter]))
									.children(list.items.map((index) => list.item({ element: row(shown[index]!), index }))),
						}),
		)
	},
})
