import { Route } from "effect/ui"
import { Schema } from "effect"

// Every screen of the issue tracker has a URL. Build links with `IssueTrackerRoute.print`, never by
// hand: under a base path (an app mounted at `/tracker`) the printed URL carries it.
export const IssueTrackerRoute = Route.union({
	/** the first saved view, across teams */
	Issues: Route.make("/"),
	View: Route.make("/views/:view", { params: { view: Schema.String } }),
	/** one team's issues, in the first saved view or another */
	Team: Route.make("/teams/:team", { params: { team: Schema.String } }),
	TeamView: Route.make("/teams/:team/views/:view", { params: { team: Schema.String, view: Schema.String } }),
	/** the signed-in person's issues: assigned, created, subscribed */
	MyIssues: Route.make("/my-issues"),
	MyView: Route.make("/my-issues/:view", { params: { view: Schema.String } }),
	Issue: Route.make("/issues/:id", { params: { id: Schema.String } }),
	Inbox: Route.make("/inbox"),
	Triage: Route.make("/triage"),
	Cycles: Route.make("/cycles"),
	Cycle: Route.make("/cycles/:id", { params: { id: Schema.String } }),
	Projects: Route.make("/projects"),
	Project: Route.make("/projects/:id", { params: { id: Schema.String } }),
	/** agents that work on their own: on a schedule, or when an issue, project or cycle changes */
	Loops: Route.make("/loops"),
	/** every project between its start and target, with what holds up what */
	Roadmap: Route.make("/roadmap"),
	Initiatives: Route.make("/initiatives"),
	Initiative: Route.make("/initiatives/:id", { params: { id: Schema.String } }),
	/** the documents a team keeps on its own; the first team's when `team` is left out */
	/** a team's numbers: closed per week, cycle time, workload; the first team's when `team` is left out */
	Insights: Route.make("/insights", { search: { team: Schema.optional(Schema.String) } }),
	/** what ships together: each pipeline's releases by stage */
	Releases: Route.make("/releases"),
	/** one release: its stage, days, issues and notes */
	Release: Route.make("/releases/:id", { params: { id: Schema.String } }),
	/** what the person starred, to reorder or take off */
	Favorites: Route.make("/favorites"),
	/** new issues closed before they were created, kept to pick up again */
	IssueDrafts: Route.make("/drafts"),
	/** what the AI drafted for you from a page and you haven't settled */
	Drafts: Route.make("/ai-drafts"),
	/** one team's week, written up: what shipped, what's in flight, what needs attention */
	Digest: Route.make("/digest", { search: { team: Schema.optional(Schema.String) } }),
	/** the customers, with what they pay and how many requests they made */
	Customers: Route.make("/customers"),
	/** what customers keep asking for, grouped into themes */
	Themes: Route.make("/customers/themes"),
	/** one customer: who looks after them and everything they asked for */
	Customer: Route.make("/customers/:id", { params: { id: Schema.String } }),
	Documents: Route.make("/documents", { search: { team: Schema.optional(Schema.String) } }),
	Document: Route.make("/documents/:id", { params: { id: Schema.String } }),
	/** questions about the workspace, or one issue, cycle or project (`scope` and `ref`); `chat` opens a past one */
	Ask: Route.make("/ask", { search: { scope: Schema.optional(Schema.String), ref: Schema.optional(Schema.String), chat: Schema.optional(Schema.String) } }),
	/** issues whose words match `q`, narrowed by is:, team: and assignee: */
	Search: Route.make("/search", { search: { q: Schema.optional(Schema.String) } }),
	/** members and invitations; the other tabs are `/settings/notifications`, `/settings/keys` and `/settings/import` */
	Settings: Route.make("/settings"),
	SettingsTab: Route.make("/settings/:tab", { params: { tab: Schema.String } }),
	/** signing in by email; `out` after a sign-out */
	SignIn: Route.make("/sign-in", { search: { out: Schema.optional(Schema.String) } }),
	/** an invitation's link */
	Join: Route.make("/join/:token", { params: { token: Schema.String } }),
	NotFound: Route.make("/*"),
})
export type IssueTrackerRoute = typeof IssueTrackerRoute.Type

/** Which issues a list page shows: everyone's, one team's, or the signed-in person's. */
export const IssueScope = Schema.Union([
	Schema.TaggedStruct("All", {}),
	Schema.TaggedStruct("Team", { team: Schema.String }),
	Schema.TaggedStruct("Mine", {}),
])
export type IssueScope = typeof IssueScope.Type

/** My issues' tabs are the saved views whose ids start with this. */
export const MINE = "my-"

/** The route of saved view `view` in `scope`: the scope's own address for its first view. */
export const viewRoute = (scope: IssueScope, view: string, first: string | undefined): IssueTrackerRoute => {
	switch (scope._tag) {
		case "All": return view === first ? IssueTrackerRoute.Issues() : IssueTrackerRoute.View({ params: { view } })
		case "Team": return view === first ? IssueTrackerRoute.Team({ params: { team: scope.team } }) : IssueTrackerRoute.TeamView({ params: { team: scope.team, view } })
		case "Mine": return view === first ? IssueTrackerRoute.MyIssues() : IssueTrackerRoute.MyView({ params: { view } })
	}
}

export const viewHref = (view: string, first: string | undefined, scope: IssueScope = { _tag: "All" }) => IssueTrackerRoute.print(viewRoute(scope, view, first))
export const documentHref = (id: string) => IssueTrackerRoute.print(IssueTrackerRoute.Document({ params: { id } }))
export const customerHref = (id: string) => IssueTrackerRoute.print(IssueTrackerRoute.Customer({ params: { id } }))
export const issueHref = (id: string) => IssueTrackerRoute.print(IssueTrackerRoute.Issue({ params: { id } }))
/** Ask about the workspace, or one issue, cycle or project; with `chat`, that chat. */
export const askRoute = (scope: { readonly kind: string; readonly ref: string }, chat: string | null = null) =>
	IssueTrackerRoute.Ask({ search: { ...(scope.kind === "workspace" ? {} : { scope: scope.kind, ref: scope.ref }), ...(chat === null ? {} : { chat }) } })
export const askHref = (scope: { readonly kind: string; readonly ref: string }, chat: string | null = null) => IssueTrackerRoute.print(askRoute(scope, chat))
export const searchRoute = (q: string) => IssueTrackerRoute.Search({ search: q.trim() === "" ? {} : { q } })

/** The sidebar's id: on a phone it is a drawer, opened from the button that leads each page's header */
export const SIDEBAR = "issue-tracker-sidebar"
