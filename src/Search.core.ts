import { Schema } from "effect"
import { Glyph } from "./domain/Glyph.ts"

// A search's results and query as data, with no host.

/**
 * A query split into its words and its scope tokens: "launch from:@maya has:file" is
 * `{ text: "launch", scopes: { "from:": ["@maya"], "has:": ["file"] } }`.
 */
export const parseSearchQuery = (query: string) => {
	const scopes: Record<string, Array<string>> = {}
	const words: Array<string> = []
	for (const word of query.trim().split(/\s+/u)) {
		const match = /^([a-z]+:)(.+)$/u.exec(word)
		if (match === null) {
			if (word !== "") words.push(word)
			continue
		}
		;(scopes[match[1]!] ??= []).push(match[2]!)
	}
	return { text: words.join(" "), scopes }
}

export const SearchResult = Schema.Struct({
	id: Schema.String,
	title: Schema.String,
	href: Schema.optional(Schema.String),
	/** a line of the match in context */
	snippet: Schema.optional(Schema.String),
	/** where it lives: "Engineering › Specs" */
	path: Schema.optional(Schema.String),
	/** The source label, such as "Pages" or "Messages". */
	source: Schema.optional(Schema.String),
	/** a quiet detail: "Edited 3 days ago", already formatted by the app */
	meta: Schema.optional(Schema.String),
	glyph: Schema.optional(Glyph),
})
export type SearchResult = typeof SearchResult.Type
