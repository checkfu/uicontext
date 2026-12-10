import { Image } from "@effect/ui-native/kit/Image"
import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../../native/Button.ts"
import { Chip } from "../../../../native/Chip.ts"
import { NumberInput } from "../../../../native/NumberInput.ts"
import { type LayoutValue, layoutOf, layoutSource } from "../../../../native/Layout.ts"
import { PageProp, pageScroll, pastPageTitle } from "../../../../native/LargeTitle.ts"
import { type Theme, themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { ReviewSummary } from "../../../../native/ReviewSummary.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { bySize, count, firstInStock, priceRange, starCounts, summaryReview, variantFor } from "../../domain/Shop.ts"
import type { Product as ProductRecord } from "../../domain/Store.ts"
import { GetProduct } from "../../queries/GetProduct.ts"
import { artViews } from "../../components/ProductArt.core.ts"
import { Price, Tile } from "./Bits.ts"
import { ReloadStore } from "../../queries/ReloadStore.ts"
import { EditCart } from "../../writes.ts"

// A product on a phone: its pictures across the screen, swiped one at a time, then price and reviews,
// a color and a size to pick, and Add to bag. On a tablet the pictures sit beside the rest, as in the
// browser. The merchant's photos show when there are some, else the drawn front, detail, angle and
// flat lay in the picked color. A pick that isn't
// made or is sold out says so on the button. Added, a toast offers the bag. Reviews close the page:
// a bar per star filters them, five at a time.

const ProductMessage = UiSchema.TaggedEnum({
	PressedRetry: {},
	PickedColor: { color: Schema.String },
	PickedSize: { size: Schema.String },
	ChangedQuantity: { quantity: Schema.Number },
	PressedAdd: {},
	SucceededAdd: { title: Schema.String, variant: Schema.String },
	FailedAdd: { reason: Schema.String },
	PickedStars: { stars: Schema.NullOr(Schema.Number) },
	PressedMoreReviews: {},
	MeasuredGallery: { width: Schema.Number },
	SwipedGallery: { image: Schema.Number },
})

const ProductModel = Schema.Struct({
	/** null until the shopper picks: the first variant in stock stands in */
	color: Schema.NullOr(Schema.String),
	size: Schema.NullOr(Schema.String),
	busy: Schema.Boolean,
	error: Schema.NullOr(Schema.String),
	/** the stars the reviews are filtered to, or null for all */
	stars: Schema.NullOr(Schema.Number),
	/** how many reviews show */
	reviews: Schema.Number,
	/** how many to add; a new pick starts again at one */
	quantity: Schema.Number,
	/** the picture in view, from 0 */
	image: Schema.Number,
	/** the gallery's width in points, once laid out: a picture's width */
	gallery: Schema.Number,
})

const REVIEWS = 5

// a picture is this much as wide as it is tall
const PHOTO_ASPECT = 0.8

/**
 * How far a product scrolls before its title is under the bar: on a phone the title sits under the
 * pictures, a full width tall; on a tablet it heads the column beside them. The bar's title shows from there.
 */
export const productTitlePast = (t: Theme, layout: LayoutValue, pictures: number) =>
	layout.size !== "compact" ? pastPageTitle(t, t.space.xl)
		: pastPageTitle(t, t.space.xl + (layout.width - 2 * t.space.xl) / PHOTO_ASPECT + (pictures > 1 ? t.space.md + 6 : 0) + t.space.xl)

/** How many pictures a product shows: the merchant's photos, else the drawn views. */
export const picturesOf = (product: { readonly media: ReadonlyArray<unknown> }) => (product.media.length > 0 ? product.media.length : artViews.length)

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { padding: t.space.xl, gap: t.space.xl, paddingBottom: t.space.xxl * 2 },
	// a tablet: the tile beside what to buy, the pair no wider than reads well
	wide: { flexDirection: "row", alignItems: "flex-start", gap: t.space.xxl, width: "100%", maxWidth: 960, alignSelf: "center" },
	hero: { flex: 1, minWidth: 0 },
	gallery: { gap: t.space.md },
	photo: { width: "100%", aspectRatio: PHOTO_ASPECT, borderRadius: t.corner.card },
	dots: { flexDirection: "row", justifyContent: "center", gap: t.space.xs },
	dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: t.color.lineStrong },
	dotOn: { backgroundColor: t.color.fg },
	info: { flex: 1, minWidth: 0, gap: t.space.xl },
	head: { gap: t.space.xs },
	title: { ...t.type.pageTitle, color: t.color.fg },
	meta: { ...t.type.meta, color: t.color.muted },
	group: { gap: t.space.sm },
	label: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold },
	chips: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
	stock: { ...t.type.meta, color: t.color.warning },
	quantity: { width: 150 },
	error: { ...t.type.meta, color: t.color.danger },
	body: { ...t.type.body, color: t.color.fg },
	detail: { ...t.type.body, color: t.color.muted },
	reviews: { gap: t.space.lg, width: "100%", maxWidth: 960, alignSelf: "center", paddingTop: t.space.lg, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	section: { ...t.type.section, color: t.color.fg },
} as const))

