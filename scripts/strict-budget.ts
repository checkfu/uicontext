// Counts what a strict consumer's type-aware lint measures in the kit's source, and fails when a
// family grows over its budget. A consumer that runs such lint with no suppressions (kira does) met
// about 850 non-null assertions, 427 Schema.Number and 159 unsafe casts in a copy of this kit. The
// numbers here only go down: a new file adds none.
//
//   bun scripts/strict-budget.ts            every family against scripts/strict-budget.json
//   bun scripts/strict-budget.ts --update   write the counts as the budgets
import { parse } from "@babel/parser"
import { traverseFast, type Node, type TSAsExpression, type TSTypeAssertion } from "@babel/types"
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { join } from "node:path"

const isCast = (node: Node): node is TSAsExpression | TSTypeAssertion => node.type === "TSAsExpression" || node.type === "TSTypeAssertion"
const toUnknown = (node: Node) => isCast(node) && node.typeAnnotation.type === "TSUnknownKeyword"
/** `x as unknown as T`: a cast to T whose source is a cast to unknown. */
const asUnknownAs = (node: Node) => isCast(node) && toUnknown(node.expression)

interface Family {
	readonly id: string
	/** counts the nodes it says yes to */
	readonly nodes?: (node: Node) => boolean
	/** counts what the text matches, outside the parse */
	readonly text?: RegExp
}
const families: ReadonlyArray<Family> = [
	{ id: "non-null-assertion", nodes: (node) => node.type === "TSNonNullExpression" },
	{ id: "any", nodes: (node) => node.type === "TSAnyKeyword" },
	{ id: "as-unknown-as", nodes: asUnknownAs },
	// Schema.Number takes NaN and Infinity; Schema.Finite is what a number means here
	{ id: "schema-number", text: /\bSchema\.Number\b/gu },
	// a parameter or a value typed `object`, where the shape it reads is a type of its own: an
	// annotation, an assertion, or a type argument
	{ id: "object-type", text: /(?:[:<,]\s*|\bas\s+)object\b/gu },
	{ id: "disable-comment", text: /\b(?:eslint|oxlint|biome)-disable/gu },
]

export interface Count {
	readonly id: string
	readonly total: number
	/** the files with the most, when a family goes over */
	readonly sites: ReadonlyArray<{ readonly path: string; readonly n: number }>
}

const sourceFiles = (dir: string): ReadonlyArray<string> =>
	readdirSync(dir).flatMap((name) => {
		const path = join(dir, name)
		if (statSync(path).isDirectory()) return name === "node_modules" ? [] : sourceFiles(path)
		return /\.tsx?$/u.test(name) && !name.endsWith(".d.ts") ? [path] : []
	})

/** What each family counts in a folder of source: per file, then in all. */
export const countFamilies = (dir: string): ReadonlyArray<Count> => {
	const perFile = new Map<string, Map<string, number>>()
	for (const path of sourceFiles(dir)) {
		const source = readFileSync(path, "utf8")
		const found = new Map<string, number>()
		for (const { id, text } of families) if (text !== undefined) found.set(id, (source.match(text) ?? []).length)
		const ast = parse(source, { sourceType: "module", plugins: ["typescript", "jsx"], createImportExpressions: true })
		traverseFast(ast.program, (node) => {
			for (const { id, nodes } of families) if (nodes?.(node) === true) found.set(id, (found.get(id) ?? 0) + 1)
		})
		perFile.set(path, found)
	}
	return families.map(({ id }) => {
		const sites = [...perFile].map(([path, found]) => ({ path, n: found.get(id) ?? 0 })).filter(({ n }) => n > 0).sort((a, b) => b.n - a.n)
		return { id, sites, total: sites.reduce((sum, { n }) => sum + n, 0) }
	})
}

const budgetPath = new URL("./strict-budget.json", import.meta.url)
const main = () => {
	const counts = countFamilies(new URL("../src", import.meta.url).pathname)
	if (process.argv.includes("--update")) {
		// the numbers only go down: a count over its budget is code to change, not a budget to raise
		const before = JSON.parse(existsSync(budgetPath) ? readFileSync(budgetPath, "utf8") : "{}") as Record<string, number>
		const raised = counts.filter(({ id, total }) => before[id] !== undefined && total > before[id])
		if (raised.length > 0) {
			for (const { id, total } of raised) {
				console.error(`${id}: ${total}, over its budget of ${before[id]}. Change the code; to raise a budget, edit scripts/strict-budget.json by hand and say why in its commit.`)
			}
			process.exit(1)
		}
		writeFileSync(budgetPath, `${JSON.stringify(Object.fromEntries(counts.map(({ id, total }) => [id, total])), null, "\t")}\n`)
		for (const { id, total } of counts) console.log(`${id}: ${total}`)
		return
	}
	const budget: unknown = JSON.parse(readFileSync(budgetPath, "utf8"))
	// the budget is this script's own file
	const budgets = budget as Record<string, number>
	let over = 0
	for (const { id, total, sites } of counts) {
		const allowed = budgets[id]
		if (allowed === undefined) {
			console.error(`${id}: ${total}, and no budget for it. Run: bun scripts/strict-budget.ts --update`)
			over++
		} else if (total > allowed) {
			console.error(`${id}: ${total}, over its budget of ${allowed}. A new file adds none of these; the files with the most:`)
			for (const { path, n } of sites.slice(0, 5)) console.error(`  ${n}  ${path}`)
			over++
		} else if (total < allowed) console.log(`${id}: ${total}, under its budget of ${allowed}. Run: bun scripts/strict-budget.ts --update`)
		else console.log(`${id}: ${total}`)
	}
	if (over > 0) process.exit(1)
}
if (import.meta.main) main()
