import { Command, Component } from "effect/ui"
import { Effect, Schema } from "effect"
import type { Notice } from "./domain/Attention.ts"

export { attentionCount, type Notice, noticesBetween, titleWithCount, type Watched, type WatchedState } from "./domain/Attention.ts"

// Browser notifications for what needs a person (see domain/Attention.ts for which): ask once, from
// a press, then each notice shows as a system notification while the tab is in the background. A
// newer notice about the same thing replaces the last. Nothing happens where the browser has no
// notifications or the person said no. The browser's permission can't be taken back from a page, so
// turning notifications off is kept in this browser as the person's choice, and honored here.
//
//   RequestNotifications.make({}).pipe(Command.map((permission) => Msg.ChangedNotifications({ permission })))
//   ShowNotice.make({ notice, onlyHidden: true })

export const NotificationPermission = /* @__PURE__ */ Schema.Literals(["default", "granted", "denied", "unsupported"])
export type NotificationPermission = typeof NotificationPermission.Type

const api = () => (typeof globalThis.Notification === "function" ? globalThis.Notification : undefined)

/** Whether the browser may show notifications now: "default" until the person answers. */
export const notificationPermission = (): NotificationPermission => api()?.permission ?? "unsupported"

const OFF_KEY = "uicontext.notifications.off"

/** Whether the person wants notifications in this browser: yes unless they turned them off here. */
export const notificationsWanted = (): boolean => {
	try {
		return globalThis.localStorage?.getItem(OFF_KEY) !== "1"
	} catch {
		return true
	}
}

const keepWanted = (on: boolean) => {
	try {
		if (on) globalThis.localStorage?.removeItem(OFF_KEY)
		else globalThis.localStorage?.setItem(OFF_KEY, "1")
	} catch {
		// private windows may refuse storage
	}
}

const request = async (): Promise<NotificationPermission> => {
	const n = api()
	if (n === undefined) return "unsupported"
	if (n.permission !== "default") return n.permission
	return n.requestPermission().catch(() => "denied" as const)
}

/** Asks the person to allow notifications; call it from a press. Answers with what they chose. */
export const RequestNotifications = /* @__PURE__ */ Command.make("Notifications.Request", { args: {} }, () => Effect.promise(request))

/**
 * Turns notifications on in this browser (asking for permission first, from a press) or off. Answers
 * with the browser's permission and the person's choice:
 *
 *   TurnNotifications.make({ on: true }).pipe(Command.map(({ permission, on }) => Msg.Answered({ permission, on })))
 */
export const TurnNotifications = /* @__PURE__ */ Command.make("Notifications.Turn", { args: { on: Schema.Boolean } }, ({ on }) =>
	Effect.promise(async () => {
		const permission = on ? await request() : notificationPermission()
		keepWanted(on)
		return { permission, on: notificationsWanted() }
	}))

/** Shows a notice as a system notification, if allowed; with `onlyHidden`, only while the tab is in the background. */
export const ShowNotice = /* @__PURE__ */ Command.make("Notifications.Show", {
	args: { notice: Schema.Struct({ id: Schema.String, kind: Schema.String, title: Schema.String, body: Schema.String }), onlyHidden: Schema.optional(Schema.Boolean) },
}, ({ notice, onlyHidden }) =>
	Effect.sync(() => {
		const n = api()
		if (n === undefined || n.permission !== "granted" || !notificationsWanted()) return Component.noop
		if (onlyHidden === true && typeof document !== "undefined" && document.visibilityState === "visible") return Component.noop
		try {
			const shown = new n(notice.title, { body: notice.body, tag: notice.id })
			// a press brings the tab forward; the app routes there from its own state
			shown.onclick = () => {
				globalThis.focus()
				shown.close()
			}
		} catch {
			// some browsers allow notifications only from a service worker; the tab title still counts
		}
		return Component.noop
	}))

/** Where notifications stand in this browser, in a sentence for a settings page. */
export const notificationsSentence = (permission: NotificationPermission, on: boolean): string =>
	permission === "unsupported" ? "This browser can’t show notifications. The count in the tab title still tells you."
		: permission === "denied" ? "Notifications are blocked for this site. Allow them in the browser’s site settings, then come back."
			: permission === "granted" && on ? "On. You’ll hear when something finishes, fails or needs you, while you’re in another tab."
				: "Off in this browser. The count in the tab title still tells you."

/** The notices, one Command each. */
export const showNotices = (notices: ReadonlyArray<Notice>, onlyHidden = true) => notices.map((notice) => ShowNotice.make({ notice, onlyHidden }))
