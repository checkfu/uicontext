import type { Html } from "effect/ui/html"
import { Markdown, MarkdownParser } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Option } from "effect"
import { type Style, sx } from "./Sx.ts"
import { color, corner, font, leading, motion, space, stroke, tracking, weight, family } from "./tokens.stylex.ts"
import { labels, localeSource } from "./Locale.ts"
import { proseLabels } from "./locale/en/prose.ts"

const { t } = labels(proseLabels)

// Prose: Markdown from people and agents, rendered as elements (never as HTML). Text the parser
// doesn't accept (raw HTML, unknown syntax) stays in its place as the words it is, so nothing an
// agent writes can inject markup, and no word goes missing.

const styles = stylex.create({
	prose: { color: color.fg, fontSize: font.base, lineHeight: leading.prose, overflowWrap: "anywhere" },
	// the rhythm between blocks is a gap, not margins, so a page's own margin reset can't erase it
	flow: { display: "flex", flexDirection: "column", gap: "0.7em" },
	// a comfortable line: about 65 characters, however wide the column
	p: { margin: 0, maxInlineSize: "65ch" },
	heading: {
		margin: 0,
		paddingTop: { default: "0.5em", ":first-child": 0 },
		fontSize: font.lg,
		fontWeight: weight.semibold,
		letterSpacing: tracking.title,
		lineHeight: leading.label,
	},
	// inline code: a quiet gray chip, no border
	code: {
		fontFamily: family.mono,
		fontVariantLigatures: "none",
		fontSize: "0.875em",
		paddingBlock: 1,
		paddingInline: space.xs,
		borderRadius: corner.tag,
		backgroundColor: color.selected,
	},
	// code blocks: a well
	pre: {
		margin: 0,
		paddingBlock: space.lg,
		paddingInline: space.xl,
		overflowX: "auto",
		borderRadius: corner.control,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
		fontFamily: family.mono,
		fontVariantLigatures: "none",
		fontSize: font.sm,
		lineHeight: leading.prose,
	},
	link: {
		color: color.fg,
		fontWeight: weight.medium,
		textDecoration: "underline",
		textDecorationColor: { default: color.lineStrong, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		textDecorationThickness: 1,
		textUnderlineOffset: 3,
		transitionProperty: "text-decoration-color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	// a top-level heading reads a step larger; deeper ones stay at the reading size
	heading1: { fontSize: "1.3em" },
	heading2: { fontSize: "1.15em" },
	heading4: { fontSize: "1em" },
	list: { margin: 0, paddingInlineStart: space.xxl, display: "flex", flexDirection: "column", gap: "0.25em" },
	listItem: { paddingInlineStart: space.xxs, "::marker": { color: color.faint } },
	rule: { width: "100%", margin: 0, borderWidth: 0, borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	image: { display: "block", maxWidth: "100%", height: "auto", borderRadius: `calc(${corner.card} - 4px)`, boxShadow: `0 0 0 ${stroke.hairline} ${color.line}` },
	// a wide table scrolls inside its own frame instead of widening the page
	tableFrame: { maxWidth: "100%", overflowX: "auto", borderRadius: corner.control, boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}` },
	table: { width: "100%", borderCollapse: "collapse", fontSize: "0.93em", fontVariantNumeric: "tabular-nums", overflowWrap: "normal" },
	cell: {
		paddingBlock: space.sm,
		paddingInline: space.lg,
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		textAlign: "start",
		verticalAlign: "top",
		minWidth: 80,
	},
	headCell: { backgroundColor: color.raised, color: color.muted, fontWeight: weight.semibold, whiteSpace: "nowrap" },
	alignLeft: { textAlign: "start" },
	alignCenter: { textAlign: "center" },
	alignRight: { textAlign: "end" },
	quote: {
		margin: 0,
		display: "flex",
		flexDirection: "column",
		gap: "0.5em",
		paddingInlineStart: space.lg,
		borderInlineStartWidth: 2,
		borderInlineStartStyle: "solid",
		borderInlineStartColor: color.lineStrong,
		color: color.muted,
	},
})

export interface ProseOptions<M> {
	/**
	 * Views for more Markdown nodes, or in place of Prose's own, merged over them: CitedProse turns
	 * `[n]` markers in `Text` into chips this way. Everything not replaced keeps Prose's elements and
	 * styles.
	 */
	readonly views?: Partial<Markdown.Views<M>> | undefined
	/** styles laid over Prose's own, such as a larger reading size in a conversation */
	readonly style?: Style | undefined
}

/** Prose's own views, which `options.views` are merged over. */
// Text from people and agents can be in any language: each block takes the direction of its own first
// letters (`dir="auto"`), so a Hebrew reply reads right to left inside an English page and back.
export const proseViews = <M>(): Partial<Markdown.Views<M>> => ({
	Paragraph: (h, _p, content) => h.p.attrs({ dir: "auto", ...sx(styles.p) }).children(...content),
	// every level is an h3, so text from people and agents never outranks the page's own headings
	Heading: (h, heading, content) =>
		h.h3
			.attrs({ dir: "auto", ...sx(styles.heading, heading.level === 1 && styles.heading1, heading.level === 2 && styles.heading2, heading.level >= 4 && styles.heading4) })
			.children(...content),
	InlineCode: (h, code) => h.code.attrs(sx(styles.code)).children(code.value),
	CodeBlock: (h, block) =>
		h.pre
			// it scrolls sideways, so it takes focus for the arrow keys, named for what it holds
			.attrs({ dir: "ltr", tabindex: "0", role: "region", "aria-label": Option.match(block.language, { onNone: () => "Code", onSome: (language) => `${language} code` }), ...sx(styles.pre) })
			.children(h.code.attrs({ "data-language": Option.getOrUndefined(block.language) }).children(block.value)),
	Link: (h, link, content) =>
		h.a
			.attrs({ href: link.url, target: "_blank", rel: "noopener noreferrer", ...sx(styles.link) })
			.children(...content),
	// an ordered list keeps the number it starts from: "3. Deploy" stays 3
	List: (h, list, items) =>
		list.isOrdered
			? h.ol.attrs({ start: Option.getOrUndefined(Option.map(list.startNumber, String)), ...sx(styles.list) }).children(...items)
			: h.ul.attrs(sx(styles.list)).children(...items),
	ListItem: (h, _item, blocks) => h.li.attrs({ dir: "auto", ...sx(styles.listItem) }).children(...blocks),
	Blockquote: (h, _q, content) => h.blockquote.attrs({ dir: "auto", ...sx(styles.quote) }).children(...content),
	ThematicBreak: (h) => h.hr.attrs(sx(styles.rule)),
	Image: (h, image) =>
		h.img.attrs({
			src: image.url,
			alt: image.alt,
			title: Option.getOrUndefined(image.title),
			loading: "lazy",
			decoding: "async",
			...sx(styles.image),
		}),
	Table: (h, _table, head, rows) =>
		h.div
			.attrs({ role: "region", "aria-label": t(h, "prose.table"), tabindex: "0", ...sx(styles.tableFrame) })
			.children(h.table.attrs(sx(styles.table)).children(h.thead.children(head), h.tbody.children(...rows))),
	TableCell: (h, _cell, content, alignment, isHeader) =>
		(isHeader ? h.th.attrs({ scope: "col" }) : h.td).attrs(
			sx(
				styles.cell,
				isHeader && styles.headCell,
				alignment === "Left" && styles.alignLeft,
				alignment === "Center" && styles.alignCenter,
				alignment === "Right" && styles.alignRight,
			),
		).children(...content),
})

// A long conversation renders every message on each streamed token, so parsed documents are kept by
// their text: an unchanged message costs a lookup, not a parse. The oldest go first past the limit.
const parsed = new Map<string, Markdown.Document>()
const PARSED_LIMIT = 400

/**
 * Code as it was typed (a fence not closed yet too), or a link or image to a scheme Markdown refuses
 * (`javascript:`, `data:`), with its words. Code comes first, so such a link inside it is left alone.
 * A label holds balanced brackets, so a wall of `[` costs one pass, not one per bracket.
 */
const CODE_OR_REFUSED_LINK =
	/(^ {0,3}(```+|~~~+)[\s\S]*?(?:^ {0,3}\2|$(?![\s\S]))|(?<!`)(`+)(?!`)[^\n]*?(?<!`)\3(?!`))|!?\[([^\]\[]*(?:\[[^\]\[]*\][^\]\[]*)*)\]\(\s*<?(?!(?:https?|mailto|tel):)[a-z][a-z0-9+.-]*:(?:[^()\s>]|\([^()\s]*\))*>?(?:\s+"[^"]*")?\s*\)/gimu

/**
 * The text as a document, with every word kept. What the parser can't read (raw HTML, a reference
 * link, words shaped like its own `:Name[...]` and `:::Name` directives, of which Prose has none)
 * stays as the words it is, and the rest still reads as Markdown. A link to a refused scheme is its
 * words alone.
 */
const parse = (text: string): Markdown.Document => {
	const known = parsed.get(text)
	if (known !== undefined) return known
	const safe = text.replaceAll(CODE_OR_REFUSED_LINK, (asWritten, _code, _fence, _ticks, label) => label ?? asWritten)
	const { document } = MarkdownParser.parseMarkdownLenient(safe, { islands: {}, inlineIslands: {} })
	if (parsed.size >= PARSED_LIMIT) parsed.delete(parsed.keys().next().value!)
	parsed.set(text, document)
	return document
}

export const Prose = <M>(h: Html.H<M>, text: string, options: ProseOptions<M> = {}) =>
	h.div
		.attrs(sx(styles.prose, styles.flow, options.style))
		.children(...Markdown.viewBlocks<M>(h, parse(text), { views: { ...proseViews<M>(), ...options.views } }))
