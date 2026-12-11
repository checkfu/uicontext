import { Route } from "effect/ui"
import { Schema } from "effect"
import type { SidebarLayout } from "../../domain/SidebarLayout.ts"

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
	/** every project, in the projects list's first saved view or `view` */
	Projects: Route.make("/projects", { search: { view: Schema.optional(Schema.String) } }),
	Project: Route.make("/projects/:id", { params: { id: Schema.String } }),
	/** every saved view, the issues' or (`tab`) the projects' */
	Views: Route.make("/views", { search: { tab: Schema.optional(Schema.Literals(["projects"])) } }),
	/** what the person starred, to reorder or take off */
	Favorites: Route.make("/favorites"),
	/** new issues closed before they were created, kept to pick up again */
	IssueDrafts: Route.make("/drafts"),
	/** finished issues put away by hand, each with Unarchive */
	Archive: Route.make("/archive"),
	/** deleted issues and projects, restorable for 30 days */
	Deleted: Route.make("/archive/deleted"),
	/** questions about the workspace, or one issue, cycle or project (`scope` and `ref`); `chat` opens a past one */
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

/** The projects list in saved view `view`: the plain address for its first view. */
export const projectsRoute = (view: string, first: string | undefined): IssueTrackerRoute =>
	IssueTrackerRoute.Projects(view === first ? {} : { search: { view } })

export const viewHref = (view: string, first: string | undefined, scope: IssueScope = { _tag: "All" }) => IssueTrackerRoute.print(viewRoute(scope, view, first))
export const issueHref = (id: string) => IssueTrackerRoute.print(IssueTrackerRoute.Issue({ params: { id } }))
export const searchRoute = (q: string) => IssueTrackerRoute.Search({ search: q.trim() === "" ? {} : { q } })

/** The sidebar's id: on a phone it is a drawer, opened from the button that leads each page's header */
export const SIDEBAR = "issue-tracker-sidebar"

/**
 * The sidebar before the person changes it: Triage only while it has issues; Archive and Settings
 * wait in Customize sidebar (Settings is also in the account menu, and both are in Mod+K).
 */
export const defaultSidebar: SidebarLayout = { show: { triage: "badged", archive: "never", settings: "never" } }
