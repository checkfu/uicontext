import { Schema } from "effect"
import { formatCount } from "../../../domain/Format.ts"
import { ChangePolicy, type Standing } from "../../../domain/ChangePolicy.ts"
import { ApprovalChoice, ApprovalField, ApprovalState } from "../../../domain/Approval.ts"
import { ComputerControl, ComputerState } from "../../../domain/Computer.ts"
import { MemoryEntry } from "../../../domain/Memory.ts"
import { AskInput, AskOption } from "../../../domain/Question.ts"
import { Persona, personaFor, PersonaState } from "../../../domain/Persona.ts"
import { RoutineResult } from "../../../domain/Routine.ts"
import { nextRun, Schedule, scheduleSentence } from "../../../domain/Schedule.ts"
import { Skill } from "../../../domain/Skill.ts"
import type { ModelOffer } from "../../../domain/ModelOffer.ts"

// The nouns of Bots. A bot is a teammate with a persona (a face and a name), a role, the tools and
// connections it may use and the places it works. It runs routines on a schedule; each run ends in a
// report you can read and follow up on. You message a bot like a person, alone or in a group with
// other bots, and the primary bot hands work to the others. Memory and skills are what it has learned.

/**
 * A thread in a team chat channel the bot answered. A message an app posted has no person behind it,
 * so no card could wait for an answer there: what it did then follows the nobody-to-ask rule.
 */
export const ChannelThread = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	channel: Schema.String,
	at: Schema.String,
	/** who posted it: a member's name, or the app's */
	from: Schema.String,
	/** set when an app posted it, so nobody could answer a card */
	app: Schema.optional(Schema.Boolean),
	text: Schema.String,
	/** what the bot said back in the thread */
	reply: Schema.String,
	/** what the post asked it to do, as Auto Review read it */
	action: Schema.optional(Schema.Struct({ title: Schema.String, tool: Schema.optional(Schema.String), fields: Schema.Array(Schema.Struct({ label: Schema.String, value: Schema.String })) })),
	/** "Ran with nobody to ask", "Stopped: nobody to ask", "Waiting on Tomás Lind" */
	outcome: Schema.Struct({ state: Schema.Literals(["ran", "stopped", "waiting"]), label: Schema.String, why: Schema.String }),
})
export type ChannelThread = typeof ChannelThread.Type

export const Bot = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	persona: Persona,
	/** what it's for, in a few words: "Morning briefing" */
	role: Schema.String,
	/** how it works, in the person's words: the persona it follows */
	instructions: Schema.String,
	/** the tool ids it may use, from `tools` */
	tools: Schema.Array(Schema.String),
	/** the connection ids it may use, from `connections` */
	connections: Schema.Array(Schema.String),
	/** where it posts and listens: "Direct messages", "#orders" */
	where: Schema.Array(Schema.String),
	/** its latest line, a result and what's next: "Briefing sent. Wholesale is down 12%." */
	status: Schema.String,
	/** ISO 8601: when it last spoke */
	at: Schema.String,
	unread: Schema.Boolean,
	state: PersonaState,
	/** what it's doing right now, while it works: "Reading yesterday's orders" */
	activity: Schema.optional(Schema.String),
	/** a paused bot runs no routines and takes no messages */
	paused: Schema.Boolean,
	/** the bot that coordinates the others */
	primary: Schema.Boolean,
	/** kept at the top of the sidebar */
	pinned: Schema.optional(Schema.Boolean),
	/** what it says reaches your devices as alerts; on unless you turn it off */
	alerts: Schema.optional(Schema.Boolean),
	/** how often it writes to you with what's done and what needs you */
	checkIn: Schema.optional(Schema.Literals(["off", "4h", "daily", "weekly"])),
	/** the model it runs on, by id; the default when left out */
	model: Schema.optional(Schema.String),
	/** the model a step is asked again on when `model` is overloaded; none when left out */
	fallback: Schema.optional(Schema.String),
	/** ISO 8601: its next check-in, while it has a rhythm */
	nextCheckIn: Schema.optional(Schema.String),
	/** in team chat, the channels where it answers every message; elsewhere it answers when mentioned */
	answersAll: Schema.optional(Schema.Array(Schema.String)),
	/** its latest threads in team chat channels, newest first */
	threads: Schema.optional(Schema.Array(ChannelThread)),
	/** the coworker who made it and shared it with the team; you talk to it, they change it */
	owner: Schema.optional(Schema.String),
	/** why you can't change it, said where its controls would be; absent when you can */
	locked: Schema.optional(Schema.String),
})
export type Bot = typeof Bot.Type

export type CheckIn = NonNullable<Bot["checkIn"]>

/** The check-in rhythms, in order, with their words and the time between check-ins. */
export const checkIns: ReadonlyArray<{ readonly value: CheckIn; readonly label: string; readonly every: number | null }> = [
	{ value: "off", label: "Off", every: null },
	{ value: "4h", label: "4 hours", every: 4 * 3_600_000 },
	{ value: "daily", label: "Daily", every: 24 * 3_600_000 },
	{ value: "weekly", label: "Weekly", every: 7 * 24 * 3_600_000 },
]

