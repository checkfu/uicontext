// What an install carries that nothing uses: the installed files no other installed file and no
// file of the app imports, and the exports of installed files that nothing names. A report, for
// whoever keeps an item: an install brings a piece and everything it imports, and that closure grows.
//
//   bun scripts/unused.ts <app>      an app whose src/ui/uicontext was installed from the registry
//
// A file is used when something imports it; an export when something imports it by name, imports
// the file as a namespace, or re-exports it. An app's own source counts as a user.
import { parse } from "@babel/parser"
import { traverseFast, type Node } from "@babel/types"
import { readdirSync, readFileSync, statSync } from "node:fs"
import { dirname, join, relative, resolve } from "node:path"

interface Import {
	readonly from: string
	/** the names brought in, as the exporting file declares them */
	readonly names: ReadonlyArray<string>
	/** the whole module is brought in: `import * as`, `export *`, or a dynamic import */
	readonly whole: boolean
}
interface File {
	readonly path: string
	readonly imports: ReadonlyArray<Import>
	readonly exports: ReadonlyArray<string>
}

const sourceFiles = (dir: string): ReadonlyArray<string> =>
	readdirSync(dir).flatMap((name) => {
		const path = join(dir, name)
		if (statSync(path).isDirectory()) return name === "node_modules" ? [] : sourceFiles(path)
		return /\.tsx?$/u.test(name) && !name.endsWith(".d.ts") ? [path] : []
	})

const moduleOf = (path: string) => path.replace(/\.tsx?$/u, "")

/** The names a binding pattern declares. */
const identifierNames = (node: Node): ReadonlyArray<string> => {
	if (node.type === "Identifier") return [node.name]
	if (node.type === "ObjectPattern") return node.properties.flatMap((property) => identifierNames(property.type === "RestElement" ? property.argument : property.value))
	if (node.type === "ArrayPattern") return node.elements.flatMap((element) => (element === null ? [] : identifierNames(element.type === "RestElement" ? element.argument : element)))
	if (node.type === "AssignmentPattern") return identifierNames(node.left)
	return []
}
/** The name an import or export specifier writes: an identifier, or a string for one that is not an identifier. */
const nameOf = (id: Node): string => (id.type === "Identifier" ? id.name : "value" in id && typeof id.value === "string" ? id.value : "")

/** The names a declaration gives: every binding of a `const`, or the one name of everything else. */
const declaredNames = (node: Node): ReadonlyArray<string> =>
	node.type === "VariableDeclaration"
		? node.declarations.flatMap(({ id }) => identifierNames(id))
		: "id" in node && node.id !== null && node.id !== undefined && node.id.type === "Identifier"
			? [node.id.name]
			: []

/** What one file imports and exports, read from its syntax. */
export const read = (path: string): File => {
	const ast = parse(readFileSync(path, "utf8"), { sourceType: "module", plugins: ["typescript"], createImportExpressions: true })
	const imports: Array<{ from: string; names: Array<string>; whole: boolean }> = []
	const exported = new Set<string>()
	traverseFast(ast.program, (node) => {
		if (node.type === "ImportDeclaration") {
			const names = node.specifiers.flatMap((specifier) => (specifier.type === "ImportSpecifier" ? [nameOf(specifier.imported)] : []))
			imports.push({ from: node.source.value, names, whole: node.specifiers.some((specifier) => specifier.type !== "ImportSpecifier") })
		} else if (node.type === "ExportAllDeclaration") {
			imports.push({ from: node.source.value, names: [], whole: true })
		} else if (node.type === "ExportNamedDeclaration") {
			if (node.source !== null && node.source !== undefined) {
				// `export * as A from "./x.ts"` brings the whole module; `export { one as once } from "./A.ts"`:
				// what A must export is `one`
				const namespace = node.specifiers.some((specifier) => specifier.type === "ExportNamespaceSpecifier")
				imports.push({ from: node.source.value, names: namespace ? [] : node.specifiers.flatMap((specifier) => (specifier.type === "ExportSpecifier" ? [nameOf(specifier.local)] : [])), whole: namespace })
			} else for (const specifier of node.specifiers) exported.add(nameOf(specifier.exported))
			if (node.declaration !== null && node.declaration !== undefined) for (const name of declaredNames(node.declaration)) exported.add(name)
		} else if (node.type === "ExportDefaultDeclaration") {
			exported.add("default")
		} else if (node.type === "ImportExpression" && node.source.type === "StringLiteral") {
			imports.push({ from: node.source.value, names: [], whole: true })
		}
	})
	return { path, imports, exports: [...exported] }
}

export interface Carried {
	/** installed files nothing imports */
	readonly files: ReadonlyArray<string>
	/** installed files, and the exports of each, that nothing names */
	readonly exports: ReadonlyArray<{ readonly file: string; readonly names: ReadonlyArray<string> }>
}

/** What the kit installed under `<root>/ui/uicontext` carries that nothing under `root` uses. */
export const unusedIn = (root: string): Carried => {
	const base = resolve(root)
	const kit = join(base, "ui", "uicontext")
	const all = sourceFiles(base).map(read)
	const imported = new Map<string, { count: number; names: Set<string> }>()
	for (const { path, imports } of all) {
		for (const { from, names, whole } of imports) {
			if (!from.startsWith(".")) continue
			const target = moduleOf(resolve(dirname(path), from))
			const found = imported.get(target) ?? { count: 0, names: new Set<string>() }
			found.count += 1
			if (whole) found.names.add("*")
			for (const name of names) found.names.add(name)
			imported.set(target, found)
		}
	}
	const installed = all.filter(({ path }) => path.startsWith(kit))
	const files = installed.filter(({ path }) => (imported.get(moduleOf(path))?.count ?? 0) === 0).map(({ path }) => relative(base, path))
	const exports = installed.flatMap(({ path, exports: names }) => {
		const used = imported.get(moduleOf(path))?.names
		const unused = names.filter((name) => used === undefined || (!used.has(name) && !used.has("*")))
		return unused.length === 0 ? [] : [{ file: relative(base, path), names: unused }]
	})
	return { files, exports }
}

if (import.meta.main) {
	const app = process.argv[2]
	if (app === undefined) {
		console.error("Usage: bun scripts/unused.ts <app>")
		process.exit(1)
	}
	const { files, exports } = unusedIn(join(app, "src"))
	const count = exports.reduce((sum, { names }) => sum + names.length, 0)
	console.log(`${files.length} installed ${files.length === 1 ? "file" : "files"} nothing imports:`)
	for (const file of files) console.log(`  ${file}`)
	console.log(`${count} ${count === 1 ? "export" : "exports"} of installed files nothing names:`)
	for (const { file, names } of exports) console.log(`  ${file}: ${names.join(", ")}`)
}
