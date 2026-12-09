import { describe, expect, it } from "vitest"
import { copiedNote, copyPages } from "../src/templates/design-tool/domain/Design.ts"
import { seedFiles } from "../src/templates/design-tool/services/seed.ts"

describe("copying a design file", () => {
	const onboarding = seedFiles.find((f) => f.id === "onboarding")!

	it("turns instances of another file's components into frames, and says how many", () => {
		const { pages, skipped } = copyPages(onboarding)
		const before = onboarding.pages.flatMap((p) => p.shapes)
		const after = pages.flatMap((p) => p.shapes)
		const outside = before.filter((s) => s.kind === "instance")
		expect(outside.length).toBeGreaterThan(0)
		expect(skipped).toBe(outside.length)
		expect(after.filter((s) => s.kind === "instance")).toHaveLength(0)
		// they keep their place and looks
		const cta = after.find((s) => s.id === "welcome-cta")!
		expect(cta).toMatchObject({ kind: "frame", x: outside.find((s) => s.id === "welcome-cta")!.x })
		expect(cta.component).toBeUndefined()
		expect(copiedNote(skipped)).toMatch(/^Copied\. \d+ layers lost a link/u)
	})

	it("drops tokens the file doesn't have and keeps the rest", () => {
		const file = { pages: [{ id: "p", name: "P", shapes: [
			{ id: "a", kind: "rect" as const, name: "A", x: 0, y: 0, w: 1, h: 1, fills: [{ id: "f", color: "#000000", token: "color/gone" }], bindings: { radius: "radius/md" } },
			{ id: "b", kind: "rect" as const, name: "B", x: 0, y: 0, w: 1, h: 1, fills: [{ id: "g", color: "#FFFFFF", token: "color/bg" }] },
		] }], colors: [{ name: "color/bg", light: "#FFFFFF", dark: "#000000" }], numbers: [{ name: "radius/md", value: 8 }], text: [] }
		const { pages, skipped } = copyPages(file)
		expect(skipped).toBe(1)
		expect(pages[0]!.shapes[0]!.fills![0]).toEqual({ id: "f", color: "#000000" })
		expect(pages[0]!.shapes[0]!.bindings).toEqual({ radius: "radius/md" })
		expect(pages[0]!.shapes[1]).toBe(file.pages[0]!.shapes[1])
		expect(copiedNote(0)).toBeNull()
	})
})
