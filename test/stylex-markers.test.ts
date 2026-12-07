import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"

// `stylex.when.ancestor(":hover")` with no marker matches only an element marked with
// `stylex.defaultMarker()`. A piece that asks for it with no marked element never matches: a button
// meant to show on a row's hover stays hidden. So a file that uses the default marker also sets it.
const files = execFileSync("git", ["ls-files", "src/*.ts", "www/src/*.ts"], { encoding: "utf8" }).split("\n").filter((file) => file !== "")

describe("StyleX markers", () => {
	it("set the default marker where a style asks for it", () => {
		const unmarked = files.filter((file) => {
			const source = readFileSync(file, "utf8")
			return /stylex\.when\.\w+\(\s*"[^"]*"\s*\)/u.test(source) && !source.includes("stylex.defaultMarker()")
		})
		expect(unmarked).toEqual([])
	})
})