/** What changes a bot's own settings: pinning, alerts, and its check-in rhythm. */
export const SettingChange = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Pin", { on: Schema.Boolean }),
	Schema.TaggedStruct("Alerts", { on: Schema.Boolean }),
	Schema.TaggedStruct("CheckIn", { rhythm: Schema.Literals(["off", "4h", "daily", "weekly"]) }),
	/** the model it thinks with; a turn keeps the one it started on */
	Schema.TaggedStruct("Model", { model: Schema.String }),
	/** the model a step is asked again on when the first is overloaded; "" for none */
	Schema.TaggedStruct("Fallback", { model: Schema.String }),
])
export type SettingChange = typeof SettingChange.Type

/** A number a report leads with. */
export const Metric = /* @__PURE__ */ Schema.Struct({
	label: Schema.String,
	value: Schema.String,
	/** against the last report: "+8%", "−3" */
	change: Schema.optional(Schema.String),
	/** whether the change is good news */
	tone: Schema.optional(Schema.Literals(["good", "bad", "neutral"])),
})
export type Metric = typeof Metric.Type

export const ReportChart = /* @__PURE__ */ Schema.Struct({
	label: Schema.String,
	/** how a value reads: "$", "%", "days" */
	unit: Schema.optional(Schema.String),
	points: Schema.Array(Schema.Struct({ label: Schema.String, value: Schema.Number })),
})
export type ReportChart = typeof ReportChart.Type

/** What a bot hands back after a run or a request: a summary, numbers, a chart, sections and links. */
export const Report = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	bot: Schema.String,
	title: Schema.String,
	at: Schema.String,
	summary: Schema.String,
	metrics: Schema.Array(Metric),
	chart: Schema.optional(ReportChart),
	/** each body is Markdown */
	sections: Schema.Array(Schema.Struct({ heading: Schema.String, body: Schema.String })),
	links: Schema.Array(Schema.Struct({ label: Schema.String, href: Schema.String })),
	/** the routine whose run wrote it */
	routine: Schema.optional(Schema.String),
	/** the person has opened it */
	read: Schema.Boolean,
})
export type Report = typeof Report.Type

/** A file sent with a message: its name, size in bytes and media type. */
export const SentFile = /* @__PURE__ */ Schema.Struct({ id: Schema.String, name: Schema.String, size: Schema.Number, type: Schema.String })
export type SentFile = typeof SentFile.Type

export const Entry = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Person", {
		id: Schema.String,
		text: Schema.String,
		at: Schema.String,
		mentions: Schema.Array(Schema.String),
		/** the report this follows up on */
		about: Schema.optional(Schema.String),
		files: Schema.optional(Schema.Array(SentFile)),
	}),
	Schema.TaggedStruct("Reply", {
		id: Schema.String,
		/** the bot speaking; in a group, one of several */
		from: Schema.String,
		text: Schema.String,
		at: Schema.String,
		/** working: no words yet, `doing` says what it's on */
		status: Schema.Literals(["working", "done", "stopped"]),
		doing: Schema.optional(Schema.String),
		report: Schema.optional(Schema.String),
		/** when the bot began, so the turn's length shows under it */
		startedAt: Schema.optional(Schema.String),
		/** the turn failed: why, in words for the person; what it said before stays in `text` */
		failed: Schema.optional(Schema.String),
		/** the model the turn ran on, by name */
		model: Schema.optional(Schema.String),
		/** the first model was busy, so a step was asked again on the bot's fallback */
		fellBack: Schema.optional(Schema.Boolean),
		/** what the turn cost, in dollars, once it ended */
		cost: Schema.optional(Schema.Number),
		/** the steps the bot set out before it worked; `doing` is the one it's on */
		plan: Schema.optional(Schema.Array(Schema.String)),
	}),
	/** something that happened: a routine made, work handed to another bot */
	Schema.TaggedStruct("Event", {
		id: Schema.String,
		at: Schema.String,
		icon: Schema.Literals(["routine", "handoff", "message", "memory", "pause", "check"]),
		text: Schema.String,
		subject: Schema.optional(Schema.String),
		/** what the subject opens */
		routine: Schema.optional(Schema.String),
		bot: Schema.optional(Schema.String),
	}),
	/** the bot needs an answer to go on, and waits */
	Schema.TaggedStruct("Question", {
		id: Schema.String,
		from: Schema.String,
		at: Schema.String,
		question: Schema.String,
		/** why it asks, or what it will do with the answer */
		detail: Schema.optional(Schema.String),
		/** choices to pick from; without them, the person types an answer */
		options: Schema.optional(Schema.Array(AskOption)),
		multiple: Schema.optional(Schema.Boolean),
		/** with options: a typed answer is allowed too, under this label */
		other: Schema.optional(Schema.String),
		input: Schema.optional(AskInput),
		/** the person's answer, once given: an option's value, values joined by ", ", or what they typed */
		answer: Schema.optional(Schema.String),
		/** the bot moved on without an answer, and why */
		closed: Schema.optional(Schema.String),
	}),
	/** an action with outside impact, waiting on the person */
	Schema.TaggedStruct("Action", {
		id: Schema.String,
		from: Schema.String,
		at: Schema.String,
		title: Schema.String,
		tool: Schema.optional(Schema.String),
		fields: Schema.Array(ApprovalField),
		/** what Auto Review says to watch for: "It can't be unsent." */
		warnings: Schema.optional(Schema.Array(Schema.String)),
		/** why it asks instead of running: "One of your Ask first rules stopped this." */
		why: Schema.optional(Schema.String),
		/** a card raised with nobody watching (a routine's run) waits CARD_LIFETIME, then expires unanswered */
		expiresAt: Schema.optional(Schema.String),
		choices: Schema.Array(ApprovalChoice),
		state: ApprovalState,
		/** after an approval, "offer" shows "Always allow next time"; "saved" once its rule is kept */
		rule: Schema.optional(Schema.Literals(["offer", "saved"])),
	}),
])
export type Entry = typeof Entry.Type

