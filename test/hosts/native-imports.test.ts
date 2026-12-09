import { existsSync, readdirSync, readFileSync } from "node:fs"
import { dirname, join, relative, resolve } from "node:path"
import { describe, expect, it } from "vitest"

// The phone runs without the browser's styling compiler or DOM host: a module that reaches StyleX or
// the HTML renderer breaks the Native app as it loads. This follows every value import from each
// Native entry (the templates' apps and the kit's Native pieces) and names the path to any such module.

const root = resolve(import.meta.dirname, "../..")
const webOnly = ["@stylexjs/stylex", "effect/ui/html"]

/** The value imports of a file: `import type` and `export type` lines bring nothing at run time. */
const importsOf = (source: string): ReadonlyArray<string> => {
	const out: Array<string> = []
	const pattern = /(?:^|\n)\s*(?:import|export)\s+(?!type\s)(?:[^"';]*?\s+from\s+)?["']([^"']+)["']/gu
	for (const match of source.matchAll(pattern)) out.push(match[1]!)
	return out
}

const resolveFile = (from: string, spec: string): string | null => {
	const base = resolve(dirname(from), spec)
	for (const candidate of [base, `${base}.ts`, join(base, "index.ts")]) {
		if (candidate.endsWith(".ts") && existsSync(candidate)) return candidate
	}
	return null
}

/** The first chain from `entry` to a web-only module, or null. */
const webPath = (entry: string): ReadonlyArray<string> | null => {
	const seen = new Set<string>()
	const walk = (file: string, trail: ReadonlyArray<string>): ReadonlyArray<string> | null => {
		if (seen.has(file)) return null
		seen.add(file)
		const here = [...trail, relative(root, file)]
		for (const spec of importsOf(readFileSync(file, "utf8"))) {
			if (webOnly.includes(spec)) return [...here, spec]
			if (!spec.startsWith(".")) continue
			const next = resolveFile(file, spec)
			const found = next === null ? null : walk(next, here)
			if (found !== null) return found
		}
		return null
	}
	return walk(entry, [])
}

const templateEntries = readdirSync(join(root, "src/templates"))
	.map((name) => join(root, "src/templates", name, "native/main.ts"))
	.filter(existsSync)
const kitEntries = readdirSync(join(root, "src/native"), { recursive: true, encoding: "utf8" })
	.filter((name) => name.endsWith(".ts"))
	.map((name) => join(root, "src/native", name))

describe("Native imports", () => {
	it.each([...templateEntries, ...kitEntries].map((file) => [relative(root, file), file]))("%s reaches no web-only module", (_, file) => {
		expect(webPath(file)).toBeNull()
	})
})
