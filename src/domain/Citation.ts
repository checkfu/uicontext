import { Schema } from "effect"

// What an answer cites: a source, its chip, and the `[n]` markers in the text that point to it.

export const Citation = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** what the chip shows: "1", or a short name */
	label: Schema.String,
	/** what it points to: "Q3 forecast.xlsx", "Ana's email of 3 May" */
	title: Schema.String,
	href: Schema.optional(Schema.String),
	/** page, message, email, file, row, web, comment, code, or the app's own word */
	kind: Schema.optional(Schema.String),
	/** where it lives: "Drive", "#support", "acme/api" */
	source: Schema.optional(Schema.String),
	/** a short quote of what was used, shown on hover */
	snippet: Schema.optional(Schema.String),
	/** the source can't be opened any more (deleted, or its connection removed) */
	unavailable: Schema.optional(Schema.Boolean),
})
export type Citation = typeof Citation.Type

/** What a screen reader hears for a citation. */
export const citationName = (c: Citation) =>
	`Source ${c.label}: ${c.title}${c.source === undefined ? "" : ` (${c.source})`}${c.unavailable === true ? ", no longer available" : ""}`

const MARKER = /\[(\d+)\]/gu

/** Splits text on `[n]` markers, where n is a citation's label. */
export const splitCitations = (text: string, citations: ReadonlyArray<Citation>): ReadonlyArray<string | Citation> => {
	const parts: Array<string | Citation> = []
	let last = 0
	for (const match of text.matchAll(MARKER)) {
		const citation = citations.find((c) => c.label === match[1])
		if (citation === undefined) continue
		if (match.index > last) parts.push(text.slice(last, match.index))
		parts.push(citation)
		last = match.index + match[0].length
	}
	if (last < text.length) parts.push(text.slice(last))
	return parts
}

/** Where a source lives, for its line: its `source`, or its link's host ("docs.example.dev"). */
export const sourceHost = (c: Citation) => c.source ?? /^https?:\/\/(?:www\.)?([^/?#]+)/iu.exec(c.href ?? "")?.[1]
