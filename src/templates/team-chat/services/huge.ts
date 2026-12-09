import type { ChannelMessage } from "../../../Channel.core.ts"
import type { MessageAttachment } from "../../../Conversation.core.ts"
import type { Conversation, Person } from "../domain/Chat.ts"
import * as seed from "./seed.ts"

// The huge sample, for checking the chat holds up at scale: #firehose with 50,000 messages and its
// "New" line 1,500 back, a 2,000-reply thread, a message with 50 files (big pictures, video, a 2 GB
// archive), 500 more channels and 300 DMs in the sidebar, and three people typing and posting while the reader
// looks. Generated the same way every time.

const firehose = "firehose"
const COUNT = 50_000
const REPLIES = 2_000
const CHANNELS = 500
const DMS = 300
const start = Date.parse("2026-06-01T08:00:00.000Z")
const crowd = [seed.ben, seed.mira, seed.dana, seed.priya, seed.theo, seed.me] as const
const actorOf = (p: Person) => ({ id: p.id, name: p.name, kind: p.kind })

const lines = [
	"Deploy of api-gateway finished in 4m 12s.",
	"Can someone look at the flaky checkout test? It failed twice on main.",
	"Shipped the new empty states. Screenshots in the thread.",
	"Retro notes are up. Three actions, owners assigned.",
	"👍",
	"Looking into it now.",
	"The p95 on search went from 180 ms to 240 ms after the index change. Rolling back while we dig in.",
	"Here's the plan for the migration:\n\n1. Dual-write for a week\n2. Backfill old rows\n3. Switch reads\n4. Drop the old table",
	"```\nERROR ledger.sync: timeout after 30000ms (shard 7)\n  at retry (sync.ts:88)\n```",
	"Docs: https://docs.northwind.dev/runbooks/ledger",
	"Pneumonoultramicroscopicsilicovolcanoconiosis-level-long-identifier-in-a-log-line-that-never-breaks",
	"مرحبا بالجميع، الإصدار جاهز للمراجعة",
	"👩‍👩‍👧‍👦🧑🏽‍💻🏳️‍🌈",
]

const bodyOf = (i: number) => {
	if (i % 997 === 0) return `@${seed.me.name} can you take a look at this one?`
	const base = lines[(i * 7) % lines.length]!
	return i % 13 === 0 ? `${base} ${base}` : base
}

const message = (i: number): ChannelMessage => ({
	id: `fh-${i + 1}`,
	actor: actorOf(crowd[(i * 5 + (i >> 3)) % crowd.length]!),
	at: new Date(start + i * 4 * 60_000).toISOString(),
	body: bodyOf(i),
})

/** A picture as a data URL of `width` by `height` pixels, so the sample works offline. */
const picture = (width: number, height: number, hue: number) =>
	`data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="${width}" height="${height}" fill="hsl(${hue} 60% 55%)"/><circle cx="${width / 2}" cy="${height / 2}" r="${Math.min(width, height) / 3}" fill="white" opacity=".6"/></svg>`)}`

const files = (): ReadonlyArray<MessageAttachment> => Array.from({ length: 50 }, (_, i): MessageAttachment => {
	const n = i + 1
	if (i % 5 === 0) {
		const [width, height] = i % 10 === 0 ? [8000, 6000] : [1200, 4800]
		return { id: `file-${n}`, name: `photo-${n}.png`, type: "image/png", size: 24_000_000 + i * 1_000, href: picture(width, height, i * 7), width, height }
	}
	if (i % 5 === 1) return { id: `file-${n}`, name: `screen-recording-${n}.mp4`, type: "video/mp4", size: 480_000_000 + i, href: `#video-${n}`, preview: picture(1920, 1080, 200 + i), width: 1920, height: 1080 }
	if (i === 2) return { id: `file-${n}`, name: "full-database-export-2026-06-01.tar.gz", type: "application/gzip", size: 2_147_483_648 }
	if (i % 5 === 3) return { id: `file-${n}`, name: `quarterly-report-${n}-with-a-very-long-name-that-goes-on-and-on.pdf`, type: "application/pdf", size: 3_400_000 + i }
	return { id: `file-${n}`, name: `notes-${n}.unknownext`, size: 1_024 * n }
})

/** The message with 50 files, the message the long thread hangs off, and where the reader stopped reading. */
export const hugeIds = { files: `fh-${COUNT - 8}`, thread: `fh-${COUNT - 4}`, lastRead: `fh-${COUNT - 1_500}` }

export const hugeChannel = (): ReadonlyArray<ChannelMessage> => {
	const list = Array.from({ length: COUNT }, (_, i) => message(i))
	const at = COUNT - 9
	list[at] = { ...list[at]!, body: "Everything from the offsite: photos, recordings and the export.", attachments: files() }
	return list
}

