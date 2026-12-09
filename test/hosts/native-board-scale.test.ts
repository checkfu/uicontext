import { Locator, Play } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import type { BoardProps } from "../../src/Board.core.ts"
import { Board } from "../../src/native/Board.ts"
import { run } from "./native.ts"

// 2,000 cards on a phone: each column draws a page and shows more when asked, and a card carried
// below the last one drawn lands there, not past the hundreds held back.

const statuses = ["todo", "doing", "review", "done"] as const
const props: BoardProps = {
	label: "Issues",
	fields: [{ key: "status", label: "Status", kind: "select", options: statuses.map((value) => ({ value, label: value })) }],
	records: Array.from({ length: 2000 }, (_, i) => ({ id: `t${i}`, title: `Card ${i}`, prefix: `T-${i}`, values: { status: statuses[i % 4]! } })),
	view: { groupBy: "status" },
}

const drawn = (play: Play.Play<any, any, any, any>) =>
	Locator.elements(play.root.container).filter((n) => typeof n.props?.["testID"] === "string" && (n.props["testID"] as string).startsWith("card-")).length

const gesture = (dx: number, dy: number) => ({ x0: 0, y0: 0, moveX: dx, moveY: dy, dx, dy, vx: 0, vy: 0, numberActiveTouches: 1 })

describe("board on native at scale", () => {
	it("draws a page of each column's 500 cards, and more when asked", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(Board, props)
			yield* play.expect(Locator.testId("card-t0")).toExist()
			expect(drawn(play)).toBe(200)
			yield* play.expect(Locator.text("Show 50 more")).toExist()
			yield* play.fire(Locator.testId("more-todo"), "press", {})
			expect(drawn(play)).toBe(250)
			yield* play.expect(Locator.testId("card-t396")).toExist()
		})))

	it("drops a card below the last one drawn before the first held back", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(Board, { ...props, reorderable: true })
			for (const [group, x] of [["todo", 0], ["doing", 292]] as const) {
				yield* play.fire(Locator.testId(`column-${group}`), "layout", { layout: { x, y: 0, width: 280, height: 600 } })
			}
			yield* play.fire(Locator.testId("card-t0"), "layout", { layout: { x: 8, y: 0, width: 264, height: 80 } })
			yield* play.fire(Locator.testId("card-t197"), "layout", { layout: { x: 8, y: 0, width: 264, height: 80 } })
			yield* play.fire(Locator.testId("card-t0"), "longPress", { x: 0, y: 0 })
			yield* play.fire(Locator.testId("card-t0"), "pan", gesture(300, 400))
			yield* play.fire(Locator.testId("card-t0"), "panEnd", gesture(300, 400))
			const reorder = play.root.emitted.find((e) => e._tag === "RequestedReorder")
			// doing holds t1, t5 … t197 drawn; t201 is the first it holds back
			expect(reorder).toMatchObject({ item: "t0", before: "t201" })
		})))
})
