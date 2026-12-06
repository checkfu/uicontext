import type { View } from "effect/ui"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { contract } from "./agent/Agent.ts"
import { buttonStyle } from "./Button.ts"
import { direction, inlineKey } from "./Direction.ts"
import { type Style, sx, liveRegion } from "./Sx.ts"
import { choice, color, corner, density, elevation, font, motion, space, stroke } from "./tokens.stylex.ts"
import { FileName, KindTile } from "./FileList.ts"
import { Spoken } from "./Spoken.ts"
import { countLabel, localeOf, localeSource, t } from "./Locale.ts"

// Deliverable Viewer: the finished file an agent hands back, and a viewer to read it before you take it.
//
// - `DeliverableCard`: the file in the conversation: its kind, its name ("Account-Plan.pptx"),
//   "Slides · PPTX", Open and Download.
// - `DeliverableViewer`: the file open beside the work. Slides and documents page like a reader
//   (‹ 3 / 8 ›, arrow keys, a rail of page thumbnails, zoom from Fit to 200%); a spreadsheet shows its
//   grid with column letters, row numbers and its sheets as tabs. Download, Expand and Close are the
//   app's: the viewer asks and the app answers.
//
// The content is data (`DeliverableContent`), so the same file draws as a page, a thumbnail and,
// with `SlidePaper`, `DocPaper` and `SheetGrid`, anywhere else. A page's type is sized in units of
// the page's own width, so a thumbnail is the page, smaller.
//
//   DeliverableCard(h, { name: "Account-Plan.pptx", content, onOpen: Msg.ClickedOpen({ id }), onDownload: Msg.ClickedDownload({ id }) })
//   DeliverableViewer(h, { key: id, props: { id, name, content, initialPage: 7 },
//     onEmit: { RequestedClose: ..., RequestedExpand: ..., RequestedDownload: ... } })

// ---------------------------------------------------------------------------
// Content
// ---------------------------------------------------------------------------

/** One bar of a slide's chart. */
export const DeliverableBar = Schema.Struct({
	label: Schema.String,
	value: Schema.Number,
	/** already formatted, over the bar: "$1.2M" */
	display: Schema.String,
	/** the bar the slide is about: drawn in the accent */
	highlight: Schema.optional(Schema.Boolean),
})

export const DeliverableSlide = Schema.Struct({
	title: Schema.String,
	/** a small line above the title: the section, "Forecast" */
	eyebrow: Schema.optional(Schema.String),
	subtitle: Schema.optional(Schema.String),
	/** a title slide: the deck's name on the deck's color */
	cover: Schema.optional(Schema.Boolean),
	bullets: Schema.optional(Schema.Array(Schema.String)),
	/** big numbers in a row: "$2.4M" over "Current ARR" */
	stats: Schema.optional(Schema.Array(Schema.Struct({ value: Schema.String, label: Schema.String }))),
	chart: Schema.optional(Schema.Struct({ label: Schema.String, bars: Schema.Array(DeliverableBar) })),
	/** short labelled notes beside a chart: "Risks", "Next steps" */
	notes: Schema.optional(Schema.Array(Schema.Struct({ label: Schema.String, text: Schema.String }))),
	/** where the numbers came from, at the foot of the slide */
	source: Schema.optional(Schema.String),
})
export type DeliverableSlide = typeof DeliverableSlide.Type

export const DeliverableTable = Schema.Struct({
	columns: Schema.Array(Schema.String),
	rows: Schema.Array(Schema.Array(Schema.String)),
})

export const DocBlock = Schema.Union([
	Schema.TaggedStruct("Heading", { text: Schema.String, level: Schema.Literals([1, 2]) }),
	Schema.TaggedStruct("Paragraph", { text: Schema.String }),
	Schema.TaggedStruct("Bullets", { items: Schema.Array(Schema.String) }),
	Schema.TaggedStruct("Table", { table: DeliverableTable }),
	/** a boxed sentence that matters most: a decision, a risk */
	Schema.TaggedStruct("Callout", { text: Schema.String }),
])
export type DocBlock = typeof DocBlock.Type

export const DeliverableSheetTab = Schema.Struct({
	name: Schema.String,
	columns: Schema.Array(Schema.Struct({
		label: Schema.String,
		/** numbers line up at the end */
		align: Schema.optional(Schema.Literals(["start", "end"])),
		/** in characters; 14 by default */
		width: Schema.optional(Schema.Number),
	})),
	/** each cell already formatted, in the reader's locale */
	rows: Schema.Array(Schema.Array(Schema.String)),
	/** a last row set apart: totals */
	total: Schema.optional(Schema.Array(Schema.String)),
	/** rows the agent marked, by index: a mismatch to look at, a best pick */
	marks: Schema.optional(Schema.Array(Schema.Struct({ row: Schema.Number, tone: Schema.Literals(["danger", "warning", "success"]) }))),
})
export type DeliverableSheetTab = typeof DeliverableSheetTab.Type

/** What a deliverable holds: slides, the pages of a document, or the sheets of a spreadsheet. */
export const DeliverableContent = Schema.Union([
	Schema.TaggedStruct("Slides", { slides: Schema.Array(DeliverableSlide) }),
	Schema.TaggedStruct("Document", { pages: Schema.Array(Schema.Struct({ blocks: Schema.Array(DocBlock) })) }),
	Schema.TaggedStruct("Sheet", { sheets: Schema.Array(DeliverableSheetTab) }),
])
export type DeliverableContent = typeof DeliverableContent.Type

/** "Slides", "Document" or "Spreadsheet": what people call the content. */
export const deliverableKind = (content: DeliverableContent) =>
	content._tag === "Slides" ? "Slides" : content._tag === "Document" ? "Document" : "Spreadsheet"

/** The file's format, from its name: "PPTX". */
export const deliverableFormat = (name: string) => /\.([a-z0-9]+)$/iu.exec(name)?.[1]?.toUpperCase() ?? ""

