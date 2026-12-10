import type { ChannelThread, Entry, MemoryEntry } from "../domain/Bot.ts"
import { seed, type State } from "./seed.ts"

// The edge cases and an empty team, beside the sample in seed.ts: names and roles far longer than a
// row, one unbroken word, emoji built from several (a family, a flag, skin tones), and Arabic and
// Hebrew among the English, in names, messages and memory. The empty case is the primary bot alone,
// with nothing said, remembered or run. Delete it with seed.ts.

const longWord = "Benachrichtigungseinstellungssynchronisierungsdienstkonfigurationsüberprüfung"
const longUrl = "https://wholesale.northfield-coffee-roasters.example/orders/2026/12/export?format=csv&include=line-items,refunds,adjustments&tenant=northfield"
const family = "👩‍👩‍👧‍👦"

const renamed: Readonly<Record<string, { readonly name: string; readonly role: string; readonly status: string }>> = {
	juno: { name: "Juno", role: "Chief of staff for the wholesale, retail, café and online-shop teams across three cities", status: `Handed ${longWord} to Otto. ${longUrl}` },
	sol: { name: `Sol ${family}🏳️‍🌈`, role: "Morning briefing 👋🏽", status: "Briefing sent ✅ — wholesale is down 12% 📉, the café is up 4% 📈." },
	wren: { name: "رين", role: "بحث الأسعار", status: "قارنت أسعار ثمانية محامص قريبة. نحن في المنتصف بسعر 19.50 دولار." },
	pip: { name: "פיפ", role: "תוכן ורשתות", status: "הפוסט של יום שני מוכן ומחכה לאישור שלך." },
	otto: { name: "Otto Bartholomew-Fitzgerald von Wisniewska-Kowalczyk", role: longWord, status: `Reorder for Guji is waiting on ${longWord}.` },
}

const said = (now: number): ReadonlyArray<Entry> => {
	const at = (minutes: number) => new Date(now - minutes * 60_000).toISOString()
	return [
		{ _tag: "Person", id: "w1", at: at(30), mentions: [], text: `Can you check ${longWord} and the export at ${longUrl}?` },
		{ _tag: "Reply", id: "w2", from: "juno", at: at(29), status: "done", text: `Checked. ${family} The export link works; ${longWord} is set for all three cities. 🇯🇵🇧🇷🏴󠁧󠁢󠁳󠁣󠁴󠁿` },
		{ _tag: "Person", id: "w3", at: at(20), mentions: [], text: "اطلب من رين مقارنة الأسعار مرة أخرى يوم الاثنين، and tell Pip in English." },
		{ _tag: "Reply", id: "w4", from: "juno", at: at(19), status: "done", text: "حسناً. I've asked Wren (رين) for Monday, and told Pip (פיפ)." },
	]
}

const remembered = (now: number): ReadonlyArray<MemoryEntry> => {
	const at = (minutes: number) => new Date(now - minutes * 60_000).toISOString()
	return [
		{ id: "w-m1", text: `Bea signs off on anything sent to ${longUrl} before it goes out.`, state: "remembered", group: "How Bea works with the wholesale, retail, café and online-shop teams", savedAt: at(60) },
		{ id: "w-m2", text: `${longWord} stays on for every tenant.`, state: "proposed", savedAt: at(50) },
		{ id: "w-m3", text: "العملاء في دبي يفضلون التوصيل صباحاً.", state: "remembered", group: "العملاء", savedAt: at(40) },
		{ id: "w-m4", text: `Team photo order: ${family}🏳️‍🌈👋🏽 left to right.`, state: "remembered", savedAt: at(30) },
	]
}

