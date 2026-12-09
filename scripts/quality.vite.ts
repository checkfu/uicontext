import stylex from "@stylexjs/unplugin"
import { defineConfig, type Plugin } from "vite"

// Builds one piece the way an app built from App Setup does: StyleX's compiler, lightningcss and
// Vite's minifier. scripts/quality.ts writes the entry, runs this once per piece and weighs the output.
// The packages every piece shares (effect, Effect UI, StyleX's runtime) stay out of the count.
const entry = process.env["QUALITY_ENTRY"]
const outDir = process.env["QUALITY_OUT"]
if (entry === undefined || outDir === undefined) throw new Error("Run this through scripts/quality.ts.")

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
	plugins: [stylex.vite({ devMode: "full", useCSSLayers: true, lightningcssOptions: { targets: {} } }), firstLoad],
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
