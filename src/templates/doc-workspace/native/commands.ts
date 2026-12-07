import { Command } from "effect/ui"
import { Effect, Schema } from "effect"
import { PageSection } from "../../../domain/PageTree.ts"
import { formatTime } from "../../../domain/Time.ts"
import { sampleClock } from "../../shared/clock.ts"
import { AskScope } from "../domain/Brain.ts"
import { ChatTag, me, NewComment, PagePatch, PagesTag, TrashTag, TreeTag } from "../domain/Doc.ts"
import { GetChat } from "../queries/GetChat.ts"
import { GetPage } from "../queries/GetPage.ts"
import { GetWorkspace } from "../queries/GetWorkspace.ts"
import { ListTrash } from "../queries/ListTrash.ts"
import { Docs } from "../services/Docs.ts"

// The writes the phone's screens make, over the same `Docs` service as the browser's. Each answers
// with the service's own result; a screen maps it to its message with `Command.match`.

/** Counts the view and puts the page first among recent pages. */
export class ViewPage extends Command.Service<ViewPage>()("doc-workspace/native/ViewPage", {
	args: { id: Schema.String },
	invalidates: () => [TreeTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ id }) => docs.viewPage(id)))
}

/** Saves a change to a page's title or blocks; the page shows it at once. */
export class EditPage extends Command.Service<EditPage>()("doc-workspace/native/EditPage", {
	args: { id: Schema.String, patch: PagePatch },
	mode: "queue",
	invalidates: () => [PagesTag, TreeTag],
	optimistic: ({ id, patch }) => [
		GetPage.patch({ id }, (detail) => ({
			...detail,
			page: { ...detail.page, ...(patch.title === undefined ? {} : { title: patch.title }), ...(patch.blocks === undefined ? {} : { blocks: patch.blocks }) },
		})),
		...(patch.title === undefined ? [] : [GetWorkspace.patchAll((w) => ({ ...w, pages: w.pages.map((p) => (p.id === id ? { ...p, title: patch.title ?? p.title } : p)) }))]),
	],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ id, patch }) => Effect.ignore(docs.editPage(id, patch))))
}

/** Makes an empty page at the top of a section or inside another; answers its id. */
export class CreatePage extends Command.Service<CreatePage>()("doc-workspace/native/CreatePage", {
	args: { parent: Schema.NullOr(Schema.String), section: PageSection },
	success: Schema.String,
	invalidates: () => [TreeTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => (place) => Effect.map(docs.createPage(place), (page) => page.id)))
}

/** Moves a page and its subpages to the trash; answers the page to show instead. */
export class TrashPage extends Command.Service<TrashPage>()("doc-workspace/native/TrashPage", {
	args: { page: Schema.String },
	success: Schema.NullOr(Schema.String),
	invalidates: () => [TreeTag, TrashTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ page }) => docs.trashPage(page).pipe(Effect.orElseSucceed(() => null))))
}

/** Brings a page back from the trash; answers its id. */
export class RestorePage extends Command.Service<RestorePage>()("doc-workspace/native/RestorePage", {
	args: { page: Schema.String },
	success: Schema.String,
	invalidates: () => [TrashTag, TreeTag],
	optimistic: ({ page }) => [ListTrash.patchAll((trash) => trash.filter((t) => t.page.id !== page))],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ page }) => docs.restorePage(page).pipe(Effect.orElseSucceed(() => page))))
}

export class FavoritePage extends Command.Service<FavoritePage>()("doc-workspace/native/FavoritePage", {
	args: { page: Schema.String, favorite: Schema.Boolean },
	mode: "queue",
	optimistic: ({ page, favorite }) => [GetWorkspace.patchAll((w) => ({
		...w, favorites: favorite ? [...w.favorites.filter((f) => f !== page), page] : w.favorites.filter((f) => f !== page),
	}))],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ page, favorite }) => docs.favoritePage(page, favorite)))
}

/** Verifies a page until a time (null: with no end), or removes its verification. */
export class VerifyPage extends Command.Service<VerifyPage>()("doc-workspace/native/VerifyPage", {
	args: { page: Schema.String, until: Schema.NullOr(Schema.String), remove: Schema.Boolean, at: Schema.String },
	mode: "queue",
	invalidates: () => [PagesTag, TreeTag],
	optimistic: ({ page, until, remove, at }) => [
		GetPage.patch({ id: page }, (detail) => {
			const { verification: _, ...rest } = detail.page
			return { ...detail, page: remove ? rest : { ...rest, owner: detail.page.owner ?? me.id, verification: { by: me.id, at, until } } }
		}),
	],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ page, until, remove }) => Effect.ignore(docs.verifyPage(page, remove ? undefined : until))))
}

/** Posts a comment on a thread, or a new one on the page; answers the thread. */
export class PostComment extends Command.Service<PostComment>()("doc-workspace/native/PostComment", {
	args: { comment: NewComment },
	success: Schema.String,
	mode: "queue",
	invalidates: () => [PagesTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ comment }) => docs.postComment(comment)))
}

export class EditComment extends Command.Service<EditComment>()("doc-workspace/native/EditComment", {
	args: { comment: Schema.String, body: Schema.String },
	mode: "queue",
	invalidates: () => [PagesTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ comment, body }) => docs.editComment(comment, body)))
}

export class DeleteComment extends Command.Service<DeleteComment>()("doc-workspace/native/DeleteComment", {
	args: { comment: Schema.String },
	mode: "queue",
	invalidates: () => [PagesTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ comment }) => docs.deleteComment(comment)))
}

export class ResolveThread extends Command.Service<ResolveThread>()("doc-workspace/native/ResolveThread", {
	args: { page: Schema.String, thread: Schema.String, resolved: Schema.Boolean },
	mode: "queue",
	invalidates: () => [PagesTag],
	optimistic: ({ page, thread, resolved }) => [GetPage.patch({ id: page }, (detail) => ({
		...detail,
		threads: detail.threads.map((t) => (t.id === thread ? { ...t, resolved } : t)),
	}))],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ thread, resolved }) => docs.resolveThread(thread, resolved)))
}

/** Asks the workspace; answers the new turn's id. */
export class AskQuestion extends Command.Service<AskQuestion>()("doc-workspace/native/AskQuestion", {
	args: { question: Schema.String, scope: AskScope },
	success: Schema.String,
	mode: "queue",
	invalidates: () => [ChatTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => (input) => Effect.map(docs.ask(input), (turn) => turn.id)))
}

export class ClearChat extends Command.Service<ClearChat>()("doc-workspace/native/ClearChat", {
	invalidates: () => [ChatTag],
	optimistic: () => [GetChat.patch({}, () => [])],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => () => docs.clearChat))
}

/** Today's note, made the first time; answers its id. */
export class OpenDailyNote extends Command.Service<OpenDailyNote>()("doc-workspace/native/OpenDailyNote", {
	args: { section: PageSection },
	success: Schema.String,
	invalidates: () => [TreeTag],
}) {
	static readonly layer = this.toLayer(Docs.useSync((docs) => ({ section }) => Effect.gen(function* () {
		const date = new Date(yield* sampleClock)
		const day = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`
		const title = formatTime(date, { locale: "en" }, { weekday: "long", month: "long", day: "numeric" })
		return yield* docs.dailyNote({ day, title, section })
	})))
}
