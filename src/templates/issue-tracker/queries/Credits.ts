import { Command, Query } from "effect/ui"
import { CreditChange, Credits as CreditBook, CreditsTag } from "../domain/Credits.ts"
import { IssueRefused } from "../domain/Issue.ts"
import { Credits } from "../services/Credits.ts"
import { Unreachable } from "../../shared/sample.ts"

/** The workspace's AI credits: grants, reload, spend limits, switches and what was spent. */
export class GetCredits extends Query.Service<GetCredits>()("issue-tracker/GetCredits", {
	args: {},
	success: CreditBook,
	error: Unreachable,
	staleTime: "5 seconds",
	tags: [CreditsTag],
}) {
	static readonly layer = this.toLayer(Credits.useSync((credits) => () => credits.credits))
}

/** An admin's change to the credits; refused with a sentence. */
export class ChangeCredits extends Command.Service<ChangeCredits>()("issue-tracker/ChangeCredits", {
	args: { change: CreditChange },
	error: IssueRefused,
	invalidates: () => [CreditsTag],
}) {
	static readonly layer = this.toLayer(Credits.useSync((credits) => ({ change }) => credits.change(change)))
}
