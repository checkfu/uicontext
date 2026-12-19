import { Html } from "effect/ui/html"
import { AsyncResult } from "effect/reactivity"
import { only } from "../../../Emit.ts"
import { Inbox } from "../../../Inbox.ts"
import { localeOf } from "../../../Locale.ts"
import { timeZone } from "../../shared/clock.ts"
import { snoozeChoices } from "../domain/Inbox.ts"
import { emptyWorkspace } from "../domain/Workspace.ts"
import { notificationItems, NotificationsLogic, NotificationsMessage } from "../notifications.ts"

/** The inbox's notifications in the browser; what they do is in notifications.ts. */
export const Notifications = Html.component(NotificationsLogic).make({
	view: (h, model) => {
		const { now } = h.props
		const items = notificationItems(AsyncResult.getOrElse(h.queries.inbox, () => []), AsyncResult.getOrElse(h.queries.issues, () => []), model, AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace).states)
		return Inbox(h, {
			key: "inbox",
			props: {
				label: "Inbox", agentId: "issue-tracker-inbox", items, now, snoozeChoices: snoozeChoices(now), arrange: true, locale: localeOf(h, undefined) ?? "en-US", timeZone,
				// the page's main list: j, k and the arrows reach it from anywhere on the page
				pageKeys: true,
				loading: h.props.loading ?? false, empty: "You’re all caught up.", preview: "two-lines",
			},
			onEmit: only({
				RequestedOpen: ({ item }) => NotificationsMessage.RequestedOpen({ item }),
				RequestedRead: ({ items, read }) => NotificationsMessage.RequestedRead({ items, read }),
				RequestedDone: ({ item }) => NotificationsMessage.RequestedDone({ item }),
				RequestedSnooze: ({ item, until }) => NotificationsMessage.RequestedSnooze({ item, until }),
			}),
		})
	},
})
