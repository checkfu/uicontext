import { Query } from "effect/ui"
import { Schema } from "effect"
import { Project, ProjectNotFound, ProjectsTag } from "../domain/Chat.ts"
import { Chats } from "../services/Chats.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Reads } from "../../shared/Reload.ts"

/** One project: its name, what it's for, its instructions and its files. */
export class GetProject extends Query.Service<GetProject>()("ai-chat/GetProject", {
	args: { id: Schema.String },
	success: Project,
	error: Schema.Union([ProjectNotFound, Unreachable]),
	staleTime: "30 seconds",
	tags: [Reads, ProjectsTag],
}) {
	static readonly layer = this.toLayer(Chats.useSync((chats) => ({ id }) => chats.project(id)))
}
