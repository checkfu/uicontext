import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { dirname, normalize } from "node:path"
import { describe, expect, it } from "vitest"

// `stylex.when.ancestor(":hover")` with no marker matches only an element marked with
// `stylex.defaultMarker()`. A piece that asks for it with no marked element never matches: a button
// meant to show on a row's hover stays hidden. So a file that uses the default marker also sets it:
// there, or in a file that imports its styles (the grid's styles are in `src/grid/Styles.ts`, and its
// rows are marked in `src/DataGrid.ts`).
const files = execFileSync("git", ["ls-files", "src/*.ts", "www/src/*.ts"], { encoding: "utf8" }).split("\n").filter((file) => file !== "")
const sources = files.map((file) => ({ file, text: readFileSync(file, "utf8") }))
const asks = (text: string) => /stylex\.when\.\w+\(\s*"[^"]*"\s*\)/u.test(text)
const sets = (text: string) => text.includes("stylex.defaultMarker()")
/** The files a file imports by a relative path. */
const imported = (file: string, text: string) => [...text.matchAll(/(?:from|import)\s+"\.(\.?\/[^"]+)"/gu)].map(([, path]) => normalize(`${dirname(file)}/${path}`))

describe("StyleX markers", () => {
	it("set the default marker where a style asks for it", () => {
		const unmarked = sources.filter(({ file, text }) => asks(text) && !sets(text) && !sources.some((other) => sets(other.text) && imported(other.file, other.text).includes(file)))
		expect(unmarked, "these files ask for the default marker, and neither they nor a file that imports them set it").toEqual([])
	})
})
