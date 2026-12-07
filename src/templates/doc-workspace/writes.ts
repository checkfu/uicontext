import { Command } from "effect/ui"
import { Schema } from "effect"
import { ChatTag, TreeTag } from "./domain/Doc.ts"
import { GetChat } from "./queries/GetChat.ts"
import { GetWorkspace } from "./queries/GetWorkspace.ts"
import { Docs } from "./services/Docs.ts"

// Writes the browser's pages and the phone's screens both make, so both hosts run the same one.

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
