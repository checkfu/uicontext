import type { FrameSection } from "../../../src/frame.ts"
import { SidebarCustomizer, type SidebarLayout } from "../../../src/native/SidebarCustomizer.ts"
import { Button } from "../../../src/native/Button.ts"
import { padded } from "../demo.ts"

const sections: ReadonlyArray<FrameSection> = [
	{ id: "you", items: [{ id: "inbox", label: "Inbox", href: "/inbox", count: 3 }, { id: "mine", label: "My issues", href: "/mine" }, { id: "drafts", label: "Drafts", href: "/drafts" }] },
	{ id: "workspace", label: "Workspace", items: [{ id: "projects", label: "Projects", href: "/projects" }, { id: "views", label: "Views", href: "/views" }] },
]

export default padded((h, s) => {
	const layout = s.get<SidebarLayout>("layout", { show: { drafts: "badged" } })
	return h.view.children(
		Button(h, { label: "Customize sidebar", emphasis: "outline", onPress: s.to("open", true) }),
		SidebarCustomizer(h, { open: s.get("open", true), onOpenChange: s.set("open"), sections, layout, onChange: s.set("layout") }),
	)
})
