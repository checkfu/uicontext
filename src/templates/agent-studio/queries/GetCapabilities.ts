import { Query } from "effect/ui"
import { Effect, Schema } from "effect"
import { Workspaces } from "../services/Workspaces.ts"

/** Which of the optional things the runner does. Each control shows only when its runner does it. */
export const Capabilities = Schema.Struct({
	chats: Schema.Boolean,
	closeChats: Schema.Boolean,
	files: Schema.Boolean,
	readFiles: Schema.Boolean,
	attachments: Schema.Boolean,
	editPullRequest: Schema.Boolean,
	aiReview: Schema.Boolean,
	rename: Schema.Boolean,
	/** where a person connects a repository, or null */
	connectHref: Schema.NullOr(Schema.String),
})
export type Capabilities = typeof Capabilities.Type

export const noCapabilities: Capabilities = { chats: false, closeChats: false, files: false, readFiles: false, attachments: false, editPullRequest: false, aiReview: false, rename: false, connectHref: null }

export class GetCapabilities extends Query.Service<GetCapabilities>()("agent-studio/GetCapabilities", {
	success: Capabilities,
	staleTime: "1 hour",
}) {
	static readonly layer = this.toLayer(Workspaces.useSync((ws) => () => Effect.succeed({
		chats: ws.openChat !== undefined,
		closeChats: ws.closeChat !== undefined,
		files: ws.listFiles !== undefined,
		readFiles: ws.readFile !== undefined,
		attachments: ws.upload !== undefined,
		editPullRequest: ws.editPullRequest !== undefined,
		aiReview: ws.reviewWithAi !== undefined,
		rename: ws.renameWorkspace !== undefined,
		connectHref: ws.connectHref ?? null,
	})))
}
