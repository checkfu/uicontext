import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { only } from "../../../../Emit.ts"
import { QueryView } from "../../../../QueryView.ts"
import { Search } from "../../../../Search.ts"
import { sx } from "../../../../Sx.ts"
import { space } from "../../../../tokens.stylex.ts"
import { commandOf, navigationCommands } from "../../commands.ts"
import { PageEvents } from "../../components/scope.ts"
import { TrackerCommands } from "../../components/TrackerCommands.ts"
import { searchResults, searchScopes, searchWords } from "../../domain/Search.ts"
import { emptyWorkspace, type Workspace } from "../../domain/Workspace.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ListIssues } from "../../queries/ListIssues.ts"
import { ListViews } from "../../queries/ListViews.ts"
import { ReloadIssues } from "../../queries/ReloadIssues.ts"
import { SearchIssues } from "../../queries/SearchIssues.ts"
import { IssueTrackerRoute, searchRoute, SIDEBAR } from "../../routes.ts"
import { IssuesLive } from "../../services/Issues.ts"

// `/search?q=`: issues whose title, description or comments match, from the same search as the
// command menu, with the words around each match. is:, team: and assignee: narrow it, and alone list
// every issue they allow. The query lives in the URL, so Back returns to it.

const SearchPageMessage = UiSchema.TaggedEnum({
	Searched: { query: Schema.String },
	PressedResult: { id: Schema.String },
	ClickedRetry: {},
	RequestedCommand: { id: Schema.String },
})

const styles = stylex.create({
	body: { display: "flex", flexDirection: "column", flexGrow: 1, minHeight: 0, width: "100%", maxWidth: 880, marginInline: "auto", padding: space.md, boxSizing: "border-box" },
})


export const SearchPageNoDeps = Html.component({
	name: "IssueSearchPage",
	props: Schema.Struct({ query: Schema.String, now: Schema.String }),
	model: Schema.Struct({ recent: Schema.Array(Schema.String) }),
	message: SearchPageMessage,
	events: PageEvents,
	queries: {
		hits: { query: SearchIssues, debounce: "150 millis", args: ({ props }) => { const query = searchWords(props.query); return query === undefined ? undefined : { query } } },
		issues: { query: ListIssues, args: () => ({}) },
		views: { query: ListViews, args: () => ({}) },
		workspace: { query: GetWorkspace, args: () => ({}) },
	},
}).make({
	init: () => ({ recent: [] }),
	update: {
		Searched: ($, { query }) => $.evolve({ recent: (all) => (query.trim() === "" ? all : [query.trim(), ...all.filter((q) => q !== query.trim())].slice(0, 5)) })
			.run(Router.replace(IssueTrackerRoute, searchRoute(query)).pipe(Command.asNoop)),
		PressedResult: ($, { id }) => $.run(Router.push(IssueTrackerRoute, IssueTrackerRoute.Issue({ params: { id } })).pipe(Command.asNoop)),
		ClickedRetry: ($) => $.run(ReloadIssues.make()),
		RequestedCommand: ($, { id }) => {
			const command = commandOf(id)
			switch (command?._tag) {
				case "go": return $.run(Router.push(IssueTrackerRoute, command.route).pipe(Command.asNoop))
				case "create": return $.emit(PageEvents.RequestedCreate({ values: {} }))
				case "shortcuts": return $.emit(PageEvents.RequestedShortcuts())
				default: return $.model
			}
		},
	},
	view: (h, model) => {
		const query = h.props.query
		const words = searchWords(query)
		const issues = AsyncResult.getOrElse(h.queries.issues, () => [])
		const hits = h.queries.hits
		const workspace = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		const results = searchResults(query, AsyncResult.getOrElse(hits, () => []), issues, workspace.states)
		const waiting = AsyncResult.isInitial(h.queries.issues) || (words !== undefined && (AsyncResult.isInitial(hits) || AsyncResult.isWaiting(hits)))
		// the search couldn't run: say so where the results go, with a way to run it again
		const failed = words !== undefined && AsyncResult.isFailure(hits)
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Search" }] }),
			h.div.attrs(sx(styles.body)).children(failed
				? QueryView(h, hits, { label: "Searching", fill: true, copy: { Unreachable: "Couldn’t search issues." }, retry: SearchPageMessage.ClickedRetry(), ready: () => null })
				: Search(h, {
					props: {
						query,
						results: query.trim() === "" ? [] : results,
						status: query.trim() === "" ? "idle" : waiting ? "loading" : "ready",
						label: "Search issues",
						placeholder: "Search issues",
						autoFocus: true,
						hint: "Titles, descriptions and comments. Narrow it with is:, team: or assignee:.",
						recent: model.recent,
						scopes: searchScopes(workspace.states),
						agentId: "issue-tracker-search",
					},
					onEmit: only({
						RequestedSearch: ({ query }) => SearchPageMessage.Searched({ query }),
						RequestedOpen: ({ id }) => SearchPageMessage.PressedResult({ id }),
					}),
				})),
			TrackerCommands(h, {
				commands: navigationCommands(issues, AsyncResult.getOrElse(h.queries.views, () => []), workspace, h.props.now),
				onCommand: (id) => SearchPageMessage.RequestedCommand({ id }),
			}),
		)
	},
})

export const SearchPage = SearchPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(SearchIssues.layer, ListIssues.layer, ListViews.layer, GetWorkspace.layer).pipe(Layer.provide(IssuesLive)),
))
