import type { Item } from "../../../domain/Record.ts"
import { type Block, type BlockType, type Inline, makeBlock } from "../../../Blocks.ts"
import type { SampleTime } from "../../shared/sample.ts"
import type { Collection, Page } from "../domain/Doc.ts"
import { collectionsSeed, pagesSeed } from "./seed.ts"

// The size case, beside the sample in seed.ts (`?fixture=huge` in development): the sample
// workspace plus a 5,000-block handbook, 2,000 pages in the tree and a 10,000-row tasks database.
// Generated, so every load is the same. Delete it with seed.ts.

const words = ["schedule", "clinic", "room", "booking", "front desk", "reminder", "patient", "calendar", "conflict", "shift", "waitlist", "invoice", "report", "on-call", "release"]
const owners = ["freya", "theo", "kofi", "ana", "iris", "lena", "sam", "priya"]
const statuses = ["todo", "doing", "done"]
const text = (value: string, marks?: Inline["marks"]): Inline => (marks === undefined ? { text: value } : { text: value, marks })
const sentence = (i: number) => `Step ${i + 1}: check the ${words[i % words.length]} and the ${words[(i * 7) % words.length]} before the ${words[(i * 3) % words.length]} goes out, then note what changed.`

const kinds: ReadonlyArray<BlockType> = ["paragraph", "paragraph", "bulleted", "bulleted", "todo", "paragraph", "numbered", "quote", "paragraph", "code"]

/** `count` blocks: a heading every 25, then paragraphs, lists, to-dos, quotes and code. */
export const hugeBlocks = (count: number): ReadonlyArray<Block> => Array.from({ length: count }, (_, i): Block => {
	const id = `h-${i + 1}`
	if (i % 250 === 0) return makeBlock(id, "heading1", [text(`Part ${i / 250 + 1}`)])
	if (i % 25 === 0) return makeBlock(id, "heading2", [text(`Section ${i / 25 + 1}`)])
	const kind = kinds[i % kinds.length]!
	if (kind === "code") return makeBlock(id, "code", [text(`book(room: "${i}", at: "09:${String(i % 60).padStart(2, "0")}")`)], { language: "ts" })
	if (kind === "todo") return makeBlock(id, "todo", [text(sentence(i))], { checked: i % 3 === 0 })
	return makeBlock(id, kind, i % 11 === 0 ? [text("Note: ", ["bold"]), text(sentence(i))] : [text(sentence(i))], kind === "bulleted" && i % 4 === 3 ? { indent: 1 } : {})
})

const page = (id: string, title: string, parent: string | undefined, blocks: ReadonlyArray<Block>, extra: Partial<Page> = {}): Page => ({
	id, title, author: owners[id.length % owners.length]!, blocks, ...(parent === undefined ? { section: "workspace" as const } : { parent }), ...extra,
})

/** 2,000 pages: 20 areas of 10 teams of 9 notes, each note one level under its team. */
const tree = (): ReadonlyArray<Page> => Array.from({ length: 20 }, (_, a) => {
	const area = `p-x-${a + 1}`
	return [
		page(area, `Area ${a + 1}: ${words[a % words.length]}`, undefined, [makeBlock(`${area}-1`, "paragraph", [text("Everything for this area.")])], { icon: "📁" }),
		...Array.from({ length: 10 }, (_, t) => {
			const team = `${area}-${t + 1}`
			return [
				page(team, `Team ${t + 1} — ${words[(a + t) % words.length]}`, area, [makeBlock(`${team}-1`, "paragraph", [text("Team notes.")])]),
				...Array.from({ length: 9 }, (_, n) => page(`${team}-${n + 1}`, `Week ${n + 1} ${words[(a + t + n) % words.length]} notes`, team, [makeBlock(`${team}-${n + 1}-1`, "paragraph", [text(sentence(n))])])),
			]
		}).flat(),
	]
}).flat()

/** The 10,000-row tasks database's records, spread over three months. */
const tasks = (time: SampleTime): ReadonlyArray<Item> => Array.from({ length: 10_000 }, (_, i) => {
	const day = time.day(new Date(Date.UTC(2026, 10, 1) + (i % 90) * 86_400_000).toISOString().slice(0, 10))
	return { id: `ht-${i + 1}`, title: `${words[i % words.length]} task ${i + 1}`, values: { status: statuses[i % 3]!, owner: owners[i % owners.length]!, start: day, due: day, blockedBy: [], parent: [] } }
})

/** The handbook's page id: 5,000 blocks. */
export const hugePage = "p-huge"
/** The big database's page id. */
export const hugeDatabasePage = "p-huge-db"

export const hugePages = (time: SampleTime): ReadonlyArray<Page> => [
	...pagesSeed(time),
	page(hugePage, "Operations handbook (5,000 blocks)", undefined, hugeBlocks(5_000), { icon: "📚" }),
	page(hugeDatabasePage, "All tasks (10,000)", undefined, [makeBlock("hdb-1", "database", [], { embed: { kind: "database", id: "huge-tasks", title: "All tasks" } })], { icon: "🗂️" }),
	...tree(),
]

export const hugeCollections = (time: SampleTime): Readonly<Record<string, Collection>> => ({
	...collectionsSeed(time),
	"huge-tasks": { title: "All tasks", schema: "tasks", items: tasks(time), view: "all" },
})
