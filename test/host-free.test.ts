import { existsSync, readdirSync, readFileSync } from "node:fs"
import { dirname, join, relative } from "node:path"
import { describe, expect, it } from "vitest"
import { multiHost } from "../scripts/hosts.ts"

// A piece's core (`*.core.ts`) is its Model, messages, update and Commands, shared by every host:
// the browser, the terminal and native. It must not reach a host, directly or through a file it
// imports, or the other hosts can't load it.

const root = join(import.meta.dirname, "..")
const cores = readdirSync(join(root, "src"), { recursive: true, encoding: "utf8" })
	.filter((file) => file.endsWith(".core.ts"))
	.map((file) => join(root, "src", file))
	.sort()

const HOSTS = [/^effect\/ui\/html/u, /^@effect\/ui-opentui/u, /^@effect\/ui-native/u, /^@opentui\//u, /^@stylexjs\//u, /^react-native/u]
// the browser's globals, read at load or in update; a comment may name them
const DOM = /\b(?:document|window|navigator|localStorage|sessionStorage|getComputedStyle|requestAnimationFrame|HTMLElement|Element|DOMRect)\b/u

const withoutComments = (source: string) =>
	source.replace(/\/\*[\s\S]*?\*\//gu, "").replace(/(^|[^:"'`])\/\/.*$/gmu, "$1")

const importsOf = (source: string) =>
	[...withoutComments(source).matchAll(/(?:from|import)\s*\(?\s*"([^"]+)"/gu)].map((m) => m[1]!)

/** Every file a core loads, with the chain that reaches it, and the packages each one imports. */
const reach = (entry: string) => {
	const seen = new Map<string, ReadonlyArray<string>>()
	const problems: Array<string> = []
	const visit = (file: string, chain: ReadonlyArray<string>) => {
		if (seen.has(file)) return
		const path = [...chain, relative(root, file)]
		seen.set(file, path)
		if (file.endsWith(".stylex.ts")) problems.push(`${path.join(" → ")} is a stylesheet`)
		const source = readFileSync(file, "utf8")
		// a domain word ("document" as a kind of file) in a string or as a record's key isn't the global
		const dom = withoutComments(source).replace(/"(?:[^"\\\n]|\\.)*"/gu, '""').replace(/([{,]\s*)\w+(\s*:)/gu, "$1$2").match(DOM)
		if (dom !== null) problems.push(`${path.join(" → ")} uses ${dom[0]}`)
		for (const specifier of importsOf(source)) {
			if (specifier.startsWith(".")) visit(join(dirname(file), specifier), path)
			else if (HOSTS.some((host) => host.test(specifier))) problems.push(`${path.join(" → ")} imports ${specifier}`)
		}
	}
	visit(entry, [])
	return problems
}

describe("host-free cores", () => {
	it("has a core for each piece that runs beyond the browser", () => {
		expect(cores.map((file) => relative(root, file))).toEqual(
			expect.arrayContaining(["src/CommandMenu.core.ts", "src/Inbox.core.ts", "src/Composer.core.ts"]),
		)
	})

	it.each(cores.map((file) => [relative(root, file), file]))("%s imports nothing from a host", (_name, file) => {
		expect(reach(file)).toEqual([])
	})

	it("installs each host's view with its core", () => {
		for (const [name, { core, views }] of Object.entries(multiHost)) {
			// a stateless piece has no core: its view takes the browser one's options
			if (core === undefined) continue
			expect(core, name).toMatch(/\.core\.ts$/u)
			expect(existsSync(join(root, core)), core).toBe(true)
			for (const files of Object.values(views)) {
				for (const file of files) expect(existsSync(join(root, file)), file).toBe(true)
				// the -tui and -native items follow imports, so the view must import its core
				const imported = files.flatMap((file) => importsOf(readFileSync(join(root, file), "utf8")).map((s) => join(dirname(join(root, file)), s)))
				expect(imported, `${name}: ${files.join(", ")}`).toContain(join(root, core))
			}
		}
	})

	it("catches a core that reaches the browser through another file", () => {
		expect(reach(join(root, "src/CommandMenu.ts")).some((p) => p.includes("effect/ui/html"))).toBe(true)
	})
})

// Native views, and the scripts the site build runs with Bun, load without the StyleX compiler: a
// file they reach that calls StyleX when it loads throws there. Types are erased, so only value
// imports count.

const STYLEX_AT_LOAD = /\bstylex\.(?:create|defineVars|defineConsts|keyframes|createTheme|viewTransitionClass)\(/u
// a lazy `() => import(...)` loads when it's called, not with the file; `await import` loads with it
// a call written inside a string, as in docs text, doesn't run
const withoutStrings = (source: string) => source.replace(/`(?:\\.|[^`\\])*`|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/gu, "\"\"")
const valueImportsOf = (source: string) =>
	[...withoutComments(source).matchAll(/^\s*(?:import|export)\s+(?!type\b)(?:[^"';]*?\sfrom\s*)?"([^"]+)"|\bawait\s+import\(\s*"([^"]+)"\s*\)/gmu)]
		.map((m) => (m[1] ?? m[2])!)
		.filter((s) => s.startsWith("."))

const resolveImport = (from: string, specifier: string) => {
	const path = join(dirname(from), specifier)
	return existsSync(path) ? path : undefined
}

/** The chain from `entry` to a file that runs StyleX when it loads, or undefined. */
const stylexChain = (entry: string) => {
	const seen = new Set<string>()
	const visit = (file: string, chain: ReadonlyArray<string>): ReadonlyArray<string> | undefined => {
		if (seen.has(file)) return undefined
		seen.add(file)
		const path = [...chain, relative(root, file)]
		const source = readFileSync(file, "utf8")
		if (file.endsWith(".stylex.ts") || STYLEX_AT_LOAD.test(withoutStrings(withoutComments(source)))) return path
		for (const specifier of valueImportsOf(source)) {
			const next = resolveImport(file, specifier)
			const found = next === undefined ? undefined : visit(next, path)
			if (found !== undefined) return found
		}
		return undefined
	}
	return visit(entry, [])
}

const tsUnder = (dir: string) =>
	readdirSync(join(root, dir), { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".ts")).map((f) => join(root, dir, f))
const outsideStylex = [
	...tsUnder("src/native"),
	...tsUnder("src/templates").filter((f) => f.includes("/native/")),
	...["scripts/phones.ts", "scripts/mcp.ts"].map((f) => join(root, f)),
].sort()

describe("code that loads without the StyleX compiler", () => {
	it.each(outsideStylex.map((file) => [relative(root, file), file]))("%s reaches no StyleX that runs on load", (_name, file) => {
		expect(stylexChain(file)?.join(" → ")).toBeUndefined()
	})

	it("catches a stylesheet reached through another file", () => {
		expect(stylexChain(join(root, "src/Button.ts"))).toBeDefined()
	})
})
