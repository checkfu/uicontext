import { Pressable } from "@effect/ui-native/kit/Pressable"
import { VirtualList } from "@effect/ui-native/kit/VirtualList"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Avatar } from "../../../../native/Avatar.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { GlyphView } from "../../../../native/Glyph.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import { LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { type Customer, statuses, type Ticket } from "../../domain/Helpdesk.ts"
import { GetCustomer } from "../../queries/GetCustomer.ts"
import { ListCustomers } from "../../queries/ListCustomers.ts"
import { ReloadDesk } from "../../queries/ReloadDesk.ts"
import { HelpdeskRoute, ticketRoute } from "../../routes.ts"

// The people who write in: a list by name, and one person with their details and tickets.

const ROW = 64

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	list: { flex: 1 },
	content: { paddingBottom: t.space.xxl },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: ROW, paddingHorizontal: t.space.xl, paddingVertical: t.space.sm, backgroundColor: t.color.panel },
	rowPressed: { backgroundColor: t.color.hover },
	text: { flex: 1, minWidth: 0, gap: 2 },
	name: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	meta: { ...t.type.meta, color: t.color.muted },
	page: { padding: t.space.xl, gap: t.space.xl, paddingBottom: t.space.xxl },
	head: { flexDirection: "row", alignItems: "center", gap: t.space.lg },
	title: { ...t.type.pageTitle, color: t.color.fg },
	facts: { gap: t.space.xs },
	heading: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold },
	section: { gap: t.space.sm },
	ticket: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row, paddingVertical: t.space.sm },
} as const))

const CustomersMessage = UiSchema.TaggedEnum({ PressedRetry: {}, PressedCustomer: { id: Schema.String } })

export const Customers = Native.component({
	name: "Customers",
	props: Schema.Struct({ page: Schema.optional(PageProp) }),
	model: Schema.Struct({}),
	message: CustomersMessage,
	reads: { theme: themeSource },
	queries: { customers: { query: ListCustomers, args: () => ({}) } },
}).make({
	init: () => ({}),
	update: {
		PressedRetry: ($) => $.run(ReloadDesk.make()),
		PressedCustomer: ($, { id }) => $.run(Router.push(HelpdeskRoute, HelpdeskRoute.Customer({ params: { id } })).pipe(Command.asNoop)),
	},
	view: (h) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const page = h.props.page
		if (!AsyncResult.isSuccess(h.queries.customers)) return h.view.style(s.screen).children(LargeTitle(h, page), QueryView(h, h.queries.customers, { label: "Loading customers", fill: true, retry: CustomersMessage.PressedRetry(), ready: () => null }))
		const people = [...AsyncResult.getOrElse(h.queries.customers, () => [])].sort((a, b) => a.name.localeCompare(b.name))
		if (people.length === 0) return h.view.style(s.screen).children(LargeTitle(h, page), EmptyState(h, { title: "No customers yet", hint: "People show here once they write in." }))
		const row = (c: Customer, last: boolean) =>
			Pressable(h, { onPress: CustomersMessage.PressedCustomer({ id: c.id }), props: { ...pressFeedback(s.rowPressed) } })
				.key(c.id)
				.style(s.row)
				.prop("role", "button")
				.prop("accessibilityLabel", `${c.name}, ${c.email}`)
				.prop("testID", `customer-row-${c.id}`)
				.children(
					Avatar(h, { id: c.id, name: c.name, size: "sm", decorative: true }),
					h.view.style(s.text).children(
						h.text.style(s.name).prop("numberOfLines", 1).children(c.name),
						h.text.style(s.meta).prop("numberOfLines", 1).children(c.email),
					),
					!last && RowSeparator(h, { inset: theme.space.xl + 24 + theme.space.md }),
				)
		if (people.length <= 50) return h.scroll.style(s.screen).contentContainerStyle(s.content).prop("accessibilityLabel", "Customers").pipe(pageScroll(h, page)).children(LargeTitle(h, page), ...people.map((c, i) => row(c, i === people.length - 1)))
		return VirtualList(h, {
			props: { keys: people.map((c) => c.id), itemSize: ROW },
			view: (v) => v.list(h.scroll.style(s.screen).prop("accessibilityLabel", "Customers").pipe(pageScroll(h, page))).children(LargeTitle(h, page), ...v.items.map((index) => v.item({ element: row(people[index]!, index === people.length - 1), index }))),
		})
	},
})

const CustomerMessage = UiSchema.TaggedEnum({ PressedRetry: {}, PressedTicket: { id: Schema.String } })

export const CustomerScreen = Native.component({
	name: "CustomerScreen",
	props: Schema.Struct({ id: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({}),
	message: CustomerMessage,
	reads: { theme: themeSource },
	queries: { detail: { query: GetCustomer, args: ({ props }) => ({ id: props.id }) } },
}).make({
	init: () => ({}),
	update: {
		PressedRetry: ($) => $.run(ReloadDesk.make()),
		PressedTicket: ($, { id }) => $.run(Router.push(HelpdeskRoute, ticketRoute(id)).pipe(Command.asNoop)),
	},
	view: (h) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const result = h.queries.detail
		if (!AsyncResult.isSuccess(result)) {
			return h.view.style(s.screen).children(
				QueryView(h, result, { label: "Loading the customer", fill: true, retry: CustomerMessage.PressedRetry(), copy: { HelpdeskNotFound: { sentence: "This customer is gone.", nextStep: "They may have been removed." } }, ready: () => null }),
			)
		}
		const { customer, org, tickets } = result.value
		const ticket = (t: Ticket, last: boolean) => {
			const st = statuses.find((x) => x.value === t.status)!
			return Pressable(h, { onPress: CustomerMessage.PressedTicket({ id: t.id }), props: { ...pressFeedback(s.rowPressed) } })
				.key(t.id)
				.style(s.ticket)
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
				Avatar(h, { id: customer.id, name: customer.name, size: "lg", decorative: true }),
				h.view.style(s.text).children(
					h.text.style(s.title).prop("role", "heading").children(customer.name),
					h.text.style(s.meta).children([customer.title, org?.name].filter((x) => x !== undefined && x !== "").join(" · ")),
				),
			),
			h.view.style(s.facts).children(
				h.text.style(s.name).prop("selectable", true).children(customer.email),
				customer.phone !== null && h.text.style(s.name).prop("selectable", true).children(customer.phone),
				h.text.style(s.meta).children(customer.city),
			),
			h.view.style(s.section).children(
				h.text.style(s.heading).prop("role", "heading").children(tickets.length === 0 ? "No tickets" : "Tickets"),
				...tickets.map((t, i) => ticket(t, i === tickets.length - 1)),
			),
		)
	},
})
