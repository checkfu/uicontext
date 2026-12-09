import { formatTime } from "../../domain/Time.ts"
import type { NotificationPermission } from "../../Notifications.ts"
import { type Bot, botModels, modelOf, timeZone } from "./domain/Bot.ts"
import { modelHint, modelNameOf } from "../../domain/ModelOffer.ts"

// What a bot's settings say, on the web and on a phone: whether its alerts reach this device, when it
// next checks in, and the model it runs on with the one it falls back on.

/** Alerts as the person meets them: on, off, blocked by the device, or a device that has none. */
export type AlertsState = "on" | "off" | "blocked" | "unsupported"

export const alertsState = (bot: Bot, permission: NotificationPermission | null): AlertsState =>
	permission === "unsupported" ? "unsupported"
		: bot.alerts === false ? "off"
		: permission === "denied" ? "blocked"
		: "on"

/** The words under the alerts switch. */
export const alertsHint = (bot: Bot, state: AlertsState) => {
	switch (state) {
		case "on": return `${bot.name}'s messages and what needs you reach this device.`
		case "off": return `${bot.name} stays quiet here. Its messages wait in the app.`
		case "blocked": return "This device blocks alerts from the app. Allow them in its settings, then try again."
		case "unsupported": return "This device can't show alerts. Messages wait in the app."
	}
}

/** "Next check-in Tue, Dec 8, 9:00 AM", or what an off rhythm means. */
export const checkInHint = (bot: Bot, locale = "en-US") =>
	(bot.checkIn ?? "off") === "off" || bot.nextCheckIn === undefined
		? `${bot.name} writes only when it has something for you.`
		: `Next check-in ${formatTime(bot.nextCheckIn, { locale, timeZone }, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}.`

/** The models a bot can run on, each with what it trades. */
export const modelChoices = () => botModels.map((m) => ({ value: m.id, label: m.name, ...(modelHint(m) === "" ? {} : { description: modelHint(m) }) }))

/** What a step falls back on when the model is overloaded: none, or any model but its own. */
export const fallbackChoices = (bot: Bot) => [
	{ value: "", label: "None", description: "A busy model fails the step" },
	...modelChoices().filter((c) => c.value !== modelOf(bot)),
]

/** The words under the model choice. */
export const modelNote = (bot: Bot) => {
	const fallback = bot.fallback === undefined ? null : modelNameOf(botModels, bot.fallback)
	return `A change reaches ${bot.name}'s next turn.${fallback === null ? "" : ` When ${modelNameOf(botModels, modelOf(bot))} is busy, it tries ${fallback}.`}`
}

/**
 * The composer's model menu: the message being written runs on the bot's own model unless the person
 * picks another for it alone. `picked` is "" for the bot's own. The button names the model the message
 * will use, and says so when it isn't the bot's.
 */
export const turnModelMenu = (bot: Bot, picked: string) => {
	const own = modelOf(bot)
	const value = picked === "" ? own : picked
	return {
		label: picked === "" || picked === own ? modelNameOf(botModels, own) : `${modelNameOf(botModels, picked)}, this message`,
		entries: [{
			_tag: "Radio" as const, group: "turn-model", label: "Model for this message", value,
			options: botModels.map((m) => ({ value: m.id, label: m.id === own ? `${m.name} (${bot.name}'s own)` : m.name, ...(modelHint(m) === "" ? {} : { description: modelHint(m) }) })),
		}],
	}
}

/** What the composer sends for a model picked from `turnModelMenu`: "" when it's the bot's own. */
export const turnModelOf = (bot: Bot, value: string) => (value === modelOf(bot) ? "" : value)
