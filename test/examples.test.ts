import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { posix } from "node:path"
import { describe, expect, it } from "vitest"
import { catalog } from "../scripts/catalog.ts"
import { exampleMetaOf } from "../www/examples.plugin.ts"

// The docs find examples by folder (www/src/examples/<slug>/), so a misnamed folder or file would
// quietly not show. These checks keep every folder in that shape.

const root = "www/src/examples"
const slugs = new Set(Object.values(catalog).flatMap((entries) => Object.keys(entries)))
const folders = readdirSync(root).filter((name) => statSync(posix.join(root, name)).isDirectory())
const files = (folder: string) => readdirSync(posix.join(root, folder)).filter((name) => name.endsWith(".ts"))

describe("example folders", () => {
	it("are named after catalog items, or start with _ for shared data", () => {
		for (const folder of folders) {
			if (folder.startsWith("_")) continue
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

	it("keep shared data free of examples", () => {
		for (const folder of folders.filter((name) => name.startsWith("_"))) {
			for (const file of files(folder)) {
				const path = posix.join(root, folder, file)
				expect(exampleMetaOf(readFileSync(path, "utf8"), path).example, `${path} is shared data, not an example`).toBeNull()
			}
		}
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
