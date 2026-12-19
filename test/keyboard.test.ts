import { readdirSync, readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { pieceOf, pieceSlugs } from "../www/src/pieces/all.ts"
import { catalog } from "../scripts/catalog.ts"
import { buildItems, installed, type RegistryItem } from "../scripts/registry-items.ts"

const keyboardOf = (slug: string) => pieceOf(slug)?.keyboard ?? []
const keyboardSlugs = pieceSlugs.filter((slug) => keyboardOf(slug).length > 0)

// A Keyboard table is only worth having if it's true. Each key it names must be one the component's
// own source handles, or the kit component it builds on documents: a renamed or dropped key fails
// here before a docs page can claim it.

const registry: { readonly items: ReadonlyArray<RegistryItem> } = { items: buildItems() }

const kitDir = new URL("../node_modules/effect/src/ui/kit/", import.meta.url)
const kitFiles = readdirSync(kitDir).filter((f) => f.endsWith(".ts")).map((f) => readFileSync(new URL(f, kitDir), "utf8"))
/** The kit file that exports `name`: ToastProvider lives in Toast.ts. */
const kitSource = (name: string) => kitFiles.find((text) => text.includes(`export const ${name} =`)) ?? ""

/** The source a page's component installs, with the kit components it imports. */
const sourceOf = (slug: string) => {
	// the item and the items it installs with it: a date picker's calendar comes with its own item
	const brought = installed(registry.items, slug)
	// a page added since registry.json was last written: its catalog entry names the same files
	const listed = Object.values(catalog).flatMap((entries) => (entries[slug]?.slice(2) ?? []).map((path) => ({ path })))
	const files = (brought.length > 0 ? brought.flatMap((i) => i.files) : listed).filter((f) => f.path.endsWith(".ts")).map((f) => readFileSync(new URL(`../${f.path}`, import.meta.url), "utf8"))
	const kit = files.flatMap((text) => [...text.matchAll(/import \{([^}]+)\} from "effect\/ui\/kit"/gu)].flatMap((m) => m[1]!.split(",").map((n) => n.replace(/^type /u, "").split(" as ")[0]!.trim())))
	return [...files, ...new Set(kit)].map((part) => (part.includes("\n") ? part : kitSource(part))).join("\n")
}

const named: Readonly<Record<string, ReadonlyArray<string>>> = {
	// the kit's docs say "Left" and "Down" in prose, beside the key names in its handlers
	arrowleft: ["ArrowLeft", "Left"], arrowright: ["ArrowRight", "Right"], arrowup: ["ArrowUp", "Up"], arrowdown: ["ArrowDown", "Down"],
	enter: ["Enter"], escape: ["Escape"], space: ['" "', "Space"], tab: ["Tab"], home: ["Home"], end: ["End"],
	pageup: ["PageUp"], pagedown: ["PageDown"], backspace: ["Backspace"], delete: ["Delete"], f2: ["F2"], f6: ["F6"], f10: ["F10"],
}
const modifiers = new Set(["mod", "shift", "alt"])
const placeholders = new Set(["letters", "digits"])

describe("Keyboard tables", () => {
	it.each(keyboardSlugs)("names only keys %s handles", (slug) => {
		const source = sourceOf(slug)
		expect(source.length, `no source for ${slug}`).toBeGreaterThan(0)
		const missing: Array<string> = []
		// a key the browser handles itself (Tab in a modal, Enter on a button) has nothing to find
		for (const row of keyboardOf(slug).filter((r) => r.native !== true)) {
			for (const combo of row.keys) {
				for (const part of combo.toLowerCase().split("+").filter((p) => p !== "" && !modifiers.has(p) && !placeholders.has(p))) {
					const spellings = named[part] ?? [`"${part}"`, `'${part}'`, `${part}:`, `+${part}`]
					if (!spellings.some((s) => source.includes(s))) missing.push(`${combo} (${row.does})`)
				}
			}
		}
		expect(missing).toEqual([])
	})

	it("cover every piece that takes keys", () => {
		// pieces whose own source handles keydown but whose page has no table, each with why
		const noTable: Readonly<Record<string, string>> = {
			"theme-spec": "its keys belong to the sample screens it renders, not to the theme spec",
			computer: "a key on the screen goes to the remote machine; the piece only counts it as use",
			"conversation-viewport": "it answers no key of its own: its keydown only keeps a typed letter from running a page key",
		}
		const own = (slug: string) => Object.values(catalog).flatMap((entries) => entries[slug]?.slice(2) ?? []).filter((path) => path.endsWith(".ts"))
		const slugs = Object.values(catalog).flatMap((entries) => Object.keys(entries))
		const missing = slugs.filter((slug) =>
			keyboardOf(slug).length === 0 && !Object.hasOwn(noTable, slug)
			&& own(slug).some((path) => /\.on\(\s*"keydown"/u.test(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"))))
		expect(missing).toEqual([])
		for (const slug of Object.keys(noTable)) expect(keyboardOf(slug), slug).toEqual([])
	})

	it("share the record views' legend", () => {
		const does = (slug: string) => keyboardOf(slug).map((row) => row.does)
		expect(does("record-list")).toContain("Next record")
		expect(does("data-grid")).toContain("Fill down from the range's top row, or from the row above")
		// the read-only Table takes no keys of its own; the Data Grid does
		expect(keyboardOf("table")).toEqual([])
	})
})
