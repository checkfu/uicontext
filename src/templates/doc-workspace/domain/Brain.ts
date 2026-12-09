import { Schema } from "effect"
import type { MenuEntry } from "../../../Menu.core.ts"
import { type Block, fromMarkdown, plainText } from "../../../Blocks.ts"
import { fromBase64 } from "../../../FilePicker.core.ts"
import { ancestorsOf, type TreePage } from "../../../domain/PageTree.ts"
import { nameOf, type Page, type PageInfo, type Teamspace } from "./Doc.ts"
import { formatTime } from "../../../domain/Time.ts"

// How the workspace finds things: search over titles and blocks with filters, and answers to a
// question written from the pages themselves, each claim citing the block it came from. Plain data
// and pure functions, so the sample service, a server and the tests all agree. A real backend
// swaps `answerQuestion` for a model call over the same `searchWorkspace` results, and keeps the
// shape: an answer with `[n]` markers and the sources they name.

export const SearchType = /* @__PURE__ */ Schema.Literals(["page", "wiki", "database"])
export type SearchType = typeof SearchType.Type
export const SearchDate = /* @__PURE__ */ Schema.Literals(["week", "month", "year"])
export type SearchDate = typeof SearchDate.Type
export const SearchSort = /* @__PURE__ */ Schema.Literals(["best", "edited", "created"])
export type SearchSort = typeof SearchSort.Type

/** What narrows a search: match titles only, a teamspace, who made it, what it is, how recent. */
export const SearchFilters = /* @__PURE__ */ Schema.Struct({
	titleOnly: Schema.Boolean,
	teamspace: Schema.NullOr(Schema.String),
	author: Schema.NullOr(Schema.String),
	type: Schema.NullOr(SearchType),
	date: Schema.NullOr(SearchDate),
	sort: SearchSort,
})
export type SearchFilters = typeof SearchFilters.Type
export const noFilters: SearchFilters = { titleOnly: false, teamspace: null, author: null, type: null, date: null, sort: "best" }

/** A page that matches, with where it lives and the words that matched. */
export const SearchHit = /* @__PURE__ */ Schema.Struct({
	page: Schema.String,
	title: Schema.String,
	icon: Schema.optional(Schema.String),
	/** its parents: "Engineering / Runbooks" */
	path: Schema.String,
	/** the matching words in context; empty for a title match on an empty page */
	snippet: Schema.String,
	/** the block the snippet comes from */
	block: Schema.NullOr(Schema.String),
	editedAt: Schema.String,
	author: Schema.String,
	kind: SearchType,
})
export type SearchHit = typeof SearchHit.Type

/** Where an answer may look: everything, one teamspace, one page, or one database with its rows. */
export const AskScope = /* @__PURE__ */ Schema.Struct({ kind: Schema.Literals(["all", "teamspace", "page", "database"]), id: Schema.NullOr(Schema.String) })
export type AskScope = typeof AskScope.Type
export const everywhere: AskScope = { kind: "all", id: null }

/** A scope as a menu value, "all" or "teamspace:eng", and back. */
export const scopeValue = (scope: AskScope) => (scope.kind === "all" || scope.id === null ? "all" : `${scope.kind}:${scope.id}`)
export const scopeOfValue = (value: string): AskScope => {
	const [kind, ...rest] = value.split(":")
	const id = rest.join(":")
	return (kind === "teamspace" || kind === "page" || kind === "database") && id !== "" ? { kind, id } : everywhere
}

/** Something attached to a question, read first wherever the scope looks: a page, or a file sent as base64. */
export const AskAttachment = /* @__PURE__ */ Schema.Union([
	Schema.Struct({ kind: Schema.Literal("page"), id: Schema.String, title: Schema.String }),
	Schema.Struct({ kind: Schema.Literal("file"), name: Schema.String, mime: Schema.String, data: Schema.String }),
])
export type AskAttachment = typeof AskAttachment.Type
export type AskFile = Extract<AskAttachment, { readonly kind: "file" }>

/** How many pages, and how many files, a question may carry; and how big a file may be. */
export const MAX_ATTACHED = 5
export const MAX_FILES = 4
export const MAX_FILE_BYTES = 4_000_000
/** What the attach-file picker offers: pictures and PDFs go along; text it can read. */
export const ATTACH_ACCEPT = "image/png,image/jpeg,image/gif,image/webp,application/pdf,.pdf,.txt,.md,.markdown,.csv,.tsv,.json,.yaml,.yml,.xml,.html,.log"

/** An attachment's key in a list, and its name. */
export const attachKey = (a: AskAttachment) => (a.kind === "page" ? `page:${a.id}` : `file:${a.name}`)
export const attachName = (a: AskAttachment) => (a.kind === "page" ? a.title : a.name)

