import { afterEach, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { Catalog } from "../../www/src/Catalog.ts"
import { find, mount, until } from "./harness.ts"

// The components index marks each piece that has an Effect UI Native view, and its Native filter
// keeps only those.

let dispose = async () => {}
afterEach(() => dispose())

const cards = (root: HTMLElement) => [...root.querySelectorAll<HTMLAnchorElement>("a[href^='/docs/components/']")]
const marked = (card: HTMLElement) => [...card.querySelectorAll("span")].some((span) => span.textContent === "Web + Native")

it("filters the index to the pieces with a native view", async () => {
	const mounted = mount(Catalog, {}, { width: 1000, height: 800 })
	dispose = mounted.dispose
	const button = await find<HTMLButtonElement>(mounted.root, "button[aria-pressed]")
	const all = cards(mounted.root).length
	const native = cards(mounted.root).filter(marked).length
	expect(native).toBeGreaterThan(0)
	expect(native).toBeLessThan(all)
	await userEvent.click(button)
	await until(() => cards(mounted.root).length === native, "only the marked pieces")
	expect(cards(mounted.root).every(marked)).toBe(true)
	expect(button.getAttribute("aria-pressed")).toBe("true")
})
