import { Command, Component, Mount, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../agent/Agent.ts"
import { Button } from "../../../../Button.ts"
import { Carousel } from "../../../../Carousel.ts"
import { Dialog } from "../../../../Dialog.ts"
import { direction, inlineKey } from "../../../../Direction.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { Skeleton, SkeletonGroup } from "../../../../Skeleton.ts"
import { sx, liveRegion } from "../../../../Sx.ts"
import { color, corner, density, elevation, font, motion, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { RatingDisplay } from "../../../../Rating.ts"
import { ReviewSummary, type Review as SummaryReview } from "../../../../ReviewSummary.ts"
import { Price, QuantityStepper, linkButton } from "../../components/Bits.ts"
import { GridItem, ProductGrid, Section } from "../../components/Grid.ts"
import { askFocus, FocusAsk, FocusById, noFocusAsk, TrackZoom, WatchVisible } from "../../components/mounts.ts"
import { type ArtView, artViews, ProductImage } from "../../components/ProductArt.ts"
import { ProductCard } from "../../components/ProductCard.ts"
import { galleryMarker, zoomVars } from "../../components/shop.stylex.ts"
import { ProductOptions } from "../../components/ProductOptions.ts"
import { arrival, FREE_SHIPPING, firstInStock, money, variantFor, variantLabel, localDay } from "../../domain/Shop.ts"
import type { Product, ProductDetail, Review } from "../../domain/Store.ts"
import { GetProduct } from "../../queries/GetProduct.ts"
import { isMissing, ReloadStore } from "../../queries/ReloadStore.ts"
import { collectionHref, href, StoreRoute } from "../../routes.ts"
import { StoreLive } from "../../services/Store.ts"
import { ShopPageEvents } from "../HomePage.ts"
import { timeZone } from "../../../shared/clock.ts"
import { safeArea } from "../../../../safeArea.stylex.ts"
import { iconStroke } from "../../../../IconStroke.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/products/:handle`: one product. The gallery swipes on a phone and zooms under a mouse; any
// picture opens full screen. Color and size show what's sold out; the chosen variant goes into the
// URL, so a shared link opens on it. Price, stock, delivery and Add sit together; on a phone a bar
// with Add follows once the main button scrolls away. Reviews summarise, filter by stars and page.

export const ProductPageMessage = UiSchema.TaggedEnum({
	PickedSize: { size: Schema.String },
	PickedColor: { color: Schema.String },
	UpdatedQuantity: { quantity: Schema.Number },
	ClickedAdd: {},
	ClickedImage: { index: Schema.Number },
	ClickedOpenLightbox: {},
	/** a tap on a swiped picture: that picture, full screen */
	ClickedSlide: { index: Schema.Number },
	RequestedCloseLightbox: {},
	PressedLightboxKey: { key: Schema.String },
	ClickedLightboxStep: { by: Schema.Number },
	ChangedAddVisible: { visible: Schema.Boolean },
	ChangedStarFilter: { stars: Schema.NullOr(Schema.Number) },
	ClickedMoreReviews: {},
	ClickedRetry: {},
})

const ProductPageModel = Schema.Struct({
	/** null: not picked yet, so the page shows the variant in the URL or the first in stock */
	size: Schema.NullOr(Schema.String),
	color: Schema.NullOr(Schema.String),
	quantity: Schema.Number,
	/** Add was pressed without a size */
	tried: Schema.Boolean,
	image: Schema.Number,
	lightbox: Schema.Boolean,
	addVisible: Schema.Boolean,
	stars: Schema.NullOr(Schema.Number),
	reviews: Schema.Number,
	focus: FocusAsk,
})
type ProductPageModel = typeof ProductPageModel.Type

const ProductPageProps = Schema.Struct({ handle: Schema.String, variant: Schema.NullOr(Schema.String), now: Schema.String })
type ProductPageProps = typeof ProductPageProps.Type

const REVIEWS = 5

/** The size and color showing: what was picked, else the URL's variant, else the first in stock. */
export const chosen = (product: Product, model: Pick<ProductPageModel, "size" | "color">, variantId: string | null) => {
	const linked = variantId === null ? undefined : product.variants.find((v) => v.id === variantId && v.offered)
	const start = linked ?? firstInStock(product)
	const color = model.color ?? start?.color ?? product.colors[0] ?? null
	// a size is only chosen for the shopper when there's one, or the link named it
	const size = model.size ?? (product.sizes.length === 1 ? product.sizes[0]! : linked?.size ?? null)
	return { size, color, variant: variantFor(product, size, color) }
}

const detailOf = (result: AsyncResult.AsyncResult<ProductDetail, unknown>) => (AsyncResult.isSuccess(result) ? result.value : undefined)

const ProductAgent = Agent.contract({
	component: "ProductPage",
	message: ProductPageMessage,
	id: (props: ProductPageProps) => `storefront-product:${props.handle}`,
	label: (_model: ProductPageModel, props) => `Product ${props.handle}`,
	snapshot: {
		schema: Schema.Struct({ size: Schema.NullOr(Schema.String), color: Schema.NullOr(Schema.String), quantity: Schema.Number }),
		from: (model) => ({ size: model.size, color: model.color, quantity: model.quantity }),
	},
	actions: {
		PickedColor: { description: "Pick a color by name, such as Sage" },
		PickedSize: { description: "Pick a size, such as M" },
		UpdatedQuantity: { description: "Set how many to add" },
		ClickedAdd: { description: "Add the chosen variant to the bag" },
	},
})

const wide = "@container (min-width: 700px)"
const styles = stylex.create({
	page: { containerType: "inline-size", inlineSize: "100%", maxInlineSize: 1360, marginInline: "auto", boxSizing: "border-box", paddingInline: { default: space.lg, "@container (min-width: 600px)": 40 }, display: "grid", gap: 72 },
	crumbs: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm, paddingBlock: space.xl, fontSize: font.sm, color: color.muted, listStyle: "none", margin: 0, paddingInline: 0 },
	crumbLink: { color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } }, textDecoration: "none", borderRadius: `calc(${corner.control} - 2px)`, outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` } },
	crumbCurrent: { color: color.fg, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxInlineSize: "40ch" },
	top: { display: "grid", gridTemplateColumns: { default: "minmax(0, 1fr)", [wide]: "minmax(0, 1.2fr) minmax(0, 1fr)" }, gap: { default: space.xxl, [wide]: 56 }, alignItems: "start" },
	gallery: { display: { default: "none", [wide]: "grid" }, gridTemplateColumns: "72px minmax(0, 1fr)", gap: space.lg, alignItems: "start", position: "sticky", insetBlockStart: 84 },
	thumbs: { display: "grid", gap: space.md, alignContent: "start" },
	thumb: {
		display: "block", aspectRatio: "4 / 5", padding: 0, borderWidth: 0, borderRadius: `calc(${corner.card} - 4px)`, overflow: "hidden", cursor: "pointer", backgroundColor: color.raised,
		opacity: { default: 0.7, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": 1 } }, transitionProperty: "opacity, box-shadow", transitionDuration: motion.fast,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` }, outlineOffset: 2,
	},
	thumbOn: { opacity: 1, boxShadow: `0 0 0 2px ${color.fg}` },
	main: {
		position: "relative", display: "block", inlineSize: "100%", aspectRatio: "4 / 5", padding: 0, borderWidth: 0, borderRadius: `calc(${corner.card} + 4px)`, overflow: "hidden",
		backgroundColor: color.raised, cursor: "zoom-in",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` }, outlineOffset: 2,
	},
	zoom: {
		position: "absolute", inset: 0, transformOrigin: `${zoomVars.x} ${zoomVars.y}`,
		transform: { default: "none", "@media (hover: hover) and (pointer: fine)": { default: "none", [stylex.when.ancestor(":hover", galleryMarker)]: `scale(${zoomVars.scale})` } },
		transitionProperty: "transform", transitionDuration: motion.slow, transitionTimingFunction: motion.easeOut,
	},
	zoomHint: {
		position: "absolute", insetBlockEnd: space.lg, insetInlineEnd: space.lg, display: "inline-flex", alignItems: "center", gap: space.xs, paddingInline: space.md, blockSize: `calc(${density.control} - 4px)`,
		borderRadius: corner.pill, backgroundColor: color.overlay, color: color.fg, fontSize: font.xs, fontWeight: weight.medium, boxShadow: elevation.control, pointerEvents: "none",
		opacity: { default: 1, [stylex.when.ancestor(":hover", galleryMarker)]: { default: null, "@media (hover: hover) and (pointer: fine)": 0 } }, transitionProperty: "opacity", transitionDuration: motion.base,
	},
	swipe: { display: { default: "block", [wide]: "none" } },
	slide: { display: "block", inlineSize: "100%", aspectRatio: "4 / 5", padding: 0, borderWidth: 0, borderRadius: corner.card, overflow: "hidden", backgroundColor: color.raised, cursor: "zoom-in" },
	info: { display: "grid", gap: space.xl, alignContent: "start", minInlineSize: 0 },
	head: { display: "grid", gap: space.md },
	title: { margin: 0, fontSize: { default: 26, [wide]: 32 }, lineHeight: 1.15, letterSpacing: "-0.025em", fontWeight: `calc(${weight.semibold} + 50)`, overflowWrap: "anywhere", textWrap: "balance" },
	ratingLink: { color: "inherit", textDecoration: "none", justifySelf: "start", borderRadius: `calc(${corner.control} - 2px)`, outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` } },
	price: { fontSize: font.xl },
	saving: { color: color.danger, fontSize: font.sm, fontWeight: weight.medium },
	description: { margin: 0, color: color.muted, lineHeight: 1.6, maxInlineSize: "60ch" },
	picker: { display: "grid", gap: space.xl },
	buy: { display: "flex", gap: space.md, alignItems: "center", flexWrap: "wrap" },
	add: { flexGrow: 1, minInlineSize: "12rem", justifyContent: "center", blockSize: 48 },
	stock: { margin: 0, display: "flex", alignItems: "center", gap: space.sm, fontSize: font.sm, color: color.muted },
	stockDot: { inlineSize: 8, blockSize: 8, borderRadius: corner.pill, flexShrink: 0, backgroundColor: color.success },
	stockLow: { backgroundColor: color.warning },
	stockOut: { backgroundColor: color.danger },
	delivery: { display: "grid", gap: space.xs, padding: space.lg, borderRadius: corner.card, backgroundColor: color.raised, fontSize: font.sm },
	deliveryTitle: { margin: 0, fontWeight: weight.semibold },
	deliveryText: { margin: 0, color: color.muted },
	details: { borderBlockStartWidth: stroke.hairline, borderBlockStartStyle: "solid", borderBlockStartColor: color.line },
	disclosure: { borderBlockEndWidth: stroke.hairline, borderBlockEndStyle: "solid", borderBlockEndColor: color.line },
	summary: {
		display: "flex", justifyContent: "space-between", alignItems: "center", minBlockSize: 48, cursor: "pointer", fontWeight: weight.medium, listStyle: "none",
		"::-webkit-details-marker": { display: "none" }, outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` }, outlineOffset: -2,
	},
	detailList: { margin: 0, paddingInlineStart: space.xl, paddingBlockEnd: space.lg, color: color.muted, display: "grid", gap: space.xs, lineHeight: 1.5 },
	detailText: { margin: 0, paddingBlockEnd: space.lg, color: color.muted, lineHeight: 1.6 },
	noReviews: { fontSize: font.sm, color: color.muted },
	bar2: {
		position: "sticky", insetBlockEnd: 0, zIndex: 15, display: { default: "flex", [wide]: "none" }, alignItems: "center", gap: space.md,
		marginInline: { default: `calc(-1 * ${space.lg})`, "@container (min-width: 600px)": -40 }, paddingInline: space.lg, paddingBlock: space.md,
		paddingBlockEnd: `max(${space.md}, ${safeArea.bottom})`, backgroundColor: color.overlay, boxShadow: elevation.menu,
		transitionProperty: "transform, opacity", transitionDuration: motion.slow, transitionTimingFunction: motion.easeOut,
	},
	bar2Hidden: { transform: "translateY(110%)", opacity: 0, pointerEvents: "none", visibility: "hidden" },
	bar2Info: { display: "grid", minInlineSize: 0, flexGrow: 1, fontSize: font.sm },
	bar2Title: { fontWeight: weight.semibold, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	bar2Meta: { color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	bar2Add: { flexShrink: 0, blockSize: `calc(${density.control} + 12px)` },
	lightbox: { display: "grid", gap: space.lg, justifyItems: "center" },
	lightboxImage: { inlineSize: "min(100%, 70dvh * 0.8)", aspectRatio: "4 / 5", borderRadius: corner.card, overflow: "hidden", backgroundColor: color.raised },
	lightboxBar: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md, inlineSize: "100%" },
	lightboxEnd: { display: "flex", gap: space.md },
	lightboxCount: { color: color.muted, fontSize: font.sm, fontVariantNumeric: "tabular-nums" },
	loading: { display: "grid", gridTemplateColumns: { default: "minmax(0, 1fr)", [wide]: "minmax(0, 1.2fr) minmax(0, 1fr)" }, gap: 56, paddingBlockStart: 56 },
	loadingImage: { aspectRatio: "4 / 5", inlineSize: "100%", borderRadius: `calc(${corner.card} + 4px)` },
	loadingInfo: { display: "grid", gap: space.lg, alignContent: "start" },
	failed: { paddingBlockStart: space.xxl },
	w60: { inlineSize: "60%" },
	w30: { inlineSize: "30%" },
	related: { paddingBlockEnd: space.xxl },
})

const Chevron = <M>(h: Html.H<M>) => h.svg.attrs({ width: "16", height: "16", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.8", "aria-hidden": "true", ...sx(iconStroke.w180) }).children(h.path.attrs({ d: "m6 9 6 6 6-6" }))
const Glass = <M>(h: Html.H<M>) => h.svg.attrs({ width: "14", height: "14", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "aria-hidden": "true", ...sx(iconStroke.w200) }).children(h.path.attrs({ d: "m21 21-4.3-4.3M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0ZM10.5 8v5M8 10.5h5" }))


export const ProductPageNoDeps = Html.component({
	name: "ProductPage",
	props: ProductPageProps,
	model: ProductPageModel,
	message: ProductPageMessage,
	events: ShopPageEvents,
	queries: { detail: { query: GetProduct, args: ({ props }) => ({ handle: props.handle }) } },
	reads: { locale: localeSource, direction },
	restore: (model) => ({ ...model, lightbox: false, addVisible: true, tried: false }),
}).make({
	init: () => ({ size: null, color: null, quantity: 1, tried: false, image: 0, lightbox: false, addVisible: true, stars: null, reviews: REVIEWS, focus: noFocusAsk }),
	subscriptions: ($) => [ProductAgent($)],
	update: ($, message) => {
		const detail = detailOf($.queries.detail)
		// the chosen variant goes into the address, so a shared link opens on it
		const linkTo = (size: string | null, c: string | null) => {
			if (detail === undefined) return null
			const variant = variantFor(detail.product, size, c)
			return variant === undefined || variant.id === $.props.variant ? null
				: Router.replace(StoreRoute, StoreRoute.Product({ params: { handle: $.props.handle }, search: { variant: variant.id } })).pipe(Command.asNoop)
		}
		const current = detail === undefined ? undefined : chosen(detail.product, $.model, $.props.variant)
		const images = detail === undefined ? 1 : Math.max(1, detail.product.media.length === 0 ? artViews.length : detail.product.media.length)
		return ProductPageMessage.match(message, {
			PickedSize: ({ size }) => {
				const step = $.evolve({ size, tried: false, quantity: 1 })
				const link = linkTo(size, current?.color ?? null)
				return link === null ? step : step.run(link)
			},
			PickedColor: ({ color: c }) => {
				const step = $.evolve({ color: c, image: 0, quantity: 1 })
				const link = linkTo(current?.size ?? null, c)
				return link === null ? step : step.run(link)
			},
			UpdatedQuantity: ({ quantity }) => $.evolve({ quantity }),
			ClickedAdd: () => {
				if (detail === undefined || current === undefined) return $.model
				if (detail.product.sizes.length > 0 && current.size === null) return $.evolve({ tried: true, focus: askFocus("product-picker-size") })
				if (current.variant === undefined || current.variant.stock === 0) return $.model
				return $.emit(ShopPageEvents.RequestedCartEdit({ edit: { _tag: "Add", variant: current.variant.id, quantity: $.model.quantity }, open: true }))
			},
			ClickedImage: ({ index }) => $.evolve({ image: index }),
			ClickedOpenLightbox: () => $.evolve({ lightbox: true }),
			ClickedSlide: ({ index }) => $.evolve({ image: index, lightbox: true }),
			RequestedCloseLightbox: () => $.evolve({ lightbox: false }),
			PressedLightboxKey: ({ key }) => inlineKey(key, $.reads.direction) === "ArrowRight" ? $.evolve({ image: (i) => (i + 1) % images }) : inlineKey(key, $.reads.direction) === "ArrowLeft" ? $.evolve({ image: (i) => (i - 1 + images) % images }) : $.model,
			ClickedLightboxStep: ({ by }) => $.evolve({ image: (i) => (i + by + images) % images }),
			ChangedAddVisible: ({ visible }) => $.evolve({ addVisible: visible }),
			ChangedStarFilter: ({ stars }) => $.evolve({ stars, reviews: REVIEWS }),
			ClickedMoreReviews: () => $.evolve({ reviews: (n) => n + REVIEWS }),
			ClickedRetry: () => $.run(ReloadStore.make()),
		})
	},
	view: (h, model) => {
		const result = h.queries.detail
		if (AsyncResult.isSuccess(result)) return ProductView(h, result.value, model, h.props)
		const missing = isMissing(result)
		return h.div.attrs(sx(styles.page, AsyncResult.isFailure(result) && !missing && styles.failed)).children(missing
			? h.div.attrs(sx(styles.loading)).children(EmptyState(h, {
				headingLevel: 2, title: "This product isn’t available", hint: "It may have sold out for good, or the link is mistyped.",
				actions: [h.a.attrs({ href: collectionHref("all"), ...linkButton({ tone: "primary" }) }).children("Shop all")],
			}))
			: QueryView(h, result, {
				label: "Loading product",
				fill: true,
				loading: () => SkeletonGroup(h, { label: "Loading product" }).children(h.div.attrs(sx(styles.loading)).children(
					Skeleton(h, { style: styles.loadingImage }),
					h.div.attrs(sx(styles.loadingInfo)).children(Skeleton(h, { text: "xxl", style: styles.w60 }), Skeleton(h, { text: "xl", style: styles.w30 }), Skeleton(h, { lines: 4 }), Skeleton(h, { style: styles.add })),
				)),
				copy: { Unreachable: "Couldn’t load this product." },
				retry: ProductPageMessage.ClickedRetry(),
				// a loaded product is drawn above, at full width
				ready: () => null,
			}))
	},
})

type H = Html.H<typeof ProductPageMessage.Type>

const ProductView = (h: H, detail: ProductDetail, model: ProductPageModel, props: ProductPageProps) => {
	const { product } = detail
	const { size, color: shade, variant } = chosen(product, model, props.variant)
	const shown = variant ?? firstInStock(product)
	const needsSize = product.sizes.length > 0 && size === null
	const out = variant !== undefined && variant.stock === 0
	const low = variant !== undefined && variant.stock > 0 && variant.stock <= 3
	const views: ReadonlyArray<ArtView | number> = product.media.length > 0 ? product.media.map((_, i) => i) : artViews
	const image = Math.min(model.image, views.length - 1)
	const picture = (view: ArtView | number, label?: string) =>
		ProductImage(h, { kind: product.kind, color: shade, media: product.media, ...(typeof view === "number" ? { index: view } : { view }), ...(label === undefined ? {} : { label }) })
	const viewName = (v: ArtView | number, i: number) => typeof v === "number" ? `Photo ${i + 1}` : ({ front: "Front", detail: "Close-up", angle: "Angle", flat: "Laid flat" } as const)[v]
	const alt = (v: ArtView | number, i: number) => `${product.title}${shade === null ? "" : ` in ${shade}`}, ${viewName(v, i).toLowerCase()}`
	const addLabel = out ? "Sold out" : needsSize ? "Choose a size" : "Add to bag"
	const saving = shown !== undefined && shown.compareAt !== null && shown.compareAt > shown.price ? shown.compareAt - shown.price : 0
	const today = localDay(props.now, timeZone)
	const collection = product.kind === "tote" || product.kind === "backpack" ? "bags" : product.kind === "mug" || product.kind === "bottle" ? "kitchen" : product.kind === "candle" || product.kind === "vase" ? "home" : "apparel"
	const total = detail.reviews.length
	return h.div.attrs(sx(styles.page)).onMount(FocusById({ ask: model.focus })).children(
		h.div.children(
			h.nav.attrs({ "aria-label": "Breadcrumb" }).children(h.ol.attrs(sx(styles.crumbs)).children(
				h.li.children(h.a.attrs({ href: href(StoreRoute.Home()), ...sx(styles.crumbLink) }).children("Home")),
				h.li.attrs({ "aria-hidden": "true" }).children("/"),
				h.li.children(h.a.attrs({ href: collectionHref(collection), ...sx(styles.crumbLink) }).children(collection[0]!.toUpperCase() + collection.slice(1))),
				h.li.attrs({ "aria-hidden": "true" }).children("/"),
				h.li.attrs({ "aria-current": "page", ...sx(styles.crumbCurrent) }).children(product.title),
			)),
			h.div.attrs(sx(styles.top)).children(
				// wide: thumbnails beside one big picture that zooms under the pointer
				h.div.attrs(sx(styles.gallery)).children(
					h.div.attrs({ role: "group", "aria-label": "Pictures", ...sx(styles.thumbs) }).children(views.map((v, i) =>
						h.button.key(String(v)).attrs({ type: "button", "aria-label": viewName(v, i), "aria-pressed": i === image ? "true" : "false", ...sx(styles.thumb, i === image && styles.thumbOn) })
							.on("click", ProductPageMessage.ClickedImage({ index: i })).children(picture(v)))),
					h.button.attrs({ type: "button", "aria-label": `Open ${alt(views[image]!, image)} full screen`, "data-gallery-main": "", ...sx(styles.main, galleryMarker) })
						.on("click", ProductPageMessage.ClickedOpenLightbox()).onMount(TrackZoom())
						.children(h.span.attrs(sx(styles.zoom)).children(picture(views[image]!, alt(views[image]!, image))), h.span.attrs(sx(styles.zoomHint)).children(Glass(h), "Hover to zoom")),
				),
				// narrow: a row to swipe; a tap opens it full screen
				h.div.attrs(sx(styles.swipe)).children(Carousel(h, {
					key: `swipe:${shade ?? ""}`, label: `${product.title} pictures`, items: views.map((v, i) => ({ v, i })), itemKey: ({ i }) => String(i),
					slide: ({ v, i }) => h.button.attrs({ type: "button", "aria-label": `Open ${viewName(v, i).toLowerCase()} full screen`, ...sx(styles.slide) })
						.on("click", ProductPageMessage.ClickedSlide({ index: i })).children(picture(v, alt(v, i))),
				})),
				h.div.attrs(sx(styles.info)).children(
					h.div.attrs(sx(styles.head)).children(
						h.h1.attrs(sx(styles.title)).children(product.title),
						product.reviews > 0
							? h.a.attrs({ href: "#reviews", ...sx(styles.ratingLink) }).children(RatingDisplay(h, { value: product.rating, count: product.reviews, locale: localeOf(h, undefined) ?? "en-US" }))
							: h.span.attrs(sx(styles.noReviews)).children("No reviews yet"),
						h.div.attrs({ ...sx(liveRegion.quiet), "aria-live": "polite" }).children(
							shown !== undefined ? [Price(h, { price: shown.price, compareAt: shown.compareAt, style: styles.price }),
							saving > 0 && h.span.attrs(sx(styles.saving)).children(` Save ${money(saving, localeOf(h, undefined) ?? "en-US")}`)] : null,
						),
					),
					h.p.attrs(sx(styles.description)).children(product.description),
					h.div.attrs({ id: "product-picker" }).children(h.div.attrs({ id: "product-picker-size", ...sx(styles.picker) }).children(ProductOptions(h, {
						id: "product-picker", product, size, color: shade, missingSize: model.tried && needsSize,
						onSize: (s) => ProductPageMessage.PickedSize({ size: s }), onColor: (c) => ProductPageMessage.PickedColor({ color: c }),
					}))),
					h.div.attrs(sx(styles.buy)).onMount(WatchVisible().pipe(Mount.map((visible) => ProductPageMessage.ChangedAddVisible({ visible })))).children(
						QuantityStepper(h, { label: "Quantity", value: model.quantity, max: Math.max(1, Math.min(variant?.stock ?? 10, 10)), onChange: (quantity) => ProductPageMessage.UpdatedQuantity({ quantity }) }),
						Button(h, { tone: "primary", size: "lg", style: styles.add }).attrs({ "aria-disabled": out ? "true" : undefined, "data-add": "" })
							.on("click", ProductPageMessage.ClickedAdd()).children(addLabel),
					),
					h.p.attrs({ role: "status", ...sx(styles.stock) }).children(
						h.span.attrs({ "aria-hidden": "true", ...sx(styles.stockDot, low && styles.stockLow, out && styles.stockOut) }),
						variant === undefined
							? (needsSize ? "Choose a size to see what’s left." : "Not made in this combination.")
							: out ? `${variantLabel(variant) || "This one"} is sold out.` : low ? `Only ${variant.stock} left in ${variantLabel(variant) || "stock"}.` : "In stock. Ships in 1 business day.",
					),
					h.div.attrs(sx(styles.delivery)).children(
						h.p.attrs(sx(styles.deliveryTitle)).children(`Arrives ${arrival(today, [3, 5], localeOf(h, undefined) ?? "en-US")}`),
						h.p.attrs(sx(styles.deliveryText)).children(`Standard US delivery, free over ${money(FREE_SHIPPING, localeOf(h, undefined) ?? "en-US")}. Express arrives ${arrival(today, [1, 2], localeOf(h, undefined) ?? "en-US")}.`),
					),
					h.div.attrs(sx(styles.details)).children(
						h.details.attrs({ open: "", ...sx(styles.disclosure) }).children(
							h.summary.attrs(sx(styles.summary)).children("Details", Chevron(h)),
							h.ul.attrs(sx(styles.detailList)).children(product.details.map((d) => h.li.key(d).children(d))),
						),
						h.details.attrs(sx(styles.disclosure)).children(
							h.summary.attrs(sx(styles.summary)).children("Shipping and returns", Chevron(h)),
							h.p.attrs(sx(styles.detailText)).children(`Ships from Portland in one business day. Free standard US shipping over ${money(FREE_SHIPPING, localeOf(h, undefined) ?? "en-US")}. Send it back within 60 days, unworn or unused, for a full refund; the return label is free.`),
						),
					),
				),
			),
		),
		Section(h, {
			id: "reviews", title: "Reviews",
			children: total === 0
				? EmptyState(h, { headingLevel: 3, title: "No reviews yet", hint: "Reviews show here once people who bought it have had it a while." })
				: ReviewSummary(h, {
						reviews: detail.reviews.map(asReview),
						// the service counts 5 stars first; the summary 1 star first
						counts: [...detail.histogram].reverse(),
						stars: model.stars,
						onStarsChange: (stars) => ProductPageMessage.ChangedStarFilter({ stars }),
						shown: model.reviews,
						onMore: ProductPageMessage.ClickedMoreReviews(),
						id: "product-reviews",
					}),
		}),
		detail.related.length > 0 && Section(h, {
			id: "related", title: "You might also like", style: styles.related,
			children: ProductGrid(h, "You might also like").children(detail.related.map((p) => GridItem(h, p.id).children(ProductCard(h, { product: p })))),
		}),
		// a phone's Add, once the main one has scrolled away
		h.div.attrs({ "aria-hidden": model.addVisible ? "true" : undefined, "data-sticky-add": "", ...sx(styles.bar2, model.addVisible && styles.bar2Hidden) }).children(
			h.div.attrs(sx(styles.bar2Info)).children(
				h.span.attrs(sx(styles.bar2Title)).children(product.title),
				h.span.attrs(sx(styles.bar2Meta)).children([shown === undefined ? "" : money(shown.price, localeOf(h, undefined) ?? "en-US"), variant === undefined ? "" : variantLabel(variant)].filter(Boolean).join(" · ")),
			),
			Button(h, { tone: "primary", style: styles.bar2Add }).attrs({ "aria-disabled": out ? "true" : undefined, tabindex: model.addVisible ? "-1" : undefined })
				.on("click", ProductPageMessage.ClickedAdd()).children(addLabel),
		),
		Dialog(h, {
			key: "lightbox", open: model.lightbox, size: "lg", title: `${product.title} pictures`, hideTitle: true, onOpenChange: () => ProductPageMessage.RequestedCloseLightbox(),
			children: [h.div.attrs(sx(styles.lightbox)).on("keydown", ({ key }) => (key === "ArrowLeft" || key === "ArrowRight" ? ProductPageMessage.PressedLightboxKey({ key }) : undefined)).children(
				h.div.attrs(sx(styles.lightboxImage)).children(picture(views[image]!, alt(views[image]!, image))),
				h.div.attrs(sx(styles.lightboxBar)).children(
					Button(h, {}).attrs({ "aria-label": "Previous picture" }).on("click", ProductPageMessage.ClickedLightboxStep({ by: -1 })).children("←"),
					h.span.attrs({ "aria-live": "polite", ...sx(styles.lightboxCount) }).children(`${image + 1} of ${views.length}`),
					h.div.attrs(sx(styles.lightboxEnd)).children(
						Button(h, {}).attrs({ "aria-label": "Next picture" }).on("click", ProductPageMessage.ClickedLightboxStep({ by: 1 })).children("→"),
						Button(h, { tone: "primary" }).on("click", ProductPageMessage.RequestedCloseLightbox()).children("Done"),
					),
				),
			)],
		}),
	)
}

const asReview = (r: Review): SummaryReview => ({
	id: r.id, author: r.author, rating: r.rating, title: r.title, body: r.body, date: r.date, verified: r.verified,
	...(r.size === null ? {} : { notes: [`Bought ${r.size}`] }),
})

export const ProductPage = ProductPageNoDeps.pipe(Component.provide(GetProduct.layer.pipe(Layer.provide(StoreLive))))
