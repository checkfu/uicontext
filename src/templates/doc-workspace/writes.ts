import { Command } from "effect/ui"
import { Automation, FieldSet } from "../../domain/Automation.ts"
import { type ButtonStep, rowEdits } from "../../domain/BlockButton.ts"
import { Effect, Schema } from "effect"
import { Block } from "../../Blocks.ts"
import { applyBlockChange } from "../../domain/BlockChanges.ts"
import { PageMove, aiWriting, ChatTag, fieldsOf, type Page, ImportedRows, InboxTag, type Collection, PageNotFound, type DatabaseDetail, me, NewComment, type PageDetail, PageStyle, shareEntryFor, PagePatch, PagesTag, type Teamspace, TeamspaceAccess, TeamspaceRole, TrashTag, TreeTag, withProperty } from "./domain/Doc.ts"
import { SettingsTag } from "./domain/Settings.ts"
import { GetDatabase } from "./queries/GetDatabase.ts"
import { Property, SavedView, Value } from "../../domain/Record.ts"
import { GetChat, GetChats } from "./queries/GetChat.ts"
import { GetWorkspace } from "./queries/GetWorkspace.ts"
import { Docs } from "./services/Docs.ts"
import type { CommentThread } from "../../domain/Comment.ts"
import { movePage, PageSection, type TreePage } from "../../domain/PageTree.ts"
import { formatTime } from "../../domain/Time.ts"
import { sampleClock } from "../shared/clock.ts"
import { AskScope, AskSources } from "./domain/Brain.ts"
import { GetInbox } from "./queries/GetInbox.ts"
import { GetMyRequest } from "./queries/GetMyRequest.ts"
import { GetNotify } from "./queries/GetNotify.ts"
import { NotifyChange, NotifyTag } from "./domain/Notify.ts"
import { GetPage } from "./queries/GetPage.ts"
import { rowTemplateBlocks } from "./domain/Templates.ts"
import { ListTrash } from "./queries/ListTrash.ts"
import { filesIn, ZipUnreadable } from "../../domain/Zip.ts"
import { fromBase64 } from "../../FilePicker.core.ts"

// The writes both hosts make, over the `Docs` service. One that answers does so with the service's
// own result; a page or a screen maps it to its message with `Command.map` or `Command.match`.

/** Counts the view and puts the page first among recent pages. */
export class ViewPage extends Command.Service<ViewPage>()("doc-workspace/ViewPage", {
	args: { id: Schema.String },
	invalidates: () => [TreeTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ id }) => docs.viewPage(id)))
}

export class FavoritePage extends Command.Service<FavoritePage>()("doc-workspace/FavoritePage", {
	args: { page: Schema.String, favorite: Schema.Boolean },
	mode: "queue",
	optimistic: ({ page, favorite }) => [GetWorkspace.patchAll((w) => ({
		...w, favorites: favorite ? [...w.favorites.filter((f) => f !== page), page] : w.favorites.filter((f) => f !== page),
	}))],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ page, favorite }) => docs.favoritePage(page, favorite)))
}

export class ClearChat extends Command.Service<ClearChat>()("doc-workspace/ClearChat", {
	invalidates: () => [ChatTag],
	optimistic: () => [GetChat.patch({}, () => [])],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => () => docs.clearChat))
}

/** Reopens a past conversation from the history. */
export class OpenChat extends Command.Service<OpenChat>()("doc-workspace/OpenChat", {
	args: { id: Schema.String },
	invalidates: () => [ChatTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ id }) => docs.openChat(id)))
}

/** Renames a conversation, or pins it to the top of the history, or unpins it. */
export class LabelChat extends Command.Service<LabelChat>()("doc-workspace/LabelChat", {
	args: { id: Schema.String, title: Schema.optional(Schema.String), pinned: Schema.optional(Schema.Boolean) },
	invalidates: () => [ChatTag],
	optimistic: ({ id, title, pinned }) => [GetChats.patch({}, (chats) => chats.map((c) => (c.id !== id ? c : { ...c, ...(title === undefined ? {} : { title }), ...(pinned === undefined ? {} : { pinned }) })))],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ id, title, pinned }) => docs.labelChat(id, { ...(title === undefined ? {} : { title }), ...(pinned === undefined ? {} : { pinned }) })))
}

