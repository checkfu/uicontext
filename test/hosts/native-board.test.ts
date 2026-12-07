import { Locator, Play, TestHost } from "effect/ui/testing"
import { Effect, type Scope } from "effect"
import { describe, expect, it } from "vitest"
import { BoardEvents, type BoardProps } from "../../src/Board.core.ts"
import { Board } from "../../src/native/Board.ts"
import { role } from "./native.ts"

// The board on a phone: a long press picks a card up, a pan carries it, and the shared rules plan
// where it lands; "Move…" does the same from a sheet.

const run = <A, E>(effect: Effect.Effect<A, E, Scope.Scope | TestHost.TestHost>) =>
	effect.pipe(Effect.scoped, Effect.provide(TestHost.layer()), Effect.runPromise)

const press = { x: 0, y: 0 }
const gesture = (dx: number, dy: number) => ({ x0: 0, y0: 0, moveX: dx, moveY: dy, dx, dy, vx: 0, vy: 0, numberActiveTouches: 1 })

const props: BoardProps = {
	label: "Tasks",
	fields: [
		{ key: "status", label: "Status", kind: "select", options: [{ value: "todo", label: "Todo" }, { value: "doing", label: "Doing" }, { value: "done", label: "Done" }] },
		{ key: "points", label: "Points", kind: "number" },
	],
	records: [
		{ id: "t1", title: "Write the brief", prefix: "T-1", values: { status: "todo", points: 3 } },
		{ id: "t2", title: "Draw the flows", prefix: "T-2", values: { status: "todo", points: 5 } },
		{ id: "t3", title: "Ship it", prefix: "T-3", values: { status: "doing", points: 8 } },
	],
	view: { groupBy: "status" },
	total: "points",
	limits: { doing: 1 },
	reorderable: true,
}

const card = (id: string) => Locator.testId(`card-${id}`)

const lay = (play: Play.Play<any, any, any, any>) =>
	Effect.gen(function* () {
		// columns 280 wide side by side; cards 80 tall with a gap
		for (const [group, x] of [["todo", 0], ["doing", 292], ["done", 584]] as const) {
			yield* play.fire(Locator.testId(`column-${group}`), "layout", { layout: { x, y: 0, width: 280, height: 600 } })
		}
		for (const [id, y] of [["t1", 0], ["t2", 88], ["t3", 0]] as const) {
			yield* play.fire(card(id), "layout", { layout: { x: 8, y, width: 264, height: 80 } })
		}
	})

describe("board on native", () => {
	it("carries a card to another column with a long press and a pan, and asks for the edit", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Board, props)
				yield* play.expect(role("heading", { name: "Todo" })).toExist()
				// the points total, and Doing at its limit
				yield* play.expect(Locator.text("8")).toExist()
				yield* lay(play)
				yield* play.fire(card("t1"), "longPress", press)
				yield* play.fire(card("t1"), "pan", gesture(300, 60))
				yield* play.expect(Locator.text("Drop a card here")).toExist()
				yield* play.fire(card("t1"), "panEnd", gesture(300, 60))
				const edit = play.root.emitted.find((e) => e._tag === "RequestedEdit")
				expect(edit).toMatchObject({ item: "t1", key: "status", value: "doing" })
				// it sits in Doing at once, below T-3, and Doing is now over its limit
				expect(play.root.emitted).toContainEqual(BoardEvents.RequestedReorder({ item: "t1", before: null }))
				yield* play.expect(Locator.text("2/1")).toExist()
			}),
		))

	it("reorders within a column, and a refusal sends the card back with the reason", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Board, props)
				yield* lay(play)
				yield* play.fire(card("t2"), "longPress", press)
				yield* play.fire(card("t2"), "pan", gesture(0, -100))
				yield* play.fire(card("t2"), "panEnd", gesture(0, -100))
				expect(play.root.emitted).toContainEqual(BoardEvents.RequestedReorder({ item: "t2", before: "t1" }))
				// Move… from the screen reader's actions, to Done; the app refuses
				yield* play.fire(card("t3"), "accessibilityAction", { actionName: "move" })
				yield* play.fire(role("radio", { name: "Done" }), "press", press)
				const edit = play.root.emitted.find((e) => e._tag === "RequestedEdit")
				expect(edit).toMatchObject({ item: "t3", value: "done" })
				const request = edit?._tag === "RequestedEdit" ? edit.request : ""
				yield* play.expect(role("heading", { name: "Done" })).toExist()
				play.root.setProps({ ...props, outcomes: [{ _tag: "Refused", request, reason: "Ship it needs a review first." }] })
				yield* play.expect(Locator.text("Ship it needs a review first.")).toExist()
				yield* play.fire(role("button", { name: "Dismiss" }), "press", press)
				yield* play.expect(Locator.text("Ship it needs a review first.")).toBeAbsent()
			}),
		))

	it("opens a card on a tap, and asks for a new one from a column's +", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Board, { ...props, create: "New task" })
				yield* play.fire(card("t1"), "press", press)
				expect(play.root.emitted).toContainEqual(BoardEvents.RequestedOpen({ item: "t1" }))
				yield* play.fire(role("button", { name: "New task in Doing" }), "press", press)
				expect(play.root.emitted).toContainEqual(BoardEvents.RequestedCreate({ group: "doing" }))
			}),
		))
})
