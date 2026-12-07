import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { localeRead } from "../../../../locale/labels.ts"
import { Avatar } from "../../../../native/Avatar.ts"
import { Badge } from "../../../../native/Badge.ts"
import { Button } from "../../../../native/Button.ts"
import { Callout } from "../../../../native/Callout.ts"
import { Chart } from "../../../../native/Chart.ts"
import { DescriptionList } from "../../../../native/DescriptionList.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { Skeleton } from "../../../../native/Skeleton.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themeOf, themeSource } from "../../../../native/Theme.ts"
import { since } from "../../../shared/clock.ts"
import { addDays } from "../../../../dates/DateMath.ts"
import { dateTime, localDate, money, number } from "../../components/format.ts"
import type { User } from "../../domain/Analytics.ts"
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
	PressedMore: {},
	PressedUser: { id: Schema.String },
	PressedRetry: {},
})

export const UsersScreen = Native.component({
	name: "AnalyticsUsers",
	props: Schema.Struct({}),
	model: Schema.Struct({ query: Schema.String, shown: Schema.Number }),
	message: UsersMessage,
	reads: { theme: themeSource, report: reportSource },
	queries: {
		users: { query: ListUsers, debounce: "200 millis", args: ({ model, reads }) => ({ query: model.query, page: 1, pageSize: model.shown, segment: reads.report.segment, sort: "lastSeen" as const }) },
	},
}).make({
	init: () => ({ query: "", shown: pageSize }),
	update: {
		Searched: ($, { query }) => $.evolve({ query, shown: pageSize }),
		PressedMore: ($) => $.evolve({ shown: (n) => Math.min(100, n + pageSize) }),
		PressedUser: ($, { id }) => $.run(Router.push(AnalyticsRoute, AnalyticsRoute.User({ params: { id } })).pipe(Command.asNoop)),
		PressedRetry: ($) => $.run(ReloadReports.make()),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const locale = localeRead(h)?.locale ?? "en-US"
		const result = h.queries.users
		const search = TextField(h, { label: "Search people", value: model.query, placeholder: "Name or email", returnKey: "search", autoCapitalize: "none", onChange: (query) => UsersMessage.Searched({ query }), testID: "users-search" })
		const row = (user: User, i: number) => Row(h, {
			key: user.id,
			first: i === 0,
			title: user.name,
			meta: `${user.plan} · ${user.country} · seen ${since(user.lastSeen, h.reads.report.now, locale)}`,
			value: user.revenue === 0 ? "—" : money(user.revenue, locale),
			lead: Avatar(h, { id: user.id, name: user.name, size: "sm", decorative: true }),
			onPress: UsersMessage.PressedUser({ id: user.id }),
			testID: `user-row-${user.id}`,
		})
		const body = () => {
			if (AsyncResult.isFailure(result)) return [Callout(h, { tone: "danger", title: "Couldn't load people." }, Button(h, { label: "Try again", onPress: UsersMessage.PressedRetry() }))]
			if (!AsyncResult.isSuccess(result)) return [0, 1, 2, 3, 4].map((i) => h.view.key(`s${i}`).children(Skeleton(h, { shape: "rect", height: 44 })))
			const { rows, total } = result.value
			if (rows.length === 0) return [EmptyState(h, { title: "No one matches", hint: model.query === "" ? "No one in this segment yet." : "Try another name or email." })]
			return [
				h.text.key("total").style(s.hint).children(`${number(total, locale)} ${total === 1 ? "person" : "people"}`),
				Card(h, null, rows.map(row), "list"),
				rows.length < total && model.shown < 100 ? Button(h, { label: "Show more", onPress: UsersMessage.PressedMore(), testID: "users-more" }) : null,
			]
		}
		return h.view.style(s.screen).children(
			h.scroll.style(s.scroll).contentContainerStyle(s.content).prop("keyboardShouldPersistTaps", "handled").children(search, ...body()),
		)
	},
})

const UserMessage = UiSchema.TaggedEnum({
	ReadDay: { x: Schema.Union([Schema.String, Schema.Number]) },
	PressedEvent: { name: Schema.String },
	PressedRetry: {},
})

export const UserScreen = Native.component({
	name: "AnalyticsUser",
	props: Schema.Struct({ id: Schema.String }),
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
		if (AsyncResult.isFailure(result)) {
			return h.view.style(s.screen).children(h.view.style(s.content).children(
				Callout(h, { tone: "danger", title: "Couldn't load this person." }, Button(h, { label: "Try again", onPress: UserMessage.PressedRetry() })),
			))
		}
		if (!AsyncResult.isSuccess(result)) return h.view.style(s.screen).children(h.view.style(s.loading).children(Skeleton(h, { shape: "rect", height: 200 })))
		const { user, activity, recent } = result.value
		const today = localDate(h.reads.report.now)
		const days = activity.map((sessions, i) => ({ x: addDays(today, i - activity.length + 1), y: sessions }))
		return h.view.style(s.screen).children(
			h.scroll.style(s.scroll).contentContainerStyle(s.content).children(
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
					: recent.map((o, i) => Row(h, { key: o.id, first: i === 0, title: o.event, meta: `${dateTime(o.at, locale)}${o.detail === "" ? "" : ` · ${o.detail}`}`, onPress: UserMessage.PressedEvent({ name: o.event }) })), "recent"),
			),
		)
	},
})
