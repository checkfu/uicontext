import { readdir, readFile, writeFile } from "node:fs/promises"
import { join, resolve } from "node:path"
import type { Plugin } from "vite"
import { starters } from "../scripts/starters.ts"

/** A built chunk's file and the chunks it imports statically. */
interface Chunk {
	readonly fileName: string
	readonly imports: ReadonlyArray<string>
}

/** `entry`'s chunk and every chunk it imports statically, by file name. */
export const chunkGraph = (chunks: ReadonlyMap<string, Chunk>, byFile: ReadonlyMap<string, Chunk>, entry: string): ReadonlyArray<string> => {
	const start = chunks.get(entry)
	if (start === undefined) return []
	const seen = new Set<string>()
	const visit = (chunk: Chunk) => {
		if (seen.has(chunk.fileName)) return
		seen.add(chunk.fileName)
		for (const file of chunk.imports) {
			const next = byFile.get(file)
			if (next !== undefined) visit(next)
		}
	}
	visit(start)
	return [...seen]
}

/** `html` with a modulepreload for each of `files` it doesn't already load, before `</head>`. */
export const withPreloads = (html: string, files: ReadonlyArray<string>): string => {
	const links = files.filter((file) => !html.includes(`/${file}"`)).map((file) => `<link rel="modulepreload" crossorigin href="/${file}">`)
	return links.length === 0 ? html : html.replace("</head>", `${links.join("")}</head>`)
}

/**
 * A template's page (`/blocks/email`, its full preview and its fixtures) loads the site's code, then
 * the page's module, then the template's App.ts: three round trips, one after the other, each
 * starting its own wave of chunks. This lists the last two in the page's HTML, so the browser
 * fetches all of it at once.
 */
export const previewPreloads = (): Plugin => {
	// the prerender builds the client with the config loaded again, so a fresh copy of this plugin
	// sees the bundle; the build's own copy writes the pages, so they share what it saw
	const seen = globalThis as { __previewChunks?: { readonly chunks: Map<string, Chunk>; readonly byFile: Map<string, Chunk> } }
	const { chunks, byFile } = (seen.__previewChunks ??= { chunks: new Map(), byFile: new Map() })
	return {
		name: "uicontext-preview-preloads",
		generateBundle(_, bundle) {
			if (this.environment.name !== "client") return
			for (const output of Object.values(bundle)) {
				if (output.type !== "chunk") continue
				const chunk = { fileName: output.fileName, imports: output.imports }
				byFile.set(output.fileName, chunk)
				if (output.facadeModuleId !== null) chunks.set(output.facadeModuleId, chunk)
			}
		},
		buildApp: {
			order: "post",
			async handler(builder) {
				const { root, build } = builder.environments["client"]!.config
				const outDir = resolve(root, build.outDir)
				const site = resolve(root, "src/Starters.ts")
				const shared = chunkGraph(chunks, byFile, site)
				const blocks = join(outDir, "blocks")
				const files = await readdir(blocks, { recursive: true })
				await Promise.all(Object.entries(starters).map(async ([slug, { dir }]) => {
					const app = chunkGraph(chunks, byFile, resolve(root, "..", `src/templates/${dir}/App.ts`))
					if (app.length === 0) return
					const pages = files.filter((file) => file === `${slug}.html` || file === `${slug}/preview.html` || (file.startsWith(`${slug}/preview/`) && file.endsWith(".html")))
					await Promise.all(pages.map(async (page) => {
						const path = join(blocks, page)
						await writeFile(path, withPreloads(await readFile(path, "utf8"), [...shared, ...app]))
					}))
				}))
			},
		},
	}
}
