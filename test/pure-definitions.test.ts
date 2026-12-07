import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"

// A bundler keeps a top-level call it can't prove pure, so a piece that imports one component from
// a module would ship every schema, component and mount defined in it. Marked pure, the ones it
// doesn't use drop out.
const files = execFileSync("git", ["ls-files", "src/*.ts"], { encoding: "utf8" })
	.split("\n")
	.filter((file) => file !== "" && !/(^|\/)native\//.test(file) && (!file.startsWith("src/templates/") || /\/domain\//.test(file)))

const definition = /^(export )?const \w+(: [^=]+)? = (Schema\.(Struct|Literals|Union|TaggedStruct|Record|Array)|UiSchema\.TaggedEnum|Html\.(component|ref)|Mount\.(make|makeStream)|Command\.make|Component\.define)\(/

describe("top-level definitions", () => {
	it("are marked pure", () => {
		const unmarked = files.flatMap((file) =>
			readFileSync(file, "utf8").split("\n").flatMap((line, i) => (definition.test(line) ? [`${file}:${i + 1}`] : [])))
		expect(unmarked).toEqual([])
	})
})
