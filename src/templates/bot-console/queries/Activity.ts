import { Command, Component, Query } from "effect/ui"
import { Effect, Schema } from "effect"
import { AuditEntry } from "../../../domain/Audit.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Bots } from "../services/Bots.ts"

/** What happened in the workspace, newest first, without what was said. Read fresh each time the log opens. */
export class GetActivity extends Query.Service<GetActivity>()("bot-console/GetActivity", {
	success: Schema.Array(AuditEntry),
	error: Unreachable,
	staleTime: "5 seconds",
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => () => bots.activity))
}

/** Reads the log again, as after a failed load. */
export const ReloadActivity = Command.make("bot-console/ReloadActivity", {}, () => Effect.as(GetActivity.invalidate(), Component.noop))
