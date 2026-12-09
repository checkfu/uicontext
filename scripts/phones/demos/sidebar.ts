import type { NavSection } from "../../../src/Nav.core.ts"
import { Nav } from "../../../src/native/Nav.ts"
import { padded } from "../demo.ts"

const navSections: ReadonlyArray<NavSection> = [
	{ id: "top", items: [{ id: "inbox", label: "Inbox", href: "/", count: 3, countLabel: "unread" }] },
	{ id: "teams", title: "Teams", add: "New team", items: [
		{ id: "eng", label: "Engineering", hasChildren: true },
		{ id: "web", label: "Web", parent: "eng", badge: "Guest" },
		{ id: "design", label: "Design" },
	] },
]

export default padded((h) => Nav(h, { props: { label: "Workspace", sections: navSections, current: "inbox" } }))
