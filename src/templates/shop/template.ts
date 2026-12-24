import type { TemplateManifest } from "../../../scripts/starters.ts"

export const template = {
	slug: "shop",
	order: 78,
	title: "Shop",
	description: "A small store, from search to order. Filters live in the URL, results load a page at a time, and the basket updates as you press.",
	dir: "shop",
	entry: "ShopTemplate",
	screens: [
		{ path: "/", title: "Catalog", description: "Search, categories and sorting that live in the URL, over results that load a page at a time." },
		{ path: "/products/:id", title: "Product", description: "Colors and sizes with what’s left of each, a quantity, and Add to basket." },
		{ path: "/basket", title: "Basket", description: "Change or remove lines and the totals follow at once. If the shop refuses, the basket goes back and says why." },
		{ path: "/checkout", title: "Checkout", description: "An address form that checks itself, delivery options and the total. It takes no payment and has no card fields." },
		{ path: "/orders/:id", title: "Order", description: "The confirmation: the number, where it’s going and what’s in it." },
	],
	backend: { file: "services/Shop.ts", service: "Shop", sample: "services/seed.ts" },
	remove: ["services/seed.ts, and Shop.sample in services/Shop.ts", "The lines in pages/CheckoutPage.ts and pages/OrderPage.ts that say this is a sample, once you take payment", "The drawings in components/ProductArt.ts, once you have photographs"],
	preview: { fixtures: ["worst", "empty"] },
} as const satisfies TemplateManifest
