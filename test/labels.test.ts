import { describe, expect, it } from "vitest"
import { changeLabels, keepLabels, labelChoices, type LabelSet } from "../src/domain/Labels.ts"

// Labels a team edits: names stay unique, a single-select group keeps one label per record, and
// removing a group sets its labels free.

const set: LabelSet = {
	groups: [{ id: "type", name: "Type", exclusive: true }],
	labels: [
		{ id: "bug", name: "Bug", tone: "red", group: "type" },
		{ id: "feature", name: "Feature", tone: "indigo", group: "type" },
		{ id: "docs", name: "Docs", tone: "gray", group: null },
	],
}
const applied = (change: Parameters<typeof changeLabels>[1]) => {
	const result = changeLabels(set, change, "new")
	if ("problem" in result) throw new Error(result.problem)
	return result.set
}

describe("changeLabels", () => {
	it("renames and recolors, and refuses a name taken or empty", () => {
		expect(applied({ _tag: "Rename", label: "bug", name: " Defect " }).labels[0]).toMatchObject({ name: "Defect" })
		expect(applied({ _tag: "Recolor", label: "docs", tone: "blue" }).labels[2]).toMatchObject({ tone: "blue" })
		expect(changeLabels(set, { _tag: "Rename", label: "bug", name: "docs" }, "x")).toEqual({ problem: "There's already a label called Docs." })
		expect(changeLabels(set, { _tag: "Add", name: " ", tone: "red", group: null }, "x")).toEqual({ problem: "Name the label." })
	})

	it("moves a label between groups, and a removed group sets its labels free", () => {
		expect(applied({ _tag: "Move", label: "docs", group: "type" }).labels[2]).toMatchObject({ group: "type" })
		expect(changeLabels(set, { _tag: "Move", label: "docs", group: "gone" }, "x")).toEqual({ problem: "That group no longer exists." })
		const freed = applied({ _tag: "RemoveGroup", group: "type" })
		expect(freed.groups).toEqual([])
		expect(freed.labels.map((l) => l.group)).toEqual([null, null, null])
	})
})

describe("keepLabels", () => {
	it("keeps one label of a single-select group: the one just added wins", () => {
		expect(keepLabels(set, ["bug", "docs"], ["bug", "docs", "feature"])).toEqual(["docs", "feature"])
		expect(keepLabels(set, [], ["bug", "feature"])).toEqual(["bug"])
		expect(keepLabels(set, ["gone"], ["gone", "docs"])).toEqual(["docs"])
	})

	it("lists the free labels first as a field's choices", () => {
		expect(labelChoices(set).map((o) => o.value)).toEqual(["docs", "bug", "feature"])
	})
})
