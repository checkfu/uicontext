import { Pressable } from "@effect/ui-native/kit/Pressable"
import { VirtualList } from "@effect/ui-native/kit/VirtualList"
import * as Native from "@effect/ui-native/Native"
import { relativeTime } from "../domain/Time.ts"
import {
	actionOf,
	canDone,
	canRead,
	InboxCoreMessage,
	type InboxItem,
	InboxLogic,
	type InboxView,
	inboxRows,
	shownRows,
	displayEntries,
} from "../Inbox.core.ts"
import { only } from "../Emit.ts"
import { Menu } from "./Menu.ts"
import { labels, localeRead } from "../locale/labels.ts"
import { inboxLabels } from "../locale/en/inbox.ts"
import { Button } from "./Button.ts"
import { Icon } from "./Icon.ts"
import { LARGE_TEXT, themed, themeOf, pressFeedback } from "./Theme.ts"
import { a11yState, tabRole } from "./AccessibilityState.ts"

const { t } = labels(inboxLabels)

// The inbox on a phone: the same rows, views and rules as the browser's (../Inbox.core.ts), as
// pressable rows. A tap opens a row; Read and Done sit at its end, and a row waiting on the person
// shows its answers under it. The views are a row of tabs.

const VIEWS: ReadonlyArray<readonly [InboxView, "inbox.all" | "inbox.unread" | "inbox.snoozed"]> = [
	["all", "inbox.all"],
	["unread", "inbox.unread"],
	["snoozed", "inbox.snoozed"],
]

const styles = themed((t) => ({
	root: { flex: 1, backgroundColor: t.color.panel },
	// large text wraps the tools onto a line of their own rather than over the views
	tabs: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: t.space.sm, paddingHorizontal: t.space.lg, paddingVertical: t.space.md, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	// the caller's tools (`slots.trailing`) end the views row
	trailing: { flexGrow: 1, flexShrink: 0, flexDirection: "row", justifyContent: "flex-end", alignItems: "center" },
	tab: { paddingHorizontal: t.space.lg, minHeight: t.density.control, borderRadius: t.corner.pill, justifyContent: "center" },
	tabOn: { backgroundColor: t.color.selected },
	tabPressed: { backgroundColor: t.color.hover },
	tabText: { ...t.type.control, color: t.color.muted },
	tabTextOn: { color: t.color.fg, fontWeight: t.weight.semibold },
	item: { borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.xs, minHeight: t.density.row + t.space.lg, paddingEnd: t.space.sm },
	rowCurrent: { backgroundColor: t.color.selected },
	rowPressed: { backgroundColor: t.color.hover },
	mark: { width: t.space.xxl + t.space.md, alignSelf: "stretch", alignItems: "center", justifyContent: "center" },
	dot: { width: 8, height: 8, borderRadius: t.corner.pill, borderWidth: t.stroke.control, borderColor: "transparent" },
	dotOn: { backgroundColor: t.color.accent, borderColor: t.color.accent },
	dotRead: { borderColor: t.color.lineStrong },
	// the open press fills the row's height, so a tap above or below the words still opens it
	body: { flex: 1, minWidth: 0, gap: t.space.xxs, alignSelf: "stretch", justifyContent: "center", paddingVertical: t.space.md },
	titleRow: { flexDirection: "row", alignItems: "baseline", gap: t.space.md },
	title: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg, flex: 1, minWidth: 0 },
	titleUnread: { fontWeight: t.weight.semibold },
	titleClosed: { color: t.color.muted },
	summary: { ...t.type.body, color: t.color.muted },
	needs: { color: t.color.warning },
	time: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	actions: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm, paddingStart: t.space.xxl + t.space.md + t.space.xs, paddingEnd: t.space.xl, paddingBottom: t.space.md },
	empty: { padding: t.space.xxl * 2, alignItems: "center" },
	emptyText: { ...t.type.body, fontSize: t.font.lg, color: t.color.muted, textAlign: "center" },
	undo: { flexDirection: "row", alignItems: "center", gap: t.space.lg, paddingStart: t.space.xl, paddingEnd: t.space.sm, paddingVertical: t.space.sm, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	undoText: { ...t.type.body, flex: 1, color: t.color.fg },
} as const))

