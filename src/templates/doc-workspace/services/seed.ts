import { defaultView, type Item, type Property } from "../../../domain/Record.ts"
import { type Block, fromMarkdown, type Inline, makeBlock, mentionRef, plainText } from "../../../Blocks.ts"
import { alignBlocks, blockChanges } from "../../../domain/BlockChanges.ts"
import { whenLabel } from "../../../domain/DateWords.ts"
import type { CommentThread, EditorComment } from "../../../domain/Comment.ts"
import type { SampleTime } from "../../shared/sample.ts"
import { aiWritten, fieldsOf, type AccessRequest, type Collection, me, nameOf, type Page, type PageAnalytics, type PageSuggestion, type PageVersion, people, type Sharing, type Teamspace } from "../domain/Doc.ts"
import { pageHref } from "../routes.ts"
import type { DocSettings } from "../domain/Settings.ts"
import type { AppItem } from "../domain/Previews.ts"
import type { OutsideDoc } from "../domain/Brain.ts"
import { defaultAppearance, defaultPersonal } from "../../../domain/Appearance.ts"
import { type SeedPage, seedPages } from "./seedPages.ts"
import { journeyBoard } from "./seedBoard.ts"

// The sample workspace the in-memory service starts from: Oakline, an 80-person company, with five
// teamspaces, a wiki and a handbook, two databases, a spec with comments, and a trash. The pages
// are Markdown in `seedPages.ts`. Times are written as of `sampleNow` and moved to when the service
// starts, so the demo reads fresh. Delete these files once your backend serves real pages.

const text = (value: string, marks?: Inline["marks"]): Inline => (marks === undefined ? { text: value } : { text: value, marks })
const person = (id: string): Inline => ({ text: nameOf(id), mention: mentionRef("person", id, nameOf(id)) })
const page = (id: string, title: string, icon: string): Inline => ({ text: title, mention: mentionRef("page", id, title, pageHref(id), icon) })
const p = (id: string, ...content: ReadonlyArray<Inline>) => makeBlock(id, "paragraph", content)

const specBlocks: ReadonlyArray<Block> = [
	makeBlock("s1", "callout", [text("This spec covers the first release of shared calendars. Comments are open until "), text("Friday", ["bold"]), text(".")], { color: "yellow" }),
	makeBlock("s2", "heading1", [text("Problem")]),
	p("s3", text("Clinics keep one calendar per room and another per clinician, so the two drift apart within a week. Front desks stop trusting the schedule, and double bookings follow.")),
	makeBlock("s4", "heading1", [text("Goals")]),
	makeBlock("s5", "bulleted", [text("One calendar shows the "), text("rooms", ["italic"]), text(", the people and the bookings together.")]),
	makeBlock("s6", "bulleted", [text("A booking moves with its room, and conflicts resolve when the schedule changes.")]),
	makeBlock("s7", "bulleted", [text("Everything works from the keyboard: "), text("N", ["code"]), text(" for a new booking, "), text("Esc", ["code"]), text(" to close.")]),
	makeBlock("s9", "database", [], { embed: { kind: "database", id: "tasks", title: "Launch tasks" } }),
	makeBlock("s10", "heading1", [text("Open questions")]),
	makeBlock("s11", "todo", [text("Do private calendars show up for admins? "), person("ana"), text(" to confirm.")], { checked: false }),
	makeBlock("s12", "todo", [text("Pick the default colors, see "), page("p-design-system", "Design system", "🎨"), text(".")], { checked: true }),
	makeBlock("s13", "toggle", [text("Out of scope for this release")]),
	makeBlock("s14", "bulleted", [text("Offline booking")], { indent: 1 }),
	makeBlock("s15", "bulleted", [text("Recurring bookings longer than a year")], { indent: 1 }),
	makeBlock("s16", "quote", [text("One schedule, and it’s always right.")]),
	p("s17", text("Research lives in "), page("p-research", "Customer research", "🧪"), text(". Questions go to "), person("theo"), text(".")),
]

/** The spec isn't in `seedPages`: its comments sit on exact offsets of its text. */
const specSeed: SeedPage = {
	id: "p-spec", title: "Shared calendars spec", icon: "📝", parent: "p-product", author: "freya", created: "2026-11-10T09:00:00.000Z",
	edited: "2026-11-30T13:20:00.000Z", cover: "gradient:dusk", body: "",
	questions: ["What problem do shared calendars solve?", "What's out of scope for shared calendars?"],
}

