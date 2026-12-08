import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { only } from "../../../../Emit.ts"
import { localeSource } from "../../../../locale/key.ts"
import { Button } from "../../../../native/Button.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { Search } from "../../../../native/Search.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { searchResults, searchScopes, searchWords } from "../../domain/Search.ts"
import { ListIssues } from "../../queries/ListIssues.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { emptyWorkspace } from "../../domain/Workspace.ts"
import { ReloadIssues } from "../../queries/ReloadIssues.ts"
import { SearchIssues } from "../../queries/SearchIssues.ts"
import { IssueTrackerRoute } from "../../routes.ts"

// Search on a phone: the browser's search page over the same service and rules. Words find issues by
// title, description and comments; Status, Team and Assignee narrow them. A result opens on top, so
// Back returns to the search.

const SearchScreenMessage = UiSchema.TaggedEnum({
	Searched: { query: Schema.String },
	PressedResult: { id: Schema.String },
	PressedRetry: {},
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.panel, paddingTop: t.space.sm },
	failed: { flex: 1, justifyContent: "center" },
} as const))

export const SearchScreen = Native.component({
	name: "IssueSearchScreen",
	props: Schema.Struct({ query: Schema.String }),
	model: Schema.Struct({ query: Schema.String, recent: Schema.Array(Schema.String) }),
	message: SearchScreenMessage,
	reads: { theme: themeSource, locale: localeSource },
	queries: {
		hits: { query: SearchIssues, debounce: "150 millis", args: ({ model }) => { const query = searchWords(model.query); return query === undefined ? undefined : { query } } },
		issues: { query: ListIssues, args: () => ({}) },
		workspace: { query: GetWorkspace, args: () => ({}) },
	},
}).make({
	init: ($) => ({ query: $.props.query, recent: [] }),
	update: {
		Searched: ($, { query }) => {
			const q = query.trim()
			return $.evolve({ query: () => query, recent: (all) => (q === "" ? all : [q, ...all.filter((r) => r !== q)].slice(0, 5)) })
		},
		PressedResult: ($, { id }) => $.run(Router.push(IssueTrackerRoute, IssueTrackerRoute.Issue({ params: { id } })).pipe(Command.asNoop)),
		PressedRetry: ($) => $.run(ReloadIssues.make()),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const hits = h.queries.hits
		const query = model.query.trim()
		const words = searchWords(query)
		if (words !== undefined && AsyncResult.isFailure(hits)) {
			return h.view.style(s.failed).children(EmptyState(h, {
				title: "Couldn't search issues",
				hint: "Check your connection and try again.",
				actions: Button(h, { label: "Try again", onPress: SearchScreenMessage.PressedRetry() }),
			}))
		}
		const workspace = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		const waiting = AsyncResult.isInitial(h.queries.issues) || (words !== undefined && (AsyncResult.isInitial(hits) || AsyncResult.isWaiting(hits)))
		return h.view.style(s.screen).prop("testID", "search").children(Search(h, {
			key: "search",
			props: {
				query,
				results: query === "" ? [] : searchResults(query, AsyncResult.getOrElse(hits, () => []), AsyncResult.getOrElse(h.queries.issues, () => []), workspace),
				status: query === "" ? "idle" : waiting ? "loading" : "ready",
				label: "Search issues",
				placeholder: "Search issues",
				autoFocus: true,
				hint: "Titles, descriptions and comments. Narrow it with is:, team: or assignee:.",
				recent: model.recent,
				scopes: searchScopes(workspace),
			},
			onEmit: only({
				RequestedSearch: ({ query }) => SearchScreenMessage.Searched({ query }),
				RequestedOpen: ({ id }) => SearchScreenMessage.PressedResult({ id }),
			}),
		}))
	},
})
