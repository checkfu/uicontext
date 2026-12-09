import { type Block, toMarkdown } from "../../../Blocks.ts"
import { toCsv } from "../../../domain/Csv.ts"
import type { Property, Value } from "../../../domain/Record.ts"
import { optionOf, valueKind } from "../../../domain/RecordQuery.ts"
import { safeFileName, type ZipEntry } from "../../../domain/Zip.ts"
import { type Collection, fieldsOf, nameOf, type Page, schemaOf } from "./Doc.ts"

// A page and the pages under it as files: each page a Markdown file, the pages under it in a folder
// named as it is, and each database on a page a CSV beside them, linked from where it sat.

/** A cell as a spreadsheet reads it: choices by name, people by name, yes or no, dates as written. */
export const cellText = (property: Property, value: Value | undefined): string | number => {
	if (value === undefined || value === null) return ""
	const kind = valueKind(property)
	if (Array.isArray(value)) return value.map((v) => (kind === "person" ? nameOf(v) : optionOf(property, v)?.label ?? v)).join(", ")
	if (typeof value === "boolean") return value ? "Yes" : "No"
	if (typeof value === "string" && kind === "person") return nameOf(value)
	if (typeof value === "string" && kind === "select") return optionOf(property, value)?.label ?? value
	return typeof value === "number" ? value : String(value)
}

/** A database as CSV: its title column, then every field, a row per record. */
export const databaseCsv = (collection: Collection): string => {
	const fields = fieldsOf(collection)
	return toCsv(
		[schemaOf(collection).title, ...fields.map((f) => f.label)],
		collection.items.map((item) => [item.title, ...fields.map((f) => cellText(f, item.values[f.key]))]),
	)
}

/** `name`, or `name 2`, `name 3`… when a sibling already took it. */
const unique = (taken: Set<string>, name: string) => {
	let out = name
	for (let n = 2; taken.has(out.toLowerCase()); n++) out = `${name} ${n}`
	taken.add(out.toLowerCase())
	return out
}

const linkPath = (path: string) => path.split("/").map(encodeURIComponent).join("/")

/**
 * Page `root` and every page under it as files. A database block becomes a link to its CSV, in the
 * folder of the page it's on. Nothing when the page isn't there.
 */
export const exportFiles = (pages: ReadonlyArray<Page>, collections: Readonly<Record<string, Collection>>, root: string): ReadonlyArray<ZipEntry> => {
	const out: Array<ZipEntry> = []
	const childrenOf = (id: string) => pages.filter((p) => p.parent === id)
	const write = (page: Page, folder: string, taken: Set<string>) => {
		const name = unique(taken, safeFileName(page.title))
		const own = `${folder}${name}`
		const inside = new Set<string>()
		const blocks = page.blocks.map((block): Block => {
			if (block.type !== "database" || block.embed === undefined) return block
			const found = collections[block.embed.id]
			const collection = found?.source === undefined ? found : (collections[found.source.id] ?? found)
			if (collection === undefined) return block
			const file = `${unique(inside, safeFileName(block.embed.title || collection.title, "Database"))}.csv`
			out.push({ path: `${own}/${file}`, data: databaseCsv({ ...collection, title: block.embed.title || collection.title }) })
			return { id: block.id, type: "paragraph", content: [{ text: block.embed.title || collection.title, href: linkPath(`${name}/${file}`) }] }
		})
		const heading = `# ${page.icon === undefined ? "" : `${page.icon} `}${page.title || "Untitled"}`
		out.push({ path: `${own}.md`, data: `${heading}\n\n${toMarkdown(blocks)}\n` })
		for (const child of childrenOf(page.id)) write(child, `${own}/`, inside)
	}
	const page = pages.find((p) => p.id === root)
	if (page !== undefined) write(page, "", new Set())
	return out
}

/** A database as a Markdown table: its title column, then every field, a row per record. */
const databaseTable = (id: string, collection: Collection): Block => {
	const fields = fieldsOf(collection)
	const cell = (text: string | number) => (text === "" ? [] : [{ text: String(text) }])
	return {
		id,
		type: "table",
		content: [],
		table: {
			header: true,
			rows: [
				[schemaOf(collection).title, ...fields.map((f) => f.label)].map(cell),
				...collection.items.map((item) => [item.title, ...fields.map((f) => cellText(f, item.values[f.key]))].map(cell)),
			],
		},
	}
}

/**
 * Page `root` as one Markdown text, to share from a phone: its title, its body, and each database on
 * it as a table under the database's name. Null when the page isn't there.
 */
export const markdownOfPage = (pages: ReadonlyArray<Page>, collections: Readonly<Record<string, Collection>>, root: string): string | null => {
	const page = pages.find((p) => p.id === root)
	if (page === undefined) return null
	const blocks = page.blocks.flatMap((block): ReadonlyArray<Block> => {
		if (block.type !== "database" || block.embed === undefined) return [block]
		const found = collections[block.embed.id]
		const collection = found?.source === undefined ? found : (collections[found.source.id] ?? found)
		if (collection === undefined) return []
		return [{ id: `${block.id}:title`, type: "heading3", content: [{ text: block.embed.title || collection.title }] }, databaseTable(block.id, collection)]
	})
	return `# ${page.icon === undefined ? "" : `${page.icon} `}${page.title || "Untitled"}\n\n${toMarkdown(blocks)}\n`
}
