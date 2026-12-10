import { ESLint } from "eslint"
import { describe, expect, it } from "vitest"

// A press and a weight come from the theme on both hosts; a template on the shared language keeps
// its type on the scale.

const eslint = new ESLint({ cwd: new URL("..", import.meta.url).pathname })
const lines = async (code: string, file: string, rule: string, text?: string) => {
	const [result] = await eslint.lintText(code, { filePath: new URL(`../${file}`, import.meta.url).pathname })
	return (result?.messages ?? []).filter((m) => m.ruleId === rule && (text === undefined || m.message.includes(text))).map((m) => m.line)
}

describe("feel lint", () => {
	it("flags a literal press scale on the web and on Native", async () => {
		const web = [
			'import * as stylex from "@stylexjs/stylex"',
			'import { motion } from "./tokens.stylex.ts"',
			"export const styles = stylex.create({",
			'\ttool: { scale: { default: 1, ":active": 0.94 } },',
			'\tkept: { scale: { default: 1, ":active": motion.press } },',
			"})",
		].join("\n")
		expect(await lines(web, "src/Sample.ts", "no-restricted-syntax", "motion.press")).toEqual([4])
		const native = 'export const styles = (t: any) => ({ pressed: { transform: [{ scale: 0.98 }] }, kept: { transform: [{ scale: t.motion.press }] } })'
		expect(await lines(native, "src/native/Sample.ts", "no-restricted-syntax", "motion.press")).toEqual([1])
	}, 60_000)

	it("flags a literal Native weight, not a drawn one", async () => {
		const code = [
			'export const styles = (t: any) => ({ title: { fontWeight: "600" }, kept: { fontWeight: t.weight.semibold } })',
			'export const drawn = (w: number) => ({ fontWeight: String(w) as "400" })',
		].join("\n")
		expect(await lines(code, "src/native/Sample.ts", "no-restricted-syntax", "t.weight")).toEqual([1])
	}, 60_000)

	it("keeps a conformed template's type on the scale", async () => {
		const code = [
			'import * as stylex from "@stylexjs/stylex"',
			"export const styles = stylex.create({ price: { fontSize: 24 } })",
		].join("\n")
		expect(await lines(code, "src/templates/work/components/Sample.ts", "type/scale")).toEqual([2])
	}, 60_000)
})
