import * as Native from "@effect/ui-native/Native"
import { AsyncResult } from "effect/reactivity"
import { only } from "../../../../Emit.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { Inbox } from "../../../../native/Inbox.ts"
import { Skeleton } from "../../../../native/Skeleton.ts"
import { themed, themeOf } from "../../../../native/Theme.ts"
import { snoozeChoices } from "../../domain/Inbox.ts"
import { notificationItems, NotificationsLogic, NotificationsMessage } from "../../notifications.ts"

// The Inbox tab: a tap opens the issue over the inbox and marks it read; Read, Done and Snooze sit
// on each row. What they do is the browser's, from notifications.ts.

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.panel },
	loading: { padding: t.space.xl, gap: t.space.lg },
} as const))

export const InboxScreen = Native.component(NotificationsLogic).make({
	view: (h, model) => {
		const s = styles(themeOf(h))
		const { now } = h.props
		if (AsyncResult.isInitial(h.queries.inbox)) {
			return h.view.style(s.loading).children([0, 1, 2, 3].map((i) => h.view.key(`s${i}`).children(Skeleton(h, { shape: "rect", height: 56 }))))
		}
		if (AsyncResult.isFailure(h.queries.inbox)) return EmptyState(h, { title: "Your inbox didn't load", hint: "Check your connection and try again." })
		const items = notificationItems(AsyncResult.getOrElse(h.queries.inbox, () => []), AsyncResult.getOrElse(h.queries.issues, () => []), model)
		return h.view.style(s.screen).children(
			Inbox(h, {
				key: "inbox",
				props: { label: "Inbox", items, now, snoozeChoices: snoozeChoices(now), empty: "You're all caught up.", preview: "two-lines" },
				onEmit: only({
					RequestedOpen: ({ item }) => NotificationsMessage.RequestedOpen({ item }),
					RequestedRead: ({ items, read }) => NotificationsMessage.RequestedRead({ items, read }),
					RequestedDone: ({ item }) => NotificationsMessage.RequestedDone({ item }),
					RequestedSnooze: ({ item, until }) => NotificationsMessage.RequestedSnooze({ item, until }),
				}),
			}),
		)
	},
})
