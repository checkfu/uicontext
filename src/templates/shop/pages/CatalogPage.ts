import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { frame } from "../../../AppFrame.ts"
import { Badge } from "../../../Badge.ts"
import { Button } from "../../../Button.ts"
import { Chip, ChipList } from "../../../Chip.ts"
import { formatCount } from "../../../domain/Format.ts"
import { Input, Select } from "../../../FormControls.ts"
import { focusId } from "../../../forms/Form.ts"
import { InlineNotice } from "../../../InlineNotice.ts"
import { InputAddons, searchIcon } from "../../../InputAddons.ts"
import { localeOf, localeSource } from "../../../Locale.ts"
import { pageKeys } from "../../../PageKeys.ts"
import { LoadMore, QueryView } from "../../../QueryView.ts"
import { Skeleton, SkeletonGroup } from "../../../Skeleton.ts"
import { EmptyState } from "../../../States.ts"
import { sx, visuallyHidden } from "../../../Sx.ts"
import { color, corner, font, leading, motion, space, state, stroke, weight } from "../../../tokens.stylex.ts"
import { Reload } from "../../shared/Reload.ts"
import { keepPlace } from "../components/keepPlace.ts"
import { ProductArt } from "../components/ProductArt.ts"
import { page } from "../components/shopStyles.ts"
import { type CatalogFields, PRODUCTS_PER_PAGE, type ProductCard, searchOf, Sort, sortLabel } from "../domain/Catalog.ts"
import { priceText } from "../domain/Money.ts"
import { Category, categoryLabel } from "../domain/Product.ts"
import { ListProducts } from "../queries/ListProducts.ts"
import { catalogHref, catalogRoute, productHref, ShopRoute } from "../routes.ts"
import { ShopLive } from "../services/Shop.ts"

// `/?q=&category=&sort=`: everything the shop sells. The URL is the only copy of the filters: a
// control patches the URL, the route comes back in as props, and the query reads those. So there is
// nothing to keep in step, and Back, a reload and a shared link all work without code of their own.
//
// The words are the one exception. The field keeps what's typed, since a keystroke can't wait for the
// URL, and takes the URL's words back when something else changed them, such as Back.

const Fields = Schema.Struct({ q: Schema.optional(Schema.String), category: Schema.optional(Category), sort: Schema.optional(Sort) })

export const CatalogPageMessage = UiSchema.TaggedEnum({
	TypedQuery: { query: Schema.String },
	/** the URL has the words typed */
	SavedQuery: { query: Schema.String },
	/** the URL's words changed */
	ChangedQuery: { query: Schema.String },
	PickedCategory: { category: Schema.NullOr(Category) },
	PickedSort: { sort: Schema.String },
	RequestedMore: {},
	ClickedClear: {},
	PressedSearchKey: {},
	ClickedRetry: {},
})
type CatalogPageMessage = typeof CatalogPageMessage.Type

const SEARCH = "shop-search"

/** Changes some of the URL's filters and keeps the rest. A pick is a step Back returns from; a keystroke isn't. */
const patch = (search: CatalogFields, fields: CatalogFields, history: "push" | "replace") =>
	Router.patchSearch(ShopRoute, ShopRoute.Catalog({ search }), fields, { history })

