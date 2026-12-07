import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { ActivityFilter, ActivityInbox, ActivityItem } from "../../../../src/ActivityInbox.ts"
import { only } from "../../../../src/Emit.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner } from "../../../../src/tokens.stylex.ts"
import { activity } from "../_shared/chat-activity.ts"
import { now } from "../_shared/chat.ts"

const styles = stylex.create({
	frame: { inlineSize: "min(100%, 44rem)", overflow: "hidden", borderWidth: 1, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel },
})

const Message = UiSchema.TaggedEnum({
	PickedFilter: { filter: ActivityFilter },
	ReadItems: { ids: Schema.Array(Schema.String) },
})

// Filter by kind, mark one read, or Mark all read for what the filter shows
export const MyActivity = Html.component({
	name: "MyActivity",
	model: Schema.Struct({ items: Schema.Array(ActivityItem), filter: ActivityFilter }),
	message: Message,
}).make({
	init: () => ({ items: activity, filter: "all" as const }),
	update: {
		PickedFilter: ($, { filter }) => $.evolve({ filter }),
		ReadItems: ($, { ids }) => $.evolve({ items: (all) => all.map((i) => (ids.includes(i.id) ? { ...i, unread: false } : i)) }),
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.frame)).children(ActivityInbox(h, {
			props: { items: model.items, filter: model.filter, now },
			onEmit: only({
				RequestedFilter: ({ filter }) => Message.PickedFilter({ filter }),
				RequestedMarkRead: ({ id }) => Message.ReadItems({ ids: [id] }),
				RequestedMarkAllRead: ({ ids }) => Message.ReadItems({ ids }),
			}),
		})),
})

export const example = { title: "Activity inbox" }
