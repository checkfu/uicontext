import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../../Button.ts"
import { Checkbox } from "../../../../Checkbox.ts"
import { Select } from "../../../../FormControls.ts"
import { LoadMore, QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { Progress } from "../../../../Progress.ts"
import { Sheet } from "../../../../Sheet.ts"
import { Slider } from "../../../../Slider.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, density, font, motion, space, stroke } from "../../../../tokens.stylex.ts"
import { Dot } from "../../components/Bits.ts"
import { GridItem, GridSkeleton, ProductGrid } from "../../components/Grid.ts"
import { ProductCard } from "../../components/ProductCard.ts"
import { QuickView } from "../../components/QuickView.ts"
import { bySize, count, inStock, isOnSale, offered, priceRange } from "../../domain/Shop.ts"
import { CartEdit, type Collection, type Product } from "../../domain/Store.ts"
import { ListCatalog } from "../../queries/ListCatalog.ts"
import { ListCollections } from "../../queries/ListCollections.ts"
import { ReloadStore } from "../../queries/ReloadStore.ts"
import { type CollectionRoute, collectionHref, Sort, StoreRoute } from "../../routes.ts"
import { StoreLive } from "../../services/Store.ts"
import { ShopPageEvents } from "../HomePage.ts"
import { iconStroke } from "../../../../IconStroke.ts"
import { localeSource } from "../../../../Locale.ts"

// `/collections/:id`: a collection's products in a grid, narrowed by price, size, color and what's
// in stock, and sorted. Every choice lives in the URL, so a filtered list is a link, Back undoes a
// filter, and the server renders it as shared. On a wide frame the filters sit beside the grid; on
// a phone they open in a sheet that says how many products will show. Twelve show at a time, with
// Load more below.

export const PAGE_SIZE = 12

const sorts: ReadonlyArray<{ readonly value: Sort; readonly label: string }> = [
	{ value: "featured", label: "Featured" },
	{ value: "newest", label: "Newest" },
	{ value: "price-asc", label: "Price, low to high" },
	{ value: "price-desc", label: "Price, high to low" },
	{ value: "rating", label: "Top rated" },
]

/** The products of a collection, before any filter. */
export const inCollection = (products: ReadonlyArray<Product>, collection: Collection | undefined, id: string, now: string) => {
	if (id === "sale") return products.filter(isOnSale)
	if (id === "new") return products.filter((p) => Date.parse(now) - Date.parse(p.createdAt) <= 45 * 86_400_000)
	if (collection === undefined || collection.kinds.length === 0) return products
	return products.filter((p) => collection.kinds.includes(p.kind))
}

const split = (value: string | undefined) => (value === undefined || value === "" ? [] : value.split(","))

export interface Filters {
	readonly sizes: ReadonlyArray<string>
	readonly colors: ReadonlyArray<string>
	readonly min: number | null
	readonly max: number | null
	readonly stock: boolean
	readonly q: string
}

export const filtersOf = (search: CollectionRoute["search"]): Filters => ({
	sizes: split(search.size), colors: split(search.color), min: search.min ?? null, max: search.max ?? null, stock: search.stock === "1", q: search.q?.trim() ?? "",
})

/** The products that pass every filter, in the chosen order. */
export const applyFilters = (products: ReadonlyArray<Product>, f: Filters, sort: Sort) => {
	const words = f.q.toLowerCase().split(/\s+/u).filter(Boolean)
	const passed = products.filter((p) => {
		const variants = offered(p).filter((v) =>
			(f.sizes.length === 0 || (v.size !== null && f.sizes.includes(v.size))) &&
			(f.colors.length === 0 || (v.color !== null && f.colors.includes(v.color))) &&
			(f.min === null || v.price >= f.min * 100) && (f.max === null || v.price <= f.max * 100) &&
			(!f.stock || v.stock > 0))
		if (variants.length === 0) return false
		const text = `${p.title} ${p.kind} ${p.colors.join(" ")} ${p.tags.join(" ")}`.toLowerCase()
		return words.every((w) => text.includes(w))
	})
	const price = (p: Product) => priceRange(p).min
	const sorted = [...passed]
	switch (sort) {
		case "newest": sorted.sort((a, b) => b.createdAt.localeCompare(a.createdAt)); break
		case "price-asc": sorted.sort((a, b) => price(a) - price(b)); break
		case "price-desc": sorted.sort((a, b) => price(b) - price(a)); break
		case "rating": sorted.sort((a, b) => b.rating - a.rating || b.reviews - a.reviews); break
		// featured: what's in stock first, then the most reviewed
		case "featured": sorted.sort((a, b) => Number(inStock(b)) - Number(inStock(a)) || b.reviews - a.reviews)
	}
	return sorted
}

/** Whole-dollar bounds for the price slider. */
const boundsOf = (products: ReadonlyArray<Product>): readonly [number, number] => {
	const prices = products.flatMap((p) => offered(p).map((v) => v.price))
	if (prices.length === 0) return [0, 100]
	return [Math.floor(Math.min(...prices) / 100), Math.ceil(Math.max(...prices) / 100)]
}

export const CollectionPageMessage = UiSchema.TaggedEnum({
	ToggledSize: { size: Schema.String },
	ToggledColor: { color: Schema.String },
	ToggledStock: { checked: Schema.Boolean },
	MovedPrice: { range: Schema.Tuple([Schema.Number, Schema.Number]) },
	CommittedPrice: { range: Schema.Tuple([Schema.Number, Schema.Number]) },
	PickedSort: { sort: Schema.String },
	ClickedLoadMore: {},
	ClickedClearFilters: {},
	ClickedRemoveFilter: { kind: Schema.Literals(["size", "color", "price", "stock", "q"]), value: Schema.String },
	ClickedFilters: {},
	RequestedCloseFilters: {},
	ClickedQuickView: { product: Schema.String },
	RequestedCloseQuickView: {},
	RequestedCartEditQuickView: { edit: CartEdit, open: Schema.Boolean },
	ClickedRetry: {},
})

const wide = "@container (min-width: 900px)"
const styles = stylex.create({
	page: { containerType: "inline-size", inlineSize: "100%", maxInlineSize: 1360, marginInline: "auto", boxSizing: "border-box", paddingInline: { default: space.lg, "@container (min-width: 600px)": 40 } },
	head: { display: "grid", gap: space.sm, paddingBlock: { default: space.xxl, [wide]: 40 } },
	title: { margin: 0, fontSize: { default: 28, [wide]: 36 }, letterSpacing: "-0.03em", fontWeight: 650, lineHeight: 1.1, overflowWrap: "anywhere" },
	blurb: { margin: 0, color: color.muted, fontSize: font.base, maxInlineSize: "60ch" },
	layout: { display: "grid", gridTemplateColumns: { default: "minmax(0, 1fr)", [wide]: "220px minmax(0, 1fr)" }, gap: 40, alignItems: "start" },
	side: { display: { default: "none", [wide]: "grid" }, gap: space.xxl, position: "sticky", insetBlockStart: 84 },
	toolbar: {
		display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md, flexWrap: "wrap", paddingBlockEnd: space.lg, marginBlockEnd: space.xl,
		borderBlockEndWidth: stroke.hairline, borderBlockEndStyle: "solid", borderBlockEndColor: color.line,
	},
	count: { color: color.muted, fontSize: font.sm, fontVariantNumeric: "tabular-nums" },
	tools: { display: "flex", alignItems: "center", gap: space.sm, marginInlineStart: "auto" },
	filtersButton: { display: { default: "inline-flex", [wide]: "none" } },
	sort: { inlineSize: "auto", minInlineSize: "11rem", blockSize: 36 },
	chips: { display: "flex", flexWrap: "wrap", gap: space.sm, marginBlockEnd: space.xl },
	chip: {
		display: "inline-flex", alignItems: "center", gap: space.sm, blockSize: density.control, paddingInlineStart: space.lg, paddingInlineEnd: space.md,
		borderRadius: corner.pill, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.lineStrong, color: color.fg,
		fontFamily: "inherit", fontSize: font.sm, cursor: "pointer",
		transitionProperty: "background-color, transform", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut,
		backgroundColor: { default: color.panel, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } }, transform: { default: null, ":active": `scale(${motion.press})` },
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` }, outlineOffset: 2,
	},
	clear: { borderWidth: 0, backgroundColor: "transparent", color: color.fg, fontFamily: "inherit", fontSize: font.sm, textDecorationLine: "underline", textUnderlineOffset: 3, cursor: "pointer", paddingInline: space.sm, blockSize: density.control,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` }, borderRadius: `calc(${corner.control} - 2px)` },
	group: { display: "grid", gap: space.md, borderWidth: 0, margin: 0, padding: 0, minInlineSize: 0 },
	legend: { padding: 0, marginBlockEnd: space.md, fontSize: font.sm, fontWeight: 600, color: color.fg },
	toggles: { display: "flex", flexWrap: "wrap", gap: space.sm },
	toggle: {
		display: "inline-flex", alignItems: "center", justifyContent: "center", gap: space.sm, minInlineSize: 44, blockSize: { default: `calc(${density.control} + 2px)`, "@media (pointer: coarse)": density.control }, paddingInline: space.md,
		borderRadius: corner.control, borderWidth: stroke.control, borderStyle: "solid", borderColor: { default: color.lineStrong, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } }, backgroundColor: color.panel, color: color.fg,
		fontFamily: "inherit", fontSize: font.sm, cursor: "pointer", fontVariantNumeric: "tabular-nums",
		transitionProperty: "background-color, color, border-color, transform", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut,
		transform: { default: null, ":active": `scale(${motion.press})` },
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` }, outlineOffset: 2,
	},
	toggleOn: { backgroundColor: color.fg, color: color.panel, borderColor: { default: color.fg, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } } },
	colorList: { display: "grid", gap: 2 },
	colorRow: {
		display: "flex", alignItems: "center", gap: space.md, inlineSize: "100%", minBlockSize: { default: `calc(${density.row} - 4px)`, "@media (pointer: coarse)": density.row }, paddingInline: space.sm, borderWidth: 0, borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } }, color: color.fg, fontFamily: "inherit", fontSize: font.sm, cursor: "pointer", textAlign: "start",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` }, outlineOffset: -2,
	},
	colorRowOn: { backgroundColor: { default: color.selected, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.selected } }, fontWeight: 600 },
	colorDot: { inlineSize: 18, blockSize: 18 },
	colorCount: { marginInlineStart: "auto", color: color.faint, fontVariantNumeric: "tabular-nums", fontSize: font.xs },
	check: { inlineSize: 14, blockSize: 14, color: color.fg, flexShrink: 0 },
	more: { display: "grid", justifyItems: "center", gap: space.lg, paddingBlock: 48 },
	progress: { inlineSize: "min(100%, 16rem)" },
	sheetFilters: { display: "grid", gap: space.xxl },
	showButton: { inlineSize: "100%", justifyContent: "center" },
})

