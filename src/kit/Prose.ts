import type { View } from "@effect/ui"
import type { Html } from "@effect/ui/html"
import { Markdown, MarkdownParser } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Option } from "effect"
import { sx } from "../Sx.ts"
import { color, font, motion, radius, space } from "../tokens.stylex.ts"

// Prose: Markdown from people and agents, rendered as elements (never as HTML). Text the parser
// doesn't accept (raw HTML, unknown syntax) shows as plain text, so nothing an agent writes can
// inject markup.

const styles = stylex.create({
	prose: { color: color.fg, fontSize: font.base, lineHeight: 1.6, overflowWrap: "anywhere" },
	plain: { whiteSpace: "pre-wrap" },
	// the rhythm between blocks is a gap, not margins, so a page's own margin reset can't erase it
	flow: { display: "flex", flexDirection: "column", gap: "0.7em" },
	p: { margin: 0 },
	heading: {
		margin: 0,
		paddingTop: { default: "0.5em", ":first-child": 0 },
		fontSize: font.lg,
		fontWeight: 600,
		letterSpacing: "-0.01em",
		lineHeight: 1.35,
	},
	// inline code: a quiet gray chip, no border
	code: {
		fontFamily: font.mono,
		fontSize: "0.875em",
		paddingBlock: 1,
		paddingInline: space.xs,
		borderRadius: radius.sm,
		backgroundColor: color.selected,
	},
	// code blocks: a well
	pre: {
		margin: 0,
		paddingBlock: space.lg,
		paddingInline: space.xl,
		overflowX: "auto",
		borderRadius: radius.md,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 1px ${color.line}`,
		fontFamily: font.mono,
		fontSize: font.sm,
		lineHeight: 1.6,
	},
	link: {
		color: color.fg,
		fontWeight: 500,
		textDecoration: "underline",
		textDecorationColor: { default: color.lineStrong, ":hover": color.fg },
		textDecorationThickness: 1,
		textUnderlineOffset: 3,
		transitionProperty: "text-decoration-color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	list: { margin: 0, paddingInlineStart: space.xxl },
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
	readonly views?: Partial<Markdown.Views<M>>
	/** what text the parser doesn't accept shows as, in place of the text itself */
	readonly plain?: (text: string) => View.Content<M> | string
}

/** Prose's own views, which `options.views` are merged over. */
export const proseViews = <M>(): Partial<Markdown.Views<M>> => ({
	Paragraph: (h, _p, content) => h.p.attrs(sx(styles.p)).children(...content),
	Heading: (h, _heading, content) => h.h3.attrs(sx(styles.heading)).children(...content),
	InlineCode: (h, code) => h.code.attrs(sx(styles.code)).children(code.value),
	CodeBlock: (h, block) =>
		h.pre
			.attrs(sx(styles.pre))
			.children(h.code.attrs({ "data-language": Option.getOrUndefined(block.language) }).children(block.value)),
	Link: (h, link, content) =>
		h.a
			.attrs({ href: link.url, target: "_blank", rel: "noopener noreferrer", ...sx(styles.link) })
			.children(...content),
	List: (h, list, items) => (list.isOrdered ? h.ol : h.ul).attrs(sx(styles.list)).children(...items),
	Blockquote: (h, _q, content) => h.blockquote.attrs(sx(styles.quote)).children(...content),
})

const parse = (text: string) => {
	try {
		return MarkdownParser.parseMarkdown(text)
	} catch {
		return null
	}
}

export const Prose = <M>(h: Html.H<M>, text: string, options: ProseOptions<M> = {}) => {
	const document = parse(text)
	if (document === null) {
		return h.div
			.attrs(sx(styles.prose, styles.plain))
			.children(options.plain === undefined ? text : options.plain(text))
	}
	return h.div
		.attrs(sx(styles.prose, styles.flow))
		.children(...Markdown.viewBlocks(h, document, { views: { ...proseViews<M>(), ...options.views } }))
}