/** A whiteboard in Product: the canvas is its page. */
const journeySeed: SeedPage = {
	id: "p-journey", title: "Sharing journey", icon: "🧩", parent: "p-product", author: "iris", created: "2026-11-18T10:00:00.000Z",
	edited: "2026-11-27T15:10:00.000Z", body: "", board: journeyBoard,
}

/** A page Freya can't open: the 2027 strategy links to it, so following the link asks for access. */
const boardSeed: SeedPage = {
	id: "p-board", title: "Board pack, December", icon: "🗂️", parent: "p-company", author: "ana", created: "2026-11-20T09:00:00.000Z", edited: "2026-11-28T17:00:00.000Z",
	body: `Numbers and decisions for the December board meeting.

## Asks of the board
- Approve the 2027 plan and its hiring.
- Approve the option pool top-up.`,
}

const all: ReadonlyArray<SeedPage> = [...seedPages.slice(0, seedPages.findIndex((s) => s.id === "p-product") + 1), specSeed, journeySeed, ...seedPages.slice(seedPages.findIndex((s) => s.id === "p-product") + 1)]
const byId = new Map([...all, boardSeed].map((s) => [s.id, s]))

const MENTION = /@\[(page|person|date|reminder):([\w.:-]+)\]/gu

/** A date or a reminder, at its sample time, labeled as the editor labels them. */
const dated = (time: SampleTime, kind: "date" | "reminder", at: string): Inline => {
	const id = kind === "date" ? time.day(at) : time.instant(at)
	const when = { at: kind === "date" ? new Date(Number(id.slice(0, 4)), Number(id.slice(5, 7)) - 1, Number(id.slice(8, 10)), 9) : new Date(id), hasTime: kind === "reminder" }
	const label = whenLabel(when, new Date(time.instant("2026-11-30T13:45:00.000Z")), "en-US")
	return { text: label, mention: mentionRef(kind, id, label, undefined, kind === "date" ? "📅" : "⏰") }
}

/** A run of text with its `@[page:…]`, `@[person:…]`, `@[date:…]` and `@[reminder:…]` written out as mentions. */
const withMentions = (time: SampleTime) => (inline: Inline): ReadonlyArray<Inline> => {
	if (inline.mention !== undefined || !inline.text.includes("@[")) return [inline]
	const out: Array<Inline> = []
	let last = 0
	for (const match of inline.text.matchAll(MENTION)) {
		if (match.index > last) out.push({ ...inline, text: inline.text.slice(last, match.index) })
		const [, kind, id] = match
		const target = byId.get(id!)
		out.push(kind === "person" ? person(id!) : kind === "date" || kind === "reminder" ? dated(time, kind, id!) : page(id!, target?.title ?? id!, target?.icon ?? "📄"))
		last = match.index + match[0].length
	}
	if (last < inline.text.length) out.push({ ...inline, text: inline.text.slice(last) })
	return out
}

const blocksOf = (seed: SeedPage, time: SampleTime): ReadonlyArray<Block> => {
	if (seed.id === "p-spec") return specBlocks
	let n = 0
	// a synced block's blocks sit between "@[synced:<id>]" and "@[/synced]" lines
	let synced: string | undefined
	return fromMarkdown(seed.body.trim(), () => `${seed.id}-${++n}`).flatMap((block): ReadonlyArray<Block> => {
		const line = block.content.length === 1 ? block.content[0]!.text.trim() : ""
		const opens = /^@\[synced:([\w-]+)\]$/u.exec(line)
		if (opens !== null || line === "@[/synced]") {
			synced = opens?.[1]
			return []
		}
		if (seed.database !== undefined && line === "@[database]") {
			return [{ id: block.id, type: "database", content: [], embed: { kind: "database", id: seed.database.id, title: seed.database.title } }]
		}
		return [{ ...block, content: block.content.flatMap(withMentions(time)), ...(synced === undefined ? {} : { synced }) }]
	})
}