/** The most one add can take: what's in stock, and no more than ten, as in the browser. */
const most = (stock: number) => Math.max(1, Math.min(stock, 10))

/** What the shopper has picked, with the first variant in stock filling in what they haven't. */
const picked = (product: ProductRecord, model: { readonly color: string | null; readonly size: string | null }) => {
	const first = firstInStock(product)
	const color = product.colors.length === 0 ? null : (model.color ?? first?.color ?? product.colors[0] ?? null)
	const size = product.sizes.length === 0 ? null : (model.size ?? first?.size ?? product.sizes[0] ?? null)
	return { color, size, variant: variantFor(product, size, color) }
}

export const ProductScreen = Native.component({
	name: "ProductScreen",
	props: Schema.Struct({ handle: Schema.String, page: Schema.optional(PageProp) }),
	model: ProductModel,
	message: ProductMessage,
	reads: { theme: themeSource, layout: layoutSource },
	queries: { detail: { query: GetProduct, args: ({ props }) => ({ handle: props.handle }) } },
}).make({
	init: () => ({ color: null, size: null, busy: false, error: null, stars: null, reviews: REVIEWS, quantity: 1, image: 0, gallery: 0 }),
	update: {
		PressedRetry: ($) => $.run(ReloadStore.make()),
		// a new color starts its pictures at the front
		PickedColor: ($, { color }) => $.evolve({ color, error: null, quantity: 1, image: 0 }),
		PickedSize: ($, { size }) => $.evolve({ size, error: null, quantity: 1 }),
		ChangedQuantity: ($, { quantity }) => $.evolve({ quantity: Math.max(1, Math.round(quantity)) }),
		PressedAdd: ($) => {
			if ($.model.busy || !AsyncResult.isSuccess($.queries.detail)) return $.model
			const { product } = $.queries.detail.value
			const { variant } = picked(product, $.model)
			if (variant === undefined || variant.stock === 0) return $.model
			const quantity = Math.min($.model.quantity, most(variant.stock))
			return $.evolve({ busy: true, error: null }).run(
				EditCart.make({ edit: { _tag: "Add", variant: variant.id, quantity } }).pipe(Command.match({
					onSuccess: () => ProductMessage.SucceededAdd({ title: product.title, variant: variant.id }),
					onFailure: (e) => ProductMessage.FailedAdd({ reason: e.reason }),
				})),
			)
		},
		SucceededAdd: ($, { title, variant }) => $.evolve({ busy: false }).send(ToastProvider, showToast({ id: `added:${variant}`, title: `Added ${title}`, variant: "success" })),
		FailedAdd: ($, { reason }) => $.evolve({ busy: false, error: reason }),
		PickedStars: ($, { stars }) => $.evolve({ stars, reviews: REVIEWS }),
		PressedMoreReviews: ($) => $.evolve({ reviews: (n) => n + REVIEWS }),
		MeasuredGallery: ($, { width }) => (width === $.model.gallery ? $.model : $.evolve({ gallery: width })),
		SwipedGallery: ($, { image }) => $.evolve({ image }),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const detail = h.queries.detail
		if (!AsyncResult.isSuccess(detail)) return h.view.style(s.screen).children(QueryView(h, detail, { label: "Loading the product", fill: true, retry: ProductMessage.PressedRetry(), copy: { StoreNotFound: { sentence: "Product not found.", nextStep: "It may be gone, or the link is mistyped." } }, ready: () => null }))
		const { product } = detail.value
		const { color, size, variant } = picked(product, model)
		const sizes = [...product.sizes].sort(bySize)
		const action =
			variant === undefined ? { label: "Not made in this pick", disabled: true }
			: variant.stock === 0 ? { label: "Sold out", disabled: true }
			: { label: "Add to bag", disabled: false }
		// the merchant's photos, else the drawn views; the scroll waits for its width to page by
		const pictures = product.media.length > 0 ? product.media.map((m) => ({ id: m.id, photo: m.url, view: undefined })) : artViews.map((v) => ({ id: v, photo: undefined, view: v }))
		const picture = (p: (typeof pictures)[number]) =>
			p.photo === undefined ? Tile(h, theme, { kind: product.kind, color }, "fill", p.view) : Image(h, { source: { uri: p.photo }, resizeMode: "cover" }).style(s.photo)
		const width = model.gallery
		const hero = h.view.key("gallery").style(s.gallery).prop("testID", "product-gallery").on("layout", ({ layout }) => ProductMessage.MeasuredGallery({ width: layout.width })).children(
			width === 0
				? picture(pictures[0]!)
				: h.scroll.key(`pictures:${color ?? ""}`)
					.prop("horizontal", true)
					.prop("pagingEnabled", true)
					.prop("showsHorizontalScrollIndicator", false)
					.prop("accessibilityLabel", `${product.title}, ${count(pictures.length, "picture")}`)
					.prop("testID", "product-pictures")
					.on("momentumScrollEnd", ({ x }) => ProductMessage.SwipedGallery({ image: Math.round(x / width) }))
					.children(pictures.map((p) => h.view.key(p.id).style({ width }).children(picture(p)))),
			pictures.length > 1 && h.view.style(s.dots).prop("accessibilityLabel", `Picture ${Math.min(model.image, pictures.length - 1) + 1} of ${pictures.length}`).children(
				pictures.map((p, i) => h.view.key(p.id).style({ ...s.dot, ...(i === Math.min(model.image, pictures.length - 1) ? s.dotOn : {}) })),
			),
		)
		const info = [
			h.view.style(s.head).children(
				h.text.style(s.title).prop("role", "heading").children(product.title),
				Price(h, theme, variant === undefined ? priceRange(product) : { min: variant.price, compareAt: variant.compareAt }),
				h.text.style(s.meta).children(product.reviews === 0 ? "No reviews yet" : `${product.rating.toFixed(1)} ★ · ${count(product.reviews, "review")}`),
			),
			product.colors.length > 0 && h.view.style(s.group).children(
				h.text.style(s.label).children(color === null ? "Color" : `Color: ${color}`),
				h.view.style(s.chips).prop("role", "radiogroup").prop("accessibilityLabel", "Color").children(
					product.colors.map((c) => h.view.key(c).children(Chip(h, { label: c, selected: c === color, onPress: ProductMessage.PickedColor({ color: c }) }))),
				),
			),
			sizes.length > 0 && h.view.style(s.group).children(
				h.text.style(s.label).children(size === null ? "Size" : `Size: ${size}`),
				h.view.style(s.chips).prop("role", "radiogroup").prop("accessibilityLabel", "Size").children(
					sizes.map((z) => h.view.key(z).children(Chip(h, { label: z, selected: z === size, onPress: ProductMessage.PickedSize({ size: z }) }))),
				),
			),
			variant !== undefined && variant.stock > 0 && variant.stock <= 3 && h.text.style(s.stock).children(`Only ${variant.stock} left`),
			!action.disabled && variant !== undefined && h.view.style(s.quantity).children(NumberInput(h, {
				key: "quantity", label: "Quantity", value: Math.min(model.quantity, most(variant.stock)), min: 1, max: most(variant.stock),
				onChange: (quantity) => ProductMessage.ChangedQuantity({ quantity: quantity ?? 1 }),
			})),
			Button(h, { label: action.label, tone: "accent", disabled: action.disabled, busy: model.busy, busyLabel: "Adding…", onPress: ProductMessage.PressedAdd(), testID: "add-to-bag" }),
			model.error !== null && h.text.style(s.error).prop("role", "alert").children(model.error),
			h.text.style(s.body).children(product.description),
			product.details.length > 0 && h.view.style(s.group).children(product.details.map((d, i) => h.text.key(`d${i}`).style(s.detail).children(`· ${d}`))),
		]
		const reviews = h.view.key("reviews").style(s.reviews).children(
			h.text.style(s.section).prop("role", "heading").children("Reviews"),
			ReviewSummary(h, {
				reviews: detail.value.reviews.map(summaryReview),
				counts: starCounts(detail.value),
				stars: model.stars,
				onStarsChange: (stars) => ProductMessage.PickedStars({ stars }),
				shown: model.reviews,
				onMore: ProductMessage.PressedMoreReviews(),
				id: "product-reviews",
			}),
		)
		// the bar's title, the product's, fades in once this one is under the bar
		return h.scroll.style(s.screen).contentContainerStyle(s.content).pipe(pageScroll(h, h.props.page)).children(
			layoutOf(h).size === "compact"
				? [hero, ...info, reviews]
				: [h.view.key("wide").style(s.wide).children(h.view.style(s.hero).children(hero), h.view.style(s.info).children(...info)), reviews],
		)
	},
})