/** Deletes a conversation from the history. */
export class DeleteChat extends Command.Service<DeleteChat>()("doc-workspace/DeleteChat", {
	args: { id: Schema.String },
	invalidates: () => [ChatTag],
	optimistic: ({ id }) => [GetChats.patch({}, (chats) => chats.filter((c) => c.id !== id))],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ id }) => docs.deleteChat(id)))
}

const patchDetail = (detail: PageDetail, patch: PagePatch): PageDetail => {
	const { icon: _icon, cover: _cover, ...rest } = detail.page
	const icon = patch.icon === undefined ? detail.page.icon : patch.icon
	const cover = patch.cover === undefined ? detail.page.cover : patch.cover
	return {
		...detail,
		page: {
			...rest,
			...(patch.title === undefined ? {} : { title: patch.title }),
			...(patch.blocks === undefined ? {} : { blocks: patch.blocks }),
			...(patch.board === undefined ? {} : { board: patch.board }),
			...(icon == null ? {} : { icon }),
			...(cover == null ? {} : { cover }),
		},
	}
}
const patchThreads = (change: (thread: CommentThread) => CommentThread) => (detail: PageDetail): PageDetail =>
	({ ...detail, threads: detail.threads.map(change) })

/** Saves a change to the page's header or body. Queued, so every keystroke lands in order. */
export class EditPage extends Command.Service<EditPage>()("doc-workspace/EditPage", {
	args: { id: Schema.String, patch: PagePatch },
	mode: "queue",
	// other pages' "Linked from" read this page's links, and search reads its words
	invalidates: () => [PagesTag],
	optimistic: ({ id, patch }) => [
		GetPage.patch({ id }, (detail) => patchDetail(detail, patch)),
		...(patch.title === undefined && patch.icon === undefined ? [] : [GetWorkspace.patchAll((w) => ({
			...w,
			pages: w.pages.map((p): TreePage => {
				if (p.id !== id) return p
				const { icon: _, ...rest } = p
				const icon = patch.icon === undefined ? p.icon : patch.icon
				return { ...rest, ...(patch.title === undefined ? {} : { title: patch.title }), ...(icon == null ? {} : { icon }) }
			}),
		}))]),
	],
}) {
	// a save outlives the page: leaving right after typing (the blur saves) mustn't cancel it
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ id, patch }) => Effect.uninterruptible(Effect.ignore(docs.editPage(id, patch)))))
}

/** Puts blocks moved off a page ("Move to" in the block menu) at the end of another. */
export class MoveBlocks extends Command.Service<MoveBlocks>()("doc-workspace/MoveBlocks", {
	args: { to: Schema.String, blocks: Schema.Array(Block) },
	mode: "queue",
	invalidates: () => [PagesTag],
	optimistic: ({ to, blocks }) => [GetPage.patch({ id: to }, (detail) => ({ ...detail, page: { ...detail.page, blocks: [...detail.page.blocks, ...blocks] } }))],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ to, blocks }) => Effect.ignore(docs.moveBlocks(to, blocks))))
}

/** Verifies the page until a time, with no end (null), or removes its verification (`remove`). */
export class VerifyPage extends Command.Service<VerifyPage>()("doc-workspace/VerifyPage", {
	args: { page: Schema.String, until: Schema.NullOr(Schema.String), remove: Schema.Boolean, at: Schema.String },
	mode: "queue",
	invalidates: () => [PagesTag, TreeTag],
	optimistic: ({ page, until, remove, at }) => [
		GetPage.patch({ id: page }, (detail) => {
			const { verification: _, ...rest } = detail.page
			return { ...detail, page: remove ? rest : { ...rest, owner: detail.page.owner ?? me.id, verification: { by: me.id, at, until } } }
		}),
		GetWorkspace.patchAll((w) => {
			const info = w.info[page]
			if (info === undefined) return w
			const { verification: _, ...rest } = info
			return { ...w, info: { ...w.info, [page]: remove ? rest : { ...rest, owner: info.owner ?? me.id, verification: { by: me.id, at, until } } } }
		}),
	],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ page, until, remove }) => Effect.ignore(docs.verifyPage(page, remove ? undefined : until))))
}

