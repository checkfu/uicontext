import { Open } from "@effect/ui-native/kit/Linking"
import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { type Block, fromMarkdown, type Inline, indentOf, numbering, parseInline, plainText, tableRows } from "../Blocks.ts"
import { Icon } from "./Icon.ts"
import { themed, themeOf, themeSource, lineOf } from "./Theme.ts"
import { TextLink } from "./TextLink.ts"
import { Citation, citationName, splitCitations } from "../domain/Citation.ts"
import { Actor } from "../domain/Actor.ts"
import { mentionSegments } from "../Mention.ts"

// Prose on a phone: Markdown from people and agents as native text. Bold, italics, code, links,
// headings, lists, task lists, quotes, code blocks and tables each draw as the platform's own; a link
// opens in the app that handles it. Code blocks and tables scroll sideways. Markup it doesn't read,
// such as raw HTML, shows as written, never as markup.
//
//   Prose(h, { key: "body", props: { text: message.body, size: "reading" } })

const ProseMessage = UiSchema.TaggedEnum({ PressedLink: { url: Schema.String }, PressedCitation: { id: Schema.String } })

export const ProseEvents = UiSchema.TaggedEnum({
	/** a `[n]` marker was pressed: open the source it names */
	RequestedOpenCitation: { id: Schema.String },
})

const OPENS = /^(?:https?:|mailto:|tel:)/iu

const styles = themed((t) => {
	const mono = t.type.code
	return {
		root: { gap: t.space.lg },
		body: { ...t.type.body, color: t.color.fg },
		// a conversation reads a size up
		reading: { fontSize: t.font.lg, lineHeight: lineOf(t, "body", t.font.lg) },
		heading1: { ...t.type.section, color: t.color.fg },
		heading2: { ...t.type.cardTitle, fontSize: t.font.lg, color: t.color.fg },
		heading3: { ...t.type.cardTitle, color: t.color.fg },
		bold: { fontWeight: t.weight.semibold },
		italic: { fontStyle: "italic" },
		underline: { textDecorationLine: "underline" },
		strike: { textDecorationLine: "line-through", color: t.color.muted },
		code: { fontFamily: mono.fontFamily, fontSize: mono.fontSize - 1, backgroundColor: t.color.hover },
		link: { color: t.color.accent, textDecorationLine: "underline" },
		pre: { flexGrow: 0, borderRadius: t.corner.control, backgroundColor: t.color.panel, borderWidth: t.stroke.hairline, borderColor: t.color.line },
		preBody: { paddingHorizontal: t.space.lg, paddingVertical: t.space.md },
		mono: { ...mono, color: t.color.fg },
		list: { gap: t.space.xs },
		item: { flexDirection: "row", gap: t.space.sm },
		marker: { minWidth: 18, textAlign: "right", color: t.color.muted, fontVariant: ["tabular-nums"] },
		box: { width: 16, height: 16, marginTop: 3, borderRadius: t.corner.tag - 1, borderWidth: 1.5, borderColor: t.color.lineStrong, alignItems: "center", justifyContent: "center" },
		boxOn: { backgroundColor: t.color.accent, borderColor: t.color.accent },
		itemBody: { flex: 1, minWidth: 0 },
		quote: { paddingStart: t.space.lg, borderStartWidth: 3, borderStartColor: t.color.lineStrong },
		quoteText: { color: t.color.muted },
		rule: { height: t.stroke.hairline, backgroundColor: t.color.line, marginVertical: t.space.xs },
		table: { flexGrow: 0, borderRadius: t.corner.control, borderWidth: t.stroke.hairline, borderColor: t.color.line },
		row: { flexDirection: "row", borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
		headRow: { flexDirection: "row", backgroundColor: t.color.panel },
		cell: { width: 140, paddingHorizontal: t.space.md, paddingVertical: t.space.sm },
		headCell: { fontWeight: t.weight.semibold },
		caret: { color: t.color.faint },
		mention: { color: t.color.info, fontWeight: t.weight.medium },
		mentionAgent: { color: t.color.agent },
		cite: { ...t.type.meta, fontSize: t.font.meta, fontWeight: t.weight.semibold, color: t.color.accent, backgroundColor: t.color.selected, fontVariant: ["tabular-nums"] },
	} as const
})

// A long conversation draws every message on each streamed token, so parsed messages are kept by
// their text: an unchanged one costs a lookup, not a parse. The oldest go first past the limit.
const parsed = new Map<string, ReadonlyArray<Block>>()
const LIMIT = 400
const parse = (text: string) => {
	const known = parsed.get(text)
	if (known !== undefined) return known
	let n = 0
	const blocks = fromMarkdown(text, () => `b${n++}`)
	if (parsed.size >= LIMIT) parsed.delete(parsed.keys().next().value!)
	parsed.set(text, blocks)
	return blocks
}

const LISTS = new Set(["bulleted", "numbered", "todo"])

export const ProseProps = /* @__PURE__ */ Schema.Struct({
	text: Schema.String,
	/** "reading": a size up, for a conversation; "body" by default */
	size: Schema.optional(Schema.Literals(["body", "reading"])),
	/** a reply still arriving: a caret after its last words */
	streaming: Schema.optional(Schema.Boolean),
	/** what an answer cites: each `[n]` marker naming one draws as a small number to press */
	citations: Schema.optional(Schema.Array(Citation)),
	/** who "@Name" in the words can be: each one named draws in the mention color (an agent's own) */
	mentions: Schema.optional(Schema.Array(Actor)),
})
export type ProseProps = typeof ProseProps.Type

// a plain web address in the words, as the web's Markdown links one; a sentence's last mark stays outside
const ADDRESS = /https?:\/\/[^\s<>()\]]*[^\s<>()\].,;:!?*_'"]/gu

