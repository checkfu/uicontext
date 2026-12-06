import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../agent/Agent.ts"
import { Avatar } from "../../../../Avatar.ts"
import { dayLabel, shortTime } from "../../../../blocks/saas/NotificationCenter.ts"
import { Button } from "../../../../Button.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { SegmentedControl } from "../../../../SegmentedControl.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, font, motion, space } from "../../../../tokens.stylex.ts"
import { timeZone } from "../../../shared/clock.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { company, type Notice, NoticesTag } from "../../domain/Dashboard.ts"
import { ListNotices } from "../../queries/ListNotices.ts"
import { ReloadDashboard } from "../../queries/ReloadDashboard.ts"
import { DashboardRoute, settingsHref } from "../../routes.ts"
import { Dashboard, DashboardLive } from "../../services/Dashboard.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/notifications`: what happened that the team should know, grouped by day. Opening one marks it
// read and follows its link; its dot marks it read or unread without opening it.

const NotificationsPageMessage = UiSchema.TaggedEnum({
	PickedFilter: { filter: Schema.String },
	ClickedNotice: { id: Schema.String },
	ClickedDot: { id: Schema.String, read: Schema.Boolean },
	ClickedMarkAll: {},
	ClickedRetry: {},
})

/** Marks notices read or unread. */
export class MarkRead extends Command.Service<MarkRead>()("dashboard/MarkRead", {
	args: { ids: Schema.Array(Schema.String), read: Schema.Boolean },
	mode: "queue",
	invalidates: () => [NoticesTag],
}) {
	static readonly layer = this.toLayer(Dashboard.useSync((dashboard) => ({ ids, read }) => dashboard.markRead(ids, read)))
}

const Filter = Schema.Literals(["all", "unread", "mentions"])
type Filter = typeof Filter.Type

const NotificationsAgent = Agent.contract({
	component: "NotificationsPage",
	message: NotificationsPageMessage,
	id: () => "dashboard-notifications",
	label: () => "Notifications",
	snapshot: { schema: Schema.Struct({ filter: Filter }), from: (model: { readonly filter: Filter }) => ({ filter: model.filter }) },
	actions: {
		PickedFilter: { description: "Show all, unread or mentions" },
		ClickedMarkAll: { description: "Mark every notification read" },
	},
})

