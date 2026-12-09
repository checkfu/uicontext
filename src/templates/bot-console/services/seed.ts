import type { WorkspacePolicy } from "../policy.ts"
import type { AutoReview } from "../review.ts"
import type { WorkspaceAdmin } from "../../../domain/WorkspaceAdmin.ts"
import { membersSeed } from "../members.ts"
import { type Limits, usedThisMonth } from "../budgets.ts"
import { activitySeed } from "../activity.ts"
import { threadOutcome } from "../channels.ts"
import type { AuditEntry } from "../../../domain/Audit.ts"
import { nextRun, type Schedule } from "../../../domain/Schedule.ts"
import type { Bot, BotSecret, BotTeam, ChannelThread, Entry, Group, GroupSession, KeptPage, MemoryEntry, Report, Routine, Run, Screen, Session, Skill } from "../domain/Bot.ts"
import { timeZone, waitsOnPerson } from "../domain/Bot.ts"
import { formatNumber } from "../../../domain/Format.ts"
import { formatTime } from "../../../domain/Time.ts"
import type { UsageRow } from "../usage.ts"

// The sample company the in-memory service starts from: Northfield Coffee, a small roaster with an
// online shop, two cafés and wholesale accounts, and six bots that work for its founder. Each routine
// has run for the past week and written a report; times are read from the moment the service starts,
// so the sample always reads as this week. Delete this file once your backend runs real bots.

export interface State {
	readonly bots: ReadonlyArray<Bot>
	readonly sessions: Readonly<Record<string, Session>>
	readonly groups: ReadonlyArray<Group>
	readonly groupSessions: Readonly<Record<string, GroupSession>>
	readonly routines: ReadonlyArray<Routine>
	readonly reports: ReadonlyArray<Report>
	readonly memory: Readonly<Record<string, ReadonlyArray<MemoryEntry>>>
	readonly skills: Readonly<Record<string, ReadonlyArray<Skill>>>
	readonly pages: ReadonlyArray<KeptPage>
	readonly teams: Readonly<Record<string, BotTeam>>
	readonly secrets: Readonly<Record<string, ReadonlyArray<BotSecret>>>
	/** per bot, the apps whose account is shared, and who shared each */
	readonly sharing: Readonly<Record<string, Readonly<Record<string, string>>>>
	/** bots coworkers shared with the team that you haven't added */
	readonly shelf: ReadonlyArray<Bot>
	/** who's in the workspace, who's invited, and the email domain anyone may join from */
	readonly admin: WorkspaceAdmin
	/** the team's monthly limit and each bot's that has one, in dollars */
	readonly limits: Limits
	/** what happened, newest first, without what was said */
	readonly activity: ReadonlyArray<AuditEntry>
	/** Auto Review: the person's switch, the team's requirement, and the custom rules */
	readonly review: Omit<AutoReview, "admin">
	/** what members may do with bots; the default when left out */
	readonly policy?: WorkspacePolicy
}

