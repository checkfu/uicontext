import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { AsyncResult } from "effect/reactivity"
import { only } from "../../../../Emit.ts"
import { Inbox } from "../../../../native/Inbox.ts"
import { themed, themeOf } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { snoozeChoices } from "../../domain/Inbox.ts"
import { emptyWorkspace } from "../../domain/Workspace.ts"
import { notificationItems, NotificationsLogic, NotificationsMessage } from "../../notifications.ts"
import { ReloadIssues } from "../../queries/ReloadIssues.ts"
import { AiMenu } from "../AiMenu.ts"
import { me } from "../../domain/Issue.ts"

// The Inbox tab: a tap opens the issue over the inbox and marks it read; Read, Done and Snooze sit
// on each row. What they do is the browser's, from notifications.ts.

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.panel },
	ai: { paddingHorizontal: t.space.md, paddingTop: t.space.sm },
} as const))

// the phone's own: Try again after the inbox fails to load
const PhoneMessage = UiSchema.TaggedEnum({ PressedRetry: {} })

export const InboxScreen = Native.component(NotificationsLogic, { message: PhoneMessage }).make({
	update: { PressedRetry: ($) => $.run(ReloadIssues.make()) },
	view: (h, model) => {
		const s = styles(themeOf(h))
		const { now } = h.props
		if (!AsyncResult.isSuccess(h.queries.inbox)) return h.view.style(s.screen).children(QueryView(h, h.queries.inbox, { label: "Loading your inbox", fill: true, retry: PhoneMessage.PressedRetry(), ready: () => null }))
		const items = notificationItems(AsyncResult.getOrElse(h.queries.inbox, () => []), AsyncResult.getOrElse(h.queries.issues, () => []), model, AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace).states)
		return h.view.style(s.screen).children(
			h.view.style(s.ai).children(AiMenu(h, { key: "ai:inbox", props: { entity: "inbox", ref: me.id, label: "Inbox", heading: false } })),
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
