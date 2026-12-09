import { describe, expect, it } from "vitest"
import { arrange, arranged, type Arrangement, type ArrangementChange, emptyArrangement } from "../src/domain/Arrangement.ts"

// A person's own arrangement of a shared list: each change gives the new one or says why not.

const statuses = ["backlog", "done"]
const step = (a: Arrangement, change: ArrangementChange) => {
	const result = arrange(a, change, statuses)
	if (result._tag === "Refused") throw new Error(result.reason)
	return result.arrangement
}
const items = ["a", "b", "c", "d"].map((id) => ({ id }))

describe("arrangement", () => {
	it("pins in order, moves a pin, and shows each item once: pinned, then sections, then the rest", () => {
		let a = step(emptyArrangement, { _tag: "Pin", ids: ["c"], pinned: true })
		a = step(a, { _tag: "Pin", ids: ["a"], pinned: true })
		a = step(a, { _tag: "MovePin", id: "a", direction: "up" })
		expect(a.pinned).toEqual(["a", "c"])
		a = step(a, { _tag: "CreateSection", id: "s", name: "  Release  " })
		a = step(a, { _tag: "File", ids: ["b", "c"], section: "s" })
		const layout = arranged(items, a)
		expect(layout.pinned.map((x) => x.id)).toEqual(["a", "c"])
		expect(layout.sections.map((s) => [s.section.name, s.items.map((x) => x.id)])).toEqual([["Release", ["b"]]])
		expect(layout.rest.map((x) => x.id)).toEqual(["d"])
	})

	it("removing a section sends its items back; a chosen status can go back to automatic", () => {
		let a = step(emptyArrangement, { _tag: "CreateSection", id: "s", name: "Release" })
		a = step(a, { _tag: "File", ids: ["b"], section: "s" })
		a = step(a, { _tag: "Choose", ids: ["b"], status: "done" })
		a = step(a, { _tag: "RemoveSection", section: "s" })
		expect(arranged(items, a).rest.map((x) => x.id)).toEqual(["a", "b", "c", "d"])
		expect(a.chosen).toEqual({ b: "done" })
		expect(step(a, { _tag: "Choose", ids: ["b"], status: "" }).chosen).toEqual({})
	})

	it("refuses with a sentence: a blank or taken name, a gone section, a status nobody can choose", () => {
		const a = step(emptyArrangement, { _tag: "CreateSection", id: "s", name: "Release" })
		expect(arrange(a, { _tag: "CreateSection", id: "t", name: " " }, statuses)).toEqual({ _tag: "Refused", reason: "Name the section first." })
		expect(arrange(a, { _tag: "CreateSection", id: "t", name: "release" }, statuses)).toEqual({ _tag: "Refused", reason: "You already have a section called “release”." })
		expect(arrange(a, { _tag: "File", ids: ["a"], section: "gone" }, statuses)).toEqual({ _tag: "Refused", reason: "That section is gone." })
		expect(arrange(a, { _tag: "Choose", ids: ["a"], status: "shipped" }, statuses)).toEqual({ _tag: "Refused", reason: "That status isn't one you can choose." })
	})
})
