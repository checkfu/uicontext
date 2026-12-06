import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { themes, templateThemes } from "../tokens/source.ts"

// The apps read as one family: the same inset frame, a neutral dark, the kit's date picker, counts
// in the app's own words, and overlays that stay inside the app's box.

const files = (dir: string): ReadonlyArray<string> =>
	readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
		entry.isDirectory() ? files(join(dir, entry.name)) : entry.name.endsWith(".ts") ? [join(dir, entry.name)] : [])

const darkOf = (value: unknown) => typeof value === "object" && value !== null && "dark" in value ? String(value.dark) : undefined
// how far blue runs ahead of red and green: a navy dark reads as another product's
const blueCast = (hex: string) => {
	const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
	return b! - Math.max(r!, g!)
}

describe("template family", () => {
	it("no template's dark surfaces are navy", () => {
		for (const theme of new Set(Object.values(templateThemes))) {
			const surface = (themes[theme] as { readonly color?: Record<string, unknown> }).color ?? {}
			for (const role of ["app", "panel", "raised"]) {
				const dark = darkOf(surface[role])
				if (dark === undefined || !/^#[0-9a-f]{6}$/iu.test(dark)) continue
				expect(blueCast(dark), `${theme} ${role} ${dark}`).toBeLessThanOrEqual(6)
			}
		}
	})

	it("sheets and dialogs cover the app's frame, not the screen", () => {
		expect(readFileSync("src/AppFrame.ts", "utf8")).toMatch(/root: \{[^}]*anchorName: "--app-frame"/u)
		// scoped, so a page's own search and the other apps on the page don't cover this frame
		expect(readFileSync("src/AppFrame.ts", "utf8")).toMatch(/root: \{[^}]*anchorScope: "--app-frame"/u)
		for (const file of ["src/Sheet.ts", "src/Dialog.ts"]) {
			const source = readFileSync(file, "utf8")
			expect(source.match(/anchor\(--app-frame (top|bottom|self-start|self-end), 0px\)/gu)?.length, file).toBeGreaterThanOrEqual(8)
			expect(source, file).not.toMatch(/\d+(dvh|vw)\b/u)
		}
	})

	it("the agent studio's page is an inset card, like every other frame", () => {
		expect(readFileSync("src/templates/agent-studio/App.ts", "utf8")).toMatch(/main: \{[^}]*marginBlock: \{ default: space\.md/u)
	})

	it("CRM dates use the kit's date picker", () => {
		const native = files("src/templates/crm").filter((file) => /type: "date"/u.test(readFileSync(file, "utf8")))
		expect(native).toEqual([])
	})

	it("view counts name what they count, and wait for the records", () => {
		for (const file of files("src/templates")) {
			const source = readFileSync(file, "utf8")
			if (!source.includes("ViewToolbar(h, {")) continue
			expect(source, file).toMatch(/count: [^{\n]*\? undefined : \{[^}]*noun: \{/u)
		}
	})
})
