import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { sx } from "../../Sx.ts"
import { color, corner, font, leading, space, stroke, tracking, weight } from "../../tokens.stylex.ts"
import { longDate } from "./Content.ts"
import { rhythm, type as marketingType } from "./marketing.stylex.ts"
import { sectionStyles } from "./Section.ts"

// A legal document: terms, privacy, cookies. The other documents as links across the top, the
// day it last changed, then each section with a short plain-language summary above the binding
// text. Its sections are listed beside it on a wide screen and above it on a phone, each an anchor,
// so support can link to the exact clause.

export interface LegalSection {
	/** the anchor: "payment" */
	readonly id: string
	readonly title: string
	/** what the section means, in one or two plain sentences; not binding */
	readonly summary: string
	readonly paragraphs: ReadonlyArray<string>
}

export interface LegalDocument {
	readonly label: string
	readonly href: string
}

export interface LegalOptions {
	readonly title: string
	/** the ISO day it last changed */
	readonly updated: string
	/** what changed last time, and how people heard: "We emailed workspace owners on October 30." */
	readonly changeNote?: string
	/** every legal document, this one marked by `current` */
	readonly documents: ReadonlyArray<LegalDocument>
	readonly current: string
	readonly sections: ReadonlyArray<LegalSection>
	/** "Questions? legal@tidewater.example" */
	readonly contact?: { readonly text: string; readonly email: string }
	readonly locale?: string
}

const styles = stylex.create({
	inner: {
		boxSizing: "border-box",
		maxInlineSize: `calc(${rhythm.page} + 2 * ${rhythm.gutter})`,
		marginInline: "auto",
		paddingInline: rhythm.gutter,
		paddingBlock: rhythm.section,
		display: "grid",
		gap: { default: space.xxl, "@container (min-width: 1024px)": 40 },
		gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 1024px)": "15rem minmax(0, 44rem)" },
		columnGap: { default: 0, "@container (min-width: 1024px)": 64 },
	},
	header: { display: "grid", gap: space.lg, gridColumn: { default: "auto", "@container (min-width: 1024px)": "2" } },
	docs: { display: "flex", flexWrap: "wrap", gap: space.xs, margin: 0, padding: 0, listStyle: "none" },
	doc: {
		display: "inline-flex",
		alignItems: "center",
		minBlockSize: { default: 32, "@media (pointer: coarse)": 44 },
		paddingInline: space.lg,
		borderRadius: corner.pill,
		fontSize: font.sm,
		fontWeight: weight.medium,
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		textDecoration: "none",
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: "transparent",
	},
	docCurrent: { color: color.fg, backgroundColor: color.raised, borderColor: color.line },
	updated: { margin: 0, fontSize: font.sm, color: color.muted },
	toc: {
		gridRow: { default: "auto", "@container (min-width: 1024px)": "1 / span 2" },
		alignSelf: "start",
		position: { default: "static", "@container (min-width: 1024px)": "sticky" },
		insetBlockStart: space.xxl,
		padding: { default: space.xl, "@container (min-width: 1024px)": 0 },
		borderWidth: { default: 1, "@container (min-width: 1024px)": 0 },
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		fontSize: font.sm,
	},
	tocTitle: { margin: 0, marginBlockEnd: space.md, fontSize: font.sm, fontWeight: weight.semibold },
	tocList: { display: "grid", gap: space.xxs, margin: 0, paddingInlineStart: "1.6em", color: color.muted, fontVariantNumeric: "tabular-nums" },
	tocLink: {
		display: "block",
		paddingBlock: { default: space.xs, "@media (pointer: coarse)": space.md },
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		lineHeight: leading.body,
		textDecoration: "none",
	},
	body: { display: "grid", gap: 40, gridColumn: { default: "auto", "@container (min-width: 1024px)": "2" }, minInlineSize: 0, counterReset: "clause" },
	section: { display: "grid", gap: space.lg, scrollMarginBlockStart: 96 },
	h2: { margin: 0, fontSize: "1.375rem", lineHeight: leading.label, fontWeight: `calc(${weight.semibold} + 50)`, letterSpacing: tracking.display, fontVariantNumeric: "tabular-nums" },
	number: { color: color.muted, marginInlineEnd: "0.5em" },
	summary: {
		margin: 0,
		padding: space.xl,
		borderInlineStartWidth: 2,
		borderInlineStartStyle: "solid",
		borderInlineStartColor: color.brand,
		backgroundColor: color.app,
		borderStartEndRadius: corner.control,
		borderEndEndRadius: corner.control,
		fontSize: font.base,
		lineHeight: leading.prose,
	},
	summaryLabel: { display: "block", marginBlockEnd: space.xxs, fontSize: font.xs, fontWeight: weight.semibold, letterSpacing: tracking.caps, textTransform: "uppercase", color: color.muted },
	p: { margin: 0, fontSize: marketingType.prose, lineHeight: leading.prose, color: color.fg, textWrap: "pretty" },
	contact: { margin: 0, paddingBlockStart: space.xxl, borderBlockStartWidth: stroke.hairline, borderBlockStartStyle: "solid", borderBlockStartColor: color.line, fontSize: font.base, color: color.muted },
	email: { color: color.brand, fontWeight: `calc(${weight.medium} + 50)`, textUnderlineOffset: 3 },
})

