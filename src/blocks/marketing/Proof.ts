import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Avatar } from "../../Avatar.ts"
import { type Style, sx } from "../../Sx.ts"
import { color, corner, font, leading, space, stroke, tracking, weight } from "../../tokens.stylex.ts"
import { Section, SectionHeader } from "./Section.ts"

// What others say and how much: customers' logos, their words, and the numbers that back them.
// Logos are pictures with their own width and height, so the row never jumps as they load; a logo
// without a picture is drawn as a plain wordmark. Quotes keep their author's name, role and company
// together, and numbers line up on their digits.

/** A customer's logo: a picture at its own size, or the name drawn as a wordmark. */
export const Logo = /* @__PURE__ */ Schema.Struct({
	name: Schema.String,
	image: Schema.optional(Schema.Struct({ src: Schema.String, width: Schema.Number, height: Schema.Number })),
})
export type Logo = typeof Logo.Type

export const Testimonial = /* @__PURE__ */ Schema.Struct({
	quote: Schema.String,
	name: Schema.String,
	/** "Head of Operations, Larkspur Studio" */
	role: Schema.String,
	/** a portrait's URL; initials stand in without one */
	avatar: Schema.optional(Schema.String),
})
export type Testimonial = typeof Testimonial.Type

export const Stat = /* @__PURE__ */ Schema.Struct({
	/** the number as people say it: "38%", "2.4M", "4 hours" */
	value: Schema.String,
	label: Schema.String,
	/** a line on where the number comes from */
	detail: Schema.optional(Schema.String),
})
export type Stat = typeof Stat.Type

const styles = stylex.create({
	logoRow: {
		display: "flex",
		flexWrap: "wrap",
		alignItems: "center",
		justifyContent: "center",
		columnGap: { default: space.xxl, "@container (min-width: 768px)": 48 },
		rowGap: space.xl,
		margin: 0,
		padding: 0,
		listStyle: "none",
	},
	logoLabel: { margin: 0, fontSize: font.sm, color: color.muted, textAlign: "center" },
	logoBlock: { display: "grid", gap: space.xl },
	logo: { display: "flex", alignItems: "center", justifyContent: "center", color: color.muted, minBlockSize: 32 },
	logoImage: { display: "block", blockSize: 28, inlineSize: "auto", maxInlineSize: 140, objectFit: "contain", opacity: 0.8 },
	// fixed shape: a sample logo's wordmark, drawn at one size
	wordmark: { display: "inline-flex", alignItems: "center", gap: space.sm, fontSize: 17, fontWeight: `calc(${weight.semibold} + 50)`, letterSpacing: tracking.display, whiteSpace: "nowrap" },
	wordmarkSerif: { fontFamily: "ui-serif, Georgia, serif", fontWeight: weight.semibold, letterSpacing: tracking.title },
	wordmarkWide: { textTransform: "uppercase", letterSpacing: tracking.caps, fontSize: font.base, fontWeight: weight.bold },
	mark: { flexShrink: 0, fill: "currentColor" },
	logoGrid: {
		display: "grid",
		gridTemplateColumns: { default: "repeat(2, minmax(0, 1fr))", "@container (min-width: 560px) and (max-width: 1023.98px)": "repeat(3, minmax(0, 1fr))", "@container (min-width: 1024px)": "repeat(6, minmax(0, 1fr))" },
		gap: 1,
		margin: 0,
		padding: 0,
		listStyle: "none",
		overflow: "hidden",
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: `calc(${corner.card} + 4px)`,
		backgroundColor: color.line,
	},
	// a phone shows the first six, three rows of two; wider screens show every logo
	logoExtra: { display: { default: "none", "@container (min-width: 560px)": "grid" } },
	logoCell: { display: "grid", placeItems: "center", blockSize: { default: 88, "@container (min-width: 768px)": 112 }, backgroundColor: color.panel, paddingInline: space.lg },
	// quotes flow in columns, so short and long ones pack without gaps
	quotes: { columnCount: { default: 1, "@container (min-width: 768px) and (max-width: 1023.98px)": 2, "@container (min-width: 1024px)": 3 }, columnGap: space.xl, marginBlock: 0, marginInline: 0, padding: 0, listStyle: "none" },
	// one or two quotes take as many columns as they have, so no column stands empty
	quotesTwo: { columnCount: { default: 1, "@container (min-width: 768px)": 2 }, maxInlineSize: "56rem", marginInline: "auto" },
	quotesOne: { columnCount: 1, maxInlineSize: "40rem", marginInline: "auto" },
	quoteItem: { breakInside: "avoid", marginBlockEnd: space.xl },
	quoteCard: {
		display: "grid",
		gap: space.xl,
		margin: 0,
		padding: space.xxl,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: `calc(${corner.card} + 4px)`,
		backgroundColor: color.panel,
	},
	quoteText: { margin: 0, fontSize: font.lg, lineHeight: leading.body, color: color.fg, textWrap: "pretty" },
	person: { display: "flex", alignItems: "center", gap: space.lg, minInlineSize: 0, margin: 0 },
	personText: { display: "grid", minInlineSize: 0 },
	name: { fontSize: font.base, fontWeight: weight.semibold, fontStyle: "normal", overflowWrap: "anywhere" },
	role: { fontSize: font.sm, color: color.muted, overflowWrap: "anywhere" },
	big: { display: "grid", gap: space.xxl, justifyItems: "center", textAlign: "center", maxInlineSize: "52rem", marginBlock: 0, marginInline: "auto" },
	bigText: {
		margin: 0,
		fontSize: "clamp(1.375rem, 1.05rem + 1.5cqi, 2.125rem)",
		lineHeight: leading.label,
		fontWeight: `calc(${weight.medium} + 50)`,
		letterSpacing: tracking.display,
		textWrap: "balance",
	},
	bigPerson: { flexDirection: "column", gap: space.md },
	bigPersonText: { justifyItems: "center" },
	stats: {
		display: "grid",
		gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 560px) and (max-width: 1023.98px)": "repeat(2, minmax(0, 1fr))", "@container (min-width: 1024px)": "repeat(4, minmax(0, 1fr))" },
		columnGap: { default: space.xl, "@container (min-width: 768px)": space.xxl },
		rowGap: { default: space.xxl, "@container (min-width: 768px)": 40 },
		margin: 0,
	},
	stat: {
		display: "flex",
		flexDirection: "column",
		gap: space.sm,
		minInlineSize: 0,
		paddingBlockStart: space.xl,
		borderBlockStartWidth: stroke.hairline,
		borderBlockStartStyle: "solid",
		borderBlockStartColor: color.lineStrong,
	},
	statValue: {
		order: -1,
		margin: 0,
		fontSize: "clamp(2rem, 1.5rem + 2.2cqi, 3.25rem)",
		lineHeight: leading.solid,
		fontWeight: `calc(${weight.semibold} + 50)`,
		letterSpacing: tracking.display,
		fontVariantNumeric: "tabular-nums",
		overflowWrap: "anywhere",
	},
	statLabel: { margin: 0, fontSize: font.base, fontWeight: weight.semibold },
	statDetail: { margin: 0, fontSize: font.sm, lineHeight: leading.body, color: color.muted, maxInlineSize: "28ch" },
})

