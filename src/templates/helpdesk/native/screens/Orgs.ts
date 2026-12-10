import { Pressable } from "@effect/ui-native/kit/Pressable"
import { VirtualList } from "@effect/ui-native/kit/VirtualList"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { formatMoney } from "../../../../domain/Format.ts"
import { Avatar } from "../../../../native/Avatar.ts"
import { Badge } from "../../../../native/Badge.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { GlyphView } from "../../../../native/Glyph.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import { LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { type Customer, type Org, planLabels, statuses, type Ticket } from "../../domain/Helpdesk.ts"
import { GetOrg } from "../../queries/GetOrg.ts"
import { ListOrgs } from "../../queries/ListOrgs.ts"
import { ReloadDesk } from "../../queries/ReloadDesk.ts"
import { HelpdeskRoute, ticketRoute } from "../../routes.ts"

// The companies people write in from: a list by name, and one company with its people and tickets.

const ROW = 64

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { paddingBottom: t.space.xxl },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: ROW, paddingHorizontal: t.space.xl, paddingVertical: t.space.sm, backgroundColor: t.color.panel },
	rowPressed: { backgroundColor: t.color.hover },
	text: { flex: 1, minWidth: 0, gap: 2 },
	name: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	meta: { ...t.type.meta, color: t.color.muted },
	page: { padding: t.space.xl, gap: t.space.xl, paddingBottom: t.space.xxl },
	head: { flexDirection: "row", alignItems: "center", gap: t.space.lg },
	title: { ...t.type.pageTitle, color: t.color.fg },
	notes: { ...t.type.body, color: t.color.fg },
	heading: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold },
	section: { gap: t.space.sm },
	line: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row, paddingVertical: t.space.sm },
} as const))

const money = (dollars: number) => formatMoney(dollars, "USD", { maximumFractionDigits: 0 }, "en-US")
const seats = (n: number) => (n === 1 ? "1 seat" : `${n} seats`)

const OrgsMessage = UiSchema.TaggedEnum({ PressedRetry: {}, PressedOrg: { id: Schema.String } })

export const Orgs = Native.component({
	name: "Orgs",
	props: Schema.Struct({ page: Schema.optional(PageProp) }),
	model: Schema.Struct({}),
	message: OrgsMessage,
	reads: { theme: themeSource },
	queries: { orgs: { query: ListOrgs, args: () => ({}) } },
}).make({
	init: () => ({}),
	update: {
		PressedRetry: ($) => $.run(ReloadDesk.make()),
		PressedOrg: ($, { id }) => $.run(Router.push(HelpdeskRoute, HelpdeskRoute.Org({ params: { id } })).pipe(Command.asNoop)),
	},
	view: (h) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const page = h.props.page
		if (!AsyncResult.isSuccess(h.queries.orgs)) return h.view.style(s.screen).children(LargeTitle(h, page), QueryView(h, h.queries.orgs, { label: "Loading organizations", fill: true, retry: OrgsMessage.PressedRetry(), ready: () => null }))
		const orgs = [...AsyncResult.getOrElse(h.queries.orgs, () => [])].sort((a, b) => a.name.localeCompare(b.name))
		if (orgs.length === 0) return h.view.style(s.screen).children(LargeTitle(h, page), EmptyState(h, { title: "No organizations yet", hint: "Companies show here once their people write in." }))
		const row = (o: Org, last: boolean) =>
			Pressable(h, { onPress: OrgsMessage.PressedOrg({ id: o.id }), props: { ...pressFeedback(s.rowPressed) } })
				.key(o.id)
				.style(s.row)
				.prop("role", "button")
				.prop("accessibilityLabel", `${o.name}, ${planLabels[o.plan]}, ${seats(o.seats)}`)
				.prop("testID", `org-row-${o.id}`)
				.children(
					Avatar(h, { id: o.id, name: o.name, size: "sm", decorative: true }),
					h.view.style(s.text).children(
						h.text.style(s.name).prop("numberOfLines", 1).children(o.name),
						h.text.style(s.meta).prop("numberOfLines", 1).children(`${o.domain} · ${seats(o.seats)}`),
					),
					Badge(h, { label: planLabels[o.plan], size: "sm" }),
					!last && RowSeparator(h, { inset: theme.space.xl + 24 + theme.space.md }),
				)
		if (orgs.length <= 50) return h.scroll.style(s.screen).contentContainerStyle(s.content).prop("accessibilityLabel", "Organizations").pipe(pageScroll(h, page)).children(LargeTitle(h, page), ...orgs.map((o, i) => row(o, i === orgs.length - 1)))
		return VirtualList(h, {
			props: { keys: orgs.map((o) => o.id), itemSize: ROW },
			view: (v) => v.list(h.scroll.style(s.screen).prop("accessibilityLabel", "Organizations").pipe(pageScroll(h, page))).children(LargeTitle(h, page), ...v.items.map((index) => v.item({ element: row(orgs[index]!, index === orgs.length - 1), index }))),
		})
	},
})

