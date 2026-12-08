import { Schema } from "effect"
import type { CommandItem } from "../../../CommandMenu.core.ts"

// What the command menu finds past the page's own commands: issues whose title, description or
// comments say what was typed. A hit opens its issue, and takes the place of the page's own command
// for that issue, so one issue is listed once, with the words that matched.

export const SearchHit = /* @__PURE__ */ Schema.Struct({
	issue: Schema.String,
	title: Schema.String,
	where: Schema.Literals(["title", "description", "comment"]),
	/** the words around the match: "…the parser only reads seconds…" */
	snippet: Schema.String,
})
export type SearchHit = typeof SearchHit.Type

const fold = (text: string) => text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()

/** The words around the first place `query` appears in `text`, or null when it doesn't. */
export const snippetAround = (text: string, query: string, width = 60): string | null => {
	const flat = text.replace(/\s+/gu, " ").trim()
	const at = fold(flat).indexOf(fold(query.trim()))
	if (query.trim() === "" || at === -1) return null
	const start = Math.max(0, at - Math.floor(width / 3))
	const end = Math.min(flat.length, at + query.trim().length + width)
	return `${start > 0 ? "…" : ""}${flat.slice(start, end).trim()}${end < flat.length ? "…" : ""}`
}

/** A hit as a command: it opens the issue (`id` is the page's own command id for it), found by the query. */
export const hitCommand = (hit: SearchHit, id: string, query: string): CommandItem => ({
	id,
	label: hit.title,
	group: "Search results",
	hint: hit.where === "title" ? hit.issue : `${hit.issue} · ${hit.where === "comment" ? "in a comment" : "in the description"}`,
	// the menu filters on label and keywords: the query itself keeps a hit found in its body
	keywords: [query.trim(), hit.issue],
})

/** The page's commands with the hits first; a hit replaces the page's command for the same issue. */
export const withHits = (commands: ReadonlyArray<CommandItem>, hits: ReadonlyArray<CommandItem>): ReadonlyArray<CommandItem> => {
	const taken = new Set(hits.map((h) => h.id))
	return [...hits, ...commands.filter((c) => !taken.has(c.id))]
}
