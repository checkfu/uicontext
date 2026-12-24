import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../agent/Agent.ts"
import { frame } from "../../../AppFrame.ts"
import { Badge } from "../../../Badge.ts"
import { Breadcrumbs } from "../../../Breadcrumbs.ts"
import { Button } from "../../../Button.ts"
import { DescriptionList } from "../../../DescriptionList.ts"
import { formatNumber } from "../../../domain/Format.ts"
import { localeOf, localeSource } from "../../../Locale.ts"
import { NumberInput } from "../../../NumberInput.ts"
import { QueryView } from "../../../QueryView.ts"
import { RadioGroup } from "../../../RadioGroup.ts"
import { Skeleton, SkeletonGroup } from "../../../Skeleton.ts"
import { SwatchPicker } from "../../../SwatchPicker.ts"
import { sx } from "../../../Sx.ts"
import { color, corner, font, leading, space, stroke, weight } from "../../../tokens.stylex.ts"
import { Reload } from "../../shared/Reload.ts"
import { ProductArt } from "../components/ProductArt.ts"
import { page } from "../components/shopStyles.ts"
import { BasketLine, MOST, quantityOf } from "../domain/Basket.ts"
import { priceText } from "../domain/Money.ts"
import { categoryLabel, type Product, stockOf, variantFor } from "../domain/Product.ts"
import { GetBasket } from "../queries/GetBasket.ts"
import { GetProduct } from "../queries/GetProduct.ts"
import { basketHref, catalogHref, ShopRoute } from "../routes.ts"
import { ShopLive } from "../services/Shop.ts"

// `/products/:id?color=&size=`: one product. The color and size are in the URL, so a link opens on
// the ones it was copied with. "2 in your basket" is read from the basket rather than remembered
// here: it appears with the optimistic add and goes again on its own if the shop refuses.

export const ProductPageMessage = UiSchema.TaggedEnum({
	PickedColor: { color: Schema.String },
	PickedSize: { size: Schema.String },
	UpdatedQuantity: { quantity: Schema.NullOr(Schema.Finite) },
	ClickedAdd: {},
	ClickedRetry: {},
	ClickedBack: {},
})
type ProductPageMessage = typeof ProductPageMessage.Type

export const ProductPageEvents = UiSchema.TaggedEnum({
	/** put this in the basket; the root does, so its answer finds the person wherever they've gone */
	RequestedAdd: { line: BasketLine },
})

const Options = Schema.Struct({ color: Schema.optional(Schema.String), size: Schema.optional(Schema.String) })
const ProductPageProps = Schema.Struct({ id: Schema.String, search: Options })
const ProductPageModel = Schema.Struct({ quantity: Schema.NullOr(Schema.Int) })

const ProductPageAgent = Agent.contract({
	component: "ProductPage",
	message: ProductPageMessage,
	id: () => "shop-product",
	label: () => "Product",
	snapshot: {
		schema: Schema.Struct({ id: Schema.String, color: Schema.optional(Schema.String), size: Schema.optional(Schema.String), quantity: Schema.NullOr(Schema.Int) }),
		from: (model: typeof ProductPageModel.Type, props: typeof ProductPageProps.Type) => ({ id: props.id, ...props.search, quantity: model.quantity }),
	},
	actions: {
		PickedColor: { description: "Pick a color, by its id, such as slate" },
		PickedSize: { description: "Pick a size, as the page names it" },
		UpdatedQuantity: { description: "Set how many to add" },
		ClickedAdd: { description: "Add the picked color, size and quantity to the basket" },
	},
})

/** What the picked options and quantity put in the basket; null when there are none left to add. */
const choiceOf = (product: Product, search: typeof Options.Type, quantity: number | null, inBasket: (variant: string) => number) => {
	const variant = variantFor(product, search)
	const finish = product.colors.find((c) => c.id === variant?.color)
	if (variant === undefined || finish === undefined) return undefined
	const held = inBasket(variant.id)
	const room = Math.max(0, Math.min(variant.left, MOST) - held)
	const wanted = Math.max(1, Math.min(quantity ?? 1, Math.max(1, room)))
	const line: BasketLine = { variant: variant.id, product: product.id, name: product.name, art: product.art, color: finish, size: variant.size, price: product.price, quantity: wanted, left: variant.left }
	return { variant, finish, held, room, wanted, line }
}

