import { Image } from "@effect/ui-native/kit/Image"
import { only } from "../../../Emit.ts"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import { type Block, headingsOf, type Inline, indentOf, mentionText, numbering, plainText, safeHref, tableRows } from "../../../Blocks.ts"
import { filterItems, formatValue, sortItems } from "../../../domain/RecordQuery.ts"
import { Checkbox } from "../../../native/Checkbox.ts"
import { InlineDatabase } from "../../../native/InlineDatabase.ts"
import { RecordChart } from "../../../native/RecordChart.ts"
import { RowSeparator } from "../../../native/Separator.ts"
import { themed, themeOf, pressFeedback } from "../../../native/Theme.ts"
import { type Collection, schemaOf, shownView, tabsOf, viewsOf } from "../domain/Doc.ts"
import { a11yState } from "../../../native/AccessibilityState.ts"
import { TextLink } from "../../../native/TextLink.ts"

// A page's blocks drawn for reading on a phone: headings, lists, to-dos, quotes, callouts, code,
// pictures, and a database as the first records of the view it shows, its views as tabs and Open
// for the rest. A to-do ticks in place. Inline marks show; mentions and links read in the accent
// color, and a page mention opens its page. Editing is the kit's native Editor.

/** What a database in the page asks for. */
export type DatabaseRequest =
	| { readonly _tag: "View"; readonly view: string }
	| { readonly _tag: "Rename"; readonly title: string }
	| { readonly _tag: "Open" }
	| { readonly _tag: "Create" }
	/** a row's own page */
	| { readonly _tag: "OpenRow"; readonly row: string }

/** How many of a database's records a page shows; Open shows them all. */
const PREVIEW = 5

export interface BlocksOptions<M> {
	readonly blocks: ReadonlyArray<Block>
	readonly collections: Readonly<Record<string, Collection>>
	/** toggles the reader opened */
	readonly open: ReadonlyArray<string>
	readonly onTick: (block: string, checked: boolean) => M
	/** to-dos and databases show but don't change, as on a public page */
	readonly readOnly?: boolean | undefined
	readonly onToggle: (block: string) => M
	/** a page linked from an embed or a database's record */
	readonly onOpen: (page: string) => M
	/** a long press on a page's mention: its actions */
	readonly onHold?: ((page: string) => M) | undefined
	/** a stored file's card was pressed: open it */
	readonly onFile?: ((href: string) => M) | undefined
	/** a database asked to show another view, be renamed, open on its own screen, or add a record */
	readonly onDatabase: (collection: string, request: DatabaseRequest) => M
	/** the page's own style: its typeface and smaller text */
	readonly face?: { readonly font: "default" | "serif" | "mono"; readonly small: boolean } | undefined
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
	// a synced block's line down its side: alike on every page that holds it
	synced: { borderStartWidth: 2, borderColor: t.color.warning, paddingStart: t.space.sm },
	callout: { padding: t.space.lg, borderRadius: t.corner.card, backgroundColor: t.color.raised },
	code: { padding: t.space.lg, borderRadius: t.corner.control, backgroundColor: t.color.raised },
	mono: { fontFamily: t.monospace, fontSize: t.font.sm, color: t.color.fg },
	divider: { height: t.stroke.hairline, backgroundColor: t.color.line, marginVertical: t.space.sm },
	image: { width: "100%", aspectRatio: 16 / 9, borderRadius: t.corner.card, backgroundColor: t.color.raised },
	caption: { ...t.type.meta, color: t.color.muted, marginTop: t.space.xs },
	card: { gap: t.space.xxs, padding: t.space.lg, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	cardTitle: { ...t.type.body, fontWeight: t.weight.medium, color: t.color.fg },
	meta: { ...t.type.meta, color: t.color.muted },
	record: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.control, paddingVertical: t.space.xs },
	pressed: { backgroundColor: t.color.hover },
	link: { color: t.color.accent },
	bold: { fontWeight: t.weight.semibold },
	italic: { fontStyle: "italic" },
	strike: { textDecorationLine: "line-through" },
	underline: { textDecorationLine: "underline" },
	inlineCode: { fontFamily: t.monospace, fontSize: t.font.sm, backgroundColor: t.color.raised },
	toc: { ...t.type.body, color: t.color.accent },
	table: { borderWidth: t.stroke.hairline, borderColor: t.color.line, borderRadius: t.corner.control, overflow: "hidden" },
	tableRow: { flexDirection: "row", borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	cell: { width: 132, paddingHorizontal: t.space.sm, paddingVertical: t.space.xs, borderEndWidth: t.stroke.hairline, borderColor: t.color.line },
	headCell: { backgroundColor: t.color.raised },
	cellText: { ...t.type.body, color: t.color.fg },
	headText: { fontWeight: t.weight.semibold },
} as const))

