import { Pressable } from "@effect/ui-native/kit/Pressable"
import { VirtualList } from "@effect/ui-native/kit/VirtualList"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Chip } from "../../../../native/Chip.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { layoutOf, layoutSource, pageWidth } from "../../../../native/Layout.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { count, inCollection, inStock, money, priceRange } from "../../domain/Shop.ts"
import type { Product } from "../../domain/Store.ts"
import { ListCatalog } from "../../queries/ListCatalog.ts"
import { ListCollections } from "../../queries/ListCollections.ts"
import { StoreRoute } from "../../routes.ts"
import { ReloadStore } from "../../queries/ReloadStore.ts"
import { Price, Tile } from "./Bits.ts"

// The shop on a phone: the collections as chips along the top, and the chosen one's products below,
// in stock first, then the most reviewed. A row opens its product over the list. Past fifty
// products the list only draws the rows near the screen. A tablet shows them as a grid of cards,
// as the browser does.

const ShopMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PickedCollection: { id: Schema.String },
	PressedProduct: { handle: Schema.String },
})

const ROW = 80
/** A grid card's narrowest width, in points. */
const CARD = 200

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	chips: { flexGrow: 0, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	chipsContent: { flexDirection: "row", gap: t.space.sm, paddingHorizontal: t.space.xl, paddingVertical: t.space.md },
	list: { flex: 1 },
	content: { paddingBottom: t.space.xxl },
	blurb: { ...t.type.meta, color: t.color.muted, paddingHorizontal: t.space.xl, paddingTop: t.space.lg, paddingBottom: t.space.sm },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.lg, minHeight: ROW, paddingHorizontal: t.space.xl, paddingVertical: t.space.md, backgroundColor: t.color.panel, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	rowPressed: { backgroundColor: t.color.hover },
	text: { flex: 1, minWidth: 0, gap: t.space.xxs },
	title: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	meta: { ...t.type.meta, color: t.color.muted },
	soldOut: { ...t.type.meta, color: t.color.danger },
	grid: { flexDirection: "row", flexWrap: "wrap", gap: t.space.lg, paddingHorizontal: t.space.xl },
	card: { gap: t.space.xs, borderRadius: t.corner.card, paddingBottom: t.space.sm },
	cardPressed: { opacity: 0.7 },
} as const))

/** In stock first, then the most reviewed: the browser's Featured. */
const featured = (products: ReadonlyArray<Product>) => [...products].sort((a, b) => Number(inStock(b)) - Number(inStock(a)) || b.reviews - a.reviews)

export const collectionRoute = (id: string): StoreRoute =>
	id === "all" ? StoreRoute.Home() : StoreRoute.Collection({ params: { id }, search: { sort: "featured", page: 1 } })

