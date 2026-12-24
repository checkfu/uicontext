import { Command, Query } from "effect/ui"
import { Unreachable } from "../../shared/sample.ts"
import { BotRefused } from "../domain/Bot.ts"
import { PolicyChange, PolicyView } from "../policy.ts"
import { Bots } from "../services/Bots.ts"
import { Reads } from "../../shared/Reload.ts"

// The workspace's policy, on the web and a phone. It's live, so New bot turns away a member the moment
// an admin limits who creates bots.

export class WatchPolicy extends Query.StreamService<WatchPolicy>()("bot-console/WatchPolicy", {
	success: PolicyView,
	error: Unreachable,
	tags: [Reads],
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => () => bots.policy))
}

/** One change to the policy; a refusal carries the sentence to show. */
export class ChangePolicy extends Command.Service<ChangePolicy>()("bot-console/ChangePolicy", {
	args: { change: PolicyChange },
	error: BotRefused,
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ change }) => bots.changePolicy(change)))
}