/** A card's details, with why it asks while it waits. */
export const cardFields = (entry: Extract<Entry, { _tag: "Action" }>) =>
	entry.why !== undefined && entry.state._tag === "Pending" ? [...entry.fields, { label: "Why", value: entry.why }] : entry.fields

/** How long a card raised with nobody watching waits for an answer before it expires. */
export const CARD_LIFETIME = 30 * 60_000

/** "Expires in 18 minutes" on a waiting card that will expire; nothing otherwise. */
export const expiresWords = (entry: Extract<Entry, { _tag: "Action" }>, now: string): string | undefined => {
	if (entry.expiresAt === undefined || entry.state._tag !== "Pending") return undefined
	const minutes = Math.max(1, Math.ceil((Date.parse(entry.expiresAt) - Date.parse(now)) / 60_000))
	return `Expires in ${formatCount(minutes, "minute")}`
}

/** The card's `expires`, ready to spread into its props. */
export const expiresProp = (entry: Extract<Entry, { _tag: "Action" }>, now: string): { readonly expires?: string } => {
	const expires = expiresWords(entry, now)
	return expires === undefined ? {} : { expires }
}

/** A card that waits on the person: an action to approve, or a question still open. */
export const waitsOnPerson = (entry: Entry) =>
	(entry._tag === "Action" && entry.state._tag === "Pending") || (entry._tag === "Question" && entry.answer === undefined && entry.closed === undefined)

/** A question entry as the card's props, less who may answer and the outcome. */
export const questionProps = (entry: Extract<Entry, { _tag: "Question" }>, bot: Bot | undefined) => ({
	id: entry.id,
	question: entry.question,
	actor: { id: entry.from, name: bot?.name ?? "Bot", kind: "agent" as const },
	...(entry.detail === undefined ? {} : { detail: entry.detail }),
	...(entry.options === undefined ? {} : { options: entry.options }),
	...(entry.multiple === undefined ? {} : { multiple: entry.multiple }),
	...(entry.other === undefined ? {} : { other: entry.other }),
	...(entry.input === undefined ? {} : { input: entry.input }),
	...(entry.closed === undefined ? {} : { closed: entry.closed }),
	answer: entry.answer === undefined ? null : { value: entry.answer, actor: me },
})

/** The bot's own computer. */
export const Screen = /* @__PURE__ */ Schema.Struct({
	state: ComputerState,
	control: ComputerControl,
	url: Schema.optional(Schema.String),
	/** why it asks for the person: "Enter the code from your phone; I'll wait." */
	note: Schema.optional(Schema.String),
	page: Schema.Struct({ title: Schema.String, lines: Schema.Array(Schema.String), highlight: Schema.optional(Schema.Number) }),
	/** while the person has it: when they last clicked or typed on it, which starts their quiet time again */
	keptAt: Schema.optional(Schema.String),
})
export type Screen = typeof Screen.Type

/** How long the person may leave a screen they took untouched before it goes back to the bot. */
export const TAKE_OVER_IDLE = 5 * 60_000

/** What a person holding the screen reads: when it goes back. */
export const quietNote = (bot: string): string => `${bot} takes it back after ${TAKE_OVER_IDLE / 60_000} minutes without a click or key.`

/** What the bot says when it takes its screen back from a person who went quiet for `idle` milliseconds. */
export const timedOutWords = (idle: number): string =>
	`You stopped using my screen for ${Math.max(1, Math.floor(idle / 60_000))} minutes, so I took it back and stopped waiting for you. Tell me to carry on, or take over again when you're ready.`

/** A direct conversation with one bot, and its computer. */
export const Session = /* @__PURE__ */ Schema.Struct({
	bot: Schema.String,
	entries: Schema.Array(Entry),
	screen: Screen,
	running: Schema.Boolean,
})
export type Session = typeof Session.Type

/** A conversation with several bots and you. */
export const Group = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	members: Schema.Array(Schema.String),
	status: Schema.String,
	at: Schema.String,
	unread: Schema.Boolean,
})
export type Group = typeof Group.Type

export const GroupSession = /* @__PURE__ */ Schema.Struct({
	group: Schema.String,
	entries: Schema.Array(Entry),
	/** the bots working on a reply now */
	working: Schema.Array(Schema.String),
})
export type GroupSession = typeof GroupSession.Type

/** The apps whose events can start a routine, each signing what it sends with a secret it's given. */
export const EventApp = /* @__PURE__ */ Schema.Literals(["code", "issues", "errors", "oncall", "app"])
export type EventApp = typeof EventApp.Type

