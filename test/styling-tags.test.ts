import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

// Every var group a piece exports is either part of its documented styling surface (`@styling`,
// shown on its page) or set by the piece itself (`@internal`). The theme's tokens and tints have their own page.

const theme = new Set(["tokens.stylex.ts", "tints.stylex.ts"])

const files = (dir: string): ReadonlyArray<string> =>
	readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
		entry.isDirectory() ? files(join(dir, entry.name)) : entry.name.endsWith(".stylex.ts") && !theme.has(entry.name) ? [join(dir, entry.name)] : [])

describe("styling tags", () => {
	it("tags every exported var group @styling or @internal", () => {
		const untagged = files("src").flatMap((file) => {
			const source = readFileSync(file, "utf8")
			return [...source.matchAll(/export const (\w+) = stylex\.defineVars\(/gu)].flatMap((match) => {
				const before = source.slice(0, match.index)
				const doc = /\/\*\*((?:(?!\*\/)[\s\S])*)\*\/\s*$/u.exec(before)
				return doc !== null && /@(styling|internal)\b/u.test(doc[1]!) ? [] : [`${file}: ${match[1]}`]
			})
		})
		expect(untagged).toEqual([])
	})
})
