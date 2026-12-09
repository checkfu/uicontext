import { Route } from "effect/ui"
import { Schema } from "effect"

// Every screen of the company brain has a URL. Build links with `DocWorkspaceRoute.print`, never by
// hand: under a base path (an app mounted at `/docs`) the printed URL carries it.
export const DocWorkspaceRoute = Route.union({
	/** the workspace's start page: the company wiki */
	Home: Route.make("/"),
	/** a page; `block` opens it scrolled to that block, as a citation or a backlink does */
	Page: Route.make("/pages/:id", { params: { id: Schema.String }, search: { block: Schema.optional(Schema.String) } }),
	/** a database on a page of its own, from an inline database's Open */
	Database: Route.make("/databases/:id", { params: { id: Schema.String } }),
	/** Ask, full page: answers from the workspace with their sources */
	Ask: Route.make("/ask"),
	/** Ask with a past conversation open, from the history */
	AskChat: Route.make("/ask/:chat", { params: { chat: Schema.String } }),
	/** verification reminders and mentions */
	Inbox: Route.make("/inbox"),
	/** every teamspace the person may find: the ones they're in, ones to join, ones to ask to join */
	Teamspaces: Route.make("/teamspaces"),
	/** a teamspace's members and permissions */
	Teamspace: Route.make("/teamspaces/:id", { params: { id: Schema.String } }),
	Trash: Route.make("/trash"),
	/** a Markdown or CSV file, made a page */
	Import: Route.make("/import"),
	/** what reaches the person, where and how often */
	Notifications: Route.make("/settings/notifications"),
	/** the workspace's settings, on their first tab: its AI */
	Settings: Route.make("/settings"),
	/** a tab of the settings: members, appearance */
	SettingsTab: Route.make("/settings/:tab", { params: { tab: Schema.String } }),
	/** a published page as anyone with its link reads it, with no sign-in; `page` is one under it */
	Public: Route.make("/public/:link", { params: { link: Schema.String }, search: { page: Schema.optional(Schema.String) } }),
	/** a database's form as anyone with its link fills it, with no sign-in; `view` picks one of its forms */
	Form: Route.make("/forms/:collection", { params: { collection: Schema.String }, search: { view: Schema.optional(Schema.String) } }),
	/** today's daily note: opens it, making it first if needed */
	Today: Route.make("/today"),
	NotFound: Route.make("/*"),
})
export type DocWorkspaceRoute = typeof DocWorkspaceRoute.Type

export const pageRoute = (id: string, block?: string | null) =>
	DocWorkspaceRoute.Page({ params: { id }, search: block == null ? {} : { block } })
export const pageHref = (id: string, block?: string | null) => DocWorkspaceRoute.print(pageRoute(id, block))
export const databaseRoute = (id: string) => DocWorkspaceRoute.Database({ params: { id } })
export const databaseHref = (id: string) => DocWorkspaceRoute.print(databaseRoute(id))
export const homeHref = () => DocWorkspaceRoute.print(DocWorkspaceRoute.Home())
export const trashHref = () => DocWorkspaceRoute.print(DocWorkspaceRoute.Trash())
export const importHref = () => DocWorkspaceRoute.print(DocWorkspaceRoute.Import())
export const todayHref = () => DocWorkspaceRoute.print(DocWorkspaceRoute.Today())
export const askHref = () => DocWorkspaceRoute.print(DocWorkspaceRoute.Ask())
export const askChatHref = (chat: string) => DocWorkspaceRoute.print(DocWorkspaceRoute.AskChat({ params: { chat } }))
export const inboxHref = () => DocWorkspaceRoute.print(DocWorkspaceRoute.Inbox())
export const publicRoute = (link: string, page?: string | null) =>
	DocWorkspaceRoute.Public({ params: { link }, search: page == null ? {} : { page } })
export const publicHref = (link: string, page?: string | null) => DocWorkspaceRoute.print(publicRoute(link, page))
export const notificationsHref = () => DocWorkspaceRoute.print(DocWorkspaceRoute.Notifications())
/** A tab of the settings; the first, AI, is `/settings` itself. */
export const settingsRoute = (tab: string) =>
	tab === "ai" ? DocWorkspaceRoute.Settings() : tab === "notifications" ? DocWorkspaceRoute.Notifications() : DocWorkspaceRoute.SettingsTab({ params: { tab } })
export const settingsHref = (tab = "ai") => DocWorkspaceRoute.print(settingsRoute(tab))
export const formRoute = (collection: string, view?: string | null) =>
	DocWorkspaceRoute.Form({ params: { collection }, search: view == null ? {} : { view } })
export const formHref = (collection: string, view?: string | null) => DocWorkspaceRoute.print(formRoute(collection, view))
export const teamspacesHref = () => DocWorkspaceRoute.print(DocWorkspaceRoute.Teamspaces())
export const teamspaceHref = (id: string) => DocWorkspaceRoute.print(DocWorkspaceRoute.Teamspace({ params: { id } }))

/** The sidebar's id: on a phone it is a drawer, opened from the button that leads each page's header */
export const SIDEBAR = "doc-workspace-sidebar"
