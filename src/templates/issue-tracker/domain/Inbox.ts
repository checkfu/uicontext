import { Query } from "effect/ui"
import { Schema } from "effect"

// What lands in a person's Inbox: something happened on an issue they're part of. Each notification
// names the issue, who did what, and whether it's read, snoozed or cleared.

export const NotificationKind = /* @__PURE__ */ Schema.Literals(["assigned", "mentioned", "commented", "status", "due", "triage", "reminder"])
export type NotificationKind = typeof NotificationKind.Type

export const Notification = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** the issue's key */
	issue: Schema.String,
	kind: NotificationKind,
	/** who did it: a person's id */
	actor: Schema.String,
	/** what happened, as a sentence: "Noor mentioned you in a comment" */
	text: Schema.String,
	at: Schema.String,
	read: Schema.Boolean,
	snoozedUntil: Schema.optional(Schema.String),
})
export type Notification = typeof Notification.Type

export const InboxTag = Query.Tag("issue-tracker/inbox")

const HOUR = 3_600_000

/** When a row can sleep until, from now: an hour, tomorrow morning, next Monday morning. */
export const snoozeChoices = (now: string) => {
	const at = new Date(now)
	const morning = (days: number) => {
		const d = new Date(at)
		d.setDate(d.getDate() + days)
		d.setHours(9, 0, 0, 0)
		return d.toISOString()
	}
	const untilMonday = ((8 - at.getDay()) % 7) || 7
	return [
		{ label: "An hour from now", until: new Date(at.getTime() + HOUR).toISOString() },
		{ label: "Tomorrow", until: morning(1) },
		{ label: "Next week", until: morning(untilMonday) },
	]
}
