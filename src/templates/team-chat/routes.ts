import { Route } from "effect/ui"
import { Schema } from "effect"

// Every screen of the team chat has a URL, threads included, so a link to a message opens it. On a
// phone Home, DMs, Activity and You are the tabs; a conversation and a thread are screens of their
// own. Build links with `TeamChatRoute.print`.
export const TeamChatRoute = Route.union({
	/** the conversation list on a phone; the last conversation on a wide screen */
	Home: Route.make("/"),
	/** `?m=` opens at that message and marks it, as a link to a message does */
	Conversation: Route.make("/c/:id", { params: { id: Schema.String }, search: { m: Schema.optional(Schema.String) } }),
	/** what's been shared in a conversation: images and files, narrowed by kind and by who shared */
	Files: Route.make("/c/:id/files", { params: { id: Schema.String } }),
	/** asking the assistant about a conversation, which only the reader sees; `?t=` is the thread open beside it */
	Ask: Route.make("/c/:id/ask", { params: { id: Schema.String }, search: { t: Schema.optional(Schema.String) } }),
	Thread: Route.make("/c/:id/t/:thread", { params: { id: Schema.String, thread: Schema.String }, search: { m: Schema.optional(Schema.String) } }),
	Dms: Route.make("/dms"),
	Activity: Route.make("/activity"),
	Unreads: Route.make("/unreads"),
	/** the threads the reader follows, with a reply box on each */
	Threads: Route.make("/threads"),
	Saved: Route.make("/saved"),
	Scheduled: Route.make("/scheduled"),
	/** what runs on its own: each workflow's trigger, steps and recent runs */
	Workflows: Route.make("/workflows"),
	/** building a workflow: `new` for a new one, else the workflow's id */
	Workflow: Route.make("/workflows/:id", { params: { id: Schema.String } }),
	Search: Route.make("/search", { search: { q: Schema.optional(Schema.String) } }),
	You: Route.make("/you"),
	/** keywords, quiet hours and the unread count in the tab */
	Notifications: Route.make("/you/notifications"),
	/** a DM or group DM with the people picked */
	NewMessage: Route.make("/new-message"),
	/** every channel the reader may see, to join; `?new=` opens the form for a new one with that name */
	Channels: Route.make("/channels", { search: { new: Schema.optional(Schema.String) } }),
	/** the workspace's members, teams, appearance and the reader's notifications; `/settings` is Members */
	Settings: Route.make("/settings"),
	SettingsTab: Route.make("/settings/:tab", { params: { tab: Schema.String } }),
	/** signing in by email; `out` after a sign-out */
	SignIn: Route.make("/sign-in", { search: { out: Schema.optional(Schema.String) } }),
	/** an invitation's link: sign in to join the workspace */
	Join: Route.make("/join/:token", { params: { token: Schema.String } }),
	NotFound: Route.make("/*"),
})
export type TeamChatRoute = typeof TeamChatRoute.Type

export const homeHref = () => TeamChatRoute.print(TeamChatRoute.Home())
export const newMessageHref = () => TeamChatRoute.print(TeamChatRoute.NewMessage())
export const channelsHref = () => TeamChatRoute.print(TeamChatRoute.Channels({ search: {} }))
export const conversationHref = (id: string) => TeamChatRoute.print(TeamChatRoute.Conversation({ params: { id } }))
export const filesHref = (id: string) => TeamChatRoute.print(TeamChatRoute.Files({ params: { id } }))
export const askHref = (id: string, thread?: string | null) => TeamChatRoute.print(TeamChatRoute.Ask({ params: { id }, search: thread == null ? {} : { t: thread } }))
export const threadHref = (id: string, thread: string) => TeamChatRoute.print(TeamChatRoute.Thread({ params: { id, thread } }))
/** A link to one message: it opens there, in its thread when it's a reply. */
export const messageHref = (id: string, message: string, parent?: string) =>
	TeamChatRoute.print(parent === undefined
		? TeamChatRoute.Conversation({ params: { id }, search: { m: message } })
		: TeamChatRoute.Thread({ params: { id, thread: parent }, search: { m: message } }))
export const dmsHref = () => TeamChatRoute.print(TeamChatRoute.Dms())
export const activityHref = () => TeamChatRoute.print(TeamChatRoute.Activity())
export const unreadsHref = () => TeamChatRoute.print(TeamChatRoute.Unreads())
export const threadsHref = () => TeamChatRoute.print(TeamChatRoute.Threads())
export const savedHref = () => TeamChatRoute.print(TeamChatRoute.Saved())
export const scheduledHref = () => TeamChatRoute.print(TeamChatRoute.Scheduled())
export const workflowsHref = () => TeamChatRoute.print(TeamChatRoute.Workflows())
/** Building a workflow; a new one with no id. */
export const workflowHref = (id?: string) => TeamChatRoute.print(TeamChatRoute.Workflow({ params: { id: id ?? "new" } }))
export const youHref = () => TeamChatRoute.print(TeamChatRoute.You())
export const searchHref = (q?: string) => TeamChatRoute.print(TeamChatRoute.Search({ search: q === undefined || q === "" ? {} : { q } }))
export const settingsHref = (tab?: string) => TeamChatRoute.print(tab === undefined || tab === "members" ? TeamChatRoute.Settings() : TeamChatRoute.SettingsTab({ params: { tab } }))
export const signOutHref = () => TeamChatRoute.print(TeamChatRoute.SignIn({ search: { out: "1" } }))