/** What a question may draw on besides the pages in its scope: the web and connected apps; how recent, whose, which teamspace; and what it carries. */
export const AskSources = /* @__PURE__ */ Schema.Struct({
	/** it may read the web */
	web: Schema.Boolean,
	/** the connected apps it may search, by id; null for every one Ask may use */
	apps: Schema.NullOr(Schema.Array(Schema.String)),
	/** edited in the last this many days; null for any time */
	sinceDays: Schema.NullOr(Schema.Number),
	/** created by this person */
	author: Schema.NullOr(Schema.String),
	/** in this teamspace, when the scope is everything */
	teamspace: Schema.NullOr(Schema.String),
	/** pages and files it reads whatever narrows the rest */
	attach: Schema.Array(AskAttachment),
})
export type AskSources = typeof AskSources.Type
export const openSources: AskSources = { web: true, apps: null, sinceDays: null, author: null, teamspace: null, attach: [] }

/** A connected app a question may search, as the sources menu lists it. */
export interface AskApp {
	readonly id: string
	readonly name: string
}

/**
 * Something outside the workspace an answer may read: a web page, or an item in a connected app,
 * as a search of the web or of the app returns it.
 */
export interface OutsideDoc {
	readonly url: string
	readonly title: string
	/** "web", or the connected app's id */
	readonly from: string
	/** where it lives, as a source says it: "travel.example", "Shared drive" */
	readonly site: string
	readonly icon: string
	/** its words, as Markdown */
	readonly text: string
}

const pagesIn = (sources: AskSources) => sources.attach.filter((a) => a.kind === "page")

/** The attach menu: pages not yet attached, to search by name; none once it carries the most. */
export const attachEntries = (sources: AskSources, pages: ReadonlyArray<Pick<TreePage, "id" | "title" | "icon">>): ReadonlyArray<MenuEntry> =>
	pagesIn(sources).length >= MAX_ATTACHED
		? [{ _tag: "Label", label: `Attach up to ${MAX_ATTACHED} pages` }]
		: pages.filter((p) => !pagesIn(sources).some((a) => a.id === p.id)).map((p) => ({ _tag: "Item", value: `attach:${p.id}`, label: `${p.icon ?? "📄"} ${p.title || "Untitled"}` }))

/** The sources with a page attached, or taken off by its `attachKey`. */
export const attached = (sources: AskSources, page: Pick<TreePage, "id" | "title">): AskSources =>
	pagesIn(sources).some((a) => a.id === page.id) || pagesIn(sources).length >= MAX_ATTACHED ? sources : { ...sources, attach: [...sources.attach, { kind: "page", id: page.id, title: page.title || "Untitled" }] }
export const detached = (sources: AskSources, key: string): AskSources => ({ ...sources, attach: sources.attach.filter((a) => attachKey(a) !== key) })

/**
 * The sources with files attached (`data` is base64), or why they can't be: too many, or one too
 * big. A file attached again under the same name replaces the first.
 */
export const attachedFiles = (sources: AskSources, files: ReadonlyArray<Omit<AskFile, "kind">>): AskSources | string => {
	const big = files.find((f) => f.data.length * 0.75 > MAX_FILE_BYTES)
	if (big !== undefined) return `${big.name} is over ${MAX_FILE_BYTES / 1_000_000} MB.`
	const names = new Set(files.map((f) => f.name))
	const kept = sources.attach.filter((a) => a.kind !== "file" || !names.has(a.name))
	if (kept.filter((a) => a.kind === "file").length + files.length > MAX_FILES) return `Attach up to ${MAX_FILES} files.`
	return { ...sources, attach: [...kept, ...files.map((f) => ({ kind: "file" as const, ...f }))] }
}

const readableFile = /\.(?:md|markdown|txt|csv|tsv|json|ya?ml|xml|html?|log)$/iu
/** An attached text file as a page to read: Markdown's blocks, or its lines. Null for pictures and PDFs. */
const fileAsPage = (file: AskFile): Page | null => {
	if (!readableFile.test(file.name) && !file.mime.startsWith("text/")) return null
	let text: string
	try {
		text = new TextDecoder().decode(fromBase64(file.data))
	} catch {
		return null
	}
	let n = 0
	const blocks = fromMarkdown(text.trim(), () => `${n++}`)
	return { id: `file:${file.name}`, title: file.name, icon: "📎", blocks }
}

const WINDOWS: ReadonlyArray<{ readonly value: string; readonly label: string; readonly days: number | null }> = [
	{ value: "any", label: "Any time", days: null },
	{ value: "1", label: "Last day", days: 1 },
	{ value: "7", label: "Last 7 days", days: 7 },
	{ value: "30", label: "Last 30 days", days: 30 },
	{ value: "90", label: "Last 90 days", days: 90 },
]

/** Who and where the sources menu offers. */
export interface SourceChoices {
	/** the connected apps Ask may search */
	readonly apps?: ReadonlyArray<AskApp>
	readonly people: ReadonlyArray<{ readonly id: string; readonly name: string }>
	readonly teamspaces: ReadonlyArray<Pick<Teamspace, "id" | "name" | "icon">>
	/** the scope is everything: a teamspace can narrow it */
	readonly everywhere: boolean
}