/** Each app by name, and the kind of event it sends, for the picker and the sentence under a routine. */
export const eventApps: ReadonlyArray<{ readonly app: EventApp; readonly name: string; readonly sends: string }> = [
	{ app: "code", name: "Code host", sends: "a pull request opens or a push lands" },
	{ app: "issues", name: "Issue tracker", sends: "an issue is filed or changes" },
	{ app: "errors", name: "Error tracker", sends: "a new error shows up" },
	{ app: "oncall", name: "On-call", sends: "an incident starts" },
	{ app: "app", name: "Another app", sends: "it sends an event" },
]

/** An app's name: "Issue tracker". */
export const eventAppName = (app: EventApp) => eventApps.find((a) => a.app === app)?.name ?? "The app"

/** One run of a routine, and the report it wrote. */
export const Run = /* @__PURE__ */ Schema.Struct({
	...RoutineResult.fields,
	report: Schema.optional(Schema.String),
	/** what started it, when not its schedule or a person: "Issue tracker: issue filed" */
	startedBy: Schema.optional(Schema.String),
})
export type Run = typeof Run.Type

export const Routine = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	bot: Schema.String,
	name: Schema.String,
	instruction: Schema.String,
	schedules: Schema.Array(Schedule),
	active: Schema.Boolean,
	/** newest first */
	runs: Schema.Array(Run),
	/** another app runs it by calling this address with its key; the key is never shown again */
	webhook: Schema.optional(Schema.Struct({ url: Schema.String, madeAt: Schema.String, lastCalledAt: Schema.optional(Schema.String) })),
	/** one app's signed events run it: the address that app posts to; its signing secret is never shown again */
	appEvent: Schema.optional(Schema.Struct({ app: EventApp, url: Schema.String, madeAt: Schema.String, lastEventAt: Schema.optional(Schema.String) })),
})
export type Routine = typeof Routine.Type

/** A webhook just made or given a new key: the address, and the key to show this once. */
export const NewWebhook = /* @__PURE__ */ Schema.Struct({ url: Schema.String, key: Schema.Redacted(Schema.String) })
export type NewWebhook = typeof NewWebhook.Type

/** What a sentence describes, ready to become a bot once the person checks it. */
export const BotDraft = /* @__PURE__ */ Schema.Struct({
	name: Schema.String,
	persona: Persona,
	role: Schema.String,
	instructions: Schema.String,
	tools: Schema.Array(Schema.String),
	connections: Schema.Array(Schema.String),
	where: Schema.Array(Schema.String),
	schedule: Schema.NullOr(Schedule),
})
export type BotDraft = typeof BotDraft.Type

export { MemoryEntry, Skill }

export class BotNotFound extends Schema.TaggedError<BotNotFound>()("BotNotFound", { bot: Schema.String }) {}
/** The backend refused a change: `reason` is the sentence to show. */
export class BotRefused extends Schema.TaggedError<BotRefused>()("BotRefused", { reason: Schema.String }) {}

/** The person using Bots. With sign-in, this comes from the session. */
export const me = { id: "bea", name: "Bea Navarro", kind: "person" } as const
export const company = "Northfield Coffee"

/** Times read in this zone, and schedules run in it. */
export const timeZone = "America/New_York"

export interface Tool {
	readonly id: string
	readonly name: string
	readonly description: string
	/** it acts outside: each use waits for your OK */
	readonly asks?: boolean
	/** the words that suggest it */
	readonly hints: RegExp
}

/** What a bot may do. */
export const tools: ReadonlyArray<Tool> = [
	{ id: "browse", name: "Web browser", description: "Reads pages and searches the web on its own computer.", hints: /\b(?:web|search|research|price|competitor|news|market|read|look up)/iu },
	{ id: "mail", name: "Read email", description: "Reads and sorts your email.", hints: /\b(?:e-?mail|inbox|mail)/iu },
	{ id: "send", name: "Send email", description: "Sends email in your name.", asks: true, hints: /\b(?:send|reply|repl(?:y|ies)|follow up with)/iu },
	{ id: "calendar", name: "Calendar", description: "Sees your day and holds time.", hints: /\b(?:calendar|meetings?)\b/iu },
	{ id: "sheets", name: "Spreadsheets", description: "Reads and updates sheets.", hints: /\b(?:sheet|numbers|sales|revenue|inventory|stock|report)/iu },
	{ id: "docs", name: "Docs", description: "Writes and edits documents.", hints: /\b(?:write|draft|doc|brief|summary|summari[sz]e|notes?)/iu },
	{ id: "post", name: "Publish posts", description: "Posts to your social accounts.", asks: true, hints: /\b(?:post|social|caption|content|publish)/iu },
	{ id: "order", name: "Place orders", description: "Orders from suppliers.", asks: true, hints: /\b(?:order|reorder|supplier|buy|purchase)/iu },
	{ id: "tickets", name: "Help desk", description: "Reads, tags and drafts replies to tickets.", hints: /\b(?:tickets?|support|customer|refund|complain)/iu },
]

export interface Connection {
	readonly id: string
	readonly name: string
	readonly description: string
	readonly account: string
	/** what kind of app, for the catalog's filter */
	readonly category: string
	readonly hints: RegExp
}

