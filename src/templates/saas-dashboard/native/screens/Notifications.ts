import { Pressable } from "@effect/ui-native/kit/Pressable"
import { VirtualList } from "@effect/ui-native/kit/VirtualList"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Avatar } from "../../../../native/Avatar.ts"
import { Button } from "../../../../native/Button.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { drawsLargeTitle, LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { alpha, themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { since } from "../../../shared/clock.ts"
import type { Notice } from "../../domain/Dashboard.ts"
import { ListNotices } from "../../queries/ListNotices.ts"
import { DashboardRoute } from "../../routes.ts"
import { ReloadDashboard } from "../../queries/ReloadDashboard.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { MarkRead } from "../../writes.ts"

// What happened, newest first, on a phone: all, unread or mentions. Opening one marks it read and
// follows its link; a long press marks it unread (or read) again; Mark all read clears the count.

const Filter = Schema.Literals(["all", "unread", "mentions"])

const NotificationsMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PickedFilter: { filter: Schema.String },
	PressedNotice: { id: Schema.String, href: Schema.String },
	PressedMarkAll: {},
	/** a long press, or a screen reader's action: read becomes unread and back */
	ToggledRead: { id: Schema.String, read: Schema.Boolean },
})

// one array per state, so a row's actions keep their identity between renders
const markUnread = [{ name: "toggle-read", label: "Mark unread" }]
const markRead = [{ name: "toggle-read", label: "Mark read" }]

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: t.space.md, paddingHorizontal: t.space.xl, paddingVertical: t.space.md },
	// under the large title, which brings its own space
	headUnder: { paddingTop: 0 },
	content: { paddingBottom: t.space.xxl },
	row: { flexDirection: "row", alignItems: "flex-start", gap: t.space.md, minHeight: t.density.control, paddingHorizontal: t.space.xl, paddingVertical: t.space.md, backgroundColor: t.color.panel },
	unread: { backgroundColor: alpha(t.color.accent, 0.05) },
	rowPressed: { backgroundColor: t.color.hover },
	text: { flex: 1, minWidth: 0, gap: t.space.xxs },
	what: { ...t.type.body, color: t.color.fg },
	excerpt: { ...t.type.body, fontSize: t.font.sm, color: t.color.muted },
	time: { ...t.type.meta, color: t.color.faint },
	dot: { width: 8, height: 8, marginTop: t.space.sm, borderRadius: t.corner.pill },
} as const))

