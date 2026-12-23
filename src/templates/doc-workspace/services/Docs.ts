import { Context, Effect, Layer, Ref } from "effect"
import type { ZipEntry } from "../../../domain/Zip.ts"
import { exportFiles, markdownOfPage } from "../domain/Export.ts"
import type { Item, Property, SavedView, Value } from "../../../domain/Record.ts"
import { csvRecords, csvTable, mergeCsvRecords, parseCsv } from "../../../domain/Csv.ts"
import { isAiProperty } from "../../../domain/AiProperty.ts"
import { type Automation, type FieldSet, runAutomations, setValues } from "../../../domain/Automation.ts"
import { type Block, type Embed, fromMarkdown, insertDatabase, plainText, syncedContents, syncedRuns, withSynced } from "../../../Blocks.ts"
import type { CommentThread, EditorComment } from "../../../domain/Comment.ts"
import { ancestorsOf, movePage, type TreePage } from "../../../domain/PageTree.ts"
import { read, roundTrip, sampleFixture, sampleHuge, SampleLatency, sampleTime, type Unreachable } from "../../shared/sample.ts"
import { draftRowReply, draftWriting } from "../domain/Writer.ts"
import { rowTemplateBlocks } from "../domain/Templates.ts"
import { parseGeneratedRow, rowFromTemplate } from "../../../domain/RowTemplate.ts"
import { applyBlockChange, type ChangeConflict, conflictOf } from "../../../domain/BlockChanges.ts"
import { answerQuestion, type AskApp, type AskScope, type AskSources, type AskTurn, type ChatLabel, type Corpus, type PastChat, pastChats, type SearchFilters, type SearchHit, searchWorkspace } from "../domain/Brain.ts"
import {
	type AccessRequest,
	type Collection,
	type DatabaseDetail,
	aiRefreshed,
	aiWriting,
	aiWritten,
	editedRecords,
	type InboxItem,
	isNotice,
	type Notice,
	noticesOf,
	me,
	type MyRequest,
	people,
	type NewComment,
	type Page,
	type PageStyle,
	type PageAnalytics,
	type PageDetail,
	type PageSuggestion,
	shareEntryFor,
	type PageInfo,
	type PageMove,
	PageNotFound,
	type PagePatch,
	type PageVersion,
	fieldsOf,
	formConfigOf,
	formViewOf,
	type PublicForm,
	type PublicPage,
	publishedRoot,
	schemaOf,
	viewsOf,
	shownView,
	withProperty,
	type Sharing,
	type Teamspace,
	type TeamspaceAccess,
	type TeamspaceRole,
	type TrashEntry,
	type Verification,
	webOf,
	type Workspace,
	type ImportedRows,
} from "../domain/Doc.ts"
import { isEmpty as isEmptyValue } from "../../../domain/RecordQuery.ts"
import { appHosts, linkCard, LinkRefused, previewApp, webAddress } from "../domain/Previews.ts"
import { type AdminChange, type AiSettings, type AppChange, applyAppChange, askApps, type DocSettings, isAdmin, SettingsRefused } from "../domain/Settings.ts"
import { type AgentChange, applyAgentChange, runPageAdded, runSchedules } from "../domain/Agents.ts"
import { applyAdminChange } from "../../../domain/WorkspaceAdmin.ts"
import { notifyDefault, type NotifyChange, type NotifySettings, type WatchLevel } from "../domain/Notify.ts"
import { pageHref, publicHref } from "../routes.ts"
import {
	analyticsSeed,
	anchorsSeed,
	appItemsSeed,
	outsideSeed,
	collectionsSeed,
	commentedPage,
	suggestedPage,
	suggestionsSeed,
	editedSeed,
	favoritesSeed,
	lockedSeed,
	pagesSeed,
	questionsSeed,
	recentSeed,
	requestsSeed,
	settingsSeed,
	sharingSeed,
	teamspacesSeed,
	threadsSeed,
	trashSeed,
	versionsSeed,
} from "./seed.ts"
import { hugeCollections, hugeDatabasePage, hugePage, hugePages } from "./huge.ts"
import { worstCollections, worstPages, worstSharing, worstTeamspaces, worstThreads, worstTrash } from "./worst.ts"
import { sampleClock } from "../../shared/clock.ts"
import { formatTime } from "../../../domain/Time.ts"

// Every read and write the company brain makes goes through this service. Queries and Commands
// capture it; no page or component names it. To use your backend, implement `Docs` (over HTTP, a
// sync engine, a database client) and point `DocsLive` at your Layer. `search` and `ask` stand in
// for a search index and a model: the sample answers from the pages with `answerQuestion`.

/** A sample token, the same for the same id: it looks real and works nowhere. */
const sampleToken = (seed: string) => {
	const letters = "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"
	let n = [...seed].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)
	return `bt_${Array.from({ length: 32 }, () => letters[(n = (n * 1_103_515_245 + 12_345) >>> 0) % letters.length]).join("")}`
}

/** A change to a teamspace's settings or members. */
export interface TeamspaceChange {
	readonly access?: TeamspaceAccess
	readonly pageAccess?: string
	readonly role?: { readonly person: string; readonly role: TeamspaceRole }
	readonly remove?: string
	readonly add?: string
}

/** Which sample the in-memory service starts from; tests provide `Layer.succeed(DocsFixture, "worst")`, or "huge" for the size case. */
export const DocsFixture: Context.Reference<"sample" | "worst" | "huge"> = Context.Reference<"sample" | "worst" | "huge">("doc-workspace/DocsFixture", {
	defaultValue: () => "sample",
})