export class EditComment extends Command.Service<EditComment>()("doc-workspace/EditComment", {
	args: { page: Schema.String, comment: Schema.String, body: Schema.String },
	mode: "queue",
	optimistic: ({ page, comment, body }) => [GetPage.patch({ id: page }, patchThreads((t) => ({ ...t, comments: t.comments.map((c) => (c.id === comment ? { ...c, body } : c)) })))],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ comment, body }) => docs.editComment(comment, body)))
}

export class DeleteComment extends Command.Service<DeleteComment>()("doc-workspace/DeleteComment", {
	args: { page: Schema.String, comment: Schema.String },
	mode: "queue",
	optimistic: ({ page, comment }) => [GetPage.patch({ id: page }, patchThreads((t) => ({ ...t, comments: t.comments.filter((c) => c.id !== comment) })))],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ comment }) => docs.deleteComment(comment)))
}

export class ResolveThread extends Command.Service<ResolveThread>()("doc-workspace/ResolveThread", {
	args: { page: Schema.String, thread: Schema.String, resolved: Schema.Boolean },
	mode: "queue",
	optimistic: ({ page, thread, resolved }) => [GetPage.patch({ id: page }, (detail) => ({
		...patchThreads((t) => (t.id === thread ? { ...t, resolved } : t))(detail),
		anchors: detail.anchors.map((a) => (a.id === thread ? { ...a, resolved } : a)),
	}))],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ thread, resolved }) => docs.resolveThread(thread, resolved)))
}

/** Makes an empty page at the top of a section or inside another; answers its id. */
export class CreatePage extends Command.Service<CreatePage>()("doc-workspace/CreatePage", {
	args: { parent: Schema.NullOr(Schema.String), section: PageSection },
	success: Schema.String,
	// agents watching a page above it run on it
	invalidates: () => [TreeTag, SettingsTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => (place) => Effect.map(docs.createPage(place), (page) => page.id)))
}

/** Moves a page and its subpages to the trash; answers the page to show instead. */
export class TrashPage extends Command.Service<TrashPage>()("doc-workspace/TrashPage", {
	args: { page: Schema.String },
	success: Schema.NullOr(Schema.String),
	invalidates: () => [TreeTag, TrashTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ page }) => docs.trashPage(page).pipe(Effect.orElseSucceed(() => null))))
}

/** Brings a page back from the trash; answers its id. */
/** Deletes a page in the trash, and the pages inside it, for good. */
export class DeletePageForever extends Command.Service<DeletePageForever>()("doc-workspace/DeletePageForever", {
	args: { page: Schema.String },
	invalidates: () => [TrashTag, TreeTag],
	optimistic: ({ page }) => [ListTrash.patchAll((trash) => trash.filter((t) => t.page.id !== page))],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ page }) => docs.deleteForever(page)))
}

export class RestorePage extends Command.Service<RestorePage>()("doc-workspace/RestorePage", {
	args: { page: Schema.String },
	success: Schema.String,
	invalidates: () => [TrashTag, TreeTag],
	optimistic: ({ page }) => [ListTrash.patchAll((trash) => trash.filter((t) => t.page.id !== page))],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ page }) => docs.restorePage(page).pipe(Effect.orElseSucceed(() => page))))
}

/** Posts a comment on a thread, or a new one on the page; answers the thread. */
export class PostComment extends Command.Service<PostComment>()("doc-workspace/PostComment", {
	args: { comment: NewComment },
	success: Schema.String,
	mode: "queue",
	invalidates: () => [PagesTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ comment }) => docs.postComment(comment)))
}

/** Asks the workspace; answers the new turn's id. */
export class AskQuestion extends Command.Service<AskQuestion>()("doc-workspace/AskQuestion", {
	args: { question: Schema.String, scope: AskScope, sources: Schema.optional(AskSources), again: Schema.optional(Schema.String) },
	success: Schema.String,
	mode: "queue",
	invalidates: () => [ChatTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => (input) => Effect.map(docs.ask(input), (turn) => turn.id)))
}