/** The handbook is on the web, so its policies are public through it. */
const publishedSeed: Readonly<Record<string, { readonly link: string; readonly indexing: boolean; readonly by: string; readonly at: string }>> = {
	"p-handbook": { link: "handbook-k3v9", indexing: true, by: "ana", at: "2026-10-22T14:30:00.000Z" },
}

export const pagesSeed = (time: SampleTime): ReadonlyArray<Page> => all.map(pageOf(time))

/** Pages that exist but aren't Freya's to open, until someone lets her in. */
export const lockedSeed = (time: SampleTime): ReadonlyArray<Page> => [boardSeed].map(pageOf(time))

/** Kofi asks to edit the strategy, which Freya wrote. */
export const requestsSeed = (time: SampleTime): ReadonlyArray<AccessRequest> => [
	{ id: "r-kofi", page: "p-strategy", person: "kofi", role: "edit", note: "I’m writing up the reminders bet and want to add the no-show numbers.", at: time.instant("2026-11-30T09:20:00.000Z") },
]

const pageOf = (time: SampleTime) => (seed: SeedPage): Page => ({
	id: seed.id, title: seed.title, icon: seed.icon, blocks: blocksOf(seed, time),
	...(seed.parent === undefined ? { section: seed.section ?? "workspace" } : { parent: seed.parent }),
	...(seed.cover === undefined ? {} : { cover: seed.cover }),
	...(seed.kind === undefined ? {} : { kind: seed.kind }),
	...(seed.board === undefined ? {} : { board: seed.board }),
	...(seed.owner === undefined ? {} : { owner: seed.owner }),
	...(seed.verified === undefined ? {} : { verification: { by: seed.verified.by, at: time.instant(seed.verified.at), until: seed.verified.until === null ? null : time.instant(seed.verified.until) } }),
	author: seed.author,
	createdAt: time.instant(seed.created),
	...(seed.id === "p-spec" ? { record: { id: "p-spec", title: seed.title, values: { status: "review", owner: "freya", target: time.day("2027-01-14"), team: ["editor", "platform"] } } } : {}),
	...(publishedSeed[seed.id] === undefined ? {} : { published: { ...publishedSeed[seed.id]!, at: time.instant(publishedSeed[seed.id]!.at) } }),
})

/** When each sample page was last edited. */
export const editedSeed = (time: SampleTime): Readonly<Record<string, string>> => Object.fromEntries(all.map((s) => [s.id, time.instant(s.edited)]))

/** Questions people ask of each page, for Ask's follow-ups. */
export const questionsSeed: Readonly<Record<string, ReadonlyArray<string>>> = Object.fromEntries(all.flatMap((s) => (s.questions === undefined ? [] : [[s.id, s.questions]])))

const members = (owners: ReadonlyArray<string>, rest: ReadonlyArray<string>): Teamspace["members"] => [
	...owners.map((person) => ({ person, role: "owner" as const })), ...rest.map((person) => ({ person, role: "member" as const })),
]

export const teamspacesSeed: ReadonlyArray<Teamspace> = [
	{ id: "t-company", name: "Company", icon: "🏠", page: "p-company", access: "open", pageAccess: "comment",
		description: "The wiki, the handbook and how the company runs.", members: members(["ana", "freya"], people.filter((a) => a.kind === "person" && a.id !== "ana" && a.id !== "freya").map((a) => a.id)) },
	{ id: "t-eng", name: "Engineering", icon: "⚙️", page: "p-eng", access: "open", pageAccess: "edit",
		description: "How we build, ship and keep it running.", members: members(["theo"], ["priya", "kofi", "freya", "iris"]) },
	{ id: "t-product", name: "Product", icon: "💡", page: "p-product", access: "open", pageAccess: "edit",
		description: "Specs, research and the roadmap.", members: members(["freya"], ["iris", "theo", "sam"]) },
	{ id: "t-people", name: "People", icon: "🌱", page: "p-people", access: "closed", pageAccess: "comment",
		description: "Hiring, onboarding, pay and growth.", members: members(["ana"], ["grace", "jonas", "freya"]) },
	{ id: "t-sales", name: "Sales", icon: "📈", page: "p-sales", access: "closed", pageAccess: "edit",
		description: "Accounts, the playbook and pricing approvals.", members: members(["sam"], ["lena", "jonas", "freya"]) },
	{ id: "t-design", name: "Design", icon: "🎨", page: "p-design", access: "open", pageAccess: "edit",
		description: "Research, the design system and critique.", members: members(["iris"], ["sam", "priya"]) },
	{ id: "t-finance", name: "Finance", icon: "🧾", page: "p-finance", access: "closed", pageAccess: "view",
		description: "Budgets, forecasts and the month-end close.", members: members(["jonas"], ["ana", "grace"]) },
]

