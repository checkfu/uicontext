import type { Bot, Report } from "../domain/Bot.ts"
import { formatList, formatNumber } from "../../../domain/Format.ts"

// How the sample's bots sound: the report a bot writes when it runs a job nobody scripted, and what
// each says in a group. Both follow the bot's line of work, read from its role and instructions, and
// both are deterministic: the same bot, job and day give the same numbers. A real backend replaces
// this with the model's own words.

export type Intent = "reviews" | "sales" | "research" | "social" | "support" | "ops" | "briefing" | "lead" | "general"

const intents: ReadonlyArray<readonly [Intent, RegExp]> = [
	["reviews", /\breviews?\b|\bratings?\b/iu],
	["briefing", /\bbrief(?:ing)?\b|\bdigest\b/iu],
	["sales", /\bsales\b|\brevenue\b|\bnumbers\b|\bwholesale\b/iu],
	["research", /\bresearch\b|\bcompetitors?\b|\bmarkets?\b|\bprices?\b|\blook into\b/iu],
	["social", /\bsocial\b|\bposts?\b|\bcontent\b|\bcaptions?\b|\binstagram\b/iu],
	["support", /\bsupport\b|\btickets?\b|\brefunds?\b|\bcustomers?\b/iu],
	["ops", /\bops\b|\binventory\b|\bstock\b|\breorder\b|\broast\b|\bshipments?\b/iu],
]

/** A bot's line of work: its role first, then its instructions. */
export const intentOf = (bot: Pick<Bot, "role" | "instructions" | "primary">): Intent =>
	bot.primary ? "lead"
		: intents.find(([, pattern]) => pattern.test(bot.role))?.[0] ?? intents.find(([, pattern]) => pattern.test(bot.instructions))?.[0] ?? "general"

/** The line of work a question is about, by its words: "post about the reviews" is social before reviews. */
const askedFor = (text: string): ReadonlyArray<Intent> => intents.filter(([, pattern]) => pattern.test(text)).map(([intent]) => intent)

/** A small seeded generator: the same seed gives the same numbers. */
const seeded = (seed: string) => {
	let h = 2166136261
	for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
	return (min: number, max: number) => {
		h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)
		return min + ((h >>> 0) % (max - min + 1))
	}
}

