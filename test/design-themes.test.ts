import { describe, expect, it } from "vitest"
import { changeTokens, copyTokens, type FileTokens, resolveTokens, themesOf, tokensJson } from "../src/templates/design-tool/domain/Design.ts"

const tokens: FileTokens = { colors: [{ name: "color/bg", light: "#FFFFFF", dark: "#000000" }], numbers: [{ name: "radius/md", value: 8 }], text: [] }

describe("token themes", () => {
	it("adds a theme from the one on show, edits it alone, renames and removes it", () => {
		const added = changeTokens(tokens, [], { _tag: "AddedTheme", name: "Brand", from: "dark" }).tokens
		expect(themesOf(added).map((t) => t.name)).toEqual(["Light", "Dark", "Brand"])
		expect(added.colors[0]!.themes).toEqual({ brand: "#000000" })
		// a name taken, in any case, adds nothing
		expect(changeTokens(added, [], { _tag: "AddedTheme", name: "dark", from: "light" }).tokens).toBe(added)
		const edited = changeTokens(added, [], { _tag: "EditedColor", name: "color/bg", mode: "brand", value: "#3D5AFE" }).tokens
		expect(edited.colors[0]).toMatchObject({ light: "#FFFFFF", dark: "#000000", themes: { brand: "#3D5AFE" } })
		const shape = { id: "s", kind: "rect", name: "Box", x: 0, y: 0, w: 1, h: 1, fills: [{ id: "f", color: "#FFFFFF", token: "color/bg" }] } as const
		expect(resolveTokens([shape], edited.colors, "brand")[0]!.fills![0]!.color).toBe("#3D5AFE")
		expect(JSON.parse(tokensJson(edited))["color/bg"].modes).toEqual({ dark: "#000000", Brand: "#3D5AFE" })
		const renamed = changeTokens(edited, [], { _tag: "RenamedTheme", id: "brand", name: "Spring" }).tokens
		expect(themesOf(renamed).at(-1)).toEqual({ id: "brand", name: "Spring" })
		const removed = changeTokens(renamed, [], { _tag: "RemovedTheme", id: "brand" }).tokens
		expect(themesOf(removed)).toHaveLength(2)
		expect(removed.colors[0]!.themes).toBeUndefined()
	})

	it("copies another file's tokens: themes match by name, a name this file has is left alone", () => {
		const library: FileTokens = {
			colors: [{ name: "color/bg", light: "#EEEEEE", dark: "#111111" }, { name: "color/accent", light: "#3D5AFE", dark: "#8C9EFF", themes: { contrast: "#0000FF" } }],
			numbers: [{ name: "radius/md", value: 12 }, { name: "space/4", value: 16 }],
			text: [],
			themes: [{ id: "contrast", name: "High contrast" }],
		}
		const { tokens: copied, added } = copyTokens(tokens, library)
		expect(added).toBe(2)
		expect(copied.colors.find((c) => c.name === "color/bg")!.light).toBe("#FFFFFF")
		expect(copied.numbers.find((n) => n.name === "radius/md")!.value).toBe(8)
		expect(themesOf(copied).map((t) => t.name)).toEqual(["Light", "Dark", "High contrast"])
		expect(copied.colors.find((c) => c.name === "color/accent")).toEqual({ name: "color/accent", light: "#3D5AFE", dark: "#8C9EFF", themes: { "high-contrast": "#0000FF" } })
	})
})

describe("token themes in JSON", () => {
	it("reads a mode past dark as a theme, and writes it back by name", async () => {
		const { parseTokens } = await import("../src/templates/design-tool/domain/Design.ts")
		const read = parseTokens(JSON.stringify({ color: { bg: { $type: "color", $value: "#FFFFFF", modes: { dark: "#000000", Brand: "#FFEEDD" } } } }))!
		expect(read.themes).toEqual([{ id: "brand", name: "Brand" }])
		expect(read.colors[0]).toEqual({ name: "color/bg", light: "#FFFFFF", dark: "#000000", themes: { brand: "#FFEEDD" } })
		expect(JSON.parse(tokensJson(read))["color/bg"].modes).toEqual({ dark: "#000000", Brand: "#FFEEDD" })
	})
})
