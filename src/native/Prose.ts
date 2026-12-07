import { Open } from "@effect/ui-native/kit/Linking"
import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { type Block, fromMarkdown, type Inline, indentOf, numbering } from "../Blocks.ts"
import { Icon } from "./Icon.ts"
import { themed, themeOf, themeSource } from "./Theme.ts"

// Prose on a phone: Markdown from people and agents as native text. Bold, italics, code, links,
// headings, lists, task lists, quotes, code blocks and tables each draw as the platform's own; a link
// opens in the app that handles it. Code blocks and tables scroll sideways. Markup it doesn't read,
// such as raw HTML, shows as written, never as markup.
//
//   Prose(h, { key: "body", props: { text: message.body, size: "reading" } })

const ProseMessage = UiSchema.TaggedEnum({ PressedLink: { url: Schema.String } })

// the system's monospace where the app hasn't loaded one
const MONO = "Menlo"
const OPENS = /^(?:https?:|mailto:|tel:)/iu

const styles = themed((t) => {
	const mono = { ...t.type.code, fontFamily: t.type.code.fontFamily ?? MONO }
	return {
		root: { gap: t.space.lg },
		body: { ...t.type.body, color: t.color.fg },
		// a conversation reads a size up
		reading: { fontSize: 16, lineHeight: 23 },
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
		box: { width: 16, height: 16, marginTop: 3, borderRadius: 4, borderWidth: 1.5, borderColor: t.color.lineStrong, alignItems: "center", justifyContent: "center" },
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
	} as const
})

/** A paragraph of `| a | b |` lines over a `|---|` rule: a table's rows, its head first. */
const tableOf = (text: string): ReadonlyArray<ReadonlyArray<string>> | null => {
	const lines = text.split("\n").map((line) => line.trim())
	if (lines.length < 2 || !lines.every((line) => line.startsWith("|") && line.endsWith("|"))) return null
	if (!/^\|(?:\s*:?-+:?\s*\|)+$/u.test(lines[1]!)) return null
	return [lines[0]!, ...lines.slice(2)].map((line) => line.slice(1, -1).split("|").map((cell) => cell.trim()))
}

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
})
export type ProseProps = typeof ProseProps.Type

export const Prose = Native.component({
	name: "Prose",
	props: ProseProps,
	model: Schema.Struct({}),
	message: ProseMessage,
	reads: { theme: themeSource },
}).make({
	init: () => ({}),
	update: {
		PressedLink: ($, { url }) => $.run(Open.make({ url }).pipe(Command.asNoop)),
	},
	view: (h) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const base = { ...s.body, ...(h.props.size === "reading" ? s.reading : {}) }
		const caret = h.props.streaming === true && h.text.key("caret").style(s.caret).children(" ▍")
		const blocks = parse(h.props.text)
		const numbers = numbering(blocks)

		const inline = (content: ReadonlyArray<Inline>) =>
			content.map((run, i) => {
				const marks = run.marks ?? []
				if (marks.length === 0 && run.href === undefined) return run.text
				const style = Object.assign({}, ...marks.map((mark) => s[mark]), run.href === undefined ? {} : s.link)
				const href = run.href
				const words = h.text.key(`r${i}`).style(style).children(marks.includes("code") ? ` ${run.text} ` : run.text)
				return href !== undefined && OPENS.test(href) ? words.prop("role", "link").on("press", () => ProseMessage.PressedLink({ url: href })) : words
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
				default: {
					const rows = tableOf(block.content.map((run) => run.text).join(""))
					if (rows === null) return words(block, {}, last)
					const row = (cells: ReadonlyArray<string>, head: boolean) =>
						cells.map((cell, n) => h.text.key(`c${n}`).style({ ...base, ...s.cell, ...(head ? s.headCell : {}) }).children(cell))
					return h.scroll.horizontal(true).style(s.table).prop("accessibilityLabel", "Table").children(
						h.view.children(
							h.view.key("head").style(s.headRow).children(...row(rows[0]!, true)),
							...rows.slice(1).map((cells, n) => h.view.key(`r${n}`).style(s.row).children(...row(cells, false))),
						),
					)
				}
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
