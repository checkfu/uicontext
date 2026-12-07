import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { ActivityFilter, ActivityInbox, ActivityItem } from "../../../../src/ActivityInbox.ts"
import { only } from "../../../../src/Emit.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner } from "../../../../src/tokens.stylex.ts"
import { bot, christopher, fox, j, longTitle, longUrl, worstNow, xiuying } from "../_shared/worst-data.ts"

const styles = stylex.create({
	frame: { inlineSize: "min(100%, 44rem)", overflow: "hidden", borderWidth: 1, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel },
})

const hard: ReadonlyArray<ActivityItem> = [
	{ id: "long", kind: "mention", actor: christopher, context: "#customer-escalations-northwind-industries-holdings-emea-2026", snippet: `${longTitle}. Can you take a look before the board meeting? ${longUrl}`, at: "2026-12-01T11:59:30Z", unread: true, href: "#long" },
	{ id: "many", kind: "reaction", actor: fox, context: "#general", snippet: "Shipped 🎉", emoji: "🎉 💯 👀 🚀 ❤️ 🙌", others: 1_283, at: "2026-12-01T10:00:00Z", unread: true, href: "#many" },
	{ id: "ar", kind: "thread", actor: { id: "mohammed", name: "محمد عبد الرحمن", kind: "person" }, context: "#فريق-التسويق", snippet: "سأرسل الرابط إلى العملاء بعد الاجتماع، شكراً للجميع.", at: "2026-11-30T09:00:00Z", unread: true, href: "#ar" },
	{ id: "zh", kind: "mention", actor: xiuying, context: "#产品发布", snippet: "我同意，我们下周四之前修好。", at: "2026-11-02T09:00:00Z", unread: false, href: "#zh" },
	{ id: "app", kind: "app", actor: bot, context: "Relay", snippet: "", at: "2021-03-14T09:00:00Z", unread: true, href: "#app" },
	{ id: "j", kind: "thread", actor: j, context: "J", snippet: "k", others: 1, at: "2026-12-01T12:00:00Z", unread: false, href: "#j" },
]

// 300 more unread mentions: the list doesn't page, so the app keeps it to what it fetched
const pile = Array.from({ length: 300 }, (_, i): ActivityItem => ({
	id: `pile-${i}`, kind: "mention", actor: christopher, context: "#incidents", snippet: `Page ${i + 1}: checkout latency is above 2 seconds again.`,
	at: new Date(Date.parse("2026-11-01T09:00:00Z") - i * 3_600_000).toISOString(), unread: true, href: `#pile-${i}`,
}))

const Message = UiSchema.TaggedEnum({
	PickedFilter: { filter: ActivityFilter },
	ReadItems: { ids: Schema.Array(Schema.String) },
})

// a long name in a channel with nowhere to break and a snippet with a URL, six emoji from 1,284
// people, Arabic and Chinese, an app item with no snippet from 2021, a one-letter name, and 300
// unread mentions after them
export const ActivityInboxWorstCase = Html.component({
	name: "ActivityInboxWorstCase",
	model: Schema.Struct({ items: Schema.Array(ActivityItem), filter: ActivityFilter }),
	message: Message,
}).make({
	init: () => ({ items: [...hard, ...pile], filter: "all" as const }),
	update: {
		PickedFilter: ($, { filter }) => $.evolve({ filter }),
		ReadItems: ($, { ids }) => $.evolve({ items: (all) => all.map((i) => (ids.includes(i.id) ? { ...i, unread: false } : i)) }),
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.frame)).children(ActivityInbox(h, {
			props: { items: model.items, filter: model.filter, now: worstNow, agentId: "activity-inbox:worst" },
			onEmit: only({
				RequestedFilter: ({ filter }) => Message.PickedFilter({ filter }),
				RequestedMarkRead: ({ id }) => Message.ReadItems({ ids: [id] }),
				RequestedMarkAllRead: ({ ids }) => Message.ReadItems({ ids }),
			}),
		})),
})

export const example = { title: "Worst case" }
