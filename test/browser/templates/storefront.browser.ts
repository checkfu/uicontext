import { Layer } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { SampleLatency, SampleOutage } from "../../../src/templates/shared/sample.ts"
import { StorefrontTemplate } from "../../../src/templates/storefront/App.ts"
import { StoreRoute } from "../../../src/templates/storefront/routes.ts"
import { type StoreFixture, StoreFixtureRef } from "../../../src/templates/storefront/services/Store.ts"
import { find, mount, until } from "../harness.ts"

// The shop as a whole app on its in-memory Router: a size is asked for before Add, the bag removes
// with Undo, a collection filters, checkout explains what's missing, and the admin fulfills.

let dispose = async () => {}
afterEach(() => dispose())

const start = (route?: StoreRoute, fixture: StoreFixture = "sample", width = 1280, outage = false) => {
	const mounted = mount(StorefrontTemplate, route === undefined ? {} : { route }, {
		width, height: 820, layer: Layer.mergeAll(Layer.succeed(SampleLatency, 0), Layer.succeed(StoreFixtureRef, fixture), Layer.succeed(SampleOutage, outage)),
	})
	dispose = mounted.dispose
	return mounted.root
}
const text = (root: HTMLElement) => root.textContent ?? ""
const button = (root: ParentNode, label: string | RegExp) =>
	[...root.querySelectorAll<HTMLButtonElement>("button")].find((b) => (typeof label === "string" ? b.textContent?.trim() === label : label.test(b.textContent ?? "")))
const bagLabel = (root: HTMLElement) => root.querySelector("[data-bag-button]")?.getAttribute("aria-label") ?? ""
const shown = (root: HTMLElement) => Number(root.querySelector("[data-count]")?.getAttribute("data-count") ?? -1)
const lines = () => [...document.querySelectorAll<HTMLElement>("[data-line]")].map((l) => `${l.querySelector("a:not([aria-hidden])")?.textContent}×${l.querySelector("input")?.value}`)

