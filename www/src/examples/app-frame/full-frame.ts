import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { AppFrame } from "../../../../src/AppFrame.ts"
import { HelpButton, StatusBar, StatusItem } from "../../../../src/AppShell.ts"
import { Avatar } from "../../../../src/Avatar.ts"
import { Menu } from "../../../../src/Menu.ts"
import { closeTab, moveTab, StripTab, TabStrip } from "../../../../src/TabStrip.ts"
import { WorkspaceRail } from "../../../../src/WorkspaceRail.ts"
import { only } from "../../../../src/Emit.ts"
import { sx, visuallyHidden } from "../../../../src/Sx.ts"
import { color, corner, font, leading, motion, space, weight, stroke } from "../../../../src/tokens.stylex.ts"
import { touchArea } from "../../../../src/touch.stylex.ts"

const styles = stylex.create({
	box: { inlineSize: "100%", blockSize: 560, overflow: "hidden", borderWidth: 1, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card },
	picker: { display: "flex", minWidth: 0 },
	list: { display: "grid", gap: space.xxs, margin: 0, padding: 0, listStyle: "none" },
	row: {
		display: "flex", alignItems: "center", gap: space.md, inlineSize: "100%", minBlockSize: 40, paddingInline: space.md, borderWidth: 0, borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } }, color: color.fg, fontFamily: "inherit", textAlign: "start", cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: `calc(-1 * ${stroke.focusGap})`,
		transitionProperty: "background-color", transitionDuration: motion.fast, WebkitTapHighlightColor: "transparent",
	},
	rowCurrent: { backgroundColor: { default: color.selected, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.selected } } },
	rowText: { display: "grid", minWidth: 0, flexGrow: 1, lineHeight: leading.label },
	name: { fontSize: font.sm, fontWeight: weight.medium, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	meta: { fontSize: font.xs, color: color.muted, fontVariantNumeric: "tabular-nums", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	risk: { flexShrink: 0, inlineSize: 8, blockSize: 8, borderRadius: corner.pill, backgroundColor: color.danger },
	account: { position: "relative", display: "grid", placeItems: "center", borderRadius: corner.pill, "::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach }, textDecoration: "none", outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: stroke.focusGap },
	page: { display: "grid", gap: space.lg, alignContent: "start", padding: space.xl, overflowY: "auto", overscrollBehavior: "contain" },
	title: { margin: 0, fontSize: font.lg, fontWeight: weight.semibold },
	facts: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(9rem, 1fr))", gap: space.md, margin: 0 },
	fact: { display: "grid", gap: space.xxs, padding: space.md, borderRadius: corner.card, backgroundColor: color.panel },
	term: { color: color.muted, fontSize: font.xs },
	value: { margin: 0, fontSize: font.lg, fontWeight: weight.semibold, fontVariantNumeric: "tabular-nums" },
	lines: { display: "grid", margin: 0, padding: 0, listStyle: "none", fontSize: font.sm },
	line: { display: "flex", justifyContent: "space-between", gap: space.md, paddingBlock: space.sm, borderBottomWidth: 1, borderBottomStyle: "solid", borderBottomColor: color.line, fontVariantNumeric: "tabular-nums" },
	muted: { color: color.muted },
	details: { display: "grid", gap: space.md, paddingInline: space.xl, paddingBlockEnd: space.xl, margin: 0, fontSize: font.sm },
	bits: { display: "flex", alignItems: "center", gap: space.md },
})

interface Customer {
	readonly id: string
	readonly name: string
	readonly plan: "Enterprise" | "Team" | "Trial"
	readonly mrr: number
	readonly seats: number
	readonly owner: string
	readonly renews: string
	readonly atRisk: boolean
}