export const Shop = Native.component({
	name: "Shop",
	props: Schema.Struct({ collection: Schema.String, now: Schema.String }),
	model: Schema.Struct({}),
	message: ShopMessage,
	reads: { theme: themeSource, layout: layoutSource },
	queries: {
		catalog: { query: ListCatalog, args: () => ({}) },
		collections: { query: ListCollections, args: () => ({}) },
	},
}).make({
	init: () => ({}),
	update: {
		PressedRetry: ($) => $.run(ReloadStore.make()),
		// the chips swap the list in place, so Back leaves the shop rather than walking its collections
		PickedCollection: ($, { id }) => $.run(Router.replace(StoreRoute, collectionRoute(id)).pipe(Command.asNoop)),
		PressedProduct: ($, { handle }) => $.run(Router.push(StoreRoute, StoreRoute.Product({ params: { handle }, search: {} })).pipe(Command.asNoop)),
	},
	view: (h) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const collections = AsyncResult.getOrElse(h.queries.collections, () => [])
		const collection = collections.find((c) => c.id === h.props.collection)
		const loading = !AsyncResult.isSuccess(h.queries.catalog)
		const products = featured(inCollection(AsyncResult.getOrElse(h.queries.catalog, () => []), collection, h.props.collection, h.props.now))

		const row = (product: Product) => {
			const price = priceRange(product)
			const stocked = inStock(product)
			const first = product.colors[0] ?? null
			const said = [product.title, `${price.max > price.min ? "from " : ""}${money(price.min)}`, stocked ? undefined : "Sold out"].filter(Boolean).join(", ")
			return Pressable(h, { onPress: ShopMessage.PressedProduct({ handle: product.handle }), props: { pressedStyle: s.rowPressed } })
				.key(product.id)
				.style(s.row)
				.prop("role", "button")
				.prop("accessibilityLabel", said)
				.prop("testID", `product-row-${product.handle}`)
				.children(
					Tile(h, theme, { kind: product.kind, color: first }, 56),
					h.view.style(s.text).children(
						h.text.style(s.title).prop("numberOfLines", 2).children(product.title),
						Price(h, theme, price),
						h.text.style(stocked ? s.meta : s.soldOut).children(stocked ? (product.reviews === 0 ? "No reviews yet" : `${product.rating.toFixed(1)} ★ · ${count(product.reviews, "review")}`) : "Sold out"),
					),
				)
		}

		// a tablet: as many columns of at least CARD points as the page holds, each the same width; on
		// a short screen (a phone held sideways) narrower, so a card's square fits the height
		const layout = layoutOf(h)
		const wide = layout.size !== "compact"
		const page = pageWidth(layout, theme.density.sidebar) - theme.space.xl * 2
		const narrowest = Math.min(CARD, layout.height * 0.4)
		const columns = Math.max(2, Math.floor((page + theme.space.lg) / (narrowest + theme.space.lg)))
		const cardWidth = (page - theme.space.lg * (columns - 1)) / columns

		const card = (product: Product) => {
			const price = priceRange(product)
			const stocked = inStock(product)
			const said = [product.title, `${price.max > price.min ? "from " : ""}${money(price.min)}`, stocked ? undefined : "Sold out"].filter(Boolean).join(", ")
			return Pressable(h, { onPress: ShopMessage.PressedProduct({ handle: product.handle }), props: { pressedStyle: s.cardPressed } })
				.key(product.id)
				.style({ ...s.card, width: cardWidth })
				.prop("role", "button")
				.prop("accessibilityLabel", said)
				.prop("testID", `product-row-${product.handle}`)
				.children(
					Tile(h, theme, { kind: product.kind, color: product.colors[0] ?? null }, "fill"),
					h.text.style(s.title).prop("numberOfLines", 2).children(product.title),
					Price(h, theme, price),
					!stocked && h.text.style(s.soldOut).children("Sold out"),
				)
		}

		const list = () => {
			if (loading) return h.view.style({ flex: 1 }).children(QueryView(h, h.queries.catalog, { label: "Loading products", fill: true, retry: ShopMessage.PressedRetry(), ready: () => null }))
			if (products.length === 0) return EmptyState(h, { title: "Nothing here yet", hint: "Products in this collection show here." })
			const blurb = collection === undefined ? null : h.text.key("blurb").style(s.blurb).children(`${collection.blurb} ${count(products.length, "product")}.`)
			if (wide) return h.scroll.style(s.list).contentContainerStyle(s.content).prop("accessibilityLabel", collection?.title ?? "Products").children(blurb, h.view.key("grid").style(s.grid).children(...products.map(card)))
			if (products.length <= 50) return h.scroll.style(s.list).contentContainerStyle(s.content).prop("accessibilityLabel", collection?.title ?? "Products").children(blurb, ...products.map(row))
			return VirtualList(h, {
				props: { keys: products.map((p) => p.id), itemSize: ROW },
				view: (v) =>
					v.list(h.scroll.style(s.list).contentContainerStyle(s.content).prop("accessibilityLabel", collection?.title ?? "Products"))
						.children(blurb, ...v.items.map((index) => v.item({ element: row(products[index]!), index }))),
			})
		}

		return h.view.style(s.screen).children(
			collections.length > 0 &&
				h.scroll
					.horizontal()
					.style(s.chips)
					.contentContainerStyle(s.chipsContent)
					.prop("showsHorizontalScrollIndicator", false)
					.prop("role", "group")
					.prop("accessibilityLabel", "Collections")
					.children(collections.map((c) => h.view.key(c.id).children(Chip(h, { label: c.title, selected: c.id === h.props.collection, onPress: ShopMessage.PickedCollection({ id: c.id }), testID: `collection-${c.id}` })))),
			list(),
		)
	},
})
