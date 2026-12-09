import { Command } from "effect/ui"
import { Effect, Schema } from "effect"
import { PullRequestLink } from "../domain/Workspace.ts"
import { Workspaces } from "../services/Workspaces.ts"

// Where linked pull requests stand, for the chips under a message on either host. Null when the
// runner can't say (a runner without the method, a hidden tab, the host unreachable): a chip keeps
// what it showed.

export class PullRequestStatuses extends Command.Service<PullRequestStatuses>()("agent-studio/PullRequestStatuses", {
	args: { urls: Schema.Array(Schema.String) },
	success: Schema.NullOr(Schema.Array(PullRequestLink)),
}) {
	static readonly layer = this.toLayer(Workspaces.useSync((workspaces) => ({ urls }) =>
		workspaces.pullRequestStatuses === undefined || (typeof document !== "undefined" && document.hidden)
			? Effect.succeed(null)
			: workspaces.pullRequestStatuses(urls).pipe(Effect.orElseSucceed(() => null))))
}

/** How often a shown chip asks again. */
export const PULL_REQUEST_POLL = "30 seconds"

export const stateWords = { draft: "Draft", open: "Open", merged: "Merged", closed: "Closed" } as const
export const checksWords = { passed: "Checks passing", failed: "Checks failing", pending: "Checks running", none: "" } as const

/** What a screen reader hears for a chip. */
export const chipLabel = (l: PullRequestLink) =>
	`Pull request ${l.repo} #${l.number}: ${stateWords[l.state]}${checksWords[l.checks] === "" ? "" : `, ${checksWords[l.checks].toLowerCase()}`}`
