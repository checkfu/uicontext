// What the docs need to know about each example file before loading it: its title and order for the
// page's headings and table of contents, and the sample-data files it imports, for its Code tabs.
// `virtual:uicontext/example-metas` holds every file's metadata, a few bytes each, in one module, so
// the development server sends one file rather than one per example; the examples themselves stay in
// their own chunks.
import { parse } from "@babel/parser"
import type * as T from "@babel/types"
import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import type { Plugin } from "vite"

/** An example file's `export const example = { … }`. */
export interface ExampleInfo {
	readonly title: string
	readonly description?: string
	/** where it sits among the item's examples, lowest first; files without one follow, by name */
	readonly order?: number
	/** "fill" stretches the preview across the stage, for grids, boards and other wide views */
	readonly stage?: "center" | "fill"
	/** other items the example needs beside its own, as install names separated by spaces: "button form-controls" */
	readonly uses?: string
}

export interface ExampleFileMeta {
	/** the file's `example` export, or null for `usage.ts` and sample data */
	readonly example: ExampleInfo | null
	/** the example folder's TypeScript files it imports: "./data.ts", "../_shared/issues.ts" */
	readonly imports: ReadonlyArray<string>
}

const literal = (node: T.Node, file: string, key: string): string | number => {
	if (node.type === "StringLiteral" || node.type === "NumericLiteral") return node.value
	if (node.type === "TemplateLiteral" && node.expressions.length === 0) return node.quasis.map((q) => q.value.cooked ?? "").join("")
	if (node.type === "UnaryExpression" && node.operator === "-" && node.argument.type === "NumericLiteral") return -node.argument.value
	throw new Error(`${file}: \`example.${key}\` must be a plain string or number.`)
}

const unwrap = (node: T.Node): T.Node =>
	node.type === "TSSatisfiesExpression" || node.type === "TSAsExpression" ? unwrap(node.expression) : node

/** Reads an example file's metadata from its source without running it. */
export const exampleMetaOf = (source: string, file: string): ExampleFileMeta => {
	const ast = parse(source, { sourceType: "module", plugins: ["typescript"] })
	let example: Record<string, string | number> | null = null
	const imports: Array<string> = []
	for (const statement of ast.program.body) {
		if (statement.type === "ImportDeclaration") {
			const from = statement.source.value
			if ((from.startsWith("./") || from.startsWith("../_shared/")) && from.endsWith(".ts")) imports.push(from)
		}
		if (statement.type !== "ExportNamedDeclaration" || statement.declaration?.type !== "VariableDeclaration") continue
		for (const declarator of statement.declaration.declarations) {
			if (declarator.id.type !== "Identifier" || declarator.id.name !== "example" || declarator.init == null) continue
			const init = unwrap(declarator.init)
			if (init.type !== "ObjectExpression") throw new Error(`${file}: \`example\` must be an object literal.`)
			example = {}
			for (const property of init.properties) {
				if (property.type !== "ObjectProperty" || property.key.type !== "Identifier") {
					throw new Error(`${file}: \`example\` takes plain properties: title, description, order, stage and uses.`)
				}
				example[property.key.name] = literal(property.value, file, property.key.name)
			}
		}
	}
	if (example !== null) {
		const { title, description, order, stage, uses, ...rest } = example
		if (typeof title !== "string" || title === "") throw new Error(`${file}: \`example.title\` is required.`)
		if (description !== undefined && typeof description !== "string") throw new Error(`${file}: \`example.description\` is a string.`)
		if (order !== undefined && typeof order !== "number") throw new Error(`${file}: \`example.order\` is a number.`)
		if (stage !== undefined && stage !== "center" && stage !== "fill") throw new Error(`${file}: \`example.stage\` is "center" or "fill".`)
		if (uses !== undefined && (typeof uses !== "string" || !/^[a-z][a-z\d-]*( [a-z][a-z\d-]*)*$/u.test(uses))) throw new Error(`${file}: \`example.uses\` is install names separated by spaces.`)
		const unknown = Object.keys(rest)
		if (unknown.length > 0) throw new Error(`${file}: \`example\` doesn't take ${unknown.join(", ")}.`)
	}
	return { example: example as ExampleInfo | null, imports }
}

const id = "virtual:uicontext/example-metas"
const resolved = `\0${id}`
const folder = fileURLToPath(new URL("src/examples", import.meta.url))

/** Every example file but `*.still.ts`, keyed as `import.meta.glob` keys them: "./button/sizes.ts". */
const exampleFiles = (): ReadonlyArray<string> =>
	readdirSync(folder, { withFileTypes: true })
		.filter((entry) => entry.isDirectory())
		.flatMap((dir) => readdirSync(join(folder, dir.name)).filter((name) => name.endsWith(".ts") && !name.endsWith(".still.ts")).map((name) => `./${dir.name}/${name}`))
		.sort()

/** Serves `virtual:uicontext/example-metas`: each example file's metadata, rebuilt when a file changes, is added or goes. */
export const exampleMeta = (): Plugin => ({
	name: "uicontext-example-meta",
	enforce: "pre",
	resolveId: (source) => (source === id ? resolved : null),
	load(source) {
		if (source !== resolved) return null
		const metas: Record<string, ExampleFileMeta> = {}
		for (const key of exampleFiles()) {
			const file = join(folder, key)
			this.addWatchFile(file)
			metas[key] = exampleMetaOf(readFileSync(file, "utf8"), file)
		}
		return `export default ${JSON.stringify(metas)}\n`
	},
	configureServer(server) {
		const changed = (file: string) => {
			if (!file.startsWith(folder) || !file.endsWith(".ts")) return
			const module = server.moduleGraph.getModuleById(resolved)
			if (module !== undefined) void server.reloadModule(module)
		}
		server.watcher.on("add", changed)
		server.watcher.on("unlink", changed)
	},
})
