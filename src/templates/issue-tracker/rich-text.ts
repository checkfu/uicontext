import type { Block, BlockType, Inline } from "../../Blocks.ts"
import type { MentionOption } from "../../Editor.core.ts"
import { teams } from "./domain/Workspace.ts"
import { issueHref } from "./routes.ts"

// Rich text across the tracker: what every editor here shares, on the browser and the phone (an
// issue's description and a new issue's). The kit's Editor does the typing; this adds:
//
//   - the block types offered (pictures need an upload store, so `image` isn't here);
//   - `@` offers people and issues; a picked issue links to its page;
//   - an issue's key typed in the text ("WEB-12") becomes a link to it once a space or punctuation
//     follows, with the text kept as typed; a link whose text no longer names its issue loses it.
//
// The browser's editor is ./components/RichEditor.ts, the phone's ./native/RichEditor.ts.

/** The block types a description offers. */
export const richBlockTypes: ReadonlyArray<BlockType> = ["paragraph", "heading2", "heading3", "bulleted", "numbered", "todo", "toggle", "quote", "callout", "code", "divider"]

/** What `@` offers: the people, then the issues by key and title. */
export const mentionOptionsOf = (
	people: ReadonlyArray<{ readonly id: string; readonly name: string }>,
	issues: ReadonlyArray<{ readonly id: string; readonly title: string }> = [],
): ReadonlyArray<MentionOption> => [
	...people.map((p) => ({ kind: "person", id: p.id, label: p.name })),
	...issues.map((i) => ({ kind: "issue", id: i.id, label: i.id, detail: i.title, href: issueHref(i.id) })),
]

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/gu, String.raw`\$&`)

/** An issue's key, from a link this file made: issueHref("WEB-12") is WEB-12. */
export const issueOfHref = (href: string): string | null => {
	const id = /([A-Za-z][A-Za-z0-9]*-\d+)$/u.exec(href)?.[1]
	return id !== undefined && issueHref(id) === href ? id : null
}

/**
 * Keys of the teams' issues in text: "WEB-12", not inside a word or a longer key. While typing, a key
 * counts once something follows it; `final` counts one at the very end too.
 */
const keyPattern = (keys: ReadonlyArray<string>, final: boolean) =>
	new RegExp(`(?<![\\w/-])(?:${keys.map(escape).join("|")})-\\d+(?=[\\s.,;:!?)\\]]${final ? "|$" : ""})`, "gu")

const linkRun = (inline: Inline, pattern: RegExp): ReadonlyArray<Inline> => {
	// a mention, a link or code stays as it is
	if (inline.mention !== undefined || inline.href !== undefined || inline.marks?.includes("code") === true) return [inline]
	const out: Array<Inline> = []
	let at = 0
	for (const match of inline.text.matchAll(pattern)) {
		const start = match.index
		if (start > at) out.push({ ...inline, text: inline.text.slice(at, start) })
		out.push({ ...inline, text: match[0], href: issueHref(match[0]) })
		at = start + match[0].length
	}
	if (at === 0) return [inline]
	if (at < inline.text.length) out.push({ ...inline, text: inline.text.slice(at) })
	return out
}

/** A link this file made whose text no longer names its issue goes back to plain text. */
const unlinkStale = (inline: Inline): Inline => {
	if (inline.href === undefined) return inline
	const id = issueOfHref(inline.href)
	if (id === null || inline.text === id) return inline
	const { href: _href, ...rest } = inline
	return rest
}

/** The blocks with every finished issue key linked to its issue. Unchanged blocks keep their identity. */
export const linkIssueRefs = (blocks: ReadonlyArray<Block>, keys: ReadonlyArray<string>, final = false): ReadonlyArray<Block> => {
	if (keys.length === 0) return blocks
	const pattern = keyPattern(keys, final)
	return blocks.map((block) => {
		if (block.type === "code") return block
		const content = block.content.map(unlinkStale).flatMap((inline) => linkRun(inline, pattern))
		const same = content.length === block.content.length && content.every((inline, i) => inline === block.content[i])
		return same ? block : { ...block, content }
	})
}

/** The keys issues go by: the teams', and any an issue already carries ("WEB" in WEB-12). */
export const issueKeysOf = (issues: ReadonlyArray<{ readonly id: string }>): ReadonlyArray<string> =>
	[...new Set([...teams.map((t) => t.key), ...issues.map((i) => i.id.replace(/-\d+$/u, ""))])]

/** The issue keys written in `text`, each once, in the order they first appear. */
export const issueRefsIn = (text: string, keys: ReadonlyArray<string>): ReadonlyArray<string> =>
	keys.length === 0 ? [] : [...new Set(Array.from(text.matchAll(keyPattern(keys, true)), (m) => m[0]))]

/**
 * The issues writing in `after` names that become related to `issue`: each named in it and not in
 * `before` (what it said until now), that exists, isn't this issue and isn't related already. So
 * a link someone removes stays removed while the same words are saved again.
 */
export const newlyMentioned = (
	issue: { readonly id: string; readonly values: Readonly<Record<string, unknown>> },
	before: string,
	after: string,
	all: ReadonlyArray<{ readonly id: string }>,
): ReadonlyArray<string> => {
	const keys = issueKeysOf(all)
	const had = new Set(issueRefsIn(before, keys))
	const related = Array.isArray(issue.values["related"]) ? issue.values["related"] : []
	return issueRefsIn(after, keys).filter((id) => !had.has(id) && id !== issue.id && !related.includes(id) && all.some((i) => i.id === id))
}
