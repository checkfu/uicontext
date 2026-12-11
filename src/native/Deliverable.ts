import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { columnLetter, DeliverableContent, type DeliverableSheetTab, type DeliverableSlide, type DocBlock, deliverableFormat, deliverableKind, pageCount } from "../domain/Deliverable.ts"
import { formatNumber } from "../domain/Format.ts"
import { countLabel, labels, localeRead } from "../locale/labels.ts"
import { localeSource } from "../locale/key.ts"
import { deliverableLabels } from "../locale/en/deliverable.ts"
import { a11yState } from "./AccessibilityState.ts"
import { Button } from "./Button.ts"
import { Chip } from "./Chip.ts"
import { Icon } from "./Icon.ts"
import { alpha, type Theme, themed, themeOf, themeSource, pressFeedback, trackOf } from "./Theme.ts"

// Deliverable Viewer on a phone: the finished file an agent hands back, as a card in the conversation
// and a viewer to read it. Slides and documents page with ‹ 3 / 8 ›; a spreadsheet shows its grid
// with column letters and row numbers, scrolling sideways, its sheets as chips. Close is the app's:
// the viewer asks and the app answers, as in the browser.
//
//   DeliverableCard(h, { name: "Account-Plan.pptx", content, onOpen: Msg.PressedOpen({ id }) })
//   DeliverableViewer(h, { key: id, props: { id, name, content, initialPage: 7 }, onEmit: { RequestedClose: ... } })
//
// `SlidePaper`, `DocPaper` and `SheetGrid` draw one page anywhere else.

export { DeliverableContent }

const { t } = labels(deliverableLabels)

