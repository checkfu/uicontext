import { describe, expect, it } from "vitest"
import { applyChanges, type Shape } from "../src/canvas/Scene.ts"
import { contrastRatio, readableShade } from "../src/contrast.ts"
import { adoptSuggestion, critiquePage, pendingOf, reviewPage, settle } from "../src/templates/design-tool/domain/Critique.ts"
import { adoptComponent, suggestComponents } from "../src/templates/design-tool/domain/ComponentSuggestion.ts"
import type { FileTokens } from "../src/templates/design-tool/domain/Design.ts"

const tokens: FileTokens = {
	colors: [{ name: "color/ink", light: "#111111", dark: "#EEEEEE" }, { name: "color/accent", light: "#3355FF", dark: "#8899FF" }],
	numbers: [{ name: "radius/md", value: 8 }, { name: "radius/lg", value: 16 }],
	text: [],
}
const font = { family: "Inter", size: 14, weight: 400, lineHeight: 1.4, letterSpacing: 0, align: "left" as const }
const card = (id: string): Shape => ({ id, kind: "rect", name: "Card", parent: "f", x: 0, y: 0, w: 10, h: 10, fills: [{ id: "p", color: "#F3F4F6" }] })
const shapes: ReadonlyArray<Shape> = [
	{ id: "f", kind: "frame", name: "Screen", parent: null, x: 0, y: 0, w: 390, h: 800, fills: [{ id: "p", color: "#FFFFFF" }] },
	{ id: "faint", kind: "text", name: "Caption", parent: "f", x: 0, y: 0, w: 100, h: 20, text: "Hi", font, fills: [{ id: "p", color: "#BBBBBB" }] },
	{ id: "tiny", kind: "text", name: "Legal", parent: "f", x: 0, y: 0, w: 100, h: 20, text: "Hi", font: { ...font, size: 9 }, fills: [{ id: "p", color: "#111111" }] },
	{ id: "cta", kind: "rect", name: "Button", parent: "f", x: 0, y: 0, w: 100, h: 40, radius: 14, fills: [{ id: "p", color: "#3355FF" }] },
	card("c1"), card("c2"), card("c3"),
]

