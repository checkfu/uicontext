import { HtmlCommand } from "effect/ui/html"
import { Story } from "effect/ui/testing"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { cssOf } from "../src/canvas/InspectPanel.ts"
import { dropChanges, LayerTree } from "../src/canvas/LayerTree.ts"
import { evaluateNumber } from "../src/canvas/NumberScrubber.ts"
import { applyChanges, indexScene, inFrame, type Shape } from "../src/canvas/Scene.ts"
import { defaultDrawStyle, styleChanges, withStyle } from "../src/canvas/StylePanel.ts"
import { versionTime } from "../src/canvas/VersionHistory.ts"
import { pickTarget } from "../src/canvas/Viewport.ts"
import { reinstance, variantWith } from "../src/templates/design-tool/components/instances.ts"
import { resolveTokens } from "../src/templates/design-tool/domain/Design.ts"
import { allComponents, colorTokens, instanceOf } from "../src/templates/design-tool/services/seed.ts"

const rect = (id: string, parent: string | null = null): Shape => ({ id, kind: "rect", name: id, parent, x: 0, y: 0, w: 10, h: 10 })

describe("number fields", () => {
	it("evaluate maths, whole or relative to the value", () => {
		expect(evaluateNumber("120/3", 7)).toBe(40)
		expect(evaluateNumber("+8", 100)).toBe(108)
		expect(evaluateNumber("*2", 21)).toBe(42)
		expect(evaluateNumber("(16+8)*2", null)).toBe(48)
		expect(evaluateNumber("-4", 10)).toBe(-4)
		expect(evaluateNumber("45°", 0)).toBe(45)
		expect(evaluateNumber("1/0", 0)).toBeNull()
		expect(evaluateNumber("abc", 0)).toBeNull()
		expect(evaluateNumber("", 0)).toBeNull()
	})
})

describe("picking on the canvas", () => {
	const scene = [
		...inFrame({ id: "board", kind: "frame", name: "Home", x: 0, y: 0, w: 400, h: 400 }, [
			{ id: "group", kind: "group", name: "Card", x: 10, y: 10, w: 100, h: 100 },
		]),
		{ ...rect("child"), parent: "group" },
		rect("loose"),
	]
	const index = indexScene(scene)

	it("picks a board's direct child, the deepest layer with Mod, and inside the entered group", () => {
		expect(pickTarget(index, "child", null, false)).toBe("group")
		expect(pickTarget(index, "child", null, true)).toBe("child")
		expect(pickTarget(index, "child", "group", false)).toBe("child")
		expect(pickTarget(index, "loose", null, false)).toBe("loose")
		// a board with layers on it is picked by its name label, not its empty area
		expect(pickTarget(index, "board", null, false)).toBeNull()
	})
})

describe("layer tree rename", () => {
	it("selects the whole name, so typing replaces it", () =>
		Effect.runPromise(Effect.scoped(Effect.gen(function* () {
			const s = yield* Story.make(LayerTree, { label: "Layers", shapes: [rect("card")], selection: [] })
			s.send({ _tag: "DoubleClickedRow", id: "card" })
			expect(s.model.renaming).toEqual({ id: "card", name: "card" })
			s.resolve(HtmlCommand.Focus, { found: true })
			s.resolve(HtmlCommand.Select, { found: true })
			expect(s.current.pending).toEqual([])
		}))))
})