/** A change of a suggestion taken or turned down; answers the conflict when the page moved under it. */
export class DecideChange extends Command.Service<DecideChange>()("doc-workspace/DecideChange", {
	args: { page: Schema.String, suggestion: Schema.String, index: Schema.Number, how: Schema.Literals(["accept", "reject"]), force: Schema.Boolean },
	success: Schema.NullOr(Schema.Literals(["edited", "gone"])),
	error: PageNotFound,
	mode: "queue",
	invalidates: () => [PagesTag],
	optimistic: ({ page, suggestion, index, how, force }) => [GetPage.patch({ id: page }, (detail) => {
		const change = detail.suggestions.find((x) => x.id === suggestion)?.changes.find((c) => c.change.index === index)
		if (change === undefined || change.decision !== "pending") return detail
		const applied = how === "accept" ? applyBlockChange(detail.page.blocks, change.change, force) : { blocks: detail.page.blocks, conflict: null }
		// a conflict changes nothing here; the answer says so
		if (applied.blocks === null) return detail
		return {
			...detail,
			page: { ...detail.page, blocks: applied.blocks },
			suggestions: detail.suggestions.map((x) => x.id !== suggestion ? x : { ...x, changes: x.changes.map((c) => (c.change.index === index ? { ...c, decision: how === "accept" ? "accepted" as const : "rejected" as const } : c)) }),
		}
	})],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => (input) => docs.decideChange(input)))
}

/** Every pending change of a suggestion, one way. */
export class SettleSuggestion extends Command.Service<SettleSuggestion>()("doc-workspace/SettleSuggestion", {
	args: { page: Schema.String, suggestion: Schema.String, how: Schema.Literals(["accept", "reject"]) },
	error: PageNotFound,
	mode: "queue",
	invalidates: () => [PagesTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => (input) => docs.settleSuggestion(input)))
}

/** Ask AI on a page: the answer, as Markdown, to a quick action (`action`) or a typed prompt. */
export class WriteWithAi extends Command.Service<WriteWithAi>()("doc-workspace/WriteWithAi", {
	args: { action: Schema.NullOr(Schema.String), prompt: Schema.String, text: Schema.String, page: Schema.String, title: Schema.String },
	success: Schema.String,
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => (input) => docs.write(input)))
}

