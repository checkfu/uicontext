import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { Button } from "../../../../src/Button.ts"
import type { FrameSection } from "../../../../src/frame.ts"
import { SidebarCustomizer, SidebarLayout } from "../../../../src/SidebarCustomizer.ts"

// long link names, an unnamed first section, a section of one, and every link hidden but one

export const example = {
	title: "Worst case",
	description: "Long link names, an unnamed first section, a section of one, and every link hidden but one.",
}

const sections: ReadonlyArray<FrameSection> = [
	{ items: [{ id: "a", label: "Everything assigned to me across every team and every project this quarter", href: "#a" }] },
	{ label: "Teams with a very long name that wraps", items: [
		{ id: "b", label: "Platform reliability and incident follow-ups", href: "#b", count: 12 },
		{ id: "c", label: "Billing", href: "#c" },
		{ id: "d", label: "Growth experiments (paused)", href: "#d", count: 0 },
	] },
]

const Message = UiSchema.TaggedEnum({ Toggled: { open: Schema.Boolean }, Changed: { layout: SidebarLayout } })

export const SidebarCustomizerWorstCase = Html.component({
	name: "SidebarCustomizerWorstCase",
	model: Schema.Struct({ open: Schema.Boolean, layout: SidebarLayout }),
	message: Message,
}).make({
	init: () => ({ open: false, layout: { badge: "dot", show: { c: "never", d: "never", b: "badged" } } }),
	update: { Toggled: ($, { open }) => $.evolve({ open }), Changed: ($, { layout }) => $.evolve({ layout }) },
	view: (h, { open, layout }) =>
		h.div.children(
			Button(h, { size: "sm", emphasis: "outline" }).on("click", Message.Toggled({ open: true })).children("Customize sidebar"),
			SidebarCustomizer(h, { open, onOpenChange: (next) => Message.Toggled({ open: next }), sections, layout, onChange: (next) => Message.Changed({ layout: next }) }),
		),
})