const number = (n: number, digits = 0) => formatNumber(n, "en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })
const money = (n: number) => formatNumber(n, "en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 })
const signed = (n: number, digits = 0, unit = "") => `${n > 0 ? "+" : n < 0 ? "−" : "±"}${number(Math.abs(n), digits)}${unit}`
const tone = (n: number) => (n > 0 ? "good" as const : n < 0 ? "bad" as const : "neutral" as const)
const channelOf = (bot: Bot) => bot.where.find((w) => w.startsWith("#"))

/** The things an instruction is about: "check what competitors charge for 12 oz bags" is about "12 oz bags". */
const subjectOf = (instruction: string) => {
	const about = /\b(?:about|on|for|of)\s+([^,.;]+?)(?:\s+(?:and|then|in|to)\b|[,.;]|$)/iu.exec(instruction)?.[1]?.trim()
	return about !== undefined && about.length > 2 ? about.replace(/^(?:the|our|my)\s+/iu, "") : "what you asked"
}

type Draft = Omit<Report, "id" | "bot" | "at" | "read">

const cafes = ["Harbor", "Mill", "Station", "Main St"]

const reviews = (bot: Bot, title: string, instruction: string, n: (min: number, max: number) => number): Draft => {
	const count = n(11, 19)
	const last = count - n(-3, 6)
	const avg = n(43, 47) / 10
	const lastAvg = avg - n(-2, 2) / 10
	const scores = cafes.map((_, i) => (i === 3 ? n(38, 42) : n(44, 49)) / 10)
	const channel = channelOf(bot) ?? "#cafes"
	return {
		title,
		summary: `${count} new reviews this week, averaging ${number(avg, 1)}. Main Street slipped to ${number(scores[3]!, 1)} over Saturday waits; the holiday blend is the most praised thing we sell.`,
		metrics: [
			{ label: "New reviews", value: number(count), change: signed(count - last), tone: tone(count - last) },
			{ label: "Average", value: `${number(avg, 1)} ★`, change: signed(avg - lastAvg, 1), tone: tone(avg - lastAvg) },
			{ label: "Lowest café", value: `Main St · ${number(scores[3]!, 1)}` },
		],
		chart: { label: "Average rating by café, this week", points: cafes.map((label, i) => ({ label, value: scores[i]! })) },
		sections: [
			{ heading: "What you asked", body: instruction },
			{ heading: "In their words", body: [
				`> “The holiday blend tastes like the first cold morning. Bought two bags.” — Maps review, Harbor, ★★★★★`,
				`> “Mobile order was ready before I parked. Staff remembered my name.” — Yelp, Mill, ★★★★★`,
				`> “Waited 15 minutes on Saturday for a cortado. Good coffee, slow line.” — Maps review, Main St, ★★★`,
			].join("\n\n") },
			{ heading: "Themes", body: `**Praise**\n- Holiday blend, named in ${n(4, 6)} reviews\n- Friendly staff at Mill and Harbor\n- Fast mobile pickup\n\n**Complaints**\n- Saturday waits at Main Street (${n(3, 4)} reviews)\n- Oat milk ran out at Station once` },
			{ heading: `Suggested post for ${channel}`, body: `> This week: ${count} reviews, ${number(avg, 1)} stars on average. The holiday blend is winning people over; Main Street's Saturday line is the one thing to fix. Thanks, everyone.` },
			{ heading: "Next step", body: "Add a second barista at Main Street on Saturdays from 8 to 11. I'll check whether the wait comes up again next week." },
		],
		links: [{ label: "All reviews this week", href: "https://reviews.northfield.example/week" }],
	}
}

const sales = (title: string, instruction: string, n: (min: number, max: number) => number): Draft => {
	const days = ["Fri", "Sat", "Sun", "Mon", "Tue", "Wed", "Thu"].map((label) => ({ label, value: n(43, 62) * 100 + n(0, 9) * 10 }))
	const total = days.reduce((sum, d) => sum + d.value, 0)
	const change = n(-8, 12)
	return {
		title,
		summary: `${money(total)} over the last seven days, ${change >= 0 ? "up" : "down"} ${Math.abs(change)}% on the week before. ${days.reduce((a, b) => (b.value > a.value ? b : a)).label} was the best day.`,
		metrics: [
			{ label: "Revenue, 7 days", value: money(total), change: signed(change, 0, "%"), tone: tone(change) },
			{ label: "Orders", value: number(n(560, 720)), change: signed(n(-30, 45)), tone: "neutral" },
			{ label: "Average order", value: money(n(19, 26)) },
		],
		chart: { label: "Revenue by day", unit: "$", points: days },
		sections: [
			{ heading: "What you asked", body: instruction },
			{ heading: "What moved", body: `- Online grew ${n(3, 9)}%; the gift box carried it.\n- Wholesale was flat; Harbor Street moved its order a day.\n- Cafés held steady.` },
			{ heading: "Next step", body: "Put the gift box at the top of the shop's front page through the holidays." },
		],
		links: [{ label: "Sales sheet", href: "https://sheets.northfield.example/sales" }],
	}
}

const research = (title: string, instruction: string, n: (min: number, max: number) => number): Draft => {
	const subject = subjectOf(instruction)
	const roasters = ["Pine St.", "Commons", "Larkin", "Foundry", "Halfway", "Kiln"].map((label) => ({ label, value: n(160, 230) / 10 }))
	const median = [...roasters].sort((a, b) => a.value - b.value)[3]!.value
	return {
		title,
		summary: `Checked ${roasters.length} roasters on ${subject}. The middle of the pack is $${number(median, 2)}; we sit at $19.50.`,
		metrics: [
			{ label: "Median", value: `$${number(median, 2)}` },
			{ label: "Ours", value: "$19.50" },
			{ label: "Roasters checked", value: number(roasters.length) },
		],
		chart: { label: subject, unit: "$", points: roasters },
		sections: [
			{ heading: "What you asked", body: instruction },
			{ heading: "Findings", body: `- ${roasters.filter((r) => r.value > 19.5).length} of ${roasters.length} charge more than we do.\n- Single origins carry a $1–3 premium everywhere.\n- Two roasters added holiday blends this month.` },
			{ heading: "Next step", body: "Hold prices through January, then look again at single origins." },
		],
		links: [{ label: "Price sheet", href: "https://sheets.northfield.example/competitor-prices" }],
	}
}

const social = (bot: Bot, title: string, instruction: string, n: (min: number, max: number) => number): Draft => {
	const reach = n(38, 64) * 100
	const change = n(-6, 18)
	return {
		title,
		summary: `${number(reach)} people reached this week, ${change >= 0 ? "up" : "down"} ${Math.abs(change)}%. The roastery video did best; a holiday blend teaser is drafted.`,
		metrics: [
			{ label: "Reach", value: number(reach), change: signed(change, 0, "%"), tone: tone(change) },
			{ label: "Saves", value: number(n(120, 260)) },
			{ label: "New followers", value: number(n(40, 120)) },
		],
		chart: { label: "Reach by post", points: ["Roastery", "Latte art", "Guji lot", "Gift box"].map((label) => ({ label, value: n(600, 2400) })) },
		sections: [
			{ heading: "What you asked", body: instruction },
			{ heading: "Draft", body: `> The holiday blend is back. Guji, Huila and a little patience. In cafés Monday.\n\nGoes out ${channelOf(bot) === undefined ? "Friday at 10" : `to ${channelOf(bot)} Friday at 10`} once you approve it.` },
			{ heading: "Next step", body: "Approve the teaser, and I'll schedule the launch post for Monday morning." },
		],
		links: [],
	}
}

const support = (title: string, instruction: string, n: (min: number, max: number) => number): Draft => {
	const opened = n(18, 34)
	const answered = opened - n(1, 4)
	return {
		title,
		summary: `${opened} tickets this week; ${answered} answered, median first reply ${n(14, 40)} minutes. Late shipments are the top reason.`,
		metrics: [
			{ label: "Tickets", value: number(opened), change: signed(n(-6, 6)), tone: "neutral" },
			{ label: "Answered", value: number(answered) },
			{ label: "Waiting on you", value: number(opened - answered) },
		],
		chart: { label: "Tickets by reason", points: ["Late", "Damaged", "Billing", "Other"].map((label, i) => ({ label, value: n(2, 10 - i) })) },
		sections: [
			{ heading: "What you asked", body: instruction },
			{ heading: "Themes", body: "- Late shipments from the Tuesday carrier pickup.\n- Two split bags, both refunded.\n- Questions about the holiday blend's ship date." },
			{ heading: "Next step", body: "Move Tuesday's pickup to the morning slot; most late tickets trace to it." },
		],
		links: [{ label: "Help desk", href: "https://help.northfield.example/tickets" }],
	}
}

const ops = (title: string, instruction: string, n: (min: number, max: number) => number): Draft => {
	const lots = ["Guji", "Huila", "Sumatra", "Decaf"].map((label) => ({ label, value: n(6, 40) }))
	const low = lots.reduce((a, b) => (b.value < a.value ? b : a))
	return {
		title,
		summary: `${low.label} is lowest at ${low.value} days of green coffee. ${n(1, 3)} shipments are running late.`,
		metrics: [
			{ label: "Lowest stock", value: `${low.label} · ${low.value} days` },
			{ label: "Orders to ship", value: number(n(24, 48)) },
			{ label: "Late shipments", value: number(n(1, 3)) },
		],
		chart: { label: "Days of green coffee left", unit: "days", points: lots },
		sections: [
			{ heading: "What you asked", body: instruction },
			{ heading: "Watch", body: `- ${low.label} runs out first; a reorder takes 5 days to land.\n- The roast plan needs Huila on Thursday.` },
			{ heading: "Next step", body: `Reorder ${low.label} this week; I can draft it for your OK.` },
		],
		links: [{ label: "Roastery sheet", href: "https://sheets.northfield.example/roastery" }],
	}
}

const general = (title: string, instruction: string, n: (min: number, max: number) => number): Draft => {
	const subject = subjectOf(instruction)
	const found = n(4, 9)
	return {
		title,
		summary: `Went through ${subject}: ${found} things worth knowing, ${n(1, 3)} that need a decision.`,
		metrics: [{ label: "Found", value: number(found) }, { label: "Need a decision", value: number(n(1, 3)) }],
		sections: [
			{ heading: "What you asked", body: instruction },
			{ heading: "What I found", body: `- The most recent changes to ${subject} are from this week.\n- Two items repeat what last week's notes said.\n- One item has no owner yet.` },
			{ heading: "Next step", body: `Pick an owner for the open item on ${subject}; I'll follow up with them.` },
		],
		links: [],
	}
}

/** The report a bot writes for a job it has no script for, from its line of work and the instruction. */
export const reportFor = (bot: Bot, title: string, instruction: string, at: string): Draft => {
	const n = seeded(`${bot.id}|${title}|${at.slice(0, 10)}`)
	const intent = intentOf(bot)
	switch (intent) {
		case "reviews": return reviews(bot, title, instruction, n)
		case "sales":
		case "briefing": return sales(title, instruction, n)
		case "research": return research(title, instruction, n)
		case "social": return social(bot, title, instruction, n)
		case "support": return support(title, instruction, n)
		case "ops": return ops(title, instruction, n)
		default: return general(title, instruction, n)
	}
}

/** What a question is about: "What should we post about the new reviews?" is about "the new reviews". */
export const topicOf = (text: string) => {
	const plain = text.replace(/@[\w-]+/gu, "").replace(/\s+/gu, " ").trim()
	const about = /\babout\s+([^?.!,]+?)(?:\s+(?:and|weigh|too)\b|[?.!,]|$)/iu.exec(plain)?.[1]?.trim()
	return about ?? (plain.split(/[?.!]/u)[0]?.trim().toLowerCase() || "this")
}

/** What a bot says in a group, in its own voice and from its line of work. */
export const groupLine = (bot: Bot, text: string): string => {
	const topic = topicOf(text)
	const posting = /\bposts?\b|\bshare\b|\bannounce/iu.test(text)
	switch (intentOf(bot)) {
		case "reviews": return `On ${topic}: 14 this week, 4.6 stars. The holiday blend got named in five, so that's the story. I'd quote “tastes like the first cold morning” and leave Main Street's Saturday wait out until it's fixed.`
		case "social": return posting
			? `For ${topic}, a thank-you post: one customer quote, a photo of the holiday blend bags, no numbers. Draft: “You said it tastes like the first cold morning. We agree.” I can have it ready for Friday at 10.`
			: `From the social side, ${topic} would make a good carousel. I'll draft one if we want it.`
		case "support": return `From support: ${topic} line up with the tickets. Three people wrote in about the Saturday wait at Main Street and one about a split bag, both handled. ${posting ? "So post the praise, but don't promise speed yet." : "Nothing there needs you."}`
		case "research": return `For context on ${topic}: two roasters nearby posted review roundups last month, and the ones quoting a real customer got twice the saves.`
		case "sales": case "briefing": return `The numbers behind ${topic}: online orders are up 6% the week the reviews landed, mostly the holiday blend. Worth leaning on.`
		case "ops": return `On ${topic}: if we push the holiday blend, we have 9 days of Guji. I'd reorder before the post goes out.`
		case "lead": return `On ${topic}: let me pull in whoever knows it best.`
		default: return `On ${topic}: from what I see as ${bot.role.toLowerCase()}, ${bot.instructions.charAt(0).toLowerCase()}${bot.instructions.slice(1).replace(/\.$/u, "")} is where I'd start.`
	}
}

/** The bot a question belongs to, among those not already answering. */
export const bestFit = (text: string, bots: ReadonlyArray<Bot>): Bot | undefined => {
	for (const intent of askedFor(text)) {
		const bot = bots.find((b) => !b.paused && !b.primary && intentOf(b) === intent)
		if (bot !== undefined) return bot
	}
	return undefined
}

/** The primary bot's wrap-up: who does what, decided. */
export const wrapLine = (owner: Bot | undefined, others: ReadonlyArray<Bot>, text: string) => {
	const topic = topicOf(text)
	if (owner === undefined) return `Noted on ${topic}. Nobody here owns it yet; I'll take it and report back tomorrow.`
	const rest = others.filter((b) => b.id !== owner.id)
	return `Decided: @${owner.name} takes ${topic}${rest.length > 0 ? `, with ${formatList(rest.map((b) => b.name), "en-US")}'s points in it` : ""}. I'll check it before anything goes out.`
}