/** Today's note, made the first time; answers its id. */
export class OpenDailyNote extends Command.Service<OpenDailyNote>()("doc-workspace/OpenDailyNote", {
	args: { section: PageSection },
	success: Schema.String,
	invalidates: () => [TreeTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => Effect.fnUntraced(function* ({ section }) {
		const date = new Date(yield* sampleClock)
		const day = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`
		const title = formatTime(date, { locale: "en" }, { weekday: "long", month: "long", day: "numeric" })
		return yield* docs.dailyNote({ day, title, section })
	})))
}

// databases: a change shows at once on the page that holds the database and on its own screen

const inPage = (id: string, change: (c: Collection) => Collection) => (detail: PageDetail): PageDetail => {
	const found = detail.collections[id]
	return found === undefined ? detail : { ...detail, collections: { ...detail.collections, [id]: change(found) } }
}
const onScreen = (change: (c: Collection) => Collection) => (detail: DatabaseDetail): DatabaseDetail => ({ ...detail, collection: change(detail.collection) })
const everywhere = (collection: string, change: (c: Collection) => Collection) => [
	GetPage.patchAll(inPage(collection, change)),
	GetDatabase.patch({ id: collection }, onScreen(change)),
]

/** Renames a database, shows another of its views, or saves its views (each with its filter, sort and fields). */
export class EditCollection extends Command.Service<EditCollection>()("doc-workspace/EditCollection", {
	args: { collection: Schema.String, title: Schema.optional(Schema.String), view: Schema.optional(Schema.String), views: Schema.optional(Schema.Array(SavedView)), automations: Schema.optional(Schema.Array(Automation)) },
	mode: "queue",
	optimistic: ({ collection, title, view, views, automations }) => everywhere(collection, (c) => ({
		...c, ...(title === undefined ? {} : { title }), ...(view === undefined ? {} : { view }), ...(views === undefined ? {} : { views }), ...(automations === undefined ? {} : { automations }),
	})),
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ collection, title, view, views, automations }) => docs.editCollection(collection, { title, view, views, automations })))
}

/** The row template New starts each record from; null: blank. */
export class SetRowDefault extends Command.Service<SetRowDefault>()("doc-workspace/SetRowDefault", {
	args: { collection: Schema.String, template: Schema.NullOr(Schema.String) },
	mode: "queue",
	invalidates: () => [PagesTag],
	optimistic: ({ collection, template }) => everywhere(collection, (c) => {
		const { rowDefault: _was, ...rest } = c
		return template === null ? rest : { ...rest, rowDefault: template }
	}),
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ collection, template }) => docs.setRowDefault(collection, template)))
}

export class AddRecord extends Command.Service<AddRecord>()("doc-workspace/AddRecord", {
	/** `set`: fields a button fills in on the new record; `template`: a row template it starts from */
	args: { collection: Schema.String, set: Schema.optional(Schema.Array(FieldSet)), template: Schema.optional(Schema.String) },
	mode: "queue",
	invalidates: () => [PagesTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ collection, set, template }) => Effect.asVoid(docs.addRecord(collection, set, template))))
}

/** The AI writes one new row from a request, following a row template when one is picked; says what it left out. */
export class GenerateRow extends Command.Service<GenerateRow>()("doc-workspace/GenerateRow", {
	args: { collection: Schema.String, request: Schema.String, template: Schema.NullOr(Schema.String) },
	success: Schema.Struct({ title: Schema.String, skipped: Schema.Array(Schema.String) }),
	error: PageNotFound,
	mode: "queue",
	invalidates: () => [PagesTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ collection, request, template }) =>
		Effect.map(docs.generateRow(collection, request, template), ({ item, skipped }) => ({ title: item.title, skipped }))))
}

/** A CSV file's rows, added to a database: how many, and which columns it left out. */
export class ImportRows extends Command.Service<ImportRows>()("doc-workspace/ImportRows", {
	/** `csv`: the file's text; `update`: rows named like existing ones change them */
	args: { collection: Schema.String, csv: Schema.String, update: Schema.Boolean },
	success: ImportedRows,
	error: PageNotFound,
	invalidates: () => [PagesTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ collection, csv, update }) =>
		docs.importRows(collection, csv, update)))
}

/** A page as one Markdown text, its databases as tables, with its title: what a phone shares. */
export class PageMarkdown extends Command.Service<PageMarkdown>()("doc-workspace/PageMarkdown", {
	args: { page: Schema.String },
	success: Schema.Struct({ title: Schema.String, markdown: Schema.String }),
	error: PageNotFound,
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ page }) => docs.pageMarkdown(page)))
}

/** One response to a database's form: a new record with its answers. */
export class SubmitForm extends Command.Service<SubmitForm>()("doc-workspace/SubmitForm", {
	args: { collection: Schema.String, view: Schema.String, values: Schema.Record(Schema.String, Value) },
	error: PageNotFound,
	invalidates: () => [PagesTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ collection, view, values }) => docs.submitForm(collection, view, values)))
}

/** Starts a row's empty page from a row template of its database: the body, and the values it hasn't got. */
export class ApplyRowTemplate extends Command.Service<ApplyRowTemplate>()("doc-workspace/ApplyRowTemplate", {
	args: { row: Schema.String, template: Schema.String },
	mode: "queue",
	invalidates: () => [PagesTag],
	// the body shows at once, with the ids the service gives it
	optimistic: ({ row, template }) => [GetPage.patch({ id: row }, (detail) => {
		const found = detail.page.row === undefined ? undefined : detail.collections[detail.page.row]?.templates?.find((t) => t.id === template)
		return found === undefined ? detail : { ...detail, page: { ...detail.page, blocks: rowTemplateBlocks(found, row) } }
	})],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ row, template }) => Effect.ignore(docs.applyRowTemplate(row, template))))
}

/** The database `page` is a row of, for the editor's button steps: they can then set its fields. */
export const buttonRowOf = (page: Pick<Page, "row" | "record">, collections: Readonly<Record<string, Collection>>) => {
	const found = page.row === undefined || page.record === undefined ? undefined : collections[page.row]
	return found === undefined ? {} : { buttonRow: { id: page.row!, title: found.title, fields: fieldsOf(found) } }
}

/**
 * What a button pressed on `page` runs: the rows its steps add, and the fields they set on the page
 * when it's a database's row; `problem` says why some couldn't run (the rest still do).
 */
export const pressButton = (steps: ReadonlyArray<ButtonStep>, page: Pick<Page, "row" | "record">, collections: Readonly<Record<string, Collection>>, now: string) => {
	const found = page.row === undefined || page.record === undefined ? undefined : collections[page.row]
	const edits = rowEdits(steps, found === undefined ? undefined : { fields: fieldsOf(found) }, { today: now.slice(0, 10), me: me.id })
	return {
		commands: [
			...steps.flatMap((step) => (step.kind === "add" ? [AddRecord.make({ collection: step.collection, set: step.set })] : [])),
			...edits.values.map(({ key, value }) => EditRecord.make({ collection: page.row!, item: page.record!.id, key, value })),
		],
		problem: edits.problem,
	}
}

export class EditRecord extends Command.Service<EditRecord>()("doc-workspace/EditRecord", {
	args: { collection: Schema.String, item: Schema.String, key: Schema.String, value: Value },
	mode: "queue",
	// what an automation set comes back with the records
	invalidates: () => [PagesTag],
	optimistic: ({ collection, item, key, value }) => everywhere(collection, (c) => ({
		...c,
		items: c.items.map((i) => (i.id !== item ? i : key === "title" ? { ...i, title: String(value ?? "") } : { ...i, values: { ...i.values, [key]: value } })),
	})),
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ collection, item, key, value }) => docs.editRecord(collection, item, key, value)))
}

/**
 * Adds a property to a database, or changes one: an AI property's fill, or pausing it. `fill`: the
 * model then writes every record's cell, and the cells say so meanwhile.
 */
export class SetProperty extends Command.Service<SetProperty>()("doc-workspace/SetProperty", {
	args: { collection: Schema.String, property: Property, fill: Schema.Boolean },
	mode: "queue",
	invalidates: () => [PagesTag],
	optimistic: ({ collection, property, fill }) => everywhere(collection, (c) => {
		const changed = withProperty(c, property)
		return fill && property.ai !== undefined ? { ...changed, items: aiWriting(changed.items, property.key) } : changed
	}),
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ collection, property, fill }) => docs.setProperty(collection, property, fill)))
}

/** The model writes every record's cell in an AI property; the cells say so meanwhile. */
export class FillAi extends Command.Service<FillAi>()("doc-workspace/FillAi", {
	args: { collection: Schema.String, key: Schema.String },
	mode: "queue",
	invalidates: () => [PagesTag],
	optimistic: ({ collection, key }) => everywhere(collection, (c) => ({ ...c, items: aiWriting(c.items, key) })),
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ collection, key }) => docs.fillAi(collection, key)))
}

/** Changes who has a page: a role, a removal, or general access. */
export class ChangeSharing extends Command.Service<ChangeSharing>()("doc-workspace/ChangeSharing", {
	args: {
		page: Schema.String,
		role: Schema.optional(Schema.Struct({ id: Schema.String, role: Schema.String })),
		remove: Schema.optional(Schema.String),
		general: Schema.optional(Schema.String),
		/** members by id, or email addresses, at a role */
		add: Schema.optional(Schema.Struct({ ids: Schema.Array(Schema.String), role: Schema.String })),
	},
	mode: "queue",
	optimistic: ({ role, remove, general, add }) => [GetPage.patchAll((detail) => ({
		...detail,
		sharing: {
			general: general ?? detail.sharing.general,
			entries: [
				...detail.sharing.entries.filter((e) => e.id !== remove).map((e) => (role !== undefined && e.id === role.id ? { ...e, role: role.role } : e)),
				...(add?.ids ?? []).filter((id) => !detail.sharing.entries.some((e) => e.id === id)).map((id) => shareEntryFor(id, add!.role)),
			],
		},
	}))],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ role, remove, general, add }) => docs.changeSharing({
		...(role === undefined ? {} : { role }), ...(remove === undefined ? {} : { remove }), ...(general === undefined ? {} : { general }), ...(add === undefined ? {} : { add }),
	})))
}

/** Puts a page on the web, changes whether search engines may list it, or takes it off. */
export class PublishPage extends Command.Service<PublishPage>()("doc-workspace/PublishPage", {
	args: { page: Schema.String, published: Schema.Boolean, indexing: Schema.Boolean },
	mode: "queue",
	invalidates: () => [PagesTag],
	// a new link's address comes from the server; taking it off and listing it change at once
	optimistic: ({ page, published, indexing }) => [GetPage.patch({ id: page }, (detail) => ({
		...detail,
		web: { ...detail.web, published: !published ? null : detail.web.published === null ? null : { ...detail.web.published, indexing } },
	}))],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ page, published, indexing }) => Effect.ignore(docs.publishPage(page, { published, indexing }))))
}

/** Asks whoever has full access on a page to let the person in. */
export class RequestAccess extends Command.Service<RequestAccess>()("doc-workspace/RequestAccess", {
	args: { page: Schema.String, role: Schema.String, note: Schema.String },
	invalidates: () => [PagesTag],
	optimistic: ({ page, role }) => [GetMyRequest.patch({ page }, () => ({ status: "asked" as const, role }))],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ page, role, note }) => docs.requestAccess(page, role, note)))
}

/** Marks the inbox's notices read, or unread again: opening one reads it. */
export class ReadNotices extends Command.Service<ReadNotices>()("doc-workspace/ReadNotices", {
	args: { ids: Schema.Array(Schema.String), read: Schema.Boolean },
	invalidates: () => [InboxTag],
	optimistic: ({ ids, read }) => [GetInbox.patch({}, (items) => items.map((i) => (ids.includes(i.id) ? { ...i, read } : i)))],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ ids, read }) => Effect.ignore(docs.readNotices(ids, read))))
}

/** Lets someone in at `role`, or declines their request (`role` null). */
export class AnswerRequest extends Command.Service<AnswerRequest>()("doc-workspace/AnswerRequest", {
	args: { request: Schema.String, role: Schema.NullOr(Schema.String) },
	invalidates: () => [PagesTag, TreeTag],
	optimistic: ({ request }) => [GetInbox.patch({}, (items) => items.filter((i) => i.access?.request !== request))],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ request, role }) => docs.answerRequest(request, role)))
}

const patchTeamspace = (id: string, change: (t: Teamspace) => Teamspace) =>
	GetWorkspace.patchAll((w) => ({ ...w, teamspaces: w.teamspaces.map((t) => (t.id === id ? change(t) : t)) }))

/** Changes a teamspace: who may find and join it, what members may do, and its members. */
export class EditTeamspace extends Command.Service<EditTeamspace>()("doc-workspace/EditTeamspace", {
	args: {
		teamspace: Schema.String,
		access: Schema.optional(TeamspaceAccess),
		pageAccess: Schema.optional(Schema.String),
		role: Schema.optional(Schema.Struct({ person: Schema.String, role: TeamspaceRole })),
		remove: Schema.optional(Schema.String),
		add: Schema.optional(Schema.String),
	},
	mode: "queue",
	invalidates: () => [TreeTag],
	optimistic: ({ teamspace, access, pageAccess, role, remove, add }) => [patchTeamspace(teamspace, (t) => ({
		...t,
		...(access === undefined ? {} : { access }),
		...(pageAccess === undefined ? {} : { pageAccess }),
		members: [
			...t.members.filter((m) => m.person !== remove).map((m) => (role !== undefined && m.person === role.person ? { ...m, role: role.role } : m)),
			...(add === undefined || t.members.some((m) => m.person === add) ? [] : [{ person: add, role: "member" as const }]),
		],
	}))],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ teamspace, ...change }) => docs.editTeamspace(teamspace, {
		...(change.access === undefined ? {} : { access: change.access }),
		...(change.pageAccess === undefined ? {} : { pageAccess: change.pageAccess }),
		...(change.role === undefined ? {} : { role: change.role }),
		...(change.remove === undefined ? {} : { remove: change.remove }),
		...(change.add === undefined ? {} : { add: change.add }),
	})))
}

/** Asks a closed teamspace's owners to let the person in. */
export class AskToJoin extends Command.Service<AskToJoin>()("doc-workspace/AskToJoin", {
	args: { teamspace: Schema.String },
	invalidates: () => [TreeTag],
	optimistic: ({ teamspace }) => [GetWorkspace.patchAll((w) => ({ ...w, asked: [...w.asked.filter((id) => id !== teamspace), teamspace] }))],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ teamspace }) => docs.askToJoin(teamspace)))
}

/** Changes how loudly the person hears about the workspace or a page, which events reach which channel, or the digest's hour. */
export class SetNotify extends Command.Service<SetNotify>()("doc-workspace/SetNotify", {
	args: { change: NotifyChange },
	mode: "queue",
	invalidates: () => [NotifyTag],
	optimistic: ({ change }) => [GetNotify.patch({}, (n) => ({
		...n,
		workspace: change.workspace ?? n.workspace,
		value: change.value ?? n.value,
		cadence: change.cadence ?? n.cadence,
		digestHour: change.digestHour ?? n.digestHour,
		pages: change.page === undefined ? n.pages
			: change.page.level === null ? n.pages.filter((p) => p.page !== change.page!.page)
			: n.pages.map((p) => (p.page === change.page!.page ? { ...p, level: change.page!.level! } : p)),
	}))],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ change }) => docs.setNotify(change)))
}

/** Why picked files couldn't be imported, in a sentence. */
export class ImportFailed extends Schema.TaggedError<ImportFailed>()("ImportFailed", { reason: Schema.String }) {}

/** A picked file: its name and bytes. */
export interface PickedBytes {
	readonly name: string
	readonly data: Uint8Array
}

const isZip = (name: string) => /\.zip$/iu.test(name)

/**
 * Imports picked files, on either host: one Markdown or CSV file is one page; a zip, or several
 * files, lands under a page of their own with its folders as pages. Answers the page.
 */
export const importPicked = (docs: Docs["Service"], files: ReadonlyArray<PickedBytes>): Effect.Effect<string, ImportFailed> => {
	const utf8 = new TextDecoder()
	const [only] = files
	if (only === undefined) return Effect.fail(new ImportFailed({ reason: "Choose a file to import." }))
	if (files.length === 1 && !isZip(only.name)) return Effect.map(docs.importFile(only.name, utf8.decode(only.data)), (page) => page.id)
	return Effect.tryPromise({
		try: () => filesIn(files),
		catch: (e) => new ImportFailed({ reason: e instanceof ZipUnreadable ? e.message : "Those files couldn’t be read." }),
	}).pipe(
		Effect.flatMap((read) => docs.importFiles(files.length === 1 ? only.name : "Imported files", read.map((file) => ({ path: file.path, text: utf8.decode(file.data) })))),
		Effect.map((page) => page.id),
	)
}

/** Files picked on a phone, read as base64 (`read: "bytes"`): see `importPicked`. */
export class ImportPicked extends Command.Service<ImportPicked>()("doc-workspace/ImportPicked", {
	args: { files: Schema.Array(Schema.Struct({ name: Schema.String, base64: Schema.String })) },
	success: Schema.String,
	error: ImportFailed,
	invalidates: () => [PagesTag, TreeTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ files }) => importPicked(docs, files.map((file) => ({ name: file.name, data: fromBase64(file.base64) })))))
}

/** A page's typeface, text size and width, shown at once. */
export class SetPageStyle extends Command.Service<SetPageStyle>()("doc-workspace/SetPageStyle", {
	args: { page: Schema.String, style: PageStyle },
	error: PageNotFound,
	mode: "queue",
	invalidates: () => [PagesTag],
	optimistic: ({ page, style }) => [GetPage.patch({ id: page }, (detail) => ({ ...detail, page: { ...detail.page, style } }))],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ page, style }) => docs.setPageStyle(page, style)))
}

/** Moves a page in the tree: into another page, or to the top of a section. The tree shows it at once. */
export class MovePage extends Command.Service<MovePage>()("doc-workspace/MovePage", {
	args: PageMove.fields,
	mode: "queue",
	optimistic: (move) => [GetWorkspace.patchAll((w) => ({ ...w, pages: movePage(w.pages, move) }))],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => (move) => docs.movePage(move)))
}
