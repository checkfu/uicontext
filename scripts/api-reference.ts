// Builds the docs' API reference from each catalog item's source: the props, events and slots of
// every component (its Effect Schemas and their doc comments), the options of every view function
// (its exported `…Options` interface), the fields of the data its props take (`messages:
// ConversationMessage[]` lists ConversationMessage's), what agents may do through each component's
// contract, and the files and packages the item installs.
//
// `bun scripts/api-reference.ts` writes www/src/generated/ (not committed): install, dev, typecheck, test
// and build run it, and the dev server reruns it when the source changes.
import { parse } from "@babel/parser"
import type * as T from "@babel/types"
import { traverseFast } from "@babel/types"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, posix } from "node:path"
import { catalog } from "./catalog.ts"
import { nativeOnly } from "./hosts.ts"
import { buildItems, installed } from "./registry-items.ts"

export interface ApiRow {
	readonly name: string
	readonly type: string
	readonly required: boolean
	readonly default: string | null
	readonly description: string
}
export interface ApiAction {
	readonly name: string
	readonly description: string
	readonly consequential: boolean
}
export interface ApiEntry {
	readonly name: string
	readonly kind: "component" | "function" | "type"
	readonly props: ReadonlyArray<ApiRow>
	readonly events: ReadonlyArray<ApiRow>
	readonly slots: ReadonlyArray<string>
	readonly agent: ReadonlyArray<ApiAction>
}
/** A var group a caller may theme: `stylex.createTheme(name, { … })` around the piece. */
export interface ApiStyleGroup {
	readonly name: string
	readonly description: string
	readonly vars: ReadonlyArray<{ readonly name: string; readonly default: string; readonly description: string }>
}
export interface ApiItem {
	readonly entries: ReadonlyArray<ApiEntry>
	readonly styling: ReadonlyArray<ApiStyleGroup>
	readonly files: ReadonlyArray<string>
	readonly dependencies: ReadonlyArray<string>
}

const output = "www/src/generated/api.ts"
const indexOutput = "www/src/generated/documented.ts"

const commentOf = (node: T.Node): string => {
	const comment = node.leadingComments?.filter((c) => c.type === "CommentBlock" && c.value.startsWith("*")).at(-1)
	if (comment === undefined) return ""
	const text = comment.value
		.replace(/^\*/u, "")
		.split("\n")
		.map((line) => line.replace(/^\s*\*\s?/u, "").trim())
		.join(" ")
		.replace(/\s+/gu, " ")
		.trim()
	return text === "" ? "" : text[0]!.toUpperCase() + text.slice(1)
}

