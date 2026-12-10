import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Avatar } from "../../../../native/Avatar.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { drawsLargeTitle, LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { Icon } from "../../../../native/Icon.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { TextField } from "../../../../native/TextField.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import type { IconName } from "../../../../icons/paths.ts"
import { count, perMonth } from "../../components/format.ts"
import { type Customer, statusLabel } from "../../domain/Dashboard.ts"
import { matchAccounts, matchScreens, screenHits } from "../../domain/Search.ts"
import { ListCustomers } from "../../queries/ListCustomers.ts"
import { ReloadDashboard } from "../../queries/ReloadDashboard.ts"
import { customerHref, DashboardRoute } from "../../routes.ts"

// Search on a phone: one field over every account (name, domain, contact, owner) and the screens to
// go to, as the browser's. A tap opens the account or the screen.

const SearchMessage = UiSchema.TaggedEnum({
	TypedQuery: { query: Schema.String },
	PressedHit: { href: Schema.String },
	PressedRetry: {},
})

const icons: Readonly<Record<string, IconName>> = { overview: "pulse", customers: "building", billing: "bag", notifications: "bell", profile: "person", notify: "bell", team: "people" }

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { paddingBottom: t.space.xxl },
	column: { padding: t.space.xl, gap: t.space.lg, paddingBottom: 0, width: "100%", maxWidth: t.density.prose, alignSelf: "center" },
	// the large title sits right under the bar, with no padding over it
	under: { paddingTop: 0 },
	status: { ...t.type.meta, color: t.color.muted },
	group: { gap: t.space.xs },
	heading: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold },
	list: { borderWidth: t.stroke.hairline, borderColor: t.color.line, borderRadius: t.corner.card, overflow: "hidden", backgroundColor: t.color.panel },
	hit: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.control + t.space.md, paddingHorizontal: t.space.lg, paddingVertical: t.space.sm },
	pressed: { backgroundColor: t.color.hover },
	text: { flex: 1, minWidth: 0, gap: t.space.xxs },
	label: { ...t.type.body, color: t.color.fg, fontWeight: t.weight.medium },
	hint: { ...t.type.meta, color: t.color.muted },
	glyph: { width: 28, alignItems: "center" },
} as const))

export const SearchScreen = Native.component({
	name: "DashboardSearch",
	props: Schema.Struct({ page: Schema.optional(PageProp) }),
	model: Schema.Struct({ query: Schema.String }),
	message: SearchMessage,
	reads: { theme: themeSource },
	queries: { customers: { query: ListCustomers, args: () => ({}) } },
}).make({
	init: () => ({ query: "" }),
	update: {
		TypedQuery: ($, { query }) => $.evolve({ query }),
		PressedHit: ($, { href }) =>
			Option.match(DashboardRoute.parse(href), { onNone: () => $.model, onSome: (route) => $.run(Router.push(DashboardRoute, route).pipe(Command.asNoop)) }),
		PressedRetry: ($) => $.run(ReloadDashboard.make()),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const typed = model.query.trim()
		// screens still search when the accounts can't load; the accounts say why they're missing
		const unreachable = AsyncResult.isFailure(h.queries.customers)
		const accounts = matchAccounts(AsyncResult.getOrElse(h.queries.customers, () => [] as ReadonlyArray<Customer>), model.query)
		const screens = matchScreens(screenHits, model.query)
		// `lead` is the glyph's width, so the hairline starts under the words
		const hit = (key: string, last: boolean, href: string, label: string, hint: string, glyph: Native.NoTextInput<typeof SearchMessage.Type, never>, lead: number) =>
			Pressable(h, { onPress: SearchMessage.PressedHit({ href }), props: { ...pressFeedback(s.pressed) } })
				.key(key)
				.style(s.hit)
				.prop("role", "link")
				.prop("accessibilityLabel", `${label}, ${hint}`)
				.prop("testID", `hit-${key}`)
				.children(
					glyph,
					h.view.style(s.text).children(h.text.style(s.label).prop("numberOfLines", 1).children(label), h.text.style(s.hint).prop("numberOfLines", 1).children(hint)),
					!last && RowSeparator(h, { inset: theme.space.lg + lead + theme.space.md }),
				)
		const page = h.props.page
		return h.scroll.style(s.screen).contentContainerStyle(s.content).keyboardShouldPersistTaps("handled").pipe(pageScroll(h, page)).children(
			LargeTitle(h, page),
			h.view.key("column").style(drawsLargeTitle(h, page) ? { ...s.column, ...s.under } : s.column).children(
				TextField(h, { key: "query", label: "Search accounts and pages", value: model.query, placeholder: "A name, a domain or an email", onChange: (query) => SearchMessage.TypedQuery({ query }), returnKey: "search", autoCapitalize: "none", keyboard: "email-address", testID: "search-field" }),
				h.text.style(s.status).prop("role", "status").children(
					typed === "" ? "Type a name, a domain or a contact’s email." : accounts.length + screens.length === 0 ? "" : `${count(accounts.length, "account")}, ${count(screens.length, "page")}`,
				),
				unreachable && QueryView(h, h.queries.customers, { label: "Loading accounts", retry: SearchMessage.PressedRetry(), ready: () => null }),
				!unreachable && typed !== "" && accounts.length === 0 && screens.length === 0 &&
					EmptyState(h, { title: `Nothing matches “${typed}”`, hint: "Check the spelling, or search for a domain such as northwind-freight.example." }),
				accounts.length > 0 && h.view.style(s.group).children(
					h.text.style(s.heading).prop("role", "heading").children("Accounts"),
					h.view.style(s.list).children(accounts.map((c, i) =>
						hit(c.id, i === accounts.length - 1, customerHref(c.id), c.name, `${c.plan} · ${c.status === "trial" ? statusLabel.trial : perMonth(c.mrr)} · ${c.contact.email}`,
							Avatar(h, { id: c.id, name: c.name, size: "sm", decorative: true }), 24))),
				),
				screens.length > 0 && h.view.style(s.group).children(
					h.text.style(s.heading).prop("role", "heading").children(typed === "" ? "Go to" : "Pages"),
					h.view.style(s.list).children(screens.map((p, i) =>
						hit(p.id, i === screens.length - 1, p.href, p.label, p.hint, h.view.style(s.glyph).children(Icon(h, icons[p.id] ?? "doc", { size: 18, color: theme.color.muted })), 28))),
				),
			),
		)
	},
})
