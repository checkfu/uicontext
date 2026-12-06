import { Schema } from "effect"
import type { AllowList, TaskTool } from "../../agent/AgentPage.ts"
import { CartEdit } from "./domain/Store.ts"

// What a browser agent may do in the shop. The page's three fixed tools (snapshot, query, act) reach
// every component listed in `allow`; the task tools below are named shortcuts for what people ask an
// agent most. Every action runs through the same `update` a click does, so the bag stays optimistic
// and a refund still asks before it goes.

export const tasks: ReadonlyArray<TaskTool> = [
	{
		name: "store_open_screen",
		title: "Open a screen",
		description: "Open home, bag, checkout, account, admin, orders, products, customers or discounts.",
		target: { id: "storefront", action: "RequestedOpenScreen" },
		input: Schema.Struct({ screen: Schema.Literals(["home", "bag", "checkout", "account", "admin", "orders", "products", "customers", "discounts"]) }),
	},
	{
		name: "store_open_product",
		title: "Open a product",
		description: "Open a product page by its handle, such as everyday-crew-tee or merino-crewneck.",
		target: { id: "storefront", action: "RequestedOpenProduct" },
		input: Schema.Struct({ handle: Schema.String }),
	},
	{
		name: "store_open_collection",
		title: "Open a collection",
		description: "Open a collection: all, new, apparel, bags, home, kitchen or sale.",
		target: { id: "storefront", action: "RequestedOpenCollection" },
		input: Schema.Struct({ id: Schema.String }),
	},
	{
		name: "store_edit_bag",
		title: "Change the bag",
		description: "Add a variant ({ _tag: Add, variant, quantity }), set its quantity ({ _tag: Set, variant, quantity }) or remove it ({ _tag: Remove, variant }). Variant ids come from a product page's snapshot.",
		target: { id: "storefront-bag", action: "RequestedCartEdit" },
		input: Schema.Struct({ edit: CartEdit, open: Schema.Boolean }),
	},
]

export const allow: AllowList = {
	actions: [
		"Storefront.*",
		"StoreShell.*",
		"ProductPage.*",
		"CollectionPage.*",
		"CartPage.*",
		"CheckoutPage.*",
		"AccountOrderPage.*",
		"AdminOrderPage.*",
		"OrdersPage.*",
		"ProductEditorPage.*",
		"DiscountsPage.*",
		"AppShell.*",
		"DataGrid.*",
	],
	tasks: tasks.map((task) => task.name),
}
