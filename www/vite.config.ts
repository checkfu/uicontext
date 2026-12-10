import { spawn } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import { readdir, rename } from "node:fs/promises"
import { join, resolve } from "node:path"
import { plugin as prerender } from "effect/ui/html/HtmlServerVite"
import stylex from "@stylexjs/unplugin"
import { defineConfig, type Plugin } from "vite"
import { exampleMeta } from "./examples.plugin.ts"
import { nativePreview } from "./native.plugin.ts"
import { previewPreloads } from "./previewPreloads.plugin.ts"
import { templatePieces } from "./templates.plugin.ts"
import { redirectsFile, robotsTxt, sitemapXml } from "./src/pages.ts"
import { earlyInputScript } from "../src/EditorEarly.ts"

/** Emits robots.txt, sitemap.xml and the host's rewrites (_redirects) next to the client build. */
const crawlerFiles = (): Plugin => ({
	name: "uicontext-crawler-files",
	applyToEnvironment: (environment) => environment.name === "client",
	generateBundle() {
		this.emitFile({ type: "asset", fileName: "robots.txt", source: robotsTxt() })
		this.emitFile({ type: "asset", fileName: "sitemap.xml", source: sitemapXml() })
		this.emitFile({ type: "asset", fileName: "_redirects", source: redirectsFile() })
	},
})

/**
 * The prerender writes each path to `<path>.html`, so a Markdown twin lands at `button.md.html` and
 * `/llms.txt` at `llms.txt.html` (entry.server.ts serves them). Once it's done, this drops the `.html`.
 */
const textFiles = (): Plugin => ({
	name: "uicontext-text-files",
	buildApp: {
		order: "post",
		async handler(builder) {
			const { root, build } = builder.environments["client"]!.config
			const outDir = resolve(root, build.outDir)
			const files = await readdir(outDir, { recursive: true })
			await Promise.all(files.filter((file) => /\.(md|txt)\.html$/u.test(file)).map((file) =>
				rename(join(outDir, file), join(outDir, file.slice(0, -".html".length)))))
		},
	},
})

/** Rewrites the API reference when a component's source changes, so the docs follow the code. */
const apiReference = (): Plugin => ({
	name: "uicontext-api-reference",
	apply: "serve",
	configureServer(server) {
		let timer: ReturnType<typeof setTimeout> | undefined
		const regenerate = (file: string) => {
			if (!/\/(src|scripts)\/.*\.ts$/u.test(file) || file.includes("/generated/")) return
			clearTimeout(timer)
			timer = setTimeout(() => { spawn("bun", ["scripts/api-reference.ts"], { cwd: new URL("..", import.meta.url).pathname, stdio: "ignore" }) }, 300)
		}
		server.watcher.on("change", regenerate)
		server.watcher.on("add", regenerate)
	},
})

/**
 * StyleX compiles a module the same way for the client build and the server build that follows it, so
 * the server build takes the client's output for the same file and code instead of compiling it again.
 * The rules stay in StyleX's shared store from the first pass, where the CSS is collected. Vite loads
 * this file again for the server build, so the compiled modules are kept on the global.
 */
const compiled: Map<string, unknown> = ((globalThis as { __uicontextStylex?: Map<string, unknown> }).__uicontextStylex ??= new Map())
const compileOnce = (plugin: Plugin): Plugin => {
	const transform = plugin.transform as (this: unknown, code: string, id: string) => unknown
	return {
		...plugin,
		transform(this: { readonly environment?: { readonly config: { readonly command: string } } }, code: string, id: string) {
			// the dev server compiles a file again on every edit, and its rules must follow
			if (this.environment?.config.command !== "build") return transform.call(this, code, id)
			const key = `${id}\0${code}`
			const found = compiled.get(key)
			if (found !== undefined) return found
			const result = transform.call(this, code, id)
			compiled.set(key, result)
			return result
		},
	} as Plugin
}

/** CI's site build must carry CI's measurements of every piece: none or a few would publish too little. */
const requireQuality = (): Plugin => ({
	name: "uicontext-require-quality",
	apply: "build",
	buildStart() {
		if (process.env["QUALITY_REQUIRED"] === undefined) return
		const file = new URL("./src/generated/quality.json", import.meta.url)
		if (!existsSync(file) || JSON.parse(readFileSync(file, "utf8")).complete !== true) {
			throw new Error("www/src/generated/quality.json is missing or partial. Run bun run quality first.")
		}
	},
})

export default defineConfig({
	plugins: [
		compileOnce(stylex.vite({
			devMode: "full",
			useCSSLayers: true,
			// Preserve light-dark() in tokens so they resolve in the element's color scheme.
			lightningcssOptions: { targets: {} },
		})),
		// typing in a prerendered editor before the page's code runs is kept for the editor
		{ name: "editor-early-input", transformIndexHtml: () => [{ tag: "script", children: earlyInputScript, injectTo: "head" }] } satisfies Plugin,
		prerender({ entry: "/src/entry.server.ts" }),
		crawlerFiles(),
		textFiles(),
		previewPreloads(),
		exampleMeta(), templatePieces(), nativePreview(),
		apiReference(),
		requireQuality(),
	],
	// Scan every page and example up front. Otherwise the dev server finds a preview's dependencies
	// only when it first opens, re-bundles them, and the previews loading at that moment fail. The
	// native views load only with the live phone (src/phone/live.ts), which reaches them itself.
	optimizeDeps: { entries: ["index.html", "src/**/*.ts", "../src/**/*.ts", "!../src/native/**", "!../src/templates/*/native/**", "!../src/templates/shared/native/**"] },
	build: {
		rolldownOptions: {
			output: {
				// an example's chunk names its item and file: example-button-sizes-<hash>.js
				chunkFileNames: (chunk) => {
					const example = /\/examples\/([\w-]+)\/([\w-]+)\.ts(\?raw)?$/u.exec(chunk.facadeModuleId ?? "")
					return example === null
						? "assets/[name]-[hash].js"
						: `assets/${example[3] === undefined ? "example" : "source"}-${example[1]}-${example[2]}-[hash].js`
				},
			},
		},
	},
})
