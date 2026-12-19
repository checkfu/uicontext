import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, describe, expect, it } from "vitest"
import { unusedIn } from "../scripts/unused.ts"

// What the report names: a file nothing imports, an export nothing names; and what it leaves alone:
// a file the app's own code imports, an export brought in by name, by a namespace or by a re-export.

const roots: string[] = []
afterEach(() => {
	for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})
const app = (files: Record<string, string>) => {
	const root = mkdtempSync(join(tmpdir(), "unused-"))
	roots.push(root)
	for (const [path, text] of Object.entries(files)) {
		mkdirSync(join(root, path, ".."), { recursive: true })
		writeFileSync(join(root, path), text)
	}
	return root
}
const kit = "ui/uicontext/components"

describe("unused report", () => {
	it("names a file nothing imports and an export nothing names", () => {
		const root = app({
			[`${kit}/Used.ts`]: "export const kept = 1\nexport const lost = 2\nconst hidden = 3\nexport { hidden as shown }\n",
			[`${kit}/Gone.ts`]: "export const Gone = 1\n",
			[`${kit}/Alone.ts`]: "export const alone = 1\n",
			"main.ts": "import { kept } from \"./ui/uicontext/components/Used.ts\"\n",
		})
		expect(unusedIn(root)).toEqual({
			files: [join(kit, "Alone.ts"), join(kit, "Gone.ts")],
			exports: [
				{ file: join(kit, "Alone.ts"), names: ["alone"] },
				{ file: join(kit, "Gone.ts"), names: ["Gone"] },
				{ file: join(kit, "Used.ts"), names: ["lost", "shown"] },
			],
		})
	})

	it("counts a named import, a namespace, a re-export under another name, a type import and the app's own code as uses", () => {
		const root = app({
			[`${kit}/A.ts`]: "export const one = 1\nexport const two = 2\nexport type Words = string\n",
			[`${kit}/B.ts`]: "export * as A from \"./A.ts\"\n",
			[`${kit}/C.ts`]: "export { one as once } from \"./A.ts\"\n",
			[`${kit}/D.ts`]: "import type { Words } from \"./A.ts\"\nexport const d = (): Words => \"\"\n",
			"app.ts": "import { two } from \"./ui/uicontext/components/A.ts\"\nimport * as B from \"./ui/uicontext/components/B.ts\"\nimport { once } from \"./ui/uicontext/components/C.ts\"\nimport { d } from \"./ui/uicontext/components/D.ts\"\nvoid two\nvoid B\nvoid once\nvoid d\n",
		})
		// each of A's three exports is reached by its own way: nothing is left to report
		expect(unusedIn(root)).toEqual({ files: [], exports: [] })
	})
})
