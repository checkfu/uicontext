import { Route } from "effect/ui"
import { Schema } from "effect"

// Every screen of Bots has a URL. Build links with these helpers, never by hand. What a bot's side
// panel shows is part of the URL, so a routine, a report or a bot's memory can be linked to.
export const BotsRoute = Route.union({
	/** what needs you: reports to read, cards to answer, and what runs next */
	Today: Route.make("/"),
	Directory: Route.make("/bots"),
	Bot: Route.make("/bots/:bot", { params: { bot: Schema.String } }),
	Report: Route.make("/bots/:bot/reports/:report", { params: { bot: Schema.String, report: Schema.String } }),
	Routine: Route.make("/bots/:bot/routines/:routine", { params: { bot: Schema.String, routine: Schema.String } }),
	Memory: Route.make("/bots/:bot/memory", { params: { bot: Schema.String } }),
	Skills: Route.make("/bots/:bot/skills", { params: { bot: Schema.String } }),
	Team: Route.make("/bots/:bot/team", { params: { bot: Schema.String } }),
	/** the keys and website logins a bot uses without seeing them */
	Secrets: Route.make("/bots/:bot/secrets", { params: { bot: Schema.String } }),
	/** pin, alerts and check-ins; the browser shows them in the profile */
	Settings: Route.make("/bots/:bot/settings", { params: { bot: Schema.String } }),
	/** where it works in team chat; `thread` opens one thread it answered */
	Channels: Route.make("/bots/:bot/channels", { params: { bot: Schema.String }, search: { thread: Schema.optional(Schema.String) } }),
	Group: Route.make("/groups/:group", { params: { group: Schema.String } }),
	Schedule: Route.make("/routines"),
	New: Route.make("/new"),
	NewGroup: Route.make("/new/group"),
	Connections: Route.make("/connections"),
	Usage: Route.make("/usage"),
	/** who's in the workspace, invitations, and the email domain anyone may join from */
	Members: Route.make("/members"),
	/** every turn, approval, routine run and change, without what was said */
	Activity: Route.make("/activity"),
	/** Auto Review: the switch, the team's requirement and the custom rules */
	ReviewSettings: Route.make("/settings/review"),
	/** what members may do with bots: create, share, share logins */
	PolicySettings: Route.make("/settings/policy"),
	/** an invitation link: join with your name */
	Join: Route.make("/join/:code", { params: { code: Schema.String } }),
	/** the pages bots build and keep */
	Pages: Route.make("/pages"),
	/** your messages and the bots' replies, across every conversation */
	Search: Route.make("/search", { search: { q: Schema.optional(Schema.String) } }),
	Page: Route.make("/pages/:page", { params: { page: Schema.String } }),
	NotFound: Route.make("/*"),
})
export type BotsRoute = typeof BotsRoute.Type

export const todayHref = () => BotsRoute.print(BotsRoute.Today())
export const directoryHref = () => BotsRoute.print(BotsRoute.Directory())
export const scheduleHref = () => BotsRoute.print(BotsRoute.Schedule())
export const newHref = () => BotsRoute.print(BotsRoute.New())
export const newGroupHref = () => BotsRoute.print(BotsRoute.NewGroup())
export const connectionsHref = () => BotsRoute.print(BotsRoute.Connections())
export const usageHref = () => BotsRoute.print(BotsRoute.Usage())
export const membersHref = () => BotsRoute.print(BotsRoute.Members())
export const activityHref = () => BotsRoute.print(BotsRoute.Activity())
export const reviewHref = () => BotsRoute.print(BotsRoute.ReviewSettings())
export const policyHref = () => BotsRoute.print(BotsRoute.PolicySettings())
export const joinHref = (code: string) => BotsRoute.print(BotsRoute.Join({ params: { code } }))
export const pagesHref = () => BotsRoute.print(BotsRoute.Pages())
export const searchHref = (q?: string) => BotsRoute.print(BotsRoute.Search({ search: q === undefined || q === "" ? {} : { q } }))
export const pageHref = (page: string) => BotsRoute.print(BotsRoute.Page({ params: { page } }))
export const botHref = (bot: string) => BotsRoute.print(BotsRoute.Bot({ params: { bot } }))
export const reportHref = (bot: string, report: string) => BotsRoute.print(BotsRoute.Report({ params: { bot, report } }))
export const routineHref = (bot: string, routine: string) => BotsRoute.print(BotsRoute.Routine({ params: { bot, routine } }))
export const memoryHref = (bot: string) => BotsRoute.print(BotsRoute.Memory({ params: { bot } }))
export const skillsHref = (bot: string) => BotsRoute.print(BotsRoute.Skills({ params: { bot } }))
export const teamHref = (bot: string) => BotsRoute.print(BotsRoute.Team({ params: { bot } }))
export const secretsHref = (bot: string) => BotsRoute.print(BotsRoute.Secrets({ params: { bot } }))
export const channelsHref = (bot: string, thread?: string) => BotsRoute.print(BotsRoute.Channels({ params: { bot }, search: thread === undefined ? {} : { thread } }))
export const groupHref = (group: string) => BotsRoute.print(BotsRoute.Group({ params: { group } }))

/** What a bot's side panel shows. */
export const Panel = Schema.Union([
	Schema.TaggedStruct("Profile", {}),
	Schema.TaggedStruct("Routine", { routine: Schema.String }),
	Schema.TaggedStruct("Memory", {}),
	Schema.TaggedStruct("Skills", {}),
	Schema.TaggedStruct("Team", {}),
	Schema.TaggedStruct("Secrets", {}),
	Schema.TaggedStruct("Channels", { thread: Schema.optional(Schema.String) }),
])
export type Panel = typeof Panel.Type

/** The panel a route opens, for a bot's routes. */
export const panelOf = (route: BotsRoute): Panel =>
	route._tag === "Routine" ? { _tag: "Routine", routine: route.params.routine }
		: route._tag === "Memory" ? { _tag: "Memory" }
		: route._tag === "Skills" ? { _tag: "Skills" }
		: route._tag === "Team" ? { _tag: "Team" }
		: route._tag === "Secrets" ? { _tag: "Secrets" }
		: route._tag === "Channels" ? { _tag: "Channels", ...(route.search.thread === undefined ? {} : { thread: route.search.thread }) }
		: { _tag: "Profile" }

/** The bot a route is about, if any. */
export const botOf = (route: BotsRoute) =>
	route._tag === "Bot" || route._tag === "Report" || route._tag === "Routine" || route._tag === "Memory" || route._tag === "Skills" || route._tag === "Team" || route._tag === "Secrets" || route._tag === "Settings" || route._tag === "Channels" ? route.params.bot : undefined