/** Plain runs split so each web address in them is a link run of its own. Code and links stay as they are. */
const withAddresses = (content: ReadonlyArray<Inline>): ReadonlyArray<Inline> =>
	content.flatMap((run) => {
		if (run.href !== undefined || run.marks?.includes("code") === true) return [run]
		const out: Array<Inline> = []
		let at = 0
		for (const found of run.text.matchAll(ADDRESS)) {
			if (found.index > at) out.push({ ...run, text: run.text.slice(at, found.index) })
			out.push({ ...run, text: found[0], href: found[0] })
			at = found.index + found[0].length
		}
		if (out.length === 0) return [run]
		if (at < run.text.length) out.push({ ...run, text: run.text.slice(at) })
		return out
	})

export const Prose = Native.component({
	name: "Prose",
	props: ProseProps,
	model: Schema.Struct({}),
	message: ProseMessage,
	events: ProseEvents,
	reads: { theme: themeSource },
}).make({
	init: () => ({}),
	update: {
		PressedLink: ($, { url }) => $.run(Open.make({ url }).pipe(Command.asNoop)),
		PressedCitation: ($, { id }) => $.emit(ProseEvents.RequestedOpenCitation({ id })),
	},
	view: (h) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const base = { ...s.body, ...(h.props.size === "reading" ? s.reading : {}) }
		const caret = h.props.streaming === true && h.text.key("caret").style(s.caret).children(" ▍")
		const blocks = parse(h.props.text)
		const numbers = numbering(blocks)

		const citations = h.props.citations ?? []
		// plain words with their `[n]` markers drawn as numbers
		const cited = (text: string, i: number | string) =>
			citations.length === 0 ? [text] : splitCitations(text, citations).map((part, j) => {
				if (typeof part === "string") return part
				const marker = h.text.key(`c${i}:${j}`).style(s.cite).prop("accessibilityLabel", citationName(part)).children(`\u2009${part.label}\u2009`)
				return part.unavailable === true ? marker : TextLink(h, marker, () => ProseMessage.PressedCitation({ id: part.id }))
			})
		const mentions = h.props.mentions ?? []
		// plain words with their "@Name" mentions picked out
		const named = (text: string, i: number) =>
			mentions.length === 0
				? cited(text, i)
				: mentionSegments(text, mentions).flatMap((part, j) =>
						part._tag === "Text"
							? cited(part.text, `${i}.${j}`)
							: [h.text.key(`m${i}:${j}`).style({ ...s.mention, ...(part.actor.kind === "person" ? {} : s.mentionAgent) }).children(part.text)],
					)
		const inline = (content: ReadonlyArray<Inline>) =>
			withAddresses(content).flatMap((run, i) => {
				const marks = run.marks ?? []
				if (marks.length === 0 && run.href === undefined) return named(run.text, i)
				const style = Object.assign({}, ...marks.map((mark) => s[mark]), run.href === undefined ? {} : s.link)
				const href = run.href
				// code pads with narrow no-break spaces: a line can't end on its padding, an empty chip
				const words = h.text.key(`r${i}`).style(style).children(marks.includes("code") ? `\u202F${run.text}\u202F` : run.text)
				return href !== undefined && OPENS.test(href) ? TextLink(h, words, () => ProseMessage.PressedLink({ url: href })) : words
			})

		const words = (block: Block, style: object, last: boolean) =>
			h.text.style({ ...base, ...style }).prop("selectable", true).children(...inline(block.content), last && caret)

		const draw = (block: Block, last: boolean) => {
			switch (block.type) {
				case "heading1": return words(block, s.heading1, last).prop("role", "heading")
				case "heading2": return words(block, s.heading2, last).prop("role", "heading")
				case "heading3": return words(block, s.heading3, last).prop("role", "heading")
				case "quote":
				case "callout": return h.view.style(s.quote).children(words(block, s.quoteText, last))
				case "divider": return h.view.style(s.rule)
				case "code":
					return h.scroll
						.horizontal(true)
						.style(s.pre)
						.contentContainerStyle(s.preBody)
						.prop("accessibilityLabel", block.language === undefined ? "Code" : `${block.language} code`)
						.children(h.text.style(s.mono).prop("selectable", true).children(block.content.map((run) => run.text).join("")))
				case "table": {
					const rows = tableRows(block)
					const head = block.table?.header === true
					const row = (cells: ReadonlyArray<ReadonlyArray<Inline>>, isHead: boolean) =>
						cells.map((cell, n) => h.text.key(`c${n}`).style({ ...base, ...s.cell, ...(isHead ? s.headCell : {}) }).children(...inline(cell)))
					return h.scroll.horizontal(true).style(s.table).prop("accessibilityLabel", "Table").children(
						h.view.children(
							head && h.view.key("head").style(s.headRow).children(...row(rows[0]!, true)),
							...rows.slice(head ? 1 : 0).map((cells, n) => h.view.key(`r${n}`).style(s.row).children(...row(cells, false))),
						),
					)
				}
				default: return words(block, {}, last)
			}
		}

		const item = (block: Block, last: boolean) => {
			const marker =
				block.type === "todo"
					? h.view
							.style({ ...s.box, ...(block.checked === true ? s.boxOn : {}) })
							.prop("accessibilityLabel", block.checked === true ? "Done" : "Not done")
							.children(block.checked === true && Icon(h, "check", { size: 12, color: theme.color.accentFg }))
					: h.text.style({ ...base, ...s.marker }).prop("importantForAccessibility", "no").children(block.type === "numbered" ? `${numbers.get(block.id) ?? 1}.` : "•")
			return h.view.key(block.id).style({ ...s.item, paddingStart: indentOf(block) * 20 }).children(marker, h.view.style(s.itemBody).children(words(block, {}, last)))
		}

		// a run of list items sits together; every other block stands apart
		const groups: Array<Array<Block>> = []
		for (const block of blocks) {
			const open = groups.at(-1)
			if (open !== undefined && LISTS.has(block.type) && LISTS.has(open[0]!.type)) open.push(block)
			else groups.push([block])
		}
		const end = blocks.at(-1)
		const inText = end !== undefined && end.type !== "code" && end.type !== "divider"
		return h.view.style(s.root).children(
			...groups.map((group, g) => {
				const last = inText && g === groups.length - 1
				const first = group[0]!
				return LISTS.has(first.type)
					? h.view.key(first.id).style(s.list).children(...group.map((block, i) => item(block, last && i === group.length - 1)))
					: h.view.key(first.id).children(draw(first, last))
			}),
			!inText && caret,
		)
	},
})

/**
 * A short passage's inline Markdown, such as a quoted source: code, bold and italics drawn, the
 * marks gone, in one text that clamps to `lines`. Links read as their words. The style is the line's.
 *
 *   ProseLine(h, source.quote, { style: s.quote, lines: 2 })
 */
export const ProseLine = <M>(h: Native.H<M>, text: string, options: { readonly style?: object; readonly lines?: number; readonly breaks?: boolean } = {}) => {
	const s = styles(themeOf(h))
	const runs = parseInline(options.breaks === true ? text : text.replaceAll("\n", " "))
	return h.text
		.style(options.style ?? s.body)
		.prop("numberOfLines", options.lines ?? 0)
		.prop("accessibilityLabel", plainText(runs))
		.children(...runs.map((run, i) => {
			const marks = run.marks ?? []
			if (marks.length === 0) return run.text
			return h.text.key(`r${i}`).style(Object.assign({}, ...marks.map((mark) => s[mark]))).children(marks.includes("code") ? `\u202F${run.text}\u202F` : run.text)
		}))
}

/** A passage's inline Markdown as the words it says: for an accessible name. */
export const proseWords = (text: string) => plainText(parseInline(text))

