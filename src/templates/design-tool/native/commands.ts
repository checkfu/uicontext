import { Command } from "effect/ui"
import { Effect, Schema } from "effect"
import { Unreachable } from "../../shared/sample.ts"
import { Shape } from "../../../canvas/Scene.ts"
import { DesignPage, FileNotFound, FileSharing, FilesTag, FileTokens, Interaction, PinnedThread } from "../domain/Design.ts"
import { Design } from "../services/Design.ts"

// The phone's writes, over the same `Design` service as the browser's: a page's layers as they're
// edited, the instances on other pages that follow an edit to their main, a comment, as a reply on a thread or a new thread pinned to a layer, and who the file is
// shared with.

/** Adds `thread` to the file's comment threads, or replaces the one with its id. */
export class SaveThread extends Command.Service<SaveThread>()("design-tool/native/SaveThread", {
	args: { file: Schema.String, thread: PinnedThread },
	success: Schema.Void,
	error: Schema.Union([FileNotFound, Unreachable]),
	invalidates: () => [FilesTag],
}) {
	static readonly layer = this.toLayer(Design.useSync((design) => ({ file, thread }) =>
		Effect.flatMap(design.file(file), (f) =>
			design.saveThreads(file, f.threads.some((t) => t.id === thread.id) ? f.threads.map((t) => (t.id === thread.id ? thread : t)) : [...f.threads, thread]))))
}

/** Saves one page's layers once a burst of edits settles; a newer save replaces one still waiting. */
export class SavePage extends Command.Service<SavePage>()("design-tool/native/SavePage", {
	args: { file: Schema.String, page: Schema.String, shapes: Schema.Array(Shape), at: Schema.String },
	success: Schema.Void,
	error: Schema.Union([FileNotFound, Unreachable]),
	mode: "switch",
}) {
	static readonly layer = this.toLayer(Design.useSync((design) => ({ file, page, shapes, at }) =>
		Effect.andThen(Effect.sleep("700 millis"), Effect.flatMap(design.file(file), (f) =>
			Effect.asVoid(design.savePages(file, f.pages.map((p) => (p.id === page ? { ...p, shapes } : p)), f.wires, f.dev, at))))))
}

/** Saves other pages' layers at once: the instances there that followed an edit to their main. */
export class SaveFollowers extends Command.Service<SaveFollowers>()("design-tool/native/SaveFollowers", {
	args: { file: Schema.String, pages: Schema.Array(Schema.Struct({ id: Schema.String, shapes: Schema.Array(Shape) })), at: Schema.String },
	success: Schema.Void,
	error: Schema.Union([FileNotFound, Unreachable]),
	invalidates: () => [FilesTag],
}) {
	static readonly layer = this.toLayer(Design.useSync((design) => ({ file, pages, at }) =>
		Effect.flatMap(design.file(file), (f) =>
			Effect.asVoid(design.savePages(file, f.pages.map((p) => { const next = pages.find((x) => x.id === p.id); return next === undefined ? p : { ...p, shapes: next.shapes } }), f.wires, f.dev, at)))))
}

/** Keeps the file as it is now as a named version, to come back to. */
export class SaveVersion extends Command.Service<SaveVersion>()("design-tool/native/SaveVersion", {
	args: { file: Schema.String, name: Schema.String, pages: Schema.Array(DesignPage), at: Schema.String },
	success: Schema.Void,
	error: Schema.Union([FileNotFound, Unreachable]),
	invalidates: () => [FilesTag],
}) {
	static readonly layer = this.toLayer(Design.useSync((design) => ({ file, name, pages, at }) => Effect.asVoid(design.saveVersion(file, name, pages, at))))
}

/** Saves the file's prototype links. */
export class SaveWires extends Command.Service<SaveWires>()("design-tool/native/SaveWires", {
	args: { file: Schema.String, wires: Schema.Array(Interaction), at: Schema.String },
	success: Schema.Void,
	error: Schema.Union([FileNotFound, Unreachable]),
	invalidates: () => [FilesTag],
}) {
	static readonly layer = this.toLayer(Design.useSync((design) => ({ file, wires, at }) =>
		Effect.flatMap(design.file(file), (f) => Effect.asVoid(design.savePages(file, f.pages, wires, f.dev, at)))))
}

/** Saves the file's design tokens: a token a critique suggested, once accepted. */
export class SaveTokens extends Command.Service<SaveTokens>()("design-tool/native/SaveTokens", {
	args: { file: Schema.String, tokens: FileTokens },
	success: Schema.Void,
	error: FileNotFound,
	invalidates: () => [FilesTag],
}) {
	static readonly layer = this.toLayer(Design.useSync((design) => ({ file, tokens }) => design.saveTokens(file, tokens)))
}

/** Puts the file's pages in this order, under these names; a page not listed keeps its place at the end. */
export class SavePageList extends Command.Service<SavePageList>()("design-tool/native/SavePageList", {
	args: { file: Schema.String, pages: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String })), at: Schema.String },
	success: Schema.Void,
	error: Schema.Union([FileNotFound, Unreachable]),
	invalidates: () => [FilesTag],
}) {
	static readonly layer = this.toLayer(Design.useSync((design) => ({ file, pages, at }) =>
		Effect.flatMap(design.file(file), (f) => {
			const listed = pages.flatMap((p) => { const page = f.pages.find((x) => x.id === p.id); return page === undefined ? [] : [{ ...page, name: p.name }] })
			const rest = f.pages.filter((p) => !pages.some((x) => x.id === p.id))
			return Effect.asVoid(design.savePages(file, [...listed, ...rest], f.wires, f.dev, at))
		})))
}

/** Saves who the file is shared with. */
export class SaveSharing extends Command.Service<SaveSharing>()("design-tool/native/SaveSharing", {
	args: { file: Schema.String, sharing: FileSharing },
	success: Schema.Void,
	error: Schema.Union([FileNotFound, Unreachable]),
	invalidates: () => [FilesTag],
	mode: "switch",
}) {
	static readonly layer = this.toLayer(Design.useSync((design) => ({ file, sharing }) => design.saveSharing(file, sharing)))
}
