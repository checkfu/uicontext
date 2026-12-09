import { Schema } from "effect"
import { IsoTime } from "../../../dates/DateMath.ts"
import type { SidebarSection } from "../../../Channel.core.ts"
import { formatTime } from "../../../domain/Time.ts"

// What the reader is told about: words that notify like a mention, quiet hours each night when
// nothing does, and the unread count the tab's title shows. The service applies them; these are the
// rules, the same on every host.

/** Quiet hours: every day from `from` to `to` in the reader's time zone, across midnight when `to` is earlier. */
export const QuietHours = /* @__PURE__ */ Schema.Struct({ on: Schema.Boolean, from: IsoTime, to: IsoTime })
export type QuietHours = typeof QuietHours.Type

export const NotificationPrefs = /* @__PURE__ */ Schema.Struct({
	/** words that notify like an @-mention, matched whole and in any case */
	keywords: Schema.Array(Schema.String),
	quiet: QuietHours,
	/** the unread count before the tab's title: "(3) #design-crit" */
	badge: Schema.Boolean,
})
export type NotificationPrefs = typeof NotificationPrefs.Type

export const defaultPrefs: NotificationPrefs = { keywords: [], quiet: { on: false, from: "22:00", to: "08:00" }, badge: true }

const escape = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")

// one pattern per keyword, built once: a channel's worth of messages checks each of them
const patterns = new Map<string, RegExp>()
const patternOf = (keyword: string) => {
	let found = patterns.get(keyword)
	if (found === undefined) {
		found = new RegExp(`(^|[^\\p{L}\\p{N}])${escape(keyword)}($|[^\\p{L}\\p{N}])`, "iu")
		patterns.set(keyword, found)
	}
	return found
}

/**
 * The first keyword `body` says, as written in the list; null when none. A body without the
 * keyword's letters at all skips the pattern: on a phone a channel of 50,000 messages took a second
 * to check with patterns alone.
 */
export const keywordIn = (body: string, keywords: ReadonlyArray<string>): string | null => {
	let lower: string | undefined
	return keywords.find((k) => {
		const word = k.trim()
		return word !== "" && (lower ??= body.toLowerCase()).includes(word.toLowerCase()) && patternOf(word).test(body)
	}) ?? null
}

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))

/** The wall-clock time at `now` in `timeZone`, as HH:mm. */
export const clockAt = (now: string, timeZone?: string): string =>
	formatTime(now, { locale: "en-GB", ...(timeZone === undefined ? {} : { timeZone }) }, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })

/** Whether `now` falls in the quiet hours, read in `timeZone`. */
export const isQuiet = (quiet: QuietHours, now: string, timeZone?: string): boolean => {
	if (!quiet.on || quiet.from === quiet.to) return false
	const at = minutes(clockAt(now, timeZone))
	const from = minutes(quiet.from)
	const to = minutes(quiet.to)
	return from < to ? at >= from && at < to : at >= from || at < to
}

/** How many things wait for the reader: DMs and mentions in rows they haven't muted. */
export const unreadBadge = (sections: ReadonlyArray<SidebarSection>): number =>
	[...new Map(sections.flatMap((s) => s.rows).filter((r) => r.muted !== true).map((r) => [r.id, r.mentions ?? 0])).values()].reduce((n, c) => n + c, 0)

/**
 * Whether the reader hears about new replies in a thread. They follow one they started or replied
 * in; a choice they made (Follow on someone else's, Unfollow on their own) wins over that.
 */
export const followsThread = (thread: { readonly starter: string; readonly repliers: ReadonlyArray<string> }, me: string, choice: boolean | undefined): boolean =>
	choice ?? (thread.starter === me || thread.repliers.includes(me))