describe("a page's critique", () => {
	const { findings, suggestions } = critiquePage(shapes, tokens, "r")
	const byTitle = (title: string) => findings.find((f) => f.title === title)!

	it("finds faint and tiny text, hand-typed token colors and corners off the scale, each with a fix", () => {
		expect(findings.map((f) => f.title)).toEqual([
			"Caption is hard to read",
			"Legal is too small to read",
			"Legal uses color/ink's color by hand",
			"Button uses color/accent's color by hand",
			"Button's corners are off the scale",
		])
		const fixed = applyChanges(shapes, [...byTitle("Caption is hard to read").fix, ...byTitle("Button's corners are off the scale").fix, ...byTitle("Button uses color/accent's color by hand").fix])
		expect(fixed.find((s) => s.id === "faint")!.fills![0]).toMatchObject({ color: "#111111", token: "color/ink" })
		expect(fixed.find((s) => s.id === "cta")).toMatchObject({ radius: 16, bindings: { radius: "radius/lg" } })
		expect(fixed.find((s) => s.id === "cta")!.fills![0]).toMatchObject({ token: "color/accent" })
	})

	it("offers a color typed on three layers as a token, named for them, and adopting it points them at it", () => {
		expect(suggestions).toEqual([expect.objectContaining({ name: "color/card", value: "#F3F4F6", layers: ["c1", "c2", "c3"] })])
		const adopted = adoptSuggestion(tokens, shapes, suggestions[0]!)
		expect(adopted.tokens.colors.at(-1)).toEqual({ name: "color/card", light: "#F3F4F6", dark: "#F3F4F6" })
		expect(applyChanges(shapes, adopted.changes).filter((s) => /^c\d$/u.test(s.id)).every((s) => s.fills![0]!.token === "color/card")).toBe(true)
	})

	it("groups the same problem on several layers into one finding", () => {
		const copies = [...shapes, { ...shapes[1]!, id: "faint2" }]
		expect(critiquePage(copies, tokens, "r").findings[0]).toMatchObject({ title: "Caption is hard to read, in 2 places", layer: null, layers: ["faint", "faint2"] })
	})

	it("keeps what's been fixed or dismissed out of what's pending", () => {
		const review = settle(settle(reviewPage("p", shapes, tokens, "r"), findings[0]!.id, "applied"), suggestions[0]!.id, "dismissed")
		expect(pendingOf(review).findings).toHaveLength(4)
		expect(pendingOf(review).suggestions).toHaveLength(0)
	})
	it("fixes faint text with the closest token that reads, else a darker shade of its own color", () => {
		const link = (color: string): Shape => ({ id: "link", kind: "text", name: "Link", parent: "f", x: 0, y: 0, w: 100, h: 20, text: "Hi", font, fills: [{ id: "p", color }] })
		const page = [shapes[0]!, link("#99AAFF")]
		expect(critiquePage(page, tokens, "r").findings[0]).toMatchObject({ fixLabel: "Use color/accent" })
		const alone = critiquePage(page, { ...tokens, colors: [] }, "r").findings[0]!
		expect(alone.fixLabel).toMatch(/^Darken to #[0-9A-F]{6}$/u)
		const shade = applyChanges(page, alone.fix).find((s) => s.id === "link")!.fills![0]!.color
		expect(contrastRatio(shade, "#FFFFFF")).toBeGreaterThanOrEqual(4.5)
		expect(readableShade("#666666", "#111111", 4.5)).toMatch(/^#[0-9A-F]{6}$/u)
		expect(contrastRatio(readableShade("#666666", "#111111", 4.5)!, "#111111")).toBeGreaterThanOrEqual(4.5)
	})
	it("offers a token text already uses over one only backgrounds use", () => {
		const text = (id: string, color: string, token?: string): Shape => ({ id, kind: "text", name: id, parent: "f", x: 0, y: 0, w: 100, h: 20, text: "Hi", font, fills: [{ id: "p", color, ...(token === undefined ? {} : { token }) }] })
		const withLine = { ...tokens, colors: [...tokens.colors, { name: "color/line", light: "#555555", dark: "#555555" }] }
		const page = [shapes[0]!, text("Title", "#111111", "color/ink"), text("Note", "#AAAAAA")]
		expect(critiquePage(page, withLine, "r").findings[0]).toMatchObject({ title: "Note is hard to read", fixLabel: "Use color/ink" })
	})
})

describe("component suggestions", () => {
	const tile = (i: number, color: string, word: string): ReadonlyArray<Shape> => [
		{ id: `t${i}`, kind: "frame", name: "Tile", parent: "f", x: i * 100, y: 0, w: 90, h: 60, fills: [] },
		{ id: `t${i}-chip`, kind: "rect", name: "Color", parent: `t${i}`, x: i * 100, y: 0, w: 90, h: 40, fills: [{ id: "p", color }] },
		{ id: `t${i}-word`, kind: "text", name: "Name", parent: `t${i}`, x: i * 100, y: 44, w: 90, h: 16, text: word, font },
	]
	const page: ReadonlyArray<Shape> = [
		{ id: "f", kind: "frame", name: "Screen", parent: null, x: 0, y: 0, w: 390, h: 800 },
		...tile(0, "#FF0000", "Red"), ...tile(1, "#00FF00", "Green"), ...tile(2, "#0000FF", "Blue"),
		// drawn another way: not one of them
		{ id: "odd", kind: "frame", name: "Tile", parent: "f", x: 0, y: 100, w: 90, h: 70 },
		{ id: "odd-a", kind: "rect", name: "Color", parent: "odd", x: 0, y: 100, w: 90, h: 40 },
		{ id: "odd-b", kind: "text", name: "Name", parent: "odd", x: 0, y: 144, w: 90, h: 16, text: "Odd", font },
	]

	it("offers frames drawn the same way by hand as one component, naming what changes between them", () => {
		const [suggestion, ...rest] = suggestComponents(page, "r")
		expect(rest).toEqual([])
		expect(suggestion).toMatchObject({ layer: "t0", name: "Tile", repeats: ["t1", "t2"], differs: ["Color", "Name"] })
		expect(reviewPage("p", page, tokens, "r").components).toHaveLength(1)
	})

	it("makes the first a main and swaps the others for instances that keep their look", () => {
		const after = applyChanges(page, adoptComponent(page, suggestComponents(page, "r")[0]!, "i-"))
		expect(after.find((s) => s.id === "t0")?.kind).toBe("component")
		expect(after.some((s) => s.id === "t1")).toBe(false)
		const instances = after.filter((s) => s.kind === "instance")
		expect(instances.map((s) => [s.component, s.name, s.x])).toEqual([["t0", "Tile", 100], ["t0", "Tile", 200]])
		const kids = (id: string) => after.filter((s) => s.parent === id)
		expect(kids("i-1").map((s) => s.text ?? s.fills?.[0]?.color)).toEqual(["#0000FF", "Blue"])
		// they stay in order among their siblings
		expect(after.filter((s) => s.parent === "f").map((s) => s.id)).toEqual(["t0", "i-0", "i-1", "odd"])
	})
})
