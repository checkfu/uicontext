import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { formatMoney, formatNumber } from "./domain/Format.ts"
import { iconStroke } from "./IconStroke.ts"
import { productCardMarker } from "./productCard.stylex.ts"
import { RatingDisplay } from "./Rating.ts"
import { type Style, sx } from "./Sx.ts"
import { color, corner, density, elevation, font, motion, space, weight } from "./tokens.stylex.ts"
import { countLabel, currencyOf, labels, localeOf } from "./Locale.ts"
import { productCardLabels } from "./locale/en/productCard.ts"

const { t } = labels(productCardLabels)

// ProductCard: a product in a grid or a row: its picture (a second view on hover, where there's a
// pointer to hover with), a Sale or Sold out mark, the title, the price with what it was, its colors,
// its rating and how few are left. Quick view and Add answer from the card; on a touch screen they
// always show, since nothing hovers.
//
//   ProductCard(h, { title: p.title, href: `/products/${p.handle}`, image: h.img.attrs({ src: p.image, alt: "" }),
//     price: 48, compareAt: 64, rating: { value: 4.6, count: 1284 }, onAdd: Msg.ClickedAdd({ id: p.id }) })
//
// The card links to the product twice, from its picture and its title; only the title is a Tab stop.

const fine = "@media (hover: hover) and (pointer: fine)"

