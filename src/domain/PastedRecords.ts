import { parseCsv } from "./Csv.ts"

// Records a person pastes to act on in bulk: a JSON list of objects (or one object), or CSV with a
// header row, from any spreadsheet. Every value becomes text, as an event's data is; nested values
// keep their JSON. No host.

export type PastedRecords =
	| { readonly ok: true; readonly records: ReadonlyArray<Readonly<Record<string, string>>> }
	| { readonly ok: false; readonly reason: string }

const text = (value: unknown): string =>
	typeof value === "string" ? value
		: value === null || value === undefined ? ""
			: typeof value === "object" ? JSON.stringify(value) : String(value)

/** A field's name as data names it: lower case, words joined by `_`. "First name" is first_name. */
export const fieldKey = (name: string): string => name.trim().toLowerCase().replaceAll(/[^\p{L}\p{N}]+/gu, "_").replaceAll(/^_|_$/gu, "")

/** The records in what a person pasted: JSON when it starts like JSON, else CSV. At most `max` of them. */
export const parsePastedRecords = (input: string, max = 500): PastedRecords => {
	const trimmed = input.trim()
	if (trimmed === "") return { ok: false, reason: "Paste the records to send." }
	let records: ReadonlyArray<Record<string, string>>
	if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
		let parsed: unknown
		try {
			parsed = JSON.parse(trimmed)
		} catch {
			return { ok: false, reason: "That isn’t valid JSON. Check for a missing comma or quote." }
		}
		const list: ReadonlyArray<unknown> = Array.isArray(parsed) ? parsed : [parsed]
		if (list.length === 0) return { ok: false, reason: "The list is empty." }
		if (!list.every((r) => typeof r === "object" && r !== null && !Array.isArray(r))) return { ok: false, reason: "Each record must be an object, like {\"name\": \"Ada\"}." }
		records = list.map((r) => Object.fromEntries(Object.entries(r as object).map(([k, v]) => [k, text(v)])))
	} else {
		// without quotes a record is a line: count them before parsing tens of thousands of rows
		if (!trimmed.includes("\"")) {
			const lines = trimmed.split(/\r?\n|\r/u).filter((line) => /[^\s,;|]/u.test(line)).length
			if (lines - 1 > max) return tooMany(lines - 1, max)
		}
		const { headers, rows } = parseCsv(trimmed)
		if (rows.length === 0) return { ok: false, reason: "CSV needs a header row of field names, then a row per record." }
		if (new Set(headers).size !== headers.length) return { ok: false, reason: "Each column needs its own name in the header row." }
		records = rows.map((cells) => Object.fromEntries(headers.map((h, i) => [h, cells[i] ?? ""])))
	}
	return records.length > max ? tooMany(records.length, max) : { ok: true, records }
}

/** Pastes longer than this are counted before they reach the field. */
export const LARGE_PASTE = 256 * 1024

/**
 * Why a paste is refused before it reaches the field, or null to let it in: a CSV of more lines
 * than `max` records. Counted with indexOf, a few milliseconds for megabytes, so a paste the send
 * would refuse anyway never costs the field a long layout. JSON and quoted CSV are left to the parse.
 */
export const pasteRefusal = (input: string, max = 500): string | null => {
	if (input.length < LARGE_PASTE) return null
	if (/^\s*[[{]/u.test(input) || input.includes("\"")) return null
	let lines = 0
	for (let at = input.indexOf("\n"); at !== -1; at = input.indexOf("\n", at + 1)) lines++
	// the header is a line, and the last line may not end in one
	const records = input.endsWith("\n") ? lines - 1 : lines
	return records > max ? tooMany(records, max).reason : null
}

const tooMany = (count: number, max: number): { readonly ok: false; readonly reason: string } =>
	({ ok: false, reason: `That’s ${count.toLocaleString("en-US")} records. Send at most ${max.toLocaleString("en-US")} at a time.` })