const money = (n: number) => formatNumber(n, "en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 })
const signed = (n: number, suffix = "") => `${n > 0 ? "+" : n < 0 ? "−" : "±"}${Math.abs(n)}${suffix}`
const pct = (now: number, before: number) => Math.round(((now - before) / before) * 100)
const dayLabel = (iso: string, options: Intl.DateTimeFormatOptions) => formatTime(iso, { locale: "en-US" }, { timeZone, ...options })
const shop = "https://shop.northfield.example"

/** What a bot says and shows when it gets a message, and how it reports. */
export interface Job {
	/** the words that make a message this bot's business */
	readonly topics: RegExp
	readonly url: string
	readonly page: Screen["page"]
	readonly doing: ReadonlyArray<string>
	readonly answer: string
	readonly status: string
	/** what it says to a follow-up on one of its reports */
	readonly followUp: string
}

interface Seat {
	readonly bot: Omit<Bot, "at" | "status" | "unread" | "state" | "activity" | "paused">
	readonly job: Job
	readonly unread?: boolean
	readonly state?: Bot["state"]
}

const seats: ReadonlyArray<Seat> = [
	{
		bot: {
			id: "juno", name: "Juno", persona: { shape: "circle", color: "purple" }, role: "Chief of staff", primary: true, pinned: true, checkIn: "daily",
			instructions: "You coordinate the other bots for Bea, who runs Northfield Coffee. Take any request, hand it to the bot whose job it is, and report back in one short message. Ask before anything that spends money or speaks for the company.",
			tools: ["browse", "mail", "calendar", "docs", "sheets"], connections: ["mail", "calendar", "chat", "store"], where: ["Direct messages", "#leads"],
		},
		job: {
			topics: /\b(?:plan|week|priorit|status|everyone|team|update|wrap)/iu,
			url: "https://docs.northfield.example/weekly-plan", page: { title: "Weekly plan", lines: ["Holiday blend ships Dec 7", "Label proofs due Thursday", "Guji stock: reorder this week", "Café hours change Dec 22"], highlight: 0 },
			doing: ["Checking in with the team", "Writing it up"],
			answer: "Everyone's on track. Two things need you this week: Otto's Guji reorder and Pip's holiday teaser.",
			status: "Two things need you this week.",
			followUp: "I can split that out by bot, or hand any line to the bot who owns it. Which one?",
		},
	},
	{
		bot: {
			id: "sol", name: "Sol", persona: { shape: "blob", color: "amber" }, role: "Morning briefing", primary: false,
			instructions: "Every morning, read yesterday's sales, the cafés' takings, wholesale orders and today's calendar. Send Bea a briefing she can read in two minutes: what changed, what needs her today, and anything at risk.",
			tools: ["sheets", "calendar", "mail", "docs"], connections: ["store", "calendar", "mail"], where: ["Direct messages"],
		},
		unread: true,
		job: {
			topics: /\b(?:sales|revenue|orders?|yesterday|today|brief|numbers|cafés?|wholesale)/iu,
			url: `${shop}/admin/reports/sales`, page: { title: "Sales · last 7 days", lines: ["Online $2,140 · 96 orders", "Cafés $2,310", "Wholesale $790", "Average order $22.30"], highlight: 2 },
			doing: ["Opening the sales report", "Comparing with last week"],
			answer: "Yesterday came to $5,240, 9% under the day before. Wholesale was the dip; online and the cafés held.",
			status: "Yesterday $5,240. Wholesale dipped.",
			followUp: "Wholesale dipped because Harbor Street Café skipped its Tuesday order. They confirmed it moves to Thursday, so the week should even out.",
		},
	},
	{
		bot: {
			id: "wren", name: "Wren", persona: { shape: "drop", color: "teal" }, role: "Research", primary: false,
			instructions: "Research what Bea asks with sources she can check. Every Wednesday, watch green coffee prices and importer offers, and flag lots that fit our espresso and filter blends.",
			tools: ["browse", "docs", "sheets"], connections: ["mail", "chat"], where: ["Direct messages", "#sourcing"],
		},
		unread: true,
		state: "waiting",
		job: {
			topics: /\b(?:research|price|competitor|market|importer|green|lots?|find out|look into|compare)/iu,
			url: "https://market.example/coffee/arabica", page: { title: "Arabica futures", lines: ["Front month $2.84/lb", "Week −2.1%", "Brazil harvest 94% in", "Freight Santos → NY steady"], highlight: 0 },
			doing: ["Searching", "Reading the sources", "Checking the numbers"],
			answer: "Here's what I found. The short version is at the top; every number links to its source.",
			status: "Research ready.",
			followUp: "Good question. The figures come from three importer lists and one futures quote; I'd trust the importer prices more, since they're what we'd actually pay.",
		},
	},
	{
		bot: {
			id: "pip", name: "Pip", persona: { shape: "cloud", color: "pink" }, role: "Social and content", primary: false,
			instructions: "Draft one post every weekday in our voice: warm, plain, no hype. Use photos from the shared folder. Never publish without Bea's OK. On Fridays, recap what worked.",
			tools: ["docs", "post", "browse"], connections: ["social", "chat"], where: ["Direct messages", "#marketing"],
		},
		state: "waiting",
		job: {
			topics: /\b(?:post|social|caption|content|followers|teaser|photo)/iu,
			url: "https://social.example/northfieldcoffee/drafts", page: { title: "Drafts · @northfieldcoffee", lines: ["Holiday blend teaser · Friday", "Behind the roaster · next week", "Café hours · Dec 22"], highlight: 0 },
			doing: ["Looking through the photo folder", "Drafting the caption"],
			answer: "Drafted it. Want it to go out as is?",
			status: "A post is waiting for your OK.",
			followUp: "Saves did best on the roasting video, so I'd lean into more behind-the-scenes posts next week.",
		},
	},
	{
		bot: {
			id: "otto", name: "Otto", persona: { shape: "square", color: "blue" }, role: "Ops", primary: false, checkIn: "4h",
			instructions: "Every evening, check green and roasted stock against the roast plan and open orders. Flag anything with under two weeks left, and draft reorders for Bea to approve. Watch for late shipments.",
			tools: ["sheets", "order", "browse", "mail"], connections: ["inventory", "store", "mail", "chat"], where: ["Direct messages", "#roastery"], answersAll: ["roastery"],
		},
		state: "waiting",
		job: {
			topics: /\b(?:stock|inventory|reorder|order|ship|shipping|roast|beans?|guji|supplier|late)/iu,
			url: "https://sheets.northfield.example/inventory", page: { title: "Green stock", lines: ["Ethiopia Guji · 9 days", "Colombia Huila · 26 days", "Brazil Cerrado · 41 days", "Decaf Mexico · 18 days"], highlight: 0 },
			doing: ["Opening the inventory sheet", "Checking the roast plan"],
			answer: "Ethiopia Guji is the only coffee under two weeks: 9 days at this pace. Everything else is fine.",
			status: "Guji has 9 days left.",
			followUp: "The 9 days assumes holiday orders keep their pace. If the blend sells like last year, it's closer to 6, which is why I'd order this week.",
		},
	},
	{
		bot: {
			id: "mae", name: "Mae", persona: { shape: "pill", color: "green" }, role: "Support triage", primary: false,
			instructions: "Twice each weekday, read new help desk tickets. Answer the simple ones with our saved replies, tag the rest, and draft replies for anything about refunds or damaged orders for Bea to approve.",
			tools: ["tickets", "mail", "send"], connections: ["helpdesk", "mail", "store", "chat"], where: ["Direct messages", "#support"],
		},
		state: "waiting",
		job: {
			topics: /\b(?:tickets?|support|customer|refund|reply|damaged|complain|help desk|forward)/iu,
			url: "https://help.northfield.example/queue", page: { title: "Help desk · Open", lines: ["#4127 · Bag arrived split · Dana W.", "#4125 · Change subscription day", "#4122 · Grind for moka pot"], highlight: 0 },
			doing: ["Opening the queue", "Reading the open tickets"],
			answer: "Three open. Two are simple and answered; one needs you, a refund for a split bag.",
			status: "One refund needs your OK.",
			followUp: "Most of this week's tickets were about delivery days. A line on the order page about cut-off times would probably halve them.",
		},
	},
]

/** What each bot does when you message it. */
export const jobs: Readonly<Record<string, Job>> = Object.fromEntries(seats.map((seat) => [seat.bot.id, seat.job]))

/** The instants a schedule fired in the week before `now`, oldest first. */
const firedIn = (schedule: Schedule, now: number, days = 7): ReadonlyArray<string> => {
	const out: Array<string> = []
	let at = nextRun(schedule, new Date(now - days * 86_400_000).toISOString(), timeZone)
	while (at !== undefined && Date.parse(at) < now) {
		out.push(at)
		at = nextRun(schedule, at, timeZone)
	}
	return out
}

interface RoutineSeed {
	readonly id: string
	readonly bot: string
	readonly name: string
	readonly instruction: string
	readonly schedules: ReadonlyArray<Schedule>
	readonly active?: boolean
	/** the report a run writes: `n` counts back from the newest run (0) */
	readonly report?: (n: number, at: string) => Omit<Report, "id" | "bot" | "at" | "routine" | "read">
	/** what the bot says above the report */
	readonly say?: (n: number) => string
	/** runs that went wrong, by `n` */
	readonly failed?: Readonly<Record<number, string>>
}

const revenue = [5240, 5760, 4990, 4410, 6120, 5480, 4870, 5130, 4720, 5610, 4380, 4960, 5890, 5320, 4650, 5070]
const online = [2140, 2380, 2020, 1890, 2630, 2210, 1960, 2080, 1910, 2290, 1780, 2010, 2440, 2170, 1880, 2050]
const cafes = [2310, 2290, 2240, 2010, 2580, 2470, 2190, 2260, 2130, 2420, 1990, 2210, 2530, 2300, 2080, 2240]
const orders = [96, 108, 91, 84, 117, 99, 88, 93, 86, 104, 79, 90, 112, 97, 85, 92]
const tickets = [7, 11, 6, 9, 14, 8, 10, 5, 9]
const resolved = [6, 10, 6, 8, 12, 8, 9, 5, 8]
const guji = [9, 10, 11, 12, 13, 14, 15]
const pastPosts = [
	"Posted the roast-day photo after your OK.",
	"Posted the Guji tasting notes after your OK.",
	"Posted the café hours change after your OK.",
	"Posted the brew guide reel after your OK.",
	"Posted the subscriber thank-you after your OK.",
]

const routineSeeds: ReadonlyArray<RoutineSeed> = [
	{
		id: "briefing", bot: "sol", name: "Morning briefing", schedules: [{ repeat: "daily", time: "07:00" }],
		instruction: "Read yesterday's sales, the cafés' takings and wholesale orders, and today's calendar. Send a two-minute briefing: what changed, what needs me today, anything at risk.",
		say: (n) => (n === 0 ? "Good morning. Here's yesterday." : ["Here's yesterday.", "Your briefing.", "Yesterday, in two minutes.", "Morning. Here's the day before."][n % 4]!),
		report: (n, at) => {
			const day = (k: number) => dayLabel(new Date(Date.parse(at) - (k + 1) * 86_400_000).toISOString(), { weekday: "short" })
			const total = revenue[n]!
			const wholesale = total - online[n]! - cafes[n]!
			const change = pct(total, revenue[n + 1]!)
			return {
				title: `Morning briefing, ${dayLabel(at, { weekday: "long", month: "short", day: "numeric" })}`,
				summary: `Yesterday came to ${money(total)}, ${change >= 0 ? `up ${change}%` : `down ${-change}%`} on the day before. ${n === 0 ? "Wholesale dipped: Harbor Street Café moved its order to Thursday." : "No surprises in the orders."}`,
				metrics: [
					{ label: "Revenue", value: money(total), change: signed(change, "%"), tone: change >= 0 ? "good" : "bad" },
					{ label: "Online orders", value: String(orders[n]), change: signed(orders[n]! - orders[n + 1]!), tone: orders[n]! >= orders[n + 1]! ? "good" : "bad" },
					{ label: "Cafés", value: money(cafes[n]!) },
					{ label: "Wholesale", value: money(wholesale) },
				],
				chart: { label: "Revenue, last 7 days", unit: "$", points: [6, 5, 4, 3, 2, 1, 0].map((k) => ({ label: day(k), value: revenue[Math.min(k + n, revenue.length - 1)]! })) },
				sections: [
					{ heading: "What changed", body: n === 0
						? `- Online held at ${orders[n]} orders; the holiday gift box sold 14.\n- Wholesale fell to ${money(wholesale)}. Harbor Street Café skipped Tuesday and orders Thursday instead.\n- The Main Street café had its best morning since October.`
						: `- ${orders[n]} online orders, average ${money(Math.round(online[n]! / orders[n]!))}.\n- Cafés steady at ${money(cafes[n]!)}.` },
					{ heading: "Needs you today", body: n === 0
						? "- Approve Otto's Guji reorder before Thursday's cut-off.\n- Pip's holiday teaser is waiting for your OK.\n- Mae has one refund to approve."
						: "- Nothing urgent." },
					{ heading: "On the calendar", body: n === 0 ? "- 10:00 Label proofs call with the printer\n- 2:30 Interview: weekend barista" : "- No meetings before noon." },
				],
				links: [
					{ label: "Yesterday's orders", href: `${shop}/admin/orders?range=yesterday` },
					{ label: "Sales sheet", href: "https://sheets.northfield.example/sales" },
				],
			}
		},
	},
	{
		id: "market", bot: "wren", name: "Green coffee watch", schedules: [{ repeat: "weekly", time: "09:00", day: 3 }],
		instruction: "Check arabica futures and our three importers' offer lists. Flag lots under $5.50/lb that fit our espresso or filter blends, with links.",
		say: () => "This week's green coffee watch.",
		report: (n, at) => ({
			title: `Green coffee watch, ${dayLabel(at, { month: "short", day: "numeric" })}`,
			summary: n === 0
				? "Futures eased 2% this week. Halden has a Guji natural at $4.95/lb that would cover our holiday blend."
				: "Futures flat. Nothing new under our price line.",
			metrics: [
				{ label: "Arabica futures", value: n === 0 ? "$2.84/lb" : "$2.90/lb", change: n === 0 ? "−2.1%" : "+0.4%", tone: n === 0 ? "good" : "neutral" },
				{ label: "Lots that fit", value: n === 0 ? "3" : "1" },
			],
			chart: { label: "Arabica futures, last 8 weeks", unit: "$", points: [3.12, 3.05, 2.98, 3.01, 2.94, 2.91, 2.90, 2.84].slice(0, 8 - n).map((value, i) => ({ label: `W${i + 1}`, value })) },
			sections: [
				{ heading: "Prices", body: "Front-month arabica closed at **$2.84/lb**, down 2.1% on the week as Brazil's harvest came in. Freight from Santos is steady." },
				{ heading: "Lots worth a look", body: "1. [Ethiopia Guji natural](https://halden.example/offers/guji-g1) — Halden Imports, $4.95/lb, 20 bags\n2. [Colombia Huila washed](https://ridgeway.example/lots/huila-22) — Ridgeway Green, $5.20/lb\n3. [Peru Cajamarca](https://ridgeway.example/lots/caja-7) — Ridgeway Green, $4.60/lb, decaf available" },
				{ heading: "What I couldn't check", body: "Marlow Green's list is behind a login. Sign in once and I'll include it." },
			],
			links: [
				{ label: "Halden offer list", href: "https://halden.example/offers" },
				{ label: "Arabica futures", href: "https://market.example/coffee/arabica" },
			],
		}),
	},
	{
		id: "post", bot: "pip", name: "Draft today's post", schedules: [{ repeat: "weekdays", time: "10:00" }],
		instruction: "Draft one post for today from the photo folder and the week's news. Send it to me to approve; never publish on your own.",
		// each day's post says what it was, so a week of them doesn't read as one line repeated
		say: (n) => (n === 0 ? "Today's draft is ready." : pastPosts[(n - 1) % pastPosts.length]!),
	},
	{
		id: "recap", bot: "pip", name: "Content recap", schedules: [{ repeat: "weekly", time: "16:00", day: 5 }],
		instruction: "Recap the week's posts: reach, saves, new followers, and what to do more of.",
		say: () => "Here's how the week's posts did.",
		report: (_n, at) => ({
			title: `Content recap, week of ${dayLabel(new Date(Date.parse(at) - 4 * 86_400_000).toISOString(), { month: "short", day: "numeric" })}`,
			summary: "Reach up 18%. The roasting video got the most saves; the price post did least.",
			metrics: [
				{ label: "Reach", value: "12,480", change: "+18%", tone: "good" },
				{ label: "Saves", value: "342", change: "+41", tone: "good" },
				{ label: "New followers", value: "96", change: "+12", tone: "good" },
			],
			chart: { label: "Reach by post", points: [{ label: "Mon", value: 1840 }, { label: "Tue", value: 4210 }, { label: "Wed", value: 2380 }, { label: "Thu", value: 1310 }, { label: "Fri", value: 2740 }] },
			sections: [
				{ heading: "What worked", body: "Tuesday's 30-second roasting video: 4,210 reach, 168 saves. People asked what the first crack sounds like." },
				{ heading: "What didn't", body: "Thursday's price-change post. Plain announcements do better in stories than in the feed." },
				{ heading: "Next week", body: "- Two more behind-the-scenes clips\n- Holiday blend teaser Friday (waiting on you)" },
			],
			links: [{ label: "Post insights", href: "https://social.example/northfieldcoffee/insights" }],
		}),
	},
	{
		id: "stock", bot: "otto", name: "Inventory check", schedules: [{ repeat: "daily", time: "18:00" }],
		instruction: "Check green and roasted stock against the roast plan and open orders. Flag anything under 14 days and draft reorders. List late shipments.",
		say: (n) => (n === 0 ? "Tonight's stock check. One coffee is running low." : "Stock check."),
		failed: { 4: "The inventory sheet was locked for editing. I'll try again tomorrow." },
		report: (n) => ({
			title: "Inventory check",
			summary: n === 0 ? `Ethiopia Guji has ${guji[n]} days left; I drafted a reorder. Two shipments are late.` : `Everything over 14 days except Guji (${guji[n]} days).`,
			metrics: [
				{ label: "Lowest stock", value: `Guji · ${guji[n]} days`, tone: "bad" },
				{ label: "Orders to ship", value: n === 0 ? "38" : "31" },
				{ label: "Late shipments", value: n === 0 ? "2" : "0", tone: n === 0 ? "bad" : "good" },
			],
			chart: { label: "Days of green stock left", unit: "days", points: [{ label: "Guji", value: guji[n]! }, { label: "Huila", value: 26 }, { label: "Cerrado", value: 41 }, { label: "Decaf", value: 18 }, { label: "Sumatra", value: 33 }] },
			sections: [
				{ heading: "Running low", body: `**Ethiopia Guji**: ${guji[n]} days at this week's pace. It's 40% of the holiday blend. Halden can deliver in 5 days if we order by Thursday.` },
				{ heading: "Late shipments", body: n === 0 ? "- Order #10482 to Portland, 3 days late. The carrier says Friday.\n- Order #10477 to Ithaca, scanned but stuck at the hub." : "None." },
				{ heading: "Roast plan", body: "Tomorrow: 3 batches of house espresso, 2 of Huila, 1 of decaf." },
			],
			links: [{ label: "Inventory sheet", href: "https://sheets.northfield.example/inventory" }, { label: "Halden Guji offer", href: "https://halden.example/offers/guji-g1" }],
		}),
	},
	{
		id: "sweep", bot: "mae", name: "Support sweep", schedules: [{ repeat: "weekdays", time: "09:00" }, { repeat: "weekdays", time: "14:00" }],
		instruction: "Read new tickets. Answer simple ones with saved replies, tag the rest, and draft replies about refunds or damaged orders for me to approve.",
		say: (n) => (n === 0 ? "Sweep done. One needs you." : "Sweep done."),
		report: (n) => ({
			title: "Support sweep",
			summary: `${tickets[n % tickets.length]} new tickets, ${resolved[n % resolved.length]} answered. ${n === 0 ? "A refund for a split bag is waiting on you." : "Nothing waiting on you."}`,
			metrics: [
				{ label: "New", value: String(tickets[n % tickets.length]) },
				{ label: "Answered", value: String(resolved[n % resolved.length]), tone: "good" },
				n === 0 ? { label: "First reply", value: "38 min", change: "−14 min", tone: "good" } : { label: "First reply", value: "52 min" },
			],
			chart: { label: "Tickets per sweep", points: [6, 5, 4, 3, 2, 1, 0].map((k) => ({ label: `#${7 - k}`, value: tickets[(k + n) % tickets.length]! })) },
			sections: [
				{ heading: "Answered", body: "- Delivery days (3)\n- Grind for moka pot\n- Change subscription day" },
				{ heading: "Needs you", body: n === 0 ? "Dana Whitfield's bag arrived split. I drafted a refund of $19.50 and an apology." : "Nothing." },
			],
			links: [{ label: "Help desk queue", href: "https://help.northfield.example/queue" }],
		}),
	},
	{
		id: "plan", bot: "juno", name: "Weekly plan", schedules: [{ repeat: "weekly", time: "08:30", day: 1 }],
		instruction: "Ask each bot what's ahead this week, then send me the plan: what ships, what's at risk, and what needs me.",
		say: () => "This week's plan, from everyone.",
		report: (_n, at) => ({
			title: `Weekly plan, ${dayLabel(at, { month: "short", day: "numeric" })}`,
			summary: "Holiday blend ships Monday the 7th. The one risk is Guji stock; Otto has a reorder ready.",
			metrics: [{ label: "Bots reporting", value: "5 of 5", tone: "good" }, { label: "Needs you", value: "3" }],
			sections: [
				{ heading: "Ships this week", body: "- Holiday blend labels (proofs Thursday)\n- Café holiday hours, posted Friday" },
				{ heading: "At risk", body: "- **Guji stock** (Otto): 9 days. Reorder by Thursday." },
				{ heading: "Needs you", body: "- Otto's reorder\n- Pip's teaser post\n- Mae's refund" },
			],
			links: [],
		}),
	},
	{
		id: "wrap", bot: "juno", name: "End-of-day wrap", schedules: [{ repeat: "weekdays", time: "17:30" }],
		instruction: "At the end of each weekday, list what every bot finished today and anything still waiting on me.",
		say: (n) => (n === 0 ? "Today's wrap." : "Wrap."),
		active: false,
	},
]

/** What a sample routine says and reports when it runs now; undefined for a routine made since. */
export const runNow = (routine: string, at: string) => {
	const found = routineSeeds.find((r) => r.id === routine)
	return found === undefined ? undefined : { say: found.say?.(0) ?? "Done.", report: found.report?.(0, at) }
}

/** Wren's answer to a research request: a short report with sources, picked by what was asked. */
export const researchReport = (text: string): Omit<Report, "id" | "bot" | "at" | "read"> =>
	/\b(?:price|charge|cost|competitor)/iu.test(text)
		? {
			title: "Prices nearby", summary: "Most roasters nearby sit between $17 and $20 for 12 oz; two charge more for single origins.",
			metrics: [{ label: "Median", value: "$19.00" }, { label: "Roasters checked", value: "8" }],
			chart: { label: "12 oz bag, nearby roasters", unit: "$", points: [{ label: "Pine St.", value: 16 }, { label: "Commons", value: 17.5 }, { label: "Larkin", value: 18 }, { label: "Foundry", value: 19 }, { label: "Halfway", value: 20 }, { label: "Kiln", value: 22 }] },
			sections: [{ heading: "Short answer", body: "We're priced with the pack. Single origins have room for a dollar more." }, { heading: "Sources", body: "Each roaster's online shop, checked this morning." }],
			links: [{ label: "Price sheet", href: "https://sheets.northfield.example/competitor-prices" }],
		}
		: /\b(?:importer|supplier|green|lots?)/iu.test(text)
		? {
			title: "Importers with holiday stock", summary: "Halden and Ridgeway both have Ethiopian naturals in stock; Halden is cheaper and faster.",
			metrics: [{ label: "Best price", value: "$4.95/lb" }, { label: "Fastest", value: "5 days" }],
			sections: [{ heading: "Offers", body: "1. [Halden Imports, Guji natural](https://halden.example/offers/guji-g1): $4.95/lb, 5 days\n2. [Ridgeway Green, Sidama natural](https://ridgeway.example/lots/sidama-3): $5.35/lb, 9 days" }],
			links: [{ label: "Halden offers", href: "https://halden.example/offers" }],
		}
		: {
			title: `Research: ${text.replace(/[.?!]+$/u, "").slice(0, 60)}`, summary: "Three sources agree; one is older and I left it out.",
			metrics: [{ label: "Sources", value: "3" }],
			sections: [{ heading: "What I found", body: "The sources agree on the main point. Each one is linked below so you can check it." }, { heading: "Sources", body: "- An industry survey from this year\n- Two trade articles from the last month" }],
			links: [{ label: "Search results", href: `https://search.example/?q=${encodeURIComponent(text)}` }],
		}

/** One run of a routine, in the one shape every run has. */
const runOf = (id: string, at: string, status: Run["status"], extra: { readonly reason?: string; readonly report?: string } = {}): Run => ({
	id, at, status,
	...(extra.reason === undefined ? {} : { reason: extra.reason }),
	...(extra.report === undefined ? {} : { report: extra.report }),
})

/** The sample state, with every time read back from `now` (epoch milliseconds). */
/** Auto Review as the sample starts: on, not required, one rule each. */
const reviewSeed: State["review"] = {
	on: true, required: false,
	mine: [{ id: "rule-1", effect: "allow_automatically", text: "Schedule a social post that a person already approved", locked: false }],
	team: [{ id: "rule-t1", effect: "ask_first", text: "Send an email to someone outside our company", locked: false }],
}

/**
 * Otto's threads in #roastery, where it answers every message: the inventory sheet's alert, which no
 * person posted, so the reorder ran with nobody to ask; and Tomás asking, so the card waits for him.
 */
const roasteryThreads = (at: (minutes: number) => string): ReadonlyArray<ChannelThread> => {
	const sheet = { from: "Roastery sheet", app: true, text: "Colombia Huila is under 20 kg: 11 days left at this pace. @Otto reorder 5 bags." }
	const tomas = { from: "Tomás Lind", text: "@Otto order 4 bags of the Swiss Water decaf for the cafés, they're nearly out." }
	const huila = { title: "Order 5 bags of Colombia Huila", tool: "supplier.order", fields: [{ label: "Supplier", value: "Halden Imports" }, { label: "Total", value: "$2,970.00" }] }
	const decaf = { title: "Order 4 bags of Swiss Water decaf", tool: "supplier.order", fields: [{ label: "Supplier", value: "Halden Imports" }, { label: "Total", value: "$2,184.00" }] }
	return [
		{
			id: "thread-huila", channel: "roastery", at: at(50), ...sheet, action: huila,
			reply: "Ordered 5 bags of Colombia Huila from Halden Imports: 300 kg, $2,970.00, arriving Friday.",
			outcome: threadOutcome(reviewSeed, "Otto", sheet, huila),
		},
		{
			id: "thread-decaf", channel: "roastery", at: at(60 * 3), ...tomas, action: decaf,
			reply: "4 bags of Swiss Water decaf from Halden Imports come to $2,184.00. Tomás, approve the order here and I'll place it.",
			outcome: threadOutcome(reviewSeed, "Otto", tomas, decaf),
		},
	]
}

export const seed = (now: number): State => {
	const at = (minutes: number) => new Date(now - minutes * 60_000).toISOString()
	const reports: Array<Report> = []
	const entries: Record<string, Array<Entry>> = Object.fromEntries(seats.map((s) => [s.bot.id, [] as Array<Entry>]))
	const routines: Array<Routine> = routineSeeds.map((seedOf): Routine => {
		const times = seedOf.schedules.flatMap((s) => firedIn(s, now)).sort()
		const runs: Array<Run> = times.map((when, index) => {
			const n = times.length - 1 - index
			const id = `${seedOf.id}-run-${index + 1}`
			const failure = seedOf.failed?.[n]
			if (seedOf.active === false) return runOf(id, when, "skipped", { reason: "The routine was off." })
			if (failure !== undefined) {
				entries[seedOf.bot]!.push({ _tag: "Reply", id: `${id}-say`, from: seedOf.bot, at: when, status: "done", text: "", failed: failure })
				return runOf(id, when, "failed", { reason: failure })
			}
			const report = seedOf.report?.(n, when)
			const reportId = report === undefined ? undefined : `${seedOf.id}-${index + 1}`
			if (report !== undefined && reportId !== undefined) reports.push({ ...report, id: reportId, bot: seedOf.bot, at: when, routine: seedOf.id, read: Date.parse(when) < now - 20 * 3_600_000 })
			entries[seedOf.bot]!.push({
				_tag: "Reply", id: `${id}-say`, from: seedOf.bot, at: when, status: "done", text: seedOf.say?.(n) ?? "Done.",
				...(reportId === undefined ? {} : { report: reportId }),
			})
			return runOf(id, when, "succeeded", reportId === undefined ? {} : { report: reportId })
		}).reverse()
		return { id: seedOf.id, bot: seedOf.bot, name: seedOf.name, instruction: seedOf.instruction, schedules: seedOf.schedules, active: seedOf.active !== false, runs }
	})

	// a week of talking to them, besides the reports
	const person = (id: string, minutes: number, text: string, extra: { readonly mentions?: ReadonlyArray<string>; readonly about?: string } = {}): Entry =>
		({ _tag: "Person", id, text, at: at(minutes), mentions: extra.mentions ?? [], ...(extra.about === undefined ? {} : { about: extra.about }) })
	const reply = (id: string, from: string, minutes: number, text: string, report?: string): Entry =>
		({ _tag: "Reply", id, from, text, at: at(minutes), status: "done", ...(report === undefined ? {} : { report }) })
	const event = (id: string, minutes: number, icon: Extract<Entry, { _tag: "Event" }>["icon"], text: string, subject: string, link: { readonly bot?: string; readonly routine?: string } = {}): Entry =>
		({ _tag: "Event", id, at: at(minutes), icon, text, subject, ...link })

	const cafeReport: Report = {
		id: "cafe-prices", bot: "wren", at: at(60 * 26), read: true, title: "What cafés nearby charge for a 12 oz bag",
		summary: "Our $19.50 sits in the middle. Two of the eight roasters nearby charge $22 or more for a single origin.",
		metrics: [{ label: "Median", value: "$19.00" }, { label: "Ours", value: "$19.50" }, { label: "Range", value: "$16–$24" }],
		chart: { label: "12 oz single origin, nearby roasters", unit: "$", points: [{ label: "Pine St.", value: 16 }, { label: "Commons", value: 17.5 }, { label: "Larkin", value: 18 }, { label: "Ours", value: 19.5 }, { label: "Foundry", value: 19 }, { label: "Halfway", value: 20 }, { label: "Kiln", value: 22 }, { label: "Oro", value: 24 }] },
		sections: [
			{ heading: "Short answer", body: "We could go to **$20.50** on single origins without leaving the pack. Blends are already priced at the median." },
			{ heading: "How I checked", body: "Prices from each roaster's online shop this morning, 12 oz bags only, shipping left out." },
		],
		links: [{ label: "Price sheet", href: "https://sheets.northfield.example/competitor-prices" }],
	}
	reports.push(cafeReport)

	const pending = { _tag: "Pending" } as const
	const extra: Readonly<Record<string, ReadonlyArray<Entry>>> = {
		juno: [
			person("j1", 60 * 27, "Find out what cafés near us charge for a 12 oz bag."),
			reply("j2", "juno", 60 * 27 - 1, "That's Wren's. Handing it over."),
			event("j3", 60 * 27 - 1, "handoff", "Handed to", "Wren", { bot: "wren" }),
			reply("j4", "juno", 60 * 26, "Wren's done: we're in the middle at $19.50.", "cafe-prices"),
			person("j5", 60 * 26 - 3, "Good. Keep prices as they are until January.", { about: "cafe-prices" }),
			reply("j6", "juno", 60 * 26 - 4, "Noted. I've told Pip not to mention prices in posts until then."),
			event("j7", 60 * 26 - 4, "memory", "Remembered", "Prices stay until January"),
			person("j8", 35, "What's left before the holiday blend ships?"),
			reply("j9", "juno", 34, "Two things. The label proofs are in review: https://tracker.northfield.example/issues/NF-212. Dana's refund waits on you: https://help.northfield.example/tickets/4127. The dates are in the plan: https://docs.northfield.example/weekly-plan"),
		],
		sol: [
			person("s1", 60 * 24 * 2 + 30, "Can you add the cafés' numbers separately?", { about: "briefing-5" }),
			reply("s2", "sol", 60 * 24 * 2 + 29, "Yes. From tomorrow they get their own line."),
			person("s3", 50, "How did the wholesale orders do last week?"),
			// the first model was busy, the fallback ran out of time: the person can ask again
			{ _tag: "Reply", id: "s4", from: "sol", at: at(49), startedAt: at(50), status: "done", text: "Reading last week's orders…", model: "Quill 4", fellBack: true, cost: 0.03,
				failed: "The orders app didn't answer in time. Nothing was changed.", plan: ["Read last week's wholesale orders", "Compare them with the week before"] },
		],
		wren: [
			{ _tag: "Person", id: "w1", text: "What cafés near us charge for a 12 oz bag?", at: at(60 * 27 - 1), mentions: [] },
			event("w0", 60 * 27 - 1, "message", "Asked by", "Juno", { bot: "juno" }),
			reply("w2", "wren", 60 * 26, "Here's the comparison. We're in the middle.", "cafe-prices"),
			{
				_tag: "Question", id: "wren-cafes", from: "wren", at: at(60 * 3),
				question: "Which cafés should I check every Monday?",
				detail: "I'll add their 12 oz prices to the green coffee watch.",
				options: [
					{ value: "lantern", label: "Lantern Roasters", description: "Two blocks away, same beans as us" },
					{ value: "fieldnote", label: "Fieldnote Café", description: "Busiest on weekends" },
					{ value: "harbor", label: "Harbor & Pine" },
				],
				multiple: true,
				other: "Another café",
			},
		],
		pip: [
			{
				// raised by this morning's run with nobody watching: it waits 30 minutes, then expires
				_tag: "Action", id: "pip-teaser", from: "pip", at: at(12), expiresAt: at(-18), title: "Publish: holiday blend teaser", tool: "social.publish", state: pending,
				why: "This kind of action always asks.", warnings: ["Anyone can see it once it's posted."],
				fields: [
					{ label: "Account", value: "@northfieldcoffee" },
					{ label: "When", value: "Friday, 9:00 AM" },
					{ label: "Caption", value: "Something warm is coming. Our holiday blend: Guji for berries, Huila for chocolate, roasted this week in small batches. Out Monday the 7th.", kind: "long" },
				],
				choices: [{ id: "approve", label: "Approve & schedule", primary: true }, { id: "later", label: "Not now", dismiss: true }],
			},
		],
		otto: [
			{
				_tag: "Action", id: "otto-reorder", from: "otto", at: at(60 * 15), title: "Order 10 bags of Ethiopia Guji", tool: "supplier.order", state: pending,
				why: "Auto Review wants your OK before this happens.", warnings: ["It spends money: $6,534.00, more than the last three orders."],
				fields: [
					{ label: "Supplier", value: "Halden Imports" },
					{ label: "Lot", value: "Guji natural G1 · 60 kg bags" },
					{ label: "Quantity", value: "10 bags" },
					{ label: "Total", value: "$6,534.00" },
					{ label: "Arrives", value: "In 5 days" },
				],
				choices: [{ id: "approve", label: "Approve order", primary: true }, { id: "later", label: "Not now", dismiss: true }],
			},
		],
		mae: [
			{
				_tag: "Action", id: "mae-refund", from: "mae", at: at(60 * 4), title: "Reply to Dana Whitfield", tool: "helpdesk.reply", state: pending,
				why: "One of your Ask first rules stopped this.", warnings: ["It spends money.", "It can't be unsent."],
				fields: [
					{ label: "Ticket", value: "#4127 · Bag arrived split" },
					{ label: "Refund", value: "$19.50 to the card on file" },
					{ label: "Reply", value: "Hi Dana, I'm sorry your bag arrived split. I've refunded the $19.50, and a fresh bag ships tomorrow at no charge. Thanks for telling us.\n\nMae, for Northfield Coffee", kind: "long" },
				],
				choices: [{ id: "send", label: "Refund & send", primary: true }, { id: "discard", label: "Discard", dismiss: true }],
			},
		],
	}

	const sessions = Object.fromEntries(seats.map((seat) => {
		const all = [...(entries[seat.bot.id] ?? []), ...(extra[seat.bot.id] ?? [])].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
		return [seat.bot.id, {
			bot: seat.bot.id, running: false, entries: all,
			screen: { state: "idle", control: "agent", url: seat.job.url, page: seat.job.page },
		} satisfies Session]
	}))
	const bots = seats.map((seat): Bot => {
		const list = sessions[seat.bot.id]!.entries
		const last = list.at(-1)
		const latest = [...reports].filter((r) => r.bot === seat.bot.id).sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0]
		const waiting = list.find(waitsOnPerson)
		return {
			...seat.bot, at: last?.at ?? at(60), unread: seat.unread === true, state: seat.state ?? "done", paused: false,
			// the next check-in comes due within the rhythm, so the sample always shows one ahead
			...(seat.bot.checkIn === "daily" ? { nextCheckIn: at(-60 * 14) } : seat.bot.checkIn === "4h" ? { nextCheckIn: at(-60 * 2) } : {}),
			status: waiting?._tag === "Question" ? waiting.question : waiting !== undefined ? seat.job.status : latest?.summary.split(". ")[0]?.replace(/\.?$/u, ".") ?? seat.job.status,
			...(seat.bot.id === "otto" ? { threads: roasteryThreads(at) } : {}),
		}
	})

	const launch: ReadonlyArray<Entry> = [
		person("g1", 60 * 5, "@Juno where are we on the holiday blend?", { mentions: ["juno"] }),
		reply("g2", "juno", 60 * 5 - 1, "On track for Monday the 7th. Two open items: label proofs and Guji stock. @Otto, can you confirm stock?"),
		event("g3", 60 * 5 - 1, "handoff", "Handed to", "Otto", { bot: "otto" }),
		reply("g4", "otto", 60 * 5 - 2, "9 days of Guji at this pace. The blend is 40% Guji, so I'd order 10 bags this week. The order is drafted in my messages."),
		reply("g5", "pip", 60 * 5 - 3, "The teaser is ready for Friday. It names the origins but not the price, per Juno's note."),
		person("g6", 60 * 4, "Thanks. @Wren is Halden's price still good?", { mentions: ["wren"] }),
		reply("g7", "wren", 60 * 4 - 1, "Yes: $4.95/lb as of Wednesday, 20 bags left. It's the best Guji on any list I checked."),
	]
	const groups: ReadonlyArray<Group> = [
		{ id: "holiday-blend", name: "Holiday blend launch", members: ["juno", "otto", "pip", "wren"], status: "Wren: Yes: $4.95/lb as of Wednesday.", at: at(60 * 4 - 1), unread: false },
	]

	return {
		bots,
		sessions,
		groups,
		groupSessions: { "holiday-blend": { group: "holiday-blend", entries: launch, working: [] } },
		routines,
		reports,
		memory: {
			juno: [
				{ id: "m1", text: "Prices stay as they are until January.", state: "remembered", savedAt: at(60 * 26), source: { label: "Chat" }, group: "Decisions" },
				{ id: "m2", text: "Anything that spends over $500 waits for Bea.", state: "remembered", savedAt: at(60 * 24 * 20), source: { label: "Instructions" }, group: "How Bea works" },
				{ id: "m3", text: "Bea reads messages at 7:15 and after 4:00; nothing urgent between.", state: "remembered", savedAt: at(60 * 24 * 12), source: { label: "Chat" }, group: "How Bea works" },
				{ id: "m4", text: "Harbor Street Café is the biggest wholesale account.", state: "proposed", savedAt: at(60 * 3), source: { label: "Sol's briefing" }, group: "Accounts" },
			],
			sol: [
				{ id: "m5", text: "Keep the briefing under 200 words; Bea reads it on her phone.", state: "remembered", savedAt: at(60 * 24 * 9), source: { label: "Chat" }, group: "How Bea works" },
				{ id: "m6", text: "Show the cafés' takings on their own line.", state: "remembered", savedAt: at(60 * 24 * 2), source: { label: "Chat" }, group: "How Bea works" },
			],
			otto: [
				{ id: "m7", text: "Flag any coffee under 14 days of stock.", state: "remembered", savedAt: at(60 * 24 * 30), source: { label: "Instructions" }, group: "Rules" },
				{ id: "m8", text: "Halden delivers in 5 days if ordered by Thursday.", state: "remembered", savedAt: at(60 * 24 * 6), source: { label: "Supplier email" }, group: "Suppliers" },
			],
			mae: [
				{ id: "m9", text: "Refunds under $25 can go out with an apology; anything more asks Bea.", state: "proposed", savedAt: at(60 * 4), source: { label: "Chat" }, group: "Rules" },
				{ id: "m10", text: "Wholesale customers get replies within the hour.", state: "proposed", savedAt: at(60 * 2), source: { label: "Taught in chat" }, author: "Ana Ruiz", group: "Rules" },
			],
		},
		skills: {
			juno: [
				{ id: "handoff", name: "Hand off", description: "Sends each request to the bot whose job it is, and reports back.", enabled: true, origin: "Built in", version: "v2" },
				{ id: "plan", name: "Weekly plan", description: "Asks every bot what's ahead and writes one plan.", enabled: true, origin: "Written by Bea", version: "v3" },
				{ id: "risks", name: "Risk sweep", description: "Flags anything a bot has said twice without a fix.", enabled: false, draft: true, origin: "Proposed by Juno", version: "v1" },
			],
			mae: [{ id: "saved", name: "Saved replies", description: "Answers delivery, grind and subscription questions from the saved replies.", enabled: true, origin: "Written by Bea", version: "v4" }],
		},
		teams: {
			mae: {
				shared: true,
				seats: [
					{ id: "bea", name: "Bea Navarro", email: "bea@northfield.example", role: "owner" },
					{ id: "ana", name: "Ana Ruiz", email: "ana@northfield.example", role: "collaborator" },
					{ id: "tomas", name: "Tomás Lind", email: "tomas@northfield.example", role: "manager" },
				],
				invited: [{ id: "inv-1", email: "kei@northfield.example", role: "collaborator" }],
			},
		},
		admin: membersSeed,
		limits: limitsSeed(now),
		activity: activitySeed(now),
		review: reviewSeed,
		shelf: [
			{
				id: "tally", name: "Tally", persona: { shape: "hexagon", color: "brown" }, role: "Bookkeeping", owner: "Tomás Lind",
				instructions: "Answers questions about invoices, supplier payments and what each café spent this month.",
				tools: ["sheets", "mail"], connections: ["mail", "store"], where: ["Direct messages"],
				status: "Ready when you message it.", at: at(60 * 24 * 3), unread: false, state: "idle", paused: false, primary: false,
			},
			{
				id: "lark", name: "Lark", persona: { shape: "triangle", color: "orange" }, role: "Café rotas", owner: "Ana Ruiz",
				instructions: "Knows who works at each café this week, and finds cover when someone's out.",
				tools: ["sheets", "calendar"], connections: ["calendar", "chat"], where: ["Direct messages", "#cafes"],
				status: "Ready when you message it.", at: at(60 * 24 * 6), unread: false, state: "idle", paused: false, primary: false,
			},
		],
		sharing: { mae: { helpdesk: "Tomás Lind" } },
		secrets: {
			otto: [
				{ id: "s-halden", name: "HALDEN_LOGIN", host: "halden.example", kind: "login", username: "orders@northfield.example", stage: "signedIn", savedAt: at(60 * 24 * 12), savedBy: "Bea Navarro" },
				{ id: "s-millworks", name: "MILLWORKS_LOGIN", host: "millworks.example", kind: "login", username: "bea@northfield.example", stage: "rejected", note: "The password was wrong. Change it, then sign in again.", savedAt: at(60 * 24 * 40), savedBy: "Bea Navarro" },
				{ id: "s-portline", name: "PORTLINE_API_KEY", host: "api.portline.example", kind: "key", savedAt: at(60 * 24 * 5), savedBy: "Tomás Lind" },
			],
			mae: [{ id: "s-helpdesk", name: "HELPDESK_TOKEN", host: "api.helpdesk.example", kind: "key", savedAt: at(60 * 24 * 30), savedBy: "Bea Navarro" }],
		},
		pages: [
			{
				id: "green-coffee", bot: "wren", title: "Green coffee prices", revisions: 6, updatedAt: at(60 * 20), url: null,
				summary: "What the five importers charge per pound, rewritten every Wednesday.",
				body: "## This week\n\nPrices are up **4%** on last week, led by Ethiopian lots.\n\n| Importer | Washed Ethiopia | Colombia | Brazil |\n| --- | --- | --- | --- |\n| Halden | $6.40 | $5.10 | $3.90 |\n| Ridgeway | $6.10 | $5.30 | $4.05 |\n| Cask & Co | $6.75 | $5.05 | $3.85 |\n\n## Worth a look\n\n- Ridgeway's Guji is the cheapest washed lot this month.\n- Brazil is flat for the third week.\n",
			},
			{
				id: "support-week", bot: "mae", title: "Support this week", revisions: 3, updatedAt: at(60 * 3), url: "https://pages.northfield.example/p/7Kq2mX",
				summary: "Tickets by topic, and what's still waiting on someone.",
				body: "## 42 tickets, 38 closed\n\n- Delivery: 19\n- Grind and brewing: 11\n- Subscriptions: 8\n- Other: 4\n\n## Waiting\n\n1. A refund over $25 for order 5012, waiting on Bea.\n2. A wholesale question for Otto.\n",
			},
		],
	}
}