/** The sources menu: when edited inline; who created it and which teamspace each in a menu of their own, as those lists grow. */
export const sourceEntries = (sources: AskSources, choices: SourceChoices): ReadonlyArray<MenuEntry> => {
	const author = choices.people.find((p) => p.id === sources.author)?.name ?? "Anyone"
	const teamspace = choices.teamspaces.find((t) => t.id === sources.teamspace)?.name ?? "All"
	const apps = choices.apps ?? []
	return [
		{ _tag: "Checkbox", value: "web", label: "The web", checked: sources.web },
		...apps.map((a): MenuEntry => ({ _tag: "Checkbox", value: `app:${a.id}`, label: a.name, checked: sources.apps === null || sources.apps.includes(a.id) })),
		{ _tag: "Separator" },
		{ _tag: "Radio", group: "since", label: "Edited", value: WINDOWS.find((w) => w.days === sources.sinceDays)?.value ?? "any", options: WINDOWS.map((w) => ({ value: w.value, label: w.label })) },
		{ _tag: "Separator" },
		{ _tag: "Submenu", value: "author", label: `Created by · ${author}`, entries: [
			{ _tag: "Radio", group: "author", value: sources.author ?? "anyone", options: [{ value: "anyone", label: "Anyone" }, ...choices.people.map((p) => ({ value: p.id, label: p.name }))] },
		] },
		...(choices.everywhere && choices.teamspaces.length > 1
			? [{ _tag: "Submenu", value: "teamspace", label: `Teamspace · ${teamspace}`, entries: [
				{ _tag: "Radio", group: "teamspace", value: sources.teamspace ?? "any", options: [
					{ value: "any", label: "All teamspaces" },
					...choices.teamspaces.map((t) => ({ value: t.id, label: `${t.icon} ${t.name}` })),
				] },
			] } as const]
			: []),
	]
}

/** The sources after a pick in their menu. */
export const pickedSource = (sources: AskSources, group: string, value: string): AskSources =>
	group === "since" ? { ...sources, sinceDays: WINDOWS.find((w) => w.value === value)?.days ?? null }
		: group === "author" ? { ...sources, author: value === "anyone" ? null : value }
		: group === "teamspace" ? { ...sources, teamspace: value === "any" ? null : value }
		: sources

/** The sources with the web or a connected app (`app:<id>`) switched on or off; `apps` are every one Ask may use. */
export const toggledSource = (sources: AskSources, value: string, checked: boolean, apps: ReadonlyArray<AskApp>): AskSources => {
	if (value === "web") return { ...sources, web: checked }
	if (!value.startsWith("app:")) return sources
	const id = value.slice(4)
	const on = new Set(sources.apps ?? apps.map((a) => a.id))
	if (checked) on.add(id)
	else on.delete(id)
	// every app on again reads as "every app", so an app connected later is searched too
	return { ...sources, apps: apps.every((a) => on.has(a.id)) ? null : apps.map((a) => a.id).filter((a) => on.has(a)) }
}

/** How far a question reaches, in words: ["Engineering", "last 30 days", "by Ana Ruiz"]; empty when nothing narrows it. */
export const reachOf = (sources: AskSources, teamspaces: ReadonlyArray<Pick<Teamspace, "id" | "name">>): ReadonlyArray<string> => [
	sources.teamspace === null ? null : (teamspaces.find((t) => t.id === sources.teamspace)?.name ?? null),
	sources.sinceDays === null ? null : `last ${sources.sinceDays === 1 ? "day" : `${sources.sinceDays} days`}`,
	sources.author === null ? null : `by ${nameOf(sources.author)}`,
].filter((x): x is string => x !== null)

/** The sources menu's button: "Sources", or "Sources · 2" when two things narrow it. */
export const sourcesLabel = (sources: AskSources) => {
	const n = [sources.sinceDays, sources.author, sources.teamspace].filter((x) => x !== null).length + (sources.web ? 0 : 1) + (sources.apps === null ? 0 : 1)
	return n === 0 ? "Sources" : `Sources · ${n}`
}

/** Questions to start a chat with, before there is one: what the workspace's pages can answer. */
export const askStarters: ReadonlyArray<{ readonly icon: "clock" | "search" | "person"; readonly question: string }> = [
	{ icon: "clock", question: "What changed this week?" },
	{ icon: "search", question: "How many days of paid time off do we get?" },
	{ icon: "search", question: "How do I roll back a deploy?" },
	{ icon: "person", question: "Who owns the expense policy?" },
]

/** A page an answer cites, at the block it read. `n` is the `[n]` marker in the answer. */
export const AskSource = /* @__PURE__ */ Schema.Struct({
	n: Schema.Number,
	page: Schema.String,
	block: Schema.NullOr(Schema.String),
	title: Schema.String,
	icon: Schema.optional(Schema.String),
	path: Schema.String,
	/** the words it used */
	quote: Schema.String,
	/** an attached file, not a page: `page` is its name, and there's nothing to open */
	file: Schema.optional(Schema.Boolean),
	/** a web page or an app's item: opened at this address, not as a page; `path` names the site or app */
	url: Schema.optional(Schema.String),
	/** where an outside source came from: "web", or the app's id */
	from: Schema.optional(Schema.String),
})
export type AskSource = typeof AskSource.Type

