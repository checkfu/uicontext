import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"

// What a theme sets, a template leaves to it. A sidebar width in px holds the shell at that width
// under every theme; AppShell's `sidebarWidth` is for a width a person saved.
const web = execFileSync("git", ["ls-files", "src/*.ts", "www/src/*.ts"], { encoding: "utf8" })
	.split("\n")
	.filter((file) => file !== "" && !/(^|\/)native\//.test(file) && !/(tokens|themes)\.stylex\.ts$/.test(file))
const templates = execFileSync("git", ["ls-files", "src/templates/*.ts"], { encoding: "utf8" })
	.split("\n")
	.filter((file) => file !== "" && !/(^|\/)native\//.test(file))

describe("theme reach", () => {
	it("templates leave the sidebar's width to the theme", () => {
		const found = templates.flatMap((file) =>
			readFileSync(file, "utf8").split("\n").flatMap((line, i) => (/sidebarWidth: \d/.test(line) ? [`${file}:${i + 1}`] : [])))
		expect(found).toEqual([])
	})

	// font.sans and font.mono are the family group's stacks under their first names
	it("styles read the stacks from the family group", () => {
		const found = web.flatMap((file) =>
			readFileSync(file, "utf8").split("\n").flatMap((line, i) => (/\bfont\.(sans|mono)\b/.test(line) && !line.trim().startsWith("//") ? [`${file}:${i + 1}`] : [])))
		expect(found).toEqual([])
	})
})