export const trashSeed = (time: SampleTime): ReadonlyArray<{ readonly page: Page; readonly children: ReadonlyArray<Page>; readonly deletedAt: string }> => [
	{ page: { id: "p-pricing-old", title: "Pricing draft (old)", icon: "🏷️", section: "workspace", author: "sam", blocks: [p("pricing-1", text("Superseded by the 2027 plans."))] },
		children: [], deletedAt: time.instant("2026-11-27T16:20:00.000Z") },
]

export const favoritesSeed: ReadonlyArray<string> = ["p-roadmap", "p-spec", "p-handbook"]

/** The pages Freya opened lately, newest first. */
export const recentSeed: ReadonlyArray<string> = ["p-spec", "p-roadmap", "p-oncall", "p-expenses", "p-accounts", "p-pto"]

// the launch's tasks: some with steps under them, some waiting on others. Shared calendar
// onboarding starts before the permissions it waits on are done, so the timeline marks that line.
const tasksSeed = (time: SampleTime): ReadonlyArray<Item> => ([
	["task-1", "Room and clinician views", "done", "theo", "2026-11-30", "2026-12-02", null, []],
	["task-2", "Conflict detection on drag", "doing", "kofi", "2026-12-03", "2026-12-09", null, ["task-1"]],
	["task-2a", "Detect double-booked rooms", "done", "theo", "2026-12-03", "2026-12-05", "task-2", []],
	["task-2b", "Warn before saving a conflict", "doing", "kofi", "2026-12-06", "2026-12-09", "task-2", ["task-2a"]],
	["task-3", "Front desk permissions", "doing", "ana", "2026-12-07", "2026-12-11", null, []],
	["task-4", "Shared calendar onboarding", "todo", "iris", "2026-12-10", "2026-12-16", null, ["task-3"]],
	["task-5", "Pilot with two clinics", "todo", "freya", "2026-12-17", "2026-12-18", null, ["task-2", "task-4"]],
	["task-5a", "Pick the two clinics", "done", "freya", "2026-12-01", "2026-12-04", "task-5", []],
	["task-5b", "Pilot agreement", "doing", "lena", "2026-12-05", "2026-12-12", "task-5", ["task-5a"]],
	["task-5c", "Legal review of the agreement", "todo", "lena", "2026-12-10", "2026-12-12", "task-5b", []],
] as const).map(([id, title, status, owner, start, due, parent, blockedBy]) => ({
	id, title, values: { status, owner, start: time.day(start), due: time.day(due), blockedBy: [...blockedBy], parent: parent === null ? [] : [parent] },
}))

const roadmapSeed = (time: SampleTime): ReadonlyArray<Item> => [
	["Shared calendars", "building", "freya", "q1", "2027-02-15"],
	["Waitlist and auto-fill", "planned", "iris", "q1", "2027-03-20"],
	["Patient reminders by text", "beta", "kofi", "q4", "2026-12-15"],
	["Insurance checks at booking", "planned", "theo", "q2", "2027-05-30"],
	["Multi-location reporting", "building", "priya", "q1", "2027-01-31"],
	["Online payments", "shipped", "theo", "q4", "2026-11-12"],
	["Front desk mobile app", "planned", "iris", "q2", "2027-06-15"],
].map(([title, status, owner, quarter, due], i) => ({ id: `road-${i + 1}`, title: title!, values: { status: status!, owner: owner!, quarter: quarter!, due: time.day(due!) } }))

