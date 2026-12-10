import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../agent/Agent.ts"
import { Avatar } from "../../../../Avatar.ts"
import { Badge } from "../../../../Badge.ts"
import { Sparkline } from "../../../../charts/Sparkline.ts"
import { DateRange } from "../../../../dates/DateMath.ts"
import { FactGrid } from "../../../../FactGrid.ts"
import { Input, Select } from "../../../../FormControls.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { Pagination } from "../../../../Pagination.ts"
import { Sheet } from "../../../../Sheet.ts"
import { Skeleton, SkeletonGroup } from "../../../../Skeleton.ts"
import { sx, liveRegion } from "../../../../Sx.ts"
import { color, corner, density, font, leading, motion, space, stroke, weight, family } from "../../../../tokens.stylex.ts"
import { since } from "../../../shared/clock.ts"
import { frame } from "../../../../AppFrame.ts"
import { dateTime, money, number } from "../../components/format.ts"
import { Segment, type User, type UserDetail } from "../../domain/Analytics.ts"
import { GetUser } from "../../queries/GetUser.ts"
import { ListUsers } from "../../queries/ListUsers.ts"
import { ReloadReports } from "../../queries/ReloadReports.ts"
import { AnalyticsRoute, eventHref, userHref } from "../../routes.ts"
import { AnalyticsLive } from "../../services/Analytics.ts"
import { formatCount } from "../../../../domain/Format.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/users` and `/users/:id`: everyone in the segment, searched and sorted, a page at a time; a
// person opens in a drawer over the list, with what they did lately, and the list stays where it
// was. The drawer has its own URL, so a person's details can be shared.

const Sort = Schema.Literals(["lastSeen", "signedUp", "revenue", "events"])

const UsersPageMessage = UiSchema.TaggedEnum({
	SearchedUsers: { query: Schema.String },
	PickedSort: { sort: Schema.String },
	RequestedPage: { page: Schema.Number },
	RequestedPageSize: { pageSize: Schema.Number, page: Schema.Number },
	RequestedOpenUser: { id: Schema.String },
	RequestedCloseUser: {},
	ClickedRetry: {},
})

