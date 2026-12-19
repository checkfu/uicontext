import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, describe, expect, it } from "vitest"
import { countFamilies } from "../scripts/strict-budget.ts"

// What the strict budget counts, on a small folder: each family finds its own and nothing else's.

const roots: string[] = []
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})
const folder = (files: Record<string, string>) => {
	const root = mkdtempSync(join(tmpdir(), "strict-"))
	roots.push(root)
	for (const [path, text] of Object.entries(files)) {
		mkdirSync(join(root, path, ".."), { recursive: true })
		writeFileSync(join(root, path), text)
	}
	return root
}
const total = (root: string, id: string) => countFamilies(root).find((count) => count.id === id)?.total

describe("strict budget", () => {
	it("counts a non-null assertion, an any and a double cast, and nothing else", () => {
		const root = folder({ "a.ts": "const a = x!\nconst b: any = 1\nconst c = y as unknown as string\nconst d = z as string\n" })
		expect(total(root, "non-null-assertion")).toBe(1)
		expect(total(root, "any")).toBe(1)
		expect(total(root, "as-unknown-as")).toBe(1)
	})

	it("counts Schema.Number, an object type and a disable comment in the text, not in words that merely look like them", () => {
		const root = folder({
			"b.ts": [
				"const n = Schema.Number",
				"const o = (from: object) => 1",
				"const p = from as object",
				"const q = new WeakMap<object, string>()",
				"// eslint-disable-next-line no-restricted-syntax",
				"const said = \"not Schema.Numberish: objectivity\"",
				"const saidToo = { object: 1 }",
				"",
			].join("\n"),
		})
		expect(total(root, "schema-number")).toBe(1)
		// an annotation, an assertion and a type argument; a property named `object` is none
		expect(total(root, "object-type")).toBe(3)
		expect(total(root, "disable-comment")).toBe(1)
	})

	it("reads TypeScript and JSX files in nested folders, and no declaration file", () => {
		const root = folder({ "nested/c.tsx": "const p = q!\nconst view = <div>{p}</div>\n", "d.d.ts": "declare const e: any\n", "e.txt": "any any any" })
		expect(total(root, "non-null-assertion")).toBe(1)
		expect(total(root, "any")).toBe(0)
	})
})