const customers: ReadonlyArray<Customer> = [
	{ id: "harbor", name: "Harbor Freight Lines", plan: "Enterprise", mrr: 12400, seats: 180, owner: "Ada Okafor", renews: "Mar 1", atRisk: false },
	{ id: "lumen", name: "Lumen Health", plan: "Team", mrr: 2150, seats: 42, owner: "Sam Rivera", renews: "Jan 14", atRisk: true },
	{ id: "fjord", name: "Fjord Studio", plan: "Team", mrr: 890, seats: 12, owner: "Ada Okafor", renews: "Feb 2", atRisk: false },
	{ id: "kettle", name: "Kettle & Co", plan: "Trial", mrr: 0, seats: 5, owner: "Noor Haddad", renews: "Trial ends Dec 19", atRisk: false },
]

const invoices = [
	{ id: "INV-2041", date: "Dec 1", amount: "Paid" },
	{ id: "INV-1987", date: "Nov 1", amount: "Paid" },
	{ id: "INV-1932", date: "Oct 1", amount: "Paid" },
]

const List = Schema.Literals(["all", "risk", "mine"])
const lists = { all: "All customers", risk: "At risk", mine: "My accounts" } as const

const Message = UiSchema.TaggedEnum({
	PickedList: { list: Schema.String },
	PickedCustomer: { id: Schema.String },
	OpenedTab: { id: Schema.String },
	ClosedTab: { id: Schema.String },
	MovedTab: { id: Schema.String, index: Schema.Number },
	ToggledDetails: {},
	ClosedDetails: {},
})

const money = (n: number) => (n === 0 ? "Free" : `$${n.toLocaleString("en-US")}/mo`)

