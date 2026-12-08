import { Pressable } from "@effect/ui-native/kit/Pressable"
import { VirtualList } from "@effect/ui-native/kit/VirtualList"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { localeRead } from "../../../../locale/labels.ts"
import { Badge } from "../../../../native/Badge.ts"
import { Chip } from "../../../../native/Chip.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { TextField } from "../../../../native/TextField.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import { since } from "../../../shared/clock.ts"
import { customerSorts, matchesCustomer, sortCustomers } from "../../domain/Customers.ts"
import { fulfillmentStatus } from "../../domain/Orders.ts"
import { count, countryName, day, moneyExact } from "../../domain/Shop.ts"
import type { Customer, Order } from "../../domain/Store.ts"
import { ListCustomers } from "../../queries/ListCustomers.ts"
import { ListOrders } from "../../queries/ListOrders.ts"
import { ReloadStore } from "../../queries/ReloadStore.ts"
import { StoreRoute } from "../../routes.ts"

// The shop's customers on a phone: search by name, email or city, sort by what they spent, how often
// or how lately they ordered. A tap opens the customer with their orders, and an order opens to pack.

const CustomersMessage = UiSchema.TaggedEnum({
	TypedSearch: { q: Schema.String },
	PickedSort: { sort: Schema.String },
	PressedCustomer: { id: Schema.String },
	ClosedCustomer: {},
	PressedOrder: { id: Schema.String },
	PressedRetry: {},
})
type CustomersMessage = typeof CustomersMessage.Type

const ROW = 72

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	measure: { flex: 1, minHeight: 0, width: "100%", maxWidth: t.density.prose, alignSelf: "center" },
	search: { paddingHorizontal: t.space.md, paddingTop: t.space.md },
	sorts: { flexGrow: 0 },
	sortRow: { gap: t.space.xs, paddingHorizontal: t.space.md, paddingVertical: t.space.sm },
	list: { flex: 1 },
	content: { paddingBottom: t.space.xxl },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: ROW, paddingHorizontal: t.space.xl, paddingVertical: t.space.md, backgroundColor: t.color.panel },
	rowPressed: { backgroundColor: t.color.hover },
	text: { flex: 1, minWidth: 0, gap: t.space.xxs },
	name: { ...t.type.body, color: t.color.fg, fontWeight: t.weight.semibold },
	meta: { ...t.type.meta, color: t.color.muted },
	end: { alignItems: "flex-end", gap: t.space.xxs },
	value: { ...t.type.body, color: t.color.fg, fontVariant: ["tabular-nums"] },
	count: { ...t.type.meta, color: t.color.muted, paddingHorizontal: t.space.xl, paddingTop: t.space.md },
	sheet: { gap: t.space.lg },
	facts: { flexDirection: "row", flexWrap: "wrap", rowGap: t.space.md },
	fact: { width: "50%", gap: t.space.xxs, paddingEnd: t.space.md },
	factValue: { ...t.type.body, color: t.color.fg, fontVariant: ["tabular-nums"] },
	subtitle: { ...t.type.cardTitle, color: t.color.fg },
	order: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row, paddingVertical: t.space.xs },
} as const))

