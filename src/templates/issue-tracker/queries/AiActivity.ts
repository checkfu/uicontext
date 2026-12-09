import { Command, Query } from "effect/ui"
import { Schema } from "effect"
import { AiActivity, AiActivityTag, Rating } from "../domain/AiActivity.ts"
import { IssueRefused, IssuesTag } from "../domain/Issue.ts"
import { Issues } from "../services/Issues.ts"
import { Unreachable } from "../../shared/sample.ts"

/** What the AI changed, by run, and the writes that wait for a person. */
export class GetAiActivity extends Query.Service<GetAiActivity>()("issue-tracker/GetAiActivity", {
	args: {},
	success: AiActivity,
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [AiActivityTag, IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => () => issues.aiActivity))
}

/** Puts back one change, or (`change: null`) every change of a run nobody edited since; answers what it came to. */
export class RevertAi extends Command.Service<RevertAi>()("issue-tracker/RevertAi", {
	args: { run: Schema.String, change: Schema.NullOr(Schema.String) },
	success: Schema.String,
	error: IssueRefused,
	invalidates: () => [AiActivityTag, IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => (revert) => issues.revertAi(revert)))
}

/** Runs a held write, or declines it. */
export class AnswerHeld extends Command.Service<AnswerHeld>()("issue-tracker/AnswerHeld", {
	args: { id: Schema.String, approve: Schema.Boolean },
	success: Schema.String,
	error: IssueRefused,
	invalidates: () => [AiActivityTag, IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => (answer) => issues.answerHeld(answer)))
}

/** A thumbs up or down on what a run did. */
export class RateAi extends Command.Service<RateAi>()("issue-tracker/RateAi", {
	args: { run: Schema.String, rating: Schema.NullOr(Rating) },
	error: IssueRefused,
	invalidates: () => [AiActivityTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => (rate) => issues.rateAi(rate)))
}
