import { describe, expect, it } from "vitest"
import { closesLoop, daysBetween, dependenciesOf, dependentsOf, forecastOf, shiftDependents, violationsOf } from "../src/domain/Dependency.ts"
import type { Item } from "../src/domain/Record.ts"
import { ancestorsOf, descendantsOf, MAX_DEPTH, nestRecords, nestRefusal, parentOf } from "../src/domain/RecordTree.ts"
import { layoutOf } from "../src/RecordList.core.ts"

const row = (id: string, values: Item["values"] = {}): Item => ({ id, title: id, values })

describe("sub-items", () => {
	const items = [row("a"), row("a1", { parent: ["a"] }), row("b"), row("a2", { parent: ["a"] }), row("a1x", { parent: "a1" })]

	it("reads a parent from a relation or a plain id", () => {
		expect(parentOf(items[1]!, "parent")).toBe("a")
		expect(parentOf(items[4]!, "parent")).toBe("a1")
		expect(parentOf(row("x", { parent: [] }), "parent")).toBeNull()
	})

	it("nests rows under their parent in the order given, and folds a parent's rows away", () => {
		expect(nestRecords(items, "parent").map((r) => [r.item.id, r.depth, r.children])).toEqual([
			["a", 0, 2], ["a1", 1, 1], ["a1x", 2, 0], ["a2", 1, 0], ["b", 0, 0],
		])
		expect(nestRecords(items, "parent", ["a1"]).map((r) => r.item.id)).toEqual(["a", "a1", "a2", "b"])
		expect(nestRecords(items, "parent", ["a"]).map((r) => [r.item.id, r.folded])).toEqual([["a", true], ["b", false]])
	})

	it("keeps a row whose parent isn't shown at the top, and breaks a loop of parents", () => {
		expect(nestRecords([items[1]!, items[2]!], "parent").map((r) => [r.item.id, r.depth])).toEqual([["a1", 0], ["b", 0]])
		const loop = [row("p", { parent: ["q"] }), row("q", { parent: ["p"] })]
		expect(nestRecords(loop, "parent").map((r) => [r.item.id, r.depth])).toEqual([["p", 0], ["q", 1]])
	})

	it("refuses a parent under the record itself or past the deepest level", () => {
		expect(descendantsOf(items, "parent", "a")).toEqual(["a1", "a2", "a1x"])
		expect(ancestorsOf(items, "parent", "a1x")).toEqual(["a1", "a"])
		expect(nestRefusal(items, "parent", "a", "a1x")).not.toBeNull()
		expect(nestRefusal(items, "parent", "a", "a")).not.toBeNull()
		expect(nestRefusal(items, "parent", "b", "a1x")).toBeNull()
		expect(nestRefusal(items, "parent", "a1", null)).toBeNull()
		const chain = Array.from({ length: MAX_DEPTH + 1 }, (_, n) => row(`c${n}`, n === 0 ? {} : { parent: [`c${n - 1}`] }))
		expect(nestRefusal([...chain, row("z")], "parent", "z", `c${MAX_DEPTH}`)).not.toBeNull()
		expect(nestRefusal([...chain, row("z")], "parent", "z", `c${MAX_DEPTH - 1}`)).toBeNull()
	})

	it("nests a record list's rows when its view names the parent field", () => {
		const fields = [{ key: "parent", label: "Parent", kind: "relation" as const }]
		const props = { label: "Tasks", records: items, fields, view: { subItems: "parent" } }
		const rows = layoutOf(props, []).entries.flatMap((e) => (e._tag === "Row" ? [[e.item.id, e.item.depth ?? 0, e.children]] : []))
		expect(rows).toEqual([["a", 0, 2], ["a1", 1, 1], ["a1x", 2, 0], ["a2", 1, 0], ["b", 0, 0]])
		const folded = layoutOf({ ...props, records: [...items] }, ["r:a"])
		expect(folded.rows).toEqual(["a", "b"])
		expect(folded.order).toHaveLength(5)
	})
})

describe("dependencies", () => {
	const span = { start: "start", end: "end" }
	const items = [
		row("design", { start: "2026-12-01", end: "2026-12-04" }),
		row("build", { start: "2026-12-05", end: "2026-12-10", blockedBy: ["design"] }),
		row("ship", { start: "2026-12-10T09:00:00Z", end: "2026-12-11", blockedBy: ["build", "gone"] }),
		row("notes", { blockedBy: ["ship"] }),
	]
	const deps = dependenciesOf(items, "blockedBy")

	it("reads the lines from the blocking field, leaving out ids that aren't there", () => {
		expect(deps).toEqual([{ from: "design", to: "build" }, { from: "build", to: "ship" }, { from: "ship", to: "notes" }])
		expect(dependentsOf(deps, "design")).toEqual(["build", "ship", "notes"])
		expect(closesLoop(deps, "ship", "design")).toBe(true)
		expect(closesLoop(deps, "design", "ship")).toBe(false)
	})

	it("moves what a record blocks by the days its end moved, keeping times and skipping undated records", () => {
		expect(shiftDependents(items, deps, "build", 2, span)).toEqual([
			{ item: "ship", key: "start", value: "2026-12-12T09:00:00Z" },
			{ item: "ship", key: "end", value: "2026-12-13" },
		])
		expect(shiftDependents(items, deps, "build", 0, span)).toEqual([])
		expect(daysBetween("2026-12-10", "2026-12-12")).toBe(2)
		expect(daysBetween(null, "2026-12-12")).toBeNull()
	})

	it("finds the lines whose record starts on or before its blocker ends", () => {
		expect(violationsOf(items, deps, span)).toEqual([{ from: "build", to: "ship", days: 0 }])
	})

	it("forecasts where a late blocker pushes each record, down the chain, leaving out undated ones", () => {
		const lands = forecastOf(items, deps, span)
		expect(lands.get("build")).toEqual({ start: "2026-12-05", end: "2026-12-10", slip: 0, late: [] })
		expect(lands.get("ship")).toEqual({ start: "2026-12-11", end: "2026-12-12", slip: 1, late: ["build"] })
		expect(lands.has("notes")).toBe(false)
		const late = forecastOf([row("a", { start: "2026-12-01", end: "2026-12-20" }), ...items.slice(1)], [{ from: "a", to: "build" }, ...deps.slice(1)], span)
		expect(late.get("ship")).toMatchObject({ start: "2026-12-27", slip: 17 })
	})
})