const accountsSeed = (time: SampleTime): ReadonlyArray<Item> => [
	["Harbor Family Clinic", "won", "lena", 42, 25_200, "2027-03-01"],
	["Northgate Physio", "renewal", "sam", 18, 10_800, "2026-12-15"],
	["Cedar Dental Group", "proposal", "lena", 120, 64_800, "2027-01-20"],
	["Riverside Pediatrics", "trial", "sam", 25, 0, "2026-12-22"],
	["Summit Eye Care", "won", "lena", 60, 36_000, "2027-07-10"],
	["Brookline Therapy", "proposal", "sam", 14, 8_400, "2027-01-08"],
	["Westfield Orthopedics", "renewal", "lena", 80, 48_000, "2026-12-31"],
].map(([title, stage, owner, seats, arr, renews], i) => ({
	id: `acct-${i + 1}`, title: String(title), values: { stage: String(stage), owner: String(owner), seats: Number(seats), arr: Number(arr), renews: time.day(String(renews)) },
}))

/** Launch tasks' AI summary: a line on each task, written again when the task changes. */
const taskSummary: Property = { key: "summary", label: "Summary", kind: "text", ai: { preset: "summary" } }

export const collectionsSeed = (time: SampleTime): Readonly<Record<string, Collection>> => ({
	tasks: {
		title: "Launch tasks", schema: "tasks", items: aiWritten(tasksSeed(time), [...fieldsOf({ title: "Launch tasks", schema: "tasks", items: [] }), taskSummary], taskSummary.key), view: "all",
		added: [taskSummary],
		templates: [
			{ id: "bug", label: "Bug fix", title: "Fix: {{ what breaks }}", values: { status: "todo" }, body: "## What happens\n\nWhat breaks, and where.\n\n## Steps to see it\n\n1. Go to where it breaks\n\n## Done when\n\n- [ ] The fix is tested\n- [ ] Support knows" },
			{ id: "review", label: "Design review", title: "Review {{ what to review }}", values: { status: "todo", owner: "iris" } },
		],
		automations: [
			{ id: "auto-start", on: true, when: { kind: "set", key: "status", to: "doing" }, then: [{ key: "start", to: { kind: "today" } }] },
			{ id: "auto-owner", on: false, when: { kind: "added" }, then: [{ key: "start", to: { kind: "today" } }] },
		],
	},
	roadmap: { title: "Roadmap 2027", schema: "roadmap", items: roadmapSeed(time), view: "all" },
	accounts: { title: "Accounts", schema: "accounts", items: accountsSeed(time), view: "all" },
	// a linked view of the launch tasks: Theo's, in his 1:1 page
	"theo-tasks": {
		title: "Theo’s launch tasks", schema: "tasks", items: [], view: "theo", source: { id: "tasks", title: "" },
		views: [
			{ id: "theo", label: "Theo’s", view: defaultView("table", { filter: { match: "all", conditions: [{ key: "owner", op: "is", value: ["theo"] }] }, hidden: ["parent", "blockedBy"] }) },
			{ id: "board", label: "Board", view: defaultView("board", { groupBy: "status", filter: { match: "all", conditions: [{ key: "owner", op: "is", value: ["theo"] }] } }) },
		],
	},
})

/** The page the sample's suggested edits are for. */
export const suggestedPage = "p-onboarding"

/**
 * Scribe's suggested edits to the onboarding page, made the way a model makes them: a whole new body
 * (fresh ids), lined up with the page so each rewrite keeps its block.
 */
export const suggestionsSeed = (pages: ReadonlyArray<Page>, at: string): ReadonlyArray<PageSuggestion> => {
	const page = pages.find((p) => p.id === suggestedPage)
	if (page === undefined) return []
	let n = 0
	const fresh = () => `s-${n++}`
	const rewrite: Readonly<Record<string, string>> = {
		"Your laptop arrives at least 2 working days before you start, and your manager picks an onboarding buddy for you.":
			"Your laptop arrives 2 working days before you start. Your manager picks a buddy for your first month.",
		"Add your photo and time zone to your team chat profile.": "Add your photo, pronouns and time zone to your chat profile.",
	}
	const proposed = page.blocks.flatMap((block): ReadonlyArray<Block> => {
		const text = plainText(block.content)
		const copy = { ...block, id: fresh() }
		if (text === "Finish security training.") return [copy, { ...copy, id: fresh(), checked: false, content: [{ text: "Pick your benefits by your second Friday." }] }]
		const next = rewrite[text]
		return [next === undefined ? copy : { ...copy, content: [{ text: next }] }]
	})
	const changes = blockChanges(page.blocks, alignBlocks(page.blocks, proposed))
	return [{
		id: "sg-onboarding",
		by: people.find((p) => p.id === "scribe") ?? { id: "scribe", name: "Scribe", kind: "agent" },
		summary: "Tightened the first steps and added the benefits deadline People asked about.",
		at,
		changes: changes.map((change) => ({ change, decision: "pending" as const })),
	}]
}

