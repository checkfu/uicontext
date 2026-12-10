import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Locator, TestHost } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import type { FrameSection } from "../src/frame.ts"
import { arrangeSections, isShown, orderedLinks, sectionKey, withDrop, withMove, withShow } from "../src/domain/SidebarLayout.ts"
import { SidebarCustomizer, SidebarLayout } from "../src/SidebarCustomizer.ts"
import { run } from "./kit-harness.ts"

// A person's sidebar: links in their order, shown always, only with a count, or never; counts as dots.

const sections: ReadonlyArray<FrameSection> = [
	{ id: "you", items: [{ id: "inbox", label: "Inbox", href: "/inbox", count: 2 }, { id: "mine", label: "My issues", href: "/mine" }, { id: "drafts", label: "Drafts", href: "/drafts", count: 0 }] },
	{ label: "Workspace", items: [{ id: "projects", label: "Projects", href: "/projects" }, { id: "views", label: "Views", href: "/views" }] },
]

describe("sidebar layout", () => {
	it("keys a section by its id, its label, or its place", () => {
		expect(sections.map(sectionKey)).toEqual(["you", "Workspace"])
		expect(sectionKey({}, 3)).toBe("section-3")
	})

	it("puts the person's order first and keeps links it doesn't know after them", () => {
		const layout = { order: { you: ["drafts", "gone", "inbox"] } }
		expect(orderedLinks(sections[0]!, 0, layout).map((l) => l.id)).toEqual(["drafts", "inbox", "mine"])
	})

	it("moves a link within its section, and ignores a move off either end", () => {
		const moved = withMove({}, sections[0]!, 0, 2, 0)
		expect(moved.order).toEqual({ you: ["drafts", "inbox", "mine"] })
		expect(withMove(moved, sections[0]!, 0, 0, 3)).toBe(moved)
	})

	it("drops a dragged link before another, or last, and ignores a section or link it doesn't know", () => {
		expect(withDrop({}, sections, { section: "you", item: "drafts", before: "inbox" }).order).toEqual({ you: ["drafts", "inbox", "mine"] })
		expect(withDrop({}, sections, { section: "you", item: "inbox", before: "drafts" }).order).toEqual({ you: ["mine", "inbox", "drafts"] })
		expect(withDrop({}, sections, { section: "you", item: "inbox", before: null }).order).toEqual({ you: ["mine", "drafts", "inbox"] })
		const layout = { badge: "dot" as const }
		expect(withDrop(layout, sections, { section: "nowhere", item: "inbox", before: null })).toBe(layout)
		expect(withDrop(layout, sections, { section: "you", item: "gone", before: null })).toBe(layout)
	})

	it("shows badged links only while they have a count, hides never, and drops a section left empty", () => {
		const layout = withShow(withShow(withShow({}, "drafts", "badged"), "projects", "never"), "views", "never")
		expect(isShown(layout, { id: "drafts", count: 0 })).toBe(false)
		expect(isShown(layout, { id: "drafts", count: 1 })).toBe(true)
		const arranged = arrangeSections(sections, layout)
		expect(arranged.map((s) => s.items.map((l) => l.id))).toEqual([["inbox", "mine"]])
	})
})

const Message = UiSchema.TaggedEnum({ Changed: { layout: SidebarLayout }, Toggled: { open: Schema.Boolean } })

const Host = Html.component({
	name: "CustomizerHost",
	model: Schema.Struct({ layout: SidebarLayout, open: Schema.Boolean }),
	message: Message,
}).make({
	init: () => ({ layout: {}, open: true }),
	update: { Changed: ($, { layout }) => $.evolve({ layout }), Toggled: ($, { open }) => $.evolve({ open }) },
	view: (h, model) =>
		h.div.children(
			SidebarCustomizer(h, { open: model.open, onOpenChange: (open) => Message.Toggled({ open }), sections, layout: model.layout, onChange: (layout) => Message.Changed({ layout }) }),
			h.output.children(JSON.stringify(model.layout)),
		),
})

describe("SidebarCustomizer", () => {
	it("lists each section's links with when each shows, and hands back the changed layout", () =>
		run(
			Effect.gen(function* () {
				const root = yield* TestHost.mount(Host, {})
				yield* TestHost.settle
				expect(root.text()).toContain("Customize sidebar")
				expect(root.all(Locator.attr("aria-label", "Workspace")).length).toBeGreaterThan(0)
				Locator.fire(root.get(Locator.attr("aria-label", "When Drafts shows")), "change", { value: "badged" })
				yield* TestHost.settle
				Locator.fire(root.all(Locator.tag("select"))[0]!, "change", { value: "dot" })
				yield* TestHost.settle
				expect(JSON.parse(Locator.textOf(root.get(Locator.tag("output"))))).toEqual({ show: { drafts: "badged" }, badge: "dot" })
			}),
		))
})
