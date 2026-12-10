import { Command, Component, Query } from "effect/ui"
import { Effect, Schema } from "effect"
import { HandoffAsk } from "../../../domain/Handoff.ts"
import { CreditsTag } from "../domain/Credits.ts"
import { HandoffOptions, HandoffTag, HandoffWork } from "../domain/Handoff.ts"
import { IssueNotFound, IssueRefused, IssuesTag, meActor } from "../domain/Issue.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Credits } from "../services/Credits.ts"
import { GetIssue } from "./GetIssue.ts"
import { Issues } from "../services/Issues.ts"

/** The agents the workspace's other apps offer, and the repositories a coding agent may work in. */
export class GetHandoffOptions extends Query.Service<GetHandoffOptions>()("issue-tracker/GetHandoffOptions", {
	args: {},
	success: HandoffOptions,
	error: Unreachable,
	staleTime: "5 minutes",
	tags: [HandoffTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => () => issues.handoffOptions))
}

/** The issue's latest hand-off to another app's agent, or null. */
export class GetHandoff extends Query.Service<GetHandoff>()("issue-tracker/GetHandoff", {
	args: { id: Schema.String },
	success: Schema.NullOr(HandoffWork),
	error: IssueNotFound,
	staleTime: "30 seconds",
	tags: [HandoffTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ id }) => issues.handoff(id)))
}

/** Reads the hand-off again, and the issue with it (its pull request links back once opened). */
export const RefreshHandoff = Command.make("issue-tracker/RefreshHandoff", { args: { id: Schema.String } }, ({ id }) =>
	Effect.as(Effect.all([GetHandoff.invalidate({ id }), GetIssue.invalidate({ id })]), Component.noop))

/** Hands the issue to another app's agent (drawing on delegation credits), writes to it while it works, or stops it. */
export class ChangeHandoff extends Command.Service<ChangeHandoff>()("issue-tracker/ChangeHandoff", {
	args: {
		issue: Schema.String,
		change: Schema.Union([
			Schema.TaggedStruct("Hand", { ask: HandoffAsk }),
			Schema.TaggedStruct("Prompt", { body: Schema.String }),
			Schema.TaggedStruct("Stop", {}),
		]),
	},
	error: Schema.Union([IssueRefused, IssueNotFound]),
	invalidates: () => [HandoffTag, IssuesTag, CreditsTag],
}) {
	static readonly layer = this.toLayer(Effect.gen(function* () {
		const issues = yield* Issues
		const credits = yield* Credits
		return ({ issue, change }) =>
			change._tag === "Hand"
				? Effect.andThen(credits.spend({ feature: "delegation", person: meActor.id }), issues.handOff(issue, change.ask))
				: issues.changeHandoff(issue, change)
	}))
}
