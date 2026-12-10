import { type Bot, type ChannelThread, timeZone, workspace, type WorkspaceChannel } from "./domain/Bot.ts"
import { formatTime } from "../../domain/Time.ts"
import type { Tone } from "../../variants.ts"
import { type AutoReview, decide, mustAskOf, mustAskWords, type ReviewedAction, sampleVerdict } from "./review.ts"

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

/**
 * What a bot did with an action a channel message asked for. A member who asked answers the card in
 * the thread. An app's post has nobody behind it: the action runs, unless the team requires review.
 */
export const threadOutcome = (
	review: Pick<AutoReview, "on" | "required" | "mine" | "team">,
	bot: string,
	post: { readonly from: string; readonly app?: boolean | undefined; readonly text: string },
	action: ReviewedAction,
): ChannelThread["outcome"] => {
	const must = mustAskOf(action)
	const d = decide(review, sampleVerdict(review, action, post.text), must !== null, post.app === true)
	if (d._tag === "Card") return { state: "waiting", label: `Waiting on ${post.from}`, why: `The card waits in the thread for ${post.from}, who asked.${must === null ? "" : ` ${mustAskWords[must]} That always asks.`}` }
	if (d._tag === "Stop") {
		return d.by === "nobody_to_ask"
			? { state: "stopped", label: "Stopped: nobody to ask", why: `${post.from} posted it, so nobody could answer a card, and ${must === null ? "your team requires review" : `it always asks: ${mustAskWords[must].charAt(0).toLowerCase()}${mustAskWords[must].slice(1, -1)}`}. ${bot} didn't act.` }
			: { state: "stopped", label: d.by === "built_in_check" ? "Stopped by a built-in check" : "Stopped by Auto Review", why: d.warnings.join(" ") || `${bot} didn't act.` }
	}
	return d.by === "nobody_to_ask"
		? { state: "ran", label: "Ran with nobody to ask", why: `${post.from} posted it, so nobody could answer a card. Your team doesn't require review, so ${bot} went ahead.` }
		: { state: "ran", label: d.by === "allow_rule" ? "Allowed by your rule" : d.by === "auto_review" ? "Allowed by Auto Review" : "Ran without review", why: `${action.title}.` }
}

/** "#roastery · Roastery sheet, an app · 9:10 AM", the name in a bidi isolate so an Arabic name doesn't pull the time around it */
export const threadMeta = (t: ChannelThread) =>
	`#${t.channel} · \u2068${t.from}\u2069${t.app === true ? ", an app" : ""} · ${formatTime(t.at, { timeZone, locale: "en-US" }, { timeStyle: "short" })}`

/** The badge tone of what came of a thread. */
export const threadTone = (t: ChannelThread): Tone => (t.outcome.state === "stopped" ? "danger" : t.outcome.state === "waiting" ? "info" : "success")