export const Legal = <M>(h: Html.H<M>, options: LegalOptions) =>
	h.article.attrs({ "aria-labelledby": "legal-title", ...sx(sectionStyles.root) }).children(
		h.div.attrs(sx(styles.inner)).children(
			h.header.attrs(sx(styles.header)).children(
				h.nav.attrs({ "aria-label": "Legal documents" }).children(
					h.ul.attrs(sx(styles.docs)).children(
						options.documents.map((doc) =>
							h.li.key(doc.href).children(
								h.a.attrs({ href: doc.href, "aria-current": doc.label === options.current ? "page" : undefined, ...sx(styles.doc, doc.label === options.current && styles.docCurrent, sectionStyles.focus) }).children(doc.label),
							),
						),
					),
				),
				h.h1.attrs({ id: "legal-title", ...sx(sectionStyles.display) }).children(options.title),
				h.p.attrs(sx(styles.updated)).children(
					"Last updated ",
					h.time.attrs({ datetime: options.updated }).children(longDate(options.updated, options.locale)),
					options.changeNote === undefined ? "." : `. ${options.changeNote}`,
				),
			),
			h.nav.attrs({ "aria-labelledby": "legal-toc", ...sx(styles.toc) }).children(
				h.h2.attrs({ id: "legal-toc", ...sx(styles.tocTitle) }).children("Sections"),
				h.ol.attrs(sx(styles.tocList)).children(
					options.sections.map((section) => h.li.key(section.id).children(h.a.attrs({ href: `#${section.id}`, ...sx(styles.tocLink, sectionStyles.focus) }).children(section.title))),
				),
			),
			h.div.attrs(sx(styles.body)).children(
				options.sections.map((section, index) =>
					h.section.key(section.id).attrs({ id: section.id, "aria-labelledby": `${section.id}-title`, ...sx(styles.section) }).children(
						h.h2.attrs({ id: `${section.id}-title`, ...sx(styles.h2) }).children(h.span.attrs(sx(styles.number)).children(`${index + 1}.`), section.title),
						h.p.attrs(sx(styles.summary)).children(h.span.attrs(sx(styles.summaryLabel)).children("In short"), section.summary),
						section.paragraphs.map((text, i) => h.p.key(`${i}`).attrs(sx(styles.p)).children(text)),
					),
				),
				options.contact !== undefined && h.p.attrs(sx(styles.contact)).children(
					`${options.contact.text} `,
					h.a.attrs({ href: `mailto:${options.contact.email}`, ...sx(styles.email, sectionStyles.focus) }).children(options.contact.email),
				),
			),
		),
	)