export class Docs extends Context.Service<Docs, {
	/** the sidebar's tree, the teamspaces and each page's facts */
	readonly workspace: Effect.Effect<Workspace, Unreachable>
	readonly page: (id: string) => Effect.Effect<PageDetail, PageNotFound | Unreachable>
	/** the person opened a page: count the view, and put it first among recent pages */
	readonly viewPage: (id: string) => Effect.Effect<void>
	readonly trash: Effect.Effect<ReadonlyArray<TrashEntry>, Unreachable>
	/** the daily note for `day` (YYYY-MM-DD), made with `title` in `section` the first time; answers its id */
	readonly dailyNote: (note: { readonly day: string; readonly title: string; readonly section: "workspace" | "private" }) => Effect.Effect<string>
	readonly createPage: (place: { readonly parent: string | null; readonly section: "workspace" | "private" }) => Effect.Effect<Page>
	readonly editPage: (id: string, patch: PagePatch) => Effect.Effect<void, PageNotFound>
	/**
	 * makes a private page from a file: Markdown as its text (a first heading is its title), a CSV as
	 * a database of its rows. Answers the page
	 */
	readonly importFile: (name: string, text: string) => Effect.Effect<Page>
	/** a zip's or a folder's files as pages under one page in Private, its folders as pages between; the root page says what it left out */
	readonly importFiles: (name: string, files: ReadonlyArray<{ readonly path: string; readonly text: string }>) => Effect.Effect<Page>
	/** saves what's unsaved as the person leaves: it can't wait for an answer, so a real service sends it with `keepalive` */
	readonly keepPage: (id: string, patch: PagePatch) => Effect.Effect<void>
	readonly movePage: (move: PageMove) => Effect.Effect<void>
	/** puts blocks moved off another page at the end of page `to` */
	readonly moveBlocks: (to: string, blocks: ReadonlyArray<Block>) => Effect.Effect<void, PageNotFound>
	readonly favoritePage: (id: string, favorite: boolean) => Effect.Effect<void>
	readonly duplicatePage: (id: string) => Effect.Effect<Page, PageNotFound>
	/** a page and the pages under it as files: Markdown, with each database as CSV */
	readonly exportPage: (id: string) => Effect.Effect<ReadonlyArray<ZipEntry>, PageNotFound>
	/** a page as one Markdown text, its databases as tables: what a phone shares */
	readonly pageMarkdown: (id: string) => Effect.Effect<{ readonly title: string; readonly markdown: string }, PageNotFound>
	/** moves a page and its subpages to the trash; answers the page to show instead */
	readonly trashPage: (id: string) => Effect.Effect<string | null, PageNotFound>
	readonly restorePage: (id: string) => Effect.Effect<string, PageNotFound>
	readonly deleteForever: (id: string) => Effect.Effect<void>
	/**
	 * makes an empty database for a page's body to show, or with `source`, a linked view of that one
	 * (its views to start with); the page saves its block with its blocks
	 */
	readonly createCollection: (source?: string) => Effect.Effect<Embed>
	/** adds a database block after `block` on the page */
	readonly addDatabase: (page: string, block: string) => Effect.Effect<void, PageNotFound>
	/** a database with the page it sits in, for a screen of its own */
	readonly database: (id: string) => Effect.Effect<DatabaseDetail, PageNotFound | Unreachable>
	/** renames a database, shows another of its views, or saves its views */
	readonly editCollection: (id: string, change: { readonly title?: string | undefined; readonly view?: string | undefined; readonly views?: ReadonlyArray<SavedView> | undefined; readonly automations?: ReadonlyArray<Automation> | undefined }) => Effect.Effect<void>
	/** the row template New starts each record from; null: blank */
	readonly setRowDefault: (collection: string, template: string | null) => Effect.Effect<void>
	/** a new record: blank, with fields a button sets, or from one of the database's row templates (its default when none is named) */
	readonly addRecord: (collection: string, set?: ReadonlyArray<FieldSet>, template?: string) => Effect.Effect<Item>
	/** the model writes one new row from `request`, following a row template when there's one; what didn't fit is said */
	readonly generateRow: (collection: string, request: string, template: string | null) => Effect.Effect<{ readonly item: Item; readonly skipped: ReadonlyArray<string> }, PageNotFound>
	/** a CSV's rows as new records, each column in the field of its name; what was left out, said */
	/**
	 * a CSV's rows into a database: added, or with `update`, rows named like existing ones change
	 * those rows' cells (empty cells leave theirs alone) and the rest are added
	 */
	readonly importRows: (collection: string, csv: string, update: boolean) => Effect.Effect<ImportedRows, PageNotFound>
	readonly editRecord: (collection: string, item: string, key: string, value: Value) => Effect.Effect<void>
	/** starts a row's empty page from one of its database's row templates: its body, and the values the row hasn't got yet */
	readonly applyRowTemplate: (row: string, template: string) => Effect.Effect<void, PageNotFound>
	/**
	 * adds a property, or changes one: an AI property's fill, paused or not; one without `ai` is typed
	 * again. `fill`: the model then writes every record's cell.
	 */
	readonly setProperty: (collection: string, property: Property, fill: boolean) => Effect.Effect<void>
	/** the model writes every record's cell in the AI property `key` */
	readonly fillAi: (collection: string, key: string) => Effect.Effect<void>
	/** a database's form as anyone with its link fills it, never its records */
	readonly publicForm: (collection: string, view: string | null) => Effect.Effect<PublicForm, PageNotFound | Unreachable>
	/** one response to a form: a new record with its answers; refused while the form is closed */
	readonly submitForm: (collection: string, view: string, values: Readonly<Record<string, Value>>) => Effect.Effect<void, PageNotFound>
	/** posts a comment; answers the thread it is on */
	readonly postComment: (comment: NewComment) => Effect.Effect<string>
	readonly editComment: (comment: string, body: string) => Effect.Effect<void>
	readonly deleteComment: (comment: string) => Effect.Effect<void>
	readonly resolveThread: (thread: string, resolved: boolean) => Effect.Effect<void>
	readonly changeSharing: (change: { readonly role?: { readonly id: string; readonly role: string }; readonly remove?: string; readonly general?: string; readonly add?: { readonly ids: ReadonlyArray<string>; readonly role: string } }) => Effect.Effect<void>
	// the brain
	/** pages matching a query under filters, best first */
	readonly search: (query: string, filters: SearchFilters) => Effect.Effect<ReadonlyArray<SearchHit>>
	/** the Ask conversation, oldest first */
	readonly chat: Effect.Effect<ReadonlyArray<AskTurn>>
	/** answers a question from the pages in scope; `again` replaces that turn's answer */
	readonly ask: (question: { readonly question: string; readonly scope: AskScope; readonly sources?: AskSources | undefined; readonly again?: string | undefined }) => Effect.Effect<AskTurn>
	/** an answer for search to show above its results; it isn't kept in the conversation */
	readonly preview: (question: string) => Effect.Effect<AskTurn>
	/** starts a new conversation; the one before stays in the history */
	readonly clearChat: Effect.Effect<void>
	/** the person's conversations, the newest first: the open one, then the past ones */
	readonly chats: Effect.Effect<ReadonlyArray<PastChat>>
	/** reopens a past conversation; the open one moves to the history */
	readonly openChat: (id: string) => Effect.Effect<void>
	/** deletes a conversation; deleting the open one starts a new one */
	readonly deleteChat: (id: string) => Effect.Effect<void>
	/** names a conversation, or pins it to the top of the history */
	readonly labelChat: (id: string, label: ChatLabel) => Effect.Effect<void>
	/**
	 * takes one change of a suggestion into the page, or turns it down; answers the conflict when the
	 * page moved under it since (and leaves it pending), unless `force`
	 */
	readonly decideChange: (input: { readonly page: string; readonly suggestion: string; readonly index: number; readonly how: "accept" | "reject"; readonly force: boolean }) => Effect.Effect<ChangeConflict | null, PageNotFound>
	/** every pending change of a suggestion, one way; changes that conflict stay pending */
	readonly settleSuggestion: (input: { readonly page: string; readonly suggestion: string; readonly how: "accept" | "reject" }) => Effect.Effect<void, PageNotFound>
	/** Ask AI on a page: the answer to a quick action (or a typed prompt) over the picked text, as Markdown */
	readonly write: (input: { readonly action: string | null; readonly prompt: string; readonly text: string; readonly page: string; readonly title: string }) => Effect.Effect<string>
	// trust
	/** verifies a page until a time (null: with no end), or removes its verification (`until` undefined) */
	readonly verifyPage: (id: string, until: string | null | undefined) => Effect.Effect<void, PageNotFound>
	readonly setOwner: (id: string, owner: string) => Effect.Effect<void, PageNotFound>
	/** a wiki page lists the pages under it with their owners and verification */
	readonly setWiki: (id: string, wiki: boolean) => Effect.Effect<void, PageNotFound>
	/** the page's typeface, text size and width */
	readonly setPageStyle: (id: string, style: PageStyle) => Effect.Effect<void, PageNotFound>
	/** pages of yours whose verification runs out, and mentions of you */
	readonly inbox: Effect.Effect<ReadonlyArray<InboxItem>, Unreachable>
	/** marks notices in the inbox read, or unread again */
	readonly readNotices: (ids: ReadonlyArray<string>, read: boolean) => Effect.Effect<void, Unreachable>
	// history and reach
	/** a page's saved versions, newest first */
	readonly versions: (id: string) => Effect.Effect<ReadonlyArray<PageVersion>, PageNotFound | Unreachable>
	readonly restoreVersion: (id: string, version: string) => Effect.Effect<void, PageNotFound>
	readonly analytics: (id: string) => Effect.Effect<PageAnalytics, PageNotFound | Unreachable>
	// teamspaces
	readonly editTeamspace: (id: string, change: TeamspaceChange) => Effect.Effect<void>
	/** asks a closed teamspace's owners to let the person in */
	readonly askToJoin: (id: string) => Effect.Effect<void>
	// the web
	/** puts a page and the pages under it on the web, changes whether search engines may list it, or takes it off */
	readonly publishPage: (id: string, change: { readonly published: boolean; readonly indexing: boolean }) => Effect.Effect<void, PageNotFound>
	/** a published page, or one under it (`page`), as anyone with the link reads it */
	readonly publicPage: (link: string, page: string | null) => Effect.Effect<PublicPage, PageNotFound | Unreachable>
	// access
	/** where the person's own request for a page they can't open stands */
	readonly myRequest: (page: string) => Effect.Effect<MyRequest, Unreachable>
	/** asks whoever has full access on a page to let the person in at `role` */
	readonly requestAccess: (page: string, role: string, note: string) => Effect.Effect<void>
	/** lets someone in at `role`, or declines (`role` null) */
	readonly answerRequest: (request: string, role: string | null) => Effect.Effect<void>
	// notifications
	/** how loudly the person hears about the workspace and its pages, and where */
	readonly notify: Effect.Effect<NotifySettings, Unreachable>
	readonly setNotify: (change: NotifyChange) => Effect.Effect<void>
	// settings
	/** who's here and who's invited, how the workspace looks, and what its AI may do */
	readonly settings: Effect.Effect<DocSettings, Unreachable>
	/** the connected apps Ask may search for you, for its sources menu */
	readonly askApps: Effect.Effect<ReadonlyArray<AskApp>, Unreachable>
	/** a change to people or the look; a refusal says why */
	readonly changeSettings: (change: AdminChange) => Effect.Effect<void, SettingsRefused>
	/** connects an app, disconnects it, shares it, or says what Brain AI may use it for; a refusal says why */
	readonly changeApp: (change: AppChange) => Effect.Effect<void, SettingsRefused>
	/** a token for an outside AI tool, named by what uses it: the whole token, shown once */
	readonly createToken: (label: string) => Effect.Effect<string, SettingsRefused>
	/** anything using the token stops at once */
	readonly revokeToken: (id: string) => Effect.Effect<void>
	/** a link as a card: what a connected app says it is, or a bookmark of the address */
	readonly previewLink: (link: string) => Effect.Effect<Embed, LinkRefused>
	/** the AI's model, how it edits, and its instructions; only owners and admins set the workspace's part */
	readonly setAi: (ai: AiSettings) => Effect.Effect<void, SettingsRefused>
	/** sets up, shares, pauses, deletes or runs a custom agent, or answers its run: the new agent's or run's id; a refusal says why */
	readonly changeAgent: (change: AgentChange) => Effect.Effect<string, SettingsRefused>
}>()("doc-workspace/Docs") {
	/**
	 * An in-memory workspace with sample pages, and a short delay on every call. `DocsFixture`, or in
	 * development `?fixture=worst` in the page's URL, starts from the stress case instead.
	 */
	static readonly sample = Layer.effect(Docs, Effect.gen(function* () {
		interface State {
			readonly pages: ReadonlyArray<Page>
			readonly favorites: ReadonlyArray<string>
			readonly trash: ReadonlyArray<TrashEntry>
			readonly collections: Readonly<Record<string, Collection>>
			readonly threads: ReadonlyArray<{ readonly page: string; readonly thread: CommentThread }>
			readonly anchors: ReadonlyArray<{ readonly page: string; readonly comment: EditorComment }>
			readonly sharing: Sharing
			readonly edited: Readonly<Record<string, string>>
			/** daily notes by day */
			readonly daily: Readonly<Record<string, string>>
			readonly teamspaces: ReadonlyArray<Teamspace>
			readonly recent: ReadonlyArray<string>
			readonly chat: ReadonlyArray<AskTurn>
			/** the open conversation's id */
			readonly chatId: string
			/** past conversations, newest first */
			readonly past: ReadonlyArray<{ readonly id: string; readonly turns: ReadonlyArray<AskTurn> }>
			/** conversations the person renamed or pinned, by id */
			readonly chatLabels: Readonly<Record<string, ChatLabel>>
			/** saved versions by page, newest first; a page missing here has its sample versions */
			readonly versions: Readonly<Record<string, ReadonlyArray<PageVersion>>>
			/** views the person made since the service started, by page */
			readonly views: Readonly<Record<string, number>>
			/** pages that exist but the person can't open */
			readonly locked: ReadonlyArray<Page>
			/** others' requests for access, waiting on the person */
			readonly requests: ReadonlyArray<AccessRequest>
			/** what notify automations told people, newest last */
			readonly notices: ReadonlyArray<Notice>
			/** the inbox's notices the person has read, by id */
			readonly read: ReadonlyArray<string>
			/** the person's own requests, by page */
			readonly mine: Readonly<Record<string, MyRequest>>
			readonly asked: ReadonlyArray<string>
			readonly notify: Omit<NotifySettings, "pages"> & { readonly pages: ReadonlyArray<{ readonly page: string; readonly level: WatchLevel }> }
			/** edits agents suggested, by page */
			readonly suggestions: ReadonlyArray<{ readonly page: string; readonly suggestion: PageSuggestion }>
			readonly settings: DocSettings
			readonly next: number
		}
		const time = yield* sampleTime
		const fixture = yield* Effect.service(DocsFixture)
		const worst = sampleFixture() === "worst" || fixture === "worst"
		const huge = !worst && (sampleHuge() || fixture === "huge")
		const started = new Date(yield* sampleClock).toISOString()
		const seeded = worst ? worstPages(time) : huge ? hugePages(time) : pagesSeed(time)
		const state = yield* Ref.make<State>({
			pages: seeded,
			suggestions: suggestionsSeed(seeded, started).map((suggestion) => ({ page: suggestedPage, suggestion })),
			favorites: worst ? [...favoritesSeed, "p-deep-12", "p-w-links"] : huge ? [hugePage, hugeDatabasePage, ...favoritesSeed] : favoritesSeed,
			trash: worst ? worstTrash(time) : trashSeed(time),
			collections: worst ? worstCollections(time) : huge ? hugeCollections(time) : collectionsSeed(time),
			threads: (worst ? worstThreads(time) : threadsSeed(time)).map((thread) => ({ page: commentedPage, thread })),
			anchors: anchorsSeed.map((comment) => ({ page: commentedPage, comment })),
			sharing: worst ? worstSharing : sharingSeed,
			edited: editedSeed(time),
			daily: {},
			teamspaces: worst ? worstTeamspaces : teamspacesSeed,
			recent: recentSeed,
			chat: [],
			chatId: "chat-0",
			past: [],
			chatLabels: { "chat-expenses": { pinned: true } },
			versions: {},
			views: {},
			locked: lockedSeed(time),
			requests: requestsSeed(time),
			notices: [],
			read: [],
			mine: {},
			asked: [],
			notify: { workspace: "mentions", pages: [{ page: "p-oncall", level: "all" }, { page: "p-allhands", level: "off" }], value: notifyDefault, cadence: {}, digestHour: 8 },
			settings: settingsSeed,
			next: 1,
		})
		const now = Effect.map(sampleClock, (ms) => new Date(ms).toISOString())
		const id = (prefix: string) => Ref.modify(state, (s) => [`${prefix}-${s.next}`, { ...s, next: s.next + 1 }] as const)
		/** a row's page before anything is written on it: its title, under the page holding its database */
		const rowPage = (s: State, id: string): Page | undefined => {
			for (const [collection, c] of Object.entries(s.collections)) {
				if (c.source !== undefined) continue
				const item = c.items.find((i) => i.id === id)
				if (item === undefined) continue
				const host = s.pages.find((p) => p.row === undefined && p.blocks.some((b) => b.type === "database" && b.embed !== undefined && (s.collections[b.embed.id]?.source?.id ?? b.embed.id) === collection))
				return { id, title: item.title, blocks: [], row: collection, ...(host === undefined ? {} : { parent: host.id }) }
			}
			return undefined
		}
		const find = (s: State, page: string) => {
			const found = s.pages.find((p) => p.id === page) ?? rowPage(s, page)
			return found === undefined ? Effect.fail(new PageNotFound({ id: page })) : Effect.succeed(found)
		}
		/** a row's page reads its title and properties from the row as it is now */
		const withRow = (s: State, page: Page): Page => {
			const item = page.row === undefined ? undefined : s.collections[page.row]?.items.find((i) => i.id === page.id)
			return item === undefined ? page : { ...page, title: item.title, record: item }
		}
		const decide = (page: string, suggestion: string, indexes: ReadonlyArray<number>, how: "accept" | "reject") =>
			Ref.update(state, (s) => ({
				...s,
				suggestions: s.suggestions.map((x) => x.page !== page || x.suggestion.id !== suggestion ? x : {
					...x,
					suggestion: { ...x.suggestion, changes: x.suggestion.changes.map((c) => (indexes.includes(c.change.index) ? { ...c, decision: how === "accept" ? "accepted" as const : "rejected" as const } : c)) },
				}),
			}))
		const editedOf = (s: State, page: string) => s.edited[page] ?? started
		const versionsOf = (s: State, page: Page) => s.versions[page.id] ?? versionsSeed(page, editedOf(s, page.id))
		const edit = Effect.fnUntraced(function* (page: string, change: (page: Page) => Page) {
			const at = yield* now
			const s = yield* Ref.get(state)
			const found = yield* find(s, page)
			// a row's page is kept once something is written on it
			const all = s.pages.some((p) => p.id === page) ? s.pages : [...s.pages, found]
			const changed = all.map((p) => (p.id === page ? change(p) : p))
			// a synced block the page holds is written to every other page that holds it
			const contents = syncedContents(changed.find((p) => p.id === page)!.blocks)
			const pages = Object.keys(contents).length === 0 ? changed : changed.map((p) => (p.id === page ? p : withSyncedPage(p, contents)))
			// a row's title is the row's
			const row = found.row === undefined ? undefined : s.collections[found.row]
			const title = changed.find((p) => p.id === page)!.title
			const collections = row === undefined || found.row === undefined ? s.collections : { ...s.collections, [found.row]: { ...row, items: row.items.map((i) => (i.id === page ? { ...i, title } : i)) } }
			yield* Ref.set(state, { ...s, pages, collections, edited: { ...s.edited, [page]: at, ...Object.fromEntries(pages.filter((p, i) => p !== changed[i]).map((p) => [p.id, at])) } })
		})
		/** keeps a version of the page as it is now: one per person per ten minutes of editing */
		const snapshot = Effect.fnUntraced(function* (page: string, note?: string) {
			const at = yield* now
			const s = yield* Ref.get(state)
			const found = s.pages.find((p) => p.id === page)
			if (found === undefined) return
			const [last, ...rest] = versionsOf(s, found)
			const fresh = last !== undefined && note === undefined && last.note === undefined && last.author === me.id && Date.parse(at) - Date.parse(last.at) < 10 * 60_000
			const version: PageVersion = { id: `${page}:saved-${s.next}`, at, author: me.id, title: found.title, blocks: found.blocks, ...(note === undefined ? {} : { note }) }
			yield* Ref.set(state, { ...s, next: s.next + 1, versions: { ...s.versions, [page]: fresh ? [version, ...rest] : [version, ...(last === undefined ? [] : [last]), ...rest] } })
		})
		const patched = (patch: PagePatch) => (p: Page): Page => {
			const { icon: _icon, cover: _cover, ...rest } = p
			const icon = patch.icon === undefined ? p.icon : patch.icon
			const cover = patch.cover === undefined ? p.cover : patch.cover
			return {
				...rest,
				...(patch.title === undefined ? {} : { title: patch.title }),
				...(patch.blocks === undefined ? {} : { blocks: patch.blocks }),
				...(patch.board === undefined ? {} : { board: patch.board }),
				...(icon == null ? {} : { icon }),
				...(cover == null ? {} : { cover }),
			}
		}
		const summary = ({ id, title, icon, parent, section }: Page): TreePage => ({
			id, title, href: pageHref(id),
			...(icon === undefined ? {} : { icon }),
			...(parent === undefined ? {} : { parent }),
			...(section === undefined ? {} : { section }),
		})
		const infoOf = (s: State, p: Page): PageInfo => ({
			author: p.author ?? me.id,
			createdAt: p.createdAt ?? editedOf(s, p.id),
			editedAt: editedOf(s, p.id),
			database: p.blocks.some((b) => b.type === "database"),
			...(p.kind === undefined ? {} : { kind: p.kind }),
			...(p.owner === undefined ? {} : { owner: p.owner }),
			...(p.verification === undefined ? {} : { verification: p.verification }),
		})
		/** the open conversation moves to the history, unless nothing was asked in it */
		const shelved = (s: State) => ({ past: s.chat.length === 0 ? s.past : [{ id: s.chatId, turns: s.chat }, ...s.past] })
		const corpusOf = (s: State): Corpus => ({
			pages: s.pages, tree: s.pages.map(summary), teamspaces: s.teamspaces, questions: questionsSeed,
			// the web, and the items of the apps Ask may use for you
			outside: outsideSeed.filter((d) => d.from === "web" || askApps(s.settings.apps, me.id).some((a) => a.id === d.from)),
			info: Object.fromEntries(s.pages.map((p) => [p.id, infoOf(s, p)])),
		})
		// two earlier conversations, so the history has something to reopen
		const daysAgo = (n: number, minutes = 0) => new Date(Date.parse(started) - n * 86_400_000 + minutes * 60_000).toISOString()
		yield* Ref.update(state, (s) => ({ ...s, past: [
			{ id: "chat-expenses", turns: [
				answerQuestion(corpusOf(s), { id: "turn-expenses-1", question: "How do I file an expense?", scope: { kind: "all", id: null }, at: daysAgo(1) }),
				answerQuestion(corpusOf(s), { id: "turn-expenses-2", question: "What's the limit for meals?", scope: { kind: "all", id: null }, at: daysAgo(1, 2) }),
			] },
			{ id: "chat-oncall", turns: [answerQuestion(corpusOf(s), { id: "turn-oncall-1", question: "Who is on call this week?", scope: { kind: "all", id: null }, at: daysAgo(9) })] },
		] }))
		/** the state with the runs schedules came to owe since it was last read */
		const catchUp = Effect.gen(function* () {
			const at = yield* now
			const fresh = yield* id("run")
			let n = 0
			return yield* Ref.updateAndGet(state, (s) => {
				const agents = runSchedules(s.settings, at, { fresh: () => `${fresh}-${++n}`, titleOf: (page) => s.pages.find((p) => p.id === page)?.title ?? "" })
				return agents === s.settings ? s : { ...s, settings: { ...s.settings, agents: agents.agents, runs: agents.runs } }
			})
		})
		const importable = /\.(?:md|markdown|txt|csv|tsv)$/iu
		/** a Markdown, text or CSV file as a page: Markdown's first heading titles it; a CSV is a database of its rows */
		const importOne = Effect.fnUntraced(function* (name: string, text: string, place: { readonly section: "private" } | { readonly parent: string }) {
			const at = yield* now
			const pageId = yield* id("page")
			const base = name.replace(/\.[^.]*$/u, "").trim() || "Imported"
			let n = 0
			const blockId = () => `${pageId}-${++n}`
			if (/\.(?:csv|tsv)$/iu.test(name)) {
				const collection = yield* id("db")
				const table = csvTable(parseCsv(text), (row) => `${collection}-r${row}`)
				const made: Collection = { title: base, items: table.items, view: "all", table: { title: table.title, fields: table.fields } }
				const page: Page = { id: pageId, title: base, icon: "📊", blocks: [{ id: blockId(), type: "database", content: [], embed: { kind: "database", id: collection, title: base } }], author: me.id, createdAt: at, ...place }
				yield* Ref.update(state, (s) => ({ ...s, pages: [...s.pages, page], collections: { ...s.collections, [collection]: made }, edited: { ...s.edited, [page.id]: at } }))
				return page
			}
			const blocks = fromMarkdown(text.trim(), blockId)
			const heading = blocks[0]?.type === "heading1" ? plainText(blocks[0].content).trim() : ""
			const page: Page = { id: pageId, title: heading || base, blocks: heading === "" ? blocks : blocks.slice(1), author: me.id, createdAt: at, ...place }
			yield* Ref.update(state, (s) => ({ ...s, pages: [...s.pages, page], edited: { ...s.edited, [page.id]: at } }))
			return page
		})
		const descendants = (pages: ReadonlyArray<Page>, page: string) => pages.filter((p) => ancestorsOf(pages, p.id).includes(page))
		const editThreads = (change: (thread: CommentThread) => CommentThread) =>
			Ref.update(state, (s) => ({ ...s, threads: s.threads.map((t) => ({ ...t, thread: change(t.thread) })) }))
		const editMeta = Effect.fnUntraced(function* (page: string, change: (page: Page) => Page) {
			const s = yield* Ref.get(state)
			yield* find(s, page)
			yield* Ref.set(state, { ...s, pages: s.pages.map((p) => (p.id === page ? change(p) : p)) })
		})

		// a linked view shows its source's records and fields; a missing source leaves it empty
		const resolved = (s: State, id: string): Collection | undefined => {
			const c = s.collections[id]
			if (c?.source === undefined) return c
			const from = s.collections[c.source.id]
			return from === undefined ? { ...c, items: [] } : { ...c, schema: from.schema ?? "tasks", ...(from.table === undefined ? {} : { table: from.table }), ...(from.automations === undefined ? {} : { automations: from.automations }), ...(from.added === undefined ? {} : { added: from.added }), items: from.items, source: { id: c.source.id, title: from.title } }
		}
		const shown = (s: State, ids: ReadonlyArray<string>) =>
			Object.fromEntries(ids.flatMap((c) => { const r = resolved(s, c); return r === undefined ? [] : [[c, r]] }))
		/** where a collection's records live: its source's, for a linked view */
		const home = (s: State, id: string) => s.collections[id]?.source?.id ?? id

		const withSyncedPage = (p: Page, contents: Readonly<Record<string, ReadonlyArray<Block>>>): Page => {
			const blocks = withSynced(p.blocks, contents)
			// unchanged stays the same page, so its edited time doesn't move
			return JSON.stringify(blocks) === JSON.stringify(p.blocks) ? p : { ...p, blocks }
		}

		/** the model writes every record's cell in the AI property `key`; the cells say so meanwhile */
		const fillAi = Effect.fnUntraced(function* (to: string, key: string) {
			const collection = home(yield* Ref.get(state), to)
			const update = (change: (c: Collection) => Collection) => Ref.update(state, (s) => {
				const found = s.collections[collection]
				return found === undefined ? s : { ...s, collections: { ...s.collections, [collection]: change(found) } }
			})
			yield* update((c) => ({ ...c, items: aiWriting(c.items, key) }))
			// a model takes a moment to read and write
			if ((yield* Effect.service(SampleLatency)) > 0) yield* Effect.sleep("1200 millis")
			yield* update((c) => ({ ...c, items: aiWritten(c.items, fieldsOf(c), key) }))
		})

		return Docs.of({
			workspace: read(Effect.map(Ref.get(state), (s) => ({
				pages: s.pages.filter((p) => p.row === undefined).map(summary),
				favorites: s.favorites,
				trashed: s.trash.length,
				teamspaces: s.teamspaces,
				info: Object.fromEntries(s.pages.map((p) => [p.id, infoOf(s, p)])),
				recent: s.recent.filter((id) => s.pages.some((p) => p.id === id && p.row === undefined)),
				asked: s.asked,
				databases: Object.entries(s.collections).flatMap(([id, c]) => (c.source === undefined ? [{ id, title: c.title }] : [])),
				linkedViews: Object.entries(s.collections).flatMap(([id, c]) => (c.source === undefined ? [] : [{ id, title: c.title }])),
				synced: s.pages.flatMap((p) => syncedRuns(p.blocks).map((r) => ({ id: r.id, page: p.id, blocks: p.blocks.slice(r.start, r.end) })))
					.filter((r, i, all) => all.findIndex((o) => o.id === r.id) === i),
			}))),
			page: (page) => read(Effect.gen(function* () {
				const s = yield* Ref.get(state)
				const found = withRow(s, yield* find(s, page))
				// a row's page brings its database, for its properties
				const ids = [...found.blocks.flatMap((b) => (b.type === "database" && b.embed !== undefined ? [b.embed.id] : [])), ...(found.row === undefined ? [] : [found.row])]
				return {
					page: found,
					collections: shown(s, ids),
					threads: s.threads.filter((t) => t.page === page).map((t) => t.thread),
					anchors: s.anchors.filter((a) => a.page === page).map((a) => a.comment),
					sharing: s.sharing,
					web: webOf(s.pages, page),
					editedAt: editedOf(s, page),
					// a pending change says when the page moved under it since
					suggestions: s.suggestions.filter((x) => x.page === page).map(({ suggestion }) => ({
						...suggestion,
						changes: suggestion.changes.map((c) => ({ ...c, conflict: c.decision === "pending" ? conflictOf(found.blocks, c.change) : null })),
					})).filter((x) => x.changes.some((c) => c.decision === "pending")),
					linkedFrom: s.pages.flatMap((p) => {
						if (p.id === page) return []
						const linking = p.blocks.find((b) => linksTo(b, page))
						if (linking === undefined) return []
						return [{ id: p.id, title: p.title, ...(p.icon === undefined ? {} : { icon: p.icon }), excerpt: plainText(linking.content), block: linking.id }]
					}),
				}
			})),
			viewPage: (page) => Ref.update(state, (s) => ({
				...s, recent: [page, ...s.recent.filter((r) => r !== page)].slice(0, 12), views: { ...s.views, [page]: (s.views[page] ?? 0) + 1 },
			})),
			trash: read(Effect.map(Ref.get(state), (s) => s.trash)),
			dailyNote: ({ day, title, section }) => roundTrip(Effect.gen(function* () {
				const s = yield* Ref.get(state)
				const known = s.daily[day]
				if (known !== undefined && s.pages.some((p) => p.id === known)) return known
				const at = yield* now
				const page: Page = { id: `daily-${day}`, title, icon: "🗓️", section, blocks: [], author: me.id, createdAt: at }
				yield* Ref.update(state, (s) => ({
					...s, pages: [...s.pages.filter((p) => p.id !== page.id), page], daily: { ...s.daily, [day]: page.id }, edited: { ...s.edited, [page.id]: at },
				}))
				return page.id
			})),
			createPage: ({ parent, section }) => roundTrip(Effect.gen(function* () {
				const at = yield* now
				const page: Page = { id: yield* id("page"), title: "", blocks: [], author: me.id, createdAt: at, ...(parent === null ? { section } : { parent }) }
				const fresh = yield* id("run")
				let n = 0
				yield* Ref.update(state, (s) => {
					const pages = [...s.pages, page]
					// agents watching a page above it run on it
					const agents = runPageAdded(s.settings, { id: page.id, title: page.title, above: ancestorsOf(pages, page.id) }, { fresh: () => `${fresh}-${++n}`, at })
					return { ...s, pages, edited: { ...s.edited, [page.id]: at }, settings: { ...s.settings, agents: agents.agents, runs: agents.runs } }
				})
				return page
			})),
			importFile: (name, text) => roundTrip(importOne(name, text, { section: "private" })),
			importFiles: (name, files) => roundTrip(Effect.gen(function* () {
				const at = yield* now
				// a zip of one folder: the page it lands under stands for that folder
				const tops = new Set(files.map((f) => (f.path.includes("/") ? f.path.split("/")[0] : "")))
				const top = tops.size === 1 ? [...tops][0]! : ""
				const inside = top === "" ? files : files.map((f) => ({ ...f, path: f.path.slice(top.length + 1) }))
				const readable = inside.filter((f) => importable.test(f.path)).sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
				const left = inside.filter((f) => !importable.test(f.path)).map((f) => f.path.split("/").at(-1) ?? f.path)
				const rootId = yield* id("page")
				const note = `${/\.zip$/iu.test(name) ? `Imported from ${name}.` : `Imported ${files.length === 1 ? "1 file" : `${files.length} files`}.`}${left.length === 0 ? "" : ` Left out ${left.length === 1 ? "1 file" : `${left.length} files`} it can’t read: ${left.slice(0, 5).join(", ")}${left.length > 5 ? "…" : ""}.`}`
				const root: Page = { id: rootId, title: name.replace(/\.zip$/iu, "").trim() || "Imported", icon: "🗂️", blocks: [{ id: `${rootId}-1`, type: "paragraph", content: [{ text: note }] }], author: me.id, createdAt: at, section: "private" }
				yield* Ref.update(state, (s) => ({ ...s, pages: [...s.pages, root], edited: { ...s.edited, [root.id]: at } }))
				// a folder becomes a page; "Plan.md" beside a "Plan/" folder is that folder's page, as an export writes them
				const pageAt = new Map<string, string>([["", rootId]])
				const folder = (path: string): Effect.Effect<string> => Effect.gen(function* () {
					const found = pageAt.get(path)
					if (found !== undefined) return found
					const cut = path.lastIndexOf("/")
					const parent = yield* folder(cut < 0 ? "" : path.slice(0, cut))
					const made = yield* id("page")
					const page: Page = { id: made, title: path.slice(cut + 1), blocks: [], author: me.id, createdAt: at, parent }
					yield* Ref.update(state, (s) => ({ ...s, pages: [...s.pages, page], edited: { ...s.edited, [made]: at } }))
					pageAt.set(path, made)
					return made
				})
				for (const file of readable) {
					const cut = file.path.lastIndexOf("/")
					const parent = yield* folder(cut < 0 ? "" : file.path.slice(0, cut))
					const page = yield* importOne(file.path.slice(cut + 1), file.text, { parent })
					pageAt.set(file.path.replace(/\.[^./]*$/u, ""), page.id)
				}
				return root
			})),
			editPage: (page, patch) => roundTrip(Effect.andThen(edit(page, patched(patch)), patch.blocks === undefined && patch.title === undefined ? Effect.void : snapshot(page))),
			// no round trip: the page that sends it may be gone before an answer would come
			keepPage: (page, patch) => Effect.ignore(Effect.andThen(edit(page, patched(patch)), snapshot(page))),
			moveBlocks: (to, blocks) => roundTrip(Effect.andThen(edit(to, (p) => ({ ...p, blocks: [...p.blocks, ...blocks] })), snapshot(to))),
			movePage: (move) => roundTrip(Ref.update(state, (s) => ({ ...s, pages: movePage(s.pages, move) as ReadonlyArray<Page> }))),
			favoritePage: (page, favorite) => roundTrip(Ref.update(state, (s) => ({
				...s, favorites: favorite ? [...s.favorites.filter((f) => f !== page), page] : s.favorites.filter((f) => f !== page),
			}))),
			exportPage: (page) => roundTrip(Effect.gen(function* () {
				const s = yield* Ref.get(state)
				yield* find(s, page)
				return exportFiles(s.pages, s.collections, page)
			})),
			pageMarkdown: (page) => roundTrip(Effect.gen(function* () {
				const s = yield* Ref.get(state)
				const found = yield* find(s, page)
				return { title: found.title || "Untitled", markdown: markdownOfPage(s.pages, s.collections, page) ?? "" }
			})),
			duplicatePage: (page) => roundTrip(Effect.gen(function* () {
				const source = yield* find(yield* Ref.get(state), page)
				const { verification: _, ...rest } = source
				const copy: Page = { ...rest, id: yield* id("page"), title: `${source.title || "Untitled"} (copy)`, author: me.id, createdAt: yield* now }
				yield* Ref.update(state, (s) => {
					const at = s.pages.findIndex((p) => p.id === page) + 1
					return { ...s, pages: [...s.pages.slice(0, at), copy, ...s.pages.slice(at)] }
				})
				return copy
			})),
			trashPage: (page) => roundTrip(Effect.gen(function* () {
				const at = yield* now
				const s = yield* Ref.get(state)
				const found = yield* find(s, page)
				const children = descendants(s.pages, page)
				const gone = new Set([page, ...children.map((c) => c.id)])
				const rest = s.pages.filter((p) => !gone.has(p.id))
				yield* Ref.set(state, {
					...s, pages: rest, favorites: s.favorites.filter((f) => !gone.has(f)), trash: [{ page: found, children, deletedAt: at }, ...s.trash],
				})
				return found.parent ?? rest[0]?.id ?? null
			})),
			restorePage: (page) => roundTrip(Effect.gen(function* () {
				const s = yield* Ref.get(state)
				const entry = s.trash.find((t) => t.page.id === page)
				if (entry === undefined) return yield* new PageNotFound({ id: page })
				// back where it was, or at the top of its section when its parent is gone too
				const parent = entry.page.parent
				const restored: Page = parent != null && !s.pages.some((p) => p.id === parent) ? { ...entry.page, parent: null, section: "workspace" } : entry.page
				yield* Ref.set(state, { ...s, pages: [...s.pages, restored, ...entry.children], trash: s.trash.filter((t) => t !== entry) })
				return restored.id
			})),
			deleteForever: (page) => roundTrip(Ref.update(state, (s) => ({ ...s, trash: s.trash.filter((t) => t.page.id !== page) }))),
			createCollection: (source) => roundTrip(Effect.gen(function* () {
				const collection = yield* id("db")
				const s0 = yield* Ref.get(state)
				const origin = source === undefined ? undefined : home(s0, source)
				const from = origin === undefined ? undefined : s0.collections[origin]
				const made: Collection = origin === undefined || from === undefined
					? { title: "Untitled database", schema: "tasks", items: [], view: "all" }
					: { title: from.title, schema: from.schema ?? "tasks", ...(from.table === undefined ? {} : { table: from.table }), items: [], view: shownView(from).id, views: viewsOf(from), source: { id: origin, title: "" } }
				yield* Ref.update(state, (s) => ({ ...s, collections: { ...s.collections, [collection]: made } }))
				return { kind: "database", id: collection, title: made.title } satisfies Embed
			})),
			addDatabase: (page, block) => roundTrip(Effect.gen(function* () {
				const collection = yield* id("db")
				const embed: Embed = { kind: "database", id: collection, title: "Untitled database" }
				let n = 0
				yield* edit(page, (p) => ({ ...p, blocks: insertDatabase(p.blocks, block, embed, () => `${collection}-b${n++}`).blocks }))
				yield* Ref.update(state, (s) => ({ ...s, collections: { ...s.collections, [collection]: { title: "Untitled database", schema: "tasks", items: [], view: "all" } } }))
			})),
			database: (collection) => read(Effect.gen(function* () {
				const s = yield* Ref.get(state)
				const found = resolved(s, collection)
				if (found === undefined) return yield* new PageNotFound({ id: collection })
				const page = s.pages.find((p) => p.blocks.some((b) => b.type === "database" && b.embed?.id === collection))
				return { id: collection, collection: found, page: page === undefined ? null : { id: page.id, title: page.title, ...(page.icon === undefined ? {} : { icon: page.icon }) } }
			})),
			setRowDefault: (to, template) => roundTrip(Ref.update(state, (s) => {
				const collection = home(s, to)
				const found = s.collections[collection]
				if (found === undefined || (template !== null && !(found.templates ?? []).some((t) => t.id === template))) return s
				const { rowDefault: _was, ...rest } = found
				return { ...s, collections: { ...s.collections, [collection]: template === null ? rest : { ...rest, rowDefault: template } } }
			})),
			editCollection: (collection, { title, view, views, automations }) => roundTrip(Ref.update(state, (s) => {
				// a linked view's automations are its source's
				const target = automations === undefined ? collection : home(s, collection)
				const found = s.collections[collection]
				const source = s.collections[target]
				if (found === undefined || source === undefined) return s
				const own = { ...found, ...(title === undefined ? {} : { title }), ...(view === undefined ? {} : { view }), ...(views === undefined ? {} : { views }) }
				return { ...s, collections: { ...s.collections, [collection]: own, ...(automations === undefined ? {} : { [target]: { ...(target === collection ? own : source), automations } }) } }
			})),
			addRecord: (to, set = [], template) => roundTrip(Effect.gen(function* () {
				const s0 = yield* Ref.get(state)
				const collection = home(s0, to)
				const schema = schemaOf(s0.collections[collection] ?? {})
				const today = (yield* now).slice(0, 10)
				const fields = fieldsOf(s0.collections[collection] ?? { title: "", items: [] })
				const home0 = s0.collections[collection]
				const from = home0?.templates?.find((t) => t.id === (template ?? home0.rowDefault))
				const started = from === undefined ? { title: schema.create, values: {}, body: "" } : rowFromTemplate(from, schema.create)
				const made: Item = { id: yield* id("record"), title: started.title, values: { ...schema.blank, owner: me.id, ...started.values, ...setValues(fields, set, { today, me: me.id }) } }
				const run = runAutomations(s0.collections[collection]?.automations ?? [], fields, null, made, { today, me: me.id })
				const item = aiRefreshed(run.item, fields, null)
				const told = noticesOf(s0.collections[collection]?.automations ?? [], run.ran, item, yield* now)
				// the template's page body starts the row's page
				const body = from === undefined ? [] : rowTemplateBlocks(from, item.id)
				yield* Ref.update(state, (s) => {
					const found = s.collections[collection]
					if (found === undefined) return s
					const withItem = { ...s, collections: { ...s.collections, [collection]: { ...found, items: [...found.items, item] } }, notices: [...s.notices, ...told] }
					const page = body.length === 0 ? undefined : rowPage(withItem, item.id)
					return page === undefined ? withItem : { ...withItem, pages: [...withItem.pages, { ...page, blocks: body }] }
				})
				return item
			})),
			editRecord: (to, item, key, value) => roundTrip(Effect.flatMap(now, (at) => Ref.update(state, (s) => {
				const collection = home(s, to)
				const found = s.collections[collection]
				if (found === undefined) return s
				const edited = editedRecords(found, item, key, value)
				// the automations the change starts run on the record changed
				const before = found.items.find((i) => i.id === item) ?? null
				const after = edited.find((i) => i.id === item)
				const fields = fieldsOf(found)
				const run = after === undefined || before === null ? null : runAutomations(found.automations ?? [], fields, before, after, { today: at.slice(0, 10), me: me.id })
				// what the AI properties read changed: they write again, or say they're out of date
				const items = edited.map((i) => (i.id !== item ? i : aiRefreshed(run === null ? i : run.item, fields, key)))
				const told = run === null ? [] : noticesOf(found.automations ?? [], run.ran, run.item, at)
				return { ...s, collections: { ...s.collections, [collection]: { ...found, items } }, notices: [...s.notices, ...told] }
			}))),
			applyRowTemplate: (row, template) => roundTrip(Effect.gen(function* () {
				const s = yield* Ref.get(state)
				const page = yield* find(s, row)
				const found = page.row === undefined ? undefined : s.collections[page.row]
				const from = found?.templates?.find((t) => t.id === template)
				const item = found?.items.find((i) => i.id === row)
				if (found === undefined || from === undefined || item === undefined || page.row === undefined) return
				const started = rowFromTemplate(from, "")
				yield* edit(row, (p) => ({ ...p, blocks: rowTemplateBlocks(from, row), ...(item.title === "" && started.title !== "" ? { title: started.title } : {}) }))
				// what the row already holds stays; the template fills the rest
				const fill = Object.entries(started.values).filter(([key]) => isEmptyValue(item.values[key]))
				if (fill.length === 0) return
				const fields = fieldsOf(found)
				yield* Ref.update(state, (s1) => {
					const at = s1.collections[page.row!]
					if (at === undefined) return s1
					const items = at.items.map((i) => (i.id !== row ? i : fill.reduce((x, [key]) => aiRefreshed(x, fields, key), { ...i, values: { ...i.values, ...Object.fromEntries(fill) } })))
					return { ...s1, collections: { ...s1.collections, [page.row!]: { ...at, items } } }
				})
			})),
			setProperty: Effect.fnUntraced(function* (to, property, fill) {
				yield* roundTrip(Ref.update(state, (s) => {
					const collection = home(s, to)
					const found = s.collections[collection]
					if (found === undefined) return s
					const changed = withProperty(found, property)
					// a property that's no longer AI's keeps its values, now typed by people
					const items = property.ai !== undefined ? changed.items : changed.items.map((i) => {
						const { [property.key]: _was, ...cells } = i.cells ?? {}
						return { ...i, cells }
					})
					return { ...s, collections: { ...s.collections, [collection]: { ...changed, items } } }
				}))
				if (fill && property.ai !== undefined) yield* fillAi(to, property.key)
			}),
			fillAi: (to, key) => fillAi(to, key),
			generateRow: Effect.fnUntraced(function* (to, request, template) {
				// a model takes a moment to read and write
				if ((yield* Effect.service(SampleLatency)) > 0) yield* Effect.sleep("1200 millis")
				const s0 = yield* Ref.get(state)
				const collection = home(s0, to)
				const found = s0.collections[collection]
				if (found === undefined) return yield* new PageNotFound({ id: to })
				const fields = fieldsOf(found)
				const from = found.templates?.find((t) => t.id === template) ?? null
				// a connected model is asked `rowPrompt(...)`; the sample answers from the request alone
				const row = parseGeneratedRow(draftRowReply(request, fields, from), fields)
				const schema = schemaOf(found)
				const made: Item = { id: yield* id("record"), title: row.title === "" ? schema.create : row.title, values: { ...schema.blank, ...row.values } }
				const today = (yield* now).slice(0, 10)
				const item = aiRefreshed(runAutomations(found.automations ?? [], fields, null, made, { today, me: me.id }).item, fields, null)
				yield* Ref.update(state, (s) => {
					const c = s.collections[collection]
					return c === undefined ? s : { ...s, collections: { ...s.collections, [collection]: { ...c, items: [...c.items, item] } } }
				})
				return { item, skipped: row.skipped }
			}),
			importRows: (to, text, update) => roundTrip(Effect.gen(function* () {
				const s0 = yield* Ref.get(state)
				const collection = home(s0, to)
				const found = s0.collections[collection]
				if (found === undefined) return yield* new PageNotFound({ id: to })
				const fields = fieldsOf(found)
				const { records, ignored, untitled } = csvRecords(parseCsv(text), schemaOf(found).title, fields)
				const { adds, updates } = mergeCsvRecords(records, found.items, update)
				// a column of what the AI writes or what's worked out from other cells is known, but not taken: it's written afresh
				const computed = new Set(fields.filter((f) => isAiProperty(f) || f.kind === "rollup" || f.kind === "formula").map((f) => f.key))
				const taken = (values: Readonly<Record<string, Value>>) => Object.entries(values).filter(([key]) => !computed.has(key))
				const today = (yield* now).slice(0, 10)
				const context = { today, me: me.id }
				const items: Array<Item> = []
				for (const record of adds) {
					const made: Item = { id: yield* id("record"), title: record.title, values: Object.fromEntries(taken(record.values)) }
					items.push(aiRefreshed(runAutomations(found.automations ?? [], fields, null, made, context).item, fields, null))
				}
				// an update sets the cells the file fills that differ; an empty cell keeps what's there
				const changes = new Map(updates.map(({ item, values }) => [item, taken(values).filter(([, v]) => !isEmptyValue(v))]))
				let updated = 0
				const changed = found.items.map((before) => {
					const cells = changes.get(before.id)?.filter(([key, v]) => JSON.stringify(before.values[key] ?? null) !== JSON.stringify(v))
					if (cells === undefined || cells.length === 0) return before
					updated += 1
					const after: Item = { ...before, values: { ...before.values, ...Object.fromEntries(cells) } }
					const ran = runAutomations(found.automations ?? [], fields, before, after, context).item
					return cells.reduce((i, [key]) => aiRefreshed(i, fields, key), ran)
				})
				yield* Ref.update(state, (s) => {
					const c = s.collections[collection]
					if (c === undefined) return s
					const byId = new Map(changed.map((i) => [i.id, i]))
					return { ...s, collections: { ...s.collections, [collection]: { ...c, items: [...c.items.map((i) => byId.get(i.id) ?? i), ...items] } } }
				})
				return { added: items.length, updated, ignored, untitled }
			})),
			publicForm: (collection, view) => read(Effect.gen(function* () {
				const found = resolved(yield* Ref.get(state), collection)
				const saved = found === undefined ? undefined : formViewOf(found, view)
				if (found === undefined || saved === undefined) return yield* Effect.fail(new PageNotFound({ id: collection }))
				const fields = fieldsOf(found)
				return { collection, view: saved.id, label: found.title, fields, form: formConfigOf(saved.view, found.title, fields) }
			})),
			submitForm: (collection, view, values) => roundTrip(Effect.gen(function* () {
				const s0 = yield* Ref.get(state)
				const found = s0.collections[collection]
				const saved = found === undefined ? undefined : formViewOf(found, view)
				if (found === undefined || saved === undefined || saved.view.form?.closed !== undefined) return yield* Effect.fail(new PageNotFound({ id: collection }))
				const { title, ...rest } = values
				const item: Item = { id: yield* id("record"), title: typeof title === "string" && title.trim() !== "" ? title : schemaOf(found).create, values: rest }
				yield* Ref.update(state, (s) => {
					const target = home(s, collection)
					const c = s.collections[target]
					return c === undefined ? s : { ...s, collections: { ...s.collections, [target]: { ...c, items: [...c.items, aiRefreshed(item, fieldsOf(c), null)] } } }
				})
			})),
			postComment: ({ page, thread, body, anchor }) => roundTrip(Effect.gen(function* () {
				const at = yield* now
				const comment = { id: yield* id("comment"), actor: me, at, body, mine: true }
				if (thread !== null) {
					yield* editThreads((t) => (t.id === thread ? { ...t, comments: [...t.comments, comment] } : t))
					return thread
				}
				const fresh = yield* id("thread")
				yield* Ref.update(state, (s) => ({
					...s,
					threads: [...s.threads, { page, thread: { id: fresh, ...(anchor === null ? {} : { quote: anchor.quote }), comments: [comment] } }],
					anchors: anchor === null ? s.anchors : [...s.anchors, { page, comment: { id: fresh, range: anchor.range, count: 1 } }],
				}))
				return fresh
			})),
			editComment: (comment, body) => roundTrip(editThreads((t) => ({ ...t, comments: t.comments.map((c) => (c.id === comment ? { ...c, body } : c)) }))),
			deleteComment: (comment) => roundTrip(editThreads((t) => ({ ...t, comments: t.comments.filter((c) => c.id !== comment) }))),
			resolveThread: (thread, resolved) => roundTrip(Effect.andThen(
				editThreads((t) => (t.id === thread ? { ...t, resolved } : t)),
				Ref.update(state, (s) => ({ ...s, anchors: s.anchors.map((a) => (a.comment.id === thread ? { ...a, comment: { ...a.comment, resolved } } : a)) })),
			)),
			changeSharing: ({ role, remove, general, add }) => roundTrip(Ref.update(state, (s) => ({
				...s,
				sharing: {
					general: general ?? s.sharing.general,
					entries: [
						...s.sharing.entries
							.filter((e) => e.id !== remove)
							.map((e) => (role !== undefined && e.id === role.id ? { ...e, role: role.role } : e)),
						...(add?.ids ?? []).filter((id) => !s.sharing.entries.some((e) => e.id === id)).map((id) => shareEntryFor(id, add!.role)),
					],
				},
			}))),
			search: (query, filters) => roundTrip(Effect.gen(function* () {
				const s = yield* Ref.get(state)
				return searchWorkspace(corpusOf(s), query, filters, yield* now).slice(0, 40)
			})),
			chat: roundTrip(Effect.map(Ref.get(state), (s) => s.chat)),
			ask: Effect.fnUntraced(function* ({ question, scope, sources, again }) {
				// a model takes a moment to read and write
				if ((yield* Effect.service(SampleLatency)) > 0) yield* Effect.sleep("900 millis")
				const at = yield* now
				const turn = answerQuestion(corpusOf(yield* Ref.get(state)), { id: again ?? (yield* id("turn")), question, scope, sources, at })
				yield* Ref.update(state, (s) => ({ ...s, chat: again === undefined ? [...s.chat, turn] : s.chat.map((t) => (t.id === again ? turn : t)) }))
				return turn
			}),
			preview: (question) => roundTrip(Effect.gen(function* () {
				return answerQuestion(corpusOf(yield* Ref.get(state)), { id: "preview", question, scope: { kind: "all", id: null }, at: yield* now })
			})),
			clearChat: roundTrip(Effect.gen(function* () {
				const chatId = yield* id("chat")
				yield* Ref.update(state, (s) => ({ ...s, ...shelved(s), chat: [], chatId }))
			})),
			chats: roundTrip(Effect.map(Ref.get(state), (s) => pastChats(s.chat.length === 0 ? s.past : [{ id: s.chatId, turns: s.chat }, ...s.past], s.chatId, s.chatLabels))),
			openChat: (chat) => roundTrip(Ref.update(state, (s) => {
				const found = s.past.find((c) => c.id === chat)
				if (found === undefined || chat === s.chatId) return s
				const { past } = shelved(s)
				return { ...s, past: past.filter((c) => c.id !== chat), chat: found.turns, chatId: chat }
			})),
			deleteChat: (chat) => roundTrip(Effect.gen(function* () {
				const fresh = yield* id("chat")
				yield* Ref.update(state, (s) => chat === s.chatId ? { ...s, chat: [], chatId: fresh } : { ...s, past: s.past.filter((c) => c.id !== chat) })
			})),
			labelChat: (chat, label) => roundTrip(Ref.update(state, (s) => ({ ...s, chatLabels: { ...s.chatLabels, [chat]: { ...s.chatLabels[chat], ...label } } }))),
			decideChange: ({ page, suggestion, index, how, force }) => roundTrip(Effect.gen(function* () {
				const s = yield* Ref.get(state)
				const found = yield* find(s, page)
				const change = s.suggestions.find((x) => x.page === page && x.suggestion.id === suggestion)?.suggestion.changes.find((c) => c.change.index === index)
				if (change === undefined || change.decision !== "pending") return null
				if (how === "accept") {
					const applied = applyBlockChange(found.blocks, change.change, force)
					if (applied.blocks === null) return applied.conflict
					yield* edit(page, (p) => ({ ...p, blocks: applied.blocks }))
					yield* snapshot(page)
				}
				yield* decide(page, suggestion, [index], how)
				return null
			})),
			settleSuggestion: ({ page, suggestion, how }) => roundTrip(Effect.gen(function* () {
				const s = yield* Ref.get(state)
				let blocks = (yield* find(s, page)).blocks
				const taken: Array<number> = []
				for (const c of s.suggestions.find((x) => x.page === page && x.suggestion.id === suggestion)?.suggestion.changes ?? []) {
					if (c.decision !== "pending") continue
					if (how === "reject") {
						taken.push(c.change.index)
						continue
					}
					const applied = applyBlockChange(blocks, c.change)
					if (applied.blocks === null) continue
					blocks = applied.blocks
					taken.push(c.change.index)
				}
				if (how === "accept" && taken.length > 0) {
					yield* edit(page, (p) => ({ ...p, blocks }))
					yield* snapshot(page)
				}
				yield* decide(page, suggestion, taken, how)
			})),
			write: Effect.fnUntraced(function* (input) {
				// a model takes a moment before its first words
				if ((yield* Effect.service(SampleLatency)) > 0) yield* Effect.sleep("600 millis")
				return draftWriting(input)
			}),
			verifyPage: (page, until) => roundTrip(Effect.gen(function* () {
				const at = yield* now
				yield* editMeta(page, (p) => {
					const { verification: _, ...rest } = p
					if (until === undefined) return rest
					const verification: Verification = { by: me.id, at, until }
					return { ...rest, verification, owner: p.owner ?? me.id }
				})
			})),
			setOwner: (page, owner) => roundTrip(editMeta(page, (p) => ({ ...p, owner }))),
			setPageStyle: (page, style) => roundTrip(editMeta(page, (p) => ({ ...p, style }))),
			setWiki: (page, wiki) => roundTrip(editMeta(page, (p) => {
				const { kind: _, ...rest } = p
				return wiki ? { ...rest, kind: "wiki", owner: p.owner ?? p.author ?? me.id } : rest
			})),
			inbox: read(Effect.gen(function* () {
				const s = yield* Ref.get(state)
				const at = Date.parse(yield* now)
				const reminders = s.pages.flatMap((p): ReadonlyArray<InboxItem> => {
					if (p.owner !== me.id || p.verification?.until == null) return []
					const left = Date.parse(p.verification.until) - at
					if (left > 14 * 86_400_000) return []
					return [{ id: `verify:${p.id}`, kind: left < 0 ? "expired" : "expiring", page: p.id, at: p.verification.until }]
				})
				const mentions = s.pages.flatMap((p): ReadonlyArray<InboxItem> => p.author === me.id ? [] : p.blocks.flatMap((b) =>
					b.content.some((i) => i.mention?.kind === "person" && i.mention.id === me.id)
						? [{ id: `mention:${p.id}:${b.id}`, kind: "mention" as const, page: p.id, block: b.id, at: editedOf(s, p.id), excerpt: plainText(b.content), actor: p.author ?? me.id }]
						: []))
				// a reminder in a page comes in once its time has come
				// keyed by where it sits, not its time, so reading it holds however the time is written
				const due = s.pages.flatMap((p): ReadonlyArray<InboxItem> => p.blocks.flatMap((b) => b.content.flatMap((i, n) =>
					i.mention?.kind === "reminder" && Date.parse(i.mention.id) <= at
						? [{ id: `reminder:${p.id}:${b.id}:${n}`, kind: "reminder" as const, page: p.id, block: b.id, at: i.mention.id, excerpt: plainText(b.content.filter((x) => x.mention?.kind !== "reminder")).trim().replace(/,$/u, "") }]
						: [])))
				// what automations told the person: the row's page opens from it
				const told = s.notices.flatMap((n): ReadonlyArray<InboxItem> => (n.person === me.id ? [{ id: n.id, kind: "automation", page: n.page, at: n.at, title: n.title, ...(n.message === "" ? {} : { excerpt: n.message }) }] : []))
				const asks = s.requests.flatMap((r): ReadonlyArray<InboxItem> => s.pages.some((p) => p.id === r.page)
					? [{ id: `access:${r.id}`, kind: "access", page: r.page, at: r.at, actor: r.person, access: { request: r.id, role: r.role }, ...(r.note === "" ? {} : { excerpt: r.note }) }]
					: [])
				// requests first: someone waits on them; then reminders, then mentions
				const rank = (item: InboxItem) => (item.kind === "access" ? 0 : item.kind === "reminder" ? 1 : item.kind === "mention" ? 3 : 2)
				return [...asks, ...due, ...told, ...reminders, ...mentions].sort((a, b) => rank(a) - rank(b) || b.at.localeCompare(a.at))
					.map((item) => (isNotice(item) && s.read.includes(item.id) ? { ...item, read: true } : item))
			})),
			readNotices: (ids, read) => roundTrip(Ref.update(state, (s) => ({ ...s, read: read ? [...new Set([...s.read, ...ids])] : s.read.filter((id) => !ids.includes(id)) }))),
			versions: (page) => read(Effect.gen(function* () {
				const s = yield* Ref.get(state)
				return versionsOf(s, yield* find(s, page))
			})),
			restoreVersion: (page, version) => roundTrip(Effect.gen(function* () {
				const s = yield* Ref.get(state)
				const found = versionsOf(s, yield* find(s, page)).find((v) => v.id === version)
				if (found === undefined) return
				yield* edit(page, (p) => ({ ...p, title: found.title, blocks: found.blocks }))
				const label = formatTime(Date.parse(found.at), { locale: "en" }, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
				yield* snapshot(page, `Restored from ${label}`)
			})),
			analytics: (page) => read(Effect.gen(function* () {
				const s = yield* Ref.get(state)
				const found = yield* find(s, page)
				const base = analyticsSeed(found, started)
				const mine = s.views[page] ?? 0
				if (mine === 0) return base
				const at = yield* now
				const others = base.viewers.filter((v) => v.person !== me.id)
				const before = base.viewers.find((v) => v.person === me.id)?.views ?? 0
				return {
					days: [...base.days.slice(0, -1), (base.days.at(-1) ?? 0) + mine],
					viewers: [{ person: me.id, views: before + mine, last: at }, ...others],
				}
			})),
			editTeamspace: (teamspace, change) => roundTrip(Ref.update(state, (s) => ({
				...s,
				teamspaces: s.teamspaces.map((t) => t.id !== teamspace ? t : {
					...t,
					...(change.access === undefined ? {} : { access: change.access }),
					...(change.pageAccess === undefined ? {} : { pageAccess: change.pageAccess }),
					members: [
						...t.members
							.filter((m) => m.person !== change.remove)
							.map((m) => (change.role !== undefined && m.person === change.role.person ? { ...m, role: change.role.role } : m)),
						...(change.add === undefined || t.members.some((m) => m.person === change.add) ? [] : [{ person: change.add, role: "member" as const }]),
					],
				}),
			}))),
			askToJoin: (teamspace) => roundTrip(Ref.update(state, (s) => ({ ...s, asked: [...s.asked.filter((id) => id !== teamspace), teamspace] }))),
			publishPage: (page, { published, indexing }) => roundTrip(Effect.gen(function* () {
				const at = yield* now
				const s = yield* Ref.get(state)
				yield* find(s, page)
				const link = `${page.replace(/^p-/u, "")}-${(s.next * 7919).toString(36)}`
				yield* Ref.set(state, {
					...s,
					next: s.next + 1,
					pages: s.pages.map((p) => {
						if (p.id !== page) return p
						const { published: was, ...rest } = p
						if (!published) return rest
						// the same link while it stays on the web; a new one once it was taken down
						return { ...rest, published: { link: was?.link ?? link, indexing, by: was?.by ?? me.id, at: was?.at ?? at } }
					}),
				})
			})),
			publicPage: (link, sub) => read(Effect.gen(function* () {
				const s = yield* Ref.get(state)
				const root = s.pages.find((p) => p.published?.link === link)
				const target = s.pages.find((p) => p.id === (sub ?? root?.id))
				// a page under it is public only while the link above it still reaches it
				if (root === undefined || target === undefined || publishedRoot(s.pages, target.id)?.id !== root.id) return yield* new PageNotFound({ id: sub ?? link })
				const trail = [target.id, ...ancestorsOf(s.pages, target.id)]
				const ids = target.blocks.flatMap((b) => (b.type === "database" && b.embed !== undefined ? [b.embed.id] : []))
				// a link to a page the same link reaches stays a link; any other page's isn't the reader's to open
				const blocks = target.blocks.map((b) => ({ ...b, content: b.content.map((inline) => {
					if (inline.mention?.kind !== "page") return inline
					const { href: _, ...mention } = inline.mention
					return { ...inline, mention: publishedRoot(s.pages, mention.id)?.id === root.id ? { ...mention, href: publicHref(link, mention.id) } : mention }
				}) }))
				return {
					link,
					page: { id: target.id, title: target.title, blocks, ...(target.icon === undefined ? {} : { icon: target.icon }), ...(target.cover === undefined ? {} : { cover: target.cover }) },
					trail: trail.slice(0, trail.indexOf(root.id) + 1).toReversed().map((id) => ({ id, title: s.pages.find((p) => p.id === id)?.title || "Untitled" })),
					children: s.pages.filter((p) => p.parent === target.id).map((p) => ({ id: p.id, title: p.title, ...(p.icon === undefined ? {} : { icon: p.icon }) })),
					collections: shown(s, ids),
					indexing: root.published?.indexing ?? false,
				}
			})),
			myRequest: (page) => read(Effect.map(Ref.get(state), (s): MyRequest => s.mine[page] ?? { status: "none" })),
			requestAccess: (page, role) => roundTrip(Ref.update(state, (s) => ({ ...s, mine: { ...s.mine, [page]: { status: "asked" as const, role } } }))),
			notify: read(Effect.map(Ref.get(state), (s): NotifySettings => ({
				...s.notify,
				// a page in the trash or gone drops off; the title is the page's own
				pages: s.notify.pages.flatMap((p) => {
					const page = s.pages.find((x) => x.id === p.page)
					return page === undefined ? [] : [{ ...p, title: page.title || "Untitled" }]
				}),
			}))),
			askApps: read(Effect.map(Ref.get(state), (s) => askApps(s.settings.apps, me.id))),
			settings: read(Effect.map(catchUp, (s) => ({
				...s.settings,
				// what may be shared with an agent: the pages the person can open, by title
				shareable: s.pages.filter((p) => p.row === undefined).map((p) => ({ id: p.id, title: p.title || "Untitled" })).sort((a, b) => a.title.localeCompare(b.title)),
			}))),
			changeAgent: (change) => roundTrip(Effect.gen(function* () {
				const fresh = yield* id(change._tag === "Create" ? "agent" : "run")
				const s = yield* Ref.get(state)
				const at = yield* now
				const title = (page: string) => s.pages.find((p) => p.id === page)?.title ?? ""
				const result = applyAgentChange(s.settings, change, { fresh, at, titleOf: title })
				if (typeof result === "string") return yield* new SettingsRefused({ reason: result })
				yield* Ref.update(state, (st) => ({ ...st, settings: { ...st.settings, agents: result.agents, runs: result.runs } }))
				return change._tag === "Create" || change._tag === "Run" ? fresh : ""
			})),
			changeApp: (change) => roundTrip(Effect.gen(function* () {
				const s = yield* Ref.get(state)
				const apps = applyAppChange(s.settings.apps, change, { me: me.id, email: `${me.id}@oakline.example`, admin: isAdmin(s.settings.admin, me.id) })
				if (typeof apps === "string") return yield* new SettingsRefused({ reason: apps })
				yield* Ref.update(state, (st) => ({ ...st, settings: { ...st.settings, apps } }))
			})),
			changeSettings: (change) => roundTrip(Effect.gen(function* () {
				const fresh = yield* id(change._tag === "Invite" ? "invite" : "team")
				const s = yield* Ref.get(state)
				const result = applyAdminChange(s.settings.admin, change, { me: me.id, fresh })
				if (result._tag === "Refused") return yield* Effect.fail(new SettingsRefused({ reason: result.reason }))
				yield* Ref.update(state, (s) => ({ ...s, settings: { ...s.settings, admin: result.admin } }))
			})),
			createToken: (label) => roundTrip(Effect.gen(function* () {
				const name = label.trim()
				if (name === "") return yield* new SettingsRefused({ reason: "Name the token, so you know what uses it." })
				const at = yield* now
				const tokenId = yield* id("token")
				const secret = sampleToken(tokenId)
				yield* Ref.update(state, (st) => ({ ...st, settings: { ...st.settings, tokens: [{ id: tokenId, label: name, prefix: secret.slice(0, 7), createdAt: at }, ...st.settings.tokens] } }))
				return secret
			})),
			previewLink: (link) => roundTrip(Effect.gen(function* () {
				const url = webAddress(link)
				if (url === null) return yield* new LinkRefused({ reason: "That isn’t a web address." })
				const { apps } = (yield* Ref.get(state)).settings
				const app = previewApp(url, apps, me.id)
				const blocked = app === undefined ? apps.find((a) => appHosts[a.id] === url.hostname.toLowerCase()) : undefined
				const item = app === undefined ? undefined : appItemsSeed[url.toString().replace(/\/$/u, "")]
				return linkCard(url, yield* id("link"), app, item, blocked)
			})),
			revokeToken: (token) => roundTrip(Ref.update(state, (s) => ({ ...s, settings: { ...s.settings, tokens: s.settings.tokens.filter((t) => t.id !== token) } }))),
			setAi: (ai) => roundTrip(Effect.gen(function* () {
				const s = yield* Ref.get(state)
				const admin = isAdmin(s.settings.admin, me.id)
				const shared = ai.model !== s.settings.ai.model || ai.workspace !== s.settings.ai.workspace
				if (shared && !admin) return yield* Effect.fail(new SettingsRefused({ reason: "Only owners and admins pick the model and write the workspace's instructions." }))
				yield* Ref.update(state, (s) => ({ ...s, settings: { ...s.settings, ai } }))
			})),
			setNotify: (change) => roundTrip(Ref.update(state, (s) => {
				const n = s.notify
				const pages = change.page === undefined ? n.pages
					: change.page.level === null ? n.pages.filter((p) => p.page !== change.page!.page)
					: n.pages.some((p) => p.page === change.page!.page)
						? n.pages.map((p) => (p.page === change.page!.page ? { ...p, level: change.page!.level! } : p))
						: [...n.pages, { page: change.page.page, level: change.page.level }]
				return { ...s, notify: {
					workspace: change.workspace ?? n.workspace,
					pages,
					value: change.value ?? n.value,
					cadence: change.cadence ?? n.cadence,
					digestHour: change.digestHour ?? n.digestHour,
				} }
			})),
			answerRequest: (request, role) => roundTrip(Ref.update(state, (s) => {
				const found = s.requests.find((r) => r.id === request)
				if (found === undefined) return s
				const person = people.find((p) => p.id === found.person)
				const entries = role === null || person === undefined || s.sharing.entries.some((e) => e.id === person.id)
					? s.sharing.entries.map((e) => (role !== null && e.id === found.person ? { ...e, role } : e))
					: [...s.sharing.entries, { id: person.id, name: person.name, detail: `${person.id}@oakline.example`, kind: "person" as const, role }]
				return { ...s, requests: s.requests.filter((r) => r.id !== request), sharing: { ...s.sharing, entries } }
			})),
		})
	}))
}

/** The block mentions `page`. */
const linksTo = (block: Block, page: string) => block.content.some((inline) => inline.mention?.kind === "page" && inline.mention.id === page)

/** The implementation the app runs. Swap in your backend's Layer here. */
export const DocsLive = Docs.sample