describe("layer tree drops", () => {
	it("reads front-most first: above a row is on top of it", () => {
		const shapes = [rect("a"), rect("b"), rect("c")]
		expect(applyChanges(shapes, dropChanges(shapes, ["a"], "c", "before")).map((s) => s.id)).toEqual(["b", "c", "a"])
		expect(applyChanges(shapes, dropChanges(shapes, ["c"], "a", "after")).map((s) => s.id)).toEqual(["c", "a", "b"])
		const frame: Shape = { id: "f", kind: "frame", name: "F", x: 0, y: 0, w: 100, h: 100 }
		const inside = applyChanges([frame, rect("a")], dropChanges([frame, rect("a")], ["a"], "f", "inside"))
		expect(inside.find((s) => s.id === "a")!.parent).toBe("f")
		expect(dropChanges([frame, { ...rect("a"), parent: "f" }], ["f"], "a", "inside")).toEqual([])
	})

	it("lands a layer dropped into a frame inside it, not hanging off it", () => {
		const a: Shape = { id: "a", kind: "frame", name: "A", x: 0, y: 0, w: 400, h: 400 }
		const b: Shape = { id: "b", kind: "frame", name: "B", x: 1000, y: 0, w: 400, h: 400 }
		const dot: Shape = { id: "d", kind: "rect", name: "D", parent: "a", x: 40, y: 30, w: 50, h: 50 }
		const free: Shape = { id: "x", kind: "rect", name: "X", x: 600, y: 600, w: 100, h: 40 }
		const scene = [a, b, dot, free]
		const at = (changes: ReturnType<typeof dropChanges>, id: string, shapes = scene) => {
			const s = applyChanges(shapes, changes).find((s) => s.id === id)!
			return [s.parent, s.x, s.y]
		}
		// from another frame: where it sat in that one
		expect(at(dropChanges(scene, ["d"], "b", "inside"), "d")).toEqual(["b", 1040, 30])
		// from the page: the middle
		expect(at(dropChanges(scene, ["x"], "b", "inside"), "x")).toEqual(["b", 1150, 180])
		// beside a row inside the frame does the same
		const withRow = [...scene, { ...free, id: "y", parent: "b", x: 1010, y: 10 }]
		expect(at(dropChanges(withRow, ["d"], "y", "after"), "d", withRow)).toEqual(["b", 1040, 30])
	})
})

describe("handoff and history", () => {
	it("writes CSS with tokens as variables", () => {
		const card: Shape = { id: "c", kind: "rect", name: "Habit card", x: 0, y: 0, w: 342, h: 88, radius: 16, fills: [{ id: "f", color: "#FFFFFF", token: "color/bg" }] }
		expect(cssOf(card)).toEqual([["width", "342px"], ["height", "88px"], ["border-radius", "16px"], ["background", "var(--color-bg)"]])
	})

	it("says when a version was saved, switching to a date after a week", () => {
		const now = "2026-11-30T13:45:00.000Z"
		const utc = { locale: "en-US", timeZone: "UTC" }
		expect(versionTime("2026-11-30T13:44:40.000Z", now, utc)).toBe("Just now")
		expect(versionTime("2026-11-30T13:13:00.000Z", now, utc)).toBe("32 min ago")
		expect(versionTime("2026-11-29T11:45:00.000Z", now, utc)).toBe("Yesterday, 11:45 AM")
		expect(versionTime("2026-11-02T09:00:00.000Z", now, utc)).toBe("Nov 2, 2026")
		// the reader's language and time zone
		expect(versionTime("2026-11-02T09:00:00.000Z", now, { locale: "ja-JP", timeZone: "Asia/Tokyo" })).toBe("2026年11月2日")
		expect(versionTime("2026-11-29T16:00:00.000Z", now, { locale: "en-US", timeZone: "Asia/Tokyo" })).toBe("Today, 1:00 AM")
	})
})

describe("components and tokens", () => {
	it("swaps an instance's variant and keeps its text", () => {
		const instance = instanceOf("btn-primary-lg", "cta", 0, 0, null, { Label: "Get started" }, 326)
		const next = variantWith(allComponents, "btn-primary-lg", "variant", "ghost")!
		expect(next.id).toBe("btn-ghost-lg")
		const swapped = applyChanges(instance, reinstance(instance, allComponents, "cta", next.id))
		expect(swapped.find((s) => s.id === "cta")!.component).toBe("btn-ghost-lg")
		expect(swapped.find((s) => s.parent === "cta" && s.kind === "text")!.text).toBe("Get started")
	})

	it("draws token paints in the chosen mode", () => {
		const shape: Shape = { id: "s", kind: "rect", name: "S", x: 0, y: 0, w: 1, h: 1, fills: [{ id: "f", color: "#FFFFFF", token: "color/bg" }] }
		expect(resolveTokens([shape], colorTokens, "dark")[0]!.fills![0]!.color).toBe("#0F1115")
	})
})

describe("whiteboard styles", () => {
	it("applies a pick to what it fits and to the next shapes", () => {
		const style = withStyle(defaultDrawStyle, { _tag: "fill", mode: "tint" })
		expect(style.fill).toBe("#1E1E1E2E")
		const note: Shape = { id: "n", kind: "sticky", name: "Sticky", x: 0, y: 0, w: 180, h: 180 }
		const box: Shape = { id: "b", kind: "rect", name: "Box", x: 0, y: 0, w: 10, h: 10 }
		const [change] = styleChanges([note, box], ["n", "b"], style, { _tag: "fill", mode: "tint" })
		expect(change).toMatchObject({ _tag: "Patch", patches: [{ id: "b" }] })
	})
})