const styles = themed((t) => ({
	// pages
	slide: { gap: t.space.md, padding: t.space.xl, minHeight: 220, borderRadius: t.corner.card, borderCurve: "continuous", borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	cover: { justifyContent: "flex-end", backgroundColor: t.color.accent, borderColor: t.color.accent, minHeight: 260 },
	eyebrow: { ...t.type.meta, fontSize: t.font.xs, fontWeight: t.weight.semibold, color: t.color.muted, textTransform: "uppercase", letterSpacing: trackOf(t, "caps", t.font.xs) },
	title: { ...t.type.pageTitle, color: t.color.fg },
	subtitle: { ...t.type.body, color: t.color.muted },
	onCover: { color: t.color.accentFg },
	stats: { flexDirection: "row", flexWrap: "wrap", gap: t.space.lg },
	stat: { minWidth: 96, gap: t.space.xxs },
	statValue: { ...t.type.figure, color: t.color.fg },
	statLabel: { ...t.type.meta, color: t.color.muted },
	bullets: { gap: t.space.xs },
	bullet: { flexDirection: "row", gap: t.space.sm },
	dot: { ...t.type.body, color: t.color.muted },
	bulletText: { ...t.type.body, color: t.color.fg, flex: 1 },
	chart: { gap: t.space.sm },
	chartLabel: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold },
	bars: { flexDirection: "row", alignItems: "flex-end", gap: t.space.sm, height: 132 },
	barColumn: { flex: 1, alignItems: "center", justifyContent: "flex-end", gap: t.space.xxs, height: "100%" },
	barValue: { ...t.type.meta, fontSize: t.font.xs, color: t.color.fg, fontVariant: ["tabular-nums"] },
	// fixed shape: a chart bar
	bar: { width: "100%", borderTopStartRadius: 3, borderTopEndRadius: 3, backgroundColor: t.color.lineStrong },
	barOn: { backgroundColor: t.color.accent },
	barLabels: { flexDirection: "row", gap: t.space.sm },
	barLabel: { flex: 1, ...t.type.meta, fontSize: t.font.xs, color: t.color.muted, textAlign: "center" },
	notes: { gap: t.space.sm },
	note: { gap: t.space.xxs, paddingStart: t.space.md, borderStartWidth: 2, borderColor: t.color.line },
	noteLabel: { ...t.type.meta, fontWeight: t.weight.semibold, color: t.color.fg },
	noteText: { ...t.type.meta, color: t.color.muted },
	// the foot sits at the slide's bottom however little is on it
	foot: { flexDirection: "row", alignItems: "baseline", gap: t.space.md, marginTop: "auto", paddingTop: t.space.sm },
	footText: { ...t.type.meta, fontSize: t.font.xs, color: t.color.faint, flex: 1 },
	footNumber: { ...t.type.meta, fontSize: t.font.xs, color: t.color.faint, fontVariant: ["tabular-nums"] },
	doc: { gap: t.space.md, padding: t.space.xl, borderRadius: t.corner.card, borderCurve: "continuous", borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	h1: { ...t.type.pageTitle, color: t.color.fg },
	h2: { ...t.type.section, color: t.color.fg, paddingTop: t.space.sm },
	p: { ...t.type.body, color: t.color.fg },
	callout: { ...t.type.body, color: t.color.fg, padding: t.space.md, borderRadius: t.corner.control, backgroundColor: t.color.selected },
	table: { borderWidth: t.stroke.hairline, borderColor: t.color.line, borderRadius: t.corner.control, overflow: "hidden" },
	tr: { flexDirection: "row", borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	th: { ...t.type.meta, fontWeight: t.weight.semibold, color: t.color.fg, width: 120, padding: t.space.sm },
	td: { ...t.type.meta, color: t.color.fg, width: 120, padding: t.space.sm },
	// grid
	grid: { flexGrow: 0 },
	row: { flexDirection: "row" },
	// eslint-disable-next-line no-restricted-syntax -- a grid cell: the line is the cell's height, so the text sits centered
	letter: { ...t.type.meta, height: 24, fontSize: t.font.xs, color: t.color.faint, textAlign: "center", lineHeight: 24, backgroundColor: t.color.raised, borderBottomWidth: t.stroke.hairline, borderEndWidth: t.stroke.hairline, borderColor: t.color.line },
	// eslint-disable-next-line no-restricted-syntax -- a grid cell: the line is the cell's height, so the text sits centered
	number: { ...t.type.meta, width: 36, fontSize: t.font.xs, color: t.color.faint, textAlign: "center", lineHeight: 32, backgroundColor: t.color.raised, borderBottomWidth: t.stroke.hairline, borderEndWidth: t.stroke.hairline, borderColor: t.color.line },
	// eslint-disable-next-line no-restricted-syntax -- a grid cell: the line is the cell's height, so the text sits centered
	cell: { ...t.type.meta, height: 32, lineHeight: 32, paddingHorizontal: t.space.md, color: t.color.fg, fontVariant: ["tabular-nums"], borderBottomWidth: t.stroke.hairline, borderEndWidth: t.stroke.hairline, borderColor: t.color.line },
	head: { fontWeight: t.weight.semibold, backgroundColor: t.color.raised },
	end: { textAlign: "right" },
	total: { fontWeight: t.weight.semibold, borderTopWidth: 2, borderTopColor: t.color.lineStrong },
	// card
	card: { flexDirection: "row", alignItems: "center", gap: t.space.md, padding: t.space.md, borderRadius: t.corner.card, borderCurve: "continuous", borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	pressed: { backgroundColor: t.color.hover },
	kind: { width: 40, height: 40, borderRadius: t.corner.control, borderCurve: "continuous", alignItems: "center", justifyContent: "center" },
	kindText: { ...t.type.meta, fontSize: t.font.xs, fontWeight: t.weight.bold },
	cardText: { flex: 1, minWidth: 0, gap: t.space.xxs },
	cardName: { ...t.type.body, color: t.color.fg, fontWeight: t.weight.medium },
	cardMeta: { ...t.type.meta, color: t.color.muted },
	// viewer
	viewer: { flex: 1, backgroundColor: t.color.app },
	bar2: { flexDirection: "row", alignItems: "center", gap: t.space.sm, paddingHorizontal: t.space.md, paddingVertical: t.space.sm, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	barTitle: { flex: 1, minWidth: 0, gap: 0 },
	viewerTitle: { ...t.type.cardTitle, color: t.color.fg },
	viewerMeta: { ...t.type.meta, color: t.color.muted },
	pageScroll: { flex: 1 },
	pageContent: { padding: t.space.lg, width: "100%", maxWidth: t.density.prose, alignSelf: "center" },
	pager: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: t.space.lg, paddingVertical: t.space.sm, borderTopWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	pageCount: { ...t.type.control, color: t.color.fg, fontVariant: ["tabular-nums"], minWidth: 64, textAlign: "center" },
	tabs: { flexGrow: 0, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	tabRow: { gap: t.space.xs, paddingHorizontal: t.space.md, paddingVertical: t.space.sm },
	empty: { ...t.type.body, color: t.color.muted, padding: t.space.xl, textAlign: "center" },
} as const))

const markTone = (theme: Theme, content: DeliverableContent) =>
	content._tag === "Slides" ? theme.choice.orange : content._tag === "Document" ? theme.choice.blue : theme.choice.green

/** "8 slides", "3 pages", "2 sheets", in the reader's language. */
export const deliverableDetail = (from: object, content: DeliverableContent, locale?: string) =>
	content._tag === "Slides" ? countLabel(from, content.slides.length, "slide", locale)
		: content._tag === "Document" ? countLabel(from, content.pages.length, "page", locale)
		: countLabel(from, content.sheets.length, "sheet", locale)

/** One slide, as wide as its box. */
export const SlidePaper = <M>(h: Native.H<M>, slide: DeliverableSlide, options: { readonly number?: number } = {}) => {
	const s = styles(themeOf(h))
	if (slide.cover === true) {
		return h.view.style({ ...s.slide, ...s.cover }).children(
			slide.eyebrow === undefined ? null : h.text.style({ ...s.eyebrow, ...s.onCover }).children(slide.eyebrow),
			h.text.style({ ...s.title, ...s.onCover }).prop("role", "heading").children(slide.title),
			slide.subtitle === undefined ? null : h.text.style({ ...s.subtitle, ...s.onCover }).children(slide.subtitle),
		)
	}
	const max = Math.max(1, ...(slide.chart?.bars ?? []).map((b) => b.value))
	return h.view.style(s.slide).children(
		slide.eyebrow === undefined ? null : h.text.style(s.eyebrow).children(slide.eyebrow),
		h.text.style(s.title).prop("role", "heading").children(slide.title),
		slide.subtitle === undefined ? null : h.text.style(s.subtitle).children(slide.subtitle),
		slide.stats === undefined ? null : h.view.style(s.stats).children(slide.stats.map((stat, i) => h.view.key(`s${i}`).style(s.stat).children(
			h.text.style(s.statValue).children(stat.value),
			h.text.style(s.statLabel).children(stat.label),
		))),
		slide.bullets === undefined ? null : h.view.style(s.bullets).children(slide.bullets.map((b, i) => h.view.key(`b${i}`).style(s.bullet).children(
			h.text.style(s.dot).children("•"),
			h.text.style(s.bulletText).children(b),
		))),
		slide.chart === undefined ? null : h.view.style(s.chart).prop("accessible", true).prop("accessibilityLabel", `${slide.chart.label}: ${slide.chart.bars.map((b) => `${b.label} ${b.display}`).join(", ")}`).children(
			h.text.style(s.chartLabel).children(slide.chart.label),
			h.view.style(s.bars).children(slide.chart.bars.map((bar, i) => h.view.key(`v${i}`).style(s.barColumn).children(
				h.text.style(s.barValue).prop("numberOfLines", 1).children(bar.display),
				h.view.style({ ...s.bar, ...(bar.highlight === true ? s.barOn : {}), height: `${Math.max(2, (bar.value / max) * 78)}%` }),
			))),
			h.view.style(s.barLabels).children(slide.chart.bars.map((bar, i) => h.text.key(`l${i}`).style(s.barLabel).prop("numberOfLines", 1).children(bar.label))),
		),
		(slide.notes ?? []).length === 0 ? null : h.view.style(s.notes).children((slide.notes ?? []).map((n, i) => h.view.key(`n${i}`).style(s.note).children(
			h.text.style(s.noteLabel).children(n.label),
			h.text.style(s.noteText).children(n.text),
		))),
		slide.source === undefined && options.number === undefined ? null : h.view.style(s.foot).children(
			h.text.style(s.footText).children(slide.source ?? ""),
			options.number === undefined ? null : h.text.style(s.footNumber).prop("accessible", false).children(String(options.number)),
		),
	)
}

/** One page of a document. */
export const DocPaper = <M>(h: Native.H<M>, blocks: ReadonlyArray<DocBlock>) => {
	const s = styles(themeOf(h))
	return h.view.style(s.doc).children(blocks.map((block, i) => {
		const key = `b${i}`
		switch (block._tag) {
			case "Heading": return h.text.key(key).style(block.level === 1 ? s.h1 : s.h2).prop("role", "heading").children(block.text)
			case "Paragraph": return h.text.key(key).style(s.p).prop("selectable", true).children(block.text)
			case "Bullets": return h.view.key(key).style(s.bullets).children(block.items.map((item, j) => h.view.key(`i${j}`).style(s.bullet).children(
				h.text.style(s.dot).children("•"),
				h.text.style(s.bulletText).children(item),
			)))
			case "Table": return h.scroll.key(key).horizontal().children(h.view.style(s.table).children(
				h.view.key("head").style({ ...s.row, ...s.head }).children(block.table.columns.map((c, j) => h.text.key(`h${j}`).style(s.th).children(c))),
				...block.table.rows.map((row, r) => h.view.key(`r${r}`).style(s.tr).children(row.map((cell, j) => h.text.key(`c${j}`).style(s.td).children(cell)))),
			))
			case "Callout": return h.text.key(key).style(s.callout).children(block.text)
		}
	}))
}

/** One sheet as a grid: column letters, row numbers, the header row, sideways when it's wide. */
export const SheetGrid = <M>(h: Native.H<M>, sheet: DeliverableSheetTab) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const marks = new Map((sheet.marks ?? []).map((m) => [m.row, m.tone]))
	// a character of a cell's text is about 7.5 points wide
	const width = (i: number) => Math.round((sheet.columns[i]?.width ?? 14) * 7.5) + theme.space.md * 2
	const align = (i: number) => (sheet.columns[i]?.align === "end" ? s.end : {})
	const rows = [...sheet.rows, ...(sheet.total === undefined ? [] : [sheet.total])]
	const tint = { danger: alpha(theme.color.danger, 0.1), warning: alpha(theme.color.caution, 0.12), success: alpha(theme.color.success, 0.1) } as const
	return h.scroll.horizontal().style(s.grid).prop("accessibilityLabel", sheet.name).children(h.view.children(
		h.view.key("letters").style(s.row).prop("accessible", false).prop("importantForAccessibility", "no-hide-descendants").children(
			h.text.key("corner").style({ ...s.letter, width: 36 }).children(""),
			...sheet.columns.map((_, i) => h.text.key(`l${i}`).style({ ...s.letter, width: width(i) }).children(columnLetter(i))),
		),
		h.view.key("head").style(s.row).children(
			h.text.key("n").style({ ...s.number, ...s.head }).prop("accessible", false).children("1"),
			...sheet.columns.map((c, i) => h.text.key(`h${i}`).style({ ...s.cell, ...s.head, ...align(i), width: width(i) }).prop("numberOfLines", 1).children(c.label)),
		),
		...rows.map((row, r) => {
			const tone = marks.get(r)
			const total = sheet.total !== undefined && r === rows.length - 1
			return h.view.key(`r${r}`).style(tone === undefined ? s.row : { ...s.row, backgroundColor: tint[tone] }).children(
				h.text.key("n").style(s.number).prop("accessible", false).children(String(r + 2)),
				...row.map((cell, i) => h.text.key(`c${i}`).style({ ...s.cell, ...align(i), ...(total ? s.total : {}), width: width(i) }).prop("numberOfLines", 1).children(cell)),
			)
		}),
	))
}

export interface DeliverableCardOptions<M> {
	/** the file's name, with its extension: "Account-Plan.pptx" */
	readonly name: string
	readonly content: DeliverableContent
	/** the file is open in the viewer now */
	readonly open?: boolean | undefined
	/** still being made: it can't open yet */
	readonly generating?: boolean | undefined
	readonly onOpen: M
	/** a phone has no downloads folder; the browser's Download is left out */
	readonly onDownload?: M | undefined
	readonly locale?: string | undefined
	readonly testID?: string | undefined
}

/** The finished file in the conversation: its kind, name and "Slides · PPTX · 8 slides"; a tap opens it. */
export const DeliverableCard = <M>(h: Native.H<M>, options: DeliverableCardOptions<M>) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const locale = options.locale ?? localeRead(h)?.locale
	const format = deliverableFormat(options.name)
	const making = options.generating === true
	const meta = making ? t(h, "deliverable.makingIt") : [deliverableKind(options.content), format, deliverableDetail(h, options.content, locale)].filter((x) => x !== "").join(" · ")
	const tone = markTone(theme, options.content)
	return Pressable(h, making ? {} : { onPress: options.onOpen, props: { ...pressFeedback({ ...s.card, ...s.pressed }) } })
		.style(s.card)
		.prop("role", "button")
		.prop("accessibilityLabel", `${options.name}, ${meta}`)
		.prop("accessibilityState", a11yState({ disabled: making, selected: options.open === true }))
		.prop("testID", options.testID)
		.children(
			// the kind tile repeats the format the line under the name says
			h.view.style({ ...s.kind, backgroundColor: alpha(tone, 0.14) }).prop("importantForAccessibility", "no-hide-descendants").prop("accessibilityElementsHidden", true).children(h.text.style({ ...s.kindText, color: tone }).children(format === "" ? deliverableKind(options.content).slice(0, 3).toUpperCase() : format)),
			h.view.style(s.cardText).children(
				h.text.style(s.cardName).prop("numberOfLines", 1).prop("ellipsizeMode", "middle").children(options.name),
				h.text.style(s.cardMeta).prop("numberOfLines", 1).children(meta),
			),
			making ? null : Icon(h, "forward", { size: 16, color: theme.color.faint }),
		)
}

// ---- Viewer ----------------------------------------------------------------------------------------

export const DeliverableViewerProps = /* @__PURE__ */ Schema.Struct({
	/** identifies the file in the events it sends */
	id: Schema.String,
	/** the file's name, with its extension */
	name: Schema.String,
	/** what people call it, as the heading; the name without its extension by default */
	title: Schema.optional(Schema.String),
	content: DeliverableContent,
	/** the page it opens on, from 0. Read once, as it mounts. */
	initialPage: Schema.optional(Schema.Number),
	/** show Close; on by default */
	closable: Schema.optional(Schema.Boolean),
})
export type DeliverableViewerProps = typeof DeliverableViewerProps.Type

const DeliverableViewerMessage = UiSchema.TaggedEnum({
	PressedPrevious: {},
	PressedNext: {},
	PickedSheet: { sheet: Schema.Number },
	PressedClose: {},
})

export const DeliverableViewerEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	RequestedClose: { id: Schema.String },
})

const clampPage = (page: number, content: DeliverableContent) => Math.min(Math.max(0, Math.round(page)), Math.max(0, pageCount(content) - 1))

/** The file open across the screen: pages with ‹ 3 / 8 ›, or a spreadsheet's grid and sheets. */
export const DeliverableViewer = Native.component({
	name: "DeliverableViewer",
	props: DeliverableViewerProps,
	model: Schema.Struct({ page: Schema.Number, sheet: Schema.Number }),
	message: DeliverableViewerMessage,
	events: DeliverableViewerEvents,
	reads: { theme: themeSource, locale: localeSource },
}).make({
	init: ($) => ({ page: clampPage($.props.initialPage ?? 0, $.props.content), sheet: 0 }),
	update: {
		PressedPrevious: ($) => $.evolve({ page: clampPage($.model.page - 1, $.props.content) }),
		PressedNext: ($) => $.evolve({ page: clampPage($.model.page + 1, $.props.content) }),
		PickedSheet: ($, { sheet }) => $.evolve({ sheet }),
		PressedClose: ($) => $.emit(DeliverableViewerEvents.RequestedClose({ id: $.props.id })),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const { content, name } = h.props
		const locale = localeRead(h)?.locale
		const title = h.props.title ?? name.replace(/\.[a-z0-9]+$/iu, "")
		const pages = pageCount(content)
		const page = clampPage(model.page, content)
		const unit = content._tag === "Slides" ? "Slide" : "Page"
		const head = h.view.key("head").style(s.bar2).children(
			h.view.style(s.barTitle).children(
				h.text.style(s.viewerTitle).prop("role", "heading").prop("numberOfLines", 1).children(title),
				h.text.style(s.viewerMeta).prop("numberOfLines", 1).children(`${deliverableKind(content)} · ${deliverableDetail(h, content, locale)}`),
			),
			h.props.closable === false ? null : Button(h, { label: "Close", size: "sm", emphasis: "ghost", iconOnly: true, icon: Icon(h, "close", { size: 18, color: theme.color.fg }), onPress: DeliverableViewerMessage.PressedClose(), testID: "deliverable-close" }),
		)
		if (content._tag === "Sheet") {
			const sheet = content.sheets[Math.min(model.sheet, content.sheets.length - 1)]
			return h.view.style(s.viewer).prop("testID", "deliverable-viewer").children(
				head,
				content.sheets.length < 2 ? null : h.scroll.key("tabs").horizontal().style(s.tabs).contentContainerStyle(s.tabRow).prop("role", "tablist").prop("accessibilityLabel", t(h, "deliverable.sheets")).children(
					content.sheets.map((tab, i) => h.view.key(`t${i}`).children(Chip(h, { label: tab.name, selected: i === model.sheet, onPress: DeliverableViewerMessage.PickedSheet({ sheet: i }) }))),
				),
				sheet === undefined
					? h.text.key("empty").style(s.empty).children(t(h, "deliverable.thisSpreadsheetIsEmpty"))
					: h.scroll.key(`sheet-${model.sheet}`).style(s.pageScroll).children(SheetGrid(h, sheet)),
			)
		}
		const paper = pages === 0
			? h.text.style(s.empty).children(t(h, "deliverable.thisFileHasNo"))
			: content._tag === "Slides" ? SlidePaper(h, content.slides[page]!, { number: page + 1 }) : DocPaper(h, content.pages[page]!.blocks)
		const spoken = t(h, "deliverable.unitPageOfPages", { unit, page: formatNumber(page + 1, locale), pages: formatNumber(pages, locale) })
		return h.view.style(s.viewer).prop("testID", "deliverable-viewer").children(
			head,
			h.scroll.key(`page-${page}`).style(s.pageScroll).contentContainerStyle(s.pageContent).children(paper),
			pages < 2 ? null : h.view.key("pager").style(s.pager).children(
				Button(h, { label: `Previous ${unit.toLowerCase()}`, emphasis: "ghost", iconOnly: true, icon: Icon(h, "back", { size: 18, color: theme.color.fg }), disabled: page === 0, onPress: DeliverableViewerMessage.PressedPrevious(), testID: "deliverable-previous" }),
				h.text.style(s.pageCount).prop("accessibilityLabel", spoken).prop("accessibilityLiveRegion", "polite").children(`${formatNumber(page + 1, locale)} / ${formatNumber(pages, locale)}`),
				Button(h, { label: `Next ${unit.toLowerCase()}`, emphasis: "ghost", iconOnly: true, icon: Icon(h, "forward", { size: 18, color: theme.color.fg }), disabled: page === pages - 1, onPress: DeliverableViewerMessage.PressedNext(), testID: "deliverable-next" }),
			),
		)
	},
})
