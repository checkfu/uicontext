import { type Bot, workspace, type WorkspaceChannel } from "./domain/Bot.ts"

// Where a bot works in team chat, for the web panel and the phone screen alike: whether it's in
// the workspace, and for each channel whether it's in it and answers every message there.

export interface ChannelRow extends WorkspaceChannel {
	readonly joined: boolean
	readonly answersAll: boolean
}

/** Whether the bot is in the team chat workspace. */
export const inWorkspace = (bot: Bot) => bot.connections.includes("chat")

/** The workspace's channels, in its own order, so a row stays put as the bot joins or leaves it. */
export const channelRowsOf = (bot: Bot): ReadonlyArray<ChannelRow> =>
	workspace.channels.map((c): ChannelRow => ({ ...c, joined: bot.where.includes(`#${c.name}`), answersAll: (bot.answersAll ?? []).includes(c.name) }))

/** "In #leads and #orders. Answers when mentioned.", or how to start. */
export const channelsSummary = (bot: Bot) => {
	if (!inWorkspace(bot)) return `Add ${bot.name} to ${workspace.name} so people can mention it and bring it into channels.`
	const joined = channelRowsOf(bot).filter((r) => r.joined)
	if (joined.length === 0) return `In ${workspace.name}, in no channels yet. People can still mention ${bot.name} in direct messages.`
	const names = joined.map((r) => `#${r.name}`)
	const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`
	return `In ${list}. Answers when mentioned${joined.some((r) => r.answersAll) ? ", or every message where it's set to" : ""}.`
}
