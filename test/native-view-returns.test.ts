import { execFileSync } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { parse } from "@babel/parser"
import type * as T from "@babel/types"
import { describe, expect, it } from "vitest"

// A Native component's view must always draw an element. The renderer treats only `undefined` as "no
// view yet": a `null` (or `false`) root reaches create/patch, which read its tag, throw, and fail the
// instance, so the component never renders again. An `undefined` root leaves nothing to patch, so later
// renders return early. Either way the screen freezes. Draw an empty `h.view` instead.
const files = execFileSync("git", ["ls-files", "src"], { encoding: "utf8" })
	.split("\n")
	.filter((file) => file.endsWith(".ts") && !file.endsWith(".d.ts"))
	.filter((file) => readFileSync(file, "utf8").includes("Native.component("))

const isNativeComponent = (callee: T.Node): boolean => {
	// Native.component({...}) or Native.component(Logic).make({...})
	if (callee.type === "MemberExpression" && callee.object.type === "Identifier" && callee.object.name === "Native" && callee.property.type === "Identifier" && callee.property.name === "component") return true
	return callee.type === "MemberExpression" && callee.property.type === "Identifier" && callee.property.name === "make" && callee.object.type === "CallExpression" && isNativeComponent(callee.object.callee)
}

type Fn = T.ArrowFunctionExpression | T.FunctionExpression | T.FunctionDeclaration | T.ObjectMethod

// Top-level functions of a file and what it imports from other files, so a view that returns
// `helper(h, model)` or `Piece(h, options)` is checked through the function it calls.
type Binding = Fn | { readonly from: string; readonly name: string }
const modules = new Map<string, Map<string, Binding>>()

const bindingsOf = (ast: T.File, file: string): Map<string, Binding> => {
	const out = new Map<string, Binding>()
	for (const statement of ast.program.body) {
		if (statement.type === "ImportDeclaration" && statement.source.value.startsWith(".") && statement.importKind !== "type") {
			const from = join(dirname(file), statement.source.value)
			for (const spec of statement.specifiers) {
				if (spec.type === "ImportSpecifier") out.set(spec.local.name, { from, name: spec.imported.type === "Identifier" ? spec.imported.name : spec.imported.value })
			}
			continue
		}
		const decl = statement.type === "ExportNamedDeclaration" && statement.declaration ? statement.declaration : statement
		if (decl.type === "FunctionDeclaration" && decl.id) out.set(decl.id.name, decl)
		if (decl.type === "VariableDeclaration") {
			for (const d of decl.declarations) {
				if (d.id.type === "Identifier" && (d.init?.type === "ArrowFunctionExpression" || d.init?.type === "FunctionExpression")) out.set(d.id.name, d.init)
			}
		}
	}
	return out
}

const moduleOf = (file: string): Map<string, Binding> => {
	let found = modules.get(file)
	if (found === undefined) {
		found = existsSync(file) ? bindingsOf(parse(readFileSync(file, "utf8"), { sourceType: "module", plugins: ["typescript"] }), file) : new Map()
		modules.set(file, found)
	}
	return found
}

const resolve = (scope: Map<string, Binding>, name: string, depth = 0): { readonly fn: Fn; readonly scope: Map<string, Binding> } | undefined => {
	const bound = scope.get(name)
	if (bound === undefined || depth > 4) return undefined
	if ("type" in bound) return { fn: bound, scope }
	return resolve(moduleOf(bound.from), bound.name, depth + 1)
}

let locals = new Map<string, Binding>()
const following = new Set<Fn>()

const emptyFn = (fn: Fn): boolean => {
	if (following.has(fn)) return false
	following.add(fn)
	try {
		return fn.body.type === "BlockStatement" ? returns(fn).some((ret) => empty(ret.argument)) || !endsInReturn(fn.body) : empty(fn.body)
	} finally {
		following.delete(fn)
	}
}

// A block whose last statement isn't a return or throw can fall off the end: undefined.
const endsInReturn = (block: T.BlockStatement): boolean => {
	const last = block.body.at(-1)
	if (last === undefined) return false
	if (last.type === "ReturnStatement" || last.type === "ThrowStatement") return true
	if (last.type === "IfStatement") return last.alternate != null && endsInReturn(asBlock(last.consequent)) && endsInReturn(asBlock(last.alternate))
	if (last.type === "SwitchStatement") return last.cases.some((c) => c.test === null) && last.cases.every((c) => c.consequent.length === 0 || endsInReturn({ type: "BlockStatement", body: c.consequent, directives: [] }))
	return false
}
const asBlock = (s: T.Statement): T.BlockStatement => (s.type === "BlockStatement" ? s : { type: "BlockStatement", body: [s], directives: [] })

