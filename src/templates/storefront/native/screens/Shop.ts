import { Pressable } from "@effect/ui-native/kit/Pressable"
import { VirtualList } from "@effect/ui-native/kit/VirtualList"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../../native/Button.ts"
import { CheckboxGroup } from "../../../../native/CheckboxGroup.ts"
import { Chip } from "../../../../native/Chip.ts"
import { Menu } from "../../../../native/Menu.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { Switch } from "../../../../native/Switch.ts"
import { TextField } from "../../../../native/TextField.ts"
import { only } from "../../../../Emit.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { layoutOf, layoutSource, pageWidth } from "../../../../native/Layout.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { applyFilters, boundsOf, filterCount, sorts } from "../../domain/Filters.ts"
import { Slider } from "../../../../native/Slider.ts"
import { bySize, count, inCollection, inStock, money, priceRange } from "../../domain/Shop.ts"
import type { Product } from "../../domain/Store.ts"
import { ListCatalog } from "../../queries/ListCatalog.ts"
import { ListCollections } from "../../queries/ListCollections.ts"
import { Sort, StoreRoute } from "../../routes.ts"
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
	TypedSearch: { q: Schema.String },
	PickedSort: { sort: Schema.String },
	OpenedFilters: { open: Schema.Boolean },
	ToggledSize: { size: Schema.String },
	PickedColors: { colors: Schema.Array(Schema.String) },
	ToggledStock: { stock: Schema.Boolean },
	MovedPrice: { range: Schema.Tuple([Schema.Number, Schema.Number]) },
	PressedClear: {},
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
	row: { flexDirection: "row", alignItems: "center", gap: t.space.lg, minHeight: ROW, paddingHorizontal: t.space.xl, paddingVertical: t.space.md, backgroundColor: t.color.panel },
	rowPressed: { backgroundColor: t.color.hover },
	text: { flex: 1, minWidth: 0, gap: t.space.xxs },
	title: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	meta: { ...t.type.meta, color: t.color.muted },
	soldOut: { ...t.type.meta, color: t.color.danger },
	grid: { flexDirection: "row", flexWrap: "wrap", gap: t.space.lg, paddingHorizontal: t.space.xl },
	card: { gap: t.space.xs, borderRadius: t.corner.card, paddingBottom: t.space.sm },
	cardPressed: { opacity: 0.7 },
	tools: { gap: t.space.sm, paddingHorizontal: t.space.xl, paddingTop: t.space.md },
	toolsWide: { flexDirection: "row", alignItems: "flex-end", gap: t.space.lg, paddingHorizontal: t.space.xl, paddingTop: t.space.md },
	grow: { flex: 1 },
	stretch: { alignSelf: "stretch" },
	buttons: { flexDirection: "row", alignItems: "center", gap: t.space.sm, marginHorizontal: -t.space.sm },
	form: { gap: t.space.xl },
	group: { gap: t.space.sm },
	legend: { ...t.type.meta, color: t.color.fg, fontWeight: t.weight.semibold },
	sizes: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
} as const))

const ShopModel = Schema.Struct({
	q: Schema.String,
	sort: Sort,
	sizes: Schema.Array(Schema.String),
	colors: Schema.Array(Schema.String),
	stock: Schema.Boolean,
	filtering: Schema.Boolean,
	/** whole dollars; null for no bound */
	min: Schema.NullOr(Schema.Number),
	max: Schema.NullOr(Schema.Number),
})
const cleared = { q: "", sizes: [], colors: [], stock: false, min: null, max: null }

export const collectionRoute = (id: string): StoreRoute =>
	id === "all" ? StoreRoute.Home() : StoreRoute.Collection({ params: { id }, search: { sort: "featured", page: 1 } })

