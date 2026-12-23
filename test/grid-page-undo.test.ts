import { describe, expect, it } from "vitest"
import { gridKey } from "../src/grid/Keys.ts"

// Mod+Z with a cell focused was the grid's even when it had nothing to take back, so the page's own
// undo (a column retired from the grid's header, say) never ran.

const press = (key: string) => ({ key, code: "", shift: false, alt: false, ctrl: false, meta: true, editable: false, repeat: false, composing: false, timeStamp: 0 }) as unknown as Parameters<ReturnType<typeof gridKey>>[0]
const none = { history: [], future: [], dropped: null }
const change = [{ item: "a", key: "size", before: 1, after: 2 }] as never

describe("Mod+Z with a grid's cell focused", () => {
	it("is the page's while the grid has no steps of its own", () => {
		expect(gridKey(none)(press("z"))).toBeUndefined()
		expect(gridKey(none)(press("y"))).toBeUndefined()
		expect(gridKey(none)(press("a"))).toBeDefined()
	})

	it("is the grid's with a step to take back, one to bring again, or words Escape dropped", () => {
		expect(gridKey({ ...none, history: [change] })(press("z"))).toBeDefined()
		expect(gridKey({ ...none, future: [change] })(press("z"))).toBeDefined()
		expect(gridKey({ ...none, dropped: { item: "a", key: "size", text: "3" } })(press("z"))).toBeDefined()
	})
})