describe("storefront template", () => {
	it("asks for a size before Add, then adds the variant and opens the bag", async () => {
		const root = start(StoreRoute.Product({ params: { handle: "everyday-crew-tee" }, search: {} }))
		const add = await find<HTMLButtonElement>(root, "[data-add]")
		expect(add.textContent).toBe("Choose a size")
		await userEvent.click(add)
		await until(() => text(root).includes("Choose a size."), "the picker asks for a size")
		await userEvent.click([...root.querySelectorAll("label")].find((l) => l.textContent === "M")!)
		expect(add.textContent).toBe("Add to bag")
		await userEvent.click(add)
		await until(() => bagLabel(root) === "Bag, 1 item", "the bag counts the tee")
		await until(() => lines().some((l) => l.startsWith("Everyday Crew Tee×1")), "the bag shows the line")
	})

	it("removes a line at once and puts it back where it was on Undo", async () => {
		const root = start(StoreRoute.Product({ params: { handle: "market-canvas-tote" }, search: {} }))
		await userEvent.click(await find(root, "[data-add]"))
		await until(() => bagLabel(root) === "Bag, 1 item", "the tote is in the bag")
		await userEvent.keyboard("{Escape}")
		await userEvent.click([...root.querySelectorAll<HTMLAnchorElement>("header a")].find((a) => a.textContent === "Kitchen")!)
		await until(() => root.querySelector("article button[aria-label^='Quick view:']") !== null, "the kitchen collection loads")
		await userEvent.click(root.querySelector<HTMLButtonElement>("article button[aria-label^='Quick view:']")!)
		await userEvent.click(await find(document, "[data-open] [data-add]"))
		await until(() => lines().length === 2, "two lines")
		const before = lines()
		await userEvent.click(button(document.querySelector("[data-line]:last-child")!, "Remove")!)
		expect(lines()).toEqual([before[0]])
		const undo = await find<HTMLButtonElement>(document.body, '[aria-label="Notifications"] button:not([aria-label])')
		expect(undo.textContent).toBe("Undo")
		await userEvent.click(undo)
		await until(() => lines().join() === before.join(), "the line is back in its place")
	})

	it("filters a collection by size and stock in the URL, and says when nothing matches", async () => {
		const root = start(StoreRoute.Collection({ params: { id: "apparel" }, search: { sort: "featured", page: 1 } }))
		await until(() => shown(root) === 16, "the collection counts its products")
		await userEvent.click([...root.querySelectorAll("aside button")].find((b) => b.textContent === "XXL")!)
		await until(() => shown(root) > 0 && shown(root) < 16, "the size narrows the grid")
		expect(root.querySelectorAll("[data-card]").length).toBe(shown(root))
		// no XXL comes in Rose: nothing matches, and the page says how to get back
		await userEvent.click([...root.querySelectorAll<HTMLButtonElement>("aside button")].find((b) => b.textContent?.startsWith("Rose"))!)
		await until(() => text(root).includes("No products match"), "nothing matches")
		await userEvent.click(button(root, "Clear filters")!)
		await until(() => shown(root) === 16, "Clear filters brings them back")
	})

	it("checks each checkout step before moving on, with fields for the country", async () => {
		const root = start(StoreRoute.Product({ params: { handle: "market-canvas-tote" }, search: {} }))
		await userEvent.click(await find(root, "[data-add]"))
		await until(() => bagLabel(root) === "Bag, 1 item", "the tote is in the bag")
		await userEvent.click(await find(document, "[data-checkout]"))
		await userEvent.click(await find<HTMLButtonElement>(root, "#checkout-form button[type=submit]"))
		await until(() => text(root).includes("Enter your email, for the receipt and tracking."), "the email is asked for")
		await userEvent.type(await find(root, "#checkout-email"), "maya@example.com")
		await userEvent.click(root.querySelector<HTMLButtonElement>("#checkout-form button[type=submit]")!)
		const country = await find<HTMLSelectElement>(root, "#checkout-country")
		await userEvent.selectOptions(country, "CA")
		await until(() => text(root).includes("Province"), "Canada asks for a province")
		await userEvent.type(await find(root, "#checkout-postal"), "12345")
		await userEvent.click(root.querySelector<HTMLButtonElement>("#checkout-form button[type=submit]")!)
		await until(() => text(root).includes("Enter a postal code like K1A 0B1."), "the postal code is checked for Canada")
		expect(root.querySelector("#checkout-name")?.getAttribute("aria-invalid")).toBe("true")
	})

	it("fulfills an order with a tracking number and moves it along", async () => {
		const root = start(StoreRoute.Orders({ search: { page: 1, status: "unfulfilled" } }))
		await until(() => root.querySelector("table a") !== null, "the unfulfilled orders load")
		await userEvent.click(root.querySelector<HTMLAnchorElement>("table a")!)
		await userEvent.click(await find(root, "[data-fulfill]"))
		await userEvent.click(button(document, "Fulfill")!)
		await until(() => text(document.body).includes("Enter the tracking number from the label."), "the number is asked for")
		await userEvent.type(await find(document, "#fulfill-number"), "1Z999AA10123456784")
		await userEvent.click(button(document, "Fulfill")!)
		await until(() => button(root, "Mark in transit") !== undefined, "the order is fulfilled")
		expect(text(root)).toContain("1Z999AA10123456784")
		await userEvent.click(button(root, "Mark in transit")!)
		await until(() => button(root, "Mark delivered") !== undefined, "the order is in transit")
	})

	it("holds a 30-line bag and the longest name at phone width", async () => {
		const root = start(StoreRoute.Cart(), "worst", 360)
		await until(() => document.querySelectorAll("[data-line]").length === 30, "thirty lines")
		const shop = root.querySelector<HTMLElement>("[data-shop]")!
		expect(shop.scrollWidth).toBeLessThanOrEqual(shop.clientWidth + 1)
	})

	it("says so when the shop can't load, in the shop and the admin", async () => {
		const failure = async (route: StoreRoute, words: string) => {
			const root = start(route, "sample", 1280, true)
			await until(() => root.querySelector('[role="alert"]')?.textContent?.includes(words) === true, `the failure shows: ${words}`)
			// a price filter needs the catalog's prices
			expect(root.querySelector('input[type="range"], [role="slider"]')).toBeNull()
			const retry = [...root.querySelectorAll<HTMLButtonElement>('[role="alert"] button')].find((b) => b.textContent === "Try again")
			expect(retry).toBeDefined()
			await userEvent.click(retry!)
			await until(() => root.querySelector('[role="alert"]') !== null, "it fails again, and says so again")
			await dispose()
		}
		await failure(StoreRoute.Home(), "Couldn’t load the shop.")
		await failure(StoreRoute.Product({ params: { handle: "everyday-crew-tee" }, search: {} }), "Couldn’t load this product.")
		await failure(StoreRoute.Cart(), "Couldn’t load your bag.")
		await failure(StoreRoute.Collection({ params: { id: "apparel" }, search: { sort: "featured", page: 1 } }), "Couldn’t load")
		await failure(StoreRoute.Orders({ search: { page: 1 } }), "Couldn’t load orders.")
	})

	it("opens an empty shop with a way in", async () => {
		const root = start(undefined, "empty")
		await until(() => text(root).includes("Nothing for sale yet"), "the empty state shows")
	})
})
