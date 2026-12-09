import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Effect, Schema } from "effect"
import { PullToRefresh } from "../../../src/native/PullToRefresh.ts"
import { themeOf, themeSource } from "../../../src/native/Theme.ts"
import { scene, styles } from "../demo.ts"

// a list that reloads when pulled: the reload takes a moment, then a new row is on top
const PullMessage = UiSchema.TaggedEnum({ Pulled: {}, Reloaded: {} })

const Reload = Command.make("PullDemo.reload", { args: {} }, () => Effect.as(Effect.sleep("1200 millis"), PullMessage.Reloaded()))

const pulled = ["Invoice #1043 paid", "Maya replied to the brief", "Build 812 passed", "Q4 plan shared with you", "Ben left a comment", "Renewal call moved to 3 PM"]

const PullDemo = Native.component({
	name: "PullDemo",
	model: Schema.Struct({ refreshing: Schema.Boolean, rounds: Schema.Number }),
	message: PullMessage,
	reads: { theme: themeSource },
}).make({
	init: () => ({ refreshing: false, rounds: 0 }),
	update: {
		Pulled: ($) => ($.model.refreshing ? $.model : $.evolve({ refreshing: true }).run(Reload.make({}))),
		Reloaded: ($) => $.evolve({ refreshing: false, rounds: (n) => n + 1 }),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const rows = [...pulled.slice(0, model.rounds).reverse(), "Weekly digest sent", "Ada joined the workspace", "Invoice #1042 paid", "Design review moved to Thursday"].slice(0, 10)
		return h.scroll.style({ flex: 1 }).contentContainerStyle(s.body).children(
			PullToRefresh(h, { refreshing: model.refreshing, onRefresh: PullMessage.Pulled() }),
			...rows.map((text, i) => h.text.key(`${model.rounds}-${i}`).style(s.line).children(text)),
		)
	},
})

export default scene((h) => PullDemo(h, {}))