/** "`board:<label>` by default" or "36 by default" or "true by default": the default, if the comment says it. */
const defaultOf = (description: string): string | null => {
	const quoted = /`([^`]+)` by default/u.exec(description)
	if (quoted !== null) return quoted[1]!
	const bare = /(?:^|[;:,.(]\s*)(-?[\w."'-]+) by default/u.exec(description)
	if (bare !== null && !/^(the|a|an|every|all|its|their)$/iu.test(bare[1]!)) return bare[1]!
	return null
}

/** The description without a closing "; `x` by default", once the Default column shows it. */
const withoutDefault = (description: string): string => {
	const cut = description.replace(/[;,]\s*(?:`[^`]+`|-?[\w."'-]+) by default\.?$/u, "")
	return cut === "" ? description : cut
}

const memberName = (node: T.Node): string | null =>
	node.type === "Identifier" ? node.name : node.type === "StringLiteral" ? node.value : null

/** `Schema.String` → `string`, `Schema.Array(Item)` → `Item[]`: the type a reader writes. */
const schemaType = (node: T.Node, source: string): string => {
	const text = () => source.slice(node.start!, node.end!).replace(/\s+/gu, " ")
	if (node.type === "Identifier") return node.name
	if (node.type === "MemberExpression" && node.object.type === "Identifier" && node.object.name === "Schema") {
		const name = memberName(node.property)
		switch (name) {
			case "String": return "string"
			case "Number": return "number"
			case "Boolean": return "boolean"
			case "Unknown": return "unknown"
			case "Null": return "null"
			case "Never": return "never"
			default: return name ?? text()
		}
	}
	if (node.type === "CallExpression" && node.callee.type === "MemberExpression") {
		const callee = node.callee
		const args = node.arguments
		// `X.pipe(...)`: the type is X's
		if (memberName(callee.property) === "pipe") return schemaType(callee.object, source)
		if (callee.object.type === "Identifier" && callee.object.name === "Schema") {
			const fn = memberName(callee.property)
			const arg = (i: number) => (args[i] === undefined ? "unknown" : schemaType(args[i]!, source))
			switch (fn) {
				case "optional":
				case "optionalKey":
				case "mutable":
					return arg(0)
				case "NullOr": return `${arg(0)} | null`
				case "UndefinedOr": return `${arg(0)} | undefined`
				case "Array": {
					const inner = arg(0)
					return /[ |]/u.test(inner) && !inner.startsWith("{") ? `(${inner})[]` : `${inner}[]`
				}
				case "Record": return `Record<${arg(0)}, ${arg(1)}>`
				case "Literal": return args[0] === undefined ? "unknown" : source.slice(args[0].start!, args[0].end!)
				case "Literals": {
					const list = args[0]
					if (list?.type === "ArrayExpression") {
						return list.elements.map((e) => (e === null ? "" : source.slice(e.start!, e.end!))).join(" | ")
					}
					return text()
				}
				case "Union": return args.map((a) => schemaType(a, source)).join(" | ")
				case "Struct": {
					const fields = args[0]
					if (fields?.type !== "ObjectExpression") return "object"
					const names = fields.properties.flatMap((p) => (p.type === "ObjectProperty" ? [memberName(p.key) ?? "…"] : []))
					return names.length <= 3 ? `{ ${names.join(", ")} }` : `{ ${names.slice(0, 3).join(", ")}, … }`
				}
				case "declare": return "unknown"
				default: return fn ?? text()
			}
		}
	}
	return text()
}

const isOptional = (node: T.Node): boolean => {
	if (node.type !== "CallExpression" || node.callee.type !== "MemberExpression") return false
	const name = memberName(node.callee.property)
	if (name === "pipe") return isOptional(node.callee.object)
	return name === "optional" || name === "optionalKey"
}

/** The fields of `Schema.Struct({ … })` or `UiSchema.TaggedEnum({ … })`, unwrapped from `.pipe`. */
const objectArg = (node: T.Node | null | undefined): T.ObjectExpression | null => {
	if (node == null) return null
	if (node.type === "ObjectExpression") return node
	if (node.type !== "CallExpression") return null
	if (node.callee.type === "MemberExpression" && memberName(node.callee.property) === "pipe") return objectArg(node.callee.object)
	const first = node.arguments[0]
	return first?.type === "ObjectExpression" ? first : null
}

/** An object spread into another (`{ ...RecordViewEvents, … }`), with the source text it was written in. */
type Spread = (node: T.Node) => { readonly object: T.ObjectExpression; readonly source: string } | null

const noSpreads: Spread = () => null

const propsFrom = (object: T.ObjectExpression, source: string, spread: Spread = noSpreads): ReadonlyArray<ApiRow> =>
	object.properties.flatMap((p): ReadonlyArray<ApiRow> => {
		if (p.type === "SpreadElement") {
			const inner = spread(p.argument)
			return inner === null ? [] : propsFrom(inner.object, inner.source, spread)
		}
		if (p.type !== "ObjectProperty") return []
		const name = memberName(p.key)
		if (name === null) return []
		const description = commentOf(p)
		const required = !isOptional(p.value)
		const value = required ? null : defaultOf(description)
		return [{ name, type: schemaType(p.value, source), required, default: value, description: value === null ? description : withoutDefault(description) }]
	})

const eventsFrom = (object: T.ObjectExpression, source: string, spread: Spread = noSpreads): ReadonlyArray<ApiRow> =>
	object.properties.flatMap((p): ReadonlyArray<ApiRow> => {
		if (p.type === "SpreadElement") {
			const inner = spread(p.argument)
			return inner === null ? [] : eventsFrom(inner.object, inner.source, spread)
		}
		if (p.type !== "ObjectProperty") return []
		const name = memberName(p.key)
		if (name === null) return []
		// `RequestedEdit: RecordViewEvents.RequestedEdit`: one event taken from a shared set
		const shared = p.value.type === "MemberExpression" ? sharedEvent(p.value, spread) : null
		const value = shared?.property.value ?? p.value
		const payload = value.type === "ObjectExpression" ? propsFrom(value, shared?.source ?? source) : []
		const type = payload.length === 0 ? "{}" : `{ ${payload.map((f) => `${f.name}${f.required ? "" : "?"}: ${f.type}`).join("; ")} }`
		return [{ name, type, required: false, default: null, description: commentOf(p) || (shared === null ? "" : commentOf(shared.property)) }]
	})

const sharedEvent = (node: T.MemberExpression, spread: Spread): { readonly property: T.ObjectProperty; readonly source: string } | null => {
	const set = spread(node.object)
	const key = memberName(node.property)
	const property = set?.object.properties.find((q): q is T.ObjectProperty => q.type === "ObjectProperty" && memberName(q.key) === key)
	return set === null || property === undefined ? null : { property, source: set.source }
}

/**
 * What a view function's option types mean to a reader: a type parameter shows its constraint
 * (`C extends View.Children<M>` reads `View.Children`), and `keyof typeof styles` or
 * `Exclude<keyof typeof styles, "base">` show the keys they stand for.
 */
interface TypeContext {
	/** Each type parameter of the function, with its constraint when it has one. */
	readonly params: ReadonlyMap<string, T.TSType | null>
	/** The file's top-level declarations, for `keyof typeof name`. */
	readonly declarations: ReadonlyMap<string, T.Expression>
	/** The file's type aliases, so `Size` reads `"sm" | "md"`. */
	readonly aliases: ReadonlyMap<string, T.TSType>
	/** A value by name, from this file or one it imports from, so `Size` from `Schema.Literals([…])` reads its literals. */
	readonly lookup: (name: string) => T.Expression | undefined
}

const noContext: TypeContext = { params: new Map(), declarations: new Map(), aliases: new Map(), lookup: () => undefined }

/** The literals of `Schema.Literals(["sm", "md"])` or `Schema.Literal("sm")`. */
const schemaLiterals = (node: T.Expression | undefined): ReadonlyArray<string> | null => {
	if (node?.type !== "CallExpression" || node.callee.type !== "MemberExpression") return null
	if (node.callee.object.type !== "Identifier" || node.callee.object.name !== "Schema") return null
	const fn = memberName(node.callee.property)
	const first = node.arguments[0]
	if (fn === "Literal") return first?.type === "StringLiteral" ? [first.value] : null
	if (fn !== "Literals" || first?.type !== "ArrayExpression") return null
	const values = first.elements.map((e) => (e?.type === "StringLiteral" ? e.value : null))
	return values.every((v) => v !== null) ? values.flatMap((v) => (v === null ? [] : [v])) : null
}

/** The string literals a type stands for, when it's a finite set of them. */
const literalKeys = (node: T.TSType, context: TypeContext): ReadonlyArray<string> | null => {
	if (node.type === "TSLiteralType" && node.literal.type === "StringLiteral") return [node.literal.value]
	if (node.type === "TSUnionType") {
		const parts = node.types.map((t) => literalKeys(t, context))
		return parts.every((p) => p !== null) ? parts.flatMap((p) => p ?? []) : null
	}
	if (node.type === "TSTypeOperator" && node.operator === "keyof" && node.typeAnnotation.type === "TSTypeQuery") {
		const query = node.typeAnnotation.exprName
		if (query.type !== "Identifier") return null
		const object = objectArg(context.declarations.get(query.name))
		if (object === null) return null
		return object.properties.flatMap((p) => {
			const key = p.type === "ObjectProperty" ? memberName(p.key) : null
			return key === null ? [] : [key]
		})
	}
	if (node.type === "TSTypeReference" && node.typeName.type === "Identifier" && node.typeParameters == null) {
		const alias = context.aliases.get(node.typeName.name)
		return alias === undefined ? schemaLiterals(context.lookup(node.typeName.name)) : literalKeys(alias, context)
	}
	// `typeof Size.Type`, the type of a Schema of literals
	if (node.type === "TSTypeQuery" && node.exprName.type === "TSQualifiedName" && node.exprName.left.type === "Identifier") {
		return memberName(node.exprName.right) === "Type" ? schemaLiterals(context.lookup(node.exprName.left.name)) : null
	}
	if (node.type === "TSTypeReference" && node.typeName.type === "Identifier" && node.typeName.name === "Exclude") {
		const [from, without] = node.typeParameters?.params ?? []
		if (from === undefined || without === undefined) return null
		const all = literalKeys(from, context)
		const removed = literalKeys(without, context)
		return all === null || removed === null ? null : all.filter((key) => !removed.includes(key))
	}
	return null
}

/** The context inside a type parameter's own constraint, where it can't stand for itself. */
const withoutParam = (context: TypeContext, name: string): TypeContext => ({
	...context,
	params: new Map([...context.params].filter(([other]) => other !== name)),
})

const typeText = (node: T.TSType, source: string, context: TypeContext): string => {
	if (node.type !== "TSLiteralType") {
		const keys = literalKeys(node, context)
		if (keys !== null) return keys.map((key) => JSON.stringify(key)).join(" | ")
	}
	if (node.type === "TSUnionType") return node.types.map((t) => typeText(t, source, context)).join(" | ")
	if (node.type === "TSTypeReference" && node.typeName.type === "Identifier" && node.typeParameters == null && context.params.has(node.typeName.name)) {
		const constraint = context.params.get(node.typeName.name)
		// `M` is the caller's message type
		if (constraint == null) return node.typeName.name === "M" ? "Message" : node.typeName.name
		return typeText(constraint, source, withoutParam(context, node.typeName.name))
	}
	// a type parameter inside a larger type, such as `(value: V) => M`, reads as what it stands for
	const params = [...context.params].map(([name, constraint]) => [
		name,
		constraint == null ? (name === "M" ? "Message" : name) : typeText(constraint, source, withoutParam(context, name)),
	] as const)
	const text = source
		.slice(node.start!, node.end!)
		.replace(/\s+/gu, " ")
		// the message type is the caller's: `View.Children<M>` reads `View.Children`
		.replace(/(View\.\w+|Html\.H)<M(?:, (?:never|unknown))?>/gu, "$1")
	return params
		.reduce((type, [name, shown]) => type.replace(new RegExp(`(?<![\\w.])${name}(?![\\w.])`, "gu"), shown), text)
		.replace(/ReadonlyArray<(\w+(?:<[^<>]+>)?)>/gu, "$1[]")
}

const interfaceRows = (body: T.TSInterfaceBody, source: string, context: TypeContext = noContext): ReadonlyArray<ApiRow> =>
	body.body.flatMap((member) => {
		if (member.type !== "TSPropertySignature") return []
		const name = memberName(member.key)
		if (name === null || member.typeAnnotation == null) return []
		const annotation = member.typeAnnotation.typeAnnotation
		const type = typeText(annotation, source, context).replace(/ \| undefined$/u, "")
		const description = commentOf(member)
		const required = member.optional !== true
		const value = required ? null : defaultOf(description)
		return [{ name, type, required, default: value, description: value === null ? description : withoutDefault(description) }]
	})

/** Another file's top-level declarations and what it imports, for spreads that import what they spread. */
const declarationFiles = new Map<string, {
	readonly source: string
	readonly declarations: ReadonlyMap<string, T.Expression>
	readonly imports: ReadonlyMap<string, { readonly file: string; readonly name: string }>
}>()
const declarationsOf = (file: string) => {
	const cached = declarationFiles.get(file)
	if (cached !== undefined) return cached
	const source = readFileSync(file, "utf8")
	const ast = parse(source, { sourceType: "module", plugins: ["typescript"], attachComment: true })
	const declarations = new Map<string, T.Expression>()
	traverseFast(ast.program, (node) => {
		if (node.type === "VariableDeclarator" && node.id.type === "Identifier" && node.init != null) declarations.set(node.id.name, node.init)
	})
	const imports = new Map<string, { readonly file: string; readonly name: string }>()
	for (const statement of ast.program.body) {
		if (statement.type !== "ImportDeclaration" || !statement.source.value.startsWith(".")) continue
		const from = posix.join(posix.dirname(file), statement.source.value)
		for (const specifier of statement.specifiers) {
			if (specifier.type === "ImportSpecifier") imports.set(specifier.local.name, { file: from, name: memberName(specifier.imported) ?? specifier.local.name })
		}
	}
	const entry = { source, declarations, imports }
	declarationFiles.set(file, entry)
	return entry
}

const entriesOf = (file: string): ReadonlyArray<ApiEntry> => {
	const source = readFileSync(file, "utf8")
	const ast = parse(source, { sourceType: "module", plugins: ["typescript"], attachComment: true })
	const declarations = new Map<string, T.Expression>()
	const interfaces = new Map<string, T.TSInterfaceDeclaration>()
	const exportedInterfaces = new Set(ast.program.body.flatMap((statement) =>
		statement.type === "ExportNamedDeclaration" && statement.declaration?.type === "TSInterfaceDeclaration" ? [statement.declaration.id.name] : []))
	const aliases = new Map<string, T.TSType>()
	traverseFast(ast.program, (node) => {
		if (node.type === "VariableDeclarator" && node.id.type === "Identifier" && node.init != null) declarations.set(node.id.name, node.init)
		if (node.type === "TSInterfaceDeclaration") interfaces.set(node.id.name, node)
		if (node.type === "TSTypeAliasDeclaration") aliases.set(node.id.name, node.typeAnnotation)
	})
	const resolve = (node: T.Node | undefined): T.Node | undefined =>
		node?.type === "Identifier" ? (declarations.get(node.name) ?? node) : node
	// names imported from other files, so a spread of a shared object (the record views' events) resolves
	const imports = new Map<string, { readonly file: string; readonly name: string }>()
	for (const statement of ast.program.body) {
		if (statement.type !== "ImportDeclaration" || !statement.source.value.startsWith(".")) continue
		const from = posix.join(posix.dirname(file), statement.source.value)
		for (const specifier of statement.specifiers) {
			if (specifier.type === "ImportSpecifier") {
				imports.set(specifier.local.name, { file: from, name: memberName(specifier.imported) ?? specifier.local.name })
			}
		}
	}
	const unwrap = (node: T.Node | undefined): T.ObjectExpression | null =>
		node === undefined ? null : node.type === "TSAsExpression" || node.type === "TSSatisfiesExpression" ? unwrap(node.expression) : objectArg(node)
	const spread: Spread = (node) => {
		// `...Message.fields`: the fields of the struct named Message
		if (node.type === "MemberExpression" && memberName(node.property) === "fields" && node.object.type === "Identifier") return structOf(node.object.name, true)
		if (node.type !== "Identifier") return null
		const local = declarations.get(node.name)
		if (local !== undefined) {
			const object = unwrap(local)
			return object === null ? null : { object, source }
		}
		const imported = imports.get(node.name)
		if (imported === undefined) return null
		const other = declarationsOf(imported.file)
		const object = unwrap(other.declarations.get(imported.name))
		return object === null ? null : { object, source: other.source }
	}
	/** Spreads as `spread` reads them, in another file: a core's `...RecordViewEvents`. */
	const spreadIn = (other: ReturnType<typeof declarationsOf>): Spread => {
		const inner: Spread = (node) => {
			if (node.type !== "Identifier") return null
			const local = other.declarations.get(node.name)
			if (local !== undefined) {
				const object = unwrap(local)
				return object === null ? null : { object, source: other.source }
			}
			const imported = other.imports.get(node.name)
			if (imported === undefined) return null
			const next = declarationsOf(imported.file)
			const object = unwrap(next.declarations.get(imported.name))
			return object === null ? null : { object, source: next.source }
		}
		return inner
	}
	// the files components here were defined in (`Html.component(CommandMenuLogic)`): their data is this item's too
	const definedIn: Array<string> = []
	// files a documented struct came from: the structs inside it are named there (a core's)
	const followed: Array<string> = []
	const from = (file: string, name: string): { readonly init: T.Expression | undefined; readonly source: string } => {
		const other = declarationsOf(file)
		// a name the file passes on from another (`export { Citation }` from a core) is that file's
		const next = other.imports.get(name)
		if (!other.declarations.has(name) && next !== undefined) return from(next.file, next.name)
		if (!followed.includes(file)) followed.push(file)
		return { init: other.declarations.get(name), source: other.source }
	}
	/** `const X = Schema.Struct({ … })` here, or imported from a file beside this one: its fields and their source. */
	const structOf = (name: string, domain = false): { readonly object: T.ObjectExpression; readonly source: string } | null => {
		const imported = imports.get(name)
		const defined = definedIn.find((other) => declarationsOf(other).declarations.has(name))
		const shown = (file: string) => domain || !file.includes("/domain/")
		const inFollowed = () => {
			for (const file of followed) {
				const other = declarationsOf(file)
				if (other.declarations.has(name)) return from(file, name)
				const next = other.imports.get(name)
				if (next !== undefined && shown(next.file)) return from(next.file, next.name)
			}
			return undefined
		}
		const found = declarations.has(name)
			? { init: declarations.get(name), source }
			: imported !== undefined && shown(imported.file)
				? from(imported.file, imported.name)
				: defined !== undefined
					? { init: declarationsOf(defined).declarations.get(name), source: declarationsOf(defined).source }
					: imported === undefined ? inFollowed() : undefined
		let init: T.Node | undefined = found?.init
		while (init?.type === "CallExpression" && init.callee.type === "MemberExpression" && ["pipe", "annotate"].includes(memberName(init.callee.property) ?? "")) init = init.callee.object
		if (found === undefined || init?.type !== "CallExpression" || init.callee.type !== "MemberExpression") return null
		if (init.callee.object.type !== "Identifier" || init.callee.object.name !== "Schema" || memberName(init.callee.property) !== "Struct") return null
		const object = init.arguments[0]
		return object?.type === "ObjectExpression" ? { object, source: found.source } : null
	}
	const lookup = (name: string): T.Expression | undefined => {
		const local = declarations.get(name)
		if (local !== undefined) return local
		const imported = imports.get(name)
		return imported === undefined ? undefined : declarationsOf(imported.file).declarations.get(imported.name)
	}

	// what agents may do, per component: `Agent.contract({ component: "Board", actions: { … } })`
	const agents = new Map<string, Array<ApiAction>>()
	traverseFast(ast.program, (node) => {
		if (node.type !== "CallExpression" || node.callee.type !== "MemberExpression") return
		if (memberName(node.callee.property) !== "contract") return
		const options = node.arguments[0]
		if (options?.type !== "ObjectExpression") return
		const field = (key: string) => options.properties.find((p): p is T.ObjectProperty => p.type === "ObjectProperty" && memberName(p.key) === key)
		const component = field("component")?.value
		const actions = field("actions")?.value
		if (component?.type !== "StringLiteral" || actions?.type !== "ObjectExpression") return
		const list = agents.get(component.value) ?? []
		for (const action of actions.properties) {
			if (action.type !== "ObjectProperty" || action.value.type !== "ObjectExpression") continue
			const name = memberName(action.key)
			if (name === null) continue
			const prop = (key: string) => (action.value as T.ObjectExpression).properties.find((p): p is T.ObjectProperty => p.type === "ObjectProperty" && memberName(p.key) === key)?.value
			const description = prop("description")
			const consequential = prop("consequential")
			list.push({
				name,
				description: description?.type === "StringLiteral" ? description.value : "",
				consequential: consequential?.type === "BooleanLiteral" && consequential.value,
			})
		}
		agents.set(component.value, list)
	})

	// only what the file exports is API
	const exported = new Set(ast.program.body.flatMap((statement) =>
		statement.type === "ExportNamedDeclaration" && statement.declaration?.type === "VariableDeclaration"
			? statement.declaration.declarations.flatMap((d) => (d.id.type === "Identifier" ? [d.id.name] : []))
			: []))
	// `export const Menu = Html.component({ name: "MenuButton", … }).make(…)`: documented as `Menu`
	const bindings = new Map<T.Node, string>()
	for (const statement of ast.program.body) {
		if (statement.type !== "ExportNamedDeclaration" || statement.declaration?.type !== "VariableDeclaration") continue
		for (const d of statement.declaration.declarations) {
			let init: T.Node | null | undefined = d.init
			while (init?.type === "CallExpression" && init.callee.type === "MemberExpression" && init.callee.object.type === "CallExpression") init = init.callee.object
			if (init != null && d.id.type === "Identifier") bindings.set(init, d.id.name)
		}
	}
	const entries: Array<ApiEntry> = []
	// components: `Html.component({ name: "Board", props: BoardProps, events: BoardEvents, slots: [...] })`
	traverseFast(ast.program, (node) => {
		if (node.type !== "CallExpression" || node.callee.type !== "MemberExpression") return
		if (node.callee.object.type !== "Identifier" || node.callee.object.name !== "Html" || memberName(node.callee.property) !== "component") return
		let options = node.arguments[0]
		let own = { source, declarations: declarations as ReadonlyMap<string, T.Expression>, spread }
		// `Html.component(CommandMenuLogic)`: a core file's `Definition.logic({ … })`, from `Component.define({ … })`
		if (options?.type === "Identifier") {
			const imported = imports.get(options.name)
			if (imported === undefined) return
			const other = declarationsOf(imported.file)
			let init: T.Node | undefined = other.declarations.get(imported.name)
			if (init?.type === "CallExpression" && init.callee.type === "MemberExpression" && memberName(init.callee.property) === "logic" && init.callee.object.type === "Identifier") {
				init = other.declarations.get(init.callee.object.name)
			}
			if (init?.type !== "CallExpression" || init.arguments[0]?.type !== "ObjectExpression") return
			options = init.arguments[0]
			own = { source: other.source, declarations: other.declarations, spread: noSpreads }
			definedIn.push(imported.file)
		}
		if (options?.type !== "ObjectExpression") return
		const resolveOwn = (node: T.Node | undefined): T.Node | undefined =>
			node?.type === "Identifier" ? (own.declarations.get(node.name) ?? node) : node
		// `{ name: "X", ...definition }`: the spread object's fields count as the call's own
		const fields = options.properties.flatMap((p): ReadonlyArray<T.ObjectProperty> => {
			if (p.type === "ObjectProperty") return [p]
			if (p.type !== "SpreadElement") return []
			const spread = resolveOwn(p.argument)
			return spread?.type === "ObjectExpression" ? spread.properties.filter((q): q is T.ObjectProperty => q.type === "ObjectProperty") : []
		})
		const field = (key: string) => fields.find((p) => memberName(p.key) === key)?.value
		const name = field("name")
		if (name?.type !== "StringLiteral") return
		const binding = bindings.get(node) ?? (exported.has(name.value) ? name.value : undefined)
		if (binding === undefined) return
		// `props: BoardProps` imported from a core: read there, its spreads named in that file
		const resolveData = (node: T.Node | undefined): { readonly object: T.ObjectExpression | null; readonly source: string; readonly spread: Spread } => {
			if (node?.type === "Identifier" && !own.declarations.has(node.name) && own.source === source) {
				const imported = imports.get(node.name)
				if (imported !== undefined) {
					const other = declarationsOf(imported.file)
					const init = other.declarations.get(imported.name)
					if (init !== undefined) {
						if (!definedIn.includes(imported.file)) definedIn.push(imported.file)
						return { object: objectArg(init), source: other.source, spread: spreadIn(other) }
					}
				}
			}
			return { object: objectArg(resolveOwn(node) as T.Node | undefined), source: own.source, spread: own.spread }
		}
		const props = resolveData(field("props"))
		const events = resolveData(field("events"))
		const slots = field("slots")
		entries.push({
			name: binding,
			kind: "component",
			props: props.object === null ? [] : propsFrom(props.object, props.source, props.spread),
			events: events.object === null ? [] : eventsFrom(events.object, events.source, events.spread),
			slots: slots?.type === "ArrayExpression" ? slots.elements.flatMap((e) => (e?.type === "StringLiteral" ? [e.value] : [])) : [],
			agent: agents.get(name.value) ?? agents.get(binding) ?? [],
		})
	})
	// view functions: `export const Steps = <M>(h, options: { … }) => …`, or an `…Options` interface
	const fileContext: TypeContext = { params: new Map(), declarations, aliases, lookup }
	/** The context for a declaration with type parameters, such as `<M, C extends View.Children<M>>`. */
	const contextOf = (typeParameters: T.Node | null | undefined): TypeContext => ({
		...fileContext,
		params: new Map(typeParameters?.type === "TSTypeParameterDeclaration" ? typeParameters.params.map((p) => [p.name, p.constraint ?? null] as const) : []),
	})
	// `…Options` interfaces a documented function takes, which aren't documented again on their own
	const documentedInterfaces = new Set<string>()
	const typeRows = (annotation: T.TSType | undefined, context: TypeContext): ReadonlyArray<ApiRow> => {
		if (annotation === undefined) return []
		if (annotation.type === "TSTypeLiteral") return interfaceRows({ type: "TSInterfaceBody", body: annotation.members } as T.TSInterfaceBody, source, context)
		if (annotation.type === "TSIntersectionType") return annotation.types.flatMap((t) => typeRows(t, context))
		if (annotation.type === "TSTypeReference" && annotation.typeName.type === "Identifier") {
			const declaration = interfaces.get(annotation.typeName.name)
			if (declaration !== undefined) documentedInterfaces.add(annotation.typeName.name)
			if (declaration !== undefined) {
				const rows = interfaceRows(declaration.body, source, contextOf(declaration.typeParameters))
				// `options: PageHeaderOptions<A, B, D>`: the interface's own parameters read as what the
				// function passes for them
				const own = declaration.typeParameters?.params ?? []
				const args = annotation.typeParameters?.params ?? []
				const shown = own.flatMap((param, i) => (args[i] === undefined ? [] : [[param.name, typeText(args[i], source, context)] as const]))
				return shown.length === 0 ? rows : rows.map((row) => ({
					...row,
					type: shown.reduce((type, [name, text]) => type.replace(new RegExp(`(?<![\\w.])${name}(?![\\w.])`, "gu"), text), row.type),
				}))
			}
			const alias = aliases.get(annotation.typeName.name)
			return alias === undefined ? [] : typeRows(alias, fileContext)
		}
		return []
	}
	for (const statement of ast.program.body) {
		if (statement.type !== "ExportNamedDeclaration" || statement.declaration?.type !== "VariableDeclaration") continue
		for (const declarator of statement.declaration.declarations) {
			if (declarator.id.type !== "Identifier" || !/^[A-Z]/u.test(declarator.id.name)) continue
			if (declarator.init?.type !== "ArrowFunctionExpression") continue
			const name = declarator.id.name
			if (entries.some((e) => e.name === name)) continue
			const options = declarator.init.params[1]
			const pattern = options?.type === "AssignmentPattern" ? options.left : options
			const annotation = pattern !== undefined && "typeAnnotation" in pattern && pattern.typeAnnotation?.type === "TSTypeAnnotation"
				? pattern.typeAnnotation.typeAnnotation : undefined
			const rows = typeRows(annotation, contextOf(declarator.init.typeParameters))
			if (rows.length > 0) entries.push({ name, kind: "function", props: rows, events: [], slots: [], agent: [] })
		}
	}
	// `export const screen = (root, options: ScreenOptions)`: the entry takes the function's own name
	const exportedFunctions = ast.program.body.flatMap((statement) =>
		statement.type === "ExportNamedDeclaration" && statement.declaration?.type === "VariableDeclaration"
			? statement.declaration.declarations.flatMap((d) => (d.id.type === "Identifier" ? [d.id.name] : []))
			: [])
	for (const [name, declaration] of interfaces) {
		// a private options interface isn't part of the item's API
		if (!name.endsWith("Options") || documentedInterfaces.has(name) || !exportedInterfaces.has(name)) continue
		const base = name.slice(0, -"Options".length)
		// the function it configures, by name; or, when that's named otherwise (`CiteChip` takes
		// `CiteOptions`), the interface itself
		const fn = exportedFunctions.find((f) => f.toLowerCase() === base.toLowerCase())
		const component = fn ?? name
		if (base === "" || entries.some((e) => e.name === component)) continue
		const rows = interfaceRows(declaration.body, source, contextOf(declaration.typeParameters))
		if (rows.length === 0) continue
		entries.push({ name: component, kind: fn === undefined ? "type" : "function", props: rows, events: [], slots: [], agent: [] })
	}
	// the data the props take, and the data inside that: `messages: ConversationMessage[]`
	const named = (rows: ReadonlyArray<ApiRow>) => rows.flatMap((row) => row.type.match(/\b[A-Z][A-Za-z0-9]*\b/gu) ?? [])
	const queue = entries.flatMap((e) => named(e.props))
	for (let i = 0; i < queue.length; i++) {
		const name = queue[i]!
		if (entries.some((e) => e.name === name)) continue
		// a Schema struct, or an interface in this file (`columns: Column[]`)
		const struct = structOf(name)
		const declaration = struct === null ? interfaces.get(name) : undefined
		if (struct === null && declaration === undefined) continue
		const rows = struct !== null ? propsFrom(struct.object, struct.source, spread) : interfaceRows(declaration!.body, source, contextOf(declaration!.typeParameters))
		if (rows.length === 0) continue
		entries.push({ name, kind: "type", props: rows, events: [], slots: [], agent: [] })
		queue.push(...named(rows))
	}
	// a contract agents know by another name than its component's (`Conversation` on ConversationView):
	// the file's one component takes it
	const unplaced = [...agents.values()].filter((list) => !entries.some((e) => e.agent === list)).flat()
	const components = entries.filter((e) => e.kind === "component")
	if (unplaced.length > 0 && components.length === 1) {
		const at = entries.indexOf(components[0]!)
		entries[at] = { ...components[0]!, agent: [...components[0]!.agent, ...unplaced] }
	}
	// documented components first, then the rest, each in source order
	return entries.filter((e) => e.props.length + e.events.length + e.agent.length > 0)
}

// a var left unset ("initial") falls back to a token where it's drawn; its comment names which
const varOf = (name: string, value: string, description: string) => {
	const said = value === "initial" ? defaultOf(description) : null
	return { name, default: said ?? value, description: said === null ? description : withoutDefault(description) }
}

/** The `@styling` var groups a `.stylex.ts` file exports: the piece's documented styling surface. */
const stylingOf = (file: string): ReadonlyArray<ApiStyleGroup> => {
	const source = readFileSync(file, "utf8")
	const ast = parse(source, { sourceType: "module", plugins: ["typescript"], attachComment: true })
	return ast.program.body.flatMap((statement) => {
		if (statement.type !== "ExportNamedDeclaration" || statement.declaration?.type !== "VariableDeclaration") return []
		const tagged = statement.leadingComments?.some((c) => c.type === "CommentBlock" && /@styling\b/u.test(c.value)) === true
		const declarator = statement.declaration.declarations[0]
		const init = declarator?.init
		if (!tagged || declarator?.id.type !== "Identifier" || init?.type !== "CallExpression" || init.arguments[0]?.type !== "ObjectExpression") return []
		const vars = init.arguments[0].properties.flatMap((property) =>
			property.type === "ObjectProperty" && property.key.type === "Identifier"
				? [varOf(property.key.name, source.slice(property.value.start!, property.value.end!).replace(/^["'`]|["'`]$/gu, ""), commentOf(property))]
				: [])
		return [{ name: declarator.id.name, description: commentOf(statement).replace(/\s*@styling\b/u, ""), vars }]
	})
}

export const buildApi = (): Readonly<Record<string, ApiItem>> => {
	const registry = { items: buildItems() }
	const result: Record<string, ApiItem> = {}
	for (const group of Object.values(catalog)) {
		for (const [slug, [, , ...sources]] of Object.entries(group)) {
			// the Manual tab lists what an install brings: the item and the items it depends on
			const brought = installed(registry.items, slug)
			result[slug] = {
				// configuration and stylesheets have no API to list
				entries: sources.filter((source) => /\.[cm]?ts$/u.test(source)).flatMap(entriesOf).filter((entry, i, all) => all.findIndex((e) => e.name === entry.name) === i),
				// the item's own groups; a dependency's, such as Button's, are on its own page
				styling: [...new Set(brought.filter((item) => item.name === slug).flatMap((item) => item.files.map((file) => file.path)))].filter((path) => path.endsWith(".stylex.ts")).sort().flatMap(stylingOf),
				files: [...new Set(brought.flatMap((item) => item.files).map((f) => f.target.replace(/^~\//u, "")))].filter((f) => !f.endsWith("/LICENSE")).sort(),
				dependencies: [...new Set(brought.flatMap((item) => item.dependencies ?? []))].sort().map((d) => d.replace(/@(?:https?:\/\/[^\s]+|[\d^~][^@\s]*)$/u, "")),
			}
		}
	}
	// a piece only on Effect UI Native has its own page too: its views' options, and what `<slug>-native` installs
	for (const [slug, { views, page }] of Object.entries(nativeOnly)) {
		if (page === undefined) continue
		const brought = installed(registry.items, `${slug}-native`)
		result[slug] = {
			entries: views.filter((source) => /\.[cm]?ts$/u.test(source)).flatMap(entriesOf).filter((entry, i, all) => all.findIndex((e) => e.name === entry.name) === i),
			styling: [],
			files: [...new Set(brought.flatMap((item) => item.files).map((f) => f.target.replace(/^~\//u, "")))].filter((f) => !f.endsWith("/LICENSE")).sort(),
			dependencies: [...new Set(brought.flatMap((item) => item.dependencies ?? []))].sort().map((d) => d.replace(/@(?:https?:\/\/[^\s]+|[\d^~][^@\s]*)$/u, "")),
		}
	}
	return result
}

export const renderApi = (api: Readonly<Record<string, ApiItem>>) =>
	[
		"// Generated by scripts/api-reference.ts from each catalog item's source. Do not edit by hand.",
		'import type { ApiItem } from "../../../scripts/api-reference.ts"',
		"",
		`export const api: Readonly<Record<string, ApiItem>> = ${JSON.stringify(api)}`,
		"",
	].join("\n")

/** The items with an API reference, small enough for every page's table of contents. */
export const renderDocumented = (api: Readonly<Record<string, ApiItem>>) =>
	[
		"// Generated by scripts/api-reference.ts. Do not edit by hand.",
		`export const documented: ReadonlySet<string> = new Set(${JSON.stringify(Object.keys(api).filter((slug) => (api[slug]?.entries.length ?? 0) > 0))})`,
		"",
	].join("\n")

if (import.meta.main) {
	const api = buildApi()
	const files = [[output, renderApi(api)], [indexOutput, renderDocumented(api)]] as const
	mkdirSync(dirname(output), { recursive: true })
	// write only what changed, so a dev server watching these files doesn't reload for nothing
	for (const [file, text] of files) if (!existsSync(file) || readFileSync(file, "utf8") !== text) writeFileSync(file, text)
}
