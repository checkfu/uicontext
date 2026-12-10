import { createHash } from "node:crypto"
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import stylex from "@stylexjs/unplugin"
import { defineConfig, type Plugin } from "vite"

// Builds one piece the way an app built from App Setup does: StyleX's compiler, lightningcss and
// Vite's minifier. scripts/quality.ts writes the entry, runs this once per piece and weighs the output.
// The packages every piece shares (effect, Effect UI, StyleX's runtime) stay out of the count.
const entry = process.env["QUALITY_ENTRY"]
const outDir = process.env["QUALITY_OUT"]
if (entry === undefined || outDir === undefined) throw new Error("Run this through scripts/quality.ts.")

// Most pieces share files (a button is in dozens of them), and StyleX compiles a file the same way in
// every build. So each build keeps what StyleX made of a file, with its rules, in the folder
// scripts/quality.ts gives it for this run, and the next build to meet the same file and code takes it
// from there. The rules go back in StyleX's store, where it collects the CSS.
const compiled = process.env["QUALITY_COMPILED"]
const compileOnce = (plugin: Plugin): Plugin => {
	if (compiled === undefined) return plugin
	type Result = { readonly code: string; readonly map: unknown } | null
	const transform = plugin.transform as (this: unknown, code: string, id: string) => Promise<Result>
	const { rulesById } = (plugin as Plugin & { readonly __stylexGetSharedStore: () => { readonly rulesById: Map<string, unknown> } }).__stylexGetSharedStore()
	return {
		...plugin,
		async transform(this: unknown, code: string, id: string) {
			const file = join(compiled, `${createHash("sha256").update(id).update("\0").update(code).digest("hex")}.json`)
			if (existsSync(file)) {
				const { result, rules } = JSON.parse(readFileSync(file, "utf8")) as { readonly result: Result; readonly rules: unknown }
				if (rules !== null) rulesById.set(id, rules)
				return result
			}
			const result = await transform.call(this, code, id)
			if (result === null) return result
			// written whole, then moved into place, as other builds read the folder at the same time
			const partial = `${file}.${process.pid}`
			writeFileSync(partial, JSON.stringify({ result, rules: rulesById.get(id) ?? null }))
			renameSync(partial, file)
			return result
		},
	} as Plugin
}

// What a page loads before it draws: the entry chunk and every chunk it imports statically, not the
// ones it loads later through import(). scripts/quality.ts weighs these for the first-load budget.
const firstLoad: Plugin = {
	name: "first-load",
	generateBundle(_, bundle) {
		const seen = new Set<string>()
		const visit = (name: string) => {
			const chunk = bundle[name]
			// the shared packages stay external, as in the totals
			if (seen.has(name) || chunk?.type !== "chunk") return
			seen.add(name)
			for (const next of chunk.imports) visit(next)
		}
		for (const [name, output] of Object.entries(bundle)) if (output.type === "chunk" && output.isEntry) visit(name)
		this.emitFile({ type: "asset", fileName: "first-load.json", source: JSON.stringify([...seen]) })
	},
}

export default defineConfig({
	logLevel: "error",
	plugins: [compileOnce(stylex.vite({ devMode: "full", useCSSLayers: true, lightningcssOptions: { targets: {} } })), firstLoad],
	build: {
		outDir,
		emptyOutDir: true,
		minify: true,
		cssMinify: true,
		lib: { entry, formats: ["es"], fileName: "piece", cssFileName: "piece" },
		rolldownOptions: {
			external: (id) => /^(effect|@effect\/[^/]+|@stylexjs\/stylex)(\/|$)/u.test(id),
			// an app build minifies fully; a library build would keep whitespace and names
			output: { minify: true },
		},
	},
})
