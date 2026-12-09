import { fromMarkdown } from "../../../Blocks.ts"
import type { ChannelMessage, SidebarSection, LinkPreview } from "../../../Channel.core.ts"
import type { CallState, Conversation, Person, ScheduledMessage } from "../domain/Chat.ts"
import type { CanvasDoc, ChannelListDoc } from "../domain/ChannelTools.ts"
import type { NotificationPrefs } from "../domain/Notifications.ts"
import type { WorkspaceAdmin } from "../domain/Settings.ts"
import { defaultAppearance, defaultPersonal } from "../../../domain/Appearance.ts"

// Northwind Labs, the sample workspace the in-memory service starts from: about sixty people, the
// twelve channels a product company keeps open all day, DMs and a group DM, threads, two agents
// (Scout answers from the workspace, Dispatch files follow-ups), a CI bot, a standup bot, a calendar
// bot and a lunch poll, two scheduled messages, and a canvas and a list in #launch-q3. Times are
// written against Monday 13:45 UTC, where the sample clock starts. Delete this file once
// your backend serves real conversations.

export const workspaceName = "Northwind Labs"

const person = (id: string, name: string, title: string, timeZone: string, presence: Person["presence"], status?: Person["status"]): Person => ({
	id, name, kind: "person", title, timeZone, presence, ...(status === undefined ? {} : { status }),
})

export const me = person("maya", "Maya Chen", "Product designer", "America/Los_Angeles", "active")
export const ben = person("ben", "Ben Okafor", "Platform engineer", "Europe/Lisbon", "away", { emoji: "📍", text: "Lisbon (UTC+0)" })
export const mira = person("mira", "Mira Patel", "Design lead", "America/New_York", "active", { emoji: "🎧", text: "Heads down", until: "2026-11-30T16:00:00.000Z" })
export const dana = person("dana", "Dana Ruiz", "Engineering manager", "America/Chicago", "active")
export const theo = person("theo", "Theo Grant", "Product marketing", "Europe/London", "away", { emoji: "🌴", text: "OOO until Mon" })
export const priya = person("priya", "Priya Nair", "Product manager", "Asia/Kolkata", "active")
export const sam = person("sam", "Sam Lee", "Customer support", "America/Denver", "offline")
export const lena = person("lena", "Lena Fischer", "Illustrator, Studio Brava", "Europe/Berlin", "active")

const app = (id: string, name: string, title: string): Person => ({ id, name, kind: "integration", title, presence: "active" })
export const ci = app("ci", "CI", "Builds and deploys")
export const standup = app("standup", "Standup", "Asks the daily questions")
export const calendar = app("calendar", "Calendar", "Meeting reminders")
export const lunch = app("lunch", "Lunch Poll", "Polls")
export const reminderApp = app("reminders", "Reminders", "Your reminders")

export const rosa = person("rosa", "Rosa Alvarez", "Account executive", "America/New_York", "active")
export const jonas = person("jonas", "Jonas Berg", "Recruiter", "Europe/Stockholm", "away")

const agent = (id: string, name: string, title: string): Person => ({ id, name, kind: "agent", title, presence: "active" })
/** Answers questions from what the workspace has written: messages, canvases and lists. */
export const scout = agent("scout", "Scout", "Answers from your workspace")
/** Turns talk into follow-ups: list items, reminders and recaps. */
export const dispatch = agent("dispatch", "Dispatch", "Files follow-ups and recaps")

export const people: ReadonlyArray<Person> = [me, ben, mira, dana, theo, priya, sam, lena, rosa, jonas, scout, dispatch, ci, standup, calendar, lunch, reminderApp]

const ids = (...ps: ReadonlyArray<Person>) => ps.map((p) => p.id)

/** Who may do what, who's invited, and the teams people mention to reach a group at once. */
export const admin: WorkspaceAdmin = {
	members: [
		...[me, ben, mira, dana, theo, priya, sam, rosa, jonas, lena].map((p) => ({
			id: p.id, name: p.name, kind: "person" as const, email: `${p.id}@northwind.example`,
			role: p.id === dana.id ? "owner" : p.id === me.id || p.id === ben.id ? "admin" : p.id === lena.id ? "guest" : "member",
		})),
		...[scout, dispatch].map((p) => ({ id: p.id, name: p.name, kind: "agent" as const, role: "member" })),
	],
	invitations: [
		{ id: "invite-ana", email: "ana@studiobrava.example", role: "guest", sent: "Sent Nov 27 by Maya" },
		{ id: "invite-kofi", email: "kofi@northwind.example", role: "member", sent: "Sent Nov 18 by Dana", expired: true },
	],
	teams: [
		{ id: "design", name: "Design", members: ids(me, mira, theo) },
		{ id: "platform", name: "Platform", members: ids(ben, dana, sam) },
		{ id: "launch", name: "Launch crew", members: ids(me, priya, lena, theo) },
	],
	appearance: defaultAppearance,
	personal: defaultPersonal,
}
const everyone = ids(me, ben, mira, dana, theo, priya, sam)

