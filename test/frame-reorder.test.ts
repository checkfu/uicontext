import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Locator, TestHost } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, expect, it } from "vitest"
import { AppFrame, type FrameMove, movedIds } from "../src/AppFrame.ts"
import { dragBefore, stepBefore } from "../src/frame.ts"
import { run, ssr } from "./kit-harness.ts"

// The sidebar's own order: links in a reorderable section move by drag or by Alt+Shift+Up and
// Down, and the app keeps the order.

const ids = ["roadmap", "bugs", "mine", "design"]

describe("frame link moves", () => {
	it("puts a link before another, or last", () => {
		expect(movedIds(ids, "design", "bugs")).toEqual(["roadmap", "design", "bugs", "mine"])
		expect(movedIds(ids, "roadmap", null)).toEqual(["bugs", "mine", "design", "roadmap"])
		expect(movedIds(ids, "gone", "bugs")).toBe(ids)
	})

	it("steps a link up or down, and not past either end", () => {
		expect(stepBefore(ids, "mine", -1)).toEqual({ before: "bugs" })
		expect(stepBefore(ids, "mine", 1)).toEqual({ before: null })
		expect(stepBefore(ids, "bugs", 1)).toEqual({ before: "design" })
		expect(stepBefore(ids, "roadmap", -1)).toBeUndefined()
		expect(stepBefore(ids, "design", 1)).toBeUndefined()
	})

	it("lands a carried row once its edge passes a neighbour's middle", () => {
		// rows 30 apart: 14 down stays, 16 down passes the next row
		expect(dragBefore(ids, "roadmap", 14, 30)).toBeUndefined()
		expect(dragBefore(ids, "roadmap", 16, 30)).toEqual({ before: "mine" })
		expect(dragBefore(ids, "design", -65, 30)).toEqual({ before: "bugs" })
		expect(dragBefore(ids, "bugs", 400, 30)).toEqual({ before: null })
	})
})

const Message = UiSchema.TaggedEnum({ Moved: { section: Schema.String, item: Schema.String, before: Schema.NullOr(Schema.String) } })

const Frame = Html.component({
	name: "ReorderFrame",
	model: Schema.Struct({ order: Schema.Array(Schema.String), moves: Schema.Number }),
	message: Message,
}).make({
	init: () => ({ order: ids, moves: 0 }),
	update: { Moved: ($, { item, before }) => $.evolve({ order: movedIds($.model.order, item, before), moves: $.model.moves + 1 }) },
	view: (h, model) =>
		AppFrame(h, {
			app: { name: "Northwind", mark: "N", href: "/" },
			agentId: "reorder-frame",
			sections: [
				{ items: [{ id: "inbox", label: "Inbox", href: "/inbox" }] },
				{ id: "favorites", label: "Favorites", reorderable: true, items: model.order.map((id) => ({ id, label: id, href: `/v/${id}` })) },
			],
			current: "inbox",
			reorder: (move: FrameMove) => Message.Moved(move),
			main: h.p.children(`moves ${model.moves}`),
		}),
})

describe("frame reorder in the browser", () => {
	it("marks a reorderable section's links for dragging, and only those", async () => {
		const html = await ssr(Frame, {})
		expect(html).toContain('data-drag-zone="favorites"')
		expect(html.match(/data-drag-item=/gu)).toHaveLength(4)
		expect(html).toContain('aria-keyshortcuts="Alt+Shift+ArrowUp Alt+Shift+ArrowDown"')
	})

	it("moves a focused link with Alt+Shift+Down and Up", () =>
		run(
			Effect.gen(function* () {
				const root = yield* TestHost.mount(Frame, {})
				yield* TestHost.settle
				const order = () => root.all(Locator.attr("data-drag-item")).map((n) => n.attrs?.["data-drag-item"])
				Locator.fire(root.get(Locator.attr("href", "/v/bugs")), "keydown", { key: "ArrowDown", alt: true, shift: true })
				yield* TestHost.settle
				expect(order()).toEqual(["roadmap", "mine", "bugs", "design"])
				Locator.fire(root.get(Locator.attr("href", "/v/roadmap")), "keydown", { key: "ArrowUp", alt: true, shift: true })
				Locator.fire(root.get(Locator.attr("href", "/v/design")), "keydown", { key: "ArrowDown" })
				yield* TestHost.settle
				// the first can't go up, and a plain arrow is the list's own
				expect(order()).toEqual(["roadmap", "mine", "bugs", "design"])
				expect(root.text()).toContain("moves 1")
			}),
		))
})