const CheckIcon = <M>(h: Html.H<M>) => h.svg.attrs({ viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true", ...sx(styles.check) })
	.children(h.path.attrs({ d: "M3.5 8.5l3 3 6-6.5", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w180) }))

const CollectionProps = Schema.Struct({ route: StoreRoute.cases.Collection, now: Schema.String })

export const CollectionPageNoDeps = Html.component({
	name: "CollectionPage",
	props: CollectionProps,
	model: Schema.Struct({
		quick: Schema.NullOr(Schema.String),
		filtersOpen: Schema.Boolean,
		/** the price range while the thumbs move; the URL takes it on release */
		price: Schema.NullOr(Schema.Tuple([Schema.Number, Schema.Number])),
	}),
	message: CollectionPageMessage,
	events: ShopPageEvents,
	reads: { locale: localeSource },
	queries: {
		catalog: { query: ListCatalog, args: () => ({}) },
		collections: { query: ListCollections, args: () => ({}) },
	},
	restore: (model) => ({ ...model, quick: null, filtersOpen: false, price: null }),
}).make({
	init: () => ({ quick: null, filtersOpen: false, price: null }),
	update: ($, message) => {
		const route = $.props.route
		const f = filtersOf(route.search)
		const patch = (search: Partial<CollectionRoute["search"]>) =>
			Router.patchSearch(StoreRoute, route, { ...search, page: undefined }).pipe(Command.asNoop)
		const flip = (list: ReadonlyArray<string>, value: string) => {
			const next = list.includes(value) ? list.filter((x) => x !== value) : [...list, value]
			return next.length === 0 ? undefined : next.join(",")
		}
		return CollectionPageMessage.match(message, {
			ToggledSize: ({ size }) => $.run(patch({ size: flip(f.sizes, size) })),
			ToggledColor: ({ color: c }) => $.run(patch({ color: flip(f.colors, c) })),
			ToggledStock: ({ checked }) => $.run(patch({ stock: checked ? "1" : undefined })),
			MovedPrice: ({ range }) => $.evolve({ price: range }),
			CommittedPrice: ({ range }) => {
				const products = inCollection(AsyncResult.getOrElse($.queries.catalog, () => []), AsyncResult.getOrElse($.queries.collections, () => []).find((c) => c.id === route.params.id), route.params.id, $.props.now)
				const [lo, hi] = boundsOf(products)
				return $.evolve({ price: null }).run(patch({ min: range[0] <= lo ? undefined : range[0], max: range[1] >= hi ? undefined : range[1] }))
			},
			PickedSort: ({ sort }) => (Schema.is(Sort)(sort) ? $.run(patch({ sort })) : $.model),
			ClickedLoadMore: () => $.run(Router.patchSearch(StoreRoute, route, { page: route.search.page + 1 }).pipe(Command.asNoop)),
			ClickedClearFilters: () => $.evolve({ price: null }).run(Router.patchSearch(StoreRoute, route, { size: undefined, color: undefined, min: undefined, max: undefined, stock: undefined, q: undefined, page: undefined }).pipe(Command.asNoop)),
			ClickedRemoveFilter: ({ kind, value }) => $.run(patch(
				kind === "size" ? { size: flip(f.sizes, value) } : kind === "color" ? { color: flip(f.colors, value) } : kind === "price" ? { min: undefined, max: undefined } : kind === "stock" ? { stock: undefined } : { q: undefined },
			)),
			ClickedFilters: () => $.evolve({ filtersOpen: true }),
			RequestedCloseFilters: () => $.evolve({ filtersOpen: false }),
			ClickedQuickView: ({ product }) => $.evolve({ quick: product }),
			RequestedCloseQuickView: () => $.evolve({ quick: null }),
			RequestedCartEditQuickView: ({ edit, open }) => $.emit(ShopPageEvents.RequestedCartEdit({ edit, open })),
			ClickedRetry: () => $.run(ReloadStore.make()),
		})
	},
	view: (h, model) => {
		const route = h.props.route
		const id = route.params.id
		const collections = AsyncResult.getOrElse(h.queries.collections, () => [])
		const collection = collections.find((c) => c.id === id)
		const result = AsyncResult.all({ catalog: h.queries.catalog, collections: h.queries.collections })
		const loading = !AsyncResult.isSuccess(result)
		if (!loading && collection === undefined) {
			return h.div.attrs(sx(styles.page)).children(h.div.attrs(sx(styles.head)).children(EmptyState(h, {
				heading: "h2", title: "Collection not found", hint: "It may have ended, or the link is mistyped.",
				actions: [h.a.attrs({ href: collectionHref("all") }).children("Shop all")],
			})))
		}
		const base = inCollection(AsyncResult.getOrElse(h.queries.catalog, () => []), collection, id, h.props.now)
		const f = filtersOf(route.search)
		const results = applyFilters(base, f, route.search.sort)
		const shown = results.slice(0, route.search.page * PAGE_SIZE)
		const [lo, hi] = boundsOf(base)
		const priceValue: readonly [number, number] = model.price ?? [Math.max(lo, f.min ?? lo), Math.min(hi, f.max ?? hi)]
		const sizes = [...new Set(base.flatMap((p) => p.sizes))].filter((s) => s !== "One size").sort(bySize)
		const colors = [...new Set(base.flatMap((p) => p.colors))].sort()
		const colorCount = (c: string) => base.filter((p) => p.colors.includes(c)).length
		const active = [
			...(f.q === "" ? [] : [{ kind: "q" as const, value: f.q, label: `“${f.q}”` }]),
			...(f.stock ? [{ kind: "stock" as const, value: "1", label: "In stock" }] : []),
			...(f.min !== null || f.max !== null ? [{ kind: "price" as const, value: "", label: `$${f.min ?? lo} – $${f.max ?? hi}` }] : []),
			...f.sizes.map((s) => ({ kind: "size" as const, value: s, label: `Size ${s}` })),
			...f.colors.map((c) => ({ kind: "color" as const, value: c, label: c })),
		]
		const filters = (where: string) => [
			h.fieldset.key("stock").attrs(sx(styles.group)).children(
				h.legend.attrs(sx(styles.legend)).children("Availability"),
				Checkbox(h, { key: `${where}-stock`, checked: f.stock, label: "In stock only", onToggle: (checked) => CollectionPageMessage.ToggledStock({ checked }) }),
			),
			// its bounds come from the catalog: no slider until it's here
			!loading && hi > lo && h.div.key("price").attrs(sx(styles.group)).children(Slider(h, {
				key: `${where}-price`, label: "Price", value: priceValue, min: lo, max: hi, step: 1, minStepsBetween: 1, format: (n) => `$${n}`,
				onMove: (range) => CollectionPageMessage.MovedPrice({ range }), onCommit: (range) => CollectionPageMessage.CommittedPrice({ range }),
			})),
			sizes.length > 0 && h.fieldset.key("size").attrs(sx(styles.group)).children(
				h.legend.attrs(sx(styles.legend)).children("Size"),
				h.div.attrs(sx(styles.toggles)).children(sizes.map((s) => {
					const on = f.sizes.includes(s)
					return h.button.key(s).attrs({ type: "button", "aria-pressed": on ? "true" : "false", ...sx(styles.toggle, on && styles.toggleOn) })
						.on("click", CollectionPageMessage.ToggledSize({ size: s })).children(s)
				})),
			),
			colors.length > 1 && h.fieldset.key("color").attrs(sx(styles.group)).children(
				h.legend.attrs(sx(styles.legend)).children("Color"),
				h.div.attrs(sx(styles.colorList)).children(colors.map((c) => {
					const on = f.colors.includes(c)
					return h.button.key(c).attrs({ type: "button", "aria-pressed": on ? "true" : "false", ...sx(styles.colorRow, on && styles.colorRowOn) })
						.on("click", CollectionPageMessage.ToggledColor({ color: c }))
						.children(Dot(h, c, styles.colorDot), c, on ? CheckIcon(h) : null, h.span.attrs({ "aria-label": `${colorCount(c)} products`, ...sx(styles.colorCount) }).children(String(colorCount(c))))
				})),
			),
		]
		const title = f.q !== "" && id === "all" ? `Results for “${f.q}”` : collection?.title ?? "Shop"
		const quick = model.quick === null ? undefined : base.find((p) => p.id === model.quick)
		return h.div.attrs(sx(styles.page)).children(
			h.header.attrs(sx(styles.head)).children(
				h.h1.attrs(sx(styles.title)).children(title),
				collection !== undefined && !(f.q !== "" && id === "all") && h.p.attrs(sx(styles.blurb)).children(collection.blurb),
			),
			h.div.attrs(sx(styles.layout)).children(
				h.aside.attrs({ "aria-label": "Filters", ...sx(styles.side) }).children(filters("side")),
				h.div.children(
					h.div.attrs(sx(styles.toolbar)).children(
						h.span.attrs({ role: "status", "data-count": loading ? undefined : String(results.length), ...sx(styles.count) }).children(AsyncResult.isFailure(result) ? "" : loading ? "Loading…" : count(results.length, "product")),
						h.div.attrs(sx(styles.tools)).children(
							Button(h, { style: styles.filtersButton }).attrs({ "aria-haspopup": "dialog" }).on("click", CollectionPageMessage.ClickedFilters())
								.children(active.length === 0 ? "Filters" : `Filters (${active.length})`),
							Select(h, { style: styles.sort }).attrs({ "aria-label": "Sort by" }).value(route.search.sort)
								.on("change", ({ value }) => CollectionPageMessage.PickedSort({ sort: value }))
								.children(sorts.map((s) => h.option.key(s.value).attrs({ value: s.value }).children(s.label))),
						),
					),
					active.length > 0 && h.div.attrs({ "aria-label": "Active filters", role: "group", ...sx(styles.chips) }).children(
						active.map((a) => h.button.key(`${a.kind}:${a.value}`).attrs({ type: "button", "aria-label": `Remove filter: ${a.label}`, ...sx(styles.chip) })
							.on("click", CollectionPageMessage.ClickedRemoveFilter({ kind: a.kind, value: a.value })).children(a.label, h.span.attrs({ "aria-hidden": "true" }).children("✕"))),
						h.button.attrs({ type: "button", ...sx(styles.clear) }).on("click", CollectionPageMessage.ClickedClearFilters()).children("Clear all"),
					),
					QueryView(h, result, {
						label: "Loading products",
						fill: true,
						loading: () => GridSkeleton(h, PAGE_SIZE),
						isEmpty: () => results.length === 0,
						empty: () => EmptyState(h, {
							heading: "h2",
							title: base.length === 0 ? "Nothing here yet" : "No products match",
							hint: base.length === 0 ? "This collection fills up as products are added." : "Try fewer filters, or a different search.",
							actions: base.length === 0 ? [h.a.attrs({ href: collectionHref("all") }).children("Shop all")] : [Button(h, { tone: "primary" }).on("click", CollectionPageMessage.ClickedClearFilters()).children("Clear filters")],
						}),
						copy: { Unreachable: "Couldn’t load these products." },
						retry: CollectionPageMessage.ClickedRetry(),
						ready: () => ProductGrid(h, title).children(shown.map((p, i) => GridItem(h, p.id).children(ProductCard(h, { product: p, eager: i < 4, onQuickView: CollectionPageMessage.ClickedQuickView({ product: p.id }) })))),
					}),
					!loading && results.length > PAGE_SIZE && h.div.attrs(sx(styles.more)).children(
						Progress(h, { key: "shown", label: `Showing ${shown.length} of ${results.length}`, value: shown.length, max: results.length, showValue: false, size: "sm", style: styles.progress }),
						LoadMore(h, { hasMore: shown.length < results.length, onMore: CollectionPageMessage.ClickedLoadMore() }),
					),
				),
			),
			Sheet(h, {
				key: "filters", open: model.filtersOpen, side: "bottom", title: "Filters", onOpenChange: () => CollectionPageMessage.RequestedCloseFilters(),
				children: [h.div.attrs(sx(styles.sheetFilters)).children(filters("sheet"))],
				footer: [
					active.length > 0 && Button(h, {}).on("click", CollectionPageMessage.ClickedClearFilters()).children("Clear all"),
					Button(h, { tone: "primary", style: styles.showButton }).on("click", CollectionPageMessage.RequestedCloseFilters())
						.children(results.length === 0 ? "No products match" : `Show ${count(results.length, "product")}`),
				],
			}),
			quick !== undefined && QuickView(h, {
				key: quick.id, props: { product: quick },
				onEmit: {
					RequestedCartEdit: ({ edit, open }) => CollectionPageMessage.RequestedCartEditQuickView({ edit, open }),
					RequestedClose: () => CollectionPageMessage.RequestedCloseQuickView(),
				},
			}),
		)
	},
})

export const CollectionPage = CollectionPageNoDeps.pipe(Component.provide(Layer.mergeAll(ListCatalog.layer, ListCollections.layer).pipe(Layer.provide(StoreLive))))