/** Team chat at its worst: a post that's one long word and a link, one in Arabic, an app with an emoji name, and a full channel name. */
const threads = (now: number): ReadonlyArray<ChannelThread> => {
	const at = (minutes: number) => new Date(now - minutes * 60_000).toISOString()
	const ran = { state: "ran" as const, label: "Ran with nobody to ask", why: "An app posted it, so nobody could answer a card. Your team doesn't require review, so Otto went ahead." }
	return [
		{
			id: "w-thread-long", channel: "roastery", at: at(5), from: `Roastery sheet ${family}`, app: true, text: `@Otto ${longWord} is under 20 kg. Reorder from ${longUrl} before Friday.`,
			reply: `Ordered from ${longUrl}: 6 bags, $3,920.40, arriving Monday. ${longWord} is set for all three cities.`,
			action: { title: `Order 6 bags of ${longWord}`, tool: "supplier.order", fields: [{ label: "Supplier", value: longWord }, { label: "Link", value: longUrl }, { label: "Total", value: "$3,920.40" }] },
			outcome: ran,
		},
		{
			id: "w-thread-rtl", channel: "roastery", at: at(25), from: "ليلى حداد", text: "@Otto اطلب ٤ أكياس من البن الإثيوبي للمقاهي، من فضلك.",
			reply: "٤ أكياس من البن الإثيوبي بسعر 2,184.00 دولار. وافقي على الطلب هنا وسأرسله.",
			action: { title: "طلب ٤ أكياس من البن الإثيوبي", tool: "supplier.order", fields: [{ label: "Total", value: "$2,184.00" }] },
			outcome: { state: "waiting", label: "Waiting on ليلى حداد", why: "The card waits in the thread for ليلى حداد, who asked." },
		},
	]
}

/** The edge cases: the sample, with long, emoji and right-to-left names, messages, memory, team chat, routines, reports, pages, members and activity. */
export const worstSeed = (now: number): State => {
	const base = seed(now)
	const juno = base.sessions["juno"]!
	const [routine, ...routines] = base.routines
	const [report, ...reports] = base.reports
	const [page, ...pages] = base.pages
	const [entry, ...activity] = base.activity
	return {
		...base,
		bots: base.bots.map((b) => {
			const named = renamed[b.id] === undefined ? b : { ...b, ...renamed[b.id] }
			return b.id === "otto" ? { ...named, threads: [...threads(now), ...(b.threads ?? [])] } : named
		}),
		sessions: { ...base.sessions, juno: { ...juno, entries: [...juno.entries, ...said(now)] } },
		memory: { ...base.memory, juno: [...remembered(now), ...(base.memory["juno"] ?? [])] },
		routines: routine === undefined ? routines : [{ ...routine, name: `Every weekday morning before the cafés open, check ${longWord}`, instruction: `Check ${longWord} at ${longUrl} and tell me ${family} what changed, in English and العربية.` }, ...routines],
		reports: report === undefined ? reports : [{ ...report, title: `${longWord}: what changed overnight across the wholesale, retail, café and online-shop teams`, summary: `${longUrl} ${family} The export works; ${longWord} is set.` }, ...reports],
		pages: page === undefined ? pages : [{ ...page, title: `${longWord} ${family}`, summary: `Kept from ${longUrl}.` }, ...pages],
		activity: entry === undefined ? activity : [{ ...entry, target: { label: `${longWord} · ${longUrl}` } }, ...activity],
		admin: {
			...base.admin,
			members: [...base.admin.members, { id: "w-long", name: "Maximiliane Alexandra von Hohenzollern-Sigmaringen", kind: "person", email: `maximiliane.alexandra.von.hohenzollern-sigmaringen@${longWord.toLowerCase()}.example`, role: "member" }, { id: "w-rtl", name: "ليلى حداد", kind: "person", email: "layla@northfield.example", role: "admin" }],
		},
	}
}

/** An empty team: the primary bot alone, with nothing said, remembered, run or kept. */
export const emptySeed = (now: number): State => {
	const base = seed(now)
	const primary = base.bots.filter((b) => b.primary).map(({ activity: _, ...b }) => ({ ...b, unread: false, status: "Ready when you are." }))
	const ids = new Set(primary.map((b) => b.id))
	return {
		...base,
		bots: primary,
		sessions: Object.fromEntries(Object.entries(base.sessions).filter(([id]) => ids.has(id)).map(([id, s]) => [id, { ...s, entries: [], running: false }])),
		groups: [], groupSessions: {}, routines: [], reports: [], pages: [], shelf: [], activity: [],
		memory: Object.fromEntries([...ids].map((id) => [id, []])),
		skills: Object.fromEntries([...ids].map((id) => [id, []])),
		secrets: Object.fromEntries([...ids].map((id) => [id, []])),
	}
}
