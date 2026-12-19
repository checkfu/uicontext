import { UiSchema } from "effect/ui"
import { Html, HtmlSubscription } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, it } from "vitest"
import { DataGrid } from "../src/DataGrid.ts"
import { only } from "../src/Emit.ts"

// A grid takes the keys it answers and stops them there, so the page's own shortcuts never heard
// them: with a cell focused, the page's Mod+K did nothing, since K alone is also "previous", and the
// browser's Mod+F was stopped too. A letter held with Mod is the grid's only when the grid names it.

const Heard = UiSchema.TaggedEnum({ Searched: {}, Selected: { items: Schema.Array(Schema.String) } })

const Stage = Html.component({
	name: "Stage",
	model: Schema.Struct({ searched: Schema.Number, selected: Schema.Array(Schema.String) }),
	message: Heard,
}).make({
	init: () => ({ searched: 0, selected: [] }),
	// the page's search, as a page declares it
	subscriptions: () => [HtmlSubscription.shortcuts([{ key: "k", mod: true, message: Heard.Searched() }])],
	update: {
		Searched: ($) => $.evolve({ searched: (n) => n + 1 }),
		Selected: ($, { items }) => $.evolve({ selected: items }),
	},
	view: (h, model) =>
		h.div.children(
			DataGrid(h, {
				props: { label: "Things", records: [{ id: "a", title: "First", values: {} }], fields: [] },
				onEmit: only({ Selected: ({ items }) => Heard.Selected({ items }) }),
			}),
			h.p.children(`searched: ${model.searched}`),
			h.p.children(`selected: ${model.selected.join(",")}`),
		),
})

describe("a page's shortcut, with a grid's cell focused", () => {
	it("is heard with Mod, while the grid still takes the keys that are its own", () =>
		Effect.runPromise(
			Effect.gen(function* () {
				const play = yield* HtmlPlay.make(Stage, {})
				yield* play.focus(HtmlLocator.role("rowheader", { name: "First" }))
				// `press` sends the key to what has focus and then to the page, as a real key goes
				yield* play.press("k", { meta: true })
				yield* play.expect(Locator.text("searched: 1")).toExist()
				yield* play.press("k", { ctrl: true })
				yield* play.expect(Locator.text("searched: 2")).toExist()
				// K by itself is the grid's own (previous), not the page's search
				yield* play.press("k")
				yield* play.expect(Locator.text("searched: 2")).toExist()
				// the grid's own Mod+letters still answer it: Mod+A selects every row
				yield* play.press("a", { meta: true })
				yield* play.expect(Locator.text("selected: a")).toExist()
			}).pipe(Effect.provide(TestHost.layer()), Effect.scoped),
		))
})
