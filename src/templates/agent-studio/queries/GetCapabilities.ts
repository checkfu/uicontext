import { Query } from "effect/ui"
import { Effect, Schema } from "effect"
import { Workspaces } from "../services/Workspaces.ts"
import { Reads } from "../../shared/Reload.ts"

/** Which of the optional things the runner does. Each control shows only when its runner does it. */
export const Capabilities = Schema.Struct({
	chats: Schema.Boolean,
	closeChats: Schema.Boolean,
	/** a chat beside the first can be renamed */
	renameChats: Schema.Boolean,
	/** a queued message can be taken back before the agent reads it */
	unqueue: Schema.Boolean,
	files: Schema.Boolean,
	readFiles: Schema.Boolean,
	/** the person edits a file and saves it as a commit on the branch */
	editFiles: Schema.Boolean,
	attachments: Schema.Boolean,
	editPullRequest: Schema.Boolean,
	/** an archived workspace can continue as a new one */
	reopen: Schema.Boolean,
	/** an open pull request's target branch can change */
	changeBase: Schema.Boolean,
	/** the person can write the squash commit message */
	commitMessage: Schema.Boolean,
	aiReview: Schema.Boolean,
	rename: Schema.Boolean,
	/** the person gives a finished turn a thumb up or down */
	feedback: Schema.Boolean,
	/** "Catch me up" on a chat */
	catchUp: Schema.Boolean,
	/** New workspace searches the repository's branches as you type */
	branchSearch: Schema.Boolean,
	/** the composer offers the repository's slash commands */
	commands: Schema.Boolean,
	/** New workspace can ask for the pull request to open as a draft */
	draftPullRequests: Schema.Boolean,
	/** a checkpoint can be restored */
	restore: Schema.Boolean,
	/** a new workspace can start from a checkpoint */
	fork: Schema.Boolean,
	/** where a person connects a repository, or null */
	connectHref: Schema.NullOr(Schema.String),
	/** the studio keeps settings: Settings shows in the sidebar */
	settings: Schema.Boolean,
	/** the runner shares a workspace by a read-only link */
	share: Schema.Boolean,
	/** the owner says who else may change a workspace */
	policy: Schema.Boolean,
	/** the runner lets outside AI tools in with grants */
	access: Schema.Boolean,
	/** each person pins, files and gives a status to workspaces in their own sidebar */
	arrange: Schema.Boolean,
	/** the runner keeps routines: Routines shows in the sidebar */
	routines: Schema.Boolean,
})
export type Capabilities = typeof Capabilities.Type

export const noCapabilities: Capabilities = { chats: false, closeChats: false, renameChats: false, unqueue: false, files: false, readFiles: false, editFiles: false, attachments: false, editPullRequest: false, reopen: false, changeBase: false, commitMessage: false, aiReview: false, rename: false, feedback: false, catchUp: false, branchSearch: false, commands: false, draftPullRequests: false, restore: false, fork: false, connectHref: null, settings: false, share: false, policy: false, access: false, arrange: false, routines: false }

export class GetCapabilities extends Query.Service<GetCapabilities>()("agent-studio/GetCapabilities", {
	success: Capabilities,
	staleTime: "1 hour",
	tags: [Reads],
}) {
	static readonly layer = this.toLayer(Workspaces.useSync((ws) => () => Effect.succeed({
		chats: ws.openChat !== undefined,
		closeChats: ws.closeChat !== undefined,
		renameChats: ws.renameChat !== undefined,
		unqueue: ws.unqueue !== undefined,
		files: ws.listFiles !== undefined,
		readFiles: ws.readFile !== undefined,
		editFiles: ws.saveFile !== undefined,
		attachments: ws.upload !== undefined,
		editPullRequest: ws.editPullRequest !== undefined,
		reopen: ws.reopen !== undefined,
		changeBase: ws.changeBase !== undefined,
		commitMessage: ws.editCommitMessage !== undefined,
		aiReview: ws.reviewWithAi !== undefined,
		rename: ws.renameWorkspace !== undefined,
		feedback: ws.rate !== undefined,
		catchUp: ws.catchUp !== undefined,
		branchSearch: ws.searchBranches !== undefined,
		commands: ws.commands !== undefined,
		draftPullRequests: ws.draftPullRequests === true,
		restore: ws.restoreCheckpoint !== undefined,
		fork: ws.forkWorkspace !== undefined,
		connectHref: ws.connectHref ?? null,
		settings: ws.settings !== undefined,
		share: ws.shareWorkspace !== undefined,
		policy: ws.setPolicy !== undefined,
		access: ws.issueGrant !== undefined,
		arrange: ws.arrange !== undefined,
		routines: ws.routines !== undefined,
	})))
}
