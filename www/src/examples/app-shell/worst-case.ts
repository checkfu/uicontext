import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Avatar } from "../../../../src/Glyph.ts"
import { AppShell, StatusBar, StatusItem } from "../../../../src/AppShell.ts"
import { closeTab, moveTab, StripTab, TabStrip } from "../../../../src/TabStrip.ts"
import { WorkspaceRail } from "../../../../src/WorkspaceRail.ts"
import { only } from "../../../../src/Emit.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, font, leading, space, stroke } from "../../../../src/tokens.stylex.ts"
import { christopher, germanLabel, longTitle, longUrl, worstActors } from "../_shared/worst-data.ts"

const styles = stylex.create({
	box: { inlineSize: "100%", blockSize: 520, overflow: "hidden", borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card },
	list: { display: "grid", gap: space.xxs, margin: 0, paddingInline: space.md, listStyle: "none" },
	row: {
		display: "flex", alignItems: "center", gap: space.md, inlineSize: "100%", minInlineSize: 0, minBlockSize: 32, paddingInline: space.md, borderWidth: 0, borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } }, color: color.fg, fontFamily: "inherit", fontSize: font.sm, textAlign: "start", cursor: "pointer",
	},
	rowCurrent: { backgroundColor: { default: color.selected, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.selected } } },
	name: { minInlineSize: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	page: { padding: space.xxl, color: color.muted, fontSize: font.sm, lineHeight: leading.prose, overflowWrap: "anywhere" },
	title: { margin: 0, color: color.fg, fontSize: font.lg, fontWeight: 600, overflowWrap: "anywhere" },
	details: { display: "grid", gap: space.sm, paddingInline: space.xl, paddingBlockEnd: space.xl, fontSize: font.sm, color: color.muted, overflowWrap: "anywhere" },
})

const Message = UiSchema.TaggedEnum({
	PickedCustomer: { id: Schema.String },
	OpenedTab: { id: Schema.String },
	ClosedTab: { id: Schema.String },
	MovedTab: { id: Schema.String, index: Schema.Number },
	ToggledDetails: {},
	ClosedDetails: {},
})

// every region strained at once: the worst names in a sidebar of 1,284 customers, a long title and
// a URL with nowhere to break in the tabs and the page, a German compound naming the panel, counts
// past 99 in the rail, and more status than the bar has room for
const customers = [
	...worstActors.map((a) => ({ id: a.id, name: a.name })),
	{ id: "ar", name: "شركة الهاشمي للتجارة" },
	...Array.from({ length: 1284 - worstActors.length - 1 }, (_, i) => ({ id: `c${i}`, name: `Customer ${i + 1}` })),
]

export const AppShellWorstCase = Html.component({
	name: "AppShellWorstCase",
	model: Schema.Struct({ tabs: Schema.Array(StripTab), tab: Schema.NullOr(Schema.String), customer: Schema.String, details: Schema.Boolean }),
	message: Message,
}).make({
	init: () => ({
		tabs: [
			{ id: "overview", label: "Overview", closable: false },
			{ id: "long", label: longTitle, dirty: true },
			{ id: "url", label: longUrl },
			{ id: "de", label: germanLabel },
			{ id: "x", label: "x" },
		],
		tab: "long",
		customer: christopher.id,
		details: true,
	}),
	update: {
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
		const tab = model.tabs.find((t) => t.id === model.tab)
		const customer = customers.find((c) => c.id === model.customer) ?? customers[0]!
		return h.div.attrs(sx(styles.box)).children(
			AppShell(h, {
				props: {
					label: "Northwind Industries Holdings",
					panelOpen: model.details,
					panelLabel: germanLabel,
					mainLabel: tab?.label ?? "No tab",
					shortcuts: [{ keys: "g i", label: "Go to the inbox and mark everything older than thirty days as read" }],
					agentId: "app-shell-worst",
				},
				onEmit: { RequestedClosePanel: () => Message.ClosedDetails(), RequestedTogglePanel: () => Message.ToggledDetails() },
				slots: {
					rail: WorkspaceRail(h, {
						label: "Places",
						places: [
							{ id: "home", label: "Home", href: "#home", icon: "home" },
							{ id: "search", label: "Search", href: "#search", icon: "search", count: 1 },
							{ id: "activity", label: "Inbox", href: "#inbox", icon: "activity", count: 1284 },
						],
						current: "activity",
						footer: Avatar(h, { id: christopher.id, name: christopher.name }, 28),
					}),
					sidebar: h.ul.attrs(sx(styles.list)).children(customers.map((c) => h.li.key(c.id).children(
						h.button.attrs({ type: "button", "aria-current": c.id === model.customer ? "true" : undefined, ...sx(styles.row, c.id === model.customer && styles.rowCurrent) })
							.on("click", Message.PickedCustomer({ id: c.id }))
							.children(Avatar(h, { id: c.id, name: c.name }, 20), h.span.attrs({ dir: "auto", ...sx(styles.name) }).children(c.name)),
					))),
					tabs: TabStrip(h, {
						props: { label: "Open tabs", tabs: model.tabs, current: model.tab },
						onEmit: only({
							RequestedSelect: ({ id }) => Message.OpenedTab({ id }),
							RequestedClose: ({ id }) => Message.ClosedTab({ id }),
							RequestedMove: ({ id, index }) => Message.MovedTab({ id, index }),
						}),
					}),
					main: h.div.attrs(sx(styles.page)).children(h.h3.attrs(sx(styles.title)).children(tab?.label ?? "No tabs open"), h.p.children(longUrl)),
					panel: h.div.attrs(sx(styles.details)).children(h.h3.attrs({ dir: "auto", ...sx(styles.title) }).children(customer.name), h.span.children("Enterprise plan · 1,284,567 seats")),
					status: StatusBar(h, {
						start: [
							StatusItem(h, { label: "Production (eu-central-1, read replica)", tone: "good" }),
							StatusItem(h, { label: "Syncing 1,284 of 10,000 records", tone: "busy" }),
							StatusItem(h, { label: germanLabel, tone: "bad" }),
						],
						end: [StatusItem(h, { label: "1,284 customers" })],
					}),
				},
			}),
		)
	},
})

export const example = { title: "Worst case", stage: "fill", uses: "glyphs tab-strip workspace-rail" } as const