/** The page the sample comments sit on. */
export const commentedPage = "p-spec"

export const threadsSeed = (time: SampleTime): ReadonlyArray<CommentThread> => [
	{ id: "c-drift", quote: "drift apart within a week", comments: [
		{ id: "c1", actor: people[1]!, at: time.instant("2026-11-30T10:12:00.000Z"), body: "Do we have a number for this? Harbor said a week, Northgate said two." },
		{ id: "c2", actor: me, at: time.instant("2026-11-30T11:40:00.000Z"), body: "Fair. I'll soften it to \"within weeks\" unless we find data.", mine: true },
	] },
	{ id: "c-resolve", quote: "resolve when the schedule changes", comments: [
		{ id: "c3", actor: people[2]!, at: time.instant("2026-11-30T12:05:00.000Z"), body: "Resolve automatically, or flag them and let the front desk decide?" },
	] },
]

export const anchorsSeed: ReadonlyArray<EditorComment> = [
	{ id: "c-drift", range: { anchor: { block: "s3", offset: 73 }, focus: { block: "s3", offset: 98 } }, count: 2 },
	{ id: "c-resolve", range: { anchor: { block: "s6", offset: 45 }, focus: { block: "s6", offset: 78 } }, count: 1 },
]

export const sharingSeed: Sharing = {
	entries: [
		{ id: "freya", name: "Freya Lindgren", detail: "freya@oakline.example", kind: "person", role: "full", you: true, lockedReason: "Owner" },
		{ id: "ana", name: "Ana Ruiz", detail: "ana@oakline.example", kind: "person", role: "edit" },
		{ id: "product", name: "Product teamspace", detail: "4 members", kind: "group", role: "edit", source: "From Product" },
	],
	general: "workspace",
}

/** A number from 0 to 1 that a string always gives, for sample counts that look random but don't change. */
const hash = (seed: string) => {
	let n = 2166136261
	for (const c of seed) n = Math.imul(n ^ c.charCodeAt(0), 16777619)
	return ((n >>> 0) % 10_000) / 10_000
}

/** Sample views for a page over 28 days: busier for wiki and handbook pages, quieter on weekends. */
export const analyticsSeed = (page: Page, now: string): PageAnalytics => {
	const busy = page.kind === "wiki" ? 9 : page.section === "private" ? 0.4 : 3
	const today = Date.parse(now)
	const days = Array.from({ length: 28 }, (_, i) => {
		const day = new Date(today - (27 - i) * 86_400_000).getUTCDay()
		const weekend = day === 0 || day === 6 ? 0.25 : 1
		return Math.round(busy * weekend * (0.4 + hash(`${page.id}:${i}`) * 1.4))
	})
	const readers = page.section === "private" ? [me.id] : people.filter((a) => a.kind === "person").map((a) => a.id).filter((id) => hash(`${page.id}:${id}`) < 0.75)
	return {
		days,
		viewers: readers.map((person, i) => ({
			person, views: 1 + Math.round(hash(`${page.id}:${person}:n`) * 12),
			last: new Date(today - 40 * 60_000 - Math.round(hash(`${page.id}:${person}:t`) * 20 * 86_400_000) - i * 3_600_000).toISOString(),
		})).sort((a, b) => b.last.localeCompare(a.last)),
	}
}

/** Earlier states of a page, so history has something to show: the page as it was, a few blocks shorter. */
export const versionsSeed = (page: Page, edited: string): ReadonlyArray<PageVersion> => {
	if (page.blocks.length < 4 || page.section === "private") return []
	const author = page.author ?? me.id
	const at = Date.parse(edited)
	const created = page.createdAt !== undefined && Date.parse(page.createdAt) < at - 3 * 86_400_000 ? page.createdAt : new Date(at - 6 * 86_400_000).toISOString()
	return [
		{ id: `${page.id}:v3`, at: edited, author: page.owner ?? author, title: page.title, blocks: page.blocks },
		{ id: `${page.id}:v2`, at: new Date(at - 2 * 86_400_000 - 3 * 3_600_000).toISOString(), author: author === "theo" ? "ana" : "theo", title: page.title, blocks: page.blocks.slice(0, -1) },
		{ id: `${page.id}:v1`, at: created, author, title: page.title, blocks: page.blocks.slice(0, Math.max(2, Math.ceil(page.blocks.length / 2))), note: "Created" },
	]
}

