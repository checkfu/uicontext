import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"

// A bundler keeps a top-level call it can't prove pure, so a block that imports one record from a
// domain file would ship every schema in it. Marked pure, the ones it doesn't use drop out.
const files = execFileSync("git", ["ls-files", "src/domain/*.ts", "src/templates/*/domain/*.ts"], { encoding: "utf8" })
	.split("\n")
	.filter((file) => file !== "" && !/(^|\/)native\//.test(file))

describe("domain schemas", () => {
	it("are marked pure", () => {
		const unmarked = files.flatMap((file) =>
			readFileSync(file, "utf8").split("\n").flatMap((line, i) => (/^(export )?const \w+(: [^=]+)? = Schema\./.test(line) ? [`${file}:${i + 1}`] : [])))
		expect(unmarked).toEqual([])
	})
})