/** One question and its answer. */
export const AskTurn = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	question: Schema.String,
	scope: AskScope,
	at: Schema.String,
	/** Markdown, with `[n]` markers naming `sources` */
	answer: Schema.String,
	sources: Schema.Array(AskSource),
	/** how many pages it looked through */
	searched: Schema.Number,
	/** questions to ask next */
	followUps: Schema.Array(Schema.String),
	/** nothing in scope answered it */
	found: Schema.Boolean,
	/** how far the question reached, when its sources narrowed it: "Engineering · last 30 days" */
	reach: Schema.optional(Schema.String),
	/** the pages and files attached to the question, by name */
	attached: Schema.optional(Schema.Array(Schema.String)),
})
export type AskTurn = typeof AskTurn.Type

/** One conversation in the history, as the kit's conversation list shows it. */
export const PastChat = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** its first question */
	title: Schema.String,
	/** its last answer */
	updatedAt: Schema.String,
	/** the open conversation */
	current: Schema.Boolean,
	/** kept at the top of the history */
	pinned: Schema.optional(Schema.Boolean),
})
export type PastChat = typeof PastChat.Type

/**
 * Whether a chat's own address (`/ask/:chat`) is still opening it: no turns yet, nothing being asked,
 * and the chat is one of the past ones (or the list hasn't come). Show a placeholder then, not the
 * empty Ask, which would flash before the chat. `chats` null: the list hasn't come.
 */
export const chatOpening = (chat: string | null, turns: number, asking: boolean, chats: ReadonlyArray<Pick<PastChat, "id">> | null): boolean =>
	chat !== null && turns === 0 && !asking && (chats === null || chats.some((c) => c.id === chat))

/** What the person changed about a conversation: its name, and whether it's pinned. */
export interface ChatLabel {
	readonly title?: string
	readonly pinned?: boolean
}

/** The history as a menu: each conversation to reopen, with when it last changed; then deleting the open one. */
export const historyEntries = (chats: ReadonlyArray<PastChat>, locale = "en-US"): ReadonlyArray<MenuEntry> => {
	const open = chats.find((c) => c.current)
	// pinned ones first, as the list draws them
	const ordered = [...chats.filter((c) => c.pinned === true), ...chats.filter((c) => c.pinned !== true)]
	return [
		...ordered.map((c): MenuEntry => ({
			_tag: "Item",
			value: `open:${c.id}`,
			label: c.title,
			description: [...(c.pinned === true ? ["Pinned"] : []), c.current ? "Open now" : formatTime(c.updatedAt, { locale, timeZone: "UTC" }, { month: "short", day: "numeric" })].join(" · "),
			disabled: c.current,
		})),
		...(open === undefined ? [] : [{ _tag: "Separator" } as const, { _tag: "Item", value: `delete:${open.id}`, label: "Delete this chat", tone: "danger" } as const]),
	]
}

/**
 * Conversations as the history lists them, the newest first; `open` is the one on screen. Each is
 * named by its first question until the person renames it.
 */
export const pastChats = (
	chats: ReadonlyArray<{ readonly id: string; readonly turns: ReadonlyArray<AskTurn> }>,
	open: string,
	labels: Readonly<Record<string, ChatLabel>> = {},
): ReadonlyArray<PastChat> =>
	chats
		.filter((c) => c.turns.length > 0)
		.map((c) => {
			const label = labels[c.id]
			return { id: c.id, title: label?.title ?? c.turns[0]!.question, updatedAt: c.turns.at(-1)!.at, current: c.id === open, ...(label?.pinned === true ? { pinned: true } : {}) }
		})
		.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))

/** What search and answers read: every page with its body, the tree, and each page's facts. */
export interface Corpus {
	readonly pages: ReadonlyArray<Page>
	readonly tree: ReadonlyArray<TreePage>
	readonly info: Readonly<Record<string, PageInfo>>
	readonly teamspaces: ReadonlyArray<Teamspace>
	/** questions people ask of a page, offered as follow-ups */
	readonly questions?: Readonly<Record<string, ReadonlyArray<string>>>
	/** the web and the connected apps' items a question may read, when its sources let it */
	readonly outside?: ReadonlyArray<OutsideDoc>
}

const OUTSIDE = "out:"
/** An outside source as a page to read: its address is its id. */
const outsideAsPage = (doc: OutsideDoc): Page => {
	let n = 0
	return { id: `${OUTSIDE}${doc.url}`, title: doc.title, icon: doc.icon, blocks: fromMarkdown(doc.text.trim(), () => `${n++}`) }
}

// --- words ---------------------------------------------------------------------------------------

const STOP = new Set(("a about after all also am an and any are as at be been before being but by can could did do does doing for from get got had has have " +
	"how i if in into is it its just me might more most much my need no not of on or our out over should so some than that the their them then there these " +
	"they this those to up us was we were what when where which while who whom why will with would you your yours ok okay please tell know find long happen happens").split(" "))

/** A word that carries meaning in a query, as opposed to "how", "the" or "do". */
export const meaningful = (word: string) => word.length > 1 && !STOP.has(word.toLowerCase())

/** A word reduced to its stem, so "policies" finds "policy" and "deploying" finds "deploy". */
const stem = (word: string) => {
	if (word.length <= 4) return word
	if (word.endsWith("ies")) return `${word.slice(0, -3)}y`
	if (word.endsWith("ing") && word.length > 6) return word.slice(0, -3)
	if (word.endsWith("ed") && word.length > 5) return word.slice(0, -2)
	if (word.endsWith("es") && /(?:ch|sh|x|ss)es$/u.test(word)) return word.slice(0, -2)
	if (word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1)
	return word
}

