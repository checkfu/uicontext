import { describe, expect, it } from "vitest"
import { applyChanges, patch, type Shape } from "../src/canvas/Scene.ts"
import { bindableFields, bindChanges, numberTokensFor, changeTokens, fillTokenChanges, settleBindings, type DesignPage, type FileTokens, mergeTokens, parseTokens, resolveTokens, tokensJson } from "../src/templates/design-tool/domain/Design.ts"

const tokens: FileTokens = {
	colors: [{ name: "color/bg", light: "#FFFFFF", dark: "#111111" }],
	numbers: [{ name: "radius/md", value: 8 }],
	text: [{ name: "text/body", size: 16, weight: 400, lineHeight: 1.5 }],
}
const card: Shape = { id: "c", kind: "rect", name: "Card", parent: null, x: 0, y: 0, w: 100, h: 60, fills: [{ id: "f", color: "#FFFFFF", token: "color/bg" }] }
const label: Shape = { id: "t", kind: "text", name: "Label", parent: null, x: 0, y: 0, w: 100, h: 20, text: "Hi", font: { family: "Inter", size: 12, weight: 700, lineHeight: 1.2, letterSpacing: 0, align: "left" } }
const pages: ReadonlyArray<DesignPage> = [{ id: "p", name: "Page", shapes: [card, label] }]

describe("design tokens", () => {
	it("binds a corner radius and a text style, and draws them from the token", () => {
		const bound = applyChanges([card, label], [bindChanges([card, label], ["c"], "radius", "radius/md", tokens), bindChanges([card, label], ["t"], "text", "text/body", tokens)])
		expect(bound[0]).toMatchObject({ radius: 8, bindings: { radius: "radius/md" } })
		expect(bound[1]!.font).toMatchObject({ size: 16, weight: 400, lineHeight: 1.5 })
		const edited = changeTokens(tokens, pages, { _tag: "EditedNumber", name: "radius/md", value: 12 }).tokens
		expect(resolveTokens(bound, edited.colors, "dark", edited)[0]).toMatchObject({ radius: 12, fills: [{ color: "#111111" }] })
		expect(applyChanges(bound, [bindChanges(bound, ["c"], "radius", null, tokens)])[0]!.bindings).toEqual({})
	})

	it("adds, renames and removes tokens, carrying the layers along", () => {
		const added = changeTokens(tokens, pages, { _tag: "AddedToken", kind: "color" })
		expect(added.tokens.colors.map((t) => t.name)).toEqual(["color/bg", "color/new"])
		const renamed = changeTokens(tokens, pages, { _tag: "RenamedToken", kind: "color", from: "color/bg", to: "color/surface" })
		expect(renamed.pages[0]!.shapes[0]!.fills![0]!.token).toBe("color/surface")
		// onto a taken name: nothing
		expect(changeTokens(added.tokens, pages, { _tag: "RenamedToken", kind: "color", from: "color/new", to: "color/bg" }).tokens).toBe(added.tokens)
		const removed = changeTokens(tokens, pages, { _tag: "RemovedToken", kind: "color", name: "color/bg" })
		expect(removed.pages[0]!.shapes[0]!.fills![0]).toEqual({ id: "f", color: "#FFFFFF" })
	})

	it("writes and reads a tokens document, nested or flat, and merges it in", () => {
		expect(parseTokens(tokensJson(tokens))).toEqual(tokens)
		const nested = parseTokens(JSON.stringify({ color: { $type: "color", accent: { $value: "#3366FF" } }, space: { sm: { $type: "dimension", $value: "4px" } } }))
		expect(nested).toEqual({ colors: [{ name: "color/accent", light: "#3366FF", dark: "#3366FF" }], numbers: [{ name: "space/sm", value: 4 }], text: [] })
		expect(parseTokens("not json")).toBe(null)
		expect(parseTokens("{}")).toBe(null)
		const merged = mergeTokens(tokens, { colors: [{ name: "color/bg", light: "#FAFAFA", dark: "#000000" }], numbers: [], text: [] })
		expect(merged.colors).toEqual([{ name: "color/bg", light: "#FAFAFA", dark: "#000000" }])
	})

	it("offers the fields a selection can bind, and lets go of a field typed over", () => {
		expect(bindableFields([card], tokens)).toEqual(["radius"])
		expect(bindableFields([label], tokens)).toEqual(["radius", "text"])
		const bound = applyChanges([card], [bindChanges([card], ["c"], "radius", "radius/md", tokens)])
		expect(settleBindings(bound, tokens)).toBeNull()
		const typed = applyChanges(bound, [patch([{ id: "c", patch: { radius: 3 } }])])
		expect(applyChanges(typed, [settleBindings(typed, tokens)!])[0]).toMatchObject({ radius: 3, bindings: {} })
	})

	it("fills a layer from a color token", () => {
		const plain: Shape = { ...card, fills: [{ id: "f", color: "#000000" }] }
		const filled = applyChanges([plain], [fillTokenChanges([plain], ["c"], tokens.colors[0]!)])
		expect(filled[0]!.fills).toEqual([{ id: "f", color: "#FFFFFF", token: "color/bg" }])
	})

	it("offers each field only the number tokens of its kind", () => {
		const numbers = [{ name: "radius/md", value: 8 }, { name: "space/4", value: 16 }, { name: "stroke/thin", value: 1 }, { name: "number/new", value: 8 }]
		const names = (field: "radius" | "gap" | "padding" | "strokeWidth") => numberTokensFor(field, numbers).map((t) => t.name)
		expect(names("radius")).toEqual(["radius/md", "number/new"])
		expect(names("gap")).toEqual(["space/4", "number/new"])
		expect(names("padding")).toEqual(["space/4", "number/new"])
		expect(names("strokeWidth")).toEqual(["stroke/thin", "number/new"])
		const stack: Shape = { id: "s", kind: "frame", name: "Stack", parent: null, x: 0, y: 0, w: 100, h: 100, layout: { direction: "column", gap: 8, padding: [16, 16, 16, 16], alignX: "start", alignY: "start" } }
		expect(bindableFields([stack], { numbers: [{ name: "radius/md", value: 8 }], text: [] })).toEqual(["radius"])
	})
})
