import { Schema } from "effect"
import { Html } from "effect/ui/html"
import { UiSchema } from "effect/ui"
import { afterEach, describe, expect, it } from "vitest"
import { commands, userEvent } from "vitest/browser"
import { movePage, PageSection, PageTree, TreePage } from "../../src/PageTree.ts"
import { find, mount, until } from "./harness.ts"

// A sidebar of 2,040 open pages: only the rows in view are drawn, and the keyboard, screen readers
// and a drag still reach every row.

let dispose = async () => {}
afterEach(() => dispose())

const tops = Array.from({ length: 40 }, (_, i) => `p-${i}`)
const pages: ReadonlyArray<TreePage> = tops.flatMap((id, i) => [
	{ id, title: `Area ${i}`, section: "workspace" as const },
	...Array.from({ length: 50 }, (_, k) => ({ id: `${id}-${k}`, title: `Note ${i}.${k}`, parent: id })),
])

const Message = UiSchema.TaggedEnum({ Moved: { page: Schema.String, parent: Schema.NullOr(Schema.String), section: PageSection, before: Schema.NullOr(Schema.String) } })
const Sidebar = Html.component({ name: "LongSidebar", model: Schema.Struct({ pages: Schema.Array(TreePage), moved: Schema.String }), message: Message }).make({
	init: () => ({ pages, moved: "" }),
	update: { Moved: ($, move) => ({ pages: movePage($.model.pages, move), moved: `${move.page}>${move.parent ?? ""}` }) },
	view: (h, model) =>
		h.nav.attrs({ "data-moved": model.moved, style: "width: 260px; height: 480px; overflow-y: auto" }).children(
			PageTree(h, {
				props: { label: "Pages", pages: model.pages, expanded: tops },
				onEmit: {
					RequestedMove: (move) => Message.Moved(move),
					RequestedOpen: () => undefined,
					RequestedRename: () => undefined,
					RequestedCreate: () => undefined,
					RequestedFavorite: () => undefined,
					RequestedDuplicate: () => undefined,
					RequestedDelete: () => undefined,
					RequestedCopyLink: () => undefined,
					RequestedExpand: () => undefined,
				},
			}),
		),
})

const row = (root: HTMLElement, page: string) => root.querySelector<HTMLElement>(`[role=treeitem][data-page="${page}"]`)
const inView = (root: HTMLElement, page: string) => {
	const r = row(root, page)?.getBoundingClientRect()
	const box = root.querySelector("nav")!.getBoundingClientRect()
	return r !== undefined && r.top >= box.top - 1 && r.bottom <= box.bottom + 1
}

describe("a sidebar of 2,040 open pages", () => {
	it("draws only the rows in view, and the keyboard reaches every row", async () => {
		const mounted = mount(Sidebar, {}, { width: 400, height: 600 })
		dispose = mounted.dispose
		const root = mounted.root
		await find(root, '[data-page="p-0"]')
		expect(root.querySelectorAll("[role=treeitem]").length).toBeLessThan(100)
		// where a row sits among its own siblings, not among every row
		expect(row(root, "p-0-3")!.getAttribute("aria-posinset")).toBe("4")
		expect(row(root, "p-0-3")!.getAttribute("aria-setsize")).toBe("50")
		expect(row(root, "p-0-3")!.getAttribute("aria-level")).toBe("2")
		expect(row(root, "p-0")!.getAttribute("aria-posinset")).toBe("1")
		expect(row(root, "p-0")!.getAttribute("aria-setsize")).toBe("40")
		row(root, "p-0")!.focus()
		await userEvent.keyboard("{End}")
		await until(() => document.activeElement?.getAttribute("data-page") === "p-39-49" && inView(root, "p-39-49"), "End reaches the last row")
		await userEvent.keyboard("{ArrowUp}{ArrowUp}")
		await until(() => document.activeElement?.getAttribute("data-page") === "p-39-47", "Up moves from there")
		await userEvent.keyboard("{Home}")
		await until(() => document.activeElement?.getAttribute("data-page") === "p-0" && inView(root, "p-0"), "Home comes back")
		expect(root.querySelectorAll("[role=treeitem]").length).toBeLessThan(100)
		// one Tab stop, on a row that's drawn
		expect(root.querySelectorAll("[role=treeitem][tabindex='0']").length).toBe(1)
	})

	it("scrolls while a page is dragged near the bottom, and drops it on a row that wasn't drawn", async () => {
		const mounted = mount(Sidebar, {}, { width: 400, height: 600 })
		dispose = mounted.dispose
		const root = mounted.root
		await find(root, '[data-page="p-0-1"]')
		const nav = root.querySelector("nav")!
		const from = row(root, "p-0-1")!.getBoundingClientRect()
		let furthest = 0
		nav.addEventListener("scroll", () => { furthest = Math.max(furthest, nav.scrollTop) })
		await commands.dragBy('[data-page="p-0-1"]', 0, nav.getBoundingClientRect().bottom - 8 - (from.top + from.height / 2), 2500)
		// past the rows drawn when the drag began
		expect(furthest).toBeGreaterThan(800)
		await until(() => nav.getAttribute("data-moved")?.startsWith("p-0-1>") === true, "the drop moves the page")
		expect(nav.getAttribute("data-moved")).not.toBe("p-0-1>p-0")
		await until(() => inView(root, "p-0-1"), "the page shows where it landed")
	})
})
