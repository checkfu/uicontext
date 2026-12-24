import { Schema } from "effect"
import { allowList, type TaskTool } from "../../agent/AgentPage.ts"

// What a browser agent may do in the shop. The page's three fixed tools (snapshot, query, act) reach
// every component listed in `allow`; the task tools below are named shortcuts for the things people
// ask for most. Every action runs through the same `update` a click does. No action places an order:
// the person does that.

export const tasks: ReadonlyArray<TaskTool> = [
	{
		name: "shop_search",
		title: "Search the shop",
		description: "Show the products that match some words, in a category (kitchen, desk, home or bags) and sort (featured, newest, price-low, price-high or name) if given.",
		target: { id: "shop", action: "RequestedSearch" },
		input: Schema.Struct({
			query: Schema.String,
			category: Schema.optional(Schema.Literals(["kitchen", "desk", "home", "bags"])),
			sort: Schema.optional(Schema.Literals(["featured", "newest", "price-low", "price-high", "name"])),
		}),
	},
	{
		name: "shop_open_product",
		title: "Open a product",
		description: "Open a product's page by its id, such as kestrel-mug.",
		target: { id: "shop", action: "RequestedOpenProduct" },
		input: Schema.Struct({ id: Schema.String }),
	},
]

export const allow = allowList({ actions: ["Shop.*", "ProductPage.*"], tasks: tasks.map((task) => task.name) })
