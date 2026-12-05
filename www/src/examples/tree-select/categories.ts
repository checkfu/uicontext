import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { TreeSelect } from "../../../../src/TreeSelect.ts"
import { sx } from "../../../../src/Sx.ts"

const styles = stylex.create({ wrap: { inlineSize: "min(100%, 24rem)" } })

// a product's category: only the last level can be picked; the others open
export const ProductCategory = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.wrap)).children(
		TreeSelect(h, {
			key: "category",
			props: {
				id: "category",
				label: "Category",
				leavesOnly: true,
				value: [],
				placeholder: "Choose a category",
				nodes: [
					{ id: "apparel", label: "Apparel", parent: null },
					{ id: "tops", label: "Tops", parent: "apparel" },
					{ id: "tees", label: "T-shirts", parent: "tops" },
					{ id: "sweats", label: "Sweatshirts", parent: "tops" },
					{ id: "bottoms", label: "Bottoms", parent: "apparel" },
					{ id: "trousers", label: "Trousers", parent: "bottoms" },
					{ id: "shorts", label: "Shorts", parent: "bottoms" },
					{ id: "home", label: "Home", parent: null },
					{ id: "kitchen", label: "Kitchen", parent: "home" },
					{ id: "mugs", label: "Mugs", parent: "kitchen" },
					{ id: "linen", label: "Table linen", parent: "kitchen" },
					{ id: "prints", label: "Prints and posters", parent: "home" },
				],
			},
			onEmit: { RequestedChange: () => undefined },
		}),
	)

export const example = { title: "Only the last level", description: "leavesOnly: a product goes in T-shirts, not in Apparel. Pressing a branch opens it instead of picking it.", order: 1 }
