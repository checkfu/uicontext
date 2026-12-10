import { Route } from "effect/ui"
import { Schema } from "effect"

// Every screen of the agent studio has a URL. Build links with `StudioRoute.print`, never by hand:
// under a base path the printed URL carries it.

export const Pane = Schema.Literals(["changes", "checks", "terminal", "browser", "files", "history", "tasks", "pages"])
export type Pane = typeof Pane.Type

export const StudioRoute = Route.union({
	/** start a workspace; on a phone, the list of workspaces */
	Home: Route.make("/"),
	/** one workspace: the conversation, and `pane` beside it (on a phone, instead of it) */
	Workspace: Route.make("/w/:id", { params: { id: Schema.String }, search: { pane: Schema.optional(Pane) } }),
	/** pages the agents made: every workspace's, or one's (`workspace`); `artifact` (`<workspace>/<name>`) opens one */
	Artifacts: Route.make("/artifacts", { search: { workspace: Schema.optional(Schema.String), artifact: Schema.optional(Schema.String) } }),
	/** prompts an agent runs on a schedule or on an event; `routine` opens one (on a phone, its own screen) */
	Routines: Route.make("/routines", { search: { routine: Schema.optional(Schema.String) } }),
	/** the pull requests someone asked you to review, and the ones your workspaces opened */
	Reviews: Route.make("/reviews"),
	/** tokens and cost by model and by workspace */
	Usage: Route.make("/usage"),
	/** each repository's setup, environment and spend; saved prompts; connected apps */
	Settings: Route.make("/settings"),
	/** a workspace shared by link: its chats and change, read-only */
	Shared: Route.make("/s/:token", { params: { token: Schema.String } }),
	NotFound: Route.make("/*"),
})
export type StudioRoute = typeof StudioRoute.Type

/** the frame's sidebar: on a phone it's a drawer, and each page's header row opens it or leads back */
export const SIDEBAR = "agent-studio-sidebar"

export const homeHref = () => StudioRoute.print(StudioRoute.Home())
export const artifactsHref = (workspace?: string) => StudioRoute.print(StudioRoute.Artifacts({ search: workspace === undefined ? {} : { workspace } }))
export const artifactHref = (workspace: string, name: string) => StudioRoute.print(StudioRoute.Artifacts({ search: { artifact: `${workspace}/${name}` } }))
export const routinesHref = (routine?: string) => StudioRoute.print(StudioRoute.Routines({ search: routine === undefined ? {} : { routine } }))
export const reviewsHref = () => StudioRoute.print(StudioRoute.Reviews())
export const usageHref = () => StudioRoute.print(StudioRoute.Usage())
export const settingsHref = () => StudioRoute.print(StudioRoute.Settings())
export const sharedHref = (token: string) => StudioRoute.print(StudioRoute.Shared({ params: { token } }))
export const workspaceRoute = (id: string, pane?: Pane) => StudioRoute.Workspace({ params: { id }, search: pane === undefined ? {} : { pane } })
export const workspaceHref = (id: string, pane?: Pane) => StudioRoute.print(workspaceRoute(id, pane))

/** Where the studio lives on the web; a link there, or with the app's own scheme, opens the app at its path. */
export const STUDIO_ORIGIN = "https://studio.example"
export const STUDIO_SCHEME = "studio:"

/**
 * The path a link opens in the studio, or null when it isn't the studio's: `studio://w/w1?pane=changes`
 * and `https://studio.example/w/w1?pane=changes` both open "/w/w1?pane=changes".
 */
export const linkPath = (url: string): string | null => {
	const rest = url.startsWith(`${STUDIO_SCHEME}//`) ? url.slice(STUDIO_SCHEME.length + 2) : url.startsWith(`${STUDIO_ORIGIN}/`) || url === STUDIO_ORIGIN ? url.slice(STUDIO_ORIGIN.length + 1) : null
	return rest === null ? null : `/${rest.split("#")[0]!}`
}