/** Phrases read as one word, so "paid time off" matches "PTO". */
const PHRASES: ReadonlyArray<readonly [RegExp, string]> = [
	[/\bpaid time off\b|\btime off\b|\bdays? off\b/gu, "pto"],
	[/\broll(ing|ed)? back\b/gu, "rollback"],
	[/\bon[- ]call\b/gu, "oncall"],
	[/\bsign[- ]?off\b/gu, "signoff"],
	[/\bpay ?days?\b|\bpay dates?\b/gu, "payday"],
	[/\bfirst (day|week|month|year)s?\b/gu, "first$1"],
	[/\bsev ?([0-9])\b/gu, "sev$1"],
]

/** Words people use for the same thing, so a question needn't match the page's wording. */
const SAME: ReadonlyArray<ReadonlyArray<string>> = [
	["pto", "vacation", "holiday", "leave", "time off"],
	["deploy", "release", "ship", "rollout"],
	["rollback", "revert", "undo"],
	["expense", "reimburse", "reimbursement", "spend"],
	["laptop", "hardware", "equipment", "computer"],
	["incident", "outage", "page", "pager", "sev"],
	["salary", "pay", "compensation", "payroll"],
	["payday", "paid", "paycheck"],
	["customer", "account", "client"],
	["hire", "hiring", "recruit", "interview", "candidate"],
	["onboard", "onboarding", "first week", "new hire"],
	["price", "pricing", "discount", "plan"],
	["remote", "home", "travel", "office"],
]
const sameIndex = new Map(SAME.flatMap((group) => group.map((word) => [stem(word), group.map(stem)] as const)))

/** The stems of a text's meaningful words, in order, repeats kept. */
export const termsOf = (text: string): ReadonlyArray<string> =>
	PHRASES.reduce((t, [phrase, word]) => t.replaceAll(phrase, word), text.toLowerCase().normalize("NFKD").replaceAll(/\p{Mn}/gu, ""))
		.split(/[^a-z0-9]+/u)
		.filter((w) => w.length > 1 && !STOP.has(w)).map(stem)

/** A question's stems, each with the stems that mean the same and how much they count. */
const expand = (terms: ReadonlyArray<string>): ReadonlyMap<string, { readonly of: string; readonly weight: number }> => {
	const out = new Map<string, { readonly of: string; readonly weight: number }>()
	for (const term of terms) out.set(term, { of: term, weight: 1 })
	for (const term of terms) for (const other of sameIndex.get(term) ?? []) if (!out.has(other)) out.set(other, { of: term, weight: 0.6 })
	return out
}

// --- places --------------------------------------------------------------------------------------

/** The teamspace a page sits in: the one whose top page is its topmost parent. */
export const teamspaceOf = (corpus: Pick<Corpus, "tree" | "teamspaces">, page: string): Teamspace | undefined => {
	const top = [...ancestorsOf(corpus.tree, page)].at(-1) ?? page
	return corpus.teamspaces.find((t) => t.page === top)
}

/** A page's parents' titles, outermost first: "Engineering / Runbooks". */
export const pathOf = (tree: ReadonlyArray<TreePage>, page: string, byId: ReadonlyMap<string, TreePage> = new Map(tree.map((p) => [p.id, p]))) =>
	[...ancestorsOf(tree, page, byId)].reverse().map((id) => byId.get(id)?.title || "Untitled").join(" / ")

const TEXT_TYPES = new Set(["paragraph", "bulleted", "numbered", "todo", "toggle", "quote", "callout"])

/** The words a block says, for search and answers. */
const textOf = (block: Block) => plainText(block.content).replaceAll("￼", "").trim()

/** "…the words around the match…", at most about `room` characters. */
export const snippetOf = (text: string, terms: ReadonlyArray<string>, room = 150) => {
	if (text.length <= room) return text
	const lower = text.toLowerCase()
	const at = Math.min(...terms.map((t) => lower.indexOf(t)).filter((i) => i >= 0), Number.POSITIVE_INFINITY)
	if (!Number.isFinite(at) || at < room / 2) return `${text.slice(0, room).replace(/\s+\S*$/u, "")}…`
	const start = text.lastIndexOf(" ", at - room / 3) + 1
	const cut = text.slice(start, start + room).replace(/\s+\S*$/u, "")
	return `…${cut}${start + room < text.length ? "…" : ""}`
}

const kindOf = (info: PageInfo | undefined): SearchType => (info?.kind === "wiki" ? "wiki" : info?.database === true ? "database" : "page")

const DAY = 86_400_000
const within: Record<SearchDate, number> = { week: 7 * DAY, month: 31 * DAY, year: 366 * DAY }

// --- search --------------------------------------------------------------------------------------

