import { Layer } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { AiChat } from "../../../src/templates/ai-chat/App.ts"
import { AiChatRoute } from "../../../src/templates/ai-chat/routes.ts"
import { DocWorkspace } from "../../../src/templates/doc-workspace/App.ts"
import { DocWorkspaceRoute } from "../../../src/templates/doc-workspace/routes.ts"
import { DashboardTemplate } from "../../../src/templates/saas-dashboard/App.ts"
import { DashboardRoute } from "../../../src/templates/saas-dashboard/routes.ts"
import { SampleLatency } from "../../../src/templates/shared/sample.ts"
import { ShopTemplate } from "../../../src/templates/shop/App.ts"
import { ShopRoute } from "../../../src/templates/shop/routes.ts"
import { worstProducts } from "../../../src/templates/shop/services/seed.ts"
import { mount, until } from "../harness.ts"

// Templates on their worst-case data at 320px, the data a preview's Worst case switch loads: no row
// is wider than itself, nothing runs past the app's edge, the page's name in the breadcrumb keeps
// room to be read, and no label is cut to fewer than four characters.

let dispose = async () => {}
afterEach(() => dispose())

const WIDTH = 320

/** Rows and links whose content is wider than they are, and boxes past the app's edge. */
const overflows = (root: HTMLElement): ReadonlyArray<string> => {
	const found: Array<string> = []
	const edge = root.getBoundingClientRect()
	const describe = (e: Element) => `${e.tagName.toLowerCase()} “${(e.textContent ?? "").trim().replace(/\s+/gu, " ").slice(0, 50)}”`
	const scrolls = (e: Element) => /auto|scroll/u.test(getComputedStyle(e).overflowX)
	const insideScroller = (e: Element) => {
		for (let at = e.parentElement; at !== null && at !== root; at = at.parentElement) if (scrolls(at)) return true
		return false
	}
	for (const row of root.querySelectorAll<HTMLElement>("li, tr, [role=row], a[href], button")) {
		const style = getComputedStyle(row)
		if (row.clientWidth === 0 || scrolls(row) || style.textOverflow === "ellipsis") continue
		if (row.scrollWidth > row.clientWidth + 1 && !insideScroller(row)) found.push(`wider than itself (${row.scrollWidth} > ${row.clientWidth}): ${describe(row)}`)
	}
	for (const element of root.querySelectorAll<HTMLElement>("*")) {
		const box = element.getBoundingClientRect()
		if (box.width === 0 || box.height === 0 || insideScroller(element)) continue
		if (element.closest("[popover]:not(:popover-open), dialog:not([open]), [aria-live]") !== null) continue
		if (box.right > edge.right + 1 || box.left < edge.left - 1) found.push(`past the edge: ${describe(element)}`)
	}
	const current = root.querySelector<HTMLElement>('nav[aria-label="Breadcrumb"] [aria-current="page"]')
	if (current !== null && current.getBoundingClientRect().width < 24) found.push(`page name squeezed to ${Math.round(current.getBoundingClientRect().width)}px`)
	return [...new Set(found)]
}

/** Labels cut with an ellipsis to fewer than four characters: "Q…", "Lev…". */
const squeezed = (root: HTMLElement): ReadonlyArray<string> => {
	const found: Array<string> = []
	for (const element of root.querySelectorAll<HTMLElement>("*")) {
		// a middle-cut file name hides its halves and keeps the readable tail
		if (element.closest('[aria-hidden="true"], [popover]:not(:popover-open), dialog:not([open])') !== null) continue
		const style = getComputedStyle(element)
		const text = (element.textContent ?? "").trim()
		if (style.textOverflow !== "ellipsis" || element.scrollWidth <= element.clientWidth || Array.from(text).length <= 4) continue
		if (element.getBoundingClientRect().height === 0) continue
		// room for at least four of its own characters and the ellipsis
		const perCharacter = element.scrollWidth / Array.from(text).length
		if (element.clientWidth < perCharacter * 5.5) found.push(`“${text.slice(0, 30)}” cut to ${element.clientWidth}px`)
	}
	return found
}

const settle = async (root: HTMLElement, ready: string) => {
	await until(() => (root.textContent ?? "").includes(ready), `“${ready}” shows`)
	await new Promise((resolve) => setTimeout(resolve, 300))
}

describe("worst case at 320px", () => {
	for (const [name, route, ready] of [
		["overview", DashboardRoute.Overview(), "Revenue"],
		["customers", DashboardRoute.Customers(), "Customers"],
	] as const) {
		it(`saas dashboard ${name} holds`, async () => {
			const mounted = mount(DashboardTemplate, { route, fixture: "worst" }, { width: WIDTH, height: 800, layer: Layer.succeed(SampleLatency, 0) })
			dispose = mounted.dispose
			await settle(mounted.root, ready)
			expect(overflows(mounted.root)).toEqual([])
		})
	}

	for (const [name, route, ready] of [
		["catalog", ShopRoute.Catalog({ search: {} }), "Showing 12 of 64"],
		["product", ShopRoute.Product({ params: { id: worstProducts[0]?.id ?? "" }, search: {} }), "No more to add"],
		["basket", ShopRoute.Basket(), "26 items"],
		["checkout", ShopRoute.Checkout(), "Place order"],
	] as const) {
		it(`shop ${name} holds`, async () => {
			const mounted = mount(ShopTemplate, { route, fixture: "worst" }, { width: WIDTH, height: 800, layer: Layer.succeed(SampleLatency, 0) })
			dispose = mounted.dispose
			await settle(mounted.root, ready)
			expect(overflows(mounted.root)).toEqual([])
		})
	}

	// at 320px and in the site's preview frame on a 320px phone
	for (const width of [WIDTH, 288]) {
		for (const [name, route, ready] of [
			["new chat", AiChatRoute.Home(), "Quill"],
			["project", AiChatRoute.Project({ params: { id: "board" } }), "Project knowledge"],
			["chat", AiChatRoute.Chat({ params: { id: "w-url" } }), "1,284 unresolved"],
		] as const) {
			it(`ai chat ${name} at ${width}px keeps its labels readable`, async () => {
				const mounted = mount(AiChat, { route, fixture: "worst" }, { width, height: 800, layer: Layer.succeed(SampleLatency, 0) })
				dispose = mounted.dispose
				await settle(mounted.root, ready)
				expect([...overflows(mounted.root), ...squeezed(mounted.root)]).toEqual([])
			})
		}

		it(`doc workspace deep page at ${width}px keeps its name readable`, async () => {
			const route = DocWorkspaceRoute.Page({ params: { id: "p-deep-12" } })
			const mounted = mount(DocWorkspace, { route, fixture: "worst" }, { width, height: 800, layer: Layer.succeed(SampleLatency, 0) })
			dispose = mounted.dispose
			await settle(mounted.root, "Notes for Level 12")
			expect([...overflows(mounted.root), ...squeezed(mounted.root)]).toEqual([])
		})
	}
})