export const ProductPageNoDeps = Html.component({
	name: "ProductPage",
	props: ProductPageProps,
	model: ProductPageModel,
	message: ProductPageMessage,
	events: ProductPageEvents,
	reads: { locale: localeSource },
	queries: {
		product: { query: GetProduct, args: ({ props }) => ({ id: props.id }) },
		basket: { query: GetBasket, args: () => ({}) },
	},
}).make({
	init: () => ({ quantity: 1 }),
	subscriptions: ($) => [ProductPageAgent($)],
	update: {
		// options replace the URL: Back goes to the results, not through every color tried
		PickedColor: ($, { color }) => $.run(Router.patchSearch(ShopRoute, ShopRoute.Product({ params: { id: $.props.id }, search: $.props.search }), { color }).pipe(Command.asNoop)),
		PickedSize: ($, { size }) => $.run(Router.patchSearch(ShopRoute, ShopRoute.Product({ params: { id: $.props.id }, search: $.props.search }), { size }).pipe(Command.asNoop)),
		UpdatedQuantity: ($, { quantity }) => $.evolve({ quantity: quantity === null ? null : Math.max(1, Math.min(MOST, Math.round(quantity))) }),
		ClickedAdd: ($) => {
			const product = $.queries.product
			const basket = AsyncResult.getOrElse($.queries.basket, () => ({ lines: [] }))
			const choice = AsyncResult.isSuccess(product) ? choiceOf(product.value, $.props.search, $.model.quantity, (id) => quantityOf(basket, id)) : undefined
			return choice === undefined || choice.room === 0 ? $.model : $.evolve({ quantity: 1 }).emit(ProductPageEvents.RequestedAdd({ line: choice.line }))
		},
		ClickedRetry: ($) => $.run(Reload.make()),
		ClickedBack: ($) => $.run(Router.push(ShopRoute, ShopRoute.Catalog({ search: {} })).pipe(Command.asNoop)),
	},
	view: (h, model) => {
		const locale = localeOf(h, undefined) ?? "en-US"
		const basket = AsyncResult.getOrElse(h.queries.basket, () => ({ lines: [] }))
		return h.div.attrs(sx(frame.page)).children(h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(page.body)).children(
			QueryView(h, h.queries.product, {
				label: "Loading the product",
				fill: true,
				loading: () => SkeletonGroup(h, { label: "Loading the product", style: styles.layout }).children(
					Skeleton(h, { style: styles.artHolder }),
					h.span.attrs(sx(styles.info)).children(Skeleton(h, { text: "xxl", style: styles.titleHolder }), Skeleton(h, { text: "lg", style: styles.priceHolder }), Skeleton(h, { lines: 4 })),
				),
				copy: {
					Unreachable: "Couldn’t load this product.",
					ProductNotFound: { sentence: "We don’t sell this", nextStep: "The link may be old, or the product has been withdrawn.", action: "See everything we sell" },
				},
				retry: ProductPageMessage.ClickedRetry(),
				recover: { ProductNotFound: ProductPageMessage.ClickedBack() },
				ready: (product) => {
					const choice = choiceOf(product, h.props.search, model.quantity, (id) => quantityOf(basket, id))
					const stock = stockOf(choice?.variant.left ?? 0)
					const sizeLeft = (size: string) => product.variants.find((v) => v.color === choice?.variant.color && v.size === size)?.left ?? 0
					return [
						Breadcrumbs(h, {
							key: "trail",
							props: { trail: [{ id: "shop", label: "Everything", href: catalogHref() }, { id: "category", label: categoryLabel[product.category], href: catalogHref({ category: product.category }) }, { id: "product", label: product.name }] },
						}),
						h.article.attrs({ "aria-labelledby": "product-name", ...sx(styles.layout) }).children(
							ProductArt(h, { art: product.art, color: choice?.finish, soldOut: choice?.variant.left === 0, style: styles.art }),
							h.div.attrs(sx(styles.info)).children(
								h.div.attrs(sx(styles.head)).children(
									h.h1.attrs({ id: "product-name", dir: "auto", ...sx(page.title) }).children(product.name),
									product.blurb !== "" && h.p.attrs({ dir: "auto", ...sx(page.note, styles.anywhere) }).children(product.blurb),
									h.p.attrs(sx(styles.price)).children(product.price === 0 ? "Free" : priceText(product.price, locale)),
								),
								SwatchPicker(h, {
									name: "product-color", size: "lg", label: choice === undefined ? "Color" : `Color: ${choice.finish.name}`,
									swatches: product.colors.map((c) => ({ value: c.value, name: c.name })),
									value: choice?.finish.value ?? null,
									onChange: (value) => ProductPageMessage.PickedColor({ color: product.colors.find((c) => c.value === value)?.id ?? "" }),
								}),
								product.sizes.length > 0 && RadioGroup(h, {
									id: "product-size", key: "size", label: "Size", orientation: "horizontal", value: choice?.variant.size ?? null,
									options: product.sizes.map((size) => ({ value: size, label: sizeLeft(size) === 0 ? `${size} (sold out)` : size })),
									onChange: (size) => ProductPageMessage.PickedSize({ size }),
								}),
								h.div.attrs({ role: "status" }).children(Badge(h, { tone: stock.tone, dot: true }).children(stock.text)),
								choice !== undefined && choice.variant.left > 0 && h.div.attrs(sx(styles.buy)).children(
									NumberInput(h, {
										key: "quantity", label: "Quantity", scrub: false, value: model.quantity === null ? null : choice.wanted, min: 1, max: Math.max(1, choice.room), disabled: choice.room === 0,
										format: { maximumFractionDigits: 0 }, style: styles.quantity, onChange: (quantity) => ProductPageMessage.UpdatedQuantity({ quantity }),
									}),
									Button(h, { tone: "primary", size: "lg", style: styles.add }).disabled(choice.room === 0).on("click", ProductPageMessage.ClickedAdd()).children(
										choice.room === 0 ? "No more to add" : `Add to basket, ${priceText(product.price * choice.wanted, locale)}`,
									),
								),
								choice?.variant.left === 0 && h.p.attrs(sx(page.note)).children(product.variants.some((v) => v.left > 0) ? "This one is gone for now. Another color or size is in stock." : "Every color and size is gone for now."),
								h.p.attrs({ role: "status", ...sx(styles.held) }).children(choice !== undefined && choice.held > 0 && [
									`${formatNumber(choice.held, locale)} in your basket. `,
									h.a.attrs({ href: basketHref(), ...sx(styles.link) }).children("View basket"),
								]),
								h.p.attrs({ dir: "auto", ...sx(styles.about) }).children(product.about),
								DescriptionList(h, { label: "Details", items: product.facts.map(({ term, value }) => ({ term, value })) }),
							),
						),
					]
				},
			}),
		)))
	},
})

