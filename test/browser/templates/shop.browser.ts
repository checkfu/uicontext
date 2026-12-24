import { Layer } from "effect"
import { afterEach, describe, expect, it } from "vitest"
import { userEvent } from "vitest/browser"
import { SampleLatency, SampleOutage } from "../../../src/templates/shared/sample.ts"
import { ShopTemplate } from "../../../src/templates/shop/App.ts"
import { ShopRoute } from "../../../src/templates/shop/routes.ts"
import { find, mount, until } from "../harness.ts"

// The shop as a whole app on its in-memory Router: a search becomes a product, a basket and an order,
// and a phone-wide shop holds up on its worst data.

let dispose = async () => {}
afterEach(() => dispose())

const start = (options: { readonly route?: ShopRoute; readonly fixture?: "worst" | "empty"; readonly width?: number; readonly outage?: boolean; readonly latency?: number } = {}) => {
	const { route, fixture, width = 1280, outage = false, latency = 0 } = options
	const mounted = mount(ShopTemplate, { ...(route === undefined ? {} : { route }), ...(fixture === undefined ? {} : { fixture }) }, {
		width, height: 844, layer: Layer.mergeAll(Layer.succeed(SampleLatency, latency), Layer.succeed(SampleOutage, outage)),
	})
	dispose = mounted.dispose
	return mounted.root
}
const text = (root: ParentNode) => root.textContent ?? ""
const named = (root: ParentNode, words: string) => {
	const found = [...root.querySelectorAll<HTMLElement>("a, button")].find((e) => text(e).includes(words))
	if (found === undefined) throw new Error(`Nothing to press says “${words}”.`)
	return found
}
const press = async (root: ParentNode, words: string) => {
	await until(() => [...root.querySelectorAll("a, button")].some((e) => text(e).includes(words)), `“${words}” shows`)
	await userEvent.click(named(root, words))
}
const cards = (root: ParentNode) => root.querySelectorAll("#shop-products li").length

describe("shop template", () => {
	it("goes from a search to a product, a basket and an order", async () => {
		const root = start()
		await until(() => cards(root) === 12, "the first page shows")
		await press(root, "Show more products")
		await until(() => cards(root) === 24, "the second page joins it")

		await userEvent.type(await find<HTMLInputElement>(root, "#shop-search"), "blanket")
		await until(() => cards(root) === 3, "three blankets match")
		expect(root.querySelector<HTMLInputElement>("#shop-search")?.value).toBe("blanket")
		await press(root, "Harbor blanket")

		await until(() => text(root).includes("Color: "), "the product opens")
		await userEvent.click(await find(root, 'label[title="Sand"]'))
		await until(() => text(root).includes("Color: Sand"), "the color is picked")
		await press(root, "Add to basket")
		await until(() => text(root).includes("1 in your basket"), "it's in the basket")

		await press(root, "View basket")
		await userEvent.click(await find(root, 'button[aria-label="Increase Quantity"]'))
		await until(() => text(root).includes("2 items") && text(root).includes("$192.00"), "the totals follow")
		await press(root, "Check out")

		await press(root, "Place order")
		await until(() => root.querySelector('[role="alert"]')?.textContent?.includes("Fix 6 fields to continue") === true, "the form says what's missing")
		const fill = async (id: string, value: string) => userEvent.type(await find<HTMLInputElement>(root, `#checkout-${id}`), value)
		await fill("name", "Ines Roth")
		await fill("email", "ines@example.com")
		await fill("line1", "4 Mill Lane")
		await fill("city", "Cork")
		await fill("postcode", "T12 X70A")
		await userEvent.selectOptions(await find(root, "#checkout-country"), "Ireland")
		await press(root, "Place order")

		await until(() => text(root).includes("Your order is in"), "the confirmation opens")
		expect(text(root)).toContain("Q-10482")
		expect(text(root)).toContain("no payment was taken")
		expect(text(root)).toContain("4 Mill Lane, Cork, T12 X70A, Ireland")
		expect(text(named(root, "Basket"))).toBe("Basket")
	})

	it("puts the basket back and says why when the shop refuses", async () => {
		const root = start({ route: ShopRoute.Product({ params: { id: "kestrel-mug" }, search: { color: "slate" } }), latency: 300 })
		await userEvent.click(await find(root, 'button[aria-label="Increase Quantity"]'))
		await press(root, "Add to basket")
		await until(() => text(named(root, "Basket")).includes("2 items"), "it shows at once")
		await until(() => root.querySelector('[role="alert"]')?.textContent === "Only 1 left of Kestrel mug in Slate. It isn’t in your basket.", "the reason shows")
		await until(() => text(named(root, "Basket")) === "Basket", "the basket is as it was")
		await press(root, "Dismiss")
		await until(() => root.querySelector('[role="alert"]') === null, "the reason goes")
	})

	it("comes back to the place in the list it left", async () => {
		const root = start()
		await press(root, "Show more products")
		await until(() => cards(root) === 24, "two pages show")
		const scroller = () => root.querySelector<HTMLElement>("main > div > div") ?? root
		scroller().scrollTop = 700
		await until(() => scroller().scrollTop === 700, "it scrolls")
		await new Promise((resolve) => setTimeout(resolve, 50))
		// a test's own click would scroll the card into view first
		named(root, "Station clock").click()
		await until(() => text(root).includes("Color: "), "the product opens")
		await press(root, "Everything")
		await until(() => cards(root) === 24, "both pages are still there")
		expect(scroller().scrollTop).toBe(700)
	})

	it("says so when nothing matches, the shelves are empty or the shop can't be reached", async () => {
		const none = start({ route: ShopRoute.Catalog({ search: { q: "zeppelin" } }) })
		await until(() => text(none).includes("Nothing matches “zeppelin”"), "no results")
		await press(none, "Show everything")
		await until(() => cards(none) === 12, "everything shows again")
		expect(none.querySelector<HTMLInputElement>("#shop-search")?.value).toBe("")
		await dispose()
		const empty = start({ fixture: "empty" })
		await until(() => text(empty).includes("The shelves are empty"), "an empty shop")
		await dispose()
		const down = start({ outage: true })
		await until(() => down.querySelector('[role="alert"]')?.textContent?.includes("Couldn’t load the shop.") === true, "the failure shows")
	})
})
