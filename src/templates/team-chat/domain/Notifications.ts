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

// Push to this device: the system's permission, what the reader wants pushed here, and the push
// itself. A message pushes when it would notify (its conversation's level, a mention, a keyword) and
// nothing holds it back: quiet hours, a pause, a muted conversation, or the device set to less.

/** The system's answer for this device. `unsupported`: it can't show notifications at all. */
export const PushPermission = /* @__PURE__ */ Schema.Literals(["default", "granted", "denied", "unsupported"])
export type PushPermission = typeof PushPermission.Type

/** What this device is told about: every message, or only DMs, mentions and keywords. */
export const PushWhat = /* @__PURE__ */ Schema.Literals(["all", "direct"])
export type PushWhat = typeof PushWhat.Type
export const pushWhatLabel: Record<PushWhat, string> = { all: "All new messages", direct: "Direct messages, mentions and keywords" }

export const DevicePush = /* @__PURE__ */ Schema.Struct({
	/** what the device is called in the list of the reader's devices: "This browser", "iPhone" */
	name: Schema.String,
	permission: PushPermission,
	/** the reader wants pushes here; only means something once permission is granted */
	on: Schema.Boolean,
	what: PushWhat,
	/** shows who wrote and what; off, a push says only where */
	preview: Schema.Boolean,
	/** the reader said Not now to the prompt: it doesn't ask again on its own */
	snoozed: Schema.Boolean,
})
export type DevicePush = typeof DevicePush.Type

/** Another device the reader signed in on, and whether it gets pushes. */
export const OtherDevice = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** what the reader calls it: "Work laptop", "Phone" */
	name: Schema.String,
	kind: Schema.Literals(["browser", "phone", "tablet", "desktop"]),
	on: Schema.Boolean,
	/** when it was last used */
	lastActive: Schema.String,
})
export type OtherDevice = typeof OtherDevice.Type

/** The reader's other devices, with the time to say "last used" against. */
export const OtherDevices = /* @__PURE__ */ Schema.Struct({ now: Schema.String, devices: Schema.Array(OtherDevice) })
export type OtherDevices = typeof OtherDevices.Type

export const deviceKindLabel: Record<OtherDevice["kind"], string> = { browser: "Browser", phone: "Phone app", tablet: "Tablet app", desktop: "Desktop app" }

export const Push = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** where it opens; null for the test push */
	conversation: Schema.NullOr(Schema.String),
	/** the thread it's in, when a reply */
	parent: Schema.NullOr(Schema.String),
	message: Schema.NullOr(Schema.String),
	title: Schema.String,
	body: Schema.String,
	at: Schema.String,
})
export type Push = typeof Push.Type

/** The sentence under the switch: what this device does now, and what to do when it can't. */
export const pushSentence = (device: DevicePush): string => {
	switch (device.permission) {
		case "unsupported": return "This device can’t show notifications. New messages still show in the app."
		case "denied": return "Notifications are blocked for this device. Allow them in the system’s settings, then come back."
		case "default": return "Turn on to hear about new messages when the app isn’t open."
		case "granted": return device.on ? `On: ${pushWhatLabel[device.what].toLowerCase()}.` : "Off for this device."
	}
}

/** Whether to show the prompt to turn pushes on: never asked, and not put off. */
export const shouldAskPush = (device: DevicePush): boolean => device.permission === "default" && !device.snoozed

interface PushInput {
	readonly device: DevicePush
	readonly prefs: NotificationPrefs
	readonly me: { readonly name: string; readonly timeZone?: string | undefined }
	readonly pausedUntil: string | null
	/** `push`, when set, is the conversation's own say over pushes, in place of `notify` and the device's choice */
	readonly conversation: { readonly id: string; readonly name: string; readonly kind: string; readonly notify: string; readonly muted: boolean; readonly push?: string | undefined }
	readonly message: { readonly id: string; readonly author: string; readonly body: string }
	readonly parent: string | null
	/** following the thread a reply is in */
	readonly following: boolean
	readonly now: string
}

const direct = (kind: string) => kind === "dm" || kind === "group"

/** The push a new message makes on this device, or null when it shouldn't push. */
export const pushFor = (x: PushInput): Push | null => {
	if (x.device.permission !== "granted" || !x.device.on) return null
	const level = x.conversation.push ?? x.conversation.notify
	if (x.conversation.muted || level === "nothing") return null
	if (isQuiet(x.prefs.quiet, x.now, x.me.timeZone) || (x.pausedUntil !== null && x.pausedUntil > x.now)) return null
	const named = x.message.body.includes(`@${x.me.name}`) || keywordIn(x.message.body, x.prefs.keywords) !== null
	const pointed = direct(x.conversation.kind) || named || (x.parent !== null && x.following)
	if (!pointed && (level === "mentions" || (x.conversation.push === undefined && x.device.what === "direct"))) return null
	const where = direct(x.conversation.kind) ? x.conversation.name : `#${x.conversation.name}`
	const title = direct(x.conversation.kind) ? x.message.author : `${x.message.author} in ${where}`
	return {
		id: `push-${x.message.id}`,
		conversation: x.conversation.id,
		parent: x.parent,
		message: x.message.id,
		title: x.device.preview ? (x.parent === null ? title : `${title}, in a thread`) : where,
		body: x.device.preview ? x.message.body : "New message",
		at: x.now,
	}
}
