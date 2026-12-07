// Searching text as people type it, with no host: every word, in any order, with case and accents
// folded, so "cafe retry" finds "Retry the Café webhook". A hit comes with a short snippet around its
// first word, for a result row.

/** Lowercase with accents dropped: "Café" reads as "cafe". */
export const foldText = (text: string): string => text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()

/** The query's words, folded; empty for a blank query. */
export const queryWords = (query: string): ReadonlyArray<string> => foldText(query).split(/\s+/u).filter((w) => w !== "")

/** Every word is somewhere in the texts together. */
export const matchesAll = (words: ReadonlyArray<string>, ...texts: ReadonlyArray<string>): boolean => {
	if (words.length === 0) return false
	const folded = texts.map(foldText)
	return words.every((w) => folded.some((t) => t.includes(w)))
}

/**
 * About `width` characters of `text` around the first of the words it holds, on one line, with "…"
 * where it was cut. The whole text when it's short or holds none of them.
 */
export const snippetAround = (text: string, words: ReadonlyArray<string>, width = 80): string => {
	const line = text.replace(/\s+/gu, " ").trim()
	if (line.length <= width) return line
	const folded = foldText(line)
	// folding can change lengths; the folded index is close enough to place the window
	const at = words.map((w) => folded.indexOf(w)).filter((i) => i >= 0).sort((a, b) => a - b)[0] ?? 0
	const start = Math.max(0, Math.min(at - Math.floor(width / 3), line.length - width))
	const end = Math.min(line.length, start + width)
	return `${start > 0 ? "…" : ""}${line.slice(start, end).trim()}${end < line.length ? "…" : ""}`
}
