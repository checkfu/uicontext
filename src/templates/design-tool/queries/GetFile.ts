import { Query } from "effect/ui"
import { Schema } from "effect"
import { DesignFile, FileNotFound, FilesTag } from "../domain/Design.ts"
import { Design } from "../services/Design.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** One design file with its pages, tokens, links, comments and versions. */
export class GetFile extends Query.Service<GetFile>()("design-tool/GetFile", {
	args: { id: Schema.String },
	success: DesignFile,
	error: Schema.Union([FileNotFound, Unreachable]),
	staleTime: "5 minutes",
	tags: [Reads, FilesTag],
}) {
	static readonly layer = this.toLayer(Design.useSync((design) => ({ id }) => design.file(id)))
}
