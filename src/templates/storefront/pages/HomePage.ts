import { Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Carousel } from "../../../Carousel.ts"
import { QueryView } from "../../../QueryView.ts"
import { EmptyState } from "../../../States.ts"
import { sx } from "../../../Sx.ts"
import { color, corner, font, motion, space, stroke, weight, typography } from "../../../tokens.stylex.ts"
import { ProductArt } from "../components/ProductArt.ts"
import { ProductCard } from "../components/ProductCard.ts"
import { GridItem, GridSkeleton, ProductGrid, Section } from "../components/Grid.ts"
import { QuickView } from "../components/QuickView.ts"
import { FREE_SHIPPING, money } from "../domain/Shop.ts"
import { CartEdit, type Product } from "../domain/Store.ts"
import { ListCatalog } from "../queries/ListCatalog.ts"
import { ListCollections } from "../queries/ListCollections.ts"
import { ReloadStore } from "../queries/ReloadStore.ts"
import { collectionHref } from "../routes.ts"
import { StoreLive } from "../services/Store.ts"
import { linkButton } from "../components/Bits.ts"
import { localeOf, localeSource } from "../../../Locale.ts"

// `/`: the shop's front. The hero says what the shop is and where to start; the collections are
// the ways in; the best sellers open in quick view; new arrivals scroll in a row. Every picture is
// drawn at its final size before the catalog arrives, so nothing moves as the page fills in.

export const HomePageMessage = UiSchema.TaggedEnum({
	ClickedQuickView: { product: Schema.String },
	RequestedCloseQuickView: {},
	RequestedCartEditQuickView: { edit: CartEdit, open: Schema.Boolean },
	ClickedRetry: {},
})

export const ShopPageEvents = UiSchema.TaggedEnum({
	/** a change to the bag; `open` shows the bag after it */
	RequestedCartEdit: { edit: CartEdit, open: Schema.Boolean },
})

const narrow = "@container (max-width: 760px)"
const styles = stylex.create({
	page: { containerType: "inline-size", display: "grid", gap: 72, paddingBlockEnd: space.xxl },
	inset: { paddingInline: { default: 40, [narrow]: space.lg }, maxInlineSize: 1360, marginInline: "auto", inlineSize: "100%", boxSizing: "border-box" },
	hero: {
		display: "grid", gridTemplateColumns: { default: "minmax(0, 1fr) minmax(0, 1.15fr)", [narrow]: "minmax(0, 1fr)" }, alignItems: "center",
		gap: { default: 48, [narrow]: space.xxl }, paddingBlockStart: { default: 48, [narrow]: space.xl },
	},
	heroText: { display: "grid", gap: space.xl, maxInlineSize: "34rem" },
	eyebrow: { margin: 0, color: color.muted, fontSize: font.sm, fontWeight: weight.medium, letterSpacing: "0.02em" },
	headline: { margin: 0, fontSize: { default: 56, [narrow]: 38 }, lineHeight: 1.02, letterSpacing: "-0.035em", fontFamily: typography.displayFamily, fontWeight: typography.displayWeight, textWrap: "balance" },
	lead: { margin: 0, fontSize: font.lg, lineHeight: 1.55, color: color.muted, maxInlineSize: "42ch", textWrap: "pretty" },
	ctas: { display: "flex", flexWrap: "wrap", gap: space.md },
	heroArt: { display: "grid", gridTemplateColumns: "repeat(6, minmax(0, 1fr))", gridTemplateRows: "repeat(6, minmax(0, 1fr))", aspectRatio: "6 / 5", gap: space.md },
	tile: { overflow: "hidden", borderRadius: `calc(${corner.card} + 4px)`, backgroundColor: color.raised, minBlockSize: 0 },
	tileA: { gridColumnStart: "1", gridColumnEnd: "4", gridRowStart: "1", gridRowEnd: "7" },
	tileB: { gridColumnStart: "4", gridColumnEnd: "7", gridRowStart: "1", gridRowEnd: "4" },
	tileC: { gridColumnStart: "4", gridColumnEnd: "7", gridRowStart: "4", gridRowEnd: "7" },
	collections: { display: "grid", gridTemplateColumns: { default: "repeat(4, minmax(0, 1fr))", [narrow]: "repeat(2, minmax(0, 1fr))" }, gap: { default: space.xl, [narrow]: space.md } },
	collection: {
		position: "relative", display: "grid", gap: space.md, color: color.fg, textDecoration: "none", borderRadius: corner.card,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: 4,
	},
	collectionArt: { aspectRatio: "1 / 1", overflow: "hidden", borderRadius: corner.card, backgroundColor: color.raised },
	collectionArtInner: {
		inlineSize: "100%", blockSize: "100%",
		transitionProperty: "transform", transitionDuration: motion.slow, transitionTimingFunction: motion.easeOut,
		transform: { default: null, "@media (hover: hover) and (pointer: fine)": { default: null, ":hover": "scale(1.03)" } },
	},
	collectionTitle: { fontWeight: weight.semibold, fontSize: font.base },
	collectionBlurb: { color: color.muted, fontSize: font.sm, marginBlockStart: -4 },
	promises: {
		display: "grid", gridTemplateColumns: { default: "repeat(3, minmax(0, 1fr))", [narrow]: "minmax(0, 1fr)" }, gap: space.xl,
		paddingBlock: space.xxl, borderBlockWidth: stroke.hairline, borderBlockStyle: "solid", borderBlockColor: color.line,
	},
	promise: { display: "grid", gap: space.xs },
	promiseTitle: { margin: 0, fontWeight: weight.semibold, fontSize: font.base },
	promiseText: { margin: 0, color: color.muted, fontSize: font.sm, lineHeight: 1.5 },
	slide: { display: "block" },
})

