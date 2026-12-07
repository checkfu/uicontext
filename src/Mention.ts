import type { Actor } from "./domain/Actor.ts"

// Mentions: "@Name" in plain text, read against the people and agents who can be mentioned. The text
// stays plain (it's what the person typed and what the app stores); these functions find the
// "@query" being typed at the caret, offer matches, put a picked name in, and read back who a text
// mentions and where, so a view can draw each mention as a chip.

// a path's slashes count, so "@src/app" stays one query
const MENTION_BEFORE_CARET = /(?:^|\s)@([\p{L}\p{N}_./-]*)$/u

/** The "@query" just before the caret (the end of the draft when there's no caret), or null. */
export const mentionQuery = (draft: string, caret?: number | null): string | null =>
	MENTION_BEFORE_CARET.exec(draft.slice(0, caret ?? draft.length))?.[1] ?? null

/** Up to `limit` actors whose name, or a word of it, starts with the query; agents and people alike. */
export const mentionMatches = (actors: ReadonlyArray<Actor>, query: string, limit = 6) => {
	const q = query.toLowerCase()
	return actors
		.filter(
			(a) =>
				a.name
					.toLowerCase()
					.split(/\s+/u)
					.some((part) => part.startsWith(q)) || a.name.toLowerCase().startsWith(q),
		)
		.slice(0, limit)
}

/** One run of a text: plain words, or a mention of an actor. */
export type MentionSegment =
	| { readonly _tag: "Text"; readonly text: string }
	| { readonly _tag: "Mention"; readonly text: string; readonly actor: Actor; readonly start: number; readonly end: number }

const NAME_CHAR = /[\p{L}\p{N}_]/u

/**
 * The text split into plain runs and "@Name" mentions, in order. A mention starts the text or
 * follows a space or an opening bracket, and doesn't run on into another word ("@Ada" isn't in
 * "@Adams"). Where two names could match ("@Ada" and "@Ada Lovelace"), the longer wins.
 */
export const mentionSegments = (text: string, actors: ReadonlyArray<Actor>): ReadonlyArray<MentionSegment> => {
	const byLength = [...actors].sort((a, b) => b.name.length - a.name.length)
	const out: Array<MentionSegment> = []
	let plain = ""
	let i = 0
	while (i < text.length) {
		const before = i === 0 ? "" : text[i - 1]!
		if (text[i] === "@" && (before === "" || /[\s([{"'“‘]/u.test(before))) {
			const actor = byLength.find((a) => {
				if (!text.startsWith(a.name, i + 1)) return false
				const next = text[i + 1 + a.name.length]
				return next === undefined || !NAME_CHAR.test(next)
			})
			if (actor !== undefined) {
				if (plain !== "") out.push({ _tag: "Text", text: plain })
				plain = ""
				const end = i + 1 + actor.name.length
				out.push({ _tag: "Mention", text: text.slice(i, end), actor, start: i, end })
				i = end
				continue
			}
		}
		plain += text[i]
		i += 1
	}
	if (plain !== "") out.push({ _tag: "Text", text: plain })
	return out
}

/** The actors a text mentions by "@Name", each once, in the order of `actors`. */
export const mentionsIn = (body: string, actors: ReadonlyArray<Actor>): ReadonlyArray<Actor> => {
	const named = new Set(mentionSegments(body, actors).flatMap((s) => (s._tag === "Mention" ? [s.actor.id] : [])))
	return actors.filter((a) => named.has(a.id))
}

/** The draft with the "@query" before the caret replaced by the actor's name, and the caret after it. */
export const insertMention = (draft: string, caret: number | null | undefined, actor: Actor) => {
	const at = Math.min(caret ?? draft.length, draft.length)
	const before = draft.slice(0, at).replace(/@([\p{L}\p{N}_./-]*)$/u, `@${actor.name} `)
	const after = draft.slice(at)
	return { text: before + (after.startsWith(" ") ? after.slice(1) : after), caret: before.length }
}

/**
 * Up to `limit` file paths for an "@query": a file name that starts with it first, then a folder or
 * word of the path that does, then any path that holds it. With nothing typed, the first `limit`.
 */
export const pathMatches = (paths: ReadonlyArray<string>, query: string, limit = 8): ReadonlyArray<string> => {
	const q = query.toLowerCase()
	if (q === "") return paths.slice(0, limit)
	const rank = (path: string) => {
		const p = path.toLowerCase()
		const name = p.split("/").at(-1) ?? p
		if (name.startsWith(q) || p.startsWith(q)) return 0
		if (p.split(/[/._-]/u).some((part) => part.startsWith(q))) return 1
		return p.includes(q) ? 2 : 3
	}
	return paths
		.map((path, i) => ({ path, i, r: rank(path) }))
		.filter((m) => m.r < 3)
		.sort((a, b) => a.r - b.r || a.i - b.i)
		.slice(0, limit)
		.map((m) => m.path)
}

/** The paths a text names with "@path", each once, in the order of `paths`. */
export const pathsIn = (body: string, paths: ReadonlyArray<string>): ReadonlyArray<string> =>
	paths.filter((path) => {
		const at = `@${path}`
		for (let i = body.indexOf(at); i >= 0; i = body.indexOf(at, i + 1)) {
			const before = i === 0 ? "" : body[i - 1]!
			const next = body[i + at.length]
			// "@src/a" isn't in "@src/a.ts", but a sentence may end right after a path
			const runsOn = next !== undefined && (/[\p{L}\p{N}_/-]/u.test(next) || (next === "." && /[\p{L}\p{N}]/u.test(body[i + at.length + 1] ?? "")))
			if ((before === "" || /[\s([{"'“‘]/u.test(before)) && !runsOn) return true
		}
		return false
	})

/** Splits text at "@Name" for each of `names`, longest first, so "@Inbox Triage" wins over "@Inbox". */
export const splitMentions = (text: string, names: ReadonlyArray<string>): ReadonlyArray<{ readonly text: string; readonly mention: boolean }> => {
	const sorted = [...names].filter((n) => n.trim() !== "").sort((a, b) => b.length - a.length)
	if (sorted.length === 0) return [{ text, mention: false }]
	const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")
	const pattern = new RegExp(`@(?:${sorted.map(escape).join("|")})`, "gu")
	const parts: Array<{ text: string; mention: boolean }> = []
	let last = 0
	for (const match of text.matchAll(pattern)) {
		if (match.index > last) parts.push({ text: text.slice(last, match.index), mention: false })
		parts.push({ text: match[0], mention: true })
		last = match.index + match[0].length
	}
	if (last < text.length) parts.push({ text: text.slice(last), mention: false })
	return parts
}