export const Inbox = Native.component(InboxLogic).make({
	view: (h, model) => {
		const props = h.props
		const s = styles(themeOf(h))
		const rows = shownRows(props, model)
		const unread = inboxRows(props.items, "all", props.now).filter((i) => !i.read).length
		const locale = props.locale ?? localeRead(h)?.locale
		const timeZone = props.timeZone ?? localeRead(h)?.timeZone

		// at the largest text sizes the time goes under the summary, so the title keeps the row's width
		const stacked = themeOf(h).textScale >= LARGE_TEXT
		const row = (item: InboxItem) => {
			const closed = item.closed !== undefined
			const needs = item.needsYou === true && !closed
			const record = `${item.prefix === undefined ? "" : `${item.prefix} `}${item.title}`
			const when = relativeTime(item.at, props.now, { ...(locale === undefined ? {} : { locale }), ...(timeZone === undefined ? {} : { timeZone }) }, "narrow")
			// the row's words in the order it shows them
			const said = t(h, "inbox.recordWhy", { record: `${record}, ${when}${needs ? `, ${t(h, "inbox.needsYou2")}` : ""}`, why: item.closed ?? item.summary })
			const answers = (item.actions ?? []).filter((a) => actionOf(props, item.id, a.id) !== undefined)
			return h.view
				.key(item.id)
				.style(s.item)
				.children(
					// the read toggle and Done sit beside the row's open press, not inside it
					h.view.style({ ...s.row, ...(props.current === item.id ? s.rowCurrent : {}) }).prop("testID", `inbox-item-${item.id}`).children(
						// the dot is the read toggle: filled while unread, a ring once read
						canRead(props)
							? Pressable(h, { onPress: InboxCoreMessage.ClickedRead({ item: item.id, read: !item.read }), props: { hitSlop: 4 } })
									.style(s.mark)
									.prop("role", "button")
									.prop("accessibilityLabel", item.read ? t(h, "inbox.markUnreadTitle", { title: item.title }) : t(h, "inbox.markReadTitle", { title: item.title }))
									.children(h.view.style({ ...s.dot, ...(item.read ? s.dotRead : s.dotOn) }))
							: h.view.style(s.mark).children(h.view.style({ ...s.dot, ...(item.read ? {} : s.dotOn) })),
						Pressable(h, { onPress: InboxCoreMessage.ClickedOpen({ item: item.id }), props: { ...pressFeedback(s.rowPressed) } })
							.style(s.body)
							.prop("role", "button")
							.prop("accessibilityLabel", item.read ? said : t(h, "inbox.recordUnread", { record: said }))
							.prop("testID", `inbox-row-${item.id}`)
							.children(
								h.view.style(s.titleRow).children(
									h.text
										.style({ ...s.title, ...(item.read ? {} : s.titleUnread), ...(closed ? s.titleClosed : {}) })
										.prop("numberOfLines", stacked ? 2 : 1)
										.children(item.prefix === undefined ? item.title : `${item.prefix}  ${item.title}`),
									!stacked && h.text.style(s.time).prop("testID", `inbox-time-${item.id}`).children(when),
								),
								h.text
									.style({ ...s.summary, ...(needs ? s.needs : {}) })
									.prop("numberOfLines", props.preview === "two-lines" ? 2 : 1)
									.children(needs ? `${t(h, "inbox.needsYou2")} · ${item.summary}` : (item.closed ?? item.summary)),
								stacked && h.text.style(s.time).prop("testID", `inbox-time-${item.id}`).children(when),
							),
						canDone(props) &&
							// a check, not the word: on a phone the title needs the width
							Button(h, {
								label: t(h, "inbox.done"),
								iconOnly: true,
								size: "sm",
								emphasis: "ghost",
								icon: Icon(h, "check", { size: 18, color: themeOf(h).color.muted }),
								onPress: InboxCoreMessage.ClickedDone({ item: item.id }),
							}),
					),
					answers.length > 0 &&
						h.view
							.style(s.actions)
							.prop("accessibilityLabel", t(h, "inbox.answerTitle", { title: item.title }))
							.children(
								...answers.map((a) =>
									Button(h, {
										label: a.label,
										size: "sm",
										tone: a.tone ?? "neutral",
										onPress: InboxCoreMessage.ClickedItemAction({ item: item.id, action: a.id }),
									}).key(a.id),
								),
							),
				)
		}

		return h.view.style(s.root).children(
			h.view
				.style(s.tabs)
				.prop("role", "tablist")
				.prop("accessibilityLabel", t(h, "inbox.labelViews", { label: props.label }))
				.children(
					...VIEWS.map(([view, key]) => {
						const on = model.view === view
						const label = t(h, key)
						return Pressable(h, { onPress: InboxCoreMessage.PickedView({ view }), props: { ...pressFeedback(s.tabPressed) } })
							.key(view)
							.style({ ...s.tab, ...(on ? s.tabOn : {}) })
							.prop("role", tabRole(themeOf(h).os))
							.prop("accessibilityState", a11yState({ selected: on }))
							.children(h.text.style({ ...s.tabText, ...(on ? s.tabTextOn : {}) }).children(view === "unread" && unread > 0 ? `${label} ${unread}` : label))
					}),
					h.view.style(s.trailing).children(
						props.arrange === true &&
							Menu(h, {
								key: "display",
								props: {
									label: t(h, "inbox.display"),
									size: "sm",
									emphasis: "ghost",
									entries: displayEntries(model, {
										ordering: t(h, "inbox.ordering"),
										newest: t(h, "inbox.newestFirst"),
										oldest: t(h, "inbox.oldestFirst"),
										unreadFirst: t(h, "inbox.unreadFirst"),
									}),
								},
								onEmit: only({
									RequestedPickRadio: ({ value }) => InboxCoreMessage.PickedOrder({ order: value === "oldest" ? "oldest" : "newest" }),
									RequestedToggle: ({ checked }) => InboxCoreMessage.ToggledUnreadFirst({ on: checked }),
								}),
							}),
						h.slots.trailing,
					),
				),
			rows.length === 0
				? h.view.style(s.empty).children(
						h.text
							.style(s.emptyText)
							.children(
								model.view === "snoozed"
									? t(h, "inbox.nothingSnoozed")
									: model.view === "unread"
										? t(h, "inbox.nothingUnread")
										: (props.empty ?? t(h, "inbox.youReAllCaught")),
							),
					)
				: // rows are measured as they draw, so one that holds answers can be taller than the rest
					VirtualList(h, {
						props: { keys: rows.map((item) => item.id), itemSize: 72 },
						view: (list) =>
							list
								.list(h.scroll.style({ flex: 1 }).prop("accessibilityLabel", props.label))
								.children(list.items.map((index) => list.item({ element: row(rows[index]!), index }))),
					}),
			props.undo != null &&
				h.view.style(s.undo).prop("accessibilityLiveRegion", "polite").children(
					h.text.style(s.undoText).prop("numberOfLines", 1).children(props.undo.text),
					Button(h, { label: t(h, "inbox.undo"), size: "sm", emphasis: "ghost", tone: "accent", onPress: InboxCoreMessage.ClickedUndo() }),
				),
		)
	},
})
