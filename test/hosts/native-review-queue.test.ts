import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Locator, Play } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, it } from "vitest"
import { type QueueItem, ReviewQueue } from "../../src/native/ReviewQueue.ts"
import { themeSource } from "../../src/native/Theme.ts"
import type { ReviewQueueOptions as WebReviewQueueOptions } from "../../src/ReviewQueue.ts"
import type { ReviewQueueOptions } from "../../src/native/ReviewQueue.ts"
import { type Accepts, parity, role, run } from "./native.ts"

parity<Accepts<ReviewQueueOptions<never>, WebReviewQueueOptions<never>>>(true)

// One person's pull requests on a phone: the views switch, a group folds, and a tap opens one.

const press = { x: 0, y: 0 }

const items: ReadonlyArray<QueueItem> = [
	{ id: "a", title: "Cache invoice totals", repository: "fieldwork/api", number: 512, author: "Sam", state: "open", requested: ["Rosa"], checks: "failed", updated: "2026-12-10T09:00:00Z" },
	{ id: "b", title: "Retry webhook deliveries", repository: "fieldwork/api", number: 498, author: "Rosa", state: "open", requested: ["Sam"], review: "approved", checks: "passed", updated: "2026-12-09T09:00:00Z" },
]

const Stage = Schema.Literals(["waiting", "changes", "approved", "draft", "merged", "closed"])

const Queue = Native.component({
	name: "Queue",
	model: Schema.Struct({ view: Schema.Literals(["review", "created"]), open: Schema.String, folded: Schema.Array(Stage) }),
	message: UiSchema.TaggedEnum({ Viewed: { view: Schema.Literals(["review", "created"]) }, Opened: { id: Schema.String }, Folded: { stage: Stage } }),
	reads: { theme: themeSource },
}).make({
	init: () => ({ view: "review" as const, open: "", folded: [] }),
	update: {
		Viewed: ($, { view }) => $.evolve({ view }),
		Opened: ($, { id }) => $.evolve({ open: id }),
		Folded: ($, { stage }) => $.evolve({ folded: (f) => (f.includes(stage) ? f.filter((x) => x !== stage) : [...f, stage]) }),
	},
	view: (h, model) => h.view.children(
		ReviewQueue(h, {
			items, me: "Rosa", view: model.view, now: "2026-12-10T10:00:00Z", folded: model.folded,
			onView: (view) => ({ _tag: "Viewed" as const, view }), onOpen: (id) => ({ _tag: "Opened" as const, id }), onFold: (stage) => ({ _tag: "Folded" as const, stage }),
		}),
		h.text.children(`open ${model.open}`),
	),
})

describe("review queue on native", () => {
	it("switches views, folds a group and opens a pull request", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(Queue, {})
			yield* play.expect(Locator.text("Cache invoice totals")).toExist()
			yield* play.expect(Locator.text("Retry webhook deliveries")).toBeAbsent()
			yield* play.fire(Locator.testId("queue-a"), "press", press)
			yield* play.expect(Locator.text("open a")).toExist()
			yield* play.fire(role("button", { name: "Opened by you 1" }), "press", press)
			yield* play.expect(Locator.text("Retry webhook deliveries")).toExist()
			yield* play.fire(role("button", { name: "Approved, 1" }), "press", press)
			yield* play.expect(Locator.text("Retry webhook deliveries")).toBeAbsent()
		})))
})
