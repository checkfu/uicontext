import { Schema } from "effect"

// What an agent hands back, with no host: slides, a document's pages or a spreadsheet's sheets.
// Each host draws the card and the viewer its own way.

/** One bar of a slide's chart. */
export const DeliverableBar = /* @__PURE__ */ Schema.Struct({
	label: Schema.String,
	value: Schema.Number,
	/** already formatted, over the bar: "$1.2M" */
	display: Schema.String,
	/** the bar the slide is about: drawn in the accent */
	highlight: Schema.optional(Schema.Boolean),
})

export const DeliverableSlide = /* @__PURE__ */ Schema.Struct({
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

export const DeliverableTable = /* @__PURE__ */ Schema.Struct({
	columns: Schema.Array(Schema.String),
	rows: Schema.Array(Schema.Array(Schema.String)),
})

export const DocBlock = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Heading", { text: Schema.String, level: Schema.Literals([1, 2]) }),
	Schema.TaggedStruct("Paragraph", { text: Schema.String }),
	Schema.TaggedStruct("Bullets", { items: Schema.Array(Schema.String) }),
	Schema.TaggedStruct("Table", { table: DeliverableTable }),
	/** a boxed sentence that matters most: a decision, a risk */
	Schema.TaggedStruct("Callout", { text: Schema.String }),
])
export type DocBlock = typeof DocBlock.Type

export const DeliverableSheetTab = /* @__PURE__ */ Schema.Struct({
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
export const DeliverableContent = /* @__PURE__ */ Schema.Union([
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
