// Notes to import into a bot's memory, read from a file another assistant exported: a Markdown or
// text list, or JSON. Each line or item is one note; a Markdown heading names the group the notes
// under it go in. The bot proposes them, and the person approves each one.

/** One note from an imported file, and the heading it sat under. */
export interface ImportedNote {
	readonly text: string
	readonly group?: string
}

const longest = 500

const clean = (text: string) => text.replace(/\s+/gu, " ").trim().slice(0, longest)

/** the text of a JSON item: a string, or an object's text, content, memory or value */
const textOf = (item: unknown): string | undefined => {
	if (typeof item === "string") return item
	if (typeof item !== "object" || item === null) return undefined
	const record = item as Record<string, unknown>
	const found = [record["text"], record["content"], record["memory"], record["value"]].find((v) => typeof v === "string")
	return typeof found === "string" ? found : undefined
}

const fromJson = (value: unknown): ReadonlyArray<ImportedNote> => {
	const record = typeof value === "object" && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : undefined
	const list = Array.isArray(value) ? value : [record?.["memories"], record?.["items"], record?.["entries"]].find(Array.isArray) ?? []
	return list.flatMap((item: unknown) => {
		const text = textOf(item)
		return text === undefined ? [] : [{ text }]
	})
}

const fromText = (text: string): ReadonlyArray<ImportedNote> => {
	const notes: Array<ImportedNote> = []
	let group: string | undefined
	let fenced = false
	for (const raw of text.split(/\r?\n/u)) {
		const line = raw.trim()
		if (line.startsWith("```")) {
			fenced = !fenced
			continue
		}
		if (fenced || line === "" || /^(?:-{3,}|\*{3,}|_{3,})$/u.test(line)) continue
		const heading = /^#{1,6}\s+(.*)$/u.exec(line)
		if (heading !== null) {
			group = clean(heading[1] ?? "") || undefined
			continue
		}
		const note = line.replace(/^(?:[-*+•]|\d+[.)])\s+/u, "").replace(/^\[[ xX]\]\s+/u, "")
		notes.push(group === undefined ? { text: note } : { text: note, group })
	}
	return notes
}

/** The notes in a file, by its name and text; repeats and empty lines are left out. */
export const notesFrom = (name: string, text: string): ReadonlyArray<ImportedNote> => {
	const parsed = ((): ReadonlyArray<ImportedNote> => {
		if (!name.toLowerCase().endsWith(".json")) return fromText(text)
		try {
			return fromJson(JSON.parse(text))
		} catch {
			return fromText(text)
		}
	})()
	const seen = new Set<string>()
	return parsed.flatMap((note) => {
		const body = clean(note.text)
		const key = body.toLowerCase()
		if (body === "" || seen.has(key)) return []
		seen.add(key)
		return [note.group === undefined ? { text: body } : { text: body, group: note.group }]
	})
}
