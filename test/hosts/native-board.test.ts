import { Locator, Play } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { BoardEvents, type BoardProps } from "../../src/Board.core.ts"
import { CalendarEvents, type CalendarProps } from "../../src/Calendar.core.ts"
import { Board } from "../../src/native/Board.ts"
import { Calendar } from "../../src/native/Calendar.ts"
import { languages } from "../../src/native/tokens.ts"
import { role, run, styleOf } from "./native.ts"

// The board on a phone: a long press picks a card up, a pan carries it, and the shared rules plan
// where it lands; "Move…" does the same from a sheet.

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
	it("counts each column in all while the filter hides cards, and offers Clear filters under the columns", () =>
		run(
			Effect.gen(function* () {
				const filtered = { ...props, view: { groupBy: "status", filter: { match: "all" as const, conditions: [{ key: "points", op: "lt" as const, value: 5 }] } }, noun: { one: "task", other: "tasks" } }
				const play = yield* Play.make(Board, filtered)
				yield* play.expect(Locator.text("1 / 2")).toExist()
				yield* play.expect(Locator.text("2 tasks hidden by filters")).toExist()
				yield* play.fire(role("button", { name: "Clear filters" }), "press", press)
				const [cleared] = play.root.emitted
				expect(cleared?._tag === "RequestedView" && cleared.view.filter.conditions).toEqual([])
				expect(cleared?._tag === "RequestedView" && cleared.view.groupBy).toBe("status")
			}),
		))

	it("hides a column from its menu, and the rail after the last column shows it again", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Board, { ...props, hiddenColumns: ["done"] })
				yield* play.expect(role("heading", { name: "Done" })).toBeAbsent()
				yield* play.expect(role("heading", { name: "Hidden columns" })).toExist()
				yield* play.fire(role("button", { name: "Show Done, 0" }), "press", { x: 0, y: 0 })
				expect(play.root.emitted).toContainEqual(BoardEvents.RequestedColumnVisibility({ group: "done", hidden: false }))
				yield* play.fire(role("button", { name: "Doing options" }), "press", { x: 0, y: 0 })
				yield* play.fire(role("menuitem", { name: "Hide column" }), "press", { x: 0, y: 0 })
				expect(play.root.emitted).toContainEqual(BoardEvents.RequestedColumnVisibility({ group: "doing", hidden: true }))
			}),
		))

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

	it("draws the carried card over the columns, from where it was, so no column clips it", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Board, props)
				yield* lay(play)
				yield* play.fire(card("t3"), "longPress", press)
				// not measured yet: it lifts in place
				yield* play.expect(Locator.testId("carried-card")).toBeAbsent()
				yield* play.fire(card("t3"), "pan", gesture(0, 10))
				yield* play.fire(card("t3"), "panEnd", gesture(0, 10))
				// the row starts 40 down and is scrolled 100 sideways; Doing's cards start 44 under its head, scrolled 20
				yield* play.fire(Locator.testId("columns"), "layout", { layout: { x: 0, y: 40, width: 390, height: 600 } })
				yield* play.fire(Locator.testId("columns"), "scrollEndDrag", { x: 100, y: 0, contentWidth: 880, contentHeight: 600, width: 390, height: 600 })
				yield* play.fire(Locator.testId("cards-doing"), "layout", { layout: { x: 0, y: 44, width: 280, height: 556 } })
				yield* play.fire(Locator.testId("cards-doing"), "scrollEndDrag", { x: 0, y: 20, contentWidth: 280, contentHeight: 900, width: 280, height: 556 })
				yield* play.fire(card("t3"), "longPress", press)
				yield* play.fire(card("t3"), "pan", gesture(-150, 30))
				const carried = play.root.get(Locator.testId("carried-card"))
				expect(styleOf(carried)).toMatchObject({ pointerEvents: "none" })
				expect(styleOf(play.root.get(card("t3")))).toMatchObject({ opacity: languages.default.state.dragged })
				expect(styleOf(carried)).toMatchObject({ position: "absolute", left: 292 - 100 + 8, top: 40 + 44 + 0 - 20, width: 264 })
				// the card in Doing stays, faded, holding the pan
				yield* play.fire(card("t3"), "panEnd", gesture(-150, 30))
				yield* play.expect(Locator.testId("carried-card")).toBeAbsent()
				expect(play.root.emitted.find((e) => e._tag === "RequestedEdit")).toMatchObject({ item: "t3", value: "todo" })
			}),
		))

	it("takes a card into a sorted column in its own order, and says so while it's carried", () =>
		run(
			Effect.gen(function* () {
				const sorted: BoardProps = { ...props, view: { groupBy: "status", sort: [{ key: "points", direction: "desc" }] } }
				const play = yield* Play.make(Board, sorted)
				yield* lay(play)
				yield* play.fire(card("t1"), "longPress", press)
				yield* play.fire(card("t1"), "pan", gesture(300, 60))
				yield* play.expect(Locator.testId("sorted-hint-doing")).toExist()
				yield* play.expect(Locator.text("Sorted by Points")).toExist()
				yield* play.expect(Locator.text("It lands in sort order")).toExist()
				yield* play.fire(card("t1"), "panEnd", gesture(300, 60))
				yield* play.expect(Locator.testId("sorted-hint-doing")).toBeAbsent()
				expect(play.root.emitted.find((e) => e._tag === "RequestedEdit")).toMatchObject({ item: "t1", key: "status", value: "doing" })
				// no place asked for: the sort decides
				expect(play.root.emitted.some((e) => e._tag === "RequestedReorder")).toBe(false)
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

	it("outlines each of a card's details, so they read apart and not as one run of words", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Board, { ...props, fields: [...props.fields, { key: "tag", label: "Tag", kind: "text" }], records: [{ ...props.records[0]!, values: { ...props.records[0]!.values, tag: "Public API v2" } }], card: [{ key: "tag" }, { key: "points" }] })
				for (const value of ["Public API v2", "3"]) {
					const outlined = play.root.all(Locator.tag("view").pipe(Locator.inside(card("t1")))).filter((n) => Locator.textOf(n) === value && Number(styleOf(n)["borderWidth"] ?? 0) > 0)
					expect(outlined).toHaveLength(1)
				}
			}),
		))
})

