import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Locator, Play } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { TestClock } from "effect/testing"
import { describe, expect, it } from "vitest"
import { ChangeSummaryEvents, type ChangeSummaryProps } from "../../src/ChangeSummary.core.ts"
import { ChangeSummary } from "../../src/native/ChangeSummary.ts"
import { themeSource } from "../../src/native/Theme.ts"
import { TurnFooter } from "../../src/native/TurnFooter.ts"
import { role, run } from "./native.ts"

// The end of an agent's turn on a phone: what it changed, and the line under it.

const press = { x: 0, y: 0 }

const props: ChangeSummaryProps = {
	id: "t1",
	files: [
		{ path: "src/webhooks/send.ts", additions: 12, deletions: 4 },
		{ path: "src/webhooks/retry.ts", additions: 40, deletions: 0, status: "added" },
		{ path: "test/send.test.ts", additions: 3, deletions: 1, unseen: true },
		{ path: "README.md", additions: 1, deletions: 1 },
	],
}

const Footer = Native.component({
	name: "Footer",
	props: Schema.Struct({ state: Schema.Literals(["running", "done", "stopped"]) }),
	model: Schema.Struct({ opened: Schema.String, rating: Schema.String, asked: Schema.String }),
	message: UiSchema.TaggedEnum({ Opened: { path: Schema.String }, Rated: { rating: Schema.String }, Asked: { what: Schema.String } }),
	reads: { theme: themeSource },
}).make({
	init: () => ({ opened: "", rating: "none", asked: "" }),
	update: { Opened: ($, { path }) => $.evolve({ opened: path }), Rated: ($, { rating }) => $.evolve({ rating }), Asked: ($, { what }) => $.evolve({ asked: what }) },
	view: (h, model) => h.view.children(
		TurnFooter(h, {
			key: "t1", elapsed: 72_000, state: h.props.state, model: "Large", tokens: 18_600, cost: 0.42,
			files: props.files, openedFile: (path) => ({ _tag: "Opened" as const, path }),
			...(model.rating === "up" || model.rating === "down" ? { rating: model.rating } : {}), rated: (rating) => ({ _tag: "Rated" as const, rating }),
			quoted: { _tag: "Asked" as const, what: "quote" }, branched: { _tag: "Asked" as const, what: "branch" },
		}),
		h.text.children(`asked ${model.asked}`),
		h.text.children(`opened ${model.opened}`),
		h.text.children(`rated ${model.rating}`),
	),
})

describe("the end of a turn on native", () => {
	it("sums the change, lists the most changed first, and opens the rest", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(ChangeSummary, props)
			yield* play.expect(Locator.text("Edited 4 files")).toExist()
			yield* play.expect(Locator.text("README.md")).toBeAbsent()
			yield* play.fire(role("button", { name: "+1 more, +1 −1, 1 added, 1 removed" }), "press", press)
			yield* play.expect(Locator.text("README.md")).toExist()
			yield* play.fire(role("button", { name: "Review" }), "press", press)
			yield* play.fire(role("button", { name: "src/webhooks/retry.ts, New, +40, 40 added, 0 removed" }), "press", press)
			expect(play.root.emitted).toEqual([ChangeSummaryEvents.RequestedReview({ id: "t1" }), ChangeSummaryEvents.RequestedOpen({ id: "t1", path: "src/webhooks/retry.ts" })])
		})))

	it("says how long the turn took and what it cost, and opens a file from its chip", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(Footer, { state: "done" })
			yield* play.expect(Locator.text("1m 12s · Large · 18.6K tokens · $0.42")).toExist()
			yield* play.fire(role("button", { name: "Open src/webhooks/send.ts" }), "press", press)
			yield* play.expect(Locator.text("opened src/webhooks/send.ts")).toExist()
			const running = yield* Play.make(Footer, { state: "running" })
			yield* running.expect(Locator.text("Working · 1m 12s")).toExist()
		})))

	it("gives the turn a thumb, and pressing it again takes it back", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(Footer, { state: "done" })
			yield* play.fire(role("button", { name: "Bad turn" }), "press", press)
			yield* play.expect(Locator.text("rated down")).toExist()
			yield* play.fire(role("button", { name: "Bad turn" }), "press", press)
			yield* play.expect(Locator.text("rated none")).toExist()
			const running = yield* Play.make(Footer, { state: "running" })
			yield* running.expect(role("button", { name: "Good turn" })).toBeAbsent()
		})))

	it("quotes the answer into a reply, or branches a new chat from the turn, once it ends", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(Footer, { state: "done" })
			yield* play.fire(role("button", { name: "Quote in a reply" }), "press", press)
			yield* play.expect(Locator.text("asked quote")).toExist()
			yield* play.fire(role("button", { name: "Branch from here" }), "press", press)
			yield* play.expect(Locator.text("asked branch")).toExist()
			const running = yield* Play.make(Footer, { state: "running" })
			yield* running.expect(role("button", { name: "Branch from here" })).toBeAbsent()
		})))

	it("counts a running turn up each second", () =>
		run(Effect.gen(function* () {
			const running = yield* Play.make(Footer, { state: "running" })
			yield* running.expect(Locator.text("Working · 1m 12s")).toExist()
			yield* TestClock.adjust("3 seconds")
			yield* running.expect(Locator.text("Working · 1m 15s")).toExist()
		}).pipe(Effect.provide(TestClock.layer()))))
})
