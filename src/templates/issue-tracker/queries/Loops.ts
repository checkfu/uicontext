import { Command, Component, Query } from "effect/ui"
import { Effect, Schema } from "effect"
import { IssueLoops, LoopChange, Loops as LoopBook } from "../domain/Loops.ts"
import { IssueRefused, IssuesTag } from "../domain/Issue.ts"
import { Loops } from "../services/Loops.ts"

export const LoopsTag = Query.Tag("issue-tracker/loops")

/** Every loop and its runs: the Loops page and screen. */
export class ListLoops extends Query.Service<ListLoops>()("issue-tracker/ListLoops", {
	success: LoopBook,
	staleTime: "30 seconds",
	tags: [LoopsTag],
}) {
	static readonly layer = this.toLayer(Loops.useSync((loops) => () => loops.state))
}

/** What ran on an issue and the loops watching it: its page. An edit to any issue can start one. */
export class ListIssueLoops extends Query.Service<ListIssueLoops>()("issue-tracker/ListIssueLoops", {
	args: { issue: Schema.String },
	success: IssueLoops,
	error: IssueRefused,
	staleTime: "30 seconds",
	tags: [LoopsTag, IssuesTag],
}) {
	static readonly layer = this.toLayer(Loops.useSync((loops) => ({ issue }) => loops.onIssue(issue)))
}

/** A change to a loop, or a run started; answers with the loop's id, or the run's. */
export class ChangeLoop extends Command.Service<ChangeLoop>()("issue-tracker/ChangeLoop", {
	args: { change: LoopChange },
	success: Schema.String,
	error: IssueRefused,
	invalidates: () => [LoopsTag],
}) {
	static readonly layer = this.toLayer(Loops.useSync((loops) => ({ change }) => loops.change(change)))
}

/** Asks for the loops again: Try again after a failed load. */
export const ReloadLoops = Command.make("issue-tracker/ReloadLoops", {}, () => Effect.as(ListLoops.invalidate(), Component.noop))