export const conversations: ReadonlyArray<Conversation> = [
	{ id: "general", name: "general", kind: "public", topic: "Company-wide news and questions. Everyone's here.", members: everyone, memberCount: 58 },
	{ id: "announcements", name: "announcements", kind: "public", topic: "Big news only. Replies go in threads.", readOnly: true, members: everyone, memberCount: 58 },
	{ id: "design-crit", name: "design-crit", kind: "public", topic: "Post work in progress. Be kind, be specific.", members: ids(me, mira, theo, dana, priya, ben), memberCount: 14 },
	{ id: "eng-platform", name: "eng-platform", kind: "public", topic: "Builds, deploys, and the infra that runs them. On call: Ben.", members: ids(me, ben, dana, sam), memberCount: 23 },
	{ id: "launch-q3", name: "launch-q3", kind: "private", topic: "Q3 launch on September 18. Shared with Studio Brava.", members: ids(me, priya, lena, mira, theo, dana), memberCount: 9 },
	{ id: "incidents", name: "incidents", kind: "public", topic: "Something broken for customers? Post here first.", members: everyone, memberCount: 31 },
	{ id: "random", name: "random", kind: "public", topic: "Dogs, lunch, croissants.", members: everyone, memberCount: 52 },
	{ id: "customer-feedback", name: "customer-feedback", kind: "public", topic: "What customers ask for, in their words.", members: ids(me, sam, priya, theo, rosa), memberCount: 17 },
	{ id: "product-roadmap", name: "product-roadmap", kind: "public", topic: "What we're building next quarter, and why.", members: ids(me, priya, dana, mira, ben), memberCount: 26 },
	{ id: "sales-deals", name: "sales-deals", kind: "public", topic: "Deals in flight. Ask before you discount.", members: ids(me, rosa, priya, theo), memberCount: 12 },
	{ id: "hiring", name: "hiring", kind: "private", topic: "Open roles, loops and offers. Keep it in here.", members: ids(me, jonas, dana, mira), memberCount: 7 },
	{ id: "office-lisbon", name: "office-lisbon", kind: "public", topic: "The Lisbon office: desks, visits, pastéis.", members: ids(me, ben, theo), memberCount: 11 },
	// done with: out of the sidebar, under Archived in Channels
	{ id: "offsite-2026", name: "offsite-2026", kind: "public", topic: "The October offsite in Sintra.", archived: true, members: ids(me, priya, ben, theo), memberCount: 34 },
	// public channels the reader isn't in: they find them by browsing
	{ id: "data-science", name: "data-science", kind: "public", topic: "Models, notebooks and the numbers behind them.", members: ids(sam, jonas), memberCount: 19 },
	{ id: "support-escalations", name: "support-escalations", kind: "public", topic: "Tickets that need an engineer today.", members: ids(ben, rosa, sam), memberCount: 27 },
	{ id: "book-club", name: "book-club", kind: "public", topic: "One book a month. Spoilers go in threads.", members: ids(priya, rosa), memberCount: 8 },
	{ id: "dm-ben", name: ben.name, kind: "dm", members: ids(me, ben), memberCount: 2 },
	{ id: "dm-mira", name: mira.name, kind: "dm", members: ids(me, mira), memberCount: 2 },
	{ id: "group-review", name: "Mira Patel, Dana Ruiz", kind: "group", members: ids(me, mira, dana), memberCount: 3 },
	{ id: "dm-theo", name: theo.name, kind: "dm", members: ids(me, theo), memberCount: 2 },
	{ id: "agent-scout", name: scout.name, kind: "app", topic: scout.title, members: ids(me, scout), memberCount: 2 },
	{ id: "agent-dispatch", name: dispatch.name, kind: "app", topic: dispatch.title, members: ids(me, dispatch), memberCount: 2 },
	{ id: "app-ci", name: ci.name, kind: "app", members: ids(me, ci), memberCount: 2 },
	{ id: "app-standup", name: standup.name, kind: "app", members: ids(me, standup), memberCount: 2 },
]

/** Which person a DM is with: drives its face and presence. */
export const dmPerson: Readonly<Record<string, string>> = {
	"dm-ben": "ben", "dm-mira": "mira", "dm-theo": "theo", "app-ci": "ci", "app-standup": "standup", "agent-scout": "scout", "agent-dispatch": "dispatch",
}

/** The sidebar's sections, in order; the reader can fold them and move rows between them. */
export const sections: ReadonlyArray<Pick<SidebarSection, "id" | "label" | "collapsed"> & { readonly rows: ReadonlyArray<string> }> = [
	{ id: "starred", label: "Starred", rows: ["design-crit"] },
	{ id: "launch", label: "Launch", rows: ["launch-q3", "incidents"] },
	{ id: "channels", label: "Channels", rows: ["general", "announcements", "eng-platform", "product-roadmap", "customer-feedback", "sales-deals", "hiring", "office-lisbon", "random"] },
	{ id: "dms", label: "Direct messages", rows: ["dm-ben", "group-review", "dm-mira", "dm-theo"] },
	{ id: "agents", label: "Agents", rows: ["agent-scout", "agent-dispatch"] },
	{ id: "apps", label: "Apps", rows: ["app-ci", "app-standup"] },
]