const narrow = "@container (max-width: 639px)"
const styles = stylex.create({
	body: { display: "grid", gap: space.md, alignContent: "start", width: "100%", maxWidth: 1180, marginInline: "auto", boxSizing: "border-box", paddingBlock: space.xl,
		paddingInline: { default: space.xl, [narrow]: space.lg } },
	tools: { display: "flex", gap: space.sm, flexWrap: "wrap", alignItems: "center" },
	search: { flexGrow: 1, flexBasis: "14rem", maxWidth: "22rem", minWidth: 0 },
	sort: { width: "11rem" },
	total: { marginInlineStart: "auto", color: color.muted, fontSize: font.sm, fontVariantNumeric: "tabular-nums" },
	// no card and no lines between people: inset bands, as every list
	list: { listStyle: "none", margin: 0, padding: 0 },
	link: { display: "grid", gridTemplateColumns: { default: "minmax(0, 2.2fr) minmax(0, 1fr) minmax(0, 1fr) 6rem 7rem", [narrow]: "minmax(0, 1fr) auto" },
		alignItems: "center", gap: space.md, minHeight: density.listRow, paddingInline: space.md, paddingBlock: space.xs, borderRadius: corner.control, color: color.fg, textDecoration: "none",
		backgroundColor: { default: "transparent", ":active": color.pressed, ["@media (hover: hover) and (pointer: fine)"]: { default: "transparent", ":hover": color.hover, ":active": color.pressed } },
		transitionProperty: "background-color", transitionDuration: { default: motion.hover, ["@media (hover: hover) and (pointer: fine)"]: { default: motion.hover, ":hover": "0s" } }, transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: `calc(-1 * ${stroke.focusGap})` },
	current: { backgroundColor: { default: color.selected, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.selected } } },
	who: { display: "flex", alignItems: "center", gap: space.md, minWidth: 0 },
	whoText: { display: "grid", minWidth: 0, lineHeight: leading.label },
	name: { fontSize: font.sm, fontWeight: weight.medium, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	email: { fontSize: font.meta, color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	cell: { fontSize: font.sm, color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", display: { default: "block", [narrow]: "none" } },
	num: { fontSize: font.sm, textAlign: "end", fontVariantNumeric: "tabular-nums", display: { default: "block", [narrow]: "none" } },
	seen: { fontSize: font.meta, color: color.muted, textAlign: "end", whiteSpace: "nowrap" },
	headRow: { display: { default: "grid", [narrow]: "none" }, gridTemplateColumns: "minmax(0, 2.2fr) minmax(0, 1fr) minmax(0, 1fr) 6rem 7rem", gap: space.md, paddingInline: space.md, color: color.faint, fontSize: font.meta,
		fontWeight: weight.medium },
	headEnd: { textAlign: "end" },
	skeletonRow: { display: "flex", alignItems: "center", gap: space.md, minHeight: density.listRow, paddingInline: space.md },
	avatar: { inlineSize: 32, blockSize: 32 },
	sheet: { display: "grid", gap: space.xl, alignContent: "start" },
	profile: { display: "flex", alignItems: "center", gap: space.lg, minWidth: 0 },
	profileText: { display: "grid", gap: space.xxs, minWidth: 0 },
	profileName: { margin: 0, fontSize: font.lg, fontWeight: weight.semibold, overflowWrap: "anywhere" },
	profileEmail: { margin: 0, fontSize: font.sm, color: color.muted, overflowWrap: "anywhere" },
	badges: { display: "flex", flexWrap: "wrap", gap: space.xs },
	section: { display: "grid", gap: space.sm },
	sectionTitle: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold },
	events: { listStyle: "none", margin: 0, padding: 0, display: "grid" },
	event: { display: "flex", alignItems: "baseline", gap: space.md, paddingBlock: space.sm, borderTopWidth: { default: 1, ":first-child": 0 }, borderTopStyle: "solid", borderTopColor: color.line, fontSize: font.sm },
	eventName: { fontFamily: family.mono, fontSize: font.xs, color: { default: color.fg, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.accent } }, textDecoration: "none" },
	eventDetail: { flexGrow: 1, minWidth: 0, color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	eventTime: { flexShrink: 0, color: color.faint, fontSize: font.xs, fontVariantNumeric: "tabular-nums" },
})

const UsersPageModel = Schema.Struct({ query: Schema.String, sort: Sort, page: Schema.Number, pageSize: Schema.Number })
type UsersPageModel = typeof UsersPageModel.Type
const UsersPageProps = Schema.Struct({ range: DateRange, compare: Schema.Boolean, segment: Segment, now: Schema.String, user: Schema.NullOr(Schema.String) })

const push = (route: AnalyticsRoute) => Router.push(AnalyticsRoute, route).pipe(Command.asNoop)

const UsersAgent = Agent.contract({
	component: "UsersPage",
	message: UsersPageMessage,
	id: () => "analytics-users",
	label: () => "Users",
	snapshot: {
		schema: Schema.Struct({ search: Schema.String, sort: Schema.String, page: Schema.Number, open: Schema.NullOr(Schema.String) }),
		from: (model: UsersPageModel, props: typeof UsersPageProps.Type) => ({ search: model.query, sort: model.sort, page: model.page, open: props.user }),
	},
	actions: {
		SearchedUsers: { description: "Search users by name or email" },
		PickedSort: { description: "Sort by lastSeen, signedUp, revenue or events" },
		RequestedPage: { description: "Show a page of users, from 1" },
		RequestedOpenUser: { description: "Open a user's details by id, such as u12" },
		RequestedCloseUser: { description: "Close the user's details" },
	},
})

export const UsersPageNoDeps = Html.component({
	name: "UsersPage",
	props: UsersPageProps,
	model: UsersPageModel,
	message: UsersPageMessage,
	reads: { locale: localeSource },
	queries: {
		users: { query: ListUsers, debounce: "200 millis", args: ({ model, props }) => ({ query: model.query, page: model.page, pageSize: model.pageSize, segment: props.segment, sort: model.sort }) },
		user: { query: GetUser, args: ({ props }) => (props.user === null ? undefined : { id: props.user }) },
	},
}).make({
	init: () => ({ query: "", sort: "lastSeen", page: 1, pageSize: 25 }),
	subscriptions: ($) => [UsersAgent($)],
	update: {
		SearchedUsers: ($, { query }) => $.evolve({ query, page: 1 }),
		PickedSort: ($, { sort }) => $.evolve({ sort: Schema.is(Sort)(sort) ? sort : "lastSeen", page: 1 }),
		RequestedPage: ($, { page }) => $.evolve({ page: Math.max(1, Math.floor(page)) }),
		RequestedPageSize: ($, { pageSize, page }) => $.evolve({ pageSize, page }),
		RequestedOpenUser: ($, { id }) => $.run(push(AnalyticsRoute.User({ params: { id } }))),
		RequestedCloseUser: ($) => $.run(push(AnalyticsRoute.Users())),
		ClickedRetry: ($) => $.run(ReloadReports.make()),
	},
	view: (h, model) => {
		const locale = localeOf(h, undefined) ?? "en-US"
		const result = h.queries.users
		const page = AsyncResult.isSuccess(result) ? result.value : undefined
		const open = h.props.user
		const headings = h.div.attrs({ "aria-hidden": "true", ...sx(styles.headRow) }).children(
			h.span.children("User"), h.span.children("Country"), h.span.children("Plan"), h.span.attrs(sx(styles.headEnd)).children("Revenue"), h.span.attrs(sx(styles.headEnd)).children("Last seen"))
		const row = (u: User) => h.li.key(u.id).children(h.a.attrs({ href: userHref(u.id), "aria-current": u.id === open ? "page" : undefined, ...sx(styles.link, u.id === open && styles.current) }).children(
			h.span.attrs(sx(styles.who)).children(
				Avatar(h, { id: u.id, name: u.name, size: "md", decorative: true }),
				h.span.attrs(sx(styles.whoText)).children(h.span.attrs(sx(styles.name)).children(u.name), h.span.attrs(sx(styles.email)).children(u.email)),
			),
			h.span.attrs(sx(styles.cell)).children(u.country),
			h.span.attrs(sx(styles.cell)).children(u.plan),
			h.span.attrs(sx(styles.num)).children(u.revenue === 0 ? "—" : money(u.revenue, locale)),
			h.span.attrs(sx(styles.seen)).children(since(u.lastSeen, h.props.now, localeOf(h, undefined) ?? "en-US")),
		))
		return h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(
			h.div.attrs(sx(styles.tools)).children(
				h.div.attrs(sx(styles.search)).children(Input(h, { style: frame.control }).attrs({ type: "search", "aria-label": "Search users", placeholder: "Search by name or email…" })
					.value(model.query).on("input", ({ value }) => UsersPageMessage.SearchedUsers({ query: value }))),
				h.div.attrs(sx(styles.sort)).children(Select(h, { style: frame.control }).attrs({ "aria-label": "Sort by" }).value(model.sort)
					.on("change", ({ value }) => UsersPageMessage.PickedSort({ sort: value }))
					.children(h.option.attr("value", "lastSeen").children("Last seen"), h.option.attr("value", "signedUp").children("Newest"),
						h.option.attr("value", "revenue").children("Revenue"), h.option.attr("value", "events").children("Most active"))),
				h.span.attrs({ "aria-live": "polite", ...sx(liveRegion.quiet, styles.total) }).children(page !== undefined ? `${formatCount(page.total, "user")}` : null),
			),
			headings,
			QueryView(h, result, {
				label: "Loading users",
				fill: true,
				loading: () => SkeletonGroup(h, { label: "Loading users", delay: false, style: styles.list }).children(Array.from({ length: 8 }, (_, i) => h.div.key(String(i)).attrs(sx(styles.skeletonRow)).children(
					Skeleton(h, { shape: "circle", style: styles.avatar }), Skeleton(h, { text: "sm", lines: 2 })))),
				isEmpty: ({ rows }) => rows.length === 0,
				empty: () => EmptyState(h, { title: model.query.trim() === "" ? "No users in this segment" : `No one matches “${model.query.trim()}”`, hint: model.query.trim() === "" ? "Clear a filter to see more people." : "Search by part of a name or an email address." }),
				copy: { Unreachable: "Couldn’t load users." },
				retry: UsersPageMessage.ClickedRetry(),
				ready: ({ rows }, { refreshing }) => h.ul.attrs({ "aria-label": "Users", "aria-busy": refreshing ? "true" : undefined, ...sx(styles.list) }).children(rows.map(row)),
			}),
			page !== undefined && page.total > 0 && Pagination(h, {
				page: model.page, pageSize: model.pageSize, total: page.total, noun: ["user", "users"], pageSizes: [25, 50, 100],
				onPage: (p) => UsersPageMessage.RequestedPage({ page: p }),
				onPageSize: (pageSize, p) => UsersPageMessage.RequestedPageSize({ pageSize, page: p }),
			}),
			Sheet(h, {
				open: open !== null, title: "User", side: "right", size: "md",
				onOpenChange: () => UsersPageMessage.RequestedCloseUser(),
				children: [open === null ? null : UserSheet(h, h.queries.user, h.props.now, UsersPageMessage.ClickedRetry())],
			}),
		))
	},
})

