import { AppFrame, type FrameLift, movedIds, noLift } from "../../../src/native/AppFrame.ts"
import { Button } from "../../../src/native/Button.ts"
import { SegmentedControl } from "../../../src/native/SegmentedControl.ts"
import { themeOf } from "../../../src/native/Theme.ts"
import { rows, scene, styles } from "../demo.ts"

const frameCustomers = [
	{ id: "harbor", name: "Harbor Freight Lines", plan: "Enterprise", mrr: "$12,400/mo", seats: 180, owner: "Ada Okafor", renews: "Mar 1", risk: false },
	{ id: "lumen", name: "Lumen Health", plan: "Team", mrr: "$2,150/mo", seats: 42, owner: "Sam Rivera", renews: "Jan 14", risk: true },
	{ id: "fjord", name: "Fjord Studio", plan: "Team", mrr: "$890/mo", seats: 12, owner: "Ada Okafor", renews: "Feb 2", risk: false },
] as const

// every region of the browser's frame, as a phone has them: the rail's places in the tab bar, the
// pinned customers in the drawer (hold one to move it), the tabs under the bar, details in a sheet,
// sync state over the tab bar
export default scene((h, s) => {
	const customer = frameCustomers.find((c) => c.id === s.get("customer", "harbor")) ?? frameCustomers[0]!
	const view = s.get("view", "overview")
	const order: ReadonlyArray<string> = s.get("order", frameCustomers.map((c) => c.id) as ReadonlyArray<string>)
	const pinned = order.flatMap((id) => frameCustomers.filter((c) => c.id === id))
	return AppFrame(h, {
		app: { name: "Northwind", mark: "N", href: "/" },
		sections: [{ id: "pinned", label: "Pinned", reorderable: true, items: pinned.map((c) => ({ id: c.id, label: c.name, href: `/customers/${c.id}`, ...(c.risk ? { dot: "#dc2626" } : {}) })) }],
		tabBar: [
			{ id: "home", label: "Home", href: "/", icon: "grid" },
			{ id: "search", label: "Search", href: "/search", icon: "search" },
			{ id: "alerts", label: "Alerts", href: "/alerts", icon: "bell", count: 2 },
			{ id: "docs", label: "Docs", href: "/docs", icon: "doc" },
			{ id: "settings", label: "Settings", href: "/settings", icon: "settings" },
		],
		current: customer.id,
		currentTab: "home",
		title: customer.name,
		account: {
			name: "Ada Okafor",
			meta: "Northwind",
			workspace: { id: "northwind", name: "Northwind" },
			workspaces: [{ id: "northwind", name: "Northwind" }, { id: "halcyon", name: "Halcyon Health" }],
			items: [{ id: "preferences", label: "Preferences", group: "you" }, { id: "members", label: "Invite and manage members", group: "workspace" }],
			signOut: s.to("drawer", false),
		},
		navigate: (href) => (href.startsWith("/customers/") ? s.put({ customer: href.slice("/customers/".length), drawer: false }) : s.to("drawer", false)),
		drawer: { open: s.get("drawer", false), onOpenChange: s.set("drawer") },
		reorder: {
			lift: s.get<FrameLift>("lift", noLift),
			onChange: (lift, move) => s.put({ lift, ...(move === null ? {} : { order: movedIds(order, move.item, move.before) }) }),
		},
		actions: Button(h, { label: "Details", size: "sm", emphasis: "ghost", onPress: s.to("details", true) }),
		tabs: SegmentedControl(h, { label: "View", value: view, onChange: s.set("view"), fullWidth: true, size: "sm",
			options: [{ value: "overview", label: "Overview" }, { value: "invoices", label: "Invoices" }, { value: "usage", label: "Usage" }] }),
		main: h.view.style(styles(themeOf(h)).body).children(
			view === "invoices" ? rows(h, "INV-2041 · Dec 1 · Paid", "INV-1987 · Nov 1 · Paid", "INV-1932 · Oct 1 · Paid")
			: view === "usage" ? rows(h, `${customer.seats} seats used`, `${Math.round(customer.seats * 0.8)} active this week`)
			: rows(h, `Revenue ${customer.mrr}`, `${customer.seats} seats`, `Renews ${customer.renews}`),
		),
		panel: { open: s.get("details", false), label: "Details", closed: s.to("details", false),
			content: h.view.style(styles(themeOf(h)).body).children(rows(h, `Plan: ${customer.plan}`, `Owner: ${customer.owner}`, customer.risk ? "At risk" : "Healthy")) },
		status: h.text.style(styles(themeOf(h)).status).children("Production · Synced just now"),
	})
})
