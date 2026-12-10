import { ESLint } from "eslint"
import { describe, expect, it } from "vitest"

// Colors come from the theme: a hand-written hex in a style fails the lint, unless the line before
// says it's content. A mask's black and a placeholder's text are not colors on screen.

const eslint = new ESLint({ cwd: new URL("..", import.meta.url).pathname })
const hexes = async (code: string, file: string) => {
	const [result] = await eslint.lintText(code, { filePath: new URL(`../${file}`, import.meta.url).pathname })
	return (result?.messages ?? []).filter((m) => m.ruleId === "color/no-hex").map((m) => m.line)
}

describe("color lint", () => {
	it("flags a hex in a web style, and lets content, masks and labels by", async () => {
		const code = [
			'import * as stylex from "@stylexjs/stylex"',
			"export const styles = stylex.create({",
			'\tdot: { backgroundColor: "#4ade80" },',
			'\tfade: { maskImage: "linear-gradient(to right, #000, transparent)" },',
			"\t// content color: a QR code scans as black on white",
			'\tqr: { backgroundColor: "#ffffff" },',
			"})",
			'export const field = (h: any) => h.input.attrs({ placeholder: "#3366ff", fill: "#000000" })',
		].join("\n")
		expect(await hexes(code, "src/Sample.ts")).toEqual([3, 8])
	}, 60_000)

	it("flags a hex in a Native style", async () => {
		const code = [
			'import { themed } from "./Theme.ts"',
			'export const styles = themed((t: any) => ({ scrim: { backgroundColor: "#00000066" }, text: { color: t.color.fg } }))',
		].join("\n")
		expect(await hexes(code, "src/native/Sample.ts")).toEqual([2])
	}, 60_000)
})
