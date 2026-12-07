import { Image } from "@effect/ui-native/kit/Image"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import { type Block, headingsOf, type Inline, indentOf, numbering, plainText } from "../../../Blocks.ts"
import { formatValue } from "../../../domain/RecordQuery.ts"
import { Checkbox } from "../../../native/Checkbox.ts"
import { themed, themeOf } from "../../../native/Theme.ts"
import { type Collection, schemaOf } from "../domain/Doc.ts"

// A page's blocks drawn for reading on a phone: headings, lists, to-dos, quotes, callouts, code,
// pictures, and a database as its records. A to-do ticks in place; in edit mode a text block is a
// button that opens it for editing. Inline marks show; mentions and links read in the accent color.

export interface BlocksOptions<M> {
	readonly blocks: ReadonlyArray<Block>
	readonly collections: Readonly<Record<string, Collection>>
	/** toggles the reader opened */
	readonly open: ReadonlyArray<string>
	/** text blocks become buttons that open them for editing */
	readonly editing: boolean
	readonly onTick: (block: string, checked: boolean) => M
	readonly onToggle: (block: string) => M
	readonly onEdit: (block: string) => M
	/** a page linked from an embed or a database's record */
	readonly onOpen: (page: string) => M
}

const styles = themed((t) => ({
	blocks: { gap: t.space.md },
	h1: { ...t.type.section, fontSize: t.font.xl, color: t.color.fg, marginTop: t.space.md },
	h2: { ...t.type.section, fontSize: t.font.lg, color: t.color.fg, marginTop: t.space.sm },
	h3: { ...t.type.cardTitle, fontSize: t.font.base, color: t.color.fg },
	body: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	row: { flexDirection: "row", alignItems: "flex-start", gap: t.space.sm },
	marker: { ...t.type.body, fontSize: t.font.lg, color: t.color.muted, minWidth: 18, textAlign: "right" },
	flex: { flex: 1, minWidth: 0 },
	done: { color: t.color.muted, textDecorationLine: "line-through" },
	quote: { borderStartWidth: 3, borderColor: t.color.lineStrong, paddingStart: t.space.md },
	callout: { padding: t.space.lg, borderRadius: t.corner.card, backgroundColor: t.color.raised },
	code: { padding: t.space.lg, borderRadius: t.corner.control, backgroundColor: t.color.raised },
	mono: { fontFamily: "Menlo", fontSize: t.font.sm, color: t.color.fg },
	divider: { height: t.stroke.hairline, backgroundColor: t.color.line, marginVertical: t.space.sm },
	image: { width: "100%", aspectRatio: 16 / 9, borderRadius: t.corner.card, backgroundColor: t.color.raised },
	caption: { ...t.type.meta, color: t.color.muted, marginTop: t.space.xs },
	card: { gap: t.space.xxs, padding: t.space.lg, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	cardTitle: { ...t.type.body, fontWeight: t.weight.medium, color: t.color.fg },
	meta: { ...t.type.meta, color: t.color.muted },
	record: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.control, paddingVertical: t.space.xs, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	pressed: { backgroundColor: t.color.hover },
	editable: { borderRadius: t.corner.control, marginHorizontal: -t.space.sm, paddingHorizontal: t.space.sm },
	link: { color: t.color.accent },
	bold: { fontWeight: t.weight.semibold },
	italic: { fontStyle: "italic" },
	strike: { textDecorationLine: "line-through" },
	underline: { textDecorationLine: "underline" },
	inlineCode: { fontFamily: "Menlo", fontSize: t.font.sm, backgroundColor: t.color.raised },
	toc: { ...t.type.body, color: t.color.accent },
} as const))

type Styles = ReturnType<typeof styles>

const runs = <M>(h: Native.H<M>, s: Styles, content: ReadonlyArray<Inline>) =>
	content.map((inline, i) => {
		const marks = inline.marks ?? []
		const style = {
			...(marks.includes("bold") ? s.bold : {}),
			...(marks.includes("italic") ? s.italic : {}),
			...(marks.includes("strike") ? s.strike : {}),
			...(marks.includes("underline") ? s.underline : {}),
			...(marks.includes("code") ? s.inlineCode : {}),
			...(inline.mention !== undefined || inline.href !== undefined ? s.link : {}),
		}
		const text = inline.mention === undefined ? inline.text : `${inline.mention.icon === undefined ? (inline.mention.kind === "person" ? "@" : "") : `${inline.mention.icon} `}${inline.mention.label}`
		return h.text.key(`r${i}`).style(style).children(text)
	})

/** The blocks a collapsed toggle hides: those after it, indented under it. */
const hidden = (blocks: ReadonlyArray<Block>, open: ReadonlyArray<string>) => {
	const out = new Set<string>()
	let under: number | null = null
	for (const block of blocks) {
		if (under !== null && indentOf(block) > under) {
			out.add(block.id)
			continue
		}
		under = block.type === "toggle" && !open.includes(block.id) ? indentOf(block) : null
	}
	return out
}

const textTypes = new Set(["paragraph", "heading1", "heading2", "heading3", "bulleted", "numbered", "todo", "toggle", "quote", "callout", "code"])

export const Blocks = <M>(h: Native.H<M>, options: BlocksOptions<M>) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const { blocks, editing } = options
	const numbers = numbering(blocks)
	const skip = hidden(blocks, options.open)

	const text = (block: Block, style: object) =>
		h.text.style({ ...s.body, ...style }).prop("selectable", !editing).children(...runs(h, s, block.content))

	const draw = (block: Block) => {
		const pad = { marginStart: indentOf(block) * theme.space.xl }
		switch (block.type) {
			case "heading1": return h.text.style(s.h1).prop("role", "heading").children(...runs(h, s, block.content))
			case "heading2": return h.text.style(s.h2).prop("role", "heading").children(...runs(h, s, block.content))
			case "heading3": return h.text.style(s.h3).prop("role", "heading").children(...runs(h, s, block.content))
			case "bulleted":
				return h.view.style({ ...s.row, ...pad }).children(h.text.style(s.marker).prop("importantForAccessibility", "no").children("•"), h.view.style(s.flex).children(text(block, {})))
			case "numbered":
				return h.view.style({ ...s.row, ...pad }).children(h.text.style(s.marker).children(`${numbers.get(block.id) ?? 1}.`), h.view.style(s.flex).children(text(block, {})))
			case "todo":
				return h.view.style(pad).children(Checkbox(h, {
					key: block.id,
					checked: block.checked === true,
					label: plainText(block.content) || "To-do",
					onToggle: (checked) => options.onTick(block.id, checked),
					testID: `todo-${block.id}`,
				}))
			case "toggle": {
				const open = options.open.includes(block.id)
				return Pressable(h, { onPress: options.onToggle(block.id), props: { pressedStyle: s.pressed } })
					.style({ ...s.row, ...pad })
					.prop("role", "button")
					.prop("accessibilityLabel", plainText(block.content))
					.prop("accessibilityState", { expanded: open })
					.children(h.text.style(s.marker).prop("importantForAccessibility", "no").children(open ? "▾" : "▸"), h.view.style(s.flex).children(text(block, {})))
			}
			case "quote": return h.view.style(s.quote).children(text(block, {}))
			case "callout": return h.view.style(s.callout).children(text(block, {}))
			case "code": return h.scroll.horizontal(true).style(s.code).children(h.text.style(s.mono).prop("selectable", true).children(plainText(block.content)))
			case "divider": return h.view.style(s.divider).prop("importantForAccessibility", "no")
			case "image": {
				const caption = plainText(block.content)
				return h.view.children(
					block.image !== undefined && Image(h, { source: { uri: block.image.src }, resizeMode: "cover" })
						.style(block.image.width !== undefined && block.image.height !== undefined ? { ...s.image, aspectRatio: block.image.width / block.image.height } : s.image)
						.prop("accessibilityLabel", block.image.alt ?? caption),
					caption !== "" && h.text.style(s.caption).children(caption),
				)
			}
			case "embed": {
				const embed = block.embed
				if (embed === undefined) return h.view
				const card = h.view.style(s.card).children(
					h.text.style(s.cardTitle).children(embed.title),
					embed.detail !== undefined && h.text.style(s.meta).children(embed.detail),
				)
				return embed.kind === "page"
					? Pressable(h, { onPress: options.onOpen(embed.id), props: { pressedStyle: s.pressed } }).prop("role", "link").prop("accessibilityLabel", embed.title).children(card)
					: card
			}
			case "database": {
				const collection = block.embed === undefined ? undefined : options.collections[block.embed.id]
				if (collection === undefined) return h.view
				const schema = schemaOf(collection)
				const shown = schema.fields.slice(0, 2)
				return h.view.style(s.card).children(
					h.text.style(s.cardTitle).prop("role", "heading").children(collection.title),
					h.text.style(s.meta).children(`${collection.items.length} ${collection.items.length === 1 ? schema.title.toLowerCase() : `${schema.title.toLowerCase()}s`}`),
					...collection.items.slice(0, 12).map((item) => {
						const detail = shown.map((field) => formatValue(field, item.values[field.key])).filter((v) => v !== "").join(" · ")
						return h.view.key(item.id).style(s.record).children(
							h.view.style(s.flex).children(
								h.text.style(s.body).prop("numberOfLines", 1).children(item.title || "Untitled"),
								detail !== "" && h.text.style(s.meta).prop("numberOfLines", 1).children(detail),
							),
						)
					}),
					collection.items.length > 12 && h.text.style(s.meta).children(`${collection.items.length - 12} more in the browser`),
				)
			}
			case "toc":
				return h.view.style({ gap: theme.space.xs }).children(...headingsOf(blocks).map((heading) => h.text.key(heading.id).style({ ...s.toc, marginStart: (heading.level - 1) * theme.space.lg }).children(heading.text)))
			default: return text(block, {})
		}
	}

	return h.view.style(s.blocks).children(
		...blocks.filter((block) => !skip.has(block.id)).map((block) => {
			const drawn = draw(block)
			return editing && textTypes.has(block.type) && block.type !== "todo"
				? Pressable(h, { onPress: options.onEdit(block.id), props: { pressedStyle: s.pressed } })
					.key(block.id)
					.style(s.editable)
					.prop("role", "button")
					.prop("accessibilityLabel", `Edit: ${plainText(block.content) || "empty line"}`)
					.prop("testID", `block-${block.id}`)
					.children(drawn)
				: h.view.key(block.id).children(drawn)
		}),
	)
}
