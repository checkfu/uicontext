import { describe, expect, it } from "vitest"
import { buildItems, installed, itemAddress, missingImports } from "../scripts/registry-items.ts"

// Installing one item brings everything its files and its docs examples import: its own files, the
// items it depends on, and the items an example names in `uses`.
const items = buildItems()
const byName = new Map(items.map((item) => [item.name, item]))

describe("registry dependencies", () => {
	it("leave nothing an item's code or examples import uninstalled", () => {
		expect(missingImports(items)).toEqual([])
	}, 60_000)

	it("install each file with one item, and share the rest through dependencies", () => {
		const dialog = byName.get("dialog")!
		expect(dialog.registryDependencies).toContain(itemAddress("button"))
		expect(dialog.files.map((file) => file.path)).not.toContain("src/Button.ts")
		expect(installed(items, "dialog").flatMap((item) => item.files.map((file) => file.path))).toContain("src/Button.ts")
	})

	it("name only real items, in the address the CLI installs", () => {
		const names = new Set(items.map((item) => item.name))
		for (const item of items) {
			for (const dependency of item.registryDependencies ?? []) {
				expect(dependency.startsWith(itemAddress(""))).toBe(true)
				expect(names.has(dependency.slice(itemAddress("").length))).toBe(true)
			}
		}
	})

	it("follow dependency cycles to the end", () => {
		for (const item of items) expect(installed(items, item.name)[0]).toBe(item)
	})

	it("give a phone item no browser styles, even through what it depends on", () => {
		const web = (path: string) => /(^|\/)Sx\.ts$/u.test(path) || (path.endsWith(".stylex.ts") && !path.startsWith("src/native/"))
		const carrying = items
			.filter((item) => item.name.endsWith("-native"))
			.flatMap((item) => installed(items, item.name).flatMap((one) => one.files.filter((file) => web(file.path)).map((file) => `${item.name}: ${file.path}`)))
		expect(carrying).toEqual([])
	})

	it("keep the whole kit in one install", () => {
		expect(byName.get("all")!.registryDependencies).toBeUndefined()
	})
})