// The expression can come out null, undefined or false at the root.
const empty = (node: T.Node | null | undefined): boolean => {
	if (node === null || node === undefined) return true
	switch (node.type) {
		case "CallExpression": {
			const found = node.callee.type === "Identifier" ? resolve(locals, node.callee.name) : undefined
			if (found === undefined) return false
			const outer = locals
			locals = found.scope
			try {
				return emptyFn(found.fn)
			} finally {
				locals = outer
			}
		}
		case "NullLiteral":
			return true
		case "Identifier":
			return node.name === "undefined"
		case "BooleanLiteral":
			return !node.value
		case "ConditionalExpression":
			return empty(node.consequent) || empty(node.alternate)
		case "LogicalExpression":
			// a && b is false/null when a is; a ?? b and a || b only when b is
			return node.operator === "&&" || empty(node.right)
		case "TSAsExpression":
		case "TSNonNullExpression":
		case "TSSatisfiesExpression":
		case "ParenthesizedExpression":
			return empty(node.expression)
		default:
			return false
	}
}

// Return statements of this function, not of functions inside it.
const returns = (body: T.Node, out: Array<T.ReturnStatement> = []): Array<T.ReturnStatement> => {
	const visit = (node: unknown): void => {
		if (node === null || typeof node !== "object") return
		if (Array.isArray(node)) return node.forEach(visit)
		const n = node as T.Node
		if (typeof n.type !== "string") return
		if (n.type === "ReturnStatement") out.push(n)
		if (n.type === "FunctionExpression" || n.type === "ArrowFunctionExpression" || n.type === "FunctionDeclaration" || n.type === "ObjectMethod" || n.type === "ClassMethod") return
		for (const key of Object.keys(n)) {
			if (key === "loc" || key === "start" || key === "end" || key.endsWith("Comments")) continue
			visit((n as unknown as Record<string, unknown>)[key])
		}
	}
	const fn = body as Fn
	if (fn.body.type === "BlockStatement") visit(fn.body.body)
	return out
}

const emptyViews = (file: string): Array<string> => {
	const source = readFileSync(file, "utf8")
	const ast = parse(source, { sourceType: "module", plugins: ["typescript"] })
	const found: Array<string> = []
	locals = bindingsOf(ast, file)
	modules.set(file, locals)
	const visit = (node: unknown): void => {
		if (node === null || typeof node !== "object") return
		if (Array.isArray(node)) return node.forEach(visit)
		const n = node as T.Node
		if (typeof n.type !== "string") return
		if (n.type === "CallExpression" && isNativeComponent(n.callee)) {
			for (const arg of n.arguments) {
				if (arg.type !== "ObjectExpression") continue
				for (const prop of arg.properties) {
					if (prop.type === "SpreadElement" || prop.key.type !== "Identifier" || prop.key.name !== "view") continue
					const fn = prop.type === "ObjectMethod" ? prop : prop.value
					if (fn.type === "Identifier") {
						const named = resolve(locals, fn.name)
						if (named !== undefined && emptyFn(named.fn)) found.push(`${file}:${fn.loc?.start.line}`)
						continue
					}
					if (fn.type !== "ArrowFunctionExpression" && fn.type !== "FunctionExpression" && fn.type !== "ObjectMethod") continue
					if (emptyFn(fn)) found.push(`${file}:${fn.loc?.start.line}`)
				}
			}
		}
		for (const key of Object.keys(n)) {
			if (key === "loc" || key === "start" || key === "end" || key.endsWith("Comments")) continue
			visit((n as unknown as Record<string, unknown>)[key])
		}
	}
	visit(ast.program)
	return found
}

describe("Native views", () => {
	it("finds the Native components", () => {
		expect(files.length).toBeGreaterThan(100)
	})

	it("always draw an element, never null, false or undefined", () => {
		expect(files.flatMap(emptyViews)).toEqual([])
	}, 60_000)

	it("catches each way a view can come out empty", () => {
		const probe = (body: string, helpers = "") => {
			const ast = parse(`${helpers}\nconst v = (h) => { ${body} }`, { sourceType: "module", plugins: ["typescript"] })
			locals = bindingsOf(ast, "probe.ts")
			return emptyFn(locals.get("v") as Fn)
		}
		expect(probe("return null")).toBe(true)
		expect(probe("return")).toBe(true)
		expect(probe("return a ? h.view : null")).toBe(true)
		expect(probe("return ok && h.view")).toBe(true)
		expect(probe("return x ?? undefined")).toBe(true)
		expect(probe("return h.view")).toBe(false)
		expect(probe("return a ? h.view : h.text")).toBe(false)
		expect(probe("const f = () => null; return h.view")).toBe(false)
		expect(probe("if (a) return h.view")).toBe(true)
		expect(probe("switch (a) { case 1: return h.view; default: return h.text }")).toBe(false)
		expect(probe("return draw(h)", "const draw = (h) => a ? h.view : null")).toBe(true)
		expect(probe("return draw(h)", "function draw(h) { return h.view }")).toBe(false)
	})
})
