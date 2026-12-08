import { Schema } from "effect"
import type { CommandItem } from "../../../CommandMenu.core.ts"
import type { Item } from "../../../domain/Record.ts"
import { parseSearchQuery, type SearchResult, type SearchScope } from "../../../Search.core.ts"
import { issueHref } from "../routes.ts"
import { categoryOf, stateOptions } from "../../../domain/Workflow.ts"
import { me } from "./Issue.ts"
import { issueValues } from "./IssueValues.ts"
import { activeTeams, type LiveTeam, people, type Workspace } from "./Workspace.ts"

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

// --- the search screen ----------------------------------------------------------------------------
// Words go to the same search as the command menu; is:, team: and assignee: narrow what it finds.
// Scopes alone list every issue they allow: "is:started assignee:me".

type Live = Pick<Workspace, "states" | "teams">

/** is: takes a state, or a category ("is:started" finds every started state); team: offers the teams work goes to, by key; assignee: as named. */
export const searchScopes = ({ states, teams }: Live): ReadonlyArray<SearchScope> => [
	{ token: "is:", label: "Status", values: stateOptions(states).map((o) => ({ value: o.value, label: o.label })) },
	{ token: "team:", label: "Team", values: activeTeams({ teams }).map((t) => ({ value: t.key.toLowerCase(), label: t.name })) },
	{ token: "assignee:", label: "Assignee", values: [{ value: "me", label: "Me" }, ...people.map((p) => ({ value: p.id, label: p.name }))] },
]

/** The words the search service looks for: the query without its scopes, or undefined when too short. */
export const searchWords = (query: string): string | undefined => {
	const { text } = parseSearchQuery(query)
	return text.length < 2 ? undefined : text
}

// an archived team still finds its issues, though it isn't offered
const teamFor = (teams: ReadonlyArray<LiveTeam>, word: string) => teams.find((t) => t.key.toLowerCase() === word.toLowerCase() || t.id === word.toLowerCase())

const allowed = (issue: Item, scopes: Readonly<Record<string, ReadonlyArray<string>>>, { states, teams }: Live) => {
	const values = issueValues(issue)
	const is = scopes["is:"]
	if (is !== undefined && !is.includes(values.status ?? "") && !is.includes(categoryOf(states, values.status) ?? "")) return false
	const team = scopes["team:"]
	if (team !== undefined && !team.some((word) => teamFor(teams, word)?.id === values.team)) return false
	const who = scopes["assignee:"]
	if (who !== undefined && !who.map((w) => (w === "me" ? me.id : w)).includes(String(issue.values["assignee"] ?? ""))) return false
	return true
}

/**
 * The search screen's results for `query`: the service's hits for its words, or with only scopes
 * every issue they allow, narrowed by the scopes. Each opens its issue.
 */
export const searchResults = (query: string, hits: ReadonlyArray<SearchHit>, issues: ReadonlyArray<Item>, workspace: Live): ReadonlyArray<SearchResult> => {
	const { states, teams } = workspace
	const { text, scopes } = parseSearchQuery(query)
	const byId = new Map(issues.map((i) => [i.id, i]))
	const rows: ReadonlyArray<{ readonly issue: Item; readonly hit?: SearchHit }> = text.length >= 2
		? hits.flatMap((hit) => { const issue = byId.get(hit.issue); return issue === undefined ? [] : [{ issue, hit }] })
		: text === "" && Object.keys(scopes).length > 0 ? issues.map((issue) => ({ issue })) : []
	return rows.filter(({ issue }) => allowed(issue, scopes, workspace)).map(({ issue, hit }) => {
		const values = issueValues(issue)
		const status = stateOptions(states).find((o) => o.value === values.status)
		const team = teams.find((t) => t.id === values.team)
		return {
			id: issue.id,
			title: issue.title,
			href: issueHref(issue.id),
			path: [issue.id, team?.name, status?.label].filter((part) => part !== undefined).join(" · "),
			...(hit === undefined || hit.where === "title" ? {} : { snippet: hit.snippet, meta: hit.where === "comment" ? "In a comment" : "In the description" }),
			...(status?.glyph === undefined ? {} : { glyph: status.glyph }),
		}
	})
}