const calendar: CalendarProps = {
	label: "Tasks",
	month: "2026-12",
	today: "2026-12-03",
	locale: "en-US",
	create: "New task",
	fields: [
		{ key: "due", label: "Due", kind: "date" },
		{ key: "status", label: "Status", kind: "select", options: [{ value: "todo", label: "Todo" }] },
	],
	records: [
		{ id: "a", title: "Write the brief", values: { due: "2026-12-03T09:30", status: "todo" } },
		{ id: "b", title: "Review", values: { due: "2026-12-03" } },
		{ id: "c", title: "Ship it", values: { due: "2026-12-10" }, locked: "Shipped" },
	],
}

describe("calendar on native", () => {
	it("lists today's records, and another day's when it's tapped", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Calendar, calendar)
				yield* play.expect(Locator.text("December 2026")).toExist()
				yield* play.expect(Locator.text("Write the brief")).toExist()
				yield* play.expect(Locator.text("9:30 AM")).toExist()
				yield* play.expect(Locator.text("Todo")).toExist()
				yield* play.fire(Locator.testId("day-2026-12-10"), "press", press)
				yield* play.expect(Locator.text("Ship it")).toExist()
				yield* play.expect(Locator.text("Write the brief")).toBeAbsent()
				yield* play.fire(Locator.testId("day-2026-12-11"), "press", press)
				yield* play.expect(Locator.text("Nothing on this day")).toExist()
				yield* play.fire(Locator.testId("create"), "press", press)
				expect(play.root.emitted).toContainEqual(CalendarEvents.RequestedCreate({ values: { due: "2026-12-11" } }))
				yield* play.fire(Locator.testId("day-2026-12-10"), "press", press)
				yield* play.fire(Locator.testId("record-c"), "press", press)
				expect(play.root.emitted).toContainEqual(CalendarEvents.RequestedOpen({ item: "c" }))
			}),
		))

	it("moves a record to the next day tapped, keeping its time, and shows a refusal", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Calendar, calendar)
				yield* play.fire(Locator.testId("record-a"), "longPress", press)
				yield* play.expect(Locator.text("Pick a day for Write the brief")).toExist()
				yield* play.fire(Locator.testId("day-2026-12-08"), "press", press)
				const edit = play.root.emitted.find((e) => e._tag === "RequestedEdit")
				expect(edit).toMatchObject({ item: "a", key: "due", value: "2026-12-08T09:30" })
				yield* play.expect(Locator.text("Write the brief", { exact: false })).toExist()
				if (edit?._tag !== "RequestedEdit") return
				play.root.setProps({ ...calendar, outcomes: [{ _tag: "Refused", request: edit.request, reason: "Due dates are frozen" }] })
				yield* play.expect(Locator.text("Write the brief: Due dates are frozen")).toExist()
				yield* play.fire(role("button", { name: "Dismiss" }), "press", press)
				yield* play.expect(Locator.text("Write the brief: Due dates are frozen")).toBeAbsent()
			}),
		))

	it("leaves a locked record where it is, and asks for other months", () =>
		run(
			Effect.gen(function* () {
				const play = yield* Play.make(Calendar, calendar)
				yield* play.fire(Locator.testId("day-2026-12-10"), "press", press)
				yield* play.fire(Locator.testId("record-c"), "accessibilityAction", { actionName: "move" })
				yield* play.expect(Locator.text("Pick a day for Ship it", { exact: false })).toBeAbsent()
				yield* play.fire(Locator.testId("next-month"), "press", press)
				yield* play.fire(Locator.testId("previous-month"), "press", press)
				expect(play.root.emitted.filter((e) => e._tag === "RequestedMonth")).toEqual([
					CalendarEvents.RequestedMonth({ month: "2027-01" }),
					CalendarEvents.RequestedMonth({ month: "2026-11" }),
				])
			}),
		))
})