export const Notifications = Native.component({
	name: "Notifications",
	props: Schema.Struct({ now: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({ filter: Filter }),
	message: NotificationsMessage,
	reads: { theme: themeSource },
	queries: { notices: { query: ListNotices, args: () => ({}) } },
}).make({
	init: () => ({ filter: "all" }),
	update: {
		PressedRetry: ($) => $.run(ReloadDashboard.make()),
		PickedFilter: ($, { filter }) => $.evolve({ filter: Schema.is(Filter)(filter) ? filter : "all" }),
		PressedNotice: ($, { id, href }) => {
			const read = $.run(MarkRead.make({ ids: [id], read: true }).pipe(Command.asNoop))
			return Option.match(DashboardRoute.parse(href), {
				onNone: () => read,
				onSome: (route) => read.run(Router.push(DashboardRoute, route).pipe(Command.asNoop)),
			})
		},
		ToggledRead: ($, { id, read }) =>
			$.run(MarkRead.make({ ids: [id], read }).pipe(Command.asNoop))
				.send(ToastProvider, showToast({ id: `read:${id}:${read}`, title: read ? "Marked read" : "Marked unread", variant: "neutral" })),
		PressedMarkAll: ($) => {
			const unread = AsyncResult.getOrElse($.queries.notices, () => [] as ReadonlyArray<Notice>).filter((n) => !n.read).map((n) => n.id)
			return unread.length === 0 ? $.model : $.run(MarkRead.make({ ids: unread, read: true }).pipe(Command.asNoop))
		},
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const result = h.queries.notices
		const all = AsyncResult.getOrElse(result, () => [] as ReadonlyArray<Notice>)
		const unread = all.filter((n) => !n.read).length
		const shown = all.filter((n) => model.filter === "all" || (model.filter === "unread" ? !n.read : n.mention === true))
		const row = (n: Notice, last: boolean) =>
			Pressable(h, { onPress: NotificationsMessage.PressedNotice({ id: n.id, href: n.href }), onLongPress: NotificationsMessage.ToggledRead({ id: n.id, read: !n.read }), props: { ...pressFeedback(s.rowPressed) } })
				.key(n.id)
				.style({ ...s.row, ...(n.read ? {} : s.unread) })
				.prop("role", "button")
				.prop("accessibilityLabel", `${n.read ? "" : "Unread. "}${n.actor.name} ${n.action} ${n.target}. ${since(n.at, h.props.now)}`)
				.prop("testID", `notice-${n.id}`)
				.prop("accessibilityActions", n.read ? markUnread : markRead)
				.on("accessibilityAction", () => NotificationsMessage.ToggledRead({ id: n.id, read: !n.read }))
				.children(
					h.view.style({ ...s.dot, backgroundColor: n.read ? "transparent" : theme.color.accent }),
					Avatar(h, { id: n.actor.id, name: n.actor.name, size: "sm", decorative: true }),
					h.view.style(s.text).children(
						h.text.style(s.what).children(`${n.actor.name} ${n.action} ${n.target}`),
						n.excerpt === undefined ? null : h.text.style(s.excerpt).prop("numberOfLines", 2).children(n.excerpt),
						h.text.style(s.time).children(since(n.at, h.props.now)),
					),
					// from the words' edge: the dot and the face hang in the margin
					!last && RowSeparator(h, { inset: theme.space.xl + 8 + theme.space.md + 24 + theme.space.md }),
				)
		const page = h.props.page
		// the title and the filter head the list and scroll away with it
		const header = h.view.key("header").children(
			LargeTitle(h, page),
			h.view.style(drawsLargeTitle(h, page) ? { ...s.head, ...s.headUnder } : s.head).children(
				SegmentedControl(h, {
					label: "Show",
					size: "sm",
					value: model.filter,
					options: [{ value: "all", label: "All" }, { value: "unread", label: "Unread", ...(unread === 0 ? {} : { count: unread }) }, { value: "mentions", label: "Mentions" }],
					onChange: (filter) => NotificationsMessage.PickedFilter({ filter }),
				}),
				Button(h, { label: "Mark all read", size: "sm", emphasis: "ghost", disabled: unread === 0, onPress: NotificationsMessage.PressedMarkAll() }),
			),
		)
		const rows = AsyncResult.isSuccess(result) ? shown : []
		// under the header when there are no notices: loading, or nothing in this filter
		const none = !AsyncResult.isSuccess(result)
			? QueryView(h, result, { label: "Loading notifications", fill: true, retry: NotificationsMessage.PressedRetry(), ready: () => null })
			: rows.length === 0 ? EmptyState(h, { title: model.filter === "unread" ? "All caught up" : "Nothing here yet", hint: "Payments, risks and mentions show here." }) : null
		// a feed that only grows: only the notices in view are drawn
		return h.view.style(s.screen).children(
			VirtualList(h, {
				key: model.filter,
				props: { keys: rows.map((n) => n.id), itemSize: 72, initialCount: 12 },
				view: (v) => v.list(h.scroll.style({ flex: 1 }).contentContainerStyle(s.content).prop("accessibilityLabel", "Notifications").pipe(pageScroll(h, page))).children(
					header,
					none,
					v.items.map((index) => v.item({ element: row(rows[index]!, index === rows.length - 1), index })),
				),
			}),
		)
	},
})
