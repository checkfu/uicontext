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
	if (!inWorkspace(bot)) return bot.locked === undefined ? `Add ${bot.name} to ${workspace.name} so people can mention it and bring it into channels.` : `${bot.name} isn't in ${workspace.name}.`
	const joined = channelRowsOf(bot).filter((r) => r.joined)
	if (joined.length === 0) return `In ${workspace.name}, in no channels yet. People can still mention ${bot.name} in direct messages.`
	const list = (rows: ReadonlyArray<ChannelRow>) => {
		const names = rows.map((r) => `#${r.name}`)
		return names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`
	}
	const all = joined.filter((r) => r.answersAll)
	const answers = all.length === 0 ? "Answers when mentioned."
		: all.length === joined.length ? "Answers every message."
		: `Answers every message in ${list(all)}, and elsewhere when mentioned.`
	return `In ${list(joined)}. ${answers}`
}