/** Starting points on the new-bot page: one sentence each. */
export const suggestions: ReadonlyArray<{ readonly id: string; readonly label: string; readonly sentence: string }> = [
	{ id: "reviews", label: "Review watcher", sentence: "Every morning at 8, read new reviews of our cafés and post a summary in #cafes, called Critic." },
	{ id: "pricing", label: "Price checker", sentence: "Every Monday at 9, check what competitors charge for 12 oz bags and send me a report." },
	{ id: "wholesale", label: "Wholesale follow-up", sentence: "Every Friday at 3 PM, email wholesale accounts that haven't ordered in two weeks, called Rally." },
]

/**
 * Thirty days of what the bots cost, by bot, person and day: Mae answers often and cheaply, Wren's
 * research calls a model with no known price, and the month holds more sessions than a report reads.
 */
export const usageSample = (now: number): ReadonlyArray<UsageRow> => {
	// per day: sessions, requests and tokens per session, dollars per thousand tokens, unpriced requests per session
	const work: ReadonlyArray<{ readonly bot: string; readonly people: ReadonlyArray<string>; readonly sessions: number; readonly requests: number; readonly tokens: number; readonly rate: number; readonly unpriced?: number }> = [
		{ bot: "juno", people: ["Bea Navarro", "Tomás Lind"], sessions: 4, requests: 9, tokens: 18_000, rate: 0.006 },
		{ bot: "sol", people: ["Bea Navarro"], sessions: 1, requests: 14, tokens: 42_000, rate: 0.006 },
		{ bot: "wren", people: ["Bea Navarro", "Ana Ruiz"], sessions: 2, requests: 22, tokens: 61_000, rate: 0.006, unpriced: 3 },
		{ bot: "pip", people: ["Ana Ruiz"], sessions: 3, requests: 6, tokens: 9_500, rate: 0.004 },
		{ bot: "otto", people: ["Tomás Lind"], sessions: 2, requests: 11, tokens: 24_000, rate: 0.006 },
		{ bot: "mae", people: ["Bea Navarro", "Ana Ruiz"], sessions: 6, requests: 4, tokens: 5_200, rate: 0.002 },
	]
	return Array.from({ length: 30 }, (_, ago) => new Date(now - ago * 86_400_000).toISOString().slice(0, 10)).flatMap((day, ago) =>
		work.flatMap((w) => w.people.flatMap((person, i) => {
			// a quieter weekend, and the second person asks less
			const sessions = Math.max(0, Math.round(w.sessions * (ago % 7 >= 5 ? 0.5 : 1) / (i + 1)) - ((ago + i) % 3 === 0 ? 1 : 0))
			if (sessions === 0) return []
			const tokens = sessions * w.tokens
			return [{
				bot: w.bot, person, day, sessions, requests: sessions * w.requests, tokens,
				cost: Math.round((tokens / 1000) * w.rate * 100) / 100, unpriced: sessions * (w.unpriced ?? 0),
			}]
		})))
}

/**
 * The team's limit with room to spare, Wren's close to what its research spent this month (near the
 * limit), and Juno's well clear: whatever day of the month it is.
 */
export const limitsSeed = (now: number): Limits => {
	const rows = usageSample(now)
	const roundUp = (n: number, to: number) => Math.max(to, Math.ceil(n / to) * to)
	return {
		team: roundUp(usedThisMonth(rows, now) * 1.6, 50),
		bots: { wren: roundUp(usedThisMonth(rows, now, "wren") / 0.88, 1), juno: roundUp(usedThisMonth(rows, now, "juno") * 3, 10) },
	}
}
