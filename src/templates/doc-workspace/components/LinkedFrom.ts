import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { sx } from "../../../Sx.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "../../../tokens.stylex.ts"
import type { Backlink } from "../domain/Doc.ts"
import { pageHref } from "../routes.ts"
import { formatNumber } from "../../../domain/Format.ts"

// "Linked from" under a page's body: every page that mentions this one, with the words around the
// link, so a link written once is found from both ends. Nothing shows until a page links here.

const styles = stylex.create({
	root: { display: "grid", gap: space.sm, marginTop: space.xxl, paddingTop: space.lg, borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	heading: { margin: 0, color: color.muted, fontSize: font.sm, fontWeight: weight.medium },
	list: { display: "grid", gap: space.xxs, margin: 0, padding: 0, listStyle: "none" },
	link: {
		display: "grid", gridTemplateColumns: "auto minmax(0, 1fr)", columnGap: space.sm, alignItems: "baseline",
		minHeight: { default: `calc(${density.control} + 4px)`, "@media (pointer: coarse)": 44 }, paddingBlock: space.sm, paddingInline: space.sm, borderRadius: corner.control,
		color: color.fg, textDecoration: "none",
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } },
		transitionProperty: "background-color", transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	icon: { flexShrink: 0, width: "1.25em", textAlign: "center" },
	title: { minWidth: 0, fontWeight: weight.medium, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	excerpt: { gridColumn: "2", minWidth: 0, color: color.muted, fontSize: font.sm, lineHeight: 1.5, overflowWrap: "anywhere" },
})

/** The pages that link here; nothing when there are none. */
export const LinkedFrom = <M>(h: Html.H<M>, page: string, links: ReadonlyArray<Backlink>) => {
	if (links.length === 0) return null
	const heading = `linked-from-${page}`
	return h.section.attrs({ "aria-labelledby": heading, ...sx(styles.root) }).children(
		h.h2.attrs({ id: heading, ...sx(styles.heading) }).children(`Linked from ${formatNumber(links.length, "en")} ${links.length === 1 ? "page" : "pages"}`),
		h.ul.attrs(sx(styles.list)).children(links.map((link) => h.li.key(link.id).children(
			h.a.attrs({ href: pageHref(link.id), ...sx(styles.link) }).children(
				h.span.attrs({ "aria-hidden": "true", ...sx(styles.icon) }).children(link.icon ?? "📄"),
				h.span.attrs(sx(styles.title)).children(link.title || "Untitled"),
				link.excerpt !== "" && h.span.attrs(sx(styles.excerpt)).children(link.excerpt),
			),
		))),
	)
}