/** The pages that match `query` under `filters`, best first (or by date, as `sort` says). */
export const searchWorkspace = (corpus: Corpus, query: string, filters: SearchFilters, now: string): ReadonlyArray<SearchHit> => {
	const terms = [...new Set(termsOf(query))]
	const wanted = expand(terms)
	const nowMs = Date.parse(now)
	const hits: Array<SearchHit & { readonly score: number }> = []
	for (const page of corpus.pages) {
		const info = corpus.info[page.id]
		if (filters.author !== null && info?.author !== filters.author) continue
		if (filters.type !== null && kindOf(info) !== filters.type) continue
		if (filters.teamspace !== null && teamspaceOf(corpus, page.id)?.id !== filters.teamspace) continue
		if (filters.date !== null && (info === undefined || nowMs - Date.parse(info.editedAt) > within[filters.date])) continue
		const titleTerms = new Set(termsOf(page.title))
		let covered = new Set<string>()
		let score = 0
		for (const [term, { of, weight }] of wanted) if (titleTerms.has(term)) { covered.add(of); score += 6 * weight }
		if (query.trim() !== "" && page.title.toLowerCase().includes(query.trim().toLowerCase())) score += 10
		let best: { readonly block: Block; readonly score: number; readonly covered: ReadonlySet<string> } | null = null
		if (!filters.titleOnly) {
			for (const block of page.blocks) {
				if (block.type === "database" || block.type === "divider") continue
				const blockTerms = new Set(termsOf(textOf(block)))
				const here = new Set<string>()
				let s = 0
				for (const [term, { of, weight }] of wanted) if (blockTerms.has(term)) { if (!here.has(of)) s += weight; here.add(of) }
				if (s > 0 && (best === null || s > best.score)) best = { block, score: s, covered: here }
			}
			if (best !== null) {
				covered = new Set([...covered, ...best.covered])
				score += best.score * 2
			}
		}
		if (terms.length > 0 && covered.size < Math.ceil(terms.length / 2)) continue
		if (terms.length === 0 && query.trim() !== "") continue
		const snippetText = best === null ? textOf(page.blocks.find((b) => TEXT_TYPES.has(b.type)) ?? { id: "", type: "paragraph", content: [] }) : textOf(best.block)
		hits.push({
			page: page.id, title: page.title || "Untitled", ...(page.icon === undefined ? {} : { icon: page.icon }),
			path: pathOf(corpus.tree, page.id), snippet: snippetOf(snippetText, terms), block: best?.block.id ?? null,
			editedAt: info?.editedAt ?? "", author: info?.author ?? "", kind: kindOf(info), score: score + covered.size * 3,
		})
	}
	const by: Record<SearchSort, (a: (typeof hits)[number], b: (typeof hits)[number]) => number> = {
		best: (a, b) => b.score - a.score || b.editedAt.localeCompare(a.editedAt),
		edited: (a, b) => b.editedAt.localeCompare(a.editedAt),
		created: (a, b) => (corpus.info[b.page]?.createdAt ?? "").localeCompare(corpus.info[a.page]?.createdAt ?? ""),
	}
	return hits.sort(by[terms.length === 0 ? "edited" : filters.sort]).map(({ score: _, ...hit }) => hit)
}

// --- answers -------------------------------------------------------------------------------------

/** The pages a scope covers, narrowed by the sources: edited lately, by someone, in a teamspace. */
const inScope = (corpus: Corpus, scope: AskScope, sources: AskSources = openSources, at = "") => corpus.pages.filter((page) => {
	const info = corpus.info[page.id]
	if (sources.author !== null && info?.author !== sources.author) return false
	if (sources.sinceDays !== null && (info === undefined || Date.parse(at) - Date.parse(info.editedAt) > sources.sinceDays * DAY)) return false
	if (sources.teamspace !== null && scope.kind === "all" && teamspaceOf(corpus, page.id)?.id !== sources.teamspace) return false
	return scope.kind === "all" || scope.id === null ? true
		: scope.kind === "page" || scope.kind === "database" ? page.id === scope.id || ancestorsOf(corpus.tree, page.id).includes(scope.id)
		: teamspaceOf(corpus, page.id)?.id === scope.id
})

/** What a scope is called in a sentence: "the workspace", "Engineering", "Expense policy". */
export const scopeName = (corpus: Pick<Corpus, "pages" | "teamspaces">, scope: AskScope) =>
	scope.kind === "all" || scope.id === null ? "the workspace"
		: scope.kind === "teamspace" ? (corpus.teamspaces.find((t) => t.id === scope.id)?.name ?? "this teamspace")
		: (corpus.pages.find((p) => p.id === scope.id)?.title || "this page")

interface Sentence {
	readonly page: Page
	readonly block: Block
	readonly text: string
	readonly terms: ReadonlySet<string>
	/** the heading the block sits under */
	readonly heading: ReadonlySet<string>
}

