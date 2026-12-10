import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Avatar } from "../../Avatar.ts"
import { sx } from "../../Sx.ts"
import { color, font, leading, space, stroke, tracking, weight } from "../../tokens.stylex.ts"
import { type Action, Actions, Section, sectionStyles } from "./Section.ts"
import { type as marketingType } from "./marketing.stylex.ts"

// One customer's story: who they are, what was in the way, what changed, in their numbers and their
// words. The facts sit beside the story on a wide screen and above it on a phone; the numbers line
// up on their digits; the product shows what they use, scaled from the real screen.

export interface CustomerFact {
	/** "Team" */
	readonly label: string
	/** "40 people in Porto and Berlin" */
	readonly value: string
}

export interface StoryResult {
	/** "1 hour" */
	readonly value: string
	/** "from handoff to first commit, down from a day" */
	readonly label: string
}

export interface StoryPart {
	readonly title: string
	readonly paragraphs: ReadonlyArray<string>
}

export interface CustomerStoryOptions<M> {
	readonly customer: string
	readonly title: string
	readonly lede: string
	readonly facts: ReadonlyArray<CustomerFact>
	readonly results: ReadonlyArray<StoryResult>
	readonly parts: ReadonlyArray<StoryPart>
	readonly quote: { readonly text: string; readonly name: string; readonly role: string }
	/** a ProductShot of what they use */
	readonly media?: View.Content<M>
	readonly primary?: Action
	readonly secondary?: Action
	/** "All customer stories", above the headline */
	readonly back?: Action
}

const styles = stylex.create({
	head: { display: "grid", gap: space.xl, maxInlineSize: "48rem" },
	eyebrow: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.brand },
	back: { justifySelf: "start", fontSize: font.sm, color: color.muted, textUnderlineOffset: 3 },
	results: {
		display: "grid",
		gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 560px)": "repeat(3, minmax(0, 1fr))" },
		gap: { default: space.xl, "@container (min-width: 768px)": space.xxl },
		margin: 0,
	},
	result: { display: "flex", flexDirection: "column", gap: space.sm, paddingBlockStart: space.xl, borderBlockStartWidth: stroke.hairline, borderBlockStartStyle: "solid", borderBlockStartColor: color.lineStrong },
	resultValue: { order: -1, margin: 0, fontSize: "clamp(2rem, 1.5rem + 2.2cqi, 3rem)", lineHeight: leading.solid, fontWeight: `calc(${weight.semibold} + 50)`, letterSpacing: tracking.display, fontVariantNumeric: "tabular-nums" },
	resultLabel: { margin: 0, fontSize: font.base, lineHeight: leading.body, color: color.muted, maxInlineSize: "30ch" },
	body: {
		display: "grid",
		gap: { default: 40, "@container (min-width: 1024px)": 64 },
		gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 1024px)": "16rem minmax(0, 42rem)" },
		alignItems: "start",
	},
	facts: {
		display: "grid",
		gridTemplateColumns: { default: "repeat(2, minmax(0, 1fr))", "@container (min-width: 1024px)": "minmax(0, 1fr)" },
		gap: space.xl,
		margin: 0,
		paddingBlockStart: space.xl,
		borderBlockStartWidth: stroke.hairline,
		borderBlockStartStyle: "solid",
		borderBlockStartColor: color.line,
		position: { default: "static", "@container (min-width: 1024px)": "sticky" },
		insetBlockStart: space.xxl,
	},
	fact: { display: "grid", gap: space.xxs, alignContent: "start", minInlineSize: 0 },
	factLabel: { margin: 0, fontSize: font.sm, color: color.muted },
	factValue: { margin: 0, fontSize: font.base, fontWeight: `calc(${weight.medium} + 50)`, overflowWrap: "anywhere" },
	story: { display: "grid", gap: space.xxl, minInlineSize: 0, fontSize: marketingType.prose, lineHeight: leading.prose },
	part: { display: "grid", gap: space.lg },
	partTitle: { margin: 0, fontSize: "1.375em", lineHeight: leading.label, fontWeight: `calc(${weight.semibold} + 50)`, letterSpacing: tracking.display },
	p: { margin: 0, textWrap: "pretty" },
	quote: { display: "grid", gap: space.xl, margin: 0, paddingInlineStart: space.xxl, borderInlineStartWidth: 2, borderInlineStartStyle: "solid", borderInlineStartColor: color.brand },
	quoteText: { margin: 0, fontSize: "clamp(1.25rem, 1.05rem + 0.9cqi, 1.625rem)", lineHeight: leading.label, fontWeight: `calc(${weight.medium} + 50)`, letterSpacing: tracking.title, textWrap: "balance" },
	person: { display: "flex", alignItems: "center", gap: space.lg, margin: 0, fontSize: font.base },
	personText: { display: "grid" },
	name: { fontWeight: weight.semibold, fontStyle: "normal" },
	role: { fontSize: font.sm, color: color.muted },
})

export const CustomerStory = <M>(h: Html.H<M>, options: CustomerStoryOptions<M>) =>
	Section(h, {
		labelledBy: "story-title",
		children: [
			h.header.key("head").attrs(sx(styles.head)).children(
				options.back !== undefined && h.a.attrs({ href: options.back.href, ...sx(styles.back, sectionStyles.focus) }).children(options.back.label),
				h.p.attrs(sx(styles.eyebrow)).children(`Customer story · ${options.customer}`),
				h.h1.attrs({ id: "story-title", ...sx(sectionStyles.display) }).children(options.title),
				h.p.attrs(sx(sectionStyles.lede)).children(options.lede),
			),
			h.dl.key("results").attrs({ "aria-label": "Results", ...sx(styles.results) }).children(
				options.results.map((result) =>
					h.div.key(result.label).attrs(sx(styles.result)).children(
						h.dt.attrs(sx(styles.resultLabel)).children(result.label),
						h.dd.attrs(sx(styles.resultValue)).children(result.value),
					),
				),
			),
			options.media !== undefined && h.div.key("media").children(options.media),
			h.div.key("body").attrs(sx(styles.body)).children(
				h.dl.attrs({ "aria-label": `About ${options.customer}`, ...sx(styles.facts) }).children(
					options.facts.map((fact) =>
						h.div.key(fact.label).attrs(sx(styles.fact)).children(
							h.dt.attrs(sx(styles.factLabel)).children(fact.label),
							h.dd.attrs(sx(styles.factValue)).children(fact.value),
						),
					),
				),
				h.div.attrs(sx(styles.story)).children(
					options.parts.map((part, index) =>
						h.section.key(part.title).attrs({ "aria-labelledby": `story-part-${index}`, ...sx(styles.part) }).children(
							h.h2.attrs({ id: `story-part-${index}`, ...sx(styles.partTitle) }).children(part.title),
							part.paragraphs.map((text, i) => h.p.key(`${i}`).attrs(sx(styles.p)).children(text)),
						),
					).flatMap((part, index) =>
						index === 1
							? [
									h.figure.key("quote").attrs(sx(styles.quote)).children(
										h.blockquote.attrs(sx(styles.quoteText)).children(`“${options.quote.text}”`),
										h.figcaption.attrs(sx(styles.person)).children(
											Avatar(h, { key: "quote-avatar", id: options.quote.name, name: options.quote.name, decorative: true }),
											h.span.attrs(sx(styles.personText)).children(
												h.cite.attrs(sx(styles.name)).children(options.quote.name),
												h.span.attrs(sx(styles.role)).children(options.quote.role),
											),
										),
									),
									part,
								]
							: [part],
					),
					Actions(h, { primary: options.primary, secondary: options.secondary }),
				),
			),
		],
	})
