import type { Item, Property, Value } from "./Record.ts"

// Comma-separated files, read: `parseCsv` splits one into its header and rows (commas, semicolons
// or tabs, quoted or not, from any spreadsheet), and `csvTable` turns it into a database's fields
// and records, guessing each column's kind from its values. And written: `toCsv`. No host.

export interface ParsedCsv {
	readonly headers: ReadonlyArray<string>
	readonly rows: ReadonlyArray<ReadonlyArray<string>>
}

/** The separator a file uses: whichever of , ; tab | appears most in its first line, outside quotes. */
export const detectDelimiter = (text: string): string => {
	const firstLine: Array<string> = []
	let quoted = false
	for (const char of text) {
		if (char === "\"") quoted = !quoted
		else if (!quoted && (char === "\n" || char === "\r")) break
		else if (!quoted) firstLine.push(char)
	}
	const counts = [",", ";", "\t", "|"].map((d) => [d, firstLine.filter((c) => c === d).length] as const)
	const best = counts.reduce((a, b) => (b[1] > a[1] ? b : a))
	return best[1] === 0 ? "," : best[0]
}

/** A CSV's header and rows: quotes, doubled quotes, line breaks inside quotes and a leading BOM all handled. */
export const parseCsv = (input: string, delimiter = detectDelimiter(input)): ParsedCsv => {
	const text = input.startsWith("﻿") ? input.slice(1) : input
	const records: Array<Array<string>> = []
	let record: Array<string> = []
	let cell = ""
	let quoted = false
	for (let i = 0; i < text.length; i++) {
		const char = text[i]!
		if (quoted) {
			if (char === "\"" && text[i + 1] === "\"") {
				cell += "\""
				i++
			} else if (char === "\"") quoted = false
			else cell += char
		} else if (char === "\"" && cell === "") quoted = true
		else if (char === delimiter) {
			record.push(cell)
			cell = ""
		} else if (char === "\n" || char === "\r") {
			if (char === "\r" && text[i + 1] === "\n") i++
			record.push(cell)
			records.push(record)
			record = []
			cell = ""
		} else cell += char
	}
	if (cell !== "" || record.length > 0) {
		record.push(cell)
		records.push(record)
	}
	const filled = records.filter((r) => r.some((c) => c.trim() !== ""))
	const [head = [], ...rows] = filled
	return { headers: head.map((h, i) => h.trim() === "" ? `Column ${i + 1}` : h.trim()), rows }
}

const NUMBER = /^-?\d+(?:[.,]\d+)?$/u
const DAY = /^\d{4}-\d{2}-\d{2}$/u
const CHECK = /^(?:true|false|yes|no|x|)$/iu

/** The kind a column's values read as: number, date (ISO days), checkbox, a few choices, or text. */
const kindOf = (values: ReadonlyArray<string>): Property["kind"] => {
	const filled = values.map((v) => v.trim()).filter((v) => v !== "")
	if (filled.length === 0) return "text"
	if (filled.every((v) => NUMBER.test(v))) return "number"
	if (filled.every((v) => DAY.test(v))) return "date"
	if (values.every((v) => CHECK.test(v.trim())) && filled.some((v) => /^(?:true|yes|x)$/iu.test(v))) return "checkbox"
	const distinct = new Set(filled)
	return filled.length >= 4 && distinct.size <= Math.min(8, filled.length / 2) ? "select" : "text"
}

const valueOf = (kind: Property["kind"], raw: string): Value => {
	const v = raw.trim()
	if (v === "") return kind === "checkbox" ? false : null
	if (kind === "number") return Number(v.replace(",", "."))
	if (kind === "checkbox") return /^(?:true|yes|x)$/iu.test(v)
	return v
}

/** A database from a CSV: its first column is the records' titles, the rest are fields of guessed kinds. */
export const csvTable = (csv: ParsedCsv, idOf: (row: number) => string): { readonly title: string; readonly fields: ReadonlyArray<Property>; readonly items: ReadonlyArray<Item> } => {
	const [title = "Name", ...rest] = csv.headers
	const keys = rest.map((label, i) => `${label.toLowerCase().replaceAll(/[^a-z0-9]+/gu, "-").replaceAll(/^-|-$/gu, "") || "field"}-${i + 1}`)
	const fields = rest.map((label, i): Property => {
		const column = csv.rows.map((r) => r[i + 1] ?? "")
		const kind = kindOf(column)
		const choices = kind === "select" ? [...new Set(column.map((v) => v.trim()).filter((v) => v !== ""))] : []
		return { key: keys[i]!, label, kind, ...(kind === "select" ? { options: choices.map((c) => ({ value: c, label: c })) } : {}) }
	})
	const items = csv.rows.map((row, n): Item => ({
		id: idOf(n),
		title: (row[0] ?? "").trim(),
		values: Object.fromEntries(fields.map((f, i) => [f.key, valueOf(f.kind, row[i + 1] ?? "")])),
	}))
	return { title, fields, items }
}