/** The apps bots work in. */
export const connections: ReadonlyArray<Connection> = [
	{ id: "store", name: "Store", description: "Orders, products and customers from the online shop.", account: "shop.northfield.example", category: "Sales", hints: /\b(?:orders?|shop|store|sales|revenue|customers?|subscri)/iu },
	{ id: "mail", name: "Mail", description: "Read, sort and draft email. Sending waits for your OK.", account: "bea@northfield.example", category: "Communication", hints: /\b(?:e-?mail|inbox|mail)/iu },
	{ id: "calendar", name: "Calendar", description: "Your day, and time to hold or move.", account: "bea@northfield.example", category: "Communication", hints: /\b(?:calendar|meetings?)\b/iu },
	{ id: "helpdesk", name: "Help desk", description: "Customer tickets and replies.", account: "help.northfield.example", category: "Sales", hints: /\b(?:tickets?|support|customer|refund)/iu },
	{ id: "social", name: "Social", description: "Your brand accounts. Publishing waits for your OK.", account: "@northfieldcoffee", category: "Marketing", hints: /\b(?:post|social|content|followers)/iu },
	{ id: "chat", name: "Team chat", description: "Channels where bots post and listen.", account: "Northfield", category: "Communication", hints: /#[a-z]|\b(?:channels?|team chat)\b/iu },
	{ id: "inventory", name: "Inventory", description: "Green and roasted stock, and the roast plan.", account: "Roastery sheet", category: "Operations", hints: /\b(?:inventory|stock|beans?|roast|green)/iu },
]

/** A channel in the team chat workspace. A private one takes a bot only by an invite from inside it. */
export interface WorkspaceChannel {
	readonly name: string
	readonly topic: string
	readonly members: number
	readonly private?: boolean
}

/** The team chat workspace the "chat" connection opens, and its channels. */
export const workspace = {
	name: "Northfield",
	channels: [
		{ name: "general", topic: "Everyone, everything", members: 14 },
		{ name: "leads", topic: "Wholesale leads and follow-ups", members: 5 },
		{ name: "orders", topic: "Online orders that need a hand", members: 6 },
		{ name: "cafes", topic: "The three cafés: takings, staff, supplies", members: 9 },
		{ name: "roastery", topic: "Roast plan, stock and green coffee", members: 4 },
		{ name: "sourcing", topic: "Farms, lots and samples", members: 3 },
		{ name: "marketing", topic: "Posts, launches and the newsletter", members: 4 },
		{ name: "support", topic: "Customer tickets and refunds", members: 5 },
		{ name: "leadership", topic: "Owners only", members: 3, private: true },
	] satisfies ReadonlyArray<WorkspaceChannel>,
}

/** What changes where a bot works in team chat. */
export const ChannelChange = /* @__PURE__ */ Schema.Union([
	/** adds it to the workspace, so people can mention it and add it to channels */
	Schema.TaggedStruct("Connect", {}),
	/** takes it out of the workspace and every channel */
	Schema.TaggedStruct("Disconnect", {}),
	Schema.TaggedStruct("Join", { channel: Schema.String, on: Schema.Boolean }),
	/** answers every message in the channel, or only when mentioned */
	Schema.TaggedStruct("AnswerAll", { channel: Schema.String, on: Schema.Boolean }),
])
export type ChannelChange = typeof ChannelChange.Type

/** "Every day at 7:00 AM", or "Paused". */
export const routineLine = (routine: Routine) =>
	!routine.active ? "Paused" : routine.schedules.length === 0 ? "No schedule" : routine.schedules.map((s) => scheduleSentence(s)).join(" · ")

/** When a routine runs next, after `now`; undefined when it's off or has no schedule. */
export const nextRunOf = (routine: Routine, now: string): string | undefined =>
	routine.active
		? routine.schedules.map((s) => nextRun(s, now, timeZone)).filter((at): at is string => at !== undefined).sort()[0]
		: undefined

export type Cadence = "Daily" | "Every week" | "Every month" | "On request" | "Paused"
export const cadences: ReadonlyArray<Cadence> = ["Daily", "Every week", "Every month", "On request", "Paused"]

/** How often a bot works on its own: its most frequent active routine. The sidebar groups by it. */
export const cadenceOf = (bot: Bot, routines: ReadonlyArray<Routine>): Cadence => {
	if (bot.paused) return "Paused"
	const repeats = routines.filter((r) => r.bot === bot.id && r.active).flatMap((r) => r.schedules.map((s) => s.repeat))
	if (repeats.some((r) => r === "daily" || r === "weekdays")) return "Daily"
	if (repeats.includes("weekly")) return "Every week"
	if (repeats.includes("monthly")) return "Every month"
	return "On request"
}

/** The sidebar's sections: pinned bots first, then by how often each works. */
export const sections: ReadonlyArray<"Pinned" | Cadence> = ["Pinned", ...cadences]

/** Where a bot sits in the sidebar: Pinned when you pinned it, unless it's paused. */
export const sectionOf = (bot: Bot, routines: ReadonlyArray<Routine>): "Pinned" | Cadence =>
	bot.pinned === true && !bot.paused ? "Pinned" : cadenceOf(bot, routines)

const days = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"]

/**
 * A schedule from plain words: "every weekday at 9", "Fridays at 4:30 PM", "each morning". Undefined
 * when the words name neither a time nor a part of the day.
 */
export const parseSchedule = (text: string): Schedule | undefined => {
	const lower = text.toLowerCase()
	const time = /\b(?:at|by|around)\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?/u.exec(lower) ?? /\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/u.exec(lower)
	const part = /\b(morning|noon|afternoon|evening|night|end of (?:the )?day)\b/u.exec(lower)?.[1]
	if (time === null && part === undefined) return undefined
	let hour = time === null ? ({ morning: 8, noon: 12, afternoon: 14, evening: 18, night: 21 } as Record<string, number>)[part ?? ""] ?? 17 : Number(time[1])
	const minutes = Number(time?.[2] ?? "0")
	if (hour > 23 || minutes > 59) return undefined
	const half = time?.[3]?.replace(/\./gu, "")
	if (half === "pm" && hour < 12) hour += 12
	else if (half === "am" && hour === 12) hour = 0
	// "at 6" with no half: evening words mean PM, and so does a working hour under 7
	else if (half === undefined && time !== null && hour < 12 && (/\b(?:evening|night|afternoon|end of)\b/u.test(lower) || hour < 7)) hour += 12
	const at = `${String(hour).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`
	const weekday = days.findIndex((d) => new RegExp(`\\b${d}s?\\b`, "u").test(lower))
	const monthly = /\b(?:every|each) month\b|\bmonthly\b/u.exec(lower)
	if (monthly !== null) return { repeat: "monthly", time: at, day: Math.min(28, Number(/\b(\d{1,2})(?:st|nd|rd|th)\b/u.exec(lower)?.[1] ?? "1")) }
	if (weekday >= 0) return { repeat: "weekly", time: at, day: weekday }
	if (/\bweekdays?\b|\bevery work ?day\b/u.test(lower)) return { repeat: "weekdays", time: at }
	return { repeat: "daily", time: at }
}

/** A routine's name from the words that asked for it: "Send me the numbers every weekday at 9" is "Send me the numbers". */
export const routineName = (text: string) => {
	const head = text.split(/\b(?:every|each|daily|weekly|on weekdays|on (?:mon|tue|wed|thu|fri|sat|sun)\w*|at \d|in the (?:morning|evening))/iu)[0]!
		.replace(/[,.;:!?\s]+$/u, "").replace(/^(?:please|can you|could you)\s+/iu, "").trim()
	// a long instruction names its routine by its first clause: "Read new reviews of our cafés"
	const clause = head.length > 32 ? head.split(/,|;|\s(?:and|then)\s/u)[0]!.trim() : head
	const words = clause.split(/\s+/u)
	const short = clause.length > 40 ? words.slice(0, words.findIndex((_, i) => words.slice(0, i + 1).join(" ").length > 40)).join(" ") : clause
	return short === "" ? "New routine" : short.charAt(0).toUpperCase() + short.slice(1)
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** Roles a sentence may describe, by what it says. */
const roles: ReadonlyArray<readonly [RegExp, string, string]> = [
	[/\b(?:brief|briefing|digest|summary of (?:the|my) day)\b/iu, "Briefing", "Brief"],
	[/\b(?:research|competitors?|markets?|prices?|look into)\b/iu, "Research", "Scout"],
	[/\b(?:post|social|content|caption)\b/iu, "Social and content", "Echo"],
	[/\b(?:inventory|stock|reorder|roast|shipping|shipments?|ops)\b/iu, "Ops", "Tally"],
	[/\b(?:tickets?|support|customers?|refunds?)\b/iu, "Support triage", "Ivy"],
	[/\b(?:e-?mail|inbox)\b/iu, "Inbox", "Sorter"],
	[/\b(?:reviews?)\b/iu, "Reviews", "Critic"],
]

/**
 * A bot from one sentence: "Every Monday at 9, check competitor prices and post a summary in
 * #pricing". Reads a name ("called Scout"), the role, the schedule, the tools and connections the
 * words suggest, and the channels it names. The person checks and edits it before it exists.
 */
export const draftFrom = (sentence: string): BotDraft => {
	const text = sentence.trim().replace(/\s+/gu, " ")
	const named = /\b(?:called|named)\s+([A-Z][\w-]*(?:\s[A-Z][\w-]*)?)/u.exec(text)?.[1]
	// "post it in #ops" says where it reports, not that its job is posting
	const job = text.replace(/\b(?:post|share|drop)\b[^.,;#]*?\b(?:in|to) #[\w-]+/giu, "")
	const role = roles.find(([pattern]) => pattern.test(job))
	const name = named ?? role?.[2] ?? "New bot"
	const instructions = capital(text
		.replace(/^(?:make|create|build|i want|i need)\s+(?:me\s+)?(?:a|an)\s+bot\s+(?:that|to|which|who)\s+/iu, "")
		.replace(/,?\s*\b(?:called|named)\s+[A-Z][\w-]*(?:\s[A-Z][\w-]*)?/u, "")
		// the schedule is its own field: "Every weekday at 8, read the reviews" does "read the reviews"
		.replace(/^(?:(?:every|each|on)\s[^,]*|(?:daily|weekly|monthly)(?:\s[^,]*)?),\s*/iu, ""))
	const channels = [...new Set(text.match(/#[a-z0-9][\w-]*/giu) ?? [])]
	const where = channels.length > 0 ? channels : ["Direct messages"]
	const picked = tools.filter((t) => t.hints.test(job)).map((t) => t.id)
	return {
		name,
		persona: personaFor(name.toLowerCase()),
		role: role?.[1] ?? (picked.length > 0 ? (tools.find((t) => t.id === picked[0])?.name ?? "Assistant") : "Assistant"),
		instructions: instructions.endsWith(".") ? instructions : `${instructions}.`,
		tools: picked.length > 0 ? picked : ["browse", "docs"],
		connections: connections.filter((c) => c.hints.test(c.id === "chat" ? text : job)).map((c) => c.id),
		where,
		schedule: parseSchedule(text) ?? null,
	}
}

/** Its name in a URL: "Morning Brief" is "morning-brief". */
export const slugOf = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/gu, "-").replace(/^-|-$/gu, "") || "bot"

/** What "/" offers in a bot's composer: its skills that are on, by id ("/plan" runs Weekly plan). */
export const skillCommands = (skills: ReadonlyArray<Skill>) =>
	skills.filter((k) => k.enabled !== false && k.draft !== true && /^[^\s/]+$/u.test(k.id)).map((k) => ({ name: k.id, description: k.name }))

/** The apps a bot works in, as "@" names them; the message carries the name and the bot picks the tool. */
export const appMentions = (bot: Bot) =>
	bot.connections.flatMap((id) => {
		const c = connections.find((x) => x.id === id)
		return c === undefined ? [] : [{ id: `app:${c.id}`, name: c.name, kind: "integration" as const }]
	})

/** The ids of the bots named "@Name" in the text, longest names first. */
export const mentionedIn = (text: string, bots: ReadonlyArray<Bot>) =>
	[...bots].sort((a, b) => b.name.length - a.name.length).filter((b) => new RegExp(`@${b.name.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")}\\b`, "iu").test(text)).map((b) => b.id)

export { possessive } from "../../shared/words.ts"

/**
 * A page a bot built and keeps up to date: a dashboard or a summary, in Markdown. Only its owner sees
 * it until they make a link; turning the link off retires that address.
 */
export const KeptPage = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** the bot that keeps it */
	bot: Schema.String,
	title: Schema.String,
	/** one line for the list */
	summary: Schema.String,
	/** the page itself, in Markdown */
	body: Schema.String,
	/** when the bot last rewrote it, as an ISO time */
	updatedAt: Schema.String,
	/** how many times the bot has rewritten it */
	revisions: Schema.Number,
	/** the public address while shared; null while only you can see it */
	url: Schema.NullOr(Schema.String),
})
export type KeptPage = typeof KeptPage.Type

/** Who may do what with a bot: owners and managers change it and approve what others teach it; collaborators talk to it and teach it. */
export const SeatRole = /* @__PURE__ */ Schema.Literals(["owner", "manager", "collaborator"])
export type SeatRole = typeof SeatRole.Type

export const seatRoles: ReadonlyArray<{ readonly value: SeatRole; readonly label: string; readonly description: string }> = [
	{ value: "owner", label: "Owner", description: "Everything, including who has a seat and deleting the bot." },
	{ value: "manager", label: "Manager", description: "Changes the bot and approves what others teach it." },
	{ value: "collaborator", label: "Collaborator", description: "Talks to the bot and teaches it; a manager approves what it learns." },
]

/** A seat's standing under a change policy. */
export const standingOf = (role: SeatRole | undefined): Standing => (role === "owner" ? "owner" : role === "manager" ? "manager" : "member")

/** A person with a seat on a bot. */
export const Seat = /* @__PURE__ */ Schema.Struct({ id: Schema.String, name: Schema.String, email: Schema.String, role: SeatRole })
export type Seat = typeof Seat.Type

/** A bot's team: whether everyone in the company can find it, and who has a seat. */
export const BotTeam = /* @__PURE__ */ Schema.Struct({
	/** listed for the whole company to find and add */
	shared: Schema.Boolean,
	seats: Schema.Array(Seat),
	/** invitations nobody has accepted yet */
	invited: Schema.Array(Schema.Struct({ id: Schema.String, email: Schema.String, role: SeatRole })),
	/** who may change the bot; owner and managers by default */
	policy: Schema.optional(ChangePolicy),
})
export type BotTeam = typeof BotTeam.Type

/** One of a bot's apps: a single account everyone on the bot's team uses, or each person's own sign-in. */
export const AppAccount = /* @__PURE__ */ Schema.Struct({
	/** the connection's id */
	app: Schema.String,
	name: Schema.String,
	/** the account a share hands to everyone */
	account: Schema.String,
	/** who shared it; null while each person signs in */
	sharedBy: Schema.NullOr(Schema.String),
})
export type AppAccount = typeof AppAccount.Type

/** A message of yours, or a bot's reply, that matches a search: in a bot's conversation or a group. */
export const WorkHit = /* @__PURE__ */ Schema.Struct({
	/** the entry's id */
	id: Schema.String,
	/** who said it: "me", or the bot's id */
	from: Schema.String,
	/** where it was said */
	in: Schema.Union([Schema.TaggedStruct("Bot", { bot: Schema.String }), Schema.TaggedStruct("Group", { group: Schema.String })]),
	text: Schema.String,
	at: Schema.String,
})
export type WorkHit = typeof WorkHit.Type

/** Where a bot's sign-in to a website stands. */
export const LoginStage = /* @__PURE__ */ Schema.Literals(["stored", "signingIn", "needsPerson", "signedIn", "rejected"])
export type LoginStage = typeof LoginStage.Type

export const loginStages: Record<LoginStage, { readonly label: string; readonly tone: "neutral" | "info" | "warning" | "success" | "danger" }> = {
	stored: { label: "Not signed in", tone: "neutral" },
	signingIn: { label: "Signing in", tone: "info" },
	needsPerson: { label: "Needs you", tone: "warning" },
	signedIn: { label: "Signed in", tone: "success" },
	rejected: { label: "Rejected", tone: "danger" },
}

/**
 * A secret a bot uses without seeing it: the bot writes `$NAME`, and the vault puts the value in
 * on the way to `host`. A login also has a username and where its sign-in stands. The value never
 * comes back from the vault.
 */
export const BotSecret = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** the placeholder the bot writes: "PORTLINE_API_KEY" */
	name: Schema.String,
	/** the only site the value goes to: "api.portline.example" */
	host: Schema.String,
	kind: Schema.Literals(["key", "login"]),
	username: Schema.optional(Schema.String),
	stage: Schema.optional(LoginStage),
	/** why the sign-in stopped: "The password was wrong." */
	note: Schema.optional(Schema.String),
	savedAt: Schema.String,
	savedBy: Schema.String,
})
export type BotSecret = typeof BotSecret.Type

/** The models a bot can run on, first the default. These are the sample's; a deployment hands its own. */
export const botModels: ReadonlyArray<ModelOffer> = [
	{ id: "quill-4", name: "Quill 4", cost: "medium", speed: "balanced" },
	{ id: "quill-4-deep", name: "Quill 4 Deep", cost: "high", speed: "slow" },
	{ id: "ember-pro", name: "Ember Pro", cost: "medium", speed: "fast" },
	{ id: "ember-lite", name: "Ember Lite", cost: "low", speed: "fast" },
]

/** The model a sample bot runs on. */
export const SAMPLE_MODEL = "Quill 4"

/** The model a bot runs on, by id: its own, or the default. */
export const modelOf = (bot: { readonly model?: string | undefined }) => bot.model ?? botModels[0]!.id

/** Why a model change can't go, or null: one the list doesn't offer, or a fallback that is the model itself. */
export const modelProblem = (bot: { readonly model?: string | undefined; readonly fallback?: string | undefined }, change: { readonly _tag: "Model" | "Fallback"; readonly model: string }): string | null => {
	if (change._tag === "Fallback" && change.model === "") return null
	if (!botModels.some((m) => m.id === change.model)) return "That model isn’t offered here."
	if (change._tag === "Fallback" && change.model === modelOf(bot)) return "Pick a different model to fall back on."
	if (change._tag === "Model" && change.model === bot.fallback) return "That's its fallback. Pick another fallback first."
	return null
}

/** The message a reply answered: the person's last before it. */
export const askedBefore = (entries: ReadonlyArray<Entry>, reply: string): string | undefined => {
	const at = entries.findIndex((e) => e.id === reply)
	for (let i = at - 1; i >= 0; i--) {
		const e = entries[i]!
		if (e._tag === "Person") return e.text
	}
	return undefined
}

/** How a reply's turn shows under it: "done", "stopped" or "failed". */
export const turnState = (reply: Extract<Entry, { _tag: "Reply" }>) => (reply.failed !== undefined ? "failed" as const : reply.status === "stopped" ? "stopped" as const : "done" as const)

/** A working reply's plan as steps: the ones before what it's on are done. */
export const planSteps = (entry: Extract<Entry, { _tag: "Reply" }>) => {
	const plan = entry.plan ?? []
	const now = entry.doing === undefined ? -1 : plan.indexOf(entry.doing)
	return plan.map((label, i) => ({ id: `${i}`, label, status: i < now ? "done" as const : i === now ? "in-progress" as const : "not-started" as const }))
}

/** A new group's name: the one typed, or its bots' names when left empty ("Juno, Sol"). */
export const groupNameOf = (typed: string, members: ReadonlyArray<string>, bots: ReadonlyArray<{ readonly id: string; readonly name: string }>) =>
	typed.trim() !== "" ? typed.trim() : bots.filter((b) => members.includes(b.id)).map((b) => b.name).join(", ")

/** Who a new group starts with until the person picks: the primary bot, so a question nobody owns gets an answer. */
export const startingMembers = (bots: ReadonlyArray<{ readonly id: string; readonly primary: boolean }>) => bots.filter((b) => b.primary).map((b) => b.id)

/** How many messages a conversation draws at first, and how many more each time the reader reaches the top. */
export const CONVERSATION_PAGE = 150

/** Where the drawn messages start: the newest page and the `pages` older ones the reader scrolled back through. */
export const newestFrom = (length: number, pages: number) => Math.max(0, length - (pages + 1) * CONVERSATION_PAGE)
