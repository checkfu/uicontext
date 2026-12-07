import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { sx } from "../../Sx.ts"
import { color, corner, density, font, space, stroke, weight } from "../../tokens.stylex.ts"
import { rhythm } from "./marketing.stylex.ts"
import { type Action, type Brand, BrandLink } from "./Section.ts"

// The page's foot. `FooterSimple` is one row: the mark, a few links and the small print, wrapping
// on a phone. `FooterLarge` adds a line on the product, columns of links (two to a row on a
// phone), an optional form such as a newsletter, and the legal links along the bottom.

const styles = stylex.create({
	root: {
		containerType: "inline-size",
		boxSizing: "border-box",
		inlineSize: "100%",
		backgroundColor: color.panel,
		color: color.fg,
		fontFamily: font.sans,
		borderBlockStartWidth: stroke.hairline,
		borderBlockStartStyle: "solid",
		borderBlockStartColor: color.line,
	},
	inner: {
		boxSizing: "border-box",
		maxInlineSize: `calc(${rhythm.page} + 2 * ${rhythm.gutter})`,
		marginInline: "auto",
		paddingInline: rhythm.gutter,
	},
	simple: {
		display: "flex",
		flexWrap: "wrap",
		alignItems: "center",
		columnGap: space.xxl,
		rowGap: space.lg,
		paddingBlock: space.xxl,
	},
	links: { display: "flex", flexWrap: "wrap", columnGap: space.xs, rowGap: 0, margin: 0, padding: 0, listStyle: "none" },
	link: {
		display: "inline-flex",
		alignItems: "center",
		minBlockSize: density.control,
		paddingInline: space.sm,
		borderRadius: `calc(${corner.control} - 2px)`,
		fontSize: font.sm,
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		textDecoration: "none",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	columnLink: { paddingInline: 0, marginInline: 0 },
	fine: { margin: 0, fontSize: font.sm, color: color.muted, marginInlineStart: { default: 0, "@container (min-width: 768px)": "auto" } },
	large: {
		display: "grid",
		gap: { default: 40, "@container (min-width: 1024px)": 48 },
		gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 1024px)": "minmax(0, 4fr) minmax(0, 8fr)" },
		paddingBlock: { default: 48, "@container (min-width: 768px)": 64 },
	},
	about: { display: "grid", gap: space.lg, alignContent: "start", justifyItems: "start", maxInlineSize: "24rem" },
	blurb: { margin: 0, fontSize: font.base, lineHeight: 1.6, color: color.muted },
	columns: {
		display: "grid",
		columnGap: space.xxl,
		rowGap: 32,
		gridTemplateColumns: { default: "repeat(2, minmax(0, 1fr))", "@container (min-width: 768px)": "repeat(4, minmax(0, 1fr))" },
	},
	column: { display: "grid", gap: space.sm, alignContent: "start", minInlineSize: 0 },
	columnTitle: { margin: 0, marginBlockEnd: space.xs, fontSize: font.sm, fontWeight: weight.semibold },
	columnLinks: { display: "grid", gap: 0, margin: 0, padding: 0, listStyle: "none" },
	bottom: {
		display: "flex",
		flexWrap: "wrap",
		alignItems: "center",
		columnGap: space.xxl,
		rowGap: space.md,
		paddingBlock: space.xxl,
		borderBlockStartWidth: stroke.hairline,
		borderBlockStartStyle: "solid",
		borderBlockStartColor: color.line,
	},
	legal: { marginInlineStart: { default: `calc(-1 * ${space.sm})`, "@container (min-width: 768px)": "auto" } },
	fineStart: { marginInlineStart: 0 },
	srOnly: { position: "absolute", width: 1, height: 1, overflow: "hidden", clipPath: "inset(50%)", whiteSpace: "nowrap" },
})

const Links = <M>(h: Html.H<M>, label: string, links: ReadonlyArray<Action>, column = false) =>
	h.ul.attrs({ "aria-label": label, ...sx(column ? styles.columnLinks : styles.links) }).children(
		links.map((link) => h.li.key(link.href).children(h.a.attrs({ href: link.href, ...sx(styles.link, column && styles.columnLink) }).children(link.label))),
	)

/** One row: the mark, the links, and the small print. */
export const FooterSimple = <M>(h: Html.H<M>, options: { readonly brand: Brand; readonly links: ReadonlyArray<Action>; readonly fine: string }) =>
	h.footer.attrs(sx(styles.root)).children(
		h.div.attrs(sx(styles.inner, styles.simple)).children(
			BrandLink(h, options.brand),
			h.nav.attrs({ "aria-label": "Footer" }).children(Links(h, "Footer", options.links)),
			h.p.attrs(sx(styles.fine)).children(options.fine),
		),
	)

export interface FooterColumn {
	readonly title: string
	readonly links: ReadonlyArray<Action>
}

/** A line on the product and columns of links, with the legal links and small print at the bottom. */
export const FooterLarge = <M>(
	h: Html.H<M>,
	options: {
		readonly brand: Brand
		readonly blurb: string
		readonly columns: ReadonlyArray<FooterColumn>
		readonly legal: ReadonlyArray<Action>
		readonly fine: string
		/** under the blurb: a newsletter's EmailCapture */
		readonly form?: View.Content<M>
	},
) =>
	h.footer.attrs(sx(styles.root)).children(
		h.h2.attrs(sx(styles.srOnly)).children("Site"),
		h.div.attrs(sx(styles.inner)).children(
			h.div.attrs(sx(styles.large)).children(
				h.div.attrs(sx(styles.about)).children(BrandLink(h, options.brand), h.p.attrs(sx(styles.blurb)).children(options.blurb), options.form),
				h.nav.attrs({ "aria-label": "Footer", ...sx(styles.columns) }).children(
					options.columns.map((column) =>
						h.div.key(column.title).attrs(sx(styles.column)).children(
							h.h3.attrs({ id: `footer-${column.title.toLowerCase().replace(/\W+/gu, "-")}`, ...sx(styles.columnTitle) }).children(column.title),
							Links(h, column.title, column.links, true),
						),
					),
				),
			),
			h.div.attrs(sx(styles.bottom)).children(
				h.p.attrs(sx(styles.fine, styles.fineStart)).children(options.fine),
				h.nav.attrs({ "aria-label": "Legal", ...sx(styles.legal) }).children(Links(h, "Legal", options.legal)),
			),
		),
	)
