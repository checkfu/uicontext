import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { sx } from "../../src/Sx.ts"
import { color, family, leading, motion, tracking, weight } from "../../src/tokens.stylex.ts"
import { tone } from "./site.stylex.ts"

// The docs' type: page, title, lede, sections and the running text in them. Pieces shown on a page
// keep their own styles; these reach only the elements the site renders.

const PHONE = "@media (max-width: 48rem)"
const NARROW = "@media (max-width: 28rem)"
const HOVER = "@media (hover: hover) and (pointer: fine)"
const measure = "42rem"

export const prose = stylex.create({
	page: { minWidth: 0, maxWidth: "48rem", display: "grid", alignContent: "start", gap: { default: "3rem", [PHONE]: "2.5rem" } },
	componentPage: { maxWidth: "52rem" },
	widePage: { maxWidth: "none" },
	heading: { display: "grid", gap: "0.75rem" },
	breadcrumbs: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: "0.375rem", fontSize: "0.8125rem", color: color.muted },
	crumb: {
		textDecoration: "none",
		color: { default: color.muted, [HOVER]: { default: color.muted, ":hover": color.fg } },
		transitionProperty: "color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	crumbSeparator: { display: "inline-flex", color: color.faint },
	titleRow: { display: "flex", alignItems: { default: "center", [NARROW]: "start" }, justifyContent: "space-between", gap: "1rem", flexWrap: "wrap" },
	// a block's or template's actions sit just after its title
	titleRowStart: { justifyContent: "start" },
	title: { fontSize: { default: "2rem", [PHONE]: "1.75rem" }, lineHeight: leading.title, letterSpacing: tracking.display, fontWeight: weight.semibold },
	actions: { display: "flex", alignItems: "center", gap: "0.375rem" },
	lede: { maxWidth: measure, color: color.muted, fontSize: "1rem", lineHeight: leading.prose, textWrap: "pretty" },
	instead: { maxWidth: measure, color: color.muted, fontSize: "0.9375rem", lineHeight: leading.prose },
	insteadLink: { color: color.fg, textUnderlineOffset: "3px" },
	// one shrinkable column, so a wide table scrolls inside it instead of widening the page
	section: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: "1rem", minWidth: 0 },
	sectionTitle: { fontSize: "1.1875rem", lineHeight: leading.label, fontWeight: weight.semibold, letterSpacing: tracking.title },
	paragraph: { maxWidth: measure, color: tone.text, lineHeight: leading.prose, textWrap: "pretty" },
	code: {
		paddingBlock: "0.1em",
		paddingInline: "0.35em",
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: "0.3125rem",
		backgroundColor: color.raised,
		color: color.fg,
		fontFamily: family.mono,
		fontSize: "0.84em",
	},
	link: { justifySelf: "start", display: "inline-flex", alignItems: "center", gap: "0.3rem", color: color.fg, fontSize: "0.875rem" },
	list: { maxWidth: measure, display: "grid", gap: "0.5rem", margin: 0, paddingInlineStart: "1.1rem", color: tone.text, lineHeight: leading.prose, textWrap: "pretty" },
	listItem: { "::marker": { color: color.faint } },
})

/** Text with `code` spans, written as one string; `plain` leaves the code unboxed, for small print. */
export const spans = <M>(h: Html.H<M>, text: string, plain = false) =>
	text.split(/(`[^`]+`)/u).map((part) =>
		part.startsWith("`") && part.endsWith("`") ? (plain ? h.code : h.code.attrs(sx(prose.code))).children(part.slice(1, -1)) : part)

/** A paragraph of running text, with `code` spans. */
export const Paragraph = <M>(h: Html.H<M>, text: string) => h.p.attrs(sx(prose.paragraph)).children(spans(h, text))

/** StyleX attrs plus a class that page-specific CSS still keys on. */
export const withClass = (attrs: { readonly class: string | undefined; readonly style: string | undefined }, name: string) =>
	({ ...attrs, class: attrs.class === undefined ? name : `${attrs.class} ${name}` })