/** What a CSV brings into a database that already has its fields. */
export interface CsvRecords {
	/** a record per row with a title, its cells in the fields their columns name */
	readonly records: ReadonlyArray<{ readonly title: string; readonly values: Readonly<Record<string, Value>> }>
	/** the columns no field matched, left out */
	readonly ignored: ReadonlyArray<string>
	/** rows with no title, left out */
	readonly untitled: number
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** A choice by its label or value; a cell no choice matches is left empty. */
const choiceOf = (property: Property, raw: string) => property.options?.find((o) => same(o.label, raw) || same(o.value, raw))?.value

const cellOf = (property: Property, raw: string): Value => {
	const v = raw.trim()
	if (property.kind === "select") return v === "" ? null : (choiceOf(property, v) ?? null)
	if (property.kind === "multiSelect" || property.kind === "person") {
		const picked = v.split(/[,;]/u).map((x) => x.trim()).filter((x) => x !== "").flatMap((x) => choiceOf(property, x) ?? [])
		return property.kind === "person" && picked.length <= 1 ? (picked[0] ?? null) : picked
	}
	const value = valueOf(property.kind, v)
	return typeof value === "number" && !Number.isFinite(value) ? null : value
}

/**
 * The rows of a CSV as records of a database with these fields: the column named as its title column
 * (`title`) holds titles, the first column when none is; every other column fills the field of the
 * same name, as that field reads it. Choices match by name; ones the field doesn't have stay empty.
 */
export const csvRecords = (csv: ParsedCsv, title: string, fields: ReadonlyArray<Property>): CsvRecords => {
	const titleAt = Math.max(0, csv.headers.findIndex((h) => same(h, title)))
	const columns = csv.headers.map((h, i) => (i === titleAt ? undefined : fields.find((f) => same(f.label, h) || same(f.key, h))))
	const ignored = csv.headers.filter((_, i) => i !== titleAt && columns[i] === undefined)
	let untitled = 0
	const records = csv.rows.flatMap((row) => {
		const name = (row[titleAt] ?? "").trim()
		if (name === "") {
			untitled += 1
			return []
		}
		const values: Record<string, Value> = {}
		columns.forEach((field, i) => {
			if (field !== undefined) values[field.key] = cellOf(field, row[i] ?? "")
		})
		return [{ title: name, values }]
	})
	return { records, ignored, untitled }
}

/** What a CSV's records do to a database: rows to add, and existing rows to change. */
export interface CsvMerge {
	readonly adds: CsvRecords["records"]
	/** an existing record per row whose title matches it, ignoring case, and the cells to set */
	readonly updates: ReadonlyArray<{ readonly item: string; readonly values: Readonly<Record<string, Value>> }>
}

/**
 * Records from `csvRecords` against a database's items: with `update`, a row whose title names an
 * item (ignoring case; the first such item) changes that item's cells, and every other row is added.
 * Without it, every row is added.
 */
export const mergeCsvRecords = (records: CsvRecords["records"], items: ReadonlyArray<Pick<Item, "id" | "title">>, update: boolean): CsvMerge => {
	if (!update) return { adds: records, updates: [] }
	const byTitle = new Map<string, string>()
	for (const item of items) {
		const key = item.title.trim().toLowerCase()
		if (!byTitle.has(key)) byTitle.set(key, item.id)
	}
	const adds: Array<CsvRecords["records"][number]> = []
	const updates: Array<CsvMerge["updates"][number]> = []
	for (const record of records) {
		const item = byTitle.get(record.title.trim().toLowerCase())
		if (item === undefined) adds.push(record)
		else updates.push({ item, values: record.values })
	}
	return { adds, updates }
}

/**
 * A cell as a spreadsheet reads it back: quoted when it holds a comma, a quote or a line break, and
 * text that starts like a formula ("=", "+", "-", "@") kept as text with a leading quote, so opening
 * the file runs nothing. Numbers are written as they are.
 */
const csvCell = (value: string | number | null) => {
	if (value === null) return ""
	if (typeof value === "number") return Number.isFinite(value) ? String(value) : ""
	const text = /^[=+\-@\t\r]/u.test(value) ? `'${value}` : value
	// Quoting every separator parseCsv might guess keeps its guess on the commas this writes.
	return /[",;|\t\n\r]/u.test(text) || /^\s|\s$/u.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

/** A header and rows as CSV, with the CRLF line ends spreadsheets expect. */
export const toCsv = (header: ReadonlyArray<string>, rows: ReadonlyArray<ReadonlyArray<string | number | null>>): string =>
	[header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n"
