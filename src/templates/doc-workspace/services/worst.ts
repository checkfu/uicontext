import type { Item } from "../../../domain/Record.ts"
import { type Inline, makeBlock } from "../../../Blocks.ts"
import type { CommentThread } from "../../../domain/Comment.ts"
import type { SampleTime } from "../../shared/sample.ts"
import type { Collection, Page, Sharing, Teamspace } from "../domain/Doc.ts"
import { collectionsSeed, pagesSeed, sharingSeed, teamspacesSeed, threadsSeed, trashSeed } from "./seed.ts"

// The stress case, beside the sample in seed.ts: the sample workspace plus pages with very long,
// empty, one-letter, non-Latin, right-to-left and emoji titles, a tree nested twelve deep, a page
// with 240 subpages, an unbroken email and URL in the body, a database with huge amounts, a long
// comment thread, and sharing with long names and emails. Delete it with seed.ts.

const longEmail = "bartholomew.fitzgerald@northwind-industries-holdings.example.com"
const longUrl = "https://example.com/workspaces/acme/projects/q3-launch/docs/9f8e7d6c5b4a?tab=comments&filter=unresolved"
const longFile = "Q3 Board Deck — FINAL (revised) v12 [approved by legal].pdf"
const text = (value: string): Inline => ({ text: value })

const page = (id: string, title: string, parent: string, extra: Partial<Page> = {}): Page => ({
	id, title, parent, author: "freya", blocks: [makeBlock(`${id}-1`, "paragraph", [text(title === "" ? "" : `Notes for ${title}.`)])], ...extra,
})

const deep = Array.from({ length: 12 }, (_, i) => page(
	`p-deep-${i + 1}`,
	i === 0 ? "Customer escalations: Benachrichtigungseinstellungen synchronization runbook for the billing reconciliation service" : `Level ${i + 1}: ${["Escalation policy", "EMEA", "Konstantin Oberhauser-Wettstein’s on-call notes", "Runbooks", "Paramètres de confidentialité et de sécurité"][i % 5]}`,
	i === 0 ? "p-eng" : `p-deep-${i}`,
	{ ...(i % 3 === 0 ? { icon: "🧯" } : {}), owner: "theo" },
))

const odd: ReadonlyArray<Page> = [
	page("p-w-empty", "", "p-eng"),
	page("p-w-x", "x", "p-eng"),
	page("p-w-cjk", "顧客の請求書でPDFの会社名が切れる問題 🧾", "p-eng", { icon: "🇯🇵" }),
	page("p-w-rtl", "دليل الموظفين الجدد — نور الهدى عبد الرحمن", "p-eng"),
	page("p-w-emoji", "👩🏽‍💻 Priya’s 🦊 onboarding", "p-eng"),
	page("p-w-german", "Benachrichtigungseinstellungen", "p-eng", { icon: "🔔" }),
	{
		...page("p-w-links", longUrl, "p-eng"),
		blocks: [
			makeBlock("w-l1", "paragraph", [text(`Send questions to ${longEmail}. The source is ${longUrl}.`)]),
			makeBlock("w-l2", "paragraph", [text(`Attached: ${longFile}`)]),
			makeBlock("w-l3", "code", [text(`curl -H "Authorization: Bearer 9f8e7d6c-5b4a-4c3d-8e2f-1a0b9c8d7e6f" ${longUrl}`)], { language: "bash" }),
			makeBlock("w-l4", "paragraph", [text("Line one\nLine two")]),
		],
	},
]

const many = Array.from({ length: 240 }, (_, i) => page(`p-w-many-${i + 1}`, `Incident ${1284 - i} postmortem`, "p-w-german"))

const accounts = (time: SampleTime): ReadonlyArray<Item> => [
	{ id: "acct-w1", title: "Consolidated Intercontinental Freight & Logistics Holdings (Europe) GmbH", values: { stage: "proposal", owner: "lena", seats: 25_000, arr: 12_345_678.9, renews: time.day("2027-01-20") } },
	{ id: "acct-w2", title: "Q", values: { stage: "trial", owner: "sam", seats: 1, arr: 0, renews: time.day("2026-12-01") } },
	{ id: "acct-w3", title: "株式会社サンプル商事", values: { stage: "won", owner: "lena", seats: 1_000_000, arr: 1_000_000_000, renews: time.day("2027-03-01") } },
]

/** The worst case's pages: the sample's, then the odd ones, the deep chain and the many. */
export const worstPages = (time: SampleTime): ReadonlyArray<Page> => [...pagesSeed(time), ...odd, ...deep, ...many]

export const worstCollections = (time: SampleTime): Readonly<Record<string, Collection>> => {
	const sample = collectionsSeed(time)
	return { ...sample, accounts: { ...sample.accounts!, title: "Accounts — Konsolidierte Benachrichtigungseinstellungen (EMEA, APAC, LATAM)", items: [...accounts(time), ...sample.accounts!.items] } }
}

export const worstThreads = (time: SampleTime): ReadonlyArray<CommentThread> => threadsSeed(time).map((thread) => thread.id !== "c-resolve" ? thread : {
	...thread,
	comments: [
		...thread.comments,
		{ id: "cw1", actor: { id: "aleksandra", name: "Aleksandra Wiśniewska-Kowalczyk", kind: "person" }, at: time.instant("2026-11-30T12:30:00.000Z"), body: `Flag them. See ${longUrl} and ask ${longEmail}.`, reactions: [{ emoji: "👀", count: 1284, mine: false, names: ["Jo"] }] },
		{ id: "cw2", actor: { id: "j", name: "J", kind: "person" }, at: time.instant("2026-11-30T12:31:00.000Z"), body: "ok" },
		{ id: "cw3", actor: { id: "noor", name: "نور الهدى عبد الرحمن", kind: "person" }, at: time.instant("2026-11-30T12:32:00.000Z"), body: "أوافق على ذلك." },
	],
})

export const worstSharing: Sharing = {
	...sharingSeed,
	entries: [
		...sharingSeed.entries,
		{ id: "aleksandra", name: "Aleksandra Wiśniewska-Kowalczyk", detail: longEmail, kind: "person", role: "comment" },
		{ id: "noor", name: "نور الهدى عبد الرحمن", detail: "noor@oakline.example", kind: "person", role: "view" },
		{ id: "everyone", name: "Customer Escalations & Benachrichtigungseinstellungen (EMEA)", detail: "1,284 members", kind: "group", role: "edit", source: "From Customer Escalations & Benachrichtigungseinstellungen (EMEA)" },
	],
}

export const worstTeamspaces: ReadonlyArray<Teamspace> = teamspacesSeed.map((t) => t.id !== "t-eng" ? t : {
	...t, name: "Engineering, Infrastructure & Benachrichtigungseinstellungen", description: `How we build, ship and keep it running. Questions go to ${longEmail}.`,
})

export const worstTrash = (time: SampleTime) => [
	...trashSeed(time),
	{ page: page("p-w-trash", longFile, "p-eng"), children: [], deletedAt: time.instant("2026-11-30T13:00:00.000Z") },
]
