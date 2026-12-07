import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { ActivityFilter, ActivityInbox } from "../../../../ActivityInbox.ts"
import { only } from "../../../../Emit.ts"
import { QueryView } from "../../../../QueryView.ts"
import { SkeletonList } from "../../../../Skeleton.ts"
import { sx } from "../../../../Sx.ts"
import { color, font, space, weight } from "../../../../tokens.stylex.ts"
import { ActivityTag, WorkspaceTag } from "../../domain/Chat.ts"
import { GetActivity } from "../../queries/GetActivity.ts"
import { ReloadChat } from "../../queries/ReloadChat.ts"
import { Chat, ChatLive } from "../../services/Chat.ts"
import { localeSource } from "../../../../Locale.ts"

// `/activity`: mentions, replies in the reader's threads, and reactions to what they wrote. Opening
// one marks it read; "Mark all read" clears the filter that's showing.

const ActivityPageMessage = UiSchema.TaggedEnum({
	RequestedFilterInbox: { filter: ActivityFilter },
	RequestedMarkReadInbox: { id: Schema.String },
	RequestedMarkAllReadInbox: { ids: Schema.Array(Schema.String) },
	ClickedRetry: {},
})

export class MarkActivityRead extends Command.Service<MarkActivityRead>()("team-chat/MarkActivityRead", {
	args: { ids: Schema.Array(Schema.String) }, invalidates: () => [ActivityTag, WorkspaceTag],
}) {
	static readonly layer = this.toLayer(Chat.useSync((chat) => ({ ids }) => chat.markActivityRead(ids)))
}

const styles = stylex.create({
	page: { display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0, backgroundColor: color.panel },
	head: { margin: 0, paddingInline: space.lg, paddingBlockStart: space.lg, fontSize: font.lg, fontWeight: `calc(${weight.semibold} + 50)`, letterSpacing: "-0.01em" },
	loading: { padding: space.lg },
})

export const ActivityPageNoDeps = Html.component({
	name: "ActivityPage",
	props: Schema.Struct({ now: Schema.String }),
	model: Schema.Struct({ filter: ActivityFilter, read: Schema.Array(Schema.String) }),
	message: ActivityPageMessage,
	reads: { locale: localeSource },
	queries: { activity: { query: GetActivity, args: () => ({}) } },
}).make({
	init: () => ({ filter: "all" as const, read: [] }),
	update: {
		RequestedFilterInbox: ($, { filter }) => $.evolve({ filter }),
		RequestedMarkReadInbox: ($, { id }) => $.evolve({ read: (all) => [...all, id] }).run(MarkActivityRead.make({ ids: [id] }).pipe(Command.afterRefetch("3 seconds"))),
		RequestedMarkAllReadInbox: ($, { ids }) => $.evolve({ read: (all) => [...all, ...ids] }).run(MarkActivityRead.make({ ids })),
		ClickedRetry: ($) => $.run(ReloadChat.make()),
	},
	view: (h, model) => {
		const result = h.queries.activity
		const read = new Set(model.read)
		return h.div.attrs(sx(styles.page)).children(
			h.h1.attrs(sx(styles.head)).children("Activity"),
			QueryView(h, result, {
				label: "Loading activity",
				fill: true,
				loading: () => h.div.attrs(sx(styles.loading)).children(SkeletonList(h, { label: "Loading activity", shape: "rows", count: 6 })),
				copy: { Unreachable: "Couldn’t load your activity." },
				retry: ActivityPageMessage.ClickedRetry(),
				ready: (activity) => ActivityInbox(h, {
					props: {
						items: activity.items.map((i) => (read.has(i.id) ? { ...i, unread: false } : i)),
						filter: model.filter,
						now: h.props.now,
						agentId: "team-chat-activity",
					},
					// a row is a link, which opens the message itself
					onEmit: only({
						RequestedFilter: ({ filter }) => ActivityPageMessage.RequestedFilterInbox({ filter }),
						RequestedMarkRead: ({ id }) => ActivityPageMessage.RequestedMarkReadInbox({ id }),
						RequestedMarkAllRead: ({ ids }) => ActivityPageMessage.RequestedMarkAllReadInbox({ ids }),
					}),
				}),
			}),
		)
	},
})

export const ActivityPage = ActivityPageNoDeps.pipe(Component.provide(Layer.mergeAll(GetActivity.layer, MarkActivityRead.layer).pipe(Layer.provide(ChatLive))))
