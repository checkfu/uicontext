import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"

// The kit's largest files, and the most lines each may have. A piece that lives in one file is one
// closure over its state, which an app can only change by forking it, so these don't grow: what a
// file needs goes into a module of its own beside it, as the Data Grid's are in src/grid/. A file
// over its number fails here; one under it fails too, until its number comes down with it.

/** A text's lines, as an editor counts them: one per line break, and a last one without a break. */
const linesOf = (text: string) => (text === "" ? 0 : text.split("\n").length - (text.endsWith("\n") ? 1 : 0))

/** Each file and its budget: the lines it had when the number was set. */
const budget: ReadonlyArray<readonly [path: string, lines: number]> = [
	["src/EditorMount.ts", 3245],
	["src/DataGrid.ts", 2254],
	["src/Blocks.ts", 2714],
	["src/RecordList.ts", 2198],
]

describe("line budget", () => {
	it("counts a line break as a line, and a last line without one", () => {
		expect(linesOf("")).toBe(0)
		expect(linesOf("const a = 1\n")).toBe(1)
		expect(linesOf("const a = 1\nconst b = 2")).toBe(2)
	})

	it.each(budget)("%s is at its line budget", (path, allowed) => {
		const count = linesOf(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"))
		if (count > allowed) throw new Error(`${path} is ${count} lines, over its budget of ${allowed}. Move what grew into a module of its own, as the Data Grid's are in src/grid/.`)
		if (count < allowed) throw new Error(`${path} is ${count} lines, under its budget of ${allowed}. Lower its number in test/line-budget.test.ts, so budgets only come down.`)
	})
})
