import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { sx } from "../../../Sx.ts"
import { color, corner, elevation, font, motion, space } from "../../../tokens.stylex.ts"
import { inStock, isOnSale, priceRange, stockOf } from "../domain/Shop.ts"
import type { Product } from "../domain/Store.ts"
import { productHref } from "../routes.ts"
import { RatingDisplay } from "../../../Rating.ts"
import { Dot, Price } from "./Bits.ts"
import { ProductImage } from "./ProductArt.ts"
import { cardMarker } from "./shop.stylex.ts"
import { iconStroke } from "../../../IconStroke.ts"

// A product in a grid: its picture (a second view on hover, where there's a pointer to hover with),
// a sale or sold-out mark, the title, the price, its colors and its rating. Quick view opens the
// product over the grid; on touch screens the button always shows, since nothing hovers.

const fine = "@media (hover: hover) and (pointer: fine)"

const styles = stylex.create({
	card: { position: "relative", display: "grid", gap: space.md, alignContent: "start", minInlineSize: 0 },
	frame: { position: "relative" },
	media: {
		position: "relative", display: "block", aspectRatio: "4 / 5", overflow: "hidden", borderRadius: corner.card, backgroundColor: color.raised,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` }, outlineOffset: 2,
	},
	layer: { position: "absolute", inset: 0 },
	// the second view fades in over the first on hover; touch never sees it
	alt: {
		opacity: { default: 0, [stylex.when.ancestor(":hover", cardMarker)]: { default: null, "@media (hover: hover) and (pointer: fine)": 1 }, "@media (hover: none)": 0 },
		transitionProperty: "opacity", transitionDuration: motion.slow, transitionTimingFunction: motion.easeOut,
	},
	badge: {
		position: "absolute", insetBlockStart: space.md, insetInlineStart: space.md, paddingInline: space.md, blockSize: 22, display: "inline-flex", alignItems: "center",
		borderRadius: corner.pill, fontSize: font.xs, fontWeight: 600, letterSpacing: "0.01em", backgroundColor: color.panel, color: color.fg, boxShadow: elevation.card,
	},
	// deepened so white text reads at 4.5:1 in both schemes (the dark danger tone is light)
	badgeSale: { backgroundColor: `color-mix(in srgb, ${color.danger} 65%, black)`, color: "white" },
	quick: {
		position: "absolute", insetBlockEnd: space.md, insetInlineEnd: space.md, insetInlineStart: { default: null, [fine]: space.md },
		display: "inline-flex", alignItems: "center", justifyContent: "center", gap: space.sm, blockSize: { default: 40, [fine]: 36 }, minInlineSize: 40,
		paddingInline: { default: 0, [fine]: space.lg }, borderWidth: 0, borderRadius: { default: corner.pill, [fine]: corner.control },
		backgroundColor: color.overlay, color: color.fg, boxShadow: elevation.raised, fontFamily: "inherit", fontSize: font.sm, fontWeight: 500, cursor: "pointer",
		opacity: { default: 0, [stylex.when.ancestor(":hover", cardMarker)]: { default: null, "@media (hover: hover) and (pointer: fine)": 1 }, ":focus-visible": 1, "@media (hover: none)": 1 },
		transform: { default: `translateY(${motion.shift})`, [stylex.when.ancestor(":hover", cardMarker)]: { default: null, "@media (hover: hover) and (pointer: fine)": "none" }, ":focus-visible": "none", "@media (hover: none)": "none" },
		transitionProperty: "opacity, transform", transitionDuration: motion.base, transitionTimingFunction: motion.easeOut,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` }, outlineOffset: 2,
	},
	quickLabel: { display: { default: "none", [fine]: "inline" } },
	quickIcon: { display: { default: "block", [fine]: "none" } },
	meta: { display: "grid", gap: space.xs, minInlineSize: 0 },
	title: {
		color: color.fg, textDecoration: "none", fontSize: font.base, fontWeight: 500, lineHeight: 1.35, overflowWrap: "anywhere",
		display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` }, borderRadius: corner.tag,
	},
	row: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md, flexWrap: "wrap", fontSize: font.sm },
	dots: { display: "flex", alignItems: "center", gap: space.xs, color: color.muted, fontSize: font.xs },
	low: { color: color.warning, fontSize: font.xs },
	out: { opacity: 0.55 },
})

export interface CardOptions<M> {
	readonly product: Product
	/** opens quick view; the button hides without it */
	readonly onQuickView?: M
	/** loads its picture early: the first row of a grid */
	readonly eager?: boolean
}

export const ProductCard = <M>(h: Html.H<M>, options: CardOptions<M>) => {
	const { product } = options
	const range = priceRange(product)
	const available = inStock(product)
	const stock = stockOf(product)
	const first = product.colors[0] ?? null
	const second = product.colors.length > 1 ? product.colors[1]! : first
	const link = productHref(product.handle)
	return h.article.attrs({ ...sx(styles.card, cardMarker), "aria-label": product.title, "data-card": "" }).children(
		h.div.attrs(sx(styles.frame)).children(h.a.attrs({ href: link, tabindex: "-1", "aria-hidden": "true", ...sx(styles.media) }).children(
			h.span.attrs(sx(styles.layer, !available && styles.out)).children(ProductImage(h, { kind: product.kind, color: first, media: product.media })),
			product.media.length === 0 && h.span.attrs({ "data-alt": "", ...sx(styles.layer, styles.alt) }).children(ProductImage(h, { kind: product.kind, color: second, view: "angle" })),
			!available
				? h.span.attrs(sx(styles.badge)).children("Sold out")
				: isOnSale(product) && h.span.attrs(sx(styles.badge, styles.badgeSale)).children("Sale"),
		),
		options.onQuickView !== undefined && h.button.attrs({ type: "button", "aria-label": `Quick view: ${product.title}`, "data-quick": "", ...sx(styles.quick) })
			.on("click", options.onQuickView)
			.children(
				h.span.attrs(sx(styles.quickLabel)).children("Quick view"),
				h.svg.attrs({ width: "18", height: "18", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round", "aria-hidden": "true", ...sx(iconStroke.w180, styles.quickIcon) })
					.children(h.path.attrs({ d: "M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" })),
			),
		),
		h.div.attrs(sx(styles.meta)).children(
			h.a.attrs({ href: link, ...sx(styles.title) }).children(product.title),
			h.div.attrs(sx(styles.row)).children(
				Price(h, { price: range.min, compareAt: range.compareAt, from: range.min !== range.max }),
				product.reviews > 0 && RatingDisplay(h, { value: product.rating, count: product.reviews, locale: "en-US" }),
			),
			h.div.attrs(sx(styles.row)).children(
				product.colors.length > 1 && h.span.attrs({ role: "img", "aria-label": `${product.colors.length} colors`, ...sx(styles.dots) }).children(
					product.colors.slice(0, 5).map((c) => h.span.key(c).children(Dot(h, c))),
					product.colors.length > 5 && h.span.attrs({ "aria-hidden": "true" }).children(`+${product.colors.length - 5}`),
				),
				available && stock > 0 && stock <= 3 && h.span.attrs(sx(styles.low)).children(`Only ${stock} left`),
			),
		),
	)
}
