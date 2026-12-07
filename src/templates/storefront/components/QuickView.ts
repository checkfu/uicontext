import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Button } from "../../../Button.ts"
import { Dialog } from "../../../Dialog.ts"
import { sx } from "../../../Sx.ts"
import { color, corner, font, space, weight } from "../../../tokens.stylex.ts"
import { firstInStock, variantFor } from "../domain/Shop.ts"
import { CartEdit, Product } from "../domain/Store.ts"
import { productHref } from "../routes.ts"
import { RatingDisplay } from "../../../Rating.ts"
import { Price, QuantityStepper } from "./Bits.ts"
import { ProductImage } from "./ProductArt.ts"
import { ProductOptions } from "./ProductOptions.ts"
import { localeOf, localeSource } from "../../../Locale.ts"

// A product over the grid: its picture, price, color, size and quantity, and Add to bag, without
// leaving the list. Mount it with the product's id as its key while it's open, so each product
// starts from its own first color in stock; it asks its parent to close and to change the bag.

const QuickViewMessage = UiSchema.TaggedEnum({
	PickedSize: { size: Schema.String },
	PickedColor: { color: Schema.String },
	UpdatedQuantity: { quantity: Schema.Number },
	ClickedAdd: {},
	RequestedClose: {},
})

export const QuickViewEvents = UiSchema.TaggedEnum({
	RequestedCartEdit: { edit: CartEdit, open: Schema.Boolean },
	RequestedClose: {},
})

const narrow = "@media (max-width: 640px)"
const styles = stylex.create({
	body: { position: "relative", padding: { default: space.xxl, [narrow]: space.xl }, display: "grid", gridTemplateColumns: { default: "minmax(0, 1fr) minmax(0, 1.1fr)", [narrow]: "minmax(0, 1fr)" }, gap: space.xxl },
	media: { aspectRatio: "4 / 5", borderRadius: corner.card, overflow: "hidden", backgroundColor: color.raised, maxBlockSize: { default: null, [narrow]: "38dvh" }, justifySelf: { default: "stretch", [narrow]: "center" } },
	info: { display: "grid", gap: space.xl, alignContent: "start", minInlineSize: 0 },
	head: { display: "grid", gap: space.sm },
	title: { margin: 0, fontSize: font.xl, fontWeight: weight.semibold, letterSpacing: "-0.01em", lineHeight: 1.25, overflowWrap: "anywhere", paddingInlineEnd: space.xxl },
	price: { fontSize: font.lg },
	actions: { display: "flex", gap: space.md, alignItems: "center", flexWrap: "wrap" },
	add: { flexGrow: 1, justifyContent: "center", minInlineSize: "10rem" },
	more: { color: color.fg, fontSize: font.sm, textUnderlineOffset: 3 },
	close: { position: "absolute", insetBlockStart: space.lg, insetInlineEnd: space.lg },
})

export const QuickView = Html.component({
	name: "QuickView",
	props: Schema.Struct({ product: Product }),
	model: Schema.Struct({ size: Schema.NullOr(Schema.String), color: Schema.NullOr(Schema.String), quantity: Schema.Number, tried: Schema.Boolean }),
	message: QuickViewMessage,
	events: QuickViewEvents,
	reads: { locale: localeSource },
}).make({
	init: ($) => {
		const start = firstInStock($.props.product)
		// one size needs no choosing; with several, the shopper picks
		const only = $.props.product.sizes.length === 1 ? $.props.product.sizes[0]! : null
		return { size: only, color: start?.color ?? $.props.product.colors[0] ?? null, quantity: 1, tried: false }
	},
	update: {
		PickedSize: ($, { size }) => $.evolve({ size }),
		PickedColor: ($, { color: c }) => $.evolve({ color: c }),
		UpdatedQuantity: ($, { quantity }) => $.evolve({ quantity }),
		ClickedAdd: ($) => {
			const p = $.props.product
			if (p.sizes.length > 0 && $.model.size === null) return $.evolve({ tried: true })
			const variant = variantFor(p, $.model.size, $.model.color)
			if (variant === undefined || variant.stock === 0) return $.model
			return $.emit(QuickViewEvents.RequestedCartEdit({ edit: { _tag: "Add", variant: variant.id, quantity: $.model.quantity }, open: true }))
				.emit(QuickViewEvents.RequestedClose())
		},
		RequestedClose: ($) => $.emit(QuickViewEvents.RequestedClose()),
	},
	view: (h, model) => {
		const p = h.props.product
		const variant = variantFor(p, model.size, model.color)
		const needsSize = p.sizes.length > 0 && model.size === null
		const out = variant !== undefined && variant.stock === 0
		const shown = variant ?? firstInStock(p)
		return Dialog(h, {
			open: true, size: "lg", onOpenChange: () => QuickViewMessage.RequestedClose(),
			// the product's own heading sits beside its picture; this names the dialog
			title: p.title,
			hideTitle: true,
			children: [
				h.div.attrs(sx(styles.body)).children(
					Button(h, { emphasis: "ghost", iconOnly: true, size: "sm", style: styles.close }).attrs({ "aria-label": "Close" }).on("click", QuickViewMessage.RequestedClose()).children("✕"),
					h.div.attrs(sx(styles.media)).children(ProductImage(h, { kind: p.kind, color: model.color, media: p.media, label: [p.title, model.color].filter(Boolean).join(" in ") })),
					h.div.attrs(sx(styles.info)).children(
						h.div.attrs(sx(styles.head)).children(
							h.p.attrs({ "aria-hidden": "true", ...sx(styles.title) }).children(p.title),
							shown !== undefined && Price(h, { price: shown.price, compareAt: shown.compareAt, style: styles.price }),
							p.reviews > 0 && RatingDisplay(h, { value: p.rating, count: p.reviews, locale: localeOf(h, undefined) ?? "en-US" }),
						),
						ProductOptions(h, {
							id: `quick-${p.id}`, product: p, size: model.size, color: model.color, missingSize: model.tried && needsSize,
							onSize: (size) => QuickViewMessage.PickedSize({ size }), onColor: (c) => QuickViewMessage.PickedColor({ color: c }),
						}),
						h.div.attrs(sx(styles.actions)).children(
							QuantityStepper(h, { label: "Quantity", value: model.quantity, max: Math.max(1, Math.min(variant?.stock ?? 10, 10)), onChange: (quantity) => QuickViewMessage.UpdatedQuantity({ quantity }) }),
							Button(h, { tone: "primary", size: "lg", style: styles.add }).attrs({ "aria-disabled": out ? "true" : undefined, "data-add": "" })
								.on("click", QuickViewMessage.ClickedAdd()).children(out ? "Sold out" : "Add to bag"),
						),
						h.a.attrs({ href: productHref(p.handle, variant?.id), ...sx(styles.more) }).children("See all details"),
					),
				),
			],
		})
	},
})

