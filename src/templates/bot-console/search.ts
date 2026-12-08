import { relativeTime } from "../../domain/Time.ts"
import { parseSearchQuery, type SearchResult, type SearchScope } from "../../Search.core.ts"
import { type Bot, type Group, timeZone, type WorkHit } from "./domain/Bot.ts"
import { botHref, groupHref } from "./routes.ts"

// Search past work, the same on the web and on a phone: each hit says who said it and where, with
// the words around the match, and opens that conversation. Yours come first under their own heading.

/** The words around the first match, so a long reply shows the part that matched. */
export const snippetOf = (text: string, query: string, room = 60) => {
	const words = parseSearchQuery(query).text.toLowerCase().split(/\s+/u).filter((w) => w !== "")
	const flat = text.replace(/\s+/gu, " ").trim()
	const at = words.length === 0 ? -1 : flat.toLowerCase().indexOf(words[0]!)
	if (at < 0 || flat.length <= room * 2) return flat.length <= room * 2 ? flat : `${flat.slice(0, room * 2 - 1)}…`
	const start = Math.max(0, at - room)
	const end = Math.min(flat.length, at + room)
	return `${start > 0 ? "…" : ""}${flat.slice(start, end).trim()}${end < flat.length ? "…" : ""}`
}

/** The hits as search results, grouped: your messages, then the bots' replies. */
export const resultsOf = (hits: ReadonlyArray<WorkHit>, query: string, bots: ReadonlyArray<Bot>, groups: ReadonlyArray<Group>, now: string, locale = "en-US"): ReadonlyArray<SearchResult> => {
	const name = (id: string) => bots.find((b) => b.id === id)?.name ?? "A deleted bot"
	const result = (hit: WorkHit): SearchResult => ({
		id: hit.id,
		title: hit.from === "me" ? "You" : name(hit.from),
		snippet: snippetOf(hit.text, query),
		path: hit.in._tag === "Bot" ? `With ${name(hit.in.bot)}` : groups.find((g) => g.id === (hit.in as { readonly group: string }).group)?.name ?? "A deleted group",
		source: hit.from === "me" ? "Your messages" : "Replies",
		meta: relativeTime(hit.at, now, { locale, timeZone }),
		href: hit.in._tag === "Bot" ? botHref(hit.in.bot) : groupHref(hit.in.group),
	})
	return [...hits.filter((x) => x.from === "me"), ...hits.filter((x) => x.from !== "me")].map(result)
}

/** `from:` narrows to you or one bot. */
export const scopesOf = (bots: ReadonlyArray<Bot>): ReadonlyArray<SearchScope> => [
	{ token: "from:", label: "From", values: [{ value: "me", label: "You" }, ...bots.map((b) => ({ value: `@${b.id}`, label: b.name }))] },
]