const sentencesOf = (pages: ReadonlyArray<Page>): ReadonlyArray<Sentence> => pages.flatMap((page) => {
	let heading: ReadonlySet<string> = new Set(termsOf(page.title))
	return page.blocks.flatMap((block, index): ReadonlyArray<Sentence> => {
		if (block.type.startsWith("heading")) {
			heading = new Set([...termsOf(page.title), ...termsOf(textOf(block))])
			return []
		}
		if (!TEXT_TYPES.has(block.type)) return []
		// words that are only a link's label say little about what the block means
		const own = new Set(termsOf(block.content.filter((i) => i.mention === undefined).map((i) => i.text).join(" ")))
		// a line that ends in a colon leads into the next block (a command, a list): keep them together
		const next = page.blocks[index + 1]
		const lead = (text: string) => text.endsWith(":") && next !== undefined && textOf(next) !== ""
			? `${text} ${next.type === "code" ? `\`${textOf(next).split("\n")[0]}\`` : textOf(next)}`
			: text
		return textOf(block).split(/(?<=[.!?])\s+(?=[A-Z0-9“"(])/u).filter((s) => s.length > 12)
			.map((text) => ({ page, block, text: lead(text), terms: new Set(termsOf(text).filter((t) => own.has(t))), heading }))
			.filter((s) => s.terms.size >= 1)
	})
})

/** Numbers each cited block once, in the order the answer first uses it. */
const citer = (corpus: Corpus) => {
	const sources: Array<AskSource> = []
	const cite = (page: Page, block: Block | null, quote: string) => {
		const found = sources.find((s) => s.page === page.id && s.block === (block?.id ?? null))
		if (found !== undefined) return found.n
		const n = sources.length + 1
		const outside = page.id.startsWith(OUTSIDE) ? corpus.outside?.find((d) => `${OUTSIDE}${d.url}` === page.id) : undefined
		if (outside !== undefined) {
			sources.push({ n, page: outside.url, block: null, title: outside.title, icon: outside.icon, path: outside.site, quote, url: outside.url, from: outside.from })
			return n
		}
		const file = page.id.startsWith("file:")
		sources.push({ n, page: file ? page.title : page.id, block: file ? null : block?.id ?? null, title: page.title || "Untitled", ...(page.icon === undefined ? {} : { icon: page.icon }), path: file ? "Attached file" : pathOf(corpus.tree, page.id), quote, ...(file ? { file } : {}) })
		return n
	}
	return { sources, cite }
}

const shortDate = (iso: string) => formatTime(Date.parse(iso), { locale: "en" }, { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" })

const followUpsFor = (corpus: Corpus, question: string, pages: ReadonlyArray<string>) => {
	// a suggestion whose words were all in the question asks it again
	const asked = new Set(expand(termsOf(question)).keys())
	const repeats = (q: string) => termsOf(q).every((t) => asked.has(t))
	const out: Array<string> = []
	for (const page of pages) for (const q of corpus.questions?.[page] ?? []) if (!repeats(q) && !out.includes(q)) out.push(q)
	return out.slice(0, 3)
}

/**
 * An answer to `question` from the pages in `scope`: its best sentence first, then up to three more
 * from other blocks, each cited. "Summarize", "what changed" and "who owns" questions read the page,
 * the edit dates and the owners instead.
 */
export const answerQuestion = (corpus: Corpus, input: { readonly id: string; readonly question: string; readonly scope: AskScope; readonly at: string; readonly sources?: AskSources | undefined }): AskTurn => {
	const { question, scope } = input
	const narrow = { ...(input.sources ?? openSources), ...(scope.kind === "all" ? {} : { teamspace: null }) }
	// attached pages and text files are read whatever narrows the rest
	const carried = narrow.attach.flatMap((a) => {
		if (a.kind === "page") return corpus.pages.filter((p) => p.id === a.id)
		const page = fileAsPage(a)
		return page === null ? [] : [page]
	})
	const found = inScope(corpus, scope, narrow, input.at)
	const reach = reachOf(narrow, corpus.teamspaces)
	// the web and the apps answer a question asked of everything, not one narrowed to some pages
	const outside = scope.kind !== "all" || reach.length > 0 ? [] : (corpus.outside ?? [])
		.filter((d) => (d.from === "web" ? narrow.web : narrow.apps === null || narrow.apps.includes(d.from)))
		.map(outsideAsPage)
	const pages = [...carried, ...found.filter((p) => !carried.includes(p)), ...outside]
	const base = {
		id: input.id, question, scope, at: input.at, searched: pages.length,
		...(reach.length === 0 ? {} : { reach: reach.join(" · ") }),
		...(narrow.attach.length === 0 ? {} : { attached: narrow.attach.map(attachName) }),
	}
	const { sources, cite } = citer(corpus)
	const lower = question.toLowerCase()
	const done = (answer: string, cited: ReadonlyArray<string>): AskTurn => ({
		...base, answer, sources, found: true, followUps: followUpsFor(corpus, question, cited),
	})

	// a summary of the page in scope: the first sentence under each heading
	if (/\b(summari[sz]e|summary|tl;?dr|key points)\b/u.test(lower) && (scope.kind === "page" || carried.length > 0)) {
		// the page in scope, or the page attached
		const page = scope.kind === "page" ? corpus.pages.find((p) => p.id === scope.id) : carried[0]
		if (page !== undefined) {
			const points: Array<string> = []
			let heading = ""
			let taken = false
			for (const block of page.blocks) {
				if (block.type.startsWith("heading")) { heading = textOf(block); taken = false; continue }
				if (taken || !TEXT_TYPES.has(block.type)) continue
				const first = textOf(block).split(/(?<=[.!?])\s+/u)[0] ?? ""
				if (first.length < 12) continue
				taken = true
				points.push(`- ${heading === "" ? "" : `**${heading}:** `}${first} [${cite(page, block, first)}]`)
				if (points.length === 5) break
			}
			if (points.length > 0) return done(`Here are the key points of **${page.title || "Untitled"}**:\n\n${points.join("\n")}`, [page.id])
		}
	}

	// what changed lately
	if (/\b(what('?s| has| have)? (changed|new)|recent(ly)? (changes|updates|edits)|this week)\b/u.test(lower)) {
		const recent = pages.filter((p) => corpus.info[p.id] !== undefined)
			.sort((a, b) => corpus.info[b.id]!.editedAt.localeCompare(corpus.info[a.id]!.editedAt)).slice(0, 5)
		if (recent.length > 0) {
			const lines = recent.map((page) => {
				const info = corpus.info[page.id]!
				const lead = page.blocks.find((b) => TEXT_TYPES.has(b.type))
				return `- **${page.title || "Untitled"}**, edited by ${nameOf(info.author)} on ${shortDate(info.editedAt)} [${cite(page, lead ?? null, lead === undefined ? "" : snippetOf(textOf(lead), [], 120))}]`
			})
			return done(`These pages in ${scopeName(corpus, scope)} changed most recently:\n\n${lines.join("\n")}`, recent.map((p) => p.id))
		}
	}

	// who owns a page
	const owns = /\bwho (owns|maintains|is responsible for|runs|wrote)\s+(.+?)\??$/u.exec(lower)
	if (owns !== null) {
		const wanted = termsOf(owns[2]!)
		const page = pages.map((p) => ({ p, n: termsOf(p.title).filter((t) => wanted.includes(t)).length })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n)[0]?.p
		const info = page === undefined ? undefined : corpus.info[page.id]
		if (page !== undefined && info !== undefined) {
			const owner = info.owner ?? info.author
			const n = cite(page, null, "")
			const verified = info.verification === undefined ? "" : info.verification.until === null
				? ` ${nameOf(info.verification.by)} verified it with no end date.`
				: ` It’s verified until ${shortDate(info.verification.until)}.`
			return done(`**${page.title || "Untitled"}** is owned by ${nameOf(owner)} [${n}].${verified}`, [page.id])
		}
	}

	// everything else: the sentences that say the most about the question's words
	const terms = [...new Set(termsOf(question))]
	const wanted = expand(terms)
	const sentences = sentencesOf(pages)
	const df = new Map<string, number>()
	for (const s of sentences) for (const t of s.terms) df.set(t, (df.get(t) ?? 0) + 1)
	const idf = (t: string) => Math.log(1 + sentences.length / (1 + (df.get(t) ?? 0)))
	const average = sentences.reduce((n, s) => n + s.terms.size, 0) / Math.max(1, sentences.length)
	const scored = sentences.map((s) => {
		let score = 0
		const covered = new Set<string>()
		for (const [term, { of, weight }] of wanted) {
			if (s.terms.has(term) && !covered.has(of)) { score += idf(term) * weight; covered.add(of) }
			// the heading a line sits under says what it's about: "First week", then a list
			if (s.heading.has(term)) { score += idf(term) * weight * 0.5; covered.add(of) }
		}
		// a long sentence matches more by chance: weigh it down, as search engines do
		const length = 0.75 + 0.25 * (s.terms.size / Math.max(1, average))
		// the workspace's own words come first; the web and the apps break no ties
		const own = s.page.id.startsWith(OUTSIDE) ? 0.8 : 1
		return { s, covered: covered.size, score: (own * score * (1 + covered.size / Math.max(1, terms.length))) / length }
	}).filter((x) => x.covered > 0).sort((a, b) => b.score - a.score)
	const best = scored[0]
	if (best === undefined || best.score < 1.2 || terms.length === 0) {
		const widen = reach.length === 0 ? "ask across the whole workspace" : "widen the sources"
		// pictures and PDFs go to a real model; the sample reads only text
		const unread = narrow.attach.filter((a) => a.kind === "file" && fileAsPage(a) === null).map(attachName)
		const note = unread.length === 0 ? "" : ` This sample can’t read ${unread.join(", ")}.`
		return { ...base, answer: `I couldn’t find anything about that in ${scopeName(corpus, scope)}. Try other words, or ${widen}.${note}`, sources: [], found: false, followUps: [] }
	}
	const picked: Array<(typeof scored)[number]> = [best]
	for (const x of scored.slice(1)) {
		if (picked.length === 4 || x.score < best.score * 0.55) break
		// a supporting line answers as much of the question as the best one does, or nearly
		if (x.covered < Math.min(best.covered, 2)) continue
		if (picked.some((p) => p.s.block.id === x.s.block.id) || picked.filter((p) => p.s.page.id === x.s.page.id).length >= 2) continue
		picked.push(x)
	}
	const [lead, ...more] = picked.map(({ s }) => `${s.text} [${cite(s.page, s.block, s.text)}]`)
	const answer = more.length === 0 ? lead! : `${lead}\n\n${more.map((line) => `- ${line}`).join("\n")}`
	return done(answer, [...new Set(picked.map((p) => p.s.page.id))])
}
