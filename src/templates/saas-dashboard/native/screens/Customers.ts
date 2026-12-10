import { Pressable } from "@effect/ui-native/kit/Pressable"
import { VirtualList } from "@effect/ui-native/kit/VirtualList"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Avatar } from "../../../../native/Avatar.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { drawsLargeTitle, LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { TextField } from "../../../../native/TextField.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { type Theme, themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { money } from "../../components/format.ts"
import { atRisk, type Customer, statusLabel } from "../../domain/Dashboard.ts"
import { ListCustomers } from "../../queries/ListCustomers.ts"
import { ReloadDashboard } from "../../queries/ReloadDashboard.ts"
import { DashboardRoute } from "../../routes.ts"

// Every account on a phone, largest first: search by name or domain, narrow to those at risk or on
// trial. A row opens the account.

const Filter = Schema.Literals(["all", "risk", "trial"])

const CustomersMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	ChangedQuery: { value: Schema.String },
	PickedFilter: { filter: Schema.String },
	PressedCustomer: { id: Schema.String },
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	head: { gap: t.space.md, paddingHorizontal: t.space.xl, paddingVertical: t.space.md },
	// under the large title, which brings its own space
	headUnder: { paddingTop: 0 },
	content: { paddingBottom: t.space.xxl },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.control + t.space.md, paddingHorizontal: t.space.xl, paddingVertical: t.space.sm, backgroundColor: t.color.panel },
	rowPressed: { backgroundColor: t.color.hover },
	text: { flex: 1, minWidth: 0, gap: t.space.xxs },
	name: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	meta: { ...t.type.meta, color: t.color.muted },
	end: { alignItems: "flex-end", gap: t.space.xxs },
	mrr: { ...t.type.body, color: t.color.fg, fontVariant: ["tabular-nums"] },
	health: { flexDirection: "row", alignItems: "center", gap: t.space.xs },
	dot: { width: 8, height: 8, borderRadius: t.corner.pill },
} as const))

/** The health dot: green from 70, amber from 50, red under. */
export const healthColor = (t: Theme, health: number) => (health >= 70 ? t.color.success : health >= 50 ? t.color.warning : t.color.danger)

/** Accounts matching a search and a filter, largest first. */
export const shownCustomers = (all: ReadonlyArray<Customer>, query: string, filter: string) => {
	const q = query.trim().toLowerCase()
	return all
		.filter((c) => q === "" || c.name.toLowerCase().includes(q) || c.domain.toLowerCase().includes(q))
		.filter((c) => (filter === "risk" ? atRisk(c) : filter === "trial" ? c.status === "trial" : true))
		.sort((a, b) => b.mrr - a.mrr || a.name.localeCompare(b.name))
}

export const Customers = Native.component({
	name: "Customers",
	props: Schema.Struct({ page: Schema.optional(PageProp) }),
	model: Schema.Struct({ query: Schema.String, filter: Filter }),
	message: CustomersMessage,
	reads: { theme: themeSource },
	queries: { customers: { query: ListCustomers, args: () => ({}) } },
}).make({
	init: () => ({ query: "", filter: "all" }),
	update: {
		PressedRetry: ($) => $.run(ReloadDashboard.make()),
		ChangedQuery: ($, { value }) => $.evolve({ query: value }),
		PickedFilter: ($, { filter }) => $.evolve({ filter: Schema.is(Filter)(filter) ? filter : "all" }),
		PressedCustomer: ($, { id }) => $.run(Router.push(DashboardRoute, DashboardRoute.Customer({ params: { id } })).pipe(Command.asNoop)),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const result = h.queries.customers
		const row = (c: Customer, last: boolean) =>
			Pressable(h, { onPress: CustomersMessage.PressedCustomer({ id: c.id }), props: { ...pressFeedback(s.rowPressed) } })
				.key(c.id)
				.style(s.row)
				.prop("role", "button")
				.prop("accessibilityLabel", `${c.name}. ${c.plan}, ${statusLabel[c.status]}. ${c.status === "trial" ? "Trial" : `${money(c.mrr)} a month`}. Health ${c.health}`)
				.prop("testID", `customer-row-${c.id}`)
				.children(
					Avatar(h, { id: c.id, name: c.name, size: "sm", decorative: true }),
					h.view.style(s.text).children(
						h.text.style(s.name).prop("numberOfLines", 1).children(c.name),
						h.text.style(s.meta).prop("numberOfLines", 1).children(`${c.plan} · ${statusLabel[c.status]}`),
					),
					h.view.style(s.end).children(
						h.text.style(s.mrr).children(c.status === "trial" ? "Trial" : money(c.mrr)),
						h.view.style(s.health).children(h.view.style({ ...s.dot, backgroundColor: healthColor(theme, c.health) }), h.text.style(s.meta).children(String(c.health))),
					),
					!last && RowSeparator(h, { inset: theme.space.xl + 24 + theme.space.md }),
				)
		const page = h.props.page
		// the title, the search and the filter head the list and scroll away with it
		const header = h.view.key("header").children(
			LargeTitle(h, page),
			h.view.style(drawsLargeTitle(h, page) ? { ...s.head, ...s.headUnder } : s.head).children(
				TextField(h, { key: "search", label: "Search accounts", value: model.query, placeholder: "Name or domain", returnKey: "search", autoCapitalize: "none", onChange: (value) => CustomersMessage.ChangedQuery({ value }), testID: "customer-search" }),
				SegmentedControl(h, {
					label: "Show",
					value: model.filter,
					fullWidth: true,
					options: [{ value: "all", label: "All" }, { value: "risk", label: "At risk" }, { value: "trial", label: "Trials" }],
					onChange: (filter) => CustomersMessage.PickedFilter({ filter }),
				}),
			),
		)
		const shown = AsyncResult.isSuccess(result) ? shownCustomers(result.value, model.query, model.filter) : []
		// under the header when there are no rows: loading, or nothing matches
		const none = !AsyncResult.isSuccess(result)
			? QueryView(h, result, { label: "Loading accounts", fill: true, retry: CustomersMessage.PressedRetry(), ready: () => null })
			: shown.length === 0 ? EmptyState(h, { title: "No accounts match", hint: "Try another name, or show every account." }) : null
		// one list whether or not anything matches, so the search keeps its focus as the rows change; an
		// account list grows past a screen's worth, so only the rows in view are drawn
		return h.view.style(s.screen).children(
			VirtualList(h, {
				key: model.filter,
				props: { keys: shown.map((c) => c.id), itemSize: 52, initialCount: 16 },
				view: (v) => v.list(h.scroll.style({ flex: 1 }).contentContainerStyle(s.content).keyboardShouldPersistTaps("handled").prop("accessibilityLabel", "Accounts").pipe(pageScroll(h, page))).children(
					header,
					none,
					v.items.map((index) => v.item({ element: row(shown[index]!, index === shown.length - 1), index })),
				),
			}),
		)
	},
})