const marks = [
	"M8 0a8 8 0 1 1 0 16A8 8 0 0 1 8 0z",
	"M8 0l8 8-8 8-8-8z",
	"M8 1l7.5 14H.5z",
	"M0 8a8 8 0 0 1 16 0v8H0z",
	"M0 2h16v4H0zM0 10h16v4H0z",
	"M8 0a8 8 0 1 1 0 16A8 8 0 0 1 8 0zm0 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8z",
] as const
const looks = [null, styles.wordmarkSerif, styles.wordmarkWide] as const

/** One logo: its picture, or a wordmark with a simple mark, drawn in the text color. */
export const LogoMark = <M>(h: Html.H<M>, logo: Logo, index: number) =>
	logo.image !== undefined
		? h.img.attrs({ src: logo.image.src, width: String(logo.image.width), height: String(logo.image.height), alt: logo.name, loading: "lazy", decoding: "async", ...sx(styles.logoImage) })
		: h.span.attrs({ role: "img", "aria-label": logo.name, ...sx(styles.wordmark, looks[index % looks.length]) }).children(
				h.svg.attrs({ width: "16", height: "16", viewBox: "0 0 16 16", "aria-hidden": "true", ...sx(styles.mark) }).children(h.path.attrs({ d: marks[index % marks.length]! })),
				h.span.attrs({ "aria-hidden": "true" }).children(logo.name),
			)

/** A row of logos under a short line, for a hero's foot. */
export const LogoRow = <M>(h: Html.H<M>, options: { readonly label: string; readonly logos: ReadonlyArray<Logo>; readonly style?: Style }) =>
	h.div.attrs(sx(styles.logoBlock, options.style)).children(
		h.p.attrs(sx(styles.logoLabel)).children(options.label),
		h.ul.attrs({ "aria-label": "Customers", ...sx(styles.logoRow) }).children(
			options.logos.map((logo, i) => h.li.key(logo.name).attrs(sx(styles.logo)).children(LogoMark(h, logo, i))),
		),
	)