/** Who's in the workspace and who's invited, how it looks, and what its AI may do. */
export const settingsSeed: DocSettings = {
	admin: {
		members: people.map((p) => p.kind === "agent"
			? { id: p.id, name: p.name, kind: "agent" as const, role: "member" }
			: { id: p.id, name: p.name, kind: "person" as const, email: `${p.id}@oakline.example`, role: p.id === me.id ? "owner" : p.id === "ana" ? "admin" : p.id === "grace" ? "guest" : "member" }),
		invitations: [
			{ id: "invite-mila", email: "mila@oakline.example", role: "member", sent: "Sent Nov 28 by Ana" },
			{ id: "invite-rui", email: "rui@fieldnotes.example", role: "guest", sent: "Sent Nov 12 by Freya", expired: true },
		],
		teams: [],
		appearance: defaultAppearance,
		personal: defaultPersonal,
	},
	ai: {
		model: "",
		mode: "suggest",
		personal: "I lead Product. Keep answers short and link the pages you used.",
		workspace: "Oakline makes field tools for farms. Policies live under Company; how-tos under each team. Say \"teamspace\", not \"space\".",
	},
	apps: [
		{ id: "drive", name: "Shared drive", description: "Docs, sheets and slides, to search and preview.", category: "Files", account: `${me.id}@oakline.example`, by: me.id, shared: true, uses: ["ask", "previews"] },
		{ id: "tickets", name: "Support desk", description: "Tickets and customer replies.", category: "Support", account: "ana@oakline.example", by: "ana", shared: true, uses: ["ask", "previews", "actions"] },
		{ id: "code", name: "Code host", description: "Repositories, pull requests and issues.", category: "Engineering", account: `${me.id}@oakline.example`, by: me.id, shared: false, uses: ["previews"], broken: "Sign-in expired Dec 2" },
		{ id: "chat", name: "Team chat", description: "Channels and threads, to search and quote.", category: "Communication", shared: false, uses: [] },
		{ id: "calendar", name: "Calendar", description: "Meetings, to link notes to them.", category: "Productivity", shared: false, uses: [] },
		{ id: "crm", name: "Customer records", description: "Accounts and deals.", category: "Sales", account: "lena@oakline.example", by: "lena", shared: false, uses: ["ask"] },
	],
	tokens: [
		{ id: "token-laptop", label: "Assistant on my laptop", prefix: "bt_7Kq2", createdAt: "2026-11-03T09:12:00.000Z", usedAt: "2026-11-28T16:40:00.000Z" },
		{ id: "token-editor", label: "Code editor", prefix: "bt_m3Xa", createdAt: "2026-11-24T11:05:00.000Z" },
	],
	agents: [
		{
			id: "agent-digest", name: "Weekly digest", trigger: "schedule", every: 10080, watch: "", version: 2, paused: false,
			instructions: "Every Friday, read the pages you can open and add a short summary of what changed this week to the top of Weekly notes. Link each page you mention.",
			pages: [{ page: "p-weekly", level: "edit" }, { page: "p-launches", level: "view" }, { page: "p-incidents", level: "view" }],
		},
		{
			id: "agent-incidents", name: "Incident tidy-up", trigger: "page_added", every: 0, watch: "p-incidents", version: 0, paused: false,
			instructions: "When a new incident page appears, check it has an owner, a timeline and follow-ups. Comment with what's missing.",
			pages: [{ page: "p-incidents", level: "comment" }],
		},
		{
			id: "agent-launches", name: "Launch watch", trigger: "schedule", every: 60, watch: "", version: 1, paused: false,
			instructions: "Every hour, read the launch pages and note any date that slipped.",
			pages: [{ page: "p-launches", level: "view" }],
		},
	],
	runs: [
		// an hour and ten minutes before the sample's now: the next run comes due as it opens
		{ id: "run-launches-1", agent: "agent-launches", version: 1, cause: "schedule", page: "", stage: "done", at: "2026-11-30T12:35:00.000Z", note: "Read 1 page. It can’t edit any, so it changed nothing." },
		{ id: "run-digest-2", agent: "agent-digest", version: 2, cause: "schedule", page: "p-weekly", stage: "done", at: "2026-11-28T17:00:00.000Z", note: "Wrote to Weekly notes." },
		{ id: "run-digest-1", agent: "agent-digest", version: 1, cause: "now", page: "p-weekly", stage: "done", at: "2026-11-21T17:02:00.000Z", note: "You denied the edit to Weekly notes, so it changed nothing." },
		{ id: "run-incidents-1", agent: "agent-incidents", version: 0, cause: "page", page: "p-incidents", stage: "failed", at: "2026-11-19T08:40:00.000Z", note: "Couldn’t open the new page: it wasn’t shared with the agent." },
	],
	shareable: [],
}