export const CatalogPageNoDeps = Html.component({
	name: "CatalogPage",
	props: Schema.Struct({ search: Fields }),
	model: Schema.Struct({
		query: Schema.String,
		/** the words on their way to the URL; null once it has them */
		saving: Schema.NullOr(Schema.String),
	}),
	message: CatalogPageMessage,
	reads: { locale: localeSource },
	queries: { products: { query: ListProducts, debounce: "150 millis", args: ({ props }) => searchOf(props.search) } },
}).make({
	init: ($) => ({ query: $.props.search.q ?? "", saving: null }),
	onPropsChange: (props, previous) => (props.search.q === previous.search.q ? undefined : CatalogPageMessage.ChangedQuery({ query: props.search.q ?? "" })),
	subscriptions: () => [pageKeys([{ key: "/", message: CatalogPageMessage.PressedSearchKey() }])],
	update: {
		TypedQuery: ($, { query }) => {
			const q = query.trim() === "" ? undefined : query
			// the first letter is a step of its own, so Back leaves the search rather than the shop
			return $.evolve({ query, saving: query }).run(patch($.props.search, { q }, $.props.search.q === undefined && q !== undefined ? "push" : "replace").pipe(Command.map(() => CatalogPageMessage.SavedQuery({ query }))))
		},
		SavedQuery: ($, { query }) => (query === $.model.saving ? $.evolve({ saving: null }) : $.model),
		// while words are on their way, the URL's are an earlier keystroke's, and the field is ahead of them
		ChangedQuery: ($, { query }) => ($.model.saving !== null || query.trim() === $.model.query.trim() ? $.model : $.evolve({ query })),
		PickedCategory: ($, { category }) => $.run(patch($.props.search, { category: category ?? undefined }, "push").pipe(Command.asNoop)),
		PickedSort: ($, { sort }) => $.run(patch($.props.search, { sort: Schema.is(Sort)(sort) && sort !== "featured" ? sort : undefined }, "push").pipe(Command.asNoop)),
		RequestedMore: ($) => $.loadMore("products"),
		ClickedClear: ($) => $.evolve({ query: "" }).run(Router.push(ShopRoute, catalogRoute()).pipe(Command.asNoop)).run(focusId(SEARCH)),
		PressedSearchKey: ($) => $.run(focusId(SEARCH)),
		ClickedRetry: ($) => $.run(Reload.make()),
	},
	view: (h, model) => {
		const locale = localeOf(h, undefined) ?? "en-US"
		const { search } = h.props
		const { query, category, sort } = searchOf(search)
		const found = AsyncResult.isSuccess(h.queries.products) ? h.queries.products.value.pages[0] : undefined
		const narrowed = query !== "" || category !== null
		const all = found?.counts.reduce((sum, c) => sum + c.count, 0)
		const chip = (value: Category | null, label: string, count: number | undefined) => Chip(h, {
			label: count === undefined ? label : `${label} ${count}`,
			selected: category === value,
			onPress: CatalogPageMessage.PickedCategory({ category: value }),
		})
		return h.div.attrs(sx(frame.page)).children(h.div.key("scroll").attrs(sx(frame.scroll)).onMount(keepPlace(catalogHref(search))).children(h.div.attrs(sx(page.body)).children(
			h.h1.attrs(sx(page.title)).children(category === null ? "Everything" : categoryLabel[category]),
			h.search.attrs({ "aria-label": "Products", ...sx(styles.tools) }).children(
				h.div.attrs(sx(styles.field)).children(
					h.label.attrs({ for: SEARCH, ...sx(visuallyHidden) }).children("Search the shop"),
					InputAddons(h, { start: [{ icon: searchIcon(h) }] }, Input(h).attrs({ id: SEARCH, type: "search", placeholder: "Search the shop", autocomplete: "off", enterkeyhint: "search", "aria-keyshortcuts": "/" })
						.value(model.query)
						.on("input", ({ value }) => CatalogPageMessage.TypedQuery({ query: value }))),
				),
				h.label.attrs(sx(styles.sort)).children(
					h.span.children("Sort by"),
					Select(h).value(sort).on("change", ({ value }) => CatalogPageMessage.PickedSort({ sort: value }))
						.children(Sort.literals.map((value) => h.option.attrs({ value }).children(sortLabel[value]))),
				),
				h.div.attrs(sx(styles.categories)).children(ChipList(h, { label: "Categories" }, [
					chip(null, "Everything", all),
					...Category.literals.map((value) => chip(value, categoryLabel[value], found?.counts.find((c) => c.category === value)?.count)),
				])),
			),
			QueryView(h, h.queries.products, {
				label: "Loading products",
				loading: () => SkeletonGroup(h, { label: "Loading products", style: styles.grid }).children(
					Array.from({ length: PRODUCTS_PER_PAGE }, (_, i) => h.span.key(String(i)).attrs(sx(styles.card)).children(
						Skeleton(h, { style: styles.artHolder }), Skeleton(h, { text: "base", style: styles.nameHolder }), Skeleton(h, { text: "sm", style: styles.priceHolder }),
					)),
				),
				copy: { Unreachable: "Couldn’t load the shop." },
				retry: CatalogPageMessage.ClickedRetry(),
				isEmpty: ({ items }) => items.length === 0,
				empty: () => narrowed
					? EmptyState(h, {
						headingLevel: 2,
						title: query === "" ? "Nothing here yet" : `Nothing matches “${query}”`,
						hint: category === null ? "Check the spelling, or try one plain word, such as “mug”." : `You’re only looking in ${categoryLabel[category]}. Search everything instead, or try another word.`,
						actions: [Button(h, { size: "sm" }).on("click", CatalogPageMessage.ClickedClear()).children("Show everything")],
					})
					: EmptyState(h, { headingLevel: 2, art: "tray", title: "The shelves are empty", hint: "New products show here as soon as they go on sale." }),
				ready: ({ items, more }, { refreshing }) => [
					h.p.attrs({ role: "status", ...sx(frame.hint) }).children(
						items.length < (found?.total ?? 0) ? `Showing ${items.length} of ${formatCount(found?.total ?? 0, "product", "products", locale)}` : formatCount(items.length, "product", "products", locale),
					),
					h.ul.attrs({ id: "shop-products", "aria-label": "Products", "aria-busy": refreshing ? "true" : undefined, ...sx(styles.grid, refreshing && styles.refreshing) }).children(
						items.map((product) => h.li.key(product.id).attrs(sx(styles.item)).children(Card(h, product, locale))),
					),
					more._tag === "Failed" && InlineNotice(h, { tone: "danger", text: "Couldn’t load more products. Try again." }),
					// while a new search loads, the old one's next page is nobody's
					LoadMore(h, { hasMore: more._tag !== "End" && !refreshing, loadingMore: more._tag === "Loading", onMore: CatalogPageMessage.RequestedMore(), label: "Show more products", controls: "shop-products" }),
				],
			}),
		)))
	},
})

