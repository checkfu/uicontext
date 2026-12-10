import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Avatar } from "../../../../src/Glyph.ts"
import { AppShell, StatusBar, StatusItem } from "../../../../src/AppShell.ts"
import { closeTab, moveTab, StripTab, TabStrip } from "../../../../src/TabStrip.ts"
import { WorkspaceRail } from "../../../../src/WorkspaceRail.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, font, leading, space } from "../../../../src/tokens.stylex.ts"
import { only } from "../../../../src/Emit.ts"

const styles = stylex.create({
	box: { inlineSize: "100%", blockSize: 520, overflow: "hidden", borderWidth: 1, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card },
	list: { display: "grid", gap: space.xxs, margin: 0, paddingInline: space.md, listStyle: "none" },
	row: {
		display: "flex", alignItems: "center", gap: space.md, inlineSize: "100%", minBlockSize: 32, paddingInline: space.md, borderWidth: 0, borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } }, color: color.fg, fontFamily: "inherit", fontSize: font.sm, textAlign: "start", cursor: "pointer",
	},
	rowCurrent: { backgroundColor: { default: color.selected, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.selected } } },
	page: { padding: space.xxl, color: color.muted, fontSize: font.sm, lineHeight: leading.prose },
	title: { margin: 0, color: color.fg, fontSize: font.lg, fontWeight: 600 },
	details: { display: "grid", gap: space.sm, paddingInline: space.xl, paddingBlockEnd: space.xl, fontSize: font.sm, color: color.muted },
})

const Message = UiSchema.TaggedEnum({
	PickedCustomer: { id: Schema.String },
	OpenedTab: { id: Schema.String },
	ClosedTab: { id: Schema.String },
	MovedTab: { id: Schema.String, index: Schema.Number },
	ToggledDetails: {},
	ClosedDetails: {},
})

const customers = [
	{ id: "acme", name: "Acme Corporation", plan: "Enterprise" },
	{ id: "globex", name: "Globex", plan: "Pro" },
	{ id: "initech", name: "Initech", plan: "Trial" },
]

// All six regions: the rail, a list in the sidebar, document tabs, the page, a side panel with the
// picked customer, and a status bar. ⌘B, ⌘. and F6 work once the frame has focus; ⌘/ lists them.
export const FullFrame = Html.component({
	name: "FullFrame",
	model: Schema.Struct({ tabs: Schema.Array(StripTab), tab: Schema.NullOr(Schema.String), customer: Schema.String, details: Schema.Boolean }),
	message: Message,
}).make({
	init: () => ({
		tabs: [{ id: "overview", label: "Overview", closable: false }, { id: "customers", label: "Customers" }, { id: "billing", label: "Billing" }],
		tab: "overview",
		customer: "acme",
		details: false,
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
		const customer = customers.find((c) => c.id === model.customer)!
		return h.div.attrs(sx(styles.box)).children(
			AppShell(h, {
				props: { label: "Customers", panelOpen: model.details, panelLabel: "Details", mainLabel: tab?.label ?? "No tab", agentId: "gallery-full-frame" },
				onEmit: { RequestedClosePanel: () => Message.ClosedDetails(), RequestedTogglePanel: () => Message.ToggledDetails() },
				slots: {
					rail: WorkspaceRail(h, {
						label: "Places",
						places: [
							{ id: "home", label: "Home", href: "#home", icon: "home" },
							{ id: "search", label: "Search", href: "#search", icon: "search" },
							{ id: "activity", label: "Inbox", href: "#inbox", icon: "activity", count: 3 },
						],
						current: "home",
						footer: Avatar(h, { id: "ada", name: "Ada Okafor" }, 28),
					}),
					sidebar: h.ul.attrs(sx(styles.list)).children(customers.map((c) => h.li.key(c.id).children(
						h.button.attrs({ type: "button", "aria-current": c.id === model.customer ? "true" : undefined, ...sx(styles.row, c.id === model.customer && styles.rowCurrent) })
							.on("click", Message.PickedCustomer({ id: c.id }))
							.children(Avatar(h, { id: c.id, name: c.name }, 20), c.name),
					))),
					tabs: TabStrip(h, {
						props: { label: "Open tabs", tabs: model.tabs, current: model.tab },
						onEmit: only({
							RequestedSelect: ({ id }) => Message.OpenedTab({ id }),
							RequestedClose: ({ id }) => Message.ClosedTab({ id }),
							RequestedMove: ({ id, index }) => Message.MovedTab({ id, index }),
						}),
					}),
					main: h.div.attrs(sx(styles.page)).children(h.h3.attrs(sx(styles.title)).children(tab?.label ?? "No tabs open"), h.p.children("The page for the open tab.")),
					panel: h.div.attrs(sx(styles.details)).children(h.h3.attrs(sx(styles.title)).children(customer.name), h.span.children(`${customer.plan} plan`)),
					status: StatusBar(h, {
						start: [StatusItem(h, { label: "Production", tone: "good" }), StatusItem(h, { label: "Synced just now" })],
						end: [StatusItem(h, { label: `${customers.length} customers` })],
					}),
				},
			}),
		)
	},
})

export const example = { title: "Every region", order: 0, stage: "fill", uses: "glyphs tab-strip workspace-rail" } as const
