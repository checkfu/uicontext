import { describe, expect, it } from "vitest"
import { type LayerTreeModel, type LayerTreeProps, rowsOf } from "../src/canvas/LayerTree.core.ts"
import type { Shape } from "../src/canvas/Scene.ts"

const shape = (id: string, name: string, parent: string | null, kind: Shape["kind"] = "rect"): Shape => ({ id, kind, name, parent, x: 0, y: 0, w: 10, h: 10 })
const props: LayerTreeProps = {
	label: "Layers",
	selection: [],
	shapes: [
		shape("home", "Home", null, "frame"),
		shape("card", "Card", "home", "group"),
		shape("title", "Title", "card", "text"),
		shape("button", "Sign in button", "card"),
		shape("settings", "Settings", null, "frame"),
		shape("save", "Save button", "settings"),
	],
}
const model = (query: string): LayerTreeModel => ({ collapsed: [], expanded: [], renaming: null, drag: null, focus: null, anchor: null, query })
const shown = (query: string) => rowsOf(props, model(query)).map((r) => `${"  ".repeat(r.depth)}${r.shape.name}${r.match ? " *" : ""}`)

describe("searching the layers", () => {
	it("shows every match with the containers above it, opened", () => {
		expect(shown("BUTTON")).toEqual(["Settings", "  Save button *", "Home", "  Card", "    Sign in button *"])
	})

	it("shows the top level, closed, when the search is empty or blank", () => {
		expect(shown("")).toEqual(["Settings", "Home"])
		expect(shown("  ")).toEqual(["Settings", "Home"])
	})

	it("shows nothing when nothing matches", () => {
		expect(shown("checkout")).toEqual([])
	})
})