const styles = stylex.create({
	body: { display: "grid", gap: space.lg, alignContent: "start", width: "100%", maxWidth: 720, marginInline: "auto", boxSizing: "border-box", paddingBlock: space.xl,
		paddingInline: { default: space.xl, "@container (max-width: 640px)": space.lg } },
	tools: { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: space.md },
	day: { display: "grid", gap: space.xs },
	dayLabel: { margin: 0, paddingInline: space.md, color: color.muted, fontSize: font.xs, fontWeight: 500 },
	list: { display: "grid", gap: 2, margin: 0, padding: 0, listStyle: "none" },
	row: { position: "relative", display: "flex", alignItems: "flex-start", gap: space.md, paddingBlock: space.md, paddingInline: space.md, borderRadius: corner.control,
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } },
		transitionProperty: "background-color", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut },
	unread: { backgroundColor: `color-mix(in srgb, ${color.accent} 5%, transparent)` },
	link: { display: "grid", gap: 2, flexGrow: 1, minWidth: 0, color: color.fg, textDecoration: "none", fontSize: font.sm, lineHeight: 1.45, outline: "none",
		"::after": { content: "''", position: "absolute", inset: 0, borderRadius: corner.control },
		":focus-visible::after": { outline: `2px solid ${color.focusRing}`, outlineOffset: -2 } },
	what: { overflowWrap: "anywhere" },
	strong: { fontWeight: 600 },
	excerpt: { color: color.muted, overflowWrap: "anywhere" },
	time: { color: color.faint, fontSize: font.xs, fontVariantNumeric: "tabular-nums" },
	dot: { position: "relative", zIndex: 1, display: "grid", placeItems: "center", flexShrink: 0, width: 28, height: 28, padding: 0, borderWidth: 0, borderRadius: corner.pill,
		backgroundColor: "transparent", cursor: "pointer", outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` } },
	dotMark: { width: 8, height: 8, borderRadius: corner.pill, boxShadow: `inset 0 0 0 1.5px ${color.lineStrong}` },
	dotOn: { backgroundColor: color.accent, boxShadow: "none" },
})

export const NotificationsPageNoDeps = Html.component({
	name: "NotificationsPage",
	props: Schema.Struct({ now: Schema.String }),
	model: Schema.Struct({ filter: Filter }),
	message: NotificationsPageMessage,
	reads: { locale: localeSource },
	queries: { notices: { query: ListNotices, args: () => ({}) } },
}).make({
	init: () => ({ filter: "all" }),
	subscriptions: ($) => [NotificationsAgent($)],
	update: {
		PickedFilter: ($, { filter }) => $.evolve({ filter: Schema.is(Filter)(filter) ? filter : "all" }),
		ClickedNotice: ($, { id }) => $.run(MarkRead.make({ ids: [id], read: true })),
		ClickedDot: ($, { id, read }) => $.run(MarkRead.make({ ids: [id], read })),
		ClickedMarkAll: ($) => {
			const unread = AsyncResult.getOrElse($.queries.notices, () => [] as ReadonlyArray<Notice>).filter((n) => !n.read).map((n) => n.id)
			return unread.length === 0 ? $.model : $.run(MarkRead.make({ ids: unread, read: true }))
		},
		ClickedRetry: ($) => $.run(ReloadDashboard.make()),
	},
	view: (h, model) => {
		const { now } = h.props
		const result = h.queries.notices
		const all = AsyncResult.getOrElse(result, () => [] as ReadonlyArray<Notice>)
		const shown = all.filter((n) => model.filter === "all" || (model.filter === "unread" ? !n.read : n.mention === true))
		const days = new Map<string, Array<Notice>>()
		for (const n of shown) {
			const label = dayLabel(n.at, now, { timeZone, locale: localeOf(h, undefined) ?? "en-US" })
			days.set(label, [...(days.get(label) ?? []), n])
		}
		const unread = all.filter((n) => !n.read).length
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, {
				trail: [{ label: company.name, href: DashboardRoute.print(DashboardRoute.Overview()) }, { label: "Notifications" }],
				actions: [h.a.attrs({ href: settingsHref("notifications") }).children("Settings")],
			}),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(
				h.div.attrs(sx(styles.tools)).children(
					SegmentedControl(h, { label: "Show", size: "sm", value: model.filter,
						options: [{ value: "all", label: "All" }, { value: "unread", label: unread === 0 ? "Unread" : `Unread ${unread}` }, { value: "mentions", label: "Mentions" }],
						onChange: (filter) => NotificationsPageMessage.PickedFilter({ filter }) }),
					Button(h, { size: "sm", emphasis: "ghost" }).attrs({ disabled: unread === 0 ? "" : undefined }).on("click", NotificationsPageMessage.ClickedMarkAll()).children("Mark all read"),
				),
				QueryView(h, result, {
					label: "Loading notifications",
					fill: true,
					loading: () => SkeletonList(h, { label: "Loading notifications", shape: "rows", count: 5 }),
					isEmpty: () => shown.length === 0,
					empty: () => EmptyState(h, { title: model.filter === "unread" ? "You’re all caught up" : model.filter === "mentions" ? "No mentions yet" : "Nothing yet",
						hint: model.filter === "all" ? "Payments, mentions and account changes show here." : "Show all to see earlier notifications." }),
					copy: { Unreachable: "Couldn’t load notifications." },
					retry: NotificationsPageMessage.ClickedRetry(),
					ready: () => [...days.entries()].map(([label, items]) => h.section.key(label).attrs({ "aria-label": label, ...sx(styles.day) }).children(
						h.h2.attrs(sx(styles.dayLabel)).children(label),
						h.ul.attrs(sx(styles.list)).children(items.map((n) => h.li.key(n.id).attrs(sx(styles.row, !n.read && styles.unread)).children(
							Avatar(h, { id: n.actor.id, name: n.actor.name, size: "sm", decorative: true }),
							h.a.attrs({ href: n.href, ...sx(styles.link) }).on("click", NotificationsPageMessage.ClickedNotice({ id: n.id })).children(
								h.span.attrs(sx(styles.what)).children(h.span.attrs(sx(styles.strong)).children(n.actor.name), ` ${n.action} `, h.span.attrs(sx(styles.strong)).children(n.target)),
								n.excerpt !== undefined && h.span.attrs(sx(styles.excerpt)).children(`“${n.excerpt}”`),
								h.time.attrs({ datetime: n.at, ...sx(styles.time) }).children(shortTime(n.at, now, { timeZone, locale: localeOf(h, undefined) ?? "en-US" })),
							),
							h.button.attrs({ type: "button", "aria-label": n.read ? "Mark unread" : "Mark read", title: n.read ? "Mark unread" : "Mark read", ...sx(styles.dot) })
								.on("click", NotificationsPageMessage.ClickedDot({ id: n.id, read: !n.read }))
								.children(h.span.attrs({ "aria-hidden": "true", ...sx(styles.dotMark, !n.read && styles.dotOn) })),
						))),
					)),
				}),
			)),
		)
	},
})

export const NotificationsPage = NotificationsPageNoDeps.pipe(Component.provide(Layer.mergeAll(ListNotices.layer, MarkRead.layer).pipe(Layer.provide(DashboardLive))))

export const unreadOf = (notices: ReadonlyArray<Notice>) => notices.filter((n) => !n.read).length