/** Customers' logos in a ruled grid, under a heading. */
export const LogoCloud = <M>(h: Html.H<M>, options: { readonly id?: string; readonly title: string; readonly lede?: string; readonly logos: ReadonlyArray<Logo>; readonly muted?: boolean }) => {
	const id = options.id ?? "logos-title"
	return Section(h, {
		labelledBy: id,
		...(options.muted === undefined ? {} : { muted: options.muted }),
		children: [
			SectionHeader(h, { id, title: options.title, align: "center", ...(options.lede === undefined ? {} : { lede: options.lede }) }),
			h.ul.attrs({ "aria-label": "Customers", ...sx(styles.logoGrid) }).children(
				options.logos.map((logo, i) => h.li.key(logo.name).attrs(sx(styles.logoCell, styles.logo, i >= 6 && styles.logoExtra)).children(LogoMark(h, logo, i))),
			),
		],
	})
}

const Person = <M>(h: Html.H<M>, t: Testimonial, big: boolean) =>
	h.figcaption.attrs(sx(styles.person, big && styles.bigPerson)).children(
		Avatar(h, { key: t.name, id: t.name, name: t.name, size: big ? "lg" : "md", decorative: true, ...(t.avatar === undefined ? {} : { image: t.avatar }) }),
		h.span.attrs(sx(styles.personText, big && styles.bigPersonText)).children(
			h.cite.attrs(sx(styles.name)).children(t.name),
			h.span.attrs(sx(styles.role)).children(t.role),
		),
	)

/** One customer's words, large, with who said them. */
const BigQuote = <M>(h: Html.H<M>, testimonial: Testimonial) =>
	h.figure.attrs(sx(styles.big)).children(
		h.blockquote.attrs(sx(styles.bigText)).children(`“${testimonial.quote}”`),
		Person(h, testimonial, true),
	)

/**
 * Customers' words in cards that pack into one, two or three columns, with one customer's words large
 * above them when `featured` is set.
 */
export const Testimonials = <M>(h: Html.H<M>, options: { readonly id?: string; readonly eyebrow?: string; readonly title: string; readonly lede?: string; readonly featured?: Testimonial; readonly testimonials: ReadonlyArray<Testimonial>; readonly muted?: boolean }) => {
	const id = options.id ?? "testimonials-title"
	return Section(h, {
		labelledBy: id,
		...(options.muted === undefined ? {} : { muted: options.muted }),
		children: [
			SectionHeader(h, {
				id,
				title: options.title,
				align: "center",
				...(options.eyebrow === undefined ? {} : { eyebrow: options.eyebrow }),
				...(options.lede === undefined ? {} : { lede: options.lede }),
			}),
			options.featured !== undefined && BigQuote(h, options.featured),
			h.ul.attrs(sx(styles.quotes, options.testimonials.length === 2 && styles.quotesTwo, options.testimonials.length === 1 && styles.quotesOne)).children(
				options.testimonials.map((t) =>
					h.li.key(t.name).attrs(sx(styles.quoteItem)).children(
						h.figure.attrs(sx(styles.quoteCard)).children(
							h.blockquote.attrs(sx(styles.quoteText)).children(`“${t.quote}”`),
							Person(h, t, false),
						),
					),
				),
			),
		],
	})
}

/** Numbers that back the claims, each with what it counts and where it comes from. */
export const Stats = <M>(h: Html.H<M>, options: { readonly id?: string; readonly eyebrow?: string; readonly title: string; readonly lede?: string; readonly stats: ReadonlyArray<Stat>; readonly muted?: boolean }) => {
	const id = options.id ?? "stats-title"
	return Section(h, {
		labelledBy: id,
		...(options.muted === undefined ? {} : { muted: options.muted }),
		children: [
			SectionHeader(h, {
				id,
				title: options.title,
				...(options.eyebrow === undefined ? {} : { eyebrow: options.eyebrow }),
				...(options.lede === undefined ? {} : { lede: options.lede }),
			}),
			h.dl.attrs(sx(styles.stats)).children(
				options.stats.map((stat) =>
					h.div.key(stat.label).attrs(sx(styles.stat)).children(
						h.dt.attrs(sx(styles.statLabel)).children(stat.label),
						h.dd.attrs(sx(styles.statValue)).children(stat.value),
						stat.detail !== undefined && h.dd.attrs(sx(styles.statDetail)).children(stat.detail),
					),
				),
			),
		],
	})
}