type Styles = ReturnType<typeof styles>

// a page mention with a link opens its page; one without (a page the reader can't open) is only words
// and a long press offers its actions
const runs = <M>(h: Native.H<M>, s: Styles, content: ReadonlyArray<Inline>, open: (page: string) => M, hold?: (page: string) => M) =>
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
		const text = inline.mention === undefined ? inline.text : mentionText(inline.mention)
		const run = h.text.key(`r${i}`).style(style)
		return inline.mention?.kind === "page" && inline.mention.href !== undefined
			? TextLink(h, run, open(inline.mention.id), hold?.(inline.mention.id)).children(text)
			: run.children(text)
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


export const Blocks = <M>(h: Native.H<M>, options: BlocksOptions<M>) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const { blocks } = options
	const numbers = numbering(blocks)
	const skip = hidden(blocks, options.open)

	// a serif the platform has: Georgia on iOS, the system serif on Android
	const face = options.face
	const family = face?.font === "mono" ? theme.monospace : face?.font === "serif" ? (theme.os === "android" ? "serif" : "Georgia") : undefined
	const own = { ...(family === undefined ? {} : { fontFamily: family }), ...(face?.small === true ? { fontSize: theme.font.base, lineHeight: Math.round(theme.font.base * 1.5) } : {}) }
	const text = (block: Block, style: object) =>
		h.text.style({ ...s.body, ...own, ...style }).prop("selectable", true).children(...runs(h, s, block.content, options.onOpen, options.onHold))

	const draw = (block: Block) => {
		const pad = { marginStart: indentOf(block) * theme.space.xl }
		switch (block.type) {
			case "heading1": return h.text.style(s.h1).prop("role", "heading").children(...runs(h, s, block.content, options.onOpen, options.onHold))
			case "heading2": return h.text.style(s.h2).prop("role", "heading").children(...runs(h, s, block.content, options.onOpen, options.onHold))
			case "heading3": return h.text.style(s.h3).prop("role", "heading").children(...runs(h, s, block.content, options.onOpen, options.onHold))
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
					readOnly: options.readOnly === true,
					testID: `todo-${block.id}`,
				}))
			case "toggle": {
				const open = options.open.includes(block.id)
				return Pressable(h, { onPress: options.onToggle(block.id), props: { ...pressFeedback(s.pressed) } })
					.style({ ...s.row, ...pad })
					.prop("role", "button")
					.prop("accessibilityLabel", plainText(block.content))
					.prop("accessibilityState", a11yState({ expanded: open }))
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
					// where a link card comes from: its app, or "Link"
					embed.kind !== "page" && embed.kind !== "file" && h.text.style(s.meta).children(embed.kind),
					h.text.style(s.cardTitle).children(embed.title),
					embed.detail !== undefined && h.text.style(s.meta).children(embed.detail),
				)
				if (embed.kind === "page") {
					return Pressable(h, { onPress: options.onOpen(embed.id), props: { ...pressFeedback(s.pressed) } }).prop("role", "link").prop("accessibilityLabel", embed.title).children(card)
				}
				// a stored file opens; one still uploading is only its card
				// so does a link: a connected app's card, or a bookmark
				const file = embed.uploading !== true && embed.href !== undefined && options.onFile !== undefined ? safeHref(embed.href) : undefined
				return file === undefined
					? card
					: Pressable(h, { onPress: options.onFile!(file), props: { ...pressFeedback(s.pressed) } }).prop("role", "link").prop("accessibilityLabel", embed.title).children(card)
			}
			case "database": {
				const collection = block.embed === undefined ? undefined : options.collections[block.embed.id]
				if (collection === undefined || block.embed === undefined) return h.view
				const id = block.embed.id
				const schema = schemaOf(collection)
				const saved = shownView(collection)
				const rows = sortItems(filterItems(collection.items, saved.view.filter, schema.fields), schema.fields, saved.view.sort, undefined)
				const shown = schema.fields.filter((f) => schema.card.includes(f.key))
				return InlineDatabase(h, {
					key: block.id,
					props: { block: block.id, title: collection.title, views: tabsOf(viewsOf(collection)), view: saved.id, count: rows.length, create: schema.create, empty: `No ${schema.title.toLowerCase()}s in this view`,
						...(collection.source === undefined ? {} : { linked: collection.source.title }),
						...(options.readOnly === true ? { can: [], openable: false } : {}) },
					onEmit: only({
						RequestedView: ({ view }) => options.onDatabase(id, { _tag: "View", view }),
						RequestedTitle: ({ title }) => options.onDatabase(id, { _tag: "Rename", title }),
						RequestedOpen: () => options.onDatabase(id, { _tag: "Open" }),
						RequestedCreate: () => options.onDatabase(id, { _tag: "Create" }),
					}),
					slots: {
						// a chart tab draws its chart, read-only; its settings are on the database's own screen
						view: saved.view.layout === "form" ? h.view.style(s.flex).children(
							h.text.style(s.body).prop("numberOfLines", 1).children(saved.view.form?.title ?? collection.title),
							saved.view.form?.description !== undefined && h.text.style(s.meta).prop("numberOfLines", 2).children(saved.view.form.description),
							saved.view.form?.closed !== undefined && h.text.style(s.meta).children("Not taking responses"),
						) : saved.view.layout === "chart" ? RecordChart(h, { key: `${block.id}:chart`, props: { label: `${collection.title} · ${saved.label}`, properties: schema.fields, items: rows, ...(saved.view.chart === undefined ? {} : { config: saved.view.chart }), editable: false, height: 160 } }) : h.view.children(
							...rows.slice(0, PREVIEW).map((item, i, preview) => {
								const detail = shown.map((field) => formatValue(field, item.values[field.key])).filter((v) => v !== "").join(" · ")
								const words = h.view.style(s.flex).children(
									h.text.style(s.body).prop("numberOfLines", 1).children(item.title || "Untitled"),
									detail !== "" && h.text.style(s.meta).prop("numberOfLines", 1).children(detail),
								)
								// a tap opens the row's own page; a reader who can't open it sees the row
								return h.view.key(item.id).children(
									options.readOnly === true
										? h.view.style(s.record).children(words)
										: Pressable(h, { onPress: options.onDatabase(id, { _tag: "OpenRow", row: item.id }), props: { ...pressFeedback(s.pressed) } })
											.style(s.record)
											.prop("role", "link")
											.prop("accessibilityLabel", detail === "" ? item.title || "Untitled" : `${item.title || "Untitled"}, ${detail}`)
											.prop("testID", `row-${item.id}`)
											.children(words),
									i < preview.length - 1 && RowSeparator(h, { inset: 0 }),
								)
							}),
							rows.length > PREVIEW && h.text.style(s.meta).children(`${rows.length - PREVIEW} more`),
						),
					},
				})
			}
			case "table": {
				// rows and columns, sideways when wider than the screen
				const rows = tableRows(block)
				const head = block.table?.header === true
				return h.scroll.horizontal(true).children(
					h.view.style(s.table).children(
						...rows.map((cells, row) =>
							h.view.key(String(row)).style({ ...s.tableRow, ...(row === rows.length - 1 ? { borderBottomWidth: 0 } : {}) }).children(
								...cells.map((content, column) =>
									h.view.key(String(column)).style({ ...s.cell, ...(head && row === 0 ? s.headCell : {}) }).children(
										h.text.style({ ...s.cellText, ...(head && row === 0 ? s.headText : {}) }).children(plainText(content)),
									),
								),
							),
						),
					),
				)
			}
			case "toc":
				return h.view.style({ gap: theme.space.xs }).children(...headingsOf(blocks).map((heading) => h.text.key(heading.id).style({ ...s.toc, marginStart: (heading.level - 1) * theme.space.lg }).children(heading.text)))
			default: return text(block, {})
		}
	}

	return h.view.style(s.blocks).children(
		...blocks.filter((block) => !skip.has(block.id)).map((block) => h.view.key(block.id).style(block.synced === undefined ? {} : s.synced).children(draw(block))),
	)
}
