import { foldText, matchesAll, queryWords, snippetAround } from "../../../domain/TextSearch.ts"
import { chatsOf, type Workspace } from "./Workspace.ts"

// Searching every chat: what people asked, what the agents answered, what waits in a queue and the
// names of files attached, in every workspace, archived ones too. Every word of the query, in any
// order, across a message and its workspace's title, branch and repository; case and accents folded.

export interface ChatHit {
	readonly workspace: string
	readonly chat: string
	readonly where: "asked" | "answered" | "queued" | "attached" | "workspace"
	/** a line of the matching text, around the first word */
	readonly snippet: string
}

/** Hits for `query`, newest workspace first, at most `limit`; none for a blank query. */
export const searchChats = (workspaces: ReadonlyArray<Workspace>, query: string, limit = 8): ReadonlyArray<ChatHit> => {
	const words = queryWords(query)
	if (words.length === 0) return []
	const hits: Array<ChatHit> = []
	const byRecent = [...workspaces].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
	for (const w of byRecent) {
		const around = [w.title, w.branch, w.repo]
		const found = hits.length
		for (const chat of chatsOf(w)) {
			const add = (where: ChatHit["where"], text: string) => {
				// the message itself holds a word, so a workspace's name alone doesn't match all it says
				if (hits.length < limit && words.some((word) => foldText(text).includes(word)) && matchesAll(words, text, ...around)) hits.push({ workspace: w.id, chat: chat.id, where, snippet: snippetAround(text, words) })
			}
			for (const turn of [...chat.turns].reverse()) {
				add("asked", turn.prompt)
				for (const item of turn.items) if (item._tag === "Text") add("answered", item.body)
				for (const file of turn.attachments ?? []) add("attached", file.name)
			}
			for (const text of chat.queued) add("queued", text)
		}
		// a workspace whose own names match, when none of its messages do
		if (hits.length === found && hits.length < limit && matchesAll(words, ...around)) hits.push({ workspace: w.id, chat: "main", where: "workspace", snippet: w.title })
		if (hits.length >= limit) break
	}
	return hits
}