export const hugeThread = (): ReadonlyArray<ChannelMessage> => Array.from({ length: REPLIES }, (_, i): ChannelMessage => ({
	id: `fh-reply-${i + 1}`,
	actor: actorOf(crowd[(i * 3) % crowd.length]!),
	at: new Date(start + (COUNT - 4) * 4 * 60_000 + (i + 1) * 20_000).toISOString(),
	body: bodyOf(i + 7),
}))

const firstNames = ["Aiyana", "Bartholomew", "Chen", "Dmitri", "Émilie", "Fatima", "Søren", "Zoë", "Oluwaseun", "Nguyễn", "Ingrid", "Mateus", "ليلى", "נועה"]
const lastNames = ["Okonkwo", "Featherstonehaugh-Worthington", "Ishikawa", "Haddad", "Kowalczyk", "Van der Berg", "حداد", "כהן", "Andersson", "Ramírez"]
const statuses = [{ emoji: "🧑🏽‍💻", text: "Heads down until the release is out, then on call for the rest of the week" }, { emoji: "🏳️‍🌈", text: "Pride month" }, { emoji: "🌴", text: "Away" }]

/** The people the reader has a DM with: long names, accents, Arabic and Hebrew, statuses with joined emoji. */
const hugePeople: ReadonlyArray<Person> = Array.from({ length: DMS }, (_, i): Person => ({
	id: `p-${i + 1}`,
	name: `${firstNames[i % firstNames.length]!} ${lastNames[(i * 3) % lastNames.length]!}${i % 25 === 0 ? " Alexandrovna-Montgomery-Smythe" : ""}`,
	kind: "person",
	presence: (["active", "away", "dnd", "offline"] as const)[i % 4]!,
	...(i % 5 === 0 ? { status: statuses[i % statuses.length]! } : {}),
}))

/** #firehose, then 500 more channels with a few messages each; some unread, a few mentioning the reader. */
export const hugeConversations = (members: ReadonlyArray<string>): {
	readonly conversations: ReadonlyArray<Conversation>
	readonly messages: Readonly<Record<string, ReadonlyArray<ChannelMessage>>>
	readonly lastRead: Readonly<Record<string, string | null>>
	readonly people: ReadonlyArray<Person>
} => {
	const channels = Array.from({ length: CHANNELS }, (_, i): Conversation => ({
		id: `ch-${i + 1}`,
		name: i % 50 === 0 ? `team-${i + 1}-platform-reliability-and-developer-experience-emea` : `team-${i + 1}`,
		kind: i % 9 === 0 ? "private" : "public",
		members,
		memberCount: 3 + (i % 400),
	}))
	const messages = Object.fromEntries(channels.map((c, i) => [c.id, Array.from({ length: 3 }, (_, j): ChannelMessage => ({
		id: `${c.id}-${j + 1}`,
		actor: actorOf(crowd[(i + j) % (crowd.length - 1)]!),
		at: new Date(start + (i * 3 + j) * 60_000).toISOString(),
		body: j === 2 && i % 37 === 0 ? `@${seed.me.name} ${lines[i % lines.length]!}` : lines[(i + j) % lines.length]!,
	}))]))
	const lastRead = Object.fromEntries(channels.map((c, i) => [c.id, i % 4 === 0 ? `${c.id}-1` : `${c.id}-3`]))
	const dms = hugePeople.map((p): Conversation => ({ id: `dm-${p.id}`, name: p.name, kind: "dm", members: [seed.me.id, p.id], memberCount: 2 }))
	const said = Object.fromEntries(dms.map((c, i) => [c.id, Array.from({ length: 2 }, (_, j): ChannelMessage => ({
		id: `${c.id}-${j + 1}`,
		actor: j === 0 ? actorOf(seed.me) : actorOf(hugePeople[i]!),
		at: new Date(start + (i * 2 + j) * 90_000).toISOString(),
		body: lines[(i + j * 5) % lines.length]!,
	}))]))
	return {
		conversations: [{ id: firehose, name: firehose, kind: "public", topic: "Everything, all the time.", members, memberCount: 2_400 }, ...channels, ...dms],
		messages: { ...messages, ...said },
		people: hugePeople,
		lastRead: { ...lastRead, ...Object.fromEntries(dms.map((c, i) => [c.id, i % 6 === 0 ? `${c.id}-1` : `${c.id}-2`])), [firehose]: hugeIds.lastRead },
	}
}

/** Who types and posts while the reader looks: three people at once. */
export const hugeTypists = [seed.ben, seed.mira, seed.dana].map(actorOf)
export const hugeChannelId = firehose