export const AdminCustomersScreen = Native.component({
	name: "AdminCustomersScreen",
	props: Schema.Struct({ now: Schema.String, page: Schema.optional(PageProp) }),
	model: Schema.Struct({ q: Schema.String, sort: Schema.String, open: Schema.NullOr(Schema.String) }),
	message: CustomersMessage,
	reads: { theme: themeSource },
	queries: { customers: { query: ListCustomers, args: () => ({}) }, orders: { query: ListOrders, args: () => ({}) } },
}).make({
	init: () => ({ q: "", sort: "spent", open: null }),
	update: {
		TypedSearch: ($, { q }) => $.evolve({ q }),
		PickedSort: ($, { sort }) => $.evolve({ sort }),
		PressedCustomer: ($, { id }) => $.evolve({ open: id }),
		ClosedCustomer: ($) => $.evolve({ open: null }),
		PressedOrder: ($, { id }) => $.evolve({ open: null }).run(Router.push(StoreRoute, StoreRoute.AdminOrder({ params: { id } })).pipe(Command.asNoop)),
		PressedRetry: ($) => $.run(ReloadStore.make()),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const locale = localeRead(h)?.locale ?? "en-US"
		const all = AsyncResult.getOrElse(h.queries.customers, () => [] as ReadonlyArray<Customer>)
		const rows = sortCustomers(all.filter((c) => matchesCustomer(c, model.q)), model.sort)
		const typed = model.q.trim()
		const open = all.find((c) => c.id === model.open)
		const theirs = open === undefined ? [] : AsyncResult.getOrElse(h.queries.orders, () => [] as ReadonlyArray<Order>).filter((o) => o.customer === open.id)

		const row = (c: Customer, lastRow: boolean) => {
			const last = c.lastOrder === null ? "No orders yet" : `Last order ${since(c.lastOrder, h.props.now, locale)}`
			return Pressable(h, { onPress: CustomersMessage.PressedCustomer({ id: c.id }), props: { ...pressFeedback(s.rowPressed) } })
				.key(c.id)
				.style(s.row)
				.prop("role", "button")
				.prop("accessibilityLabel", `${c.name}, ${c.city}, ${count(c.orders, "order", "orders", locale)}, ${moneyExact(c.spent, locale)} spent`)
				.prop("testID", `customer-${c.id}`)
				.children(
					h.view.style(s.text).children(
						h.text.style(s.name).prop("numberOfLines", 1).children(c.name),
						h.text.style(s.meta).prop("numberOfLines", 1).children(`${c.city} · ${last}`),
					),
					h.view.style(s.end).children(
						h.text.style(s.value).children(moneyExact(c.spent, locale)),
						h.text.style(s.meta).children(count(c.orders, "order", "orders", locale)),
					),
					!lastRow && RowSeparator(h),
				)
		}

		const page = h.props.page
		// the title, the search and the sorts head the list and scroll away with it
		const header = h.view.key("header").children(
			LargeTitle(h, page),
			h.view.style(s.search).children(TextField(h, {
				key: "search",
				label: "Search customers",
				size: "sm",
				value: model.q,
				placeholder: "Name, email or city",
				onChange: (q) => CustomersMessage.TypedSearch({ q }),
				returnKey: "search",
				autoCapitalize: "none",
				testID: "customers-search",
			})),
			h.scroll.horizontal().style(s.sorts).contentContainerStyle(s.sortRow).prop("role", "radiogroup").prop("accessibilityLabel", "Sort customers").children(
				customerSorts.map(([value, label]) => h.view.key(value).children(Chip(h, { label, selected: model.sort === value, onPress: CustomersMessage.PickedSort({ sort: value }), testID: `customers-sort-${value}` }))),
			),
		)
		// what shows under the header when there are no rows: loading, or nothing matches
		const none = () => !AsyncResult.isSuccess(h.queries.customers)
			? QueryView(h, h.queries.customers, { label: "Loading customers", fill: true, retry: CustomersMessage.PressedRetry(), ready: () => null })
			: rows.length > 0 ? null : EmptyState(h, all.length === 0
				? { title: "No customers yet", hint: "People show here after their first order." }
				: { title: `No customers match “${typed}”`, hint: "Check the spelling, or search by email." })
		const shown = AsyncResult.isSuccess(h.queries.customers) ? rows : []
		const counted = shown.length > 0 && h.text.key("count").style(s.count).prop("role", "status").children(count(rows.length, "customer", "customers", locale))
		// one list whether or not anything matches, so the search keeps its focus as the rows change
		const list = () => VirtualList(h, {
			props: { keys: shown.map((c) => c.id), itemSize: ROW },
			view: (v) => v.list(h.scroll.style(s.list).contentContainerStyle(s.content).keyboardShouldPersistTaps("handled").pipe(pageScroll(h, page))).children(
				header,
				none(),
				counted,
				...v.items.map((index) => v.item({ element: row(shown[index]!, index === shown.length - 1), index })),
			),
		})

		const fact = (label: string, value: string) =>
			h.view.key(label).style(s.fact).prop("accessible", true).prop("accessibilityLabel", `${label}: ${value}`).children(h.text.style(s.meta).children(label), h.text.style(s.factValue).children(value))

		return h.view.style(s.screen).children(
			h.view.style(s.measure).children(list()),
			Sheet<CustomersMessage>(h, {
				key: "customer",
				open: open !== undefined,
				title: open?.name ?? "Customer",
				...(open === undefined ? {} : { description: open.email }),
				onOpenChange: (o) => (o ? undefined : CustomersMessage.ClosedCustomer()),
				children: open === undefined ? h.view : h.view.style(s.sheet).children(
					h.view.style(s.facts).children(
						fact("Spent", moneyExact(open.spent, locale)),
						fact("Orders", String(open.orders)),
						fact("Customer since", day(open.joined, locale)),
						fact("Location", `${open.city}, ${countryName(open.country)}`),
						fact("Email updates", open.marketing ? "Subscribed" : "Not subscribed"),
					),
					h.text.style(s.subtitle).prop("role", "heading").children("Orders"),
					theirs.length === 0 ? h.text.style(s.meta).children("No orders yet.") : h.view.children(...theirs.map((o, i) => {
						const f = fulfillmentStatus(o.fulfillment)
						return Pressable(h, { onPress: CustomersMessage.PressedOrder({ id: o.id }), props: { ...pressFeedback(s.rowPressed) } })
							.key(o.id).style(s.order).prop("role", "link")
							.prop("accessibilityLabel", `${o.number}, ${day(o.placedAt, locale)}, ${f.label}, ${moneyExact(o.total, locale)}`)
							.prop("testID", `customer-order-${o.id}`)
							.children(
								h.view.style(s.text).children(h.text.style(s.name).children(o.number), h.text.style(s.meta).children(day(o.placedAt, locale))),
								Badge(h, { label: f.label, tone: f.tone, size: "sm" }),
								h.text.style(s.value).children(moneyExact(o.total, locale)),
								i < theirs.length - 1 && RowSeparator(h, { inset: 0 }),
							)
					})),
				),
			}),
		)
	},
})
