import { Command, Component, Query } from "effect/ui"
import { Effect, Schema } from "effect"
import { DesignLibrary, FileNotFound, FilesTag, LibraryChange, LibraryOutcome } from "../domain/Design.ts"
import { Design } from "../services/Design.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** The team's files and folders, for the home. Always asked again on the way back, so it shows each file as last edited. */
export class GetLibrary extends Query.Service<GetLibrary>()("design-tool/GetLibrary", {
	args: {},
	success: DesignLibrary,
	error: Unreachable,
	staleTime: 0,
	tags: [Reads, FilesTag],
}) {
	static readonly layer = this.toLayer(Design.useSync((design) => () => design.library()))
}

/** Makes, renames, copies, moves, trashes, restores or deletes a file, or makes, renames or deletes a folder. */
export class ChangeLibrary extends Command.Service<ChangeLibrary>()("design-tool/ChangeLibrary", {
	args: { change: LibraryChange, at: Schema.String },
	/** a copy says how many layers lost a link on the way */
	success: LibraryOutcome,
	error: Schema.Union([FileNotFound, Unreachable]),
	invalidates: () => [FilesTag],
}) {
	static readonly layer = this.toLayer(Design.useSync((design) => ({ change, at }) => design.changeLibrary(change, at)))
}

/** Asks for the files again: Try again after a failed load. */
export const ReloadLibrary = Command.make("design-tool/ReloadLibrary", {}, () => Effect.as(GetLibrary.invalidate(), Component.noop))