const Card = <M>(h: Html.H<M>, product: ProductCard, locale: string) =>
	h.a.attrs({ href: productHref(product.id), ...sx(styles.card, styles.link) }).children(
		ProductArt(h, { art: product.art, color: product.colors[0], soldOut: product.left === 0 }),
		h.span.attrs({ dir: "auto", ...sx(styles.name) }).children(product.name),
		h.span.attrs({ dir: "auto", ...sx(styles.blurb) }).children(product.blurb),
		h.span.attrs(sx(styles.foot)).children(
			h.span.attrs(sx(styles.price)).children(product.price === 0 ? "Free" : priceText(product.price, locale)),
			product.left === 0
				? Badge(h, { size: "sm", tone: "danger" }).children("Sold out")
				: product.colors.length > 1 && h.span.attrs(sx(styles.colors)).children(formatCount(product.colors.length, "color", "colors", locale)),
		),
	)

const hover = "@media (hover: hover) and (pointer: fine)"
const small = "@container (max-width: 639px)"
const styles = stylex.create({
	tools: { display: "grid", gridTemplateColumns: { default: "minmax(0, 1fr) auto", [small]: "minmax(0, 1fr)" }, alignItems: "center", gap: space.lg },
	field: { minInlineSize: 0, maxInlineSize: { default: "26rem", [small]: "none" } },
	sort: { display: "flex", alignItems: "center", gap: space.md, fontSize: font.sm, color: color.muted, whiteSpace: "nowrap" },
	categories: { gridColumnStart: "1", gridColumnEnd: "-1", minInlineSize: 0 },
	grid: { display: "grid", gridTemplateColumns: { default: "repeat(auto-fill, minmax(200px, 1fr))", [small]: "repeat(auto-fill, minmax(min(100%, 140px), 1fr))" }, columnGap: { default: space.xl, [small]: space.lg }, rowGap: space.xxl, margin: 0, padding: 0, listStyle: "none" },
	refreshing: { opacity: state.disabled, transitionProperty: "opacity", transitionDuration: motion.fast },
	item: { display: "grid", minInlineSize: 0 },
	card: { display: "grid", alignContent: "start", gap: space.xs, minInlineSize: 0 },
	link: {
		color: color.fg, textDecoration: "none", borderRadius: corner.card, lineHeight: leading.label,
		transform: { default: "none", [hover]: { default: "none", ":hover": "translateY(-2px)" } }, transitionProperty: "transform", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: stroke.focusGap,
	},
	name: { marginBlockStart: space.md, fontSize: font.base, fontWeight: weight.medium, overflowWrap: "anywhere", display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: 3, overflow: "hidden" },
	blurb: { fontSize: font.sm, color: color.muted, overflowWrap: "anywhere", display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: 2, overflow: "hidden" },
	foot: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.md, fontSize: font.sm },
	price: { fontWeight: weight.medium, fontVariantNumeric: "tabular-nums", overflowWrap: "anywhere" },
	colors: { color: color.muted },
	artHolder: { aspectRatio: "1", inlineSize: "100%", blockSize: "auto", borderRadius: corner.card },
	nameHolder: { inlineSize: "70%", marginBlockStart: space.md },
	priceHolder: { inlineSize: "40%" },
})

export const CatalogPage = CatalogPageNoDeps.pipe(Component.provide(ListProducts.layer.pipe(Layer.provide(ShopLive))))
