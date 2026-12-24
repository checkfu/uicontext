import { Command, Component, Query } from "effect/ui"
import { Effect } from "effect"
import { ActivityLog } from "../activity.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Bots } from "../services/Bots.ts"
import { Reads } from "../../shared/Reload.ts"

/** What happened in the workspace, newest first, without what was said. Read fresh each time the log opens. */
export class GetActivity extends Query.Service<GetActivity>()("bot-console/GetActivity", {
	success: ActivityLog,
	error: Unreachable,
	staleTime: "5 seconds",
	tags: [Reads],
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => () => bots.activity))
}

/** Reads the log again, as after a failed load. */
export const ReloadActivity = Command.make("bot-console/ReloadActivity", {}, () => Effect.as(GetActivity.invalidate(), Component.noop))