export const HomePageNoDeps = Html.component({
	name: "HomePage",
	props: Schema.Struct({ now: Schema.String }),
	model: Schema.Struct({ quick: Schema.NullOr(Schema.String) }),
	message: HomePageMessage,
	events: ShopPageEvents,
	reads: { locale: localeSource },
	queries: {
		catalog: { query: ListCatalog, args: () => ({}) },
		collections: { query: ListCollections, args: () => ({}) },
	},
	restore: () => ({ quick: null }),
}).make({
	init: () => ({ quick: null }),
	update: {
		ClickedQuickView: ($, { product }) => $.evolve({ quick: product }),
		RequestedCloseQuickView: ($) => $.evolve({ quick: null }),
		RequestedCartEditQuickView: ($, { edit, open }) => $.emit(ShopPageEvents.RequestedCartEdit({ edit, open })),
		ClickedRetry: ($) => $.run(ReloadStore.make()),
	},
	view: (h, model) => {
		const catalog = AsyncResult.getOrElse(h.queries.catalog, () => [] as ReadonlyArray<Product>)
		const loading = !AsyncResult.isSuccess(h.queries.catalog)
		const collections = AsyncResult.getOrElse(h.queries.collections, () => []).filter((c) => c.kinds.length > 0)
		const best = [...catalog].sort((a, b) => Number(b.tags.includes("bestseller")) - Number(a.tags.includes("bestseller")) || b.reviews - a.reviews).slice(0, 8)
		const fresh = [...catalog].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 8)
		const quick = model.quick === null ? undefined : catalog.find((p) => p.id === model.quick)
		const card = (p: Product, i: number) => GridItem(h, p.id).children(ProductCard(h, { product: p, eager: i < 4, onQuickView: HomePageMessage.ClickedQuickView({ product: p.id }) }))
		const heroTitle = h.id("hero-title")
		return h.div.attrs(sx(styles.page)).children(
			h.section.attrs({ "aria-labelledby": heroTitle, ...sx(styles.inset, styles.hero) }).children(
				h.div.attrs(sx(styles.heroText)).children(
					h.p.attrs(sx(styles.eyebrow)).children("The winter edit"),
					h.h1.attrs({ id: heroTitle, ...sx(styles.headline) }).children("Made to be used every day."),
					h.p.attrs(sx(styles.lead)).children("Knits, bags and things for the table in natural materials. Free returns for 60 days."),
					h.div.attrs(sx(styles.ctas)).children(
						h.a.attrs({ href: collectionHref("new"), ...linkButton({ tone: "primary", size: "lg" }) }).children("Shop new arrivals"),
						h.a.attrs({ href: collectionHref("all"), ...linkButton({ size: "lg" }) }).children("Shop all"),
					),
				),
				h.div.attrs({ "aria-hidden": "true", ...sx(styles.heroArt) }).children(
					h.div.attrs(sx(styles.tile, styles.tileA)).children(ProductArt(h, { kind: "sweater", color: "Oat" })),
					h.div.attrs(sx(styles.tile, styles.tileB)).children(ProductArt(h, { kind: "mug", color: "Clay", view: "angle" })),
					h.div.attrs(sx(styles.tile, styles.tileC)).children(ProductArt(h, { kind: "tote", color: "Moss", view: "flat" })),
				),
			),
			collections.length > 0 && h.nav.attrs({ "aria-label": "Shop by collection", ...sx(styles.inset) }).children(
				h.div.attrs(sx(styles.collections)).children(collections.map((c) =>
					h.a.key(c.id).attrs({ href: collectionHref(c.id), ...sx(styles.collection) }).children(
						h.div.attrs(sx(styles.collectionArt)).children(h.div.attrs(sx(styles.collectionArtInner)).children(ProductArt(h, { kind: c.cover.kind, color: c.cover.color }))),
						h.span.attrs(sx(styles.collectionTitle)).children(c.title),
						h.span.attrs(sx(styles.collectionBlurb)).children(c.blurb),
					))),
			),
			Section(h, {
				id: "best-sellers", title: "Best sellers", link: { href: collectionHref("all"), label: "Shop all" }, style: styles.inset,
				children: QueryView(h, h.queries.catalog, {
					label: "Loading best sellers",
					loading: () => GridSkeleton(h, 8),
					isEmpty: () => best.length === 0,
					empty: () => EmptyState(h, { headingLevel: 3, title: "Nothing for sale yet", hint: "Products show here once they’re active in the admin." }),
					copy: { Unreachable: "Couldn’t load the shop." },
					retry: HomePageMessage.ClickedRetry(),
					ready: () => ProductGrid(h, "Best sellers").children(best.map(card)),
				}),
			}),
			!loading && fresh.length > 0 && Section(h, {
				id: "new-arrivals", title: "New arrivals", link: { href: collectionHref("new"), label: "See all" }, style: styles.inset,
				children: Carousel(h, { key: "new", label: "New arrivals", items: fresh, itemKey: (p) => p.id, perView: 4, slide: (p) => h.div.attrs(sx(styles.slide)).children(ProductCard(h, { product: p })) }),
			}),
			h.section.attrs({ "aria-label": "Our promises", ...sx(styles.inset) }).children(h.div.attrs(sx(styles.promises)).children(
				[
					["Free shipping over " + money(FREE_SHIPPING, localeOf(h, undefined) ?? "en-US"), "Standard delivery in the US is on us past that, and tracked door to door."],
					["60 days to decide", "Send anything back unworn or unused for a full refund. The label is free."],
					["Made to last", "Natural fibers and honest construction, repaired at cost if a seam gives."],
				].map(([title, text]) => h.div.key(title!).attrs(sx(styles.promise)).children(
					h.h3.attrs(sx(styles.promiseTitle)).children(title!),
					h.p.attrs(sx(styles.promiseText)).children(text!),
				)),
			)),
			quick !== undefined && QuickView(h, {
				key: quick.id, props: { product: quick },
				onEmit: {
					RequestedCartEdit: ({ edit, open }) => HomePageMessage.RequestedCartEditQuickView({ edit, open }),
					RequestedClose: () => HomePageMessage.RequestedCloseQuickView(),
				},
			}),
		)
	},
})

export const HomePage = HomePageNoDeps.pipe(Component.provide(Layer.mergeAll(ListCatalog.layer, ListCollections.layer).pipe(Layer.provide(StoreLive))))
