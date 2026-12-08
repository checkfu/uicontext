import { Schema } from "effect"

// What other people do in the workspace while the reader looks, as the backend pushes it. The app
// listens with one Subscription and refetches what each event touches, so a teammate's reply shows on
// the issue and in the Inbox without a reload.

export const TrackerEvent = /* @__PURE__ */ Schema.Union([
	/** someone commented on an issue */
	Schema.TaggedStruct("Commented", { issue: Schema.String, actor: Schema.String }),
	/** someone changed an issue's fields */
	Schema.TaggedStruct("Changed", { issue: Schema.String, actor: Schema.String }),
	/** a notification arrived for the reader */
	Schema.TaggedStruct("Notified", { notification: Schema.String }),
])
export type TrackerEvent = typeof TrackerEvent.Type
