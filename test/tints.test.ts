import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { tintRoles } from "../tokens/source.ts"

// A role washed over a surface is a tint (src/tints.stylex.ts), so a theme sets it once and every
// piece reads the same four strengths. A hand-mixed one at a tint's strength should use the tint.
const files = execFileSync("git", ["ls-files", "src/*.ts", "www/src/*.ts"], { encoding: "utf8" })
	.split("\n")
	.filter((file) => file !== "" && !/(^|\/)native\//.test(file) && !/(tints|themes)\.stylex\.ts$/.test(file))

describe("tints", () => {
	it("use a tint token, not a hand mix of a color role", () => {
		const mix = new RegExp(`color-mix\\(in srgb, \\$\\{color\\.(?:${Object.keys(tintRoles).join("|")})\\} (?:[4-9]|[1-3]\\d|4[0-5])%, (?:transparent|\\$\\{color\\.line\\})\\)`)
		const found = files.flatMap((file) =>
			readFileSync(file, "utf8").split("\n").flatMap((line, i) => (mix.test(line) ? [`${file}:${i + 1}`] : [])))
		expect(found).toEqual([])
	})
})
