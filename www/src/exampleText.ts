// An example file's text as people copy it: imports point where the registry installs the source.
// Plain functions, so the docs and the MCP index build read examples the same way.

/** An example's text as you'd write it in your app: imports point where the registry installs the source. */
export const displaySource = (source: string) =>
	source
		.replaceAll('"../../../../src/', '"./ui/uicontext/components/')
		// the base stylesheet installs beside the app's entry
		.replaceAll('"../../../../registry/app-setup/base.css"', '"./base.css"')
		.replaceAll('"../../../../registry/', '"./ui/uicontext/')
		.replaceAll('"../_shared/', '"./')
		// the docs' own metadata (title, order) isn't part of the example people copy
		.replace(/\n*^export const example = \{[^}]*\}\n?/mu, "\n")
		.replace(/\n+$/u, "")

/** A file of examples/backend as an app holds it, in src/backend/. */
export const backendSource = (source: string) => source.replaceAll('"../../src/', '"../ui/uicontext/components/').trimEnd()

/**
 * `usage.ts` as the Usage section shows it: the import lines for the item's files, then the rest of
 * the file, which is the snippet.
 */
export const splitUsage = (text: string): { readonly imports: string; readonly snippet: string } => {
	const source = displaySource(text)
	const statements = /^(?:(?:\/\/[^\n]*|\s*)\n|import\s[^;]*?\sfrom\s+"[^"]+"[^\n]*\n)*/u.exec(source)?.[0] ?? ""
	const imports = [...statements.matchAll(/import\s[^;]*?\sfrom\s+"([^"]+)"[^\n]*/gu)]
	const own = imports.filter((match) => match[1]!.startsWith("./ui/uicontext/"))
	return {
		imports: (own.length > 0 ? own : imports).map((match) => match[0]).join("\n"),
		snippet: source.slice(statements.length).replace(/^\s*\n/u, "").trimEnd(),
	}
}


/** Where a block's preview lives, from the previews map in Blocks.ts: its file and the component's name. */
export const previewEntry = (map: string, slug: string): { readonly file: string; readonly name: string } | undefined => {
	const entry = new RegExp(`^\\t"?${slug}"?: Component\\.lazy\\("\\w+", \\(\\) => import\\("\\./((?:block-previews|examples)/[^"]+)"\\)\\.then\\(\\(m\\) => m\\.(\\w+)\\)`, "mu").exec(map)
	return entry === null ? undefined : { file: entry[1]!, name: entry[2]! }
}

/** One top-level declaration, cut from its file: to the next top-level declaration or section rule. */
export const cutExport = (text: string, name: string): string | undefined => {
	const start = new RegExp(`^(?:export )?const ${name}\\b`, "mu").exec(text)?.index
	if (start === undefined) return undefined
	const rest = text.slice(start + 1)
	const end = rest.search(/\n(?:export |const |\/\/ -{8})/u)
	return text.slice(start, end === -1 ? undefined : start + 1 + end).trimEnd()
}

/**
 * A preview cut as an app would write it: the imports it uses, pointing where the registry installs
 * them, the messages it handles, then the component. The preview's sample data and helpers are the
 * app's own, so they're named, not shown.
 */
export const usageOf = (text: string, cut: string): string => {
	const uses = (code: string, name: string) => new RegExp(`(?<![\\w.])${name}(?![\\w])`, "u").test(code)
	const declared = [...text.matchAll(/^(?:export )?const (\w+)/gmu)].map((m) => m[1]!)
	// a one-line preview (`make("SignInPreview", false)`) shows through the local component it calls
	const shown = (name: string, from: string) => /Message$/u.test(name) || (!from.includes("\n") && cutExport(text, name)!.includes("Html.component("))
	const parts = [cut]
	const own: Array<string> = []
	for (let i = 0; i < parts.length; i++) {
		for (const name of declared) {
			if (!uses(parts[i]!, name) || own.includes(name) || parts.includes(cutExport(text, name)!)) continue
			if (shown(name, parts[i]!)) parts.push(cutExport(text, name)!)
			else own.push(name)
		}
	}
	const body = parts.reverse().join("\n\n")
	const lines: Array<string> = []
	for (const [, type, list, star, from] of text.matchAll(/^import (type )?(?:\{([^}]*)\}|\* as (\w+)) from "([^"]+)"/gmu)) {
		const library = !from!.startsWith(".") || /^(?:\.\.\/)+(?:src|registry)\//u.test(from!)
		if (star !== undefined) {
			if (uses(body, star)) library ? lines.push(`import * as ${star} from "${from}"`) : own.push(star)
			continue
		}
		const names = list!.split(",").map((n) => n.trim()).filter((n) => n !== "" && uses(body, n.replace(/^type\s+/u, "").split(/\s+as\s+/u).at(-1)!))
		if (names.length === 0) continue
		if (library) lines.push(`import ${type ?? ""}{ ${names.join(", ")} } from "${from!.replace(/^(?:\.\.\/)+(?=src\/|registry\/)/u, "../../../../")}"`)
		else own.push(...names.map((n) => n.split(/\s+as\s+/u).at(-1)!))
	}
	const note = own.length === 0 ? "" : `\n\n// your app's own data and helpers: ${own.join(", ")}`
	return `${displaySource(lines.join("\n"))}${note}\n\n${displaySource(body)}`
}
