import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { EXPANDED, MEDIUM } from "../src/layout/key.ts"

// A medium window starts at MEDIUM and an expanded one at EXPANDED (src/layout/key.ts), so a web
// style for the size below one ends a pixel short of it: `(max-width: 639px)`. Ending at the size
// itself, or at its rem twin, puts that one width in both classes.
const files = execFileSync("git", ["ls-files", "src/*.ts", "www/src/*.ts"], { encoding: "utf8" })
	.split("\n")
	.filter((file) => file !== "" && !/(^|\/)native\//.test(file))

describe("breakpoints", () => {
	it("end the size below a size class one pixel short of it", () => {
		const wrong = new RegExp(`\\((?:max-width: ?(?:${MEDIUM}px|${MEDIUM / 16}rem|${EXPANDED}px|${EXPANDED / 16}rem)|min-width: ?(?:${MEDIUM + 1}|${EXPANDED + 1})px)\\)`)
		const found = files.flatMap((file) =>
			readFileSync(file, "utf8").split("\n").flatMap((line, i) => (wrong.test(line) ? [`${file}:${i + 1}`] : [])))
		expect(found).toEqual([])
	})
})