export const Shop = Native.component({
	name: "Shop",
	props: Schema.Struct({ collection: Schema.String, now: Schema.String, page: Schema.optional(PageProp) }),
	model: ShopModel,
	message: ShopMessage,
	reads: { theme: themeSource, layout: layoutSource },
	queries: {
		catalog: { query: ListCatalog, args: () => ({}) },
		collections: { query: ListCollections, args: () => ({}) },
	},
}).make({
	init: () => ({ q: "", sort: "featured" as const, sizes: [], colors: [], stock: false, filtering: false, min: null, max: null }),
	update: {
		PressedRetry: ($) => $.run(ReloadStore.make()),
		// the chips swap the list in place, so Back leaves the shop rather than walking its collections;
		// a size or a color one collection has may not be in the next, so the filters start over
		PickedCollection: ($, { id }) => $.evolve(cleared).run(Router.replace(StoreRoute, collectionRoute(id)).pipe(Command.asNoop)),
		TypedSearch: ($, { q }) => $.evolve({ q }),
		PickedSort: ($, { sort }) => $.evolve({ sort: Schema.is(Sort)(sort) ? sort : "featured" }),
		OpenedFilters: ($, { open }) => $.evolve({ filtering: open }),
		ToggledSize: ($, { size }) => $.evolve({ sizes: (on) => (on.includes(size) ? on.filter((x) => x !== size) : [...on, size]) }),
		PickedColors: ($, { colors }) => $.evolve({ colors }),
		ToggledStock: ($, { stock }) => $.evolve({ stock }),
		// a thumb at its end is no bound, so new products past it still show
		MovedPrice: ($, { range }) => {
			const base = inCollection(AsyncResult.getOrElse($.queries.catalog, () => []), AsyncResult.getOrElse($.queries.collections, () => []).find((c) => c.id === $.props.collection), $.props.collection, $.props.now)
			const [lo, hi] = boundsOf(base)
			return $.evolve({ min: range[0] <= lo ? null : range[0], max: range[1] >= hi ? null : range[1] })
		},
		PressedClear: ($) => $.evolve(cleared),
		PressedProduct: ($, { handle }) => $.run(Router.push(StoreRoute, StoreRoute.Product({ params: { handle }, search: {} })).pipe(Command.asNoop)),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const collections = AsyncResult.getOrElse(h.queries.collections, () => [])
		const collection = collections.find((c) => c.id === h.props.collection)
		const loading = !AsyncResult.isSuccess(h.queries.catalog)
		const base = inCollection(AsyncResult.getOrElse(h.queries.catalog, () => []), collection, h.props.collection, h.props.now)
		const filters = { sizes: model.sizes, colors: model.colors, min: model.min, max: model.max, stock: model.stock, q: model.q }
		const [lo, hi] = boundsOf(base)
		const products = applyFilters(base, filters, model.sort)
		const on = filterCount(filters)
		const sizes = [...new Set(base.flatMap((p) => p.sizes))].filter((x) => x !== "One size").sort(bySize)
		const colors = [...new Set(base.flatMap((p) => p.colors))].sort()

		const row = (product: Product, last: boolean) => {
			const price = priceRange(product)
			const stocked = inStock(product)
			const first = product.colors[0] ?? null
			const said = [product.title, `${price.max > price.min ? "from " : ""}${money(price.min)}`, stocked ? undefined : "Sold out"].filter(Boolean).join(", ")
			return Pressable(h, { onPress: ShopMessage.PressedProduct({ handle: product.handle }), props: { ...pressFeedback(s.rowPressed) } })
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
					!last && RowSeparator(h, { inset: theme.space.xl + 56 + theme.space.lg }),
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
			return Pressable(h, { onPress: ShopMessage.PressedProduct({ handle: product.handle }), props: { ...pressFeedback(s.cardPressed) } })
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

		const titled = h.props.page
		// the title, the collections and the search head the list and scroll away with it
		const header = h.view.key("header").children(
			LargeTitle(h, titled),
			collections.length > 0 &&
				h.scroll
					.horizontal()
					.style(s.chips)
					.contentContainerStyle(s.chipsContent)
					.prop("showsHorizontalScrollIndicator", false)
					.prop("role", "group")
					.prop("accessibilityLabel", "Collections")
					.children(collections.map((c) => h.view.key(c.id).children(Chip(h, { label: c.title, selected: c.id === h.props.collection, onPress: ShopMessage.PickedCollection({ id: c.id }), testID: `collection-${c.id}` })))),
			!loading && base.length > 0 && h.view.style(wide ? s.toolsWide : s.tools).children(
				h.view.style(wide ? s.grow : s.stretch).children(TextField(h, { key: "search", label: collection === undefined ? "Search the shop" : `Search ${collection.title}`, size: "sm", value: model.q, placeholder: "Name, kind or color", onChange: (q) => ShopMessage.TypedSearch({ q }), returnKey: "search", autoCapitalize: "none", testID: "shop-search" })),
				h.view.style(s.buttons).children(
					Menu(h, {
						key: "sort",
						props: {
							label: `Sort: ${sorts.find((x) => x.value === model.sort)?.label ?? "Featured"}`,
							size: "sm",
							emphasis: "ghost",
							icon: "chevron",
							entries: [{ _tag: "Radio", group: "sort", label: "Sort by", value: model.sort, options: sorts.map((x) => ({ value: x.value, label: x.label })) }],
						},
						onEmit: only({ RequestedPickRadio: ({ value }) => ShopMessage.PickedSort({ sort: value }) }),
					}),
					Button(h, { label: on === 0 ? "Filters" : `Filters (${on})`, size: "sm", emphasis: "ghost", onPress: ShopMessage.OpenedFilters({ open: true }), testID: "shop-filters" }),
				),
			),
		)
		// what shows under the header when there are no products: loading, or nothing matches
		const none = loading
			? QueryView(h, h.queries.catalog, { label: "Loading products", fill: true, retry: ShopMessage.PressedRetry(), ready: () => null })
			: base.length === 0
				? EmptyState(h, { title: "Nothing here yet", hint: "Products in this collection show here." })
				: products.length === 0
					? EmptyState(h, { title: "No products match", hint: "Try other words, or fewer filters.", actions: Button(h, { label: "Clear filters", onPress: ShopMessage.PressedClear(), testID: "shop-clear" }) })
					: null
		const narrowed = on > 0 || model.q.trim() !== ""
		const blurb = loading || products.length === 0 ? null : narrowed
			? h.text.key("blurb").style(s.blurb).prop("role", "status").children(`${count(products.length, "product")} of ${base.length}.`)
			: collection === undefined ? null : h.text.key("blurb").style(s.blurb).children(`${collection.blurb} ${count(products.length, "product")}.`)
		const shown = loading ? [] : products
		const scroll = h.scroll.style(s.list).contentContainerStyle(s.content).keyboardShouldPersistTaps("handled").prop("accessibilityLabel", collection?.title ?? "Products").pipe(pageScroll(h, titled))
		// one list whether or not anything matches, so the search keeps its focus as the products change
		const list = () => wide
			? scroll.children(header, none, blurb, shown.length > 0 && h.view.key("grid").style(s.grid).children(...shown.map(card)))
			: VirtualList(h, {
				props: { keys: shown.map((p) => p.id), itemSize: ROW },
				view: (v) => v.list(scroll).children(header, none, blurb, ...v.items.map((index) => v.item({ element: row(shown[index]!, index === shown.length - 1), index }))),
			})

		return h.view.style(s.screen).children(
			list(),
			h.view.children(Sheet(h, {
				key: "filters",
				open: model.filtering,
				title: "Filters",
				onOpenChange: (open) => ShopMessage.OpenedFilters({ open }),
				children: h.view.style(s.form).children(
					hi > lo && Slider(h, {
						key: "price", label: "Price", value: [model.min ?? lo, model.max ?? hi] as const, min: lo, max: hi, step: 1,
						format: (n) => `$${n}`, onMove: (range) => ShopMessage.MovedPrice({ range: [range[0], range[1]] }), testID: "filter-price",
					}),
					Switch(h, { key: "stock", label: "In stock only", checked: model.stock, onToggle: (stock) => ShopMessage.ToggledStock({ stock }), testID: "filter-stock" }),
					sizes.length > 0 && h.view.style(s.group).prop("role", "group").prop("accessibilityLabel", "Size").children(
						h.text.style(s.legend).children("Size"),
						h.view.style(s.sizes).children(sizes.map((x) => h.view.key(x).children(Chip(h, { label: x, selected: model.sizes.includes(x), onPress: ShopMessage.ToggledSize({ size: x }), testID: `filter-size-${x}` })))),
					),
					colors.length > 1 && CheckboxGroup(h, { key: "colors", legend: "Color", options: colors.map((c) => ({ value: c, label: c })), value: model.colors, onChange: (picked) => ShopMessage.PickedColors({ colors: picked }) }),
				),
				footer: [
					Button(h, { label: "Clear", emphasis: "ghost", disabled: on === 0, onPress: ShopMessage.PressedClear() }).key("clear"),
					Button(h, { label: products.length === 0 ? "No products match" : `Show ${count(products.length, "product")}`, tone: "accent", onPress: ShopMessage.OpenedFilters({ open: false }), testID: "filters-show" }).key("show"),
				],
			})),
		)
	},
})