const wide = "@container (max-width: 759px)"
const styles = stylex.create({
	layout: { display: "grid", alignItems: "start", columnGap: 40, rowGap: space.xl, gridTemplateColumns: { default: "minmax(0, 1fr) minmax(0, 1fr)", [wide]: "minmax(0, 1fr)" } },
	// on a phone the picture leaves room for the name and price on the first screen
	art: { inlineSize: "100%", maxBlockSize: { default: null, [wide]: 300 }, aspectRatio: { default: "1", [wide]: "auto" }, blockSize: { default: null, [wide]: 300 } },
	info: { display: "grid", alignContent: "start", gap: space.xl, minInlineSize: 0 },
	head: { display: "grid", gap: space.sm },
	anywhere: { overflowWrap: "anywhere" },
	price: { margin: 0, fontSize: font.xl, fontWeight: weight.medium, lineHeight: leading.title, fontVariantNumeric: "tabular-nums", overflowWrap: "anywhere" },
	buy: { display: "flex", flexWrap: "wrap", alignItems: "end", gap: space.lg },
	quantity: { inlineSize: 140 },
	add: { flexGrow: 1 },
	held: { margin: 0, fontSize: font.sm, lineHeight: leading.body, minBlockSize: "1lh" },
	link: { color: color.accent, borderRadius: corner.tag, outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: stroke.focusGap },
	about: { margin: 0, fontSize: font.prose, lineHeight: leading.prose, overflowWrap: "anywhere" },
	artHolder: { inlineSize: "100%", aspectRatio: "1", blockSize: "auto", borderRadius: corner.card },
	titleHolder: { inlineSize: "80%" },
	priceHolder: { inlineSize: "30%" },
})

export const ProductPage = ProductPageNoDeps.pipe(Component.provide(Layer.mergeAll(GetProduct.layer, GetBasket.layer).pipe(Layer.provide(ShopLive))))
