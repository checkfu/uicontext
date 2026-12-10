import { VirtualList } from "@effect/ui-native/kit/VirtualList"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { localeRead } from "../../../../locale/labels.ts"
import { Avatar, avatarBox } from "../../../../native/Avatar.ts"
import { PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { Badge } from "../../../../native/Badge.ts"
import { Button } from "../../../../native/Button.ts"
import { Chip } from "../../../../native/Chip.ts"
import { Chart } from "../../../../native/Chart.ts"
import { DescriptionList } from "../../../../native/DescriptionList.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { TextField } from "../../../../native/TextField.ts"
import { type Theme, themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { since } from "../../../shared/clock.ts"
import { addDays } from "../../../../dates/DateMath.ts"
import { dateTime, localDate, money, number } from "../../components/format.ts"
import { type User, UsersArgs } from "../../domain/Analytics.ts"
import { GetUser } from "../../queries/GetUser.ts"
import { ListUsers } from "../../queries/ListUsers.ts"
import { ReloadReports } from "../../queries/ReloadReports.ts"
import { AnalyticsRoute } from "../../routes.ts"
import { Card, chartWidth, Row, styles } from "../parts.ts"
import { reportSource } from "../report.ts"

// People on a phone: everyone in the segment, most recently seen first, searched by name or email,
// with more at the end of the list; a person opens over it with their numbers, sessions a day over
// four weeks, and what they did lately.

const pageSize = 25

const UsersMessage = UiSchema.TaggedEnum({
	Searched: { query: Schema.String },
	PickedSort: { sort: UsersArgs.fields.sort },
	PressedMore: {},
	PressedUser: { id: Schema.String },
	PressedRetry: {},
})

// the browser's sorts, by the words it uses
const sorts = [
	{ value: "lastSeen", label: "Last seen" },
	{ value: "signedUp", label: "Newest" },
	{ value: "revenue", label: "Revenue" },
	{ value: "events", label: "Most active" },
] as const

const pieces = themed((t) => ({
	tools: { gap: t.space.md },
	sorts: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
	content: { padding: t.space.lg, paddingBottom: t.space.xxl },
	gap: { marginBottom: t.space.lg },
	after: { marginTop: t.space.lg },
	// the card the rows sit in, drawn a row at a time
	slice: { paddingHorizontal: t.space.lg, paddingTop: t.space.md, backgroundColor: t.color.panel, borderColor: t.color.line, borderStartWidth: t.stroke.hairline, borderEndWidth: t.stroke.hairline },
	sliceFirst: { paddingTop: t.space.lg, borderTopWidth: t.stroke.hairline, borderTopStartRadius: t.corner.card, borderTopEndRadius: t.corner.card },
	sliceLast: { paddingBottom: t.space.lg, borderBottomWidth: t.stroke.hairline, borderBottomStartRadius: t.corner.card, borderBottomEndRadius: t.corner.card },
} as const))

export const UsersScreen = Native.component({
	name: "AnalyticsUsers",
	props: Schema.Struct({}),
	model: Schema.Struct({ query: Schema.String, shown: Schema.Number, sort: UsersArgs.fields.sort }),
	message: UsersMessage,
	reads: { theme: themeSource, report: reportSource },
	queries: {
		users: { query: ListUsers, debounce: "200 millis", args: ({ model, reads }) => ({ query: model.query, page: 1, pageSize: model.shown, segment: reads.report.segment, sort: model.sort }) },
	},
}).make({
	init: () => ({ query: "", shown: pageSize, sort: "lastSeen" as const }),
	update: {
		Searched: ($, { query }) => $.evolve({ query, shown: pageSize }),
		PickedSort: ($, { sort }) => $.evolve({ sort, shown: pageSize }),
		PressedMore: ($) => $.evolve({ shown: (n) => Math.min(100, n + pageSize) }),
		PressedUser: ($, { id }) => $.run(Router.push(AnalyticsRoute, AnalyticsRoute.User({ params: { id } })).pipe(Command.asNoop)),
		PressedRetry: ($) => $.run(ReloadReports.make()),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const p = pieces(theme)
		const locale = localeRead(h)?.locale ?? "en-US"
		const result = h.queries.users
		const search = h.view.style(p.tools).children(
			TextField(h, { label: "Search people", value: model.query, placeholder: "Name or email", returnKey: "search", autoCapitalize: "none", onChange: (query) => UsersMessage.Searched({ query }), testID: "users-search" }),
			h.view.style(p.sorts).prop("role", "radiogroup").prop("accessibilityLabel", "Sort by").children(
				sorts.map((o) => h.view.key(o.value).children(Chip(h, { label: o.label, selected: model.sort === o.value, onPress: UsersMessage.PickedSort({ sort: o.value }), testID: `users-sort-${o.value}` }))),
			),
		)
		const row = (user: User, i: number) => Row(h, {
			key: user.id,
			last: i === rows.length - 1,
			inset: 24 + themeOf(h).space.md,
			title: user.name,
			meta: `${user.plan} · ${user.country} · seen ${since(user.lastSeen, h.reads.report.now, locale)}`,
			value: user.revenue === 0 ? "—" : money(user.revenue, locale),
			lead: Avatar(h, { id: user.id, name: user.name, size: "sm", decorative: true }),
			onPress: UsersMessage.PressedUser({ id: user.id }),
			testID: `user-row-${user.id}`,
		})
		const scroll = h.scroll.style(s.scroll).prop("keyboardShouldPersistTaps", "handled")
		if (!AsyncResult.isSuccess(result) || result.value.rows.length === 0) {
			return h.view.style(s.screen).children(
				scroll.contentContainerStyle(s.content).children(
					search,
					AsyncResult.isSuccess(result)
						? EmptyState(h, { title: "No one matches", hint: model.query === "" ? "No one in this segment yet." : "Try another name or email." })
						: h.view.key("query").children(QueryView(h, result, { label: "Loading people", retry: UsersMessage.PressedRetry(), ready: () => null })),
				),
			)
		}
		// up to a hundred people: only the rows in view are drawn, each a slice of one card
		const { rows, total } = result.value
		const more = rows.length < total && model.shown < 100
		const keys = [":search", ":total", ...rows.map((u) => u.id), ...(more ? [":more"] : [])]
		const slice = (i: number) => ({ ...p.slice, ...(i === 0 ? p.sliceFirst : {}), ...(i === rows.length - 1 ? p.sliceLast : {}) })
		const item = (key: string, i: number) =>
			key === ":search" ? h.view.key(key).style(p.gap).children(search)
			: key === ":total" ? h.view.key(key).style(p.gap).children(h.text.style(s.hint).children(`${number(total, locale)} ${total === 1 ? "person" : "people"}`))
			: key === ":more" ? h.view.key(key).style(p.after).children(Button(h, { label: "Show more", onPress: UsersMessage.PressedMore(), testID: "users-more" }))
			: h.view.key(key).style(slice(i - 2)).children(row(rows[i - 2]!, i - 2))
		return h.view.style(s.screen).children(
			VirtualList(h, {
				props: { keys, itemSize: 56, initialCount: 16 },
				view: (v) => v.list(scroll.contentContainerStyle(p.content).prop("accessibilityLabel", "People")).children(v.items.map((index) => v.item({ element: item(keys[index]!, index), index }))),
			}),
		)
	},
})

const UserMessage = UiSchema.TaggedEnum({
	ReadDay: { x: Schema.Union([Schema.String, Schema.Number]) },
	PressedEvent: { name: Schema.String },
	PressedRetry: {},
})

/** How far a person's page scrolls before their name is under the bar: the padding, then the name, centered on the avatar beside it. */
export const userTitlePast = (t: Theme) => {
	const lines = t.type.control.lineHeight + 2 + t.type.meta.lineHeight
	const row = Math.max(t.density.control, avatarBox("lg"), lines) + t.space.sm * 2
	return t.space.lg + (row - lines) / 2 + t.type.control.lineHeight
}

export const UserScreen = Native.component({
	name: "AnalyticsUser",
	props: Schema.Struct({ id: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({ day: Schema.NullOr(Schema.String) }),
	message: UserMessage,
	reads: { theme: themeSource, report: reportSource },
	queries: { user: { query: GetUser, args: ({ props }) => ({ id: props.id }) } },
}).make({
	init: () => ({ day: null }),
	update: {
		ReadDay: ($, { x }) => $.evolve({ day: String(x) }),
		PressedEvent: ($, { name }) => $.run(Router.push(AnalyticsRoute, AnalyticsRoute.Event({ params: { name } })).pipe(Command.asNoop)),
		PressedRetry: ($) => $.run(ReloadReports.make()),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const locale = localeRead(h)?.locale ?? "en-US"
		const result = h.queries.user
		if (!AsyncResult.isSuccess(result)) return h.view.style(s.screen).children(QueryView(h, result, { label: "Loading this person", fill: true, retry: UserMessage.PressedRetry(), ready: () => null }))
		const { user, activity, recent } = result.value
		const today = localDate(h.reads.report.now)
		const days = activity.map((sessions, i) => ({ x: addDays(today, i - activity.length + 1), y: sessions }))
		return h.view.style(s.screen).children(
			h.scroll.style(s.scroll).contentContainerStyle(s.content).pipe(pageScroll(h, h.props.page)).children(
				h.view.key("who").style(s.row).children(
					Avatar(h, { id: user.id, name: user.name, size: "lg", decorative: true }),
					h.view.style(s.rowText).children(
						h.text.style(s.title).prop("role", "heading").children(user.name),
						h.text.style(s.rowMeta).children(user.email),
					),
					Badge(h, { label: user.plan }),
				),
				Card(h, null, [DescriptionList(h, {
					label: `${user.name}'s numbers`,
					items: [
						{ term: "Signed up", value: since(user.signedUp, h.reads.report.now, locale) },
						{ term: "Last seen", value: since(user.lastSeen, h.reads.report.now, locale) },
						{ term: "Sessions", value: number(user.sessions, locale) },
						{ term: "Events", value: number(user.events, locale) },
						{ term: "Revenue", value: user.revenue === 0 ? "—" : money(user.revenue, locale) },
						{ term: "From", value: `${user.source} · ${user.country} · ${user.device}` },
					],
				})], "facts"),
				Card(h, "Sessions a day", [Chart(h, {
					type: "bar",
					label: `${user.name}'s sessions a day over the last four weeks`,
					series: [{ id: "sessions", label: "Sessions", points: days }],
					x: { kind: "time", unit: "day" },
					width: chartWidth(theme, h.reads.report.width),
					height: 140,
					active: model.day,
					onSelect: (x) => UserMessage.ReadDay({ x }),
					locale,
				})], "activity"),
				Card(h, "Lately", recent.length === 0
					? [h.text.style(s.hint).children("Nothing in the last four weeks.")]
					: recent.map((o, i) => Row(h, { key: o.id, last: i === recent.length - 1, title: o.event, meta: `${dateTime(o.at, locale)}${o.detail === "" ? "" : ` · ${o.detail}`}`, onPress: UserMessage.PressedEvent({ name: o.event }) })), "recent"),
			),
		)
	},
})
