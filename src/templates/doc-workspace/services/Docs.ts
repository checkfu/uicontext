import { Clock, Context, Effect, Layer, Ref } from "effect"
import type { Item, Value } from "../../../domain/Record.ts"
import { type Block, type Embed, insertDatabase, plainText } from "../../../kit/Blocks.ts"
import type { CommentThread } from "../../../kit/Comments.ts"
import type { EditorComment } from "../../../kit/Editor.ts"
import { ancestorsOf, movePage, type TreePage } from "../../../kit/PageTree.ts"
import { roundTrip, sampleTime } from "../../shared/sample.ts"
import {
	type Collection,
	me,
	type NewComment,
	type Page,
	type PageDetail,
	type PageMove,
	PageNotFound,
	type PagePatch,
	type Sharing,
	type TrashEntry,
	type Workspace,
} from "../domain/Doc.ts"
import { pageHref } from "../routes.ts"
import {
	anchorsSeed,
	collectionsSeed,
	commentedPage,
	editedSeed,
	favoritesSeed,
	pagesSeed,
	sharingSeed,
	threadsSeed,
	trashSeed,
} from "./seed.ts"

// Every read and write the doc workspace makes goes through this service. Queries and Commands
// capture it; no page or component names it. To use your backend, implement `Docs` (over HTTP, a
// sync engine, a database client) and point `DocsLive` at your Layer.

