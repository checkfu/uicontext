import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../../native/Button.ts"
import { Chip } from "../../../../native/Chip.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { Skeleton } from "../../../../native/Skeleton.ts"
import { layoutOf, layoutSource } from "../../../../native/Layout.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { bySize, count, firstInStock, priceRange, variantFor } from "../../domain/Shop.ts"
import type { Product as ProductRecord } from "../../domain/Store.ts"
import { GetProduct } from "../../queries/GetProduct.ts"
import { Price, Tile } from "./Bits.ts"
import { EditCart } from "../../writes.ts"

// A product on a phone: its tile across the screen, price and reviews, a color and a size to pick,
// and Add to bag. On a tablet the tile sits beside the rest, as in the browser. A pick that isn't
// made or is sold out says so on the button. Added, a toast offers the bag.

const ProductMessage = UiSchema.TaggedEnum({
	PickedColor: { color: Schema.String },
	PickedSize: { size: Schema.String },
	PressedAdd: {},
	SucceededAdd: { title: Schema.String, variant: Schema.String },
	FailedAdd: { reason: Schema.String },
})

const ProductModel = Schema.Struct({
	/** null until the shopper picks: the first variant in stock stands in */
	color: Schema.NullOr(Schema.String),
	size: Schema.NullOr(Schema.String),
	busy: Schema.Boolean,
	error: Schema.NullOr(Schema.String),
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { padding: t.space.xl, gap: t.space.xl, paddingBottom: t.space.xxl * 2 },
	// a tablet: the tile beside what to buy, the pair no wider than reads well
	wide: { flexDirection: "row", alignItems: "flex-start", gap: t.space.xxl, width: "100%", maxWidth: 960, alignSelf: "center" },
	hero: { flex: 1, minWidth: 0 },
	info: { flex: 1, minWidth: 0, gap: t.space.xl },
	head: { gap: t.space.xs },
	title: { ...t.type.pageTitle, color: t.color.fg },
	meta: { ...t.type.meta, color: t.color.muted },
	group: { gap: t.space.sm },
	label: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold },
	chips: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
	stock: { ...t.type.meta, color: t.color.warning },
	error: { ...t.type.meta, color: t.color.danger },
	body: { ...t.type.body, color: t.color.fg },
	detail: { ...t.type.body, color: t.color.muted },
	loading: { padding: t.space.xl, gap: t.space.lg },
} as const))

/** What the shopper has picked, with the first variant in stock filling in what they haven't. */
const picked = (product: ProductRecord, model: { readonly color: string | null; readonly size: string | null }) => {
	const first = firstInStock(product)
	const color = product.colors.length === 0 ? null : (model.color ?? first?.color ?? product.colors[0] ?? null)
	const size = product.sizes.length === 0 ? null : (model.size ?? first?.size ?? product.sizes[0] ?? null)
	return { color, size, variant: variantFor(product, size, color) }
}

export const ProductScreen = Native.component({
	name: "ProductScreen",
	props: Schema.Struct({ handle: Schema.String }),
	model: ProductModel,
	message: ProductMessage,
	reads: { theme: themeSource, layout: layoutSource },
	queries: { detail: { query: GetProduct, args: ({ props }) => ({ handle: props.handle }) } },
}).make({
	init: () => ({ color: null, size: null, busy: false, error: null }),
	update: {
		PickedColor: ($, { color }) => $.evolve({ color, error: null }),
		PickedSize: ($, { size }) => $.evolve({ size, error: null }),
		PressedAdd: ($) => {
			if ($.model.busy || !AsyncResult.isSuccess($.queries.detail)) return $.model
			const { product } = $.queries.detail.value
			const { variant } = picked(product, $.model)
			if (variant === undefined || variant.stock === 0) return $.model
			return $.evolve({ busy: true, error: null }).run(
				EditCart.make({ edit: { _tag: "Add", variant: variant.id, quantity: 1 } }).pipe(Command.match({
					onSuccess: () => ProductMessage.SucceededAdd({ title: product.title, variant: variant.id }),
					onFailure: (e) => ProductMessage.FailedAdd({ reason: e.reason }),
				})),
			)
		},
		SucceededAdd: ($, { title, variant }) => $.evolve({ busy: false }).send(ToastProvider, showToast({ id: `added:${variant}`, title: `Added ${title}`, variant: "success" })),
		FailedAdd: ($, { reason }) => $.evolve({ busy: false, error: reason }),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const detail = h.queries.detail
		if (AsyncResult.isInitial(detail)) return h.view.style(s.loading).children(Skeleton(h, { shape: "rect", height: 240 }), Skeleton(h, { shape: "text", lines: 3 }))
		if (!AsyncResult.isSuccess(detail)) return h.view.style(s.screen).children(EmptyState(h, { title: "Product not found", hint: "It may be gone, or the link is mistyped." }))
		const { product } = detail.value
		const { color, size, variant } = picked(product, model)
		const sizes = [...product.sizes].sort(bySize)
		const action =
			variant === undefined ? { label: "Not made in this pick", disabled: true }
			: variant.stock === 0 ? { label: "Sold out", disabled: true }
			: { label: "Add to bag", disabled: false }
		const hero = Tile(h, theme, { kind: product.kind, color }, "fill")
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
			Button(h, { label: action.label, tone: "accent", disabled: action.disabled, busy: model.busy, busyLabel: "Adding…", onPress: ProductMessage.PressedAdd(), testID: "add-to-bag" }),
			model.error !== null && h.text.style(s.error).prop("role", "alert").children(model.error),
			h.text.style(s.body).children(product.description),
			product.details.length > 0 && h.view.style(s.group).children(product.details.map((d, i) => h.text.key(`d${i}`).style(s.detail).children(`· ${d}`))),
		]
		return h.scroll.style(s.screen).contentContainerStyle(s.content).children(
			layoutOf(h).size === "compact"
				? [hero, ...info]
				: h.view.style(s.wide).children(h.view.style(s.hero).children(hero), h.view.style(s.info).children(...info)),
		)
	},
})
