import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { posix } from "node:path"
import { describe, expect, it } from "vitest"
import { catalog, whenInstead } from "../scripts/catalog.ts"
import { nativeOnly } from "../scripts/hosts.ts"
import { itemGuides } from "../www/src/pages.ts"
import { splitUsage } from "../www/src/exampleText.ts"
import { exampleMeta, exampleMetaOf } from "../www/examples.plugin.ts"

// The docs find examples by folder (www/src/examples/<slug>/), so a misnamed folder or file would
// quietly not show. These checks keep every folder in that shape.

const root = "www/src/examples"
const slugs = new Set(Object.values(catalog).flatMap((entries) => Object.keys(entries)))
// a native-only piece with a page of its own may show how to wire it, in a usage.ts alone
const nativePages = new Set(Object.entries(nativeOnly).filter(([, piece]) => piece.page !== undefined).map(([slug]) => slug))
const folders = readdirSync(root).filter((name) => statSync(posix.join(root, name)).isDirectory())
const files = (folder: string) => readdirSync(posix.join(root, folder)).filter((name) => name.endsWith(".ts"))

describe("example folders", () => {
	it("are named after catalog items, or start with _ for shared data", () => {
		for (const folder of folders) {
			if (folder.startsWith("_")) continue
			if (nativePages.has(folder)) {
				expect(files(folder), `examples/${folder} holds only usage.ts`).toEqual(["usage.ts"])
				continue
			}
			expect(slugs.has(folder), `examples/${folder} is not a catalog slug`).toBe(true)
		}
	})

	it("hold usage.ts, examples with a title, and data the examples import", () => {
		for (const folder of folders.filter((name) => !name.startsWith("_"))) {
			const metas = files(folder).map((file) => {
				const path = posix.join(root, folder, file)
				return { file, path, meta: exampleMetaOf(readFileSync(path, "utf8"), path) }
			})
			const imported = new Set(metas.flatMap(({ meta }) => meta.imports.map((specifier) => posix.basename(specifier))))
			for (const { file, path, meta } of metas) {
				expect(/^[a-z0-9]+(?:-[a-z0-9]+)*(?:\.still)?\.ts$/u.test(file), `${path}: name files in kebab-case`).toBe(true)
				for (const specifier of meta.imports) {
					expect(existsSync(posix.join(root, folder, specifier)), `${path} imports ${specifier}, which doesn't exist`).toBe(true)
				}
				if (file.endsWith(".still.ts")) {
					expect(existsSync(path.replace(/\.still\.ts$/u, ".ts")), `${path} has no example beside it`).toBe(true)
				} else if (file === "usage.ts") {
					expect(meta.example, `${path}: usage.ts has no example metadata`).toBeNull()
				} else if (meta.example === null) {
					expect(imported.has(file), `${path} has no \`example\` export and no example imports it`).toBe(true)
				}
			}
		}
	})

	it("give every item with a page of its own something to show at the top", () => {
		for (const slug of slugs) {
			if (itemGuides[slug] !== undefined) continue
			const shown = folders.includes(slug) ? files(slug).filter((file) => file !== "worst-case.ts" && !file.endsWith(".still.ts") && exampleMetaOf(readFileSync(posix.join(root, slug, file), "utf8"), file).example !== null) : []
			expect(shown.length, `examples/${slug} needs a demo.ts`).toBeGreaterThan(0)
		}
	})

	it("keep shared data free of examples", () => {
		for (const folder of folders.filter((name) => name.startsWith("_"))) {
			for (const file of files(folder)) {
				const path = posix.join(root, folder, file)
				expect(exampleMetaOf(readFileSync(path, "utf8"), path).example, `${path} is shared data, not an example`).toBeNull()
			}
		}
	})

	it("ship their metadata as one module, so a page asks the development server for one file, not one per example", () => {
		const plugin = exampleMeta()
		const id = (plugin.resolveId as (source: string) => string | null)("virtual:uicontext/example-metas")
		expect(id).not.toBeNull()
		const code = (plugin.load as (this: { addWatchFile: (file: string) => void }, id: string) => string | null).call({ addWatchFile: () => undefined }, id!)
		const metas = JSON.parse(code!.replace(/^export default /u, "")) as Record<string, unknown>
		const expected = folders.flatMap((folder) => files(folder).filter((file) => !file.endsWith(".still.ts")).map((file) => `./${folder}/${file}`)).sort()
		expect(Object.keys(metas).sort()).toEqual(expected)
		expect(metas["./button/demo.ts"]).toEqual(exampleMetaOf(readFileSync(posix.join(root, "button/demo.ts"), "utf8"), "button/demo.ts"))
	})

	it("reads example metadata without running the file", () => {
		const meta = exampleMetaOf(
			'import { issues } from "../_shared/issues.ts"\nimport { rows } from "./rows.ts"\nexport const example = { title: "Sizes", description: `Small and large`, order: 2, stage: "fill" } as const\n',
			"sizes.ts",
		)
		expect(meta).toEqual({ example: { title: "Sizes", description: "Small and large", order: 2, stage: "fill" }, imports: ["../_shared/issues.ts", "./rows.ts"] })
		expect(() => exampleMetaOf('export const example = { title: "A", color: "red" }', "a.ts")).toThrow(/doesn't take color/u)
		expect(() => exampleMetaOf("export const example = { order: 1 }", "a.ts")).toThrow(/title/u)
	})
})

describe("the catalog", () => {
	it("keeps about a dozen groups", () => {
		expect(Object.keys(catalog).length).toBeLessThanOrEqual(13)
	})

	it("names, for every piece, the piece to use instead and when", () => {
		// an item documented by a guide has no page to put the line on, nor is it one to point at
		for (const slug of [...slugs].filter((slug) => !Object.hasOwn(itemGuides, slug))) {
			const entry = whenInstead[slug]
			expect(entry, `${slug} has no whenInstead`).toBeDefined()
			expect(slugs.has(entry![0]) && !Object.hasOwn(itemGuides, entry![0]), `${slug} points at ${entry![0]}`).toBe(true)
		}
	})

	it("keeps each usage short: the snippet under its imports fits in 30 lines", () => {
		for (const folder of folders.filter((name) => existsSync(posix.join(root, name, "usage.ts")))) {
			const { snippet } = splitUsage(readFileSync(posix.join(root, folder, "usage.ts"), "utf8"))
			expect(snippet.split("\n").length, `examples/${folder}/usage.ts`).toBeLessThanOrEqual(30)
		}
	})
})