/**
 * What a search of the web and of the connected apps finds, for Ask: the sample's stand-in for a
 * search engine and the apps' own search. Ask reads an app's items only while it's connected with
 * Ask on, and shared or yours (Customer records is Lena's alone, so Freya's answers never cite it).
 */
export const outsideSeed: ReadonlyArray<OutsideDoc> = [
	{ from: "web", url: "https://travel.example/mileage-rates-2026", site: "travel.example", icon: "🌐", title: "Mileage rates for 2026",
		text: "The standard rate for business driving in 2026 is 72 cents a mile, up from 70 cents in 2025.\n\nThe rate for medical or moving trips is 21 cents a mile. Parking and tolls are claimed on top of the mileage rate." },
	{ from: "web", url: "https://time.example/daylight-saving-2027", site: "time.example", icon: "🌐", title: "When daylight saving time starts in 2027",
		text: "In the United States, daylight saving time starts on Sunday, March 14, 2027 at 2 a.m., when clocks move forward one hour.\n\nIt ends on Sunday, November 7, 2027, when clocks move back one hour." },
	{ from: "web", url: "https://ops.example/blameless-postmortems", site: "ops.example", icon: "🌐", title: "Writing a blameless postmortem",
		text: "A blameless postmortem describes what happened, why the system allowed it, and what will change, without naming who made the mistake.\n\nPublish the postmortem within five working days, while people still remember the details." },
	{ from: "drive", url: "https://drive.oakline.example/doc/q1-planning", site: "Shared drive", icon: "🗂️", title: "Q1 planning",
		text: "## Q1 goals\n\nShip the clinic scheduling pilot to three clinics by March 15.\n\nCut new clinic onboarding time to under 10 minutes.\n\nHire two support engineers before the pilot widens." },
	{ from: "drive", url: "https://drive.oakline.example/sheet/clinic-pilots", site: "Shared drive", icon: "🗂️", title: "Clinic pilots",
		text: "Riverside Pediatrics has been live on the scheduling pilot since November 3.\n\nHarbor Family Care starts the scheduling pilot on January 12.\n\nNorthgate Dental is waiting on a signed contract before it joins the pilot." },
	{ from: "tickets", url: "https://help.oakline.example/tickets/4821", site: "Support desk", icon: "🎫", title: "Calendar invites land in spam",
		text: "Riverside Pediatrics reports that calendar invites from Oakline land in spam for their front desk.\n\nWorkaround: add invites@oakline.example to the clinic's allowed senders.\n\nThe fix signs invites with the clinic's own domain and ships on December 16." },
	{ from: "crm", url: "https://crm.oakline.example/accounts/riverside", site: "Customer records", icon: "📇", title: "Riverside Pediatrics",
		text: "Riverside Pediatrics renews on February 1 with 40 seats. The renewal owner is Lena." },
]

/** What the sample apps say about some of their links, for previews. */
export const appItemsSeed: Readonly<Record<string, AppItem>> = {
	"https://drive.oakline.example/doc/q1-planning": { title: "Q1 planning", detail: "Slides · Freya Lindgren · edited Nov 27" },
	"https://drive.oakline.example/sheet/clinic-pilots": { title: "Clinic pilots", detail: "Sheet · Sam Okafor · edited Nov 24" },
	"https://help.oakline.example/tickets/4821": { title: "Calendar invites land in spam", detail: "Ticket 4821 · Open · Riverside Pediatrics" },
}
