import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { AppFrame, PageBar } from "../../../../src/AppFrame.ts"
import { Button } from "../../../../src/Button.ts"
import type { FrameSection } from "../../../../src/frame.ts"
import { arrangeSections, SidebarCustomizer, SidebarLayout } from "../../../../src/SidebarCustomizer.ts"
import { sx } from "../../../../src/Sx.ts"

// The sidebar as the person arranged it: change the order or what shows, and the frame follows.

const styles = stylex.create({ frame: { inlineSize: "100%", blockSize: 420 } })

const sections: ReadonlyArray<FrameSection> = [
	{ id: "you", items: [
		{ id: "inbox", label: "Inbox", href: "#inbox", icon: "inbox", count: 3 },
		{ id: "mine", label: "My issues", href: "#mine", icon: "issues" },
		{ id: "drafts", label: "Drafts", href: "#drafts", icon: "pencil", count: 0 },
	] },
	{ id: "workspace", label: "Workspace", items: [
		{ id: "projects", label: "Projects", href: "#projects", icon: "folder" },
		{ id: "views", label: "Views", href: "#views", icon: "grid" },
		{ id: "members", label: "Members", href: "#members", icon: "people" },
	] },
]

const Message = UiSchema.TaggedEnum({ Toggled: { open: Schema.Boolean }, Changed: { layout: SidebarLayout } })

export const CustomizeSidebar = Html.component({
	name: "CustomizeSidebarExample",
	model: Schema.Struct({ open: Schema.Boolean, layout: SidebarLayout }),
	message: Message,
}).make({
	init: () => ({ open: false, layout: { show: { drafts: "badged", members: "never" } } }),
	update: {
		Toggled: ($, { open }) => $.evolve({ open }),
		Changed: ($, { layout }) => $.evolve({ layout }),
	},
	view: (h, { open, layout }) =>
		h.div.attrs(sx(styles.frame)).children(
			AppFrame(h, {
				app: { name: "Lumen", mark: "L", href: "#" },
				agentId: "sidebar-customizer-demo",
				sections: arrangeSections(sections, layout),
				badge: layout.badge,
				current: "mine",
				main: [
					PageBar(h, { trail: [{ label: "My issues" }], actions: Button(h, { size: "sm", emphasis: "outline" }).on("click", Message.Toggled({ open: true })).children("Customize sidebar") }),
					SidebarCustomizer(h, { open, onOpenChange: (next) => Message.Toggled({ open: next }), sections, layout, onChange: (next) => Message.Changed({ layout: next }) }),
				],
			}),
		),
})

export const example = { title: "Customize the sidebar", stage: "fill", uses: "app-frame" }
