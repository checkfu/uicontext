import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Option, Schema } from "effect"
import { ActivityFilter } from "../../../../ActivityInbox.core.ts"
import { localeSource } from "../../../../locale/key.ts"
import { ActivityInbox } from "../../../../native/ActivityInbox.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { ActivityTag, WorkspaceTag } from "../../domain/Chat.ts"
import { GetActivity } from "../../queries/GetActivity.ts"
import { ReloadChat } from "../../queries/ReloadChat.ts"
import { TeamChatRoute } from "../../routes.ts"
import { Chat } from "../../services/Chat.ts"
import { Loaded } from "../Loaded.ts"

// Activity on a phone: mentions, replies in the reader's threads, and reactions to what they wrote.
// A tap opens the message and marks it read; "Mark all read" clears the filter that's showing.

export const ActivityScreenMessage = UiSchema.TaggedEnum({
	ChangedFilter: { filter: ActivityFilter },
	MarkedRead: { ids: Schema.Array(Schema.String) },
	Opened: { id: Schema.String, href: Schema.String },
	PressedRetry: {},
})

export class MarkActivityRead extends Command.Service<MarkActivityRead>()("team-chat/native/MarkActivityRead", {
	args: { ids: Schema.Array(Schema.String) }, invalidates: () => [ActivityTag, WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => ({ ids }) => chat.markActivityRead(ids)))
}

const styles = themed((t) => ({ screen: { flex: 1, backgroundColor: t.color.panel } } as const))

export const ActivityScreen = Native.component({
	name: "ActivityScreen",
	props: Schema.Struct({ now: Schema.String }),
	model: Schema.Struct({ filter: ActivityFilter, read: Schema.Array(Schema.String) }),
	message: ActivityScreenMessage,
	reads: { theme: themeSource, locale: localeSource },
	queries: { activity: { query: GetActivity, args: () => ({}) } },
}).make({
	init: () => ({ filter: "all" as const, read: [] }),
	update: {
		ChangedFilter: ($, { filter }) => $.evolve({ filter: () => filter }),
		MarkedRead: ($, { ids }) => $.evolve({ read: (all) => [...all, ...ids] }).run(MarkActivityRead.make({ ids })),
		Opened: ($, { id, href }) =>
			$.evolve({ read: (all) => [...all, id] }).run(
				MarkActivityRead.make({ ids: [id] }),
				...Option.match(TeamChatRoute.parse(href), {
					onNone: () => [],
					onSome: (route) => [Router.push(TeamChatRoute, route).pipe(Command.asNoop)],
				}),
			),
		PressedRetry: ($) => $.run(ReloadChat.make()),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const read = new Set(model.read)
		return h.view.style(s.screen).children(
			Loaded(h, h.queries.activity, {
				label: "Loading activity",
				failed: "Couldn't load your activity.",
				retry: ActivityScreenMessage.PressedRetry(),
				ready: (activity) =>
					ActivityInbox(h, {
						key: "inbox",
						props: { items: activity.items.map((i) => (read.has(i.id) ? { ...i, unread: false } : i)), filter: model.filter, now: h.props.now },
						onEmit: {
							RequestedFilter: ({ filter }) => ActivityScreenMessage.ChangedFilter({ filter }),
							RequestedMarkRead: ({ id }) => ActivityScreenMessage.MarkedRead({ ids: [id] }),
							RequestedMarkAllRead: ({ ids }) => ActivityScreenMessage.MarkedRead({ ids }),
							RequestedOpen: ({ id, href }) => ActivityScreenMessage.Opened({ id, href }),
						},
					}),
			}),
		)
	},
})