const OrgMessage = UiSchema.TaggedEnum({ PressedRetry: {}, PressedTicket: { id: Schema.String }, PressedPerson: { id: Schema.String } })

export const OrgScreen = Native.component({
	name: "OrgScreen",
	props: Schema.Struct({ id: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({}),
	message: OrgMessage,
	reads: { theme: themeSource },
	queries: { detail: { query: GetOrg, args: ({ props }) => ({ id: props.id }) } },
}).make({
	init: () => ({}),
	update: {
		PressedRetry: ($) => $.run(ReloadDesk.make()),
		PressedTicket: ($, { id }) => $.run(Router.push(HelpdeskRoute, ticketRoute(id)).pipe(Command.asNoop)),
		PressedPerson: ($, { id }) => $.run(Router.push(HelpdeskRoute, HelpdeskRoute.Customer({ params: { id } })).pipe(Command.asNoop)),
	},
	view: (h) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const result = h.queries.detail
		if (!AsyncResult.isSuccess(result)) {
			return h.view.style(s.screen).children(
				QueryView(h, result, { label: "Loading the organization", fill: true, retry: OrgMessage.PressedRetry(), copy: { HelpdeskNotFound: { sentence: "This organization is gone.", nextStep: "It may have been removed." } }, ready: () => null }),
			)
		}
		const { org, people, tickets } = result.value
		const person = (c: Customer, last: boolean) =>
			Pressable(h, { onPress: OrgMessage.PressedPerson({ id: c.id }), props: { ...pressFeedback(s.rowPressed) } })
				.key(c.id)
				.style(s.line)
				.prop("role", "button")
				.prop("accessibilityLabel", `${c.name}, ${c.email}`)
				.children(
					Avatar(h, { id: c.id, name: c.name, size: "sm", decorative: true }),
					h.view.style(s.text).children(
						h.text.style(s.name).prop("numberOfLines", 1).children(c.name),
						h.text.style(s.meta).prop("numberOfLines", 1).children(c.email),
					),
					!last && RowSeparator(h, { inset: 24 + theme.space.md }),
				)
		const ticket = (t: Ticket, last: boolean) => {
			const st = statuses.find((x) => x.value === t.status)!
			return Pressable(h, { onPress: OrgMessage.PressedTicket({ id: t.id }), props: { ...pressFeedback(s.rowPressed) } })
				.key(t.id)
				.style(s.line)
				.prop("role", "button")
				.prop("accessibilityLabel", `#${t.id} ${t.subject}. ${st.label}`)
				.children(
					GlyphView(h, { _tag: "Ring", color: st.color, progress: st.progress, label: st.label, ...(st.value === "solved" ? { mark: "check" as const } : {}) }, 16),
					h.text.style(s.meta).children(`#${t.id}`),
					h.text.style({ ...s.name, flex: 1 }).prop("numberOfLines", 1).children(t.subject),
					!last && RowSeparator(h, { inset: 16 + theme.space.md }),
				)
		}
		// the bar's title, this name, fades in once the heading is under the bar
		return h.scroll.style(s.screen).contentContainerStyle(s.page).pipe(pageScroll(h, h.props.page)).children(
			h.view.style(s.head).children(
				Avatar(h, { id: org.id, name: org.name, size: "lg", decorative: true }),
				h.view.style(s.text).children(
					h.text.style(s.title).prop("role", "heading").children(org.name),
					h.text.style(s.meta).children([org.domain, planLabels[org.plan], seats(org.seats), `${money(org.lifetimeValue)} lifetime`].join(" · ")),
				),
			),
			org.notes !== "" && h.text.style(s.notes).children(org.notes),
			h.view.style(s.section).children(
				h.text.style(s.heading).prop("role", "heading").children(people.length === 0 ? "No people" : "People"),
				...people.map((c, i) => person(c, i === people.length - 1)),
			),
			h.view.style(s.section).children(
				h.text.style(s.heading).prop("role", "heading").children(tickets.length === 0 ? "No tickets" : "Tickets"),
				...tickets.map((t, i) => ticket(t, i === tickets.length - 1)),
			),
		)
	},
})