/** A small picture as a data URL, so the sample works offline. */
const art = (label: string, hue: number) =>
	`data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue} 70% 62%)"/><stop offset="1" stop-color="hsl(${(hue + 50) % 360} 70% 38%)"/></linearGradient></defs><rect width="640" height="400" fill="url(#g)"/><rect x="56" y="64" width="528" height="56" rx="12" fill="white" opacity=".9"/><rect x="56" y="148" width="250" height="188" rx="14" fill="white" opacity=".75"/><rect x="334" y="148" width="250" height="188" rx="14" fill="white" opacity=".55"/><text x="76" y="101" font-family="system-ui,sans-serif" font-size="22" font-weight="600" fill="#18181b">${label}</text></svg>`)}`

/** What the sample knows about the links people paste. */
export const unfurls: Readonly<Record<string, LinkPreview>> = {
	"https://design.northwind.dev/files/pricing-v4": {
		url: "https://design.northwind.dev/files/pricing-v4",
		site: "Northwind Design",
		title: "Pricing v4: mobile",
		description: "Comparison table with sticky plan names, three breakpoints, and the annual toggle.",
		image: art("Pricing v4", 250),
	},
	"https://status.northwind.dev/incidents/1142": {
		url: "https://status.northwind.dev/incidents/1142",
		site: "Northwind Status",
		title: "Delayed sign-in emails (resolved)",
		description: "Between 08:10 and 08:25 UTC some sign-in emails arrived late.",
	},
	"https://docs.northwind.dev/launch/q3": {
		url: "https://docs.northwind.dev/launch/q3",
		site: "Northwind Docs",
		title: "Q3 launch plan",
		description: "Dates, owners and the press plan for the September 18 launch.",
	},
}

/** The preview for a link the sample doesn't know: its host, as the title. */
export const unfurlOf = (url: string): LinkPreview | undefined => {
	const known = unfurls[url]
	if (known !== undefined) return known
	try {
		const parsed = new URL(url)
		return { url, site: parsed.hostname.replace(/^www\./u, ""), title: decodeURIComponent(parsed.pathname.split("/").filter((p) => p !== "").at(-1) ?? parsed.hostname).replaceAll("-", " ") }
	} catch {
		return undefined
	}
}

type Seed = Omit<ChannelMessage, "replies" | "mentioned"> & { readonly reactedBy?: Readonly<Record<string, ReadonlyArray<string>>> }

const msg = (id: string, who: Person, when: string, body: string, extra: Partial<Seed> = {}): Seed => ({
	id, actor: { id: who.id, name: who.name, kind: who.kind }, at: when, body, ...extra,
})

const names = (...ps: ReadonlyArray<Person>) => ps.map((p) => p.name)

// #random's months of small talk, so a long history pages in as the reader scrolls back
const smallTalk = [
	"Anyone up for lunch at the noodle place?", "The coffee machine on 3 is fixed ☕", "Who has the spare HDMI adapter?",
	"Friday quiz is at 4. Teams of three.", "Found someone's blue umbrella in room B.", "Reminder: plants need water on Mondays 🌱",
	"New board games in the lounge.", "The bike rack has room again.", "Cake in the kitchen, first come first served 🎂",
	"Recommendations for a podcast on the commute?", "The lift on the left is slow today.", "Sunset from the roof was something else.",
]
const randomBacklog: ReadonlyArray<Seed> = Array.from({ length: 140 }, (_, i) => {
	const who = [theo, ben, dana, priya, mira][i % 5]!
	// every half day or so, from early October to just before the newest
	const at = new Date(Date.UTC(2026, 9, 1, 9) + i * 9 * 3_600_000).toISOString()
	return msg(`random-old-${i + 1}`, who, at, smallTalk[(i * 7) % smallTalk.length]!)
})

export const messages: Readonly<Record<string, ReadonlyArray<Seed>>> = {
	general: [
		msg("general-1", dana, "2026-11-27T16:02:00.000Z", "Reminder: the office closes at noon Thursday for the holiday party. Please ship nothing risky Wednesday afternoon 🙏", {
			reactedBy: { "👍": names(ben, mira, theo, priya, sam, lena), "🙏": names(ben, priya) },
		}),
		msg("general-2", standup, "2026-11-30T09:00:00.000Z", "", {
			card: { title: "Monday standup", text: "What did you finish, what's next, and is anything in your way?", tone: "info",
				actions: [{ id: "answer-standup", label: "Answer", primary: true }], footer: "6 of 14 answered" },
		}),
		msg("general-3", priya, "2026-11-30T09:15:00.000Z", "Welcome @Lena Fischer from Studio Brava! She's drawing the Q3 launch visuals. Say hi in #launch-q3 👋", {
			reactedBy: { "👋": names(ben, mira, dana, theo, sam), "🎉": names(dana, mira) },
		}),
		msg("general-4", lunch, "2026-11-30T12:40:00.000Z", "", {
			card: { title: "Team lunch on Wednesday", text: "Pick one. The poll closes Tuesday at noon.", tone: "neutral",
				actions: [{ id: "vote-tacos", label: "🌮 Tacos · 5" }, { id: "vote-ramen", label: "🍜 Ramen · 8" }, { id: "vote-salad", label: "🥗 Salads · 2" }],
				footer: "15 votes" },
		}),
		msg("general-5", dana, "2026-11-30T13:20:00.000Z", "Heads up: the third-floor Wi-Fi gets swapped this afternoon. Expect a few drops around 3."),
	],
	announcements: [
		msg("announcements-1", dana, "2026-11-26T17:00:00.000Z", "The Q3 launch date is set: **September 18**. Plans and owners are in #launch-q3.", {
			reactedBy: { "🚀": names(ben, mira, theo, priya, sam, lena, me) },
		}),
		msg("announcements-2", priya, "2026-11-30T10:00:00.000Z", "The new expense policy is live. In short: meals under $40 need no receipt.", {
			attachments: [{ id: "policy", name: "Expense-policy-2026-v3.pdf", size: 412_000, type: "application/pdf", href: "#" }],
			reactedBy: { "✅": names(ben, dana, theo) },
		}),
	],
	"design-crit": [
		msg("design-crit-1", mira, "2026-11-27T15:10:00.000Z", "Pricing page v4 is up for crit. Focus on the comparison table, please.", {
			attachments: [
				{ id: "pricing", name: "pricing-v4-desktop.png", size: 1_240_000, type: "image/png", href: art("Pricing v4", 250), width: 640, height: 400 },
				{ id: "pricing-mobile", name: "pricing-v4-mobile.png", size: 610_000, type: "image/png", href: art("Pricing v4, phone", 280), width: 640, height: 400 },
			],
		}),
		msg("design-crit-2", theo, "2026-11-27T15:42:00.000Z", "Final copy for the pricing page? Draft attached.", {
			attachments: [{ id: "copy", name: "Pricing copy - final - v7 (Theo's edits).docx", size: 86_000, type: "application/msword", href: "#" }],
			reactedBy: { "👍": names(mira, ben, priya, dana) },
		}),
		msg("design-crit-3", me, "2026-11-30T09:40:00.000Z", "The table feels dense on a phone. What if the plan names stick while you scroll?", {
			attachments: [{ id: "dense-table", name: "table-on-a-phone.png", size: 380_000, type: "image/png", href: art("Table on a phone", 320), width: 640, height: 400 }],
			reactedBy: { "👀": names(mira, dana), "💯": names(theo) },
		}),
		msg("design-crit-4", mira, "2026-11-30T11:05:00.000Z", "@Maya Chen love it. Can you mock the sticky header for tomorrow's review?"),
		msg("design-crit-5", mira, "2026-11-30T11:06:00.000Z", "Here's the file: https://design.northwind.dev/files/pricing-v4", { pinned: true }),
		msg("design-crit-6", calendar, "2026-11-30T13:35:00.000Z", "", {
			card: { title: "Design review starts in 10 min", text: "Pricing page v4 · Mira, Dana, Theo, you", tone: "info", actions: [{ id: "join-call", label: "Join", primary: true }] },
		}),
		msg("design-crit-huddle", mira, "2026-11-30T13:41:00.000Z", "Started a huddle"),
	],
	"eng-platform": [
		msg("eng-platform-1", ci, "2026-11-27T18:20:00.000Z", "", {
			card: { title: "Build #1281 passed", tone: "success", fields: [{ label: "Branch", value: "main" }, { label: "Commit", value: "8f2c1d4 Raise the retry budget" }, { label: "Took", value: "6m 12s" }] },
		}),
		msg("eng-platform-2", ben, "2026-11-30T09:30:00.000Z", "Staging deploy failed at migration 0042, rolling back", { reactedBy: { "👀": names(dana, sam, me) } }),
		msg("eng-platform-3", ci, "2026-11-30T09:31:00.000Z", "", {
			card: { title: "Deploy #482 to staging failed", tone: "danger",
				fields: [{ label: "Step", value: "migrate" }, { label: "Error", value: "0042_add_invoice_index: lock timeout" }, { label: "Commit", value: "c41a9e0" }],
				actions: [{ id: "retry-deploy", label: "Retry deploy", primary: true }] },
		}),
		msg("eng-platform-4", ci, "2026-11-30T12:10:00.000Z", "", {
			card: { title: "Build #1284 passed", tone: "success", fields: [{ label: "Branch", value: "fix/0042-lock" }, { label: "Commit", value: "1d07b3f Split the invoice index" }, { label: "Took", value: "5m 48s" }] },
		}),
		msg("eng-platform-5", dana, "2026-11-30T13:30:00.000Z", "Rollback done, staging is green again. Retro tomorrow at 10.", { reactedBy: { "🙌": names(ben, sam) } }),
	],
	"launch-q3": [
		msg("launch-q3-1", priya, "2026-11-27T11:00:00.000Z", "Launch checklist v2 is attached. Owners are in column C. Plan: https://docs.northwind.dev/launch/q3", {
			attachments: [{ id: "checklist", name: "Q3-launch-checklist.xlsx", size: 88_000, type: "application/vnd.ms-excel", href: "#" }],
		}),
		msg("launch-q3-1b", dana, "2026-11-28T15:30:00.000Z", "Legal review of the comparison table is urgent: the pricing copy waits on it. Legal promised it by Thursday."),
		msg("launch-q3-1c", lena, "2026-11-29T10:05:00.000Z", "I'll write the launch post and the press kit once the hero art is final."),
		msg("launch-q3-2", me, "2026-11-30T09:20:00.000Z", "Hero illustration direction is set: we're going with the night-sky version ✨", { reactedBy: { "🎉": names(priya, lena) } }),
		msg("launch-q3-3", lena, "2026-11-30T11:40:00.000Z", "@Maya Chen the hero shots are in the shared folder, two crops each.", {
			attachments: [{ id: "hero", name: "hero-night-sky-crop-a.png", size: 2_300_000, type: "image/png", href: art("Hero, crop A", 230), width: 640, height: 400 }],
		}),
		msg("launch-q3-4", priya, "2026-11-30T13:05:00.000Z", "Press embargo lifts at 9 AM Eastern on the 18th."),
	],
	incidents: [
		msg("incidents-1", sam, "2026-11-29T08:30:00.000Z", "Resolved: sign-in emails were up to 15 minutes late. https://status.northwind.dev/incidents/1142", { reactedBy: { "✅": names(ben, dana, priya) } }),
		msg("incidents-2", sam, "2026-11-30T11:55:00.000Z", "@Maya Chen customers say the upgrade dialog is cut off on tablets. Screenshot in the thread."),
	],
	random: [
		...randomBacklog,
		msg("random-1", theo, "2026-11-27T09:12:00.000Z", "Who left 40 croissants in the kitchen? 🥐🥐🥐"),
		msg("random-2", ben, "2026-11-30T12:30:00.000Z", "🐶"),
		msg("random-3", dana, "2026-11-30T12:31:00.000Z", "🐶🐶🐶"),
	],
	"customer-feedback": [
		msg("customer-feedback-1", sam, "2026-11-30T08:45:00.000Z", "Three customers this week asked for single sign-on on the Team plan."),
		msg("customer-feedback-2", rosa, "2026-11-30T10:12:00.000Z", "Same from Halden Freight on Friday's call: SSO is the blocker for 80 seats."),
		msg("customer-feedback-3", priya, "2026-11-30T10:30:00.000Z", "@Scout how often has SSO on the Team plan come up lately?"),
		msg("customer-feedback-4", scout, "2026-11-30T10:30:30.000Z", "Four times since Friday: three support conversations [1](/c/customer-feedback) and one deal in #sales-deals worth 80 seats [2](/c/customer-feedback). It's on the roadmap draft for next quarter [3](/c/product-roadmap).", {
			reactedBy: { "🙏": names(priya) },
		}),
	],
	"product-roadmap": [
		msg("product-roadmap-1", priya, "2026-11-27T14:00:00.000Z", "Draft for next quarter: SSO on the Team plan, audit log export, and the new pricing page. Comments by Wednesday please."),
		msg("product-roadmap-2", dana, "2026-11-30T09:10:00.000Z", "Platform can take SSO if we push the audit export to the following quarter.", { reactedBy: { "👍": names(priya, ben) } }),
		msg("product-roadmap-3", ben, "2026-11-30T11:20:00.000Z", "SSO estimate is three weeks with two people. The identity provider sandbox is already set up."),
	],
	"sales-deals": [
		msg("sales-deals-1", rosa, "2026-11-28T16:40:00.000Z", "Halden Freight: 80 seats, wants a 15% discount on a two-year term. Thoughts?"),
		msg("sales-deals-2", theo, "2026-11-28T17:05:00.000Z", "Two-year terms get up to 10% without approval. Above that, ask Dana."),
		msg("sales-deals-3", rosa, "2026-11-30T12:50:00.000Z", "They'll sign at 10% if SSO ships before March. 🤞", { reactedBy: { "🤞": names(priya, theo, me) } }),
	],
	"offsite-2026": [
		msg("offsite-2026-1", priya, "2026-10-14T09:00:00.000Z", "Buses leave the office at 8:30 on Thursday. Bring a jacket for the evening."),
		msg("offsite-2026-2", theo, "2026-10-17T18:20:00.000Z", "Photos are in the shared drive. Thanks, everyone. 🙌"),
	],
	hiring: [
		msg("hiring-1", jonas, "2026-11-27T10:00:00.000Z", "Senior product designer: four onsites this week. Loops are on the calendar."),
		msg("hiring-2", jonas, "2026-11-30T09:45:00.000Z", "@Maya Chen can you take the portfolio review for Thursday's candidate?"),
	],
	"office-lisbon": [
		msg("office-lisbon-1", ben, "2026-11-28T08:30:00.000Z", "Desks 4 to 7 are free next week if anyone's visiting."),
		msg("office-lisbon-2", theo, "2026-11-30T08:05:00.000Z", "Pastéis on the kitchen counter, first come first served 🥧"),
		msg("office-lisbon-3", theo, "2026-11-30T09:10:00.000Z", "Bom dia! A máquina de café do terceiro piso voltou a funcionar."),
		msg("office-lisbon-4", ben, "2026-11-30T09:40:00.000Z", "Quem vem ao jantar de equipa na quinta? Reservei mesa para dez no Ramiro."),
	],
	"data-science": [
		msg("data-science-1", sam, "2026-11-29T15:20:00.000Z", "Churn model v3 is up. Precision held, recall up 4 points on the November cohort."),
		msg("data-science-2", jonas, "2026-11-30T09:10:00.000Z", "Can someone sanity-check the trial-to-paid numbers before Thursday's review?"),
	],
	"support-escalations": [
		msg("support-escalations-1", rosa, "2026-11-30T10:40:00.000Z", "Two enterprise customers can't export invoices as PDF since this morning. Who's on it?"),
	],
	"book-club": [
		msg("book-club-1", priya, "2026-11-27T18:00:00.000Z", "December's pick: *The Overstory*. We meet on the 19th."),
	],
	"agent-scout": [
		msg("agent-scout-1", scout, "2026-11-30T08:00:00.000Z", "Hi Maya. Ask me anything the workspace has written down: decisions, owners, dates, who said what. I'll cite the messages I use."),
	],
	"agent-dispatch": [
		msg("agent-dispatch-1", dispatch, "2026-11-30T08:00:00.000Z", "Morning. Mention me in a channel or thread and I'll turn it into a list item or a reminder, or summarize what you missed."),
		msg("agent-dispatch-2", dispatch, "2026-11-30T12:00:00.000Z", "Added to the Launch tracker in #launch-q3: **Upgrade dialog cut off on tablets** (P1, owner Maya). [Open the list](/c/launch-q3)"),
	],
	"dm-ben": [
		msg("dm-ben-1", me, "2026-11-27T17:05:00.000Z", "Thanks for fixing the CSV export!"),
		msg("dm-ben-2", ben, "2026-11-27T17:09:00.000Z", "Anytime 🙂"),
		msg("dm-ben-3", ben, "2026-11-30T13:38:00.000Z", "can you hop on a quick call?"),
	],
	"dm-mira": [
		msg("dm-mira-1", mira, "2026-11-27T13:00:00.000Z", "Sending the crit notes after lunch."),
		msg("dm-mira-2", me, "2026-11-27T13:02:00.000Z", "👍"),
	],
	"group-review": [
		msg("group-review-1", dana, "2026-11-30T10:30:00.000Z", "Can we move the launch review to Wednesday?"),
		msg("group-review-2", mira, "2026-11-30T10:41:00.000Z", "Works for me. Maya?"),
	],
	"dm-theo": [
		msg("dm-theo-1", theo, "2026-11-25T16:00:00.000Z", "Out until Monday. Copy questions can wait, promise."),
	],
	"app-ci": [
		msg("app-ci-1", ci, "2026-11-30T12:10:00.000Z", "", { card: { title: "Your build #1284 passed", tone: "success", fields: [{ label: "Branch", value: "fix/0042-lock" }] } }),
	],
	"app-standup": [
		msg("app-standup-1", standup, "2026-11-30T09:00:00.000Z", "Morning! What did you finish Friday, and what's next today?"),
	],
}

/** Each thread's replies, by the message that started it. */
export const threads: Readonly<Record<string, ReadonlyArray<Seed>>> = {
	"design-crit-huddle": [
		msg("design-crit-huddle-r1", dana, "2026-11-30T13:42:00.000Z", "The table we're looking at: https://design.northwind.dev/files/pricing-v4"),
		msg("design-crit-huddle-r2", priya, "2026-11-30T13:44:00.000Z", "Noting it: plan names stick on scroll, prices stay in the cells."),
	],
	"design-crit-2": [
		msg("design-crit-2-r1", mira, "2026-11-27T16:00:00.000Z", "Looks good. One nit: “per seat” → “per person”."),
		msg("design-crit-2-r2", me, "2026-11-27T16:12:00.000Z", "Agreed, “per person” reads warmer."),
		msg("design-crit-2-r3", theo, "2026-11-30T10:20:00.000Z", "Updated. Locking it."),
	],
	"eng-platform-2": [
		msg("eng-platform-2-r1", ben, "2026-11-30T09:33:00.000Z", "Lock timeout on the invoices table. Production hasn't run it yet."),
		msg("eng-platform-2-r2", me, "2026-11-30T09:40:00.000Z", "Does this block the pricing preview on staging?"),
		msg("eng-platform-2-r3", ben, "2026-11-30T09:42:00.000Z", "Yes, until the rollback finishes. About 20 minutes."),
		msg("eng-platform-2-r4", dana, "2026-11-30T09:50:00.000Z", "Let's split the index into its own migration and build it concurrently."),
		msg("eng-platform-2-r5", ben, "2026-11-30T12:05:00.000Z", "Split done, build #1284 is green."),
		msg("eng-platform-2-r6", dana, "2026-11-30T12:20:00.000Z", "Ship it tomorrow morning, not today. The preview is back up."),
	],
	"incidents-2": [
		msg("incidents-2-r1", sam, "2026-11-30T11:56:00.000Z", "From two customers, both in landscape.", {
			attachments: [{ id: "tablet", name: "upgrade-dialog-tablet.png", size: 640_000, type: "image/png", href: art("Upgrade dialog", 20), width: 640, height: 400 }],
		}),
		msg("incidents-2-r2", sam, "2026-11-30T11:58:00.000Z", "@Dispatch add this to the launch list for Maya, P1."),
		msg("incidents-2-r3", dispatch, "2026-11-30T11:58:20.000Z", "Added **Upgrade dialog cut off on tablets** to the Launch tracker in #launch-q3: P1, owner Maya Chen, due Thursday."),
	],
}

/**
 * How far the others have read, where it's known: person id to the last message they read. Anyone
 * who wrote has read up to what they wrote, so they need no entry.
 */
export const seen: Readonly<Record<string, Readonly<Record<string, string>>>> = {
	"design-crit": { theo: "design-crit-3", dana: "design-crit-6", priya: "design-crit-6" },
	"dm-mira": { mira: "dm-mira-2" },
	"group-review": { dana: "group-review-2" },
	general: { ben: "general-3", dana: "general-3" },
}

/** The last message the reader has read in each conversation; the rest are unread. */
export const lastRead: Readonly<Record<string, string | null>> = {
	general: "general-3",
	announcements: "announcements-1",
	"design-crit": "design-crit-3",
	"eng-platform": "eng-platform-2",
	"launch-q3": "launch-q3-2",
	incidents: "incidents-1",
	random: "random-1",
	"customer-feedback": "customer-feedback-1",
	"product-roadmap": "product-roadmap-1",
	"sales-deals": "sales-deals-3",
	hiring: "hiring-1",
	"office-lisbon": "office-lisbon-4",
	"agent-scout": "agent-scout-1",
	"agent-dispatch": "agent-dispatch-1",
	"dm-ben": "dm-ben-2",
	"dm-mira": "dm-mira-2",
	"group-review": null,
	"dm-theo": "dm-theo-1",
	"app-ci": "app-ci-1",
	"app-standup": null,
}

/** The last reply the reader has read in each thread they're in. */
export const threadRead: Readonly<Record<string, string>> = {
	"design-crit-2": "design-crit-2-r2",
	"eng-platform-2": "eng-platform-2-r4",
}

export const muted: ReadonlyArray<string> = ["random"]

/** The huddle going on in #design-crit when the page loads. */
export const call: CallState = {
	conversation: "design-crit",
	startedAt: "2026-11-30T13:41:00.000Z",
	participants: [
		{ id: mira.id, name: mira.name, speaking: true },
		{ id: dana.id, name: dana.name, muted: true },
		{ id: priya.id, name: priya.name },
	],
	invited: [theo.id],
	chat: "design-crit-huddle",
}

/** What other people answer in a DM, so a conversation with the sample feels alive. */
export const replyFor = (conversation: string, text: string) =>
	conversation === "dm-ben"
		? /call|yes|sure|ok/iu.test(text) ? "Great, starting one now." : "Sounds good. I'll check after this deploy."
		: conversation === "dm-mira" ? "On it after the review 👍"
		: conversation === "group-review" ? "Wednesday works. I'll move the invite."
		: undefined

/** Who answers in a conversation, by its id. */
export const replierOf: Readonly<Record<string, Person>> = { "dm-ben": ben, "dm-mira": mira, "group-review": dana }

/** Messages the reader wrote to go out later. */
export const scheduled: ReadonlyArray<ScheduledMessage> = [
	{ id: "scheduled-1", conversation: "launch-q3", parent: null, body: "Reminder: the press embargo lifts tomorrow at 9 AM Eastern. Nothing public before then, please.", at: "2026-12-01T16:00:00.000Z" },
	{ id: "scheduled-2", conversation: "dm-theo", parent: null, body: "Welcome back! Copy questions for the pricing page are in the #design-crit canvas, no rush.", at: "2026-12-07T17:00:00.000Z" },
]

/** Messages the reader saved for later, oldest first, and the reminder that's due on one. */
export const saved: ReadonlyArray<string> = ["launch-q3-1", "design-crit-5"]
export const reminders: Readonly<Record<string, string>> = { "launch-q3-1": "2026-11-30T13:30:00.000Z" }

/** Block ids that stay the same on the server and in the browser. */
const blockIds = (prefix: string) => {
	let n = 0
	return () => `${prefix}-${++n}`
}

/** Each channel's canvas: a doc that lives beside the talk. */
export const canvases: ReadonlyArray<CanvasDoc> = [
	{
		conversation: "launch-q3",
		title: "Q3 launch plan",
		updatedAt: "2026-11-30T11:10:00.000Z",
		updatedBy: priya.name,
		blocks: fromMarkdown([
			"Research and decisions for the September 18 launch, kept with #launch-q3.",
			"## Goal",
			"Launch the new pricing and the night-sky campaign together, and reach 1,200 Team plan trials in the first month.",
			"## Action items",
			"- [x] Budget signed off",
			"- [x] Pick the hero direction: night sky",
			"- [ ] Press kit to the agency by Friday",
			"- [ ] Stakeholder review on Wednesday",
			"## Dates",
			"- **Sep 4**: press briefing under embargo",
			"- **Sep 18, 9 AM ET**: embargo lifts, launch post goes live",
			"> Owners and status live in the List tab.",
		].join("\n\n"), blockIds("launch-canvas")),
	},
	{
		conversation: "design-crit",
		title: "How we crit",
		updatedAt: "2026-11-20T15:00:00.000Z",
		updatedBy: mira.name,
		blocks: fromMarkdown([
			"## Before you post",
			"- Say what stage it's in, and what feedback you want",
			"- One link per piece of work",
			"## When you give feedback",
			"- Be specific: name the screen and the element",
			"- Ask before you redesign",
		].join("\n\n"), blockIds("crit-canvas")),
	},
]

/** Each channel's list: a light tracker people edit together. */
export const lists: ReadonlyArray<ChannelListDoc> = [
	{
		conversation: "launch-q3",
		title: "Launch tracker",
		updatedAt: "2026-11-30T12:00:00.000Z",
		items: [
			{ id: "launch-1", title: "Internal kick-off", status: "done", priority: "p0", owner: "priya", due: "2026-11-20" },
			{ id: "launch-2", title: "Agency kick-off with Studio Brava", status: "done", priority: "p0", owner: "lena", due: "2026-11-24" },
			{ id: "launch-3", title: "Final pricing copy", status: "doing", priority: "p1", owner: "theo", due: "2026-12-02" },
			{ id: "launch-4", title: "Hero illustration, two crops", status: "doing", priority: "p1", owner: "lena", due: "2026-12-04" },
			{ id: "launch-5", title: "Upgrade dialog cut off on tablets", status: "todo", priority: "p1", owner: "maya", due: "2026-12-03" },
			{ id: "launch-6", title: "Legal review of the comparison table", status: "blocked", priority: "p2", owner: "dana", due: "2026-12-10" },
			{ id: "launch-7", title: "Launch post and press kit", status: "todo", priority: "p2", owner: "priya", due: "2026-12-12" },
		],
	},
]

/** What Scout knows beyond the messages: short answers to what people ask most, by keyword. */
export const knowledge: ReadonlyArray<{ readonly keys: ReadonlyArray<string>; readonly answer: string }> = [
	{ keys: ["discount", "two-year"], answer: "Two-year terms get up to 10% off without approval; above that, Dana approves." },
	{ keys: ["launch", "embargo", "press"], answer: "The launch is September 18. The press embargo lifts at 9 AM Eastern that day." },
	{ keys: ["sso", "single sign-on"], answer: "SSO on the Team plan is on next quarter's roadmap draft; Ben estimates three weeks with two people." },
	{ keys: ["expense", "receipt", "meal"], answer: "Meals under $40 need no receipt under the new expense policy." },
	{ keys: ["deploy", "migration", "staging"], answer: "Staging's failed deploy was migration 0042; the index was split out and build #1284 passed. Production ships tomorrow morning." },
]

/** The reader's notification settings: two words that matter to a designer, quiet hours set but off. */
export const prefs: NotificationPrefs = { keywords: ["pricing page", "brand kit"], quiet: { on: false, from: "22:00", to: "08:00" }, badge: true }

/** What the sample's translator knows: messages written in another language, in English. */
export const translations: Readonly<Record<string, { readonly from: string; readonly text: string }>> = {
	"office-lisbon-3": { from: "Portuguese", text: "Good morning! The coffee machine on the third floor works again." },
	"office-lisbon-4": { from: "Portuguese", text: "Who's coming to the team dinner on Thursday? I booked a table for ten at Ramiro." },
}