/** How many pages the reader steps through; a spreadsheet has none. */
export const pageCount = (content: DeliverableContent) =>
	content._tag === "Slides" ? content.slides.length : content._tag === "Document" ? content.pages.length : 0

/** "8 slides", "3 pages", "2 sheets"; in the reader's language when given `h`. */
export const deliverableDetail = (content: DeliverableContent, locale?: string, from: object = {}) =>
	content._tag === "Slides" ? countLabel(from, content.slides.length, "slide", locale)
		: content._tag === "Document" ? countLabel(from, content.pages.length, "page", locale)
		: countLabel(from, content.sheets.length, "sheet", locale)

// ---------------------------------------------------------------------------
// Pages
// ---------------------------------------------------------------------------

// Type on a page is sized in `cqw`, hundredths of the page's own width, so a page draws the same at
// 1,200 pixels and as a 140-pixel thumbnail.
const paper = stylex.create({
	slide: {
		containerType: "inline-size", position: "relative", boxSizing: "border-box", aspectRatio: "16 / 9", overflow: "hidden",
		display: "flex", flexDirection: "column", gap: "2.2cqw", paddingBlock: "4.6cqw", paddingInline: "5.4cqw",
		backgroundColor: color.panel, color: color.fg, fontSize: "1.7cqw", lineHeight: 1.4, textAlign: "start",
	},
	cover: { justifyContent: "flex-end", backgroundColor: choice.indigo, color: color.panel, gap: "1.6cqw" },
	coverMark: { position: "absolute", top: "5cqw", insetInlineStart: "5.4cqw", width: "6cqw", height: "0.7cqw", backgroundColor: "currentColor", opacity: 0.6 },
	eyebrow: { display: "flex", alignItems: "center", gap: "1.4cqw", margin: 0, color: choice.indigo, fontSize: "1.35cqw", fontWeight: 600, letterSpacing: "0.02em" },
	eyebrowCover: { color: "inherit", opacity: 0.75 },
	rule: { flexGrow: 1, height: "0.12cqw", backgroundColor: "currentColor", opacity: 0.35 },
	title: { margin: 0, fontSize: "3.3cqw", lineHeight: 1.15, fontWeight: 600, letterSpacing: "-0.02em", textWrap: "balance" },
	coverTitle: { fontSize: "5.4cqw", maxWidth: "70cqw" },
	subtitle: { margin: 0, color: color.muted, fontSize: "1.6cqw", maxWidth: "75cqw" },
	coverSubtitle: { color: "inherit", opacity: 0.8 },
	body: { display: "flex", gap: "2.4cqw", flexGrow: 1, minHeight: 0 },
	column: { display: "flex", flexDirection: "column", gap: "1.2cqw", flexGrow: 1, flexBasis: 0, minWidth: 0 },
	wide: { flexGrow: 1.4 },
	bullets: { display: "flex", flexDirection: "column", gap: "1.2cqw", margin: 0, paddingInlineStart: "2.4cqw", fontSize: "1.9cqw" },
	stats: { display: "flex", gap: "1.6cqw" },
	stat: { display: "flex", flexDirection: "column", gap: "0.4cqw", flexGrow: 1, flexBasis: 0, minWidth: 0, padding: "1.6cqw", borderRadius: "0.8cqw", backgroundColor: color.raised },
	statValue: { fontSize: "3.6cqw", fontWeight: 600, letterSpacing: "-0.02em", fontVariantNumeric: "tabular-nums", color: choice.indigo },
	statLabel: { color: color.muted, fontSize: "1.35cqw" },
	chart: { display: "flex", flexDirection: "column", gap: "1cqw", flexGrow: 1, minHeight: 0, padding: "1.6cqw", borderRadius: "0.8cqw", borderWidth: "0.1cqw", borderStyle: "solid", borderColor: color.line },
	chartLabel: { margin: 0, fontSize: "1.4cqw", fontWeight: 600 },
	bars: { display: "flex", alignItems: "flex-end", gap: "2cqw", flexGrow: 1, minHeight: 0, paddingInline: "1cqw", borderBottomWidth: "0.12cqw", borderBottomStyle: "solid", borderBottomColor: color.lineStrong },
	barColumn: { display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-end", gap: "0.6cqw", flexGrow: 1, flexBasis: 0, height: "100%", minWidth: 0 },
	barValue: { fontSize: "1.3cqw", fontWeight: 600, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	bar: { width: "100%", maxWidth: "9cqw", borderStartStartRadius: "0.4cqw", borderStartEndRadius: "0.4cqw", backgroundColor: color.lineStrong },
	barOn: { backgroundColor: choice.indigo },
	barLabels: { display: "flex", gap: "2cqw", paddingInline: "1cqw" },
	barLabel: { flexGrow: 1, flexBasis: 0, minWidth: 0, color: color.muted, fontSize: "1.2cqw", textAlign: "center", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	notes: { display: "flex", flexDirection: "column", gap: "1cqw" },
	note: { display: "flex", flexDirection: "column", gap: "0.3cqw", paddingBlock: "1cqw", paddingInline: "1.4cqw", borderRadius: "0.6cqw", backgroundColor: color.raised },
	noteLabel: { color: choice.indigo, fontSize: "1.2cqw", fontWeight: 600 },
	noteText: { fontSize: "1.35cqw" },
	foot: { display: "flex", justifyContent: "space-between", gap: "2cqw", color: color.faint, fontSize: "1.1cqw" },
	// a document page: US letter
	doc: {
		containerType: "inline-size", boxSizing: "border-box", aspectRatio: "8.5 / 11", overflow: "hidden",
		display: "flex", flexDirection: "column", gap: "2.4cqw", paddingBlock: "9cqw", paddingInline: "9.5cqw",
		backgroundColor: color.panel, color: color.fg, fontSize: "1.95cqw", lineHeight: 1.55, textAlign: "start",
	},
	h1: { margin: 0, fontSize: "4.2cqw", lineHeight: 1.2, fontWeight: 600, letterSpacing: "-0.02em" },
	h2: { margin: 0, marginTop: "1.2cqw", fontSize: "2.6cqw", lineHeight: 1.3, fontWeight: 600 },
	p: { margin: 0 },
	list: { display: "flex", flexDirection: "column", gap: "0.8cqw", margin: 0, paddingInlineStart: "3.4cqw" },
	callout: { margin: 0, paddingBlock: "1.8cqw", paddingInline: "2.4cqw", borderRadius: "0.8cqw", borderInlineStartWidth: "0.6cqw", borderInlineStartStyle: "solid",
		borderInlineStartColor: choice.indigo, backgroundColor: color.raised },
	table: { width: "100%", borderCollapse: "collapse", fontSize: "1.65cqw", fontVariantNumeric: "tabular-nums" },
	th: { paddingBlock: "0.9cqw", paddingInline: "1cqw", textAlign: "start", fontWeight: 600, borderBottomWidth: "0.2cqw", borderBottomStyle: "solid", borderBottomColor: color.lineStrong },
	td: { paddingBlock: "0.9cqw", paddingInline: "1cqw", borderBottomWidth: "0.1cqw", borderBottomStyle: "solid", borderBottomColor: color.line },
})

const tableOf = <M>(h: Html.H<M>, table: typeof DeliverableTable.Type, style?: Style) =>
	h.table.attrs(sx(paper.table, style)).children(
		h.thead.children(h.tr.children(table.columns.map((c, i) => h.th.key(`c${i}`).attrs({ scope: "col", ...sx(paper.th) }).children(c)))),
		h.tbody.children(table.rows.map((row, r) => h.tr.key(`r${r}`).children(row.map((cell, i) => h.td.key(`c${i}`).attrs(sx(paper.td)).children(cell))))),
	)

/** One slide, drawn at whatever width its box gives it. */
export const SlidePaper = <M>(h: Html.H<M>, slide: DeliverableSlide, options: { readonly number?: number; readonly style?: Style } = {}) => {
	if (slide.cover === true) {
		return h.div.attrs(sx(paper.slide, paper.cover, options.style)).children(
			h.span.attrs({ "aria-hidden": "true", ...sx(paper.coverMark) }),
			slide.eyebrow !== undefined && h.p.attrs(sx(paper.eyebrow, paper.eyebrowCover)).children(slide.eyebrow),
			h.p.attrs({ role: "heading", "aria-level": "2", ...sx(paper.title, paper.coverTitle) }).children(slide.title),
			slide.subtitle !== undefined && h.p.attrs(sx(paper.subtitle, paper.coverSubtitle)).children(slide.subtitle),
		)
	}
	const max = Math.max(1, ...(slide.chart?.bars ?? []).map((b) => b.value))
	const side = (slide.notes ?? []).length > 0
	return h.div.attrs(sx(paper.slide, options.style)).children(
		slide.eyebrow !== undefined && h.p.attrs(sx(paper.eyebrow)).children(slide.eyebrow, h.span.attrs({ "aria-hidden": "true", ...sx(paper.rule) })),
		h.p.attrs({ role: "heading", "aria-level": "2", ...sx(paper.title) }).children(slide.title),
		slide.subtitle !== undefined && h.p.attrs(sx(paper.subtitle)).children(slide.subtitle),
		h.div.attrs(sx(paper.body)).children(
			h.div.attrs(sx(paper.column, side && paper.wide)).children(
				slide.stats !== undefined && h.div.attrs(sx(paper.stats)).children(slide.stats.map((s, i) => h.div.key(`s${i}`).attrs(sx(paper.stat)).children(
					h.span.attrs(sx(paper.statValue)).children(s.value),
					h.span.attrs(sx(paper.statLabel)).children(s.label),
				))),
				slide.bullets !== undefined && h.ul.attrs(sx(paper.bullets)).children(slide.bullets.map((b, i) => h.li.key(`b${i}`).children(b))),
				slide.chart !== undefined && h.figure.attrs({ "aria-label": slide.chart.label, ...sx(paper.chart) }).children(
					h.figcaption.attrs(sx(paper.chartLabel)).children(slide.chart.label),
					h.div.attrs(sx(paper.bars)).children(slide.chart.bars.map((bar, i) => h.div.key(`v${i}`).attrs(sx(paper.barColumn)).children(
						h.span.attrs(sx(paper.barValue)).children(bar.display),
						h.span.attrs({ "aria-hidden": "true", class: sx(paper.bar, bar.highlight === true && paper.barOn).class, style: `height:${Math.max(2, (bar.value / max) * 78)}%` }),
					))),
					h.div.attrs({ "aria-hidden": "true", ...sx(paper.barLabels) }).children(slide.chart.bars.map((bar, i) => h.span.key(`l${i}`).attrs(sx(paper.barLabel)).children(bar.label))),
				),
			),
			side && h.div.attrs(sx(paper.column, paper.notes)).children((slide.notes ?? []).map((n, i) => h.div.key(`n${i}`).attrs(sx(paper.note)).children(
				h.span.attrs(sx(paper.noteLabel)).children(n.label),
				h.span.attrs(sx(paper.noteText)).children(n.text),
			))),
		),
		(slide.source !== undefined || options.number !== undefined) && h.div.attrs(sx(paper.foot)).children(
			h.span.children(slide.source ?? ""),
			options.number !== undefined && h.span.attrs({ "aria-hidden": "true" }).children(String(options.number)),
		),
	)
}

/** One page of a document. */
export const DocPaper = <M>(h: Html.H<M>, blocks: ReadonlyArray<DocBlock>, options: { readonly style?: Style } = {}) =>
	h.div.attrs(sx(paper.doc, options.style)).children(blocks.map((block, i) => {
		const key = `b${i}`
		switch (block._tag) {
			case "Heading": return h.p.key(key).attrs({ role: "heading", "aria-level": String(block.level + 1), ...sx(block.level === 1 ? paper.h1 : paper.h2) }).children(block.text)
			case "Paragraph": return h.p.key(key).attrs(sx(paper.p)).children(block.text)
			case "Bullets": return h.ul.key(key).attrs(sx(paper.list)).children(block.items.map((item, j) => h.li.key(`i${j}`).children(item)))
			case "Table": return h.div.key(key).children(tableOf(h, block.table))
			case "Callout": return h.p.key(key).attrs(sx(paper.callout)).children(block.text)
		}
	}))

const grid = stylex.create({
	scroll: { flexGrow: 1, minHeight: 0, overflow: "auto", overscrollBehavior: "contain", backgroundColor: color.panel },
	table: { borderCollapse: "separate", borderSpacing: 0, fontVariantNumeric: "tabular-nums", color: color.fg, minWidth: "100%" },
	corner: { position: "sticky", top: 0, insetInlineStart: 0, zIndex: 3, backgroundColor: color.raised },
	letter: { position: "sticky", top: 0, zIndex: 2, height: 22, paddingInline: space.md, color: color.faint, fontSize: font.xs, fontWeight: 500, textAlign: "center",
		backgroundColor: color.raised, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line, borderInlineEndWidth: stroke.hairline, borderInlineEndStyle: "solid", borderInlineEndColor: color.line },
	number: { position: "sticky", insetInlineStart: 0, zIndex: 1, minWidth: 36, paddingInline: space.sm, color: color.faint, fontSize: font.xs, textAlign: "center",
		backgroundColor: color.raised, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line, borderInlineEndWidth: stroke.hairline, borderInlineEndStyle: "solid", borderInlineEndColor: color.line },
	cell: { height: 30, paddingInline: space.md, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line, borderInlineEndWidth: stroke.hairline, borderInlineEndStyle: "solid", borderInlineEndColor: color.line },
	head: { fontWeight: 600, backgroundColor: color.raised, position: "sticky", top: 22, zIndex: 1 },
	end: { textAlign: "end" },
	total: { fontWeight: 600, borderTopWidth: 2, borderTopStyle: "solid", borderTopColor: color.lineStrong },
	danger: { backgroundColor: `color-mix(in srgb, ${color.danger} 9%, ${color.panel})` },
	warning: { backgroundColor: `color-mix(in srgb, ${color.caution} 11%, ${color.panel})` },
	success: { backgroundColor: `color-mix(in srgb, ${color.success} 10%, ${color.panel})` },
})

/** A sheet's column letter: A … Z, AA … */
export const columnLetter = (index: number): string => {
	let n = index + 1
	let out = ""
	while (n > 0) {
		const r = (n - 1) % 26
		out = String.fromCharCode(65 + r) + out
		n = Math.floor((n - 1) / 26)
	}
	return out
}

/** One sheet as a grid: column letters, row numbers, a frozen header row and first column of numbers. */
export const SheetGrid = <M>(h: Html.H<M>, sheet: DeliverableSheetTab, options: { readonly scale?: number; readonly style?: Style } = {}) => {
	const marks = new Map((sheet.marks ?? []).map((m) => [m.row, m.tone]))
	const align = (i: number) => sheet.columns[i]?.align === "end" && grid.end
	const width = (i: number) => `min-width:${sheet.columns[i]?.width ?? 14}ch`
	const rows = [...sheet.rows, ...(sheet.total === undefined ? [] : [sheet.total])]
	return h.div.attrs({ ...sx(grid.scroll, options.style), style: `font-size:${Math.round(13 * (options.scale ?? 1))}px` }).children(
		h.table.attrs({ "aria-label": sheet.name, ...sx(grid.table) }).children(
			h.thead.children(
				h.tr.attrs({ "aria-hidden": "true" }).children(
					h.td.attrs(sx(grid.corner, grid.letter)),
					sheet.columns.map((_, i) => h.td.key(`l${i}`).attrs(sx(grid.letter)).children(columnLetter(i))),
				),
				h.tr.children(
					h.td.attrs({ "aria-hidden": "true", ...sx(grid.number, grid.head) }).children("1"),
					sheet.columns.map((c, i) => h.th.key(`h${i}`).attrs({ scope: "col", class: sx(grid.cell, grid.head, align(i)).class, style: width(i) }).children(c.label)),
				),
			),
			h.tbody.children(rows.map((row, r) => {
				const tone = marks.get(r)
				const total = sheet.total !== undefined && r === rows.length - 1
				return h.tr.key(`r${r}`).children(
					h.td.attrs({ "aria-hidden": "true", ...sx(grid.number) }).children(String(r + 2)),
					row.map((cell, i) => h.td.key(`c${i}`).attrs(sx(grid.cell, align(i), total && grid.total, tone !== undefined && grid[tone])).children(cell)),
				)
			})),
		),
	)
}

// ---------------------------------------------------------------------------
// Card
// ---------------------------------------------------------------------------

const fine = "@media (hover: hover) and (pointer: fine)"
const coarse = "@media (pointer: coarse)"

const icons = {
	download: "M12 4v11m-4.5-4.5L12 15l4.5-4.5M5 19h14",
	expand: "M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7",
	collapse: "M4 14h6v6M20 10h-6V4M10 14l-7 7M14 10l7-7",
	close: "M6 6l12 12M18 6 6 18",
	previous: "M15 18l-6-6 6-6",
	next: "M9 18l6-6-6-6",
	thumbs: "M4 4h5v16H4zm9 0h7v7h-7zm0 9h7v7h-7z",
}
const Icon = <M>(h: Html.H<M>, name: keyof typeof icons, size = 16) =>
	h.svg.attrs({ width: String(size), height: String(size), viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.8",
		"stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" }).children(h.path.attr("d", icons[name]))

const card = stylex.create({
	card: {
		display: "flex", alignItems: "center", gap: space.lg, boxSizing: "border-box", width: "min(100%, 26rem)", minWidth: 0,
		paddingBlock: space.md, paddingInlineStart: space.md, paddingInlineEnd: space.md,
		borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, backgroundColor: color.panel, boxShadow: elevation.card,
	},
	open: { borderColor: color.lineStrong, backgroundColor: color.raised },
	tile: { width: 40, height: 40 },
	text: { display: "flex", flexDirection: "column", gap: 2, flexGrow: 1, minWidth: 0 },
	name: { fontSize: font.base },
	meta: { color: color.faint, fontSize: font.xs, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" },
	actions: { display: "flex", flexShrink: 0, alignItems: "center" },
	split: { borderStartEndRadius: 0, borderEndEndRadius: 0 },
	splitEnd: { borderStartStartRadius: 0, borderEndStartRadius: 0, marginInlineStart: -1, paddingInline: space.sm },
	generating: { color: color.agent, fontWeight: 500 },
})

export interface DeliverableCardOptions<M> {
	/** the file's name, with its extension: "Account-Plan.pptx" */
	readonly name: string
	readonly content: DeliverableContent
	/** the file is open in the viewer now: Open reads "Opened" */
	readonly open?: boolean
	/** still being made: no Open yet */
	readonly generating?: boolean
	readonly onOpen: M
	readonly onDownload?: M
	readonly locale?: string
	readonly style?: Style
}

/** The finished file in the conversation: kind, name, "Slides · PPTX · 8 slides", Open and Download. */
export const DeliverableCard = <M>(h: Html.H<M>, options: DeliverableCardOptions<M>) => {
	const meta = [deliverableKind(options.content), deliverableFormat(options.name), deliverableDetail(options.content, localeOf(h, options.locale), h)].filter((part) => part !== "").join(" · ")
	const open = options.open === true
	return h.div.attrs({ role: "group", "aria-label": options.name, ...sx(card.card, open && card.open, options.style) }).children(
		KindTile(h, options.name, card.tile),
		h.span.attrs(sx(card.text)).children(
			FileName(h, options.name, card.name),
			h.span.attrs({ role: "status", ...sx(liveRegion.quiet, card.meta, card.generating) }).children(options.generating === true ? t(h, "deliverable.makingIt") : null),
			!(options.generating === true) && h.span.attrs(sx(card.meta)).children(meta),
		),
		options.generating !== true && h.div.attrs(sx(card.actions)).children(
			h.button.attrs({
				type: "button", "aria-pressed": `${open}`,
				...sx(...buttonStyle({ size: "sm", emphasis: "outline", ...(options.onDownload === undefined ? {} : { style: card.split }) })),
			}).on("click", options.onOpen).children(...Spoken(h, `Open ${options.name}`, open ? "Opened" : "Open")),
			options.onDownload !== undefined && h.button.attrs({
				type: "button", "aria-label": t(h, "deliverable.downloadName", { name: options.name }), title: t(h, "deliverable.download"),
				...sx(...buttonStyle({ size: "sm", emphasis: "outline", style: card.splitEnd })),
			}).on("click", options.onDownload).children(Icon(h, "download", 15)),
		),
	)
}

// ---------------------------------------------------------------------------
// Viewer
// ---------------------------------------------------------------------------

export const DeliverableZoom = Schema.Literals(["fit", "50", "75", "100", "125", "150", "200"])
export type DeliverableZoom = typeof DeliverableZoom.Type
const zooms: ReadonlyArray<DeliverableZoom> = ["fit", "50", "75", "100", "125", "150", "200"]

export const DeliverableViewerProps = Schema.Struct({
	/** the id agents see this viewer by; `deliverable:<id>` when left out */
	agentId: Schema.optional(Schema.String),
	/** identifies the file in the events it sends */
	id: Schema.String,
	/** the file's name, with its extension */
	name: Schema.String,
	/** what people call it, as the heading: "Halden account plan"; the name without its extension by default */
	title: Schema.optional(Schema.String),
	content: DeliverableContent,
	/** the page it opens on, from 0: the slide the agent added. Read once, as it mounts. */
	initialPage: Schema.optional(Schema.Number),
	/** pages the agent added or changed, from 0: their thumbnails are marked New */
	changed: Schema.optional(Schema.Array(Schema.Number)),
	/** the viewer fills the app: the Expand button reads Collapse */
	expanded: Schema.optional(Schema.Boolean),
	/** show Close; on by default */
	closable: Schema.optional(Schema.Boolean),
	/** show Expand; on by default. Leave it off where the viewer already fills the screen, as on a phone. */
	expandable: Schema.optional(Schema.Boolean),
})
export type DeliverableViewerProps = typeof DeliverableViewerProps.Type

const DeliverableViewerModel = Schema.Struct({
	page: Schema.Number,
	zoom: DeliverableZoom,
	thumbnails: Schema.Boolean,
	sheet: Schema.Number,
})
type DeliverableViewerModel = typeof DeliverableViewerModel.Type

export const DeliverableViewerMessage = UiSchema.TaggedEnum({
	ClickedPrevious: {},
	ClickedNext: {},
	/** a thumbnail, or an agent going to a page (from 0) */
	PickedPage: { page: Schema.Number },
	PickedZoom: { zoom: DeliverableZoom },
	ClickedThumbnails: {},
	PickedSheet: { sheet: Schema.Number },
	PressedPageKey: { key: Schema.String },
	ClickedDownload: {},
	ClickedExpand: {},
	ClickedClose: {},
})

export const DeliverableViewerEvents = UiSchema.TaggedEnum({
	RequestedDownload: { id: Schema.String },
	/** Expand or Collapse: the app gives the viewer the whole frame, or its place back */
	RequestedExpand: { id: Schema.String, expanded: Schema.Boolean },
	RequestedClose: { id: Schema.String },
})

const clampPage = (page: number, content: DeliverableContent) => Math.min(Math.max(0, Math.round(page)), Math.max(0, pageCount(content) - 1))

const DeliverableViewerAgent = contract({
	component: "DeliverableViewer",
	message: DeliverableViewerMessage,
	id: (props: DeliverableViewerProps) => props.agentId ?? `deliverable:${props.id}`,
	label: (_model: DeliverableViewerModel, props) => props.name,
	snapshot: {
		schema: Schema.Struct({
			name: Schema.String, kind: Schema.String, page: Schema.Number, pages: Schema.Number, zoom: Schema.String,
			sheet: Schema.NullOr(Schema.String), showing: Schema.String,
		}),
		from: (model, props) => {
			const c = props.content
			const showing = c._tag === "Slides" ? c.slides[model.page]?.title ?? ""
				: c._tag === "Document" ? (c.pages[model.page]?.blocks.find((b) => b._tag === "Heading") as { readonly text: string } | undefined)?.text ?? ""
				: c.sheets[model.sheet]?.columns.map((col) => col.label).join(", ") ?? ""
			return {
				name: props.name, kind: deliverableKind(c), page: model.page + 1, pages: pageCount(c), zoom: model.zoom,
				sheet: c._tag === "Sheet" ? c.sheets[model.sheet]?.name ?? null : null, showing,
			}
		},
	},
	actions: {
		PickedPage: {
			description: "Show a page or slide, counted from 0",
			enabled: (_model, props) => pageCount(props.content) > 1,
			check: (_model, props, m: { readonly page: number }) => (m.page >= 0 && m.page < pageCount(props.content) ? undefined : `There are ${pageCount(props.content)} pages.`),
			settled: (model, _props, m: { readonly page: number }) => model.page === m.page,
		},
		PickedSheet: {
			description: "Show a sheet of the spreadsheet, counted from 0",
			enabled: (_model, props) => props.content._tag === "Sheet" && props.content.sheets.length > 1,
			settled: (model, _props, m: { readonly sheet: number }) => model.sheet === m.sheet,
		},
		PickedZoom: { description: "Zoom to fit, or to 50, 75, 100, 125, 150 or 200 percent" },
		ClickedDownload: { description: "Download the file" },
	},
})

const viewer = stylex.create({
	root: { containerType: "inline-size", display: "flex", flexDirection: "column", minWidth: 0, minHeight: 0, height: "100%", backgroundColor: color.panel, color: color.fg },
	// narrow and on a touch screen, the title takes a line of its own and the whole-size buttons the next
	head: { display: "flex", flexWrap: { default: null, "@container (max-width: 520px)": { default: null, "@media (pointer: coarse)": "wrap" } }, alignItems: "center", gap: space.sm, flexShrink: 0, minHeight: 52, paddingBlockStart: { default: null, "@container (max-width: 520px)": { default: null, "@media (pointer: coarse)": space.md } }, paddingInlineStart: space.lg, paddingInlineEnd: space.sm,
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	titleBox: { display: "flex", alignItems: "baseline", gap: space.sm, flexGrow: 1, flexBasis: { default: 0, "@container (max-width: 520px)": { default: null, "@media (pointer: coarse)": "100%" } }, minWidth: 0 },
	title: { margin: 0, fontSize: font.base, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 },
	format: { flexShrink: 0, color: color.faint, fontSize: font.sm, textTransform: "lowercase" },
	pager: { display: "flex", alignItems: "center", gap: space.xxs, flexShrink: 0 },
	count: { minWidth: "5.5ch", textAlign: "center", fontSize: font.sm, fontVariantNumeric: "tabular-nums", color: color.muted, whiteSpace: "nowrap" },
	current: { color: color.fg, fontWeight: 600 },
	tools: { display: "flex", alignItems: "center", justifyContent: "flex-end", gap: space.xxs, flexGrow: 1, flexBasis: 0, minWidth: 0 },
	icon: {
		display: "grid", placeItems: "center", flexShrink: 0,
		width: { default: 32, [coarse]: density.control }, height: { default: 32, [coarse]: density.control },
		padding: 0, borderWidth: 0, borderRadius: corner.control,
		backgroundColor: { default: "transparent", [fine]: { default: "transparent", ":hover": color.hover } },
		color: { default: color.muted, [fine]: { default: color.muted, ":hover": color.fg } },
		cursor: "pointer", outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		transitionProperty: "background-color, color, transform", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut,
		transform: { default: "none", ":active": `scale(${motion.press})` },
		":disabled": { opacity: 0.4, cursor: "default" },
	},
	iconOn: { backgroundColor: { default: color.selected, [fine]: { default: color.selected, ":hover": color.selected } }, color: color.fg },
	zoom: {
		height: `calc(${density.control} - 2px)`, paddingInline: space.sm, borderWidth: 0, borderRadius: corner.control, backgroundColor: { default: "transparent", [fine]: { default: "transparent", ":hover": color.hover } },
		color: color.muted, fontFamily: "inherit", fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" }, fontVariantNumeric: "tabular-nums", cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	hideNarrow: { display: { default: "grid", "@container (max-width: 520px)": "none" } },
	hideNarrowSelect: { display: { default: "block", "@container (max-width: 520px)": "none" } },
	body: { display: "flex", flexGrow: 1, minHeight: 0 },
	thumbs: { display: { default: "flex", "@container (max-width: 560px)": "none" }, flexDirection: "column", gap: space.lg, flexShrink: 0, width: 136, margin: 0,
		paddingBlock: space.lg, paddingInline: space.md, overflowY: "auto", overscrollBehavior: "contain", listStyle: "none",
		borderInlineEndWidth: stroke.hairline, borderInlineEndStyle: "solid", borderInlineEndColor: color.line, backgroundColor: color.raised },
	thumb: {
		position: "relative", display: "flex", alignItems: "flex-start", gap: space.sm, width: "100%", padding: 0, borderWidth: 0, backgroundColor: "transparent",
		color: color.faint, fontFamily: "inherit", fontSize: font.xs, fontVariantNumeric: "tabular-nums", textAlign: "start", cursor: "pointer",
		borderRadius: corner.tag, outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` }, outlineOffset: 3,
	},
	thumbNumber: { width: "2.5ch", flexShrink: 0, paddingTop: 2, textAlign: "end" },
	thumbPage: {
		display: "block", position: "relative", flexGrow: 1, minWidth: 0, borderRadius: corner.tag, overflow: "hidden", pointerEvents: "none",
		boxShadow: `0 0 0 ${stroke.hairline} ${color.line}`,
		transitionProperty: "box-shadow", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut,
	},
	thumbOn: { boxShadow: `0 0 0 2px ${choice.indigo}` },
	thumbOnNumber: { color: color.fg, fontWeight: 600 },
	fresh: { position: "absolute", top: 4, insetInlineEnd: 4, paddingInline: 5, borderRadius: corner.pill, backgroundColor: choice.indigo, color: color.panel,
		fontSize: 10, fontWeight: 600, lineHeight: "16px" },
	stage: {
		containerType: "size", position: "relative", display: "flex", flexGrow: 1, minWidth: 0, minHeight: 0, overflow: "auto", overscrollBehavior: "contain",
		backgroundColor: color.raised, outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` }, outlineOffset: -2,
	},
	// `margin: auto` centres the page while it fits and lets it scroll from its edge once it doesn't
	page: { flexShrink: 0, margin: "auto", padding: space.xxl },
	pageInner: { borderRadius: corner.tag, overflow: "hidden", boxShadow: elevation.raised },
	sheetBody: { display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0 },
	tabs: { display: "flex", alignItems: "center", gap: space.xxs, flexShrink: 0, minHeight: `calc(${density.control} + 8px)`, paddingInline: space.sm, overflowX: "auto",
		borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line, backgroundColor: color.raised },
	tab: {
		display: "inline-flex", alignItems: "center", flexShrink: 0, height: { default: `calc(${density.control} - 4px)`, [coarse]: density.control }, paddingInline: space.md, borderWidth: 0, borderRadius: `calc(${corner.control} - 2px)`,
		backgroundColor: { default: "transparent", [fine]: { default: "transparent", ":hover": color.hover } }, color: color.muted,
		fontFamily: "inherit", fontSize: font.sm, fontWeight: 500, cursor: "pointer", whiteSpace: "nowrap",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	tabOn: { backgroundColor: { default: color.panel, [fine]: { default: color.panel, ":hover": color.panel } }, color: color.fg, boxShadow: `0 0 0 ${stroke.hairline} ${color.line}` },
	empty: { margin: "auto", color: color.muted, fontSize: font.sm },
})

/** How wide the shown page draws: to fit the stage, or at a zoom of its natural size. */
const pageWidth = (content: DeliverableContent, zoom: DeliverableZoom) => {
	const natural = content._tag === "Slides" ? 960 : 816
	if (zoom !== "fit") return `${Math.round((natural * Number(zoom)) / 100)}px`
	// a slide fits the stage both ways; a document page fits its width, as a reader does
	return content._tag === "Slides"
		? "min(calc(100cqw - 48px), calc((100cqh - 48px) * 16 / 9))"
		: `min(calc(100cqw - 48px), ${natural}px)`
}

const zoomLabel = (zoom: DeliverableZoom) => (zoom === "fit" ? "Fit" : `${zoom}%`)

const pageOf = <M>(h: Html.H<M>, content: DeliverableContent, index: number, style?: Style): View.Input<M> => {
	if (content._tag === "Slides") {
		const slide = content.slides[index]
		return slide === undefined ? null : SlidePaper(h, slide, { number: index + 1, ...(style === undefined ? {} : { style }) })
	}
	if (content._tag === "Document") {
		const page = content.pages[index]
		return page === undefined ? null : DocPaper(h, page.blocks, style === undefined ? {} : { style })
	}
	return null
}

export const DeliverableViewer = Html.component({
	name: "DeliverableViewer",
	props: DeliverableViewerProps,
	model: DeliverableViewerModel,
	message: DeliverableViewerMessage,
	events: DeliverableViewerEvents,
	reads: { locale: localeSource, direction },
}).make({
	init: ($) => ({ page: clampPage($.props.initialPage ?? 0, $.props.content), zoom: "fit", thumbnails: true, sheet: 0 }),
	subscriptions: ($) => [DeliverableViewerAgent($)],
	update: {
		ClickedPrevious: ($) => $.evolve({ page: clampPage($.model.page - 1, $.props.content) }),
		ClickedNext: ($) => $.evolve({ page: clampPage($.model.page + 1, $.props.content) }),
		PickedPage: ($, { page }) => $.evolve({ page: clampPage(page, $.props.content) }),
		PickedZoom: ($, { zoom }) => $.evolve({ zoom }),
		ClickedThumbnails: ($) => $.evolve({ thumbnails: (on) => !on }),
		PickedSheet: ($, { sheet }) => ($.props.content._tag === "Sheet" && sheet >= 0 && sheet < $.props.content.sheets.length ? $.evolve({ sheet }) : $.model),
		PressedPageKey: ($, { key: pressed }) => {
			const key = inlineKey(pressed, $.reads.direction)
			const last = pageCount($.props.content) - 1
			const page = key === "ArrowLeft" || key === "ArrowUp" || key === "PageUp" ? $.model.page - 1
				: key === "ArrowRight" || key === "ArrowDown" || key === "PageDown" || key === " " ? $.model.page + 1
				: key === "Home" ? 0 : key === "End" ? last : $.model.page
			return $.evolve({ page: clampPage(page, $.props.content) })
		},
		ClickedDownload: ($) => $.emit(DeliverableViewerEvents.RequestedDownload({ id: $.props.id })),
		ClickedExpand: ($) => $.emit(DeliverableViewerEvents.RequestedExpand({ id: $.props.id, expanded: $.props.expanded !== true })),
		ClickedClose: ($) => $.emit(DeliverableViewerEvents.RequestedClose({ id: $.props.id })),
	},
	view: (h, model) => {
		const p = h.props
		const c = p.content
		const pages = pageCount(c)
		const paged = c._tag !== "Sheet"
		const changed = new Set(p.changed ?? [])
		const title = p.title ?? p.name.replace(/\.[a-z0-9]+$/iu, "")
		const unit = c._tag === "Slides" ? "Slide" : "Page"
		const iconButton = (label: string, icon: keyof typeof icons, message: typeof DeliverableViewerMessage.Type, options: { readonly disabled?: boolean; readonly pressed?: boolean; readonly style?: Style } = {}) =>
			h.button.attrs({
				type: "button", "aria-label": label, title: label,
				"aria-pressed": options.pressed === undefined ? undefined : `${options.pressed}`,
				...sx(viewer.icon, options.pressed === true && viewer.iconOn, options.style),
			}).disabled(options.disabled === true).on("click", message).children(Icon(h, icon))
		const head = h.header.attrs(sx(viewer.head)).children(
			h.div.attrs(sx(viewer.titleBox)).children(
				h.h2.attrs({ title: p.name, ...sx(viewer.title) }).children(title),
				h.span.attrs(sx(viewer.format)).children(deliverableFormat(p.name)),
			),
			paged && pages > 0 && h.div.attrs({ role: "group", "aria-label": `${unit}s`, ...sx(viewer.pager) }).children(
				iconButton(`Previous ${unit.toLowerCase()}`, "previous", DeliverableViewerMessage.ClickedPrevious(), { disabled: model.page <= 0 }),
				h.span.attrs({ "aria-live": "polite", "aria-label": t(h, "deliverable.unitPageOfPages", { unit, page: model.page + 1, pages }), ...sx(viewer.count) }).children(
					h.span.attrs(sx(viewer.current)).children(String(model.page + 1)), ` / ${pages}`,
				),
				iconButton(`Next ${unit.toLowerCase()}`, "next", DeliverableViewerMessage.ClickedNext(), { disabled: model.page >= pages - 1 }),
			),
			h.div.attrs(sx(viewer.tools)).children(
				h.select.attrs({ "aria-label": t(h, "deliverable.zoom"), title: t(h, "deliverable.zoom"), ...sx(viewer.zoom, viewer.hideNarrowSelect) })
					.value(model.zoom)
					.on("change", ({ value }) => (Schema.is(DeliverableZoom)(value) ? DeliverableViewerMessage.PickedZoom({ zoom: value }) : undefined))
					.children(zooms.map((z) => h.option.key(z).attrs({ value: z }).children(zoomLabel(z)))),
				paged && pages > 1 && iconButton("Thumbnails", "thumbs", DeliverableViewerMessage.ClickedThumbnails(), { pressed: model.thumbnails, style: viewer.hideNarrow }),
				iconButton(`Download ${p.name}`, "download", DeliverableViewerMessage.ClickedDownload()),
				p.expandable !== false && iconButton(p.expanded === true ? "Collapse" : "Expand", p.expanded === true ? "collapse" : "expand", DeliverableViewerMessage.ClickedExpand(), { pressed: p.expanded === true }),
				p.closable !== false && iconButton("Close", "close", DeliverableViewerMessage.ClickedClose()),
			),
		)
		if (!paged) {
			const sheet = c.sheets[model.sheet] ?? c.sheets[0]
			return h.section.attrs({ "aria-label": p.name, ...sx(viewer.root) }).children(
				head,
				h.div.attrs(sx(viewer.sheetBody)).children(
					sheet === undefined
						? h.p.attrs(sx(viewer.empty)).children(t(h, "deliverable.thisSpreadsheetIsEmpty"))
						: SheetGrid(h, sheet, { scale: model.zoom === "fit" ? 1 : Number(model.zoom) / 100 }),
					c.sheets.length > 1 && h.div.attrs({ role: "tablist", "aria-label": t(h, "deliverable.sheets"), ...sx(viewer.tabs) }).children(c.sheets.map((s, i) =>
						h.button.key(`s${i}`).attrs({ type: "button", role: "tab", "aria-selected": `${i === model.sheet}`, ...sx(viewer.tab, i === model.sheet && viewer.tabOn) })
							.on("click", DeliverableViewerMessage.PickedSheet({ sheet: i })).children(s.name))),
				),
			)
		}
		return h.section.attrs({ "aria-label": p.name, ...sx(viewer.root) }).children(
			head,
			h.div.attrs(sx(viewer.body)).children(
				model.thumbnails && pages > 1 && h.ol.attrs({ "aria-label": `${unit}s`, ...sx(viewer.thumbs) }).children(Array.from({ length: pages }, (_, i) => {
					const on = i === model.page
					return h.li.key(`t${i}`).children(h.button.attrs({
						type: "button", "aria-current": on ? "page" : undefined, ...sx(viewer.thumb),
					}).on("click", DeliverableViewerMessage.PickedPage({ page: i })).children(...Spoken(h, `${unit} ${i + 1}${changed.has(i) ? ", new" : ""}`,
						h.span.attrs(sx(viewer.thumbNumber, on && viewer.thumbOnNumber)).children(String(i + 1)),
						h.span.attrs(sx(viewer.thumbPage, on && viewer.thumbOn)).children(
							pageOf(h, c, i),
							changed.has(i) && h.span.attrs(sx(viewer.fresh)).children(t(h, "deliverable.new")),
						),
					)))
				})),
				h.div.attrs({
					tabindex: "0", role: "region", "aria-roledescription": c._tag === "Slides" ? t(h, "deliverable.slideViewer") : t(h, "deliverable.pageViewer"),
					"aria-label": t(h, "deliverable.titleUnitPageOf", { title, unit: unit.toLowerCase(), page: model.page + 1, pages }), ...sx(viewer.stage),
				}).on("keydown", ({ key, ctrl, meta, alt }) => ctrl || meta || alt || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(key)
					? undefined
					: DeliverableViewerMessage.PressedPageKey({ key }), { preventDefault: true }).children(
					pages === 0
						? h.p.attrs(sx(viewer.empty)).children(t(h, "deliverable.thisFileHasNo"))
						: h.div.attrs({ ...sx(viewer.page), style: `width:${pageWidth(c, model.zoom)};box-sizing:content-box` }).children(
							h.div.attrs(sx(viewer.pageInner)).children(pageOf(h, c, model.page)),
						),
				),
			),
		)
	},
})
