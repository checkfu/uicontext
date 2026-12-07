import { Command } from "effect/ui"
import { Effect, Schema } from "effect"
import { Unreachable } from "../../shared/sample.ts"
import { FileNotFound, FilesTag, PinnedThread } from "../domain/Design.ts"
import { Design } from "../services/Design.ts"

// The one write the phone makes, over the same `Design` service as the browser's: a comment, as a
// reply on a thread or a new thread pinned to a layer. The phone never changes the design itself.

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
