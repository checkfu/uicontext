import { Command, Component } from "effect/ui"
import { Effect, Schema } from "effect"
import type { Notice } from "./domain/Attention.ts"

export { attentionCount, type Notice, noticesBetween, titleWithCount, type Watched, type WatchedState } from "./domain/Attention.ts"

// Browser notifications for what needs a person (see domain/Attention.ts for which): ask once, from
// a press, then each notice shows as a system notification while the tab is in the background. A
// newer notice about the same thing replaces the last. Nothing happens where the browser has no
// notifications or the person said no.
//
//   RequestNotifications.make({}).pipe(Command.map((permission) => Msg.ChangedNotifications({ permission })))
//   ShowNotice.make({ notice, onlyHidden: true })

export const NotificationPermission = /* @__PURE__ */ Schema.Literals(["default", "granted", "denied", "unsupported"])
export type NotificationPermission = typeof NotificationPermission.Type

const api = () => (typeof globalThis.Notification === "function" ? globalThis.Notification : undefined)

/** Whether the browser may show notifications now: "default" until the person answers. */
export const notificationPermission = (): NotificationPermission => api()?.permission ?? "unsupported"

/** Asks the person to allow notifications; call it from a press. Answers with what they chose. */
export const RequestNotifications = /* @__PURE__ */ Command.make("Notifications.Request", { args: {} }, () =>
	Effect.promise(async (): Promise<NotificationPermission> => {
		const n = api()
		if (n === undefined) return "unsupported"
		if (n.permission !== "default") return n.permission
		return n.requestPermission().catch(() => "denied" as const)
	}))

/** Shows a notice as a system notification, if allowed; with `onlyHidden`, only while the tab is in the background. */
export const ShowNotice = /* @__PURE__ */ Command.make("Notifications.Show", {
	args: { notice: Schema.Struct({ id: Schema.String, kind: Schema.String, title: Schema.String, body: Schema.String }), onlyHidden: Schema.optional(Schema.Boolean) },
}, ({ notice, onlyHidden }) =>
	Effect.sync(() => {
		const n = api()
		if (n === undefined || n.permission !== "granted") return Component.noop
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

/** The notices, one Command each. */
export const showNotices = (notices: ReadonlyArray<Notice>, onlyHidden = true) => notices.map((notice) => ShowNotice.make({ notice, onlyHidden }))
