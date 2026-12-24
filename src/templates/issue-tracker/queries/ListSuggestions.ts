import { Query } from "effect/ui"
import { Schema } from "effect"
import { Unreachable } from "../../shared/sample.ts"
import { SuggestionsTag, TriageSuggestion } from "../domain/Suggestions.ts"
import { IssuesTag } from "../domain/Issue.ts"
import { Issues } from "../services/Issues.ts"
import { Reads } from "../../shared/Reload.ts"

/** What the model suggests for every issue waiting in triage. */
export class ListSuggestions extends Query.Service<ListSuggestions>()("issue-tracker/ListSuggestions", {
	args: {},
	success: Schema.Array(TriageSuggestion),
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, SuggestionsTag, IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => () => issues.suggestions))
}
