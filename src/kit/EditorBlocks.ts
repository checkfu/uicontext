import type { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { type Style, sx } from "../Sx.ts"
import { color, font, motion, radius, shadow, space } from "../tokens.stylex.ts"
import {
	type Block,
	hiddenBlocks,
	indentOf,
	type Inline,
	isListLike,
	type Mark,
	type MentionRef,
	numbering,
	safeHref,
} from "./Blocks.ts"
import { editor } from "./editor.stylex.ts"

// How K-EDITOR's blocks look, shared by the static copy (server, tests, read-only) and the live
// editor's Mount, so the page doesn't shift when the editor takes over. `BlocksView` is also the
// read-only renderer apps use for a comment or a description someone can't edit.

export const blockStyles = stylex.create({
	doc: {
		color: color.fg,
		fontSize: editor.body,
		lineHeight: editor.lineHeight,
		overflowWrap: "anywhere",
		caretColor: color.fg,
		outline: { default: "none", ":focus": "2px solid transparent" },
		display: "flex",
		flexDirection: "column",
		gap: editor.gap,
	},
	compact: { fontSize: editor.bodyCompact },
	block: {
		position: "relative",
		margin: 0,
		paddingBlock: "3px",
		paddingInline: 0,
		minHeight: "1.5em",
		whiteSpace: "pre-wrap",
		fontWeight: 400,
		fontSize: "1em",
	},
	text: {
		position: "relative",
		display: "block",
		minHeight: "1.5em",
		outline: { default: "none", ":focus": "2px solid transparent" },
		"::before": {
			content: "attr(data-placeholder)",
			position: "absolute",
			insetInlineStart: 0,
			color: color.faint,
			pointerEvents: "none",
			whiteSpace: "nowrap",
		},
	},
	h1: { fontSize: editor.h1, fontWeight: 600, lineHeight: 1.25, marginTop: "0.9em", letterSpacing: "-0.02em" },
	h2: { fontSize: editor.h2, fontWeight: 600, lineHeight: 1.3, marginTop: "0.8em", letterSpacing: "-0.01em" },
	h3: { fontSize: editor.h3, fontWeight: 600, lineHeight: 1.3, marginTop: "0.6em", letterSpacing: "-0.01em" },
	first: { marginTop: 0 },
	listItem: { paddingInlineStart: editor.marker },
	list: {
		"::before": {
			position: "absolute",
			insetInlineStart: 0,
			width: editor.marker,
			textAlign: "center",
			color: color.fg,
		},
	},
	bullet0: { "::before": { content: '"•"', transform: "scale(1.4)" } },
	bullet1: { "::before": { content: '"◦"', transform: "scale(1.4)" } },
	bullet2: { "::before": { content: '"▪"', transform: "scale(0.9)" } },
	number: { "::before": { content: 'attr(data-number) "."', fontVariantNumeric: "tabular-nums" } },
	marker: {
		position: "absolute",
		top: "3px",
		insetInlineStart: 0,
		display: "flex",
		alignItems: "center",
		justifyContent: "center",
		width: editor.marker,
		height: "1.5em",
		userSelect: "none",
	},
	check: {
		width: "1.05em",
		height: "1.05em",
		margin: 0,
		accentColor: color.accent,
		cursor: "pointer",
	},
	done: { color: color.faint, textDecorationLine: "line-through", textDecorationColor: color.lineStrong },
	toggleButton: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		width: "1.25em",
		height: "1.25em",
		padding: 0,
		borderWidth: 0,
		borderRadius: radius.sm,
		backgroundColor: { default: "transparent", ":hover": color.hover },
		color: color.muted,
		fontSize: "0.75em",
		cursor: "pointer",
		transitionProperty: "rotate, background-color",
		transitionDuration: motion.base,
		transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	toggleOpen: { rotate: "90deg" },
	quote: {
		paddingInlineStart: "0.9em",
		borderInlineStartWidth: 2,
		borderInlineStartStyle: "solid",
		borderInlineStartColor: color.lineStrong,
		color: color.muted,
		marginBlock: "4px",
	},
	callout: {
		display: "flex",
		gap: "0.6em",
		paddingBlock: space.lg,
		paddingInline: space.xl,
		borderRadius: radius.md,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 1px ${color.line}`,
		marginBlock: "4px",
	},
	calloutIcon: { flexShrink: 0, userSelect: "none", lineHeight: 1.5 },
	calloutText: { flexGrow: 1, minWidth: 0 },
	code: {
		marginBlock: "4px",
		paddingBlockStart: 32,
		paddingBlockEnd: 16,
		paddingInline: space.xl,
		borderRadius: radius.md,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 1px ${color.line}`,
		fontFamily: font.mono,
		fontSize: "0.85em",
		lineHeight: 1.6,
		tabSize: 2,
		overflowX: "auto",
		whiteSpace: "pre",
	},
	codeLabel: {
		position: "absolute",
		top: space.md,
		insetInlineStart: space.xl,
		fontFamily: font.mono,
		fontSize: font.xs,
		color: color.faint,
		userSelect: "none",
	},
	divider: { minHeight: 0, paddingBlock: "10px", cursor: "default" },
	rule: {
		height: 1,
		margin: 0,
		borderWidth: 0,
		backgroundColor: color.line,
	},
	embed: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		marginBlock: "4px",
		paddingBlock: space.md,
		paddingInline: space.lg,
		borderRadius: radius.md,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: { default: color.panel, ":hover": color.hover },
		boxShadow: shadow.sm,
		color: color.fg,
		textDecoration: "none",
		fontSize: "0.9em",
		cursor: "pointer",
		whiteSpace: "normal",
		transitionProperty: "background-color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	embedKind: {
		flexShrink: 0,
		display: "inline-flex",
		alignItems: "center",
		height: 20,
		paddingInline: space.sm,
		borderRadius: radius.full,
		backgroundColor: color.selected,
		color: color.muted,
		fontSize: font.xs,
		fontWeight: 500,
		textTransform: "capitalize",
	},
	embedTitle: { fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis" },
	embedDetail: { color: color.faint, fontSize: font.sm, marginInlineStart: "auto", flexShrink: 0 },
	hidden: { display: "none" },
	// inline marks
	bold: { fontWeight: 600 },
	italic: { fontStyle: "italic" },
	underline: { textDecorationLine: "underline" },
	strike: { textDecorationLine: "line-through" },
	inlineCode: {
		fontFamily: font.mono,
		fontSize: "0.85em",
		paddingInline: "0.3em",
		paddingBlock: "0.1em",
		borderRadius: radius.sm,
		backgroundColor: color.selected,
		color: color.fg,
	},
	link: {
		color: "inherit",
		textDecorationLine: "underline",
		textDecorationColor: `color-mix(in srgb, ${color.fg} 40%, transparent)`,
		textUnderlineOffset: "0.18em",
		cursor: "pointer",
	},
	mention: {
		paddingInline: "0.15em",
		borderRadius: radius.sm,
		color: color.fg,
		fontWeight: 500,
		textDecoration: "none",
		whiteSpace: "nowrap",
		cursor: "pointer",
		backgroundColor: { default: "transparent", ":hover": color.hover },
	},
	mentionAt: { color: color.faint, fontWeight: 400 },
	mentionObject: {
		textDecorationLine: "underline",
		textDecorationColor: `color-mix(in srgb, ${color.fg} 30%, transparent)`,
		textUnderlineOffset: "0.18em",
	},
})

// One level of nesting each, as a margin so a block's own padding (code, callout, quote) stays its
// own. Written out: StyleX compiles static objects only.
const nest = stylex.create({
	d0: { marginInlineStart: 0 },
	d1: { marginInlineStart: `calc(${editor.indent} * 1)` },
	d2: { marginInlineStart: `calc(${editor.indent} * 2)` },
	d3: { marginInlineStart: `calc(${editor.indent} * 3)` },
	d4: { marginInlineStart: `calc(${editor.indent} * 4)` },
	d5: { marginInlineStart: `calc(${editor.indent} * 5)` },
	d6: { marginInlineStart: `calc(${editor.indent} * 6)` },
})
const depthMargin = [nest.d0, nest.d1, nest.d2, nest.d3, nest.d4, nest.d5, nest.d6]
const bullets = [blockStyles.bullet0, blockStyles.bullet1, blockStyles.bullet2]

const depth = (block: Block) => Math.min(6, Math.max(0, indentOf(block)))

/** Whether the block's marker is drawn by CSS (bullets, numbers) or is a control (check box, toggle). */
const hasMarker = (block: Block) => isListLike(block.type)

/** The styles of a block element, by its data. */
export const blockStyle = (block: Block, first: boolean, hidden: boolean): ReadonlyArray<Style> => {
	const d = depth(block)
	return [
		blockStyles.block,
		depthMargin[d],
		hasMarker(block) && blockStyles.listItem,
		block.type === "heading1" && blockStyles.h1,
		block.type === "heading2" && blockStyles.h2,
		block.type === "heading3" && blockStyles.h3,
		(block.type === "bulleted" || block.type === "numbered") && blockStyles.list,
		block.type === "bulleted" && bullets[d % 3],
		block.type === "numbered" && blockStyles.number,
		block.type === "quote" && blockStyles.quote,
		block.type === "callout" && blockStyles.callout,
		block.type === "code" && blockStyles.code,
		block.type === "divider" && blockStyles.divider,
		first && blockStyles.first,
		hidden && blockStyles.hidden,
	]
}

export const markerStyle = (_block: Block): ReadonlyArray<Style> => [blockStyles.marker]

export const textStyle = (block: Block): ReadonlyArray<Style> => [
	blockStyles.text,
	block.type === "todo" && block.checked === true && blockStyles.done,
	block.type === "callout" && blockStyles.calloutText,
]

export const markStyle: Record<Mark, Style> = {
	bold: blockStyles.bold,
	italic: blockStyles.italic,
	underline: blockStyles.underline,
	strike: blockStyles.strike,
	code: blockStyles.inlineCode,
}

/** The element each block type is. Headings start at h2: the page title is the h1. */
export const blockTag = (block: Block) => {
	switch (block.type) {
		case "heading1":
			return "h2"
		case "heading2":
			return "h3"
		case "heading3":
			return "h4"
		case "quote":
			return "blockquote"
		case "code":
			return "pre"
		case "paragraph":
			return "p"
		default:
			return "div"
	}
}

export const isPerson = (mention: MentionRef) => mention.kind === "person" || mention.kind === "agent" || mention.kind === "user"

/** The class names of styles, for elements the Mount creates. */
export const classOf = (...styles: ReadonlyArray<Style>) => sx(...styles).class ?? ""

// ---------------------------------------------------------------------------
// The static copy
// ---------------------------------------------------------------------------

const inlineView = <M>(h: Html.H<M>, inline: Inline) => {
	if (inline.mention !== undefined) {
		const m = inline.mention
		const person = isPerson(m)
		const inner = person
			? [h.span.attrs(sx(blockStyles.mentionAt)).children("@"), m.label]
			: [h.span.attrs(sx(blockStyles.mentionObject)).children(m.label)]
		const href = m.href === undefined ? undefined : safeHref(m.href)
		return href === undefined
			? h.span.attrs({ "data-mention": m.kind, ...sx(blockStyles.mention) }).children(...inner)
			: h.a.attrs({ href, "data-mention": m.kind, ...sx(blockStyles.mention) }).children(...inner)
	}
	const marks = inline.marks ?? []
	const text = inline.text.endsWith("\n") ? [inline.text, h.br] : [inline.text]
	// one element per run, as the live editor writes it: the tag for meaning, data-marks for all of them
	const tag = marks.includes("code")
		? h.code
		: marks.includes("bold")
			? h.strong
			: marks.includes("italic")
				? h.em
				: marks.length > 0
					? h.span
					: null
	const run =
		tag === null ? text : [tag.attrs({ "data-marks": marks.join(" "), ...sx(...marks.map((m) => markStyle[m])) }).children(...text)]
	const href = inline.href === undefined ? undefined : safeHref(inline.href)
	if (href !== undefined) return h.a.attrs({ href, rel: "noopener noreferrer", ...sx(blockStyles.link) }).children(...run)
	return run.length === 1 ? run[0]! : h.span.children(...run)
}

const contentView = <M>(h: Html.H<M>, block: Block) =>
	h.span.attrs(sx(...textStyle(block))).children(...block.content.map((inline) => inlineView(h, inline)))

/**
 * Blocks as plain elements: the editor's static copy before it goes live, and the read-only view of
 * a document. Links are real links; nothing is HTML from the content.
 */
export const BlocksView = <M>(
	h: Html.H<M>,
	options: { readonly blocks: ReadonlyArray<Block>; readonly compact?: boolean; readonly label?: string; readonly style?: Style },
) => {
	const numbers = numbering(options.blocks)
	const hidden = hiddenBlocks(options.blocks)
	return h.div.attrs({ "aria-label": options.label, ...sx(blockStyles.doc, options.compact === true && blockStyles.compact, options.style) }).children(
		...options.blocks.map((block, index) => {
			const attrs = { "data-block": block.id, ...sx(...blockStyle(block, index === 0, hidden.has(block.id))) }
			switch (block.type) {
				case "divider":
					return h.div.attrs(attrs).children(h.hr.attrs(sx(blockStyles.rule)))
				case "embed": {
					const e = block.embed
					if (e === undefined) return h.div.attrs(attrs)
					const href = e.href === undefined ? undefined : safeHref(e.href)
					const inner = [
						h.span.attrs(sx(blockStyles.embedKind)).children(e.kind),
						h.span.attrs(sx(blockStyles.embedTitle)).children(e.title),
						e.detail !== undefined && h.span.attrs(sx(blockStyles.embedDetail)).children(e.detail),
					]
					return h.div
						.attrs(attrs)
						.children(href === undefined ? h.span.attrs(sx(blockStyles.embed)).children(...inner) : h.a.attrs({ href, ...sx(blockStyles.embed) }).children(...inner))
				}
				case "todo":
					return h.div.attrs(attrs).children(
						h.span
							.attrs(sx(...markerStyle(block)))
							.children(
								h.input
									.attrs({ type: "checkbox", "aria-label": "Done", ...sx(blockStyles.check) })
									.checked(block.checked === true)
									.disabled(true),
							),
						contentView(h, block),
					)
				case "toggle":
					return h.div.attrs(attrs).children(
						h.span
							.attrs(sx(...markerStyle(block)))
							.children(
								h.span
									.attrs({ "aria-hidden": "true", ...sx(blockStyles.toggleButton, block.collapsed !== true && blockStyles.toggleOpen) })
									.children("▶"),
							),
						contentView(h, block),
					)
				case "callout":
					return h.div
						.attrs(attrs)
						.children(h.span.attrs({ "aria-hidden": "true", ...sx(blockStyles.calloutIcon) }).children("💡"), contentView(h, block))
				case "code":
					return h.pre
						.attrs({ ...attrs, "data-language": block.language })
						.children(
							block.language !== undefined && h.span.attrs({ "aria-hidden": "true", ...sx(blockStyles.codeLabel) }).children(block.language),
							h.code.attrs(sx(...textStyle(block))).children(block.content.map((i) => i.text).join("")),
						)
				case "numbered":
					return h.div.attrs({ ...attrs, "data-number": String(numbers.get(block.id) ?? 1) }).children(contentView(h, block))
				default: {
					const tag = blockTag(block)
					const el = tag === "h2" ? h.h2 : tag === "h3" ? h.h3 : tag === "h4" ? h.h4 : tag === "blockquote" ? h.blockquote : tag === "p" ? h.p : h.div
					return el.attrs(attrs).children(contentView(h, block))
				}
			}
		}),
	)
}