const UserSheet = <M>(h: Html.H<M>, result: AsyncResult.AsyncResult<UserDetail, { readonly _tag: string }>, now: string, retry: M) => {
	const missing = AsyncResult.isFailure(result) && Option.exists(AsyncResult.error(result), (e) => e._tag === "AnalyticsNotFound")
	if (missing) return EmptyState(h, { title: "This user isn’t here", hint: "They may have deleted their account." })
	// a Sheet takes elements, so the four states sit in one
	return h.div.children(QueryView(h, result, {
		label: "Loading user",
		fill: true,
		loading: () => SkeletonGroup(h, { label: "Loading user" }).children(Skeleton(h, { shape: "circle", style: styles.avatar }), Skeleton(h, { text: "lg", lines: 3 })),
		copy: { Unreachable: "Couldn’t load this user." },
		retry,
		ready: (detail) => UserDetails(h, detail, now),
	}))
}

const UserDetails = <M>(h: Html.H<M>, { user, activity, recent }: UserDetail, now: string) => {
	const locale = localeOf(h, undefined) ?? "en-US"
	return h.div.attrs(sx(styles.sheet)).children(
		h.div.attrs(sx(styles.profile)).children(
			Avatar(h, { id: user.id, name: user.name, size: "xl", decorative: true }),
			h.div.attrs(sx(styles.profileText)).children(
				h.p.attrs(sx(styles.profileName)).children(user.name),
				h.p.attrs(sx(styles.profileEmail)).children(user.email),
				h.div.attrs(sx(styles.badges)).children(
					Badge(h, { tone: user.plan === "Free" ? "neutral" : "info", size: "sm" }).children(user.plan),
					Badge(h, { size: "sm" }).children(user.country), Badge(h, { size: "sm" }).children(user.device), Badge(h, { size: "sm" }).children(`From ${user.source}`),
				),
			),
		),
		FactGrid(h, {
			label: `${user.name}’s numbers`,
			columns: 2,
			facts: [
				{ label: "Signed up", value: since(user.signedUp, now, localeOf(h, undefined) ?? "en-US") },
				{ label: "Last seen", value: since(user.lastSeen, now, localeOf(h, undefined) ?? "en-US") },
				{ label: "Sessions", value: number(user.sessions, locale) },
				{ label: "Revenue", value: user.revenue === 0 ? "—" : money(user.revenue, locale) },
			],
		}),
		h.section.attrs(sx(styles.section)).children(
			h.h3.attrs(sx(styles.sectionTitle)).children("Sessions, last 4 weeks"),
			Sparkline(h, { values: activity, label: `${user.name}’s sessions a day over the last four weeks`, width: "fill", height: 48, area: true }),
		),
		h.section.attrs(sx(styles.section)).children(
			h.h3.attrs(sx(styles.sectionTitle)).children("Recent events"),
			h.ul.attrs(sx(styles.events)).children(recent.map((e) => h.li.key(e.id).attrs(sx(styles.event)).children(
				h.a.attrs({ href: eventHref(e.event), ...sx(styles.eventName) }).children(e.event),
				h.span.attrs(sx(styles.eventDetail)).children(e.detail),
				h.time.attrs({ datetime: e.at, ...sx(styles.eventTime) }).children(dateTime(e.at, locale)),
			))),
		),
	)
}

export const UsersPage = UsersPageNoDeps.pipe(Component.provide(Layer.mergeAll(ListUsers.layer, GetUser.layer).pipe(Layer.provide(AnalyticsLive))))
