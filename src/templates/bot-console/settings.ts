import { formatTime } from "../../domain/Time.ts"
import type { NotificationPermission } from "../../Notifications.ts"
import { type Bot, timeZone } from "./domain/Bot.ts"

// What a bot's settings say, on the web and on a phone: whether its alerts reach this device, and
// when it next checks in.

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
