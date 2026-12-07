import type { Html } from "effect/ui/html"
import { ProductCard } from "../../../../src/ProductCard.ts"

export const Card = <M>(h: Html.H<M>, add: M) =>
	ProductCard(h, {
		title: "Storm Shell Jacket",
		href: "/products/storm-shell",
		image: h.img.attrs({ src: "/jacket.jpg", alt: "", loading: "lazy" }),
		price: 148,
		compareAt: 198,
		rating: { value: 4.6, count: 1284 },
		onAdd: add,
	})