// Every region with real work in it: the rail of places with the account at its foot, a list of
// customers under a picker, a tab per view of the customer, the page, their details in the side
// panel when picked, and a status bar. Drag an edge to resize; ⌘B hides the sidebar, ⌘. the panel, F6 moves
// between regions, ⌘/ lists the keys. Narrow the window to see each region give way.
export const FullFrame = Html.component({
	name: "AppFrameFull",
	model: Schema.Struct({ list: List, customer: Schema.String, tabs: Schema.Array(StripTab), tab: Schema.NullOr(Schema.String), details: Schema.Boolean }),
	message: Message,
}).make({
	init: () => ({
		list: "all" as const,
		customer: "harbor",
		tabs: [{ id: "overview", label: "Overview", closable: false }, { id: "invoices", label: "Invoices" }, { id: "usage", label: "Usage" }],
		tab: "overview",
		details: false,
	}),
	update: {
		PickedList: ($, { list }) => $.evolve({ list: Schema.is(List)(list) ? list : "all" }),
		PickedCustomer: ($, { id }) => $.evolve({ customer: id, details: true }),
		OpenedTab: ($, { id }) => $.evolve({ tab: id }),
		ClosedTab: ($, { id }) => {
			const next = closeTab($.model.tabs, id, $.model.tab)
			return $.evolve({ tabs: next.tabs, tab: next.current })
		},
		MovedTab: ($, { id, index }) => $.evolve({ tabs: moveTab($.model.tabs, id, index) }),
		ToggledDetails: ($) => $.evolve({ details: !$.model.details }),
		ClosedDetails: ($) => $.evolve({ details: false }),
	},
	view: (h, model) => {
		const customer = customers.find((c) => c.id === model.customer)!
		const shown = customers.filter((c) => model.list === "all" || (model.list === "risk" ? c.atRisk : c.owner === "Ada Okafor"))
		const tab = model.tabs.find((t) => t.id === model.tab)
		const fact = (term: string, value: string) => h.div.attrs(sx(styles.fact)).children(h.dt.attrs(sx(styles.term)).children(term), h.dd.attrs(sx(styles.value)).children(value))
		const page = tab === undefined ? h.p.attrs(sx(styles.muted)).children("No tabs open.")
			: tab.id === "invoices" ? h.ul.attrs(sx(styles.lines)).children(invoices.map((i) => h.li.key(i.id).attrs(sx(styles.line)).children(h.span.children(i.id), h.span.attrs(sx(styles.muted)).children(`${i.date} · ${i.amount}`))))
			: tab.id === "usage" ? h.dl.attrs(sx(styles.facts)).children(fact("Seats used", `${customer.seats}`), fact("Active this week", `${Math.round(customer.seats * 0.8)}`))
			: h.dl.attrs(sx(styles.facts)).children(fact("Revenue", money(customer.mrr)), fact("Seats", `${customer.seats}`), fact("Renews", customer.renews))
		return h.div.attrs(sx(styles.box)).children(AppFrame(h, {
			app: { name: "Northwind", mark: "N", href: "#" },
			agentId: "app-frame-full",
			storageKey: "app-frame-full",
			sections: [],
			current: undefined,
			mainLabel: tab?.label ?? "No tab",
			rail: WorkspaceRail(h, {
				label: "Northwind",
				current: "home",
				places: [
					{ id: "home", label: "Home", href: "#home", icon: "home" },
					{ id: "search", label: "Search", href: "#search", icon: "search" },
					{ id: "alerts", label: "Alerts", href: "#alerts", icon: "activity", count: 2 },
					{ id: "docs", label: "Docs", href: "#docs", icon: "docs" },
					{ id: "settings", label: "Settings", href: "#settings", icon: "settings" },
				],
				footer: h.a.attrs({ href: "#account", title: "Ada Okafor", ...sx(styles.account) })
					.children(h.span.attrs(sx(visuallyHidden)).children("Your account, Ada Okafor"), Avatar(h, { id: "ada", name: "Ada Okafor", size: "md", decorative: true, presence: "active" })),
			}),
			sidebarHeader: h.div.attrs(sx(styles.picker)).children(Menu(h, {
				key: "list",
				props: { label: lists[model.list], emphasis: "ghost", entries: [{ _tag: "Radio", group: "list", label: "Show", value: model.list, options: List.literals.map((value) => ({ value, label: lists[value] })) }] },
				onEmit: only({ RequestedPickRadio: ({ value }) => Message.PickedList({ list: value }) }),
			})),
			sidebar: h.ul.attrs({ "aria-label": lists[model.list], ...sx(styles.list) }).children(shown.map((c) => h.li.key(c.id).children(
				h.button.attrs({ type: "button", "aria-current": c.id === model.customer ? "true" : undefined, ...sx(styles.row, c.id === model.customer && styles.rowCurrent) })
					.on("click", Message.PickedCustomer({ id: c.id }))
					.children(
						Avatar(h, { id: c.id, name: c.name, size: "sm", decorative: true }),
						h.span.attrs(sx(styles.rowText)).children(h.span.attrs(sx(styles.name)).children(c.name), h.span.attrs(sx(styles.meta)).children(`${c.plan} · ${money(c.mrr)}`)),
						c.atRisk && h.span.attrs({ role: "img", "aria-label": "At risk", title: "At risk", ...sx(styles.risk) }),
					),
			))),
			tabs: TabStrip(h, {
				props: { label: "Views", agentId: "app-frame-full-tabs", tabs: model.tabs, current: model.tab },
				onEmit: only({
					RequestedSelect: ({ id }) => Message.OpenedTab({ id }),
					RequestedClose: ({ id }) => Message.ClosedTab({ id }),
					RequestedMove: ({ id, index }) => Message.MovedTab({ id, index }),
				}),
			}),
			main: h.div.attrs(sx(styles.page)).children(h.h3.attrs(sx(styles.title)).children(customer.name), page),
			panel: {
				open: model.details,
				label: "Details",
				closed: Message.ClosedDetails(),
				toggled: Message.ToggledDetails(),
				content: h.dl.attrs(sx(styles.details)).children(
					fact("Plan", customer.plan),
					fact("Owner", customer.owner),
					fact("Health", customer.atRisk ? "At risk" : "Healthy"),
				),
			},
			status: StatusBar(h, {
				start: h.span.attrs(sx(styles.bits)).children(StatusItem(h, { label: "Production", tone: "good" }), StatusItem(h, { label: "Synced just now" })),
				end: h.span.attrs(sx(styles.bits)).children(StatusItem(h, { label: `${customers.filter((c) => c.atRisk).length} at risk` }), HelpButton(h, { label: "⌘/ Shortcuts" })),
			}),
		}))
	},
})

export const example = { title: "Full frame", order: 0, stage: "fill", uses: "app-shell workspace-rail tab-strip menu avatar" } as const