const styles = stylex.create({
	card: { position: "relative", display: "grid", gap: space.md, alignContent: "start", minInlineSize: 0 },
	frame: { position: "relative" },
	media: {
		position: "relative",
		display: "block",
		aspectRatio: "4 / 5",
		overflow: "hidden",
		borderRadius: corner.card,
		backgroundColor: color.raised,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: 2,
	},
	square: { aspectRatio: "1" },
	layer: { position: "absolute", inset: 0, display: "grid" },
	// the second view fades in over the first on hover; touch never sees it
	alt: {
		opacity: { default: 0, [stylex.when.ancestor(":hover", productCardMarker)]: { default: null, "@media (hover: hover) and (pointer: fine)": 1 }, "@media (hover: none)": 0 },
		transitionProperty: "opacity",
		transitionDuration: motion.slow,
		transitionTimingFunction: motion.easeOut,
	},
	badge: {
		position: "absolute",
		insetBlockStart: space.md,
		insetInlineStart: space.md,
		paddingInline: space.md,
		blockSize: 22,
		display: "inline-flex",
		alignItems: "center",
		borderRadius: corner.pill,
		fontSize: font.xs,
		fontWeight: weight.semibold,
		letterSpacing: "0.01em",
		backgroundColor: color.panel,
		color: color.fg,
		boxShadow: elevation.card,
	},
	// deepened so white text reads at 4.5:1 in both schemes (the dark danger tone is light)
	badgeSale: { backgroundColor: `color-mix(in srgb, ${color.danger} 65%, black)`, color: "white" },
	actions: {
		position: "absolute",
		insetBlockEnd: space.md,
		insetInlineEnd: space.md,
		insetInlineStart: { default: null, [fine]: space.md },
		display: "flex",
		justifyContent: "flex-end",
		gap: space.sm,
	},
	action: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		flexGrow: { default: 0, [fine]: 1 },
		gap: space.sm,
		blockSize: { default: density.control, [fine]: `calc(${density.control} + 4px)` },
		minInlineSize: 44,
		paddingInline: { default: 0, [fine]: space.lg },
		borderWidth: 0,
		borderRadius: { default: corner.pill, [fine]: corner.control },
		backgroundColor: color.overlay,
		color: color.fg,
		boxShadow: elevation.raised,
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: weight.medium,
		whiteSpace: "nowrap",
		cursor: { default: "pointer", ":disabled": "default" },
		opacity: { default: 0, [stylex.when.ancestor(":hover", productCardMarker)]: { default: null, "@media (hover: hover) and (pointer: fine)": 1 }, ":focus-visible": 1, "@media (hover: none)": 1 },
		transform: {
			default: `translateY(${motion.shift})`,
			[stylex.when.ancestor(":hover", productCardMarker)]: { default: null, "@media (hover: hover) and (pointer: fine)": "none" },
			":focus-visible": "none",
			"@media (hover: none)": "none",
			":active:not(:disabled)": `scale(${motion.press})`,
		},
		transitionProperty: "opacity, transform",
		transitionDuration: motion.base,
		transitionTimingFunction: motion.easeOut,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: 2,
	},
	// an add that's under way stays in view, so its "Adding…" can be seen
	busy: { opacity: 1, transform: "none" },
	primary: { backgroundColor: color.accent, color: color.accentFg },
	label: { display: { default: "none", [fine]: "inline" } },
	icon: { display: { default: "block", [fine]: "none" } },
	meta: { display: "grid", gap: space.xs, minInlineSize: 0 },
	title: {
		color: color.fg,
		textDecoration: "none",
		fontSize: font.base,
		fontWeight: weight.medium,
		lineHeight: 1.35,
		overflowWrap: "anywhere",
		// the clamp clips anything drawn outside, so on a touch screen the link grows by padding
		paddingBlock: { default: 0, "@media (pointer: coarse)": "max(0px, calc((44px - 1lh) / 2))" },
		display: "-webkit-box",
		WebkitLineClamp: 2,
		WebkitBoxOrient: "vertical",
		overflow: "hidden",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		borderRadius: corner.tag,
	},
	row: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md, flexWrap: "wrap", fontSize: font.sm },
	price: { display: "inline-flex", alignItems: "baseline", flexWrap: "wrap", columnGap: space.sm, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	now: { color: color.fg, fontWeight: weight.medium },
	sale: { color: color.danger },
	was: { color: color.faint, textDecorationLine: "line-through", fontSize: "0.9em" },
	dots: { display: "flex", alignItems: "center", gap: space.xs, color: color.muted, fontSize: font.xs },
	dot: { inlineSize: 12, blockSize: 12, borderRadius: "50%", boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${color.fg} 18%, transparent)` },
	low: { color: color.warning, fontSize: font.xs },
	out: { opacity: 0.55 },
	hidden: { position: "absolute", inlineSize: 1, blockSize: 1, overflow: "hidden", clipPath: "inset(50%)", whiteSpace: "nowrap" },
})

const values = stylex.create({ dot: (fill: string) => ({ backgroundColor: fill }) })

export interface ProductCardColor {
	/** read out and shown on hover: "Moss" */
	readonly name: string
	/** any CSS color */
	readonly value: string
}

export interface ProductCardOptions<M> {
	/** the product's name; it names the card and links to the product */
	readonly title: string
	/** the product's page */
	readonly href: string
	/** the picture, filling a 4:5 box: an `img` with an empty alt, since the title names it */
	readonly image: View.Content<M>
	/** a second view that fades in on hover */
	readonly hoverImage?: View.Content<M>
	/** a square picture instead of a 4:5 one */
	readonly square?: boolean
	/** the price, in the currency's whole units: 48 or 47.5 */
	readonly price: number
	/** what it cost before a sale; a higher one marks it Sale */
	readonly compareAt?: number | null
	/** the price is the lowest of several: "From $48" */
	readonly from?: boolean
	/** the currency; the provider's, else USD */
	readonly currency?: string
	readonly rating?: { readonly value: number; readonly count: number }
	readonly colors?: ReadonlyArray<ProductCardColor>
	/** how many are left; under 4 says "Only 2 left" */
	readonly stock?: number
	readonly soldOut?: boolean
	/** opens a quick look over the page; the button hides without it */
	readonly onQuickView?: M
	/** adds it to the cart from the card; the button hides without it, and when sold out */
	readonly onAdd?: M
	/** the add is under way */
	readonly adding?: boolean
	readonly locale?: string
	readonly style?: Style
}

const eye = <M>(h: Html.H<M>) =>
	h.svg.attrs({ width: "18", height: "18", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round", "aria-hidden": "true", ...sx(iconStroke.w180, styles.icon) })
		.children(h.path.attrs({ d: "M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" }))

const plus = <M>(h: Html.H<M>) =>
	h.svg.attrs({ width: "18", height: "18", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round", "aria-hidden": "true", ...sx(iconStroke.w180, styles.icon) })
		.children(h.path.attrs({ d: "M12 5v14M5 12h14" }))

/** A product in a grid: picture, marks, title, price, colors, rating, and Quick view and Add. */
export const ProductCard = <M>(h: Html.H<M>, options: ProductCardOptions<M>) => {
	const locale = localeOf(h, options.locale)
	const currency = currencyOf(h, options.currency) ?? "USD"
	const money = (n: number) => formatMoney(n, currency, Number.isInteger(n) ? { maximumFractionDigits: 0 } : {}, locale)
	const sale = options.compareAt !== undefined && options.compareAt !== null && options.compareAt > options.price
	const soldOut = options.soldOut === true
	const colors = options.colors ?? []
	const stock = options.stock
	const shown = options.from === true ? t(h, "productCard.from", { price: money(options.price) }) : money(options.price)
	return h.article.attrs({ "aria-label": options.title, ...sx(styles.card, productCardMarker, options.style) }).children(
		h.div.attrs(sx(styles.frame)).children(
			// the picture repeats the title's link for the pointer; the title is the one a keyboard reaches
			h.a.attrs({ href: options.href, tabindex: "-1", "aria-hidden": "true", ...sx(styles.media, options.square && styles.square) }).children(
				h.span.attrs(sx(styles.layer, soldOut && styles.out)).children(options.image),
				options.hoverImage !== undefined && h.span.attrs(sx(styles.layer, styles.alt)).children(options.hoverImage),
				soldOut
					? h.span.attrs(sx(styles.badge)).children(t(h, "productCard.soldOut"))
					: sale && h.span.attrs(sx(styles.badge, styles.badgeSale)).children(t(h, "productCard.sale")),
			),
			(options.onQuickView !== undefined || (options.onAdd !== undefined && !soldOut)) &&
				h.div.attrs(sx(styles.actions)).children(
					options.onQuickView !== undefined &&
						h.button
							.attrs({ type: "button", "aria-label": t(h, "productCard.quickViewOf", { title: options.title }), ...sx(styles.action) })
							.on("click", options.onQuickView)
							.children(h.span.attrs({ "aria-hidden": "true", ...sx(styles.label) }).children(t(h, "productCard.quickView")), eye(h)),
					options.onAdd !== undefined && !soldOut &&
						h.button
							.attrs({
								type: "button",
								"aria-label": options.adding === true ? t(h, "productCard.adding") : t(h, "productCard.addOf", { title: options.title }),
								"aria-busy": options.adding === true ? "true" : undefined,
								...sx(styles.action, styles.primary, options.adding && styles.busy),
							})
							.disabled(options.adding === true)
							.on("click", options.onAdd)
							.children(h.span.attrs({ "aria-hidden": "true", ...sx(styles.label) }).children(options.adding === true ? t(h, "productCard.adding") : t(h, "productCard.add")), plus(h)),
				),
		),
		h.div.attrs(sx(styles.meta)).children(
			h.a.attrs({ href: options.href, dir: "auto", ...sx(styles.title) }).children(options.title),
			h.div.attrs(sx(styles.row)).children(
				h.span.attrs(sx(styles.price)).children(
					h.span.attrs(sx(styles.now, sale && styles.sale)).children(sale && h.span.attrs(sx(styles.hidden)).children(`${t(h, "productCard.salePrice")} `), shown),
					sale && h.s.attrs(sx(styles.was)).children(h.span.attrs(sx(styles.hidden)).children(`${t(h, "productCard.was")} `), money(options.compareAt!)),
				),
				options.rating !== undefined && options.rating.count > 0 &&
					h.span.children(
						h.span.attrs({ "aria-hidden": "true" }).children(RatingDisplay(h, { value: options.rating.value, count: options.rating.count, ...(locale === undefined ? {} : { locale }) })),
						h.span.attrs(sx(styles.hidden)).children(
							t(h, "productCard.rated", { score: formatNumber(options.rating.value, locale, { maximumFractionDigits: 1 }), count: countLabel(h, options.rating.count, "rating", locale) }),
						),
					),
			),
			(colors.length > 1 || (!soldOut && stock !== undefined && stock > 0 && stock <= 3)) &&
				h.div.attrs(sx(styles.row)).children(
					colors.length > 1 &&
						h.span.attrs({ role: "img", "aria-label": t(h, "productCard.colors", { count: countLabel(h, colors.length, "color", locale), names: colors.slice(0, 5).map((c) => c.name).join(", ") }), ...sx(styles.dots) }).children(
							colors.slice(0, 5).map((c) => h.span.key(c.name).attrs({ title: c.name, ...sx(styles.dot, values.dot(c.value)) })),
							colors.length > 5 && h.span.attrs({ "aria-hidden": "true" }).children(`+${formatNumber(colors.length - 5, locale)}`),
						),
					!soldOut && stock !== undefined && stock > 0 && stock <= 3 && h.span.attrs(sx(styles.low)).children(t(h, "productCard.onlyLeft", { n: formatNumber(stock, locale) })),
				),
		),
	)
}
