import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Skeleton, SkeletonGroup } from "../../../Skeleton.ts"
import { sx, type Style } from "../../../Sx.ts"
import { color, corner, font, space, weight, typography } from "../../../tokens.stylex.ts"

// The product grid and its loading state. The skeleton draws the same boxes a card does (a 4:5
// picture, a title line and a price), so the grid holds still when the products arrive.

const styles = stylex.create({
	// the grid answers its own width: the wrapper is the container its columns ask about
	wrap: { containerType: "inline-size", minInlineSize: 0 },
	grid: {
		display: "grid", columnGap: space.xl, rowGap: 36, minInlineSize: 0,
		gridTemplateColumns: {
			default: "repeat(2, minmax(0, 1fr))",
			"@container (min-width: 640px) and (max-width: 979px)": "repeat(3, minmax(0, 1fr))",
			"@container (min-width: 980px)": "repeat(4, minmax(0, 1fr))",
		},
	},
	gridTight: { columnGap: { default: space.md, "@container (min-width: 640px)": space.xl }, rowGap: { default: space.xxl, "@container (min-width: 640px)": 36 } },
	card: { display: "grid", gap: space.md, alignContent: "start" },
	picture: { aspectRatio: "4 / 5", inlineSize: "100%", borderRadius: corner.card },
	title: { inlineSize: "80%" },
	price: { inlineSize: "30%" },
	section: { display: "grid", gap: space.xl, minInlineSize: 0 },
	sectionHead: { display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: space.lg, flexWrap: "wrap" },
	sectionTitle: { margin: 0, fontSize: font.xl, fontFamily: typography.sectionFamily, fontWeight: typography.sectionWeight, letterSpacing: typography.sectionTracking },
	sectionLink: { color: color.fg, fontSize: font.sm, fontWeight: weight.medium, textUnderlineOffset: 3, borderRadius: `calc(${corner.control} - 2px)` },
})

/** Wrap rows in a container that queries its own width: 4, 3 or 2 across. */
export const ProductGrid = <M>(h: Html.H<M>, label: string) =>
	h.div.attrs({ role: "list", "aria-label": label, ...sx(styles.grid, styles.gridTight) }).forward((grid) => h.div.attrs(sx(styles.wrap)).children(grid))

export const GridItem = <M>(h: Html.H<M>, key: string) => h.div.key(key).attrs({ role: "listitem" })

export const GridSkeleton = <M>(h: Html.H<M>, count: number, label = "Loading products") =>
	SkeletonGroup(h, { label }).children(
		h.div.attrs(sx(styles.wrap)).children(h.div.attrs(sx(styles.grid, styles.gridTight)).children(Array.from({ length: count }, (_, i) =>
			h.div.key(String(i)).attrs(sx(styles.card)).children(
				Skeleton(h, { style: styles.picture }),
				Skeleton(h, { text: "base", style: styles.title }),
				Skeleton(h, { text: "sm", style: styles.price }),
			)))),
	)

export const Section = <M, const C extends View.Input<M, unknown>>(h: Html.H<M>, options: { readonly id: string; readonly title: string; readonly link?: { readonly href: string; readonly label: string }; readonly children: C; readonly style?: Style }) =>
	h.section.attrs({ "aria-labelledby": options.id, ...sx(styles.section, options.style) }).children(
		h.div.attrs(sx(styles.sectionHead)).children(
			h.h2.attrs({ id: options.id, ...sx(styles.sectionTitle) }).children(options.title),
			options.link !== undefined && h.a.attrs({ href: options.link.href, ...sx(styles.sectionLink) }).children(options.link.label),
		),
		options.children,
	)
