import { describe, expect, it } from "vitest"
import { chunkGraph, withPreloads } from "../www/previewPreloads.plugin.ts"

describe("a template's page lists its chunks in its HTML", () => {
	const chunk = (fileName: string, imports: ReadonlyArray<string> = []) => ({ fileName, imports })
	const files = [chunk("assets/App-1.js", ["assets/Page-2.js", "assets/kit-3.js"]), chunk("assets/Page-2.js", ["assets/kit-3.js"]), chunk("assets/kit-3.js", ["assets/App-1.js"])]
	const byFile = new Map(files.map((f) => [f.fileName, f]))

	it("follows static imports once each, cycles included", () => {
		expect(chunkGraph(new Map([["/src/App.ts", files[0]!]]), byFile, "/src/App.ts")).toEqual(["assets/App-1.js", "assets/Page-2.js", "assets/kit-3.js"])
		expect(chunkGraph(new Map(), byFile, "/src/App.ts")).toEqual([])
	})

	it("adds a modulepreload for each chunk the page doesn't load yet, before </head>", () => {
		const html = `<head><link rel="modulepreload" crossorigin href="/assets/kit-3.js"></head><body></body>`
		const out = withPreloads(html, ["assets/App-1.js", "assets/kit-3.js"])
		expect(out.match(/modulepreload/gu)).toHaveLength(2)
		expect(out).toContain(`<link rel="modulepreload" crossorigin href="/assets/App-1.js"></head>`)
		expect(withPreloads(html, ["assets/kit-3.js"])).toBe(html)
	})
})