export class Docs extends Context.Service<Docs, {
	/** the sidebar's tree */
	readonly workspace: Effect.Effect<Workspace>
	readonly page: (id: string) => Effect.Effect<PageDetail, PageNotFound>
	readonly trash: Effect.Effect<ReadonlyArray<TrashEntry>>
	/** the daily note for `day` (YYYY-MM-DD), made with `title` in `section` the first time; answers its id */
	readonly dailyNote: (note: { readonly day: string; readonly title: string; readonly section: "workspace" | "private" }) => Effect.Effect<string>
	readonly createPage: (place: { readonly parent: string | null; readonly section: "workspace" | "private" }) => Effect.Effect<Page>
	readonly editPage: (id: string, patch: PagePatch) => Effect.Effect<void, PageNotFound>
	/** saves what's unsaved as the person leaves: it can't wait for an answer, so a real service sends it with `keepalive` */
	readonly keepPage: (id: string, patch: PagePatch) => Effect.Effect<void>
	readonly movePage: (move: PageMove) => Effect.Effect<void>
	readonly favoritePage: (id: string, favorite: boolean) => Effect.Effect<void>
	readonly duplicatePage: (id: string) => Effect.Effect<Page, PageNotFound>
	/** moves a page and its subpages to the trash; answers the page to show instead */
	readonly trashPage: (id: string) => Effect.Effect<string | null, PageNotFound>
	readonly restorePage: (id: string) => Effect.Effect<string, PageNotFound>
	readonly deleteForever: (id: string) => Effect.Effect<void>
	/** makes an empty database for a page's body to show; the page saves its block with its blocks */
	readonly createCollection: Effect.Effect<Embed>
	/** adds a database block after `block` on the page */
	readonly addDatabase: (page: string, block: string) => Effect.Effect<void, PageNotFound>
	readonly editCollection: (id: string, change: { readonly title?: string | undefined; readonly view?: string | undefined }) => Effect.Effect<void>
	readonly addRecord: (collection: string) => Effect.Effect<Item>
	readonly editRecord: (collection: string, item: string, key: string, value: Value) => Effect.Effect<void>
	/** posts a comment; answers the thread it is on */
	readonly postComment: (comment: NewComment) => Effect.Effect<string>
	readonly editComment: (comment: string, body: string) => Effect.Effect<void>
	readonly deleteComment: (comment: string) => Effect.Effect<void>
	readonly resolveThread: (thread: string, resolved: boolean) => Effect.Effect<void>
	readonly changeSharing: (change: { readonly role?: { readonly id: string; readonly role: string }; readonly remove?: string; readonly general?: string }) => Effect.Effect<void>
}>()("doc-workspace/Docs") {
	/** An in-memory workspace with sample pages, and a short delay on every call. */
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
			readonly next: number
		}
		const time = yield* sampleTime
		const edited = editedSeed(time)
		const state = yield* Ref.make<State>({
			pages: pagesSeed(time),
			favorites: favoritesSeed,
			trash: trashSeed(time),
			collections: collectionsSeed(time),
			threads: threadsSeed(time).map((thread) => ({ page: commentedPage, thread })),
			anchors: anchorsSeed.map((comment) => ({ page: commentedPage, comment })),
			sharing: sharingSeed,
			edited: {},
			daily: {},
			next: 1,
		})
		const now = Effect.map(Clock.currentTimeMillis, (ms) => new Date(ms).toISOString())
		const id = (prefix: string) => Ref.modify(state, (s) => [`${prefix}-${s.next}`, { ...s, next: s.next + 1 }] as const)
		const find = (s: State, page: string) => {
			const found = s.pages.find((p) => p.id === page)
			return found === undefined ? Effect.fail(new PageNotFound({ id: page })) : Effect.succeed(found)
		}
		const edit = (page: string, change: (page: Page) => Page) => Effect.gen(function* () {
			const at = yield* now
			const s = yield* Ref.get(state)
			yield* find(s, page)
			yield* Ref.set(state, { ...s, pages: s.pages.map((p) => (p.id === page ? change(p) : p)), edited: { ...s.edited, [page]: at } })
		})
		const patched = (patch: PagePatch) => (p: Page): Page => {
			const { icon: _icon, cover: _cover, ...rest } = p
			const icon = patch.icon === undefined ? p.icon : patch.icon
			const cover = patch.cover === undefined ? p.cover : patch.cover
			return {
				...rest,
				...(patch.title === undefined ? {} : { title: patch.title }),
				...(patch.blocks === undefined ? {} : { blocks: patch.blocks }),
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
		const descendants = (pages: ReadonlyArray<Page>, page: string) => pages.filter((p) => ancestorsOf(pages, p.id).includes(page))
		const editThreads = (change: (thread: CommentThread) => CommentThread) =>
			Ref.update(state, (s) => ({ ...s, threads: s.threads.map((t) => ({ ...t, thread: change(t.thread) })) }))

		return Docs.of({
			workspace: roundTrip(Effect.map(Ref.get(state), (s) => ({ pages: s.pages.map(summary), favorites: s.favorites, trashed: s.trash.length }))),
			page: (page) => roundTrip(Effect.gen(function* () {
				const s = yield* Ref.get(state)
				const found = yield* find(s, page)
				const ids = found.blocks.flatMap((b) => (b.type === "database" && b.embed !== undefined ? [b.embed.id] : []))
				return {
					page: found,
					collections: Object.fromEntries(ids.flatMap((c) => (s.collections[c] === undefined ? [] : [[c, s.collections[c]]]))),
					threads: s.threads.filter((t) => t.page === page).map((t) => t.thread),
					anchors: s.anchors.filter((a) => a.page === page).map((a) => a.comment),
					sharing: s.sharing,
					editedAt: s.edited[page] ?? edited,
					linkedFrom: s.pages.flatMap((p) => {
						if (p.id === page) return []
						const linking = p.blocks.find((b) => linksTo(b, page))
						if (linking === undefined) return []
						return [{ id: p.id, title: p.title, ...(p.icon === undefined ? {} : { icon: p.icon }), excerpt: plainText(linking.content) }]
					}),
				}
			})),
			trash: roundTrip(Effect.map(Ref.get(state), (s) => s.trash)),
			dailyNote: ({ day, title, section }) => roundTrip(Effect.gen(function* () {
				const s = yield* Ref.get(state)
				const known = s.daily[day]
				if (known !== undefined && s.pages.some((p) => p.id === known)) return known
				const page: Page = { id: `daily-${day}`, title, icon: "🗓️", section, blocks: [] }
				const at = yield* now
				yield* Ref.update(state, (s) => ({
					...s, pages: [...s.pages.filter((p) => p.id !== page.id), page], daily: { ...s.daily, [day]: page.id }, edited: { ...s.edited, [page.id]: at },
				}))
				return page.id
			})),
			createPage: ({ parent, section }) => roundTrip(Effect.gen(function* () {
				const page: Page = { id: yield* id("page"), title: "", blocks: [], ...(parent === null ? { section } : { parent }) }
				const at = yield* now
				yield* Ref.update(state, (s) => ({ ...s, pages: [...s.pages, page], edited: { ...s.edited, [page.id]: at } }))
				return page
			})),
			editPage: (page, patch) => roundTrip(edit(page, patched(patch))),
			// no round trip: the page that sends it may be gone before an answer would come
			keepPage: (page, patch) => Effect.ignore(edit(page, patched(patch))),
			movePage: (move) => roundTrip(Ref.update(state, (s) => ({ ...s, pages: movePage(s.pages, move) as ReadonlyArray<Page> }))),
			favoritePage: (page, favorite) => roundTrip(Ref.update(state, (s) => ({
				...s, favorites: favorite ? [...s.favorites.filter((f) => f !== page), page] : s.favorites.filter((f) => f !== page),
			}))),
			duplicatePage: (page) => roundTrip(Effect.gen(function* () {
				const source = yield* find(yield* Ref.get(state), page)
				const copy: Page = { ...source, id: yield* id("page"), title: `${source.title || "Untitled"} (copy)` }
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
			createCollection: roundTrip(Effect.gen(function* () {
				const collection = yield* id("db")
				yield* Ref.update(state, (s) => ({ ...s, collections: { ...s.collections, [collection]: { title: "Untitled database", items: [], view: "all" } } }))
				return { kind: "database", id: collection, title: "Untitled database" } satisfies Embed
			})),
			addDatabase: (page, block) => roundTrip(Effect.gen(function* () {
				const collection = yield* id("db")
				const embed: Embed = { kind: "database", id: collection, title: "Untitled database" }
				let n = 0
				yield* edit(page, (p) => ({ ...p, blocks: insertDatabase(p.blocks, block, embed, () => `${collection}-b${n++}`).blocks }))
				yield* Ref.update(state, (s) => ({ ...s, collections: { ...s.collections, [collection]: { title: "Untitled database", items: [], view: "all" } } }))
			})),
			editCollection: (collection, { title, view }) => roundTrip(Ref.update(state, (s) => {
				const found = s.collections[collection]
				if (found === undefined) return s
				return { ...s, collections: { ...s.collections, [collection]: { ...found, ...(title === undefined ? {} : { title }), ...(view === undefined ? {} : { view }) } } }
			})),
			addRecord: (collection) => roundTrip(Effect.gen(function* () {
				const item: Item = { id: yield* id("record"), title: "New task", values: { status: "todo", owner: me.id } }
				yield* Ref.update(state, (s) => {
					const found = s.collections[collection]
					return found === undefined ? s : { ...s, collections: { ...s.collections, [collection]: { ...found, items: [...found.items, item] } } }
				})
				return item
			})),
			editRecord: (collection, item, key, value) => roundTrip(Ref.update(state, (s) => {
				const found = s.collections[collection]
				if (found === undefined) return s
				const items = found.items.map((i) => (i.id !== item ? i : key === "title" ? { ...i, title: String(value ?? "") } : { ...i, values: { ...i.values, [key]: value } }))
				return { ...s, collections: { ...s.collections, [collection]: { ...found, items } } }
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
			changeSharing: ({ role, remove, general }) => roundTrip(Ref.update(state, (s) => ({
				...s,
				sharing: {
					general: general ?? s.sharing.general,
					entries: s.sharing.entries
						.filter((e) => e.id !== remove)
						.map((e) => (role !== undefined && e.id === role.id ? { ...e, role: role.role } : e)),
				},
			}))),
		})
	}))
}

/** The block mentions `page`. */
const linksTo = (block: Block, page: string) => block.content.some((inline) => inline.mention?.kind === "page" && inline.mention.id === page)

/** The implementation the app runs. Swap in your backend's Layer here. */
export const DocsLive = Docs.sample
