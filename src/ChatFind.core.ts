// Find in Chat, the pure part: the words a chat shows, where a search finds them, and the step to the
// next match. The browser's ChatFind.ts and the phone's native/ChatFind.ts draw the bar; the app keeps
// the query and which match is shown, and marks each searchable part of the chat with its id.

/** A searchable part of a chat: a message, or one answer in a turn. `text` is Markdown or plain text. */
export interface FindPart {
	readonly id: string
	readonly text: string
}

/** One place the words are: the part, and which occurrence in it (from 0). */
export interface FindMatch {
	readonly part: string
	readonly nth: number
}

/** The attribute a page's searchable element carries, holding its part's id. */
export const FIND_ATTR = "data-find"

/**
 * What a Markdown text reads like on the page: the words without the marks that made them bold, a link, a
 * heading, a list item, code or a quote. Searching "build" in `**build** passed` finds it; `**` finds nothing.
 */
export const plainText = (markdown: string): string =>
	markdown
		.replaceAll(/^\s{0,3}(```|~~~).*$/gmu, "")
		.replaceAll(/!\[([^\]]*)\]\([^)]*\)/gu, "$1")
		.replaceAll(/\[([^\]]*)\]\([^)]*\)/gu, "$1")
		.replaceAll(/^\s{0,3}#{1,6}\s+/gmu, "")
		.replaceAll(/^\s{0,3}>\s?/gmu, "")
		.replaceAll(/^\s*(?:[-*+]|\d+[.)])\s+/gmu, "")
		.replaceAll(/(\*\*|__|~~|`)/gu, "")
		.replaceAll(/(?<![\p{L}\p{N}])[*_]|[*_](?![\p{L}\p{N}])/gu, "")

/** How many times `query` is in `text`, ignoring case; none overlap. */
export const occurrences = (text: string, query: string): number => {
	const needle = query.toLocaleLowerCase()
	if (needle === "") return 0
	const hay = text.toLocaleLowerCase()
	let count = 0
	for (let at = hay.indexOf(needle); at >= 0; at = hay.indexOf(needle, at + needle.length)) count++
	return count
}

/** Every place `query` is in the parts, in reading order. Markdown is read as the page shows it. */
export const findMatches = (parts: ReadonlyArray<FindPart>, raw: string): ReadonlyArray<FindMatch> => {
	const query = raw.trim()
	if (query === "") return []
	return parts.flatMap((part) => Array.from({ length: occurrences(plainText(part.text), query) }, (_, nth) => ({ part: part.id, nth })))
}

/** The match `by` steps from `from` (negative goes back), wrapping around; 0 when there are none. */
export const stepMatch = (from: number, by: number, total: number): number =>
	total === 0 ? 0 : (((from + by) % total) + total) % total

/** Where a search starts: the newest match, since a chat is read from its end. */
export const newestMatch = (total: number): number => Math.max(0, total - 1)
