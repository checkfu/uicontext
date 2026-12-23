import type { ImportedNote } from "../memoryImport.ts"
import { Context, Duration, Effect, Fiber, Layer, Redacted, Stream, SubscriptionRef } from "effect"
import type { ApprovalField } from "../../../domain/Approval.ts"
import type { Schedule } from "../../../domain/Schedule.ts"
import { botModels, type ChannelThread, type EventApp, eventAppName, modelOf, modelProblem, CARD_LIFETIME, TAKE_OVER_IDLE, timedOutWords } from "../domain/Bot.ts"
import { inWorkspace, threadOutcome } from "../channels.ts"
import { activityFor, type ActivityLog, botActor, memberChangeWords, memberTarget, person } from "../activity.ts"
import type { AuditEntry } from "../../../domain/Audit.ts"
import { formatCost } from "../../../domain/Format.ts"
import { modelNameOf } from "../../../domain/ModelOffer.ts"
import {
	type Bot, type BotDraft, checkIns, type SettingChange, type NewWebhook, type SentFile, type ChannelChange, workspace, type WorkHit, type AppAccount, type BotSecret, type BotTeam, connections, BotNotFound, BotRefused, type Entry, type Group, type GroupSession, type KeptPage, type MemoryEntry, parseSchedule, type Report, type Routine, type SeatRole,
	me, possessive, routineName, type Screen, type Session, type Skill, slugOf, standingOf, waitsOnPerson,
} from "../domain/Bot.ts"
import { type ChangePolicy, lockedReason } from "../../../domain/ChangePolicy.ts"
import { jobs, researchReport, runNow, seed, type State, usageSample } from "./seed.ts"
import { sessionLimit, type UsagePeriod, usagePeriods, type UsageReport, type UsageRow } from "../usage.ts"
import { bestFit, groupLine, reportFor, wrapLine } from "./voices.ts"
import type { AdminChange, WorkspaceAdmin } from "../../../domain/WorkspaceAdmin.ts"
import { changeMembers, type Invitation, invitationOf, joinWith, managesPeople } from "../members.ts"
import { createRefusal, defaultPolicy, teamChatRefusal, loginRefusal, type PolicyChange, policyAfter, type PolicyView, policyWords, shareRefusal } from "../policy.ts"
import { type AutoReview, cardWhy, decide, mustAskOf, primaryOf, SAVE_RULE, sampleVerdict, type RuleBook, type RuleEffect, ruleProblem, withAllowFromCard } from "../review.ts"
import { budgetRefusal, type Budgets, limitProblem, resetsOn, TURN_HOLD, usedThisMonth, withLimit } from "../budgets.ts"
import { read as sampleRead, roundTrip, SampleLatency, SampleOutage, sampleFixture, sampleHuge, Unreachable } from "../../shared/sample.ts"
import { hugeSeed, streamHuge } from "./huge.ts"
import { emptySeed, worstSeed } from "./worst.ts"
import { sampleClock } from "../../shared/clock.ts"
import type { LinkPreview } from "../../../domain/MessageCard.ts"
import { sampleLinkCards } from "./links.ts"
import { formatTime } from "../../../domain/Time.ts"
import { parseSearchQuery } from "../../../Search.core.ts"

// Every read and write Bots makes goes through this service. Queries and Commands capture it; no
// page names it. To run real bots, implement `Bots` over your agent runtime (HTTP, a socket, a queue)
// and point `BotsLive` at your Layer. The streams are the live parts: push each status, message,
// report and frame as it happens, and the directory, the conversations and the schedule follow.


/** When the sample's live team chat post arrives, after the service starts. */
export const LIVE_POST_AFTER = Duration.seconds(40)
export type MemoryChange =
	| { readonly _tag: "Correct"; readonly entry: string; readonly text: string }
	| { readonly _tag: "Forget"; readonly entry: string }
	| { readonly _tag: "Approve"; readonly entry: string }
	| { readonly _tag: "Reset" }
	/** notes from another assistant's export, as proposals to approve; `from` is the file's name */
	| { readonly _tag: "Import"; readonly notes: ReadonlyArray<ImportedNote>; readonly from: string }
/** What an owner or manager can do to a bot's team. */
export type TeamChange =
	| { readonly _tag: "Share"; readonly on: boolean }
	| { readonly _tag: "Invite"; readonly email: string; readonly role: SeatRole }
	| { readonly _tag: "Role"; readonly person: string; readonly role: SeatRole }
	| { readonly _tag: "Remove"; readonly person: string }
	| { readonly _tag: "Revoke"; readonly invitation: string }
	| { readonly _tag: "Policy"; readonly policy: ChangePolicy }

/** What a person can do to a bot's secrets. A value arrives redacted and goes straight to the vault. */
export type SecretChange =
	| { readonly _tag: "Add"; readonly kind: "key" | "login"; readonly name: string; readonly host: string; readonly username?: string | undefined; readonly value: Redacted.Redacted<string> }
	| { readonly _tag: "Replace"; readonly secret: string; readonly value: Redacted.Redacted<string> }
	| { readonly _tag: "Remove"; readonly secret: string }
	| { readonly _tag: "SignIn"; readonly secret: string }

/** What a person can do to a kept page: make a link, turn it off, or remove the page. */
export type PageChange = "Share" | "Unshare" | "Remove"

export type SkillChange =
	| { readonly _tag: "Enable"; readonly skill: string; readonly on: boolean }
	| { readonly _tag: "Accept"; readonly skill: string }
	| { readonly _tag: "Delete"; readonly skill: string }

export interface RoutineFields {
	readonly name: string
	readonly instruction: string
	/** each in plain words: "Every weekday at 9:00 AM" */
	readonly schedules: ReadonlyArray<string>
}

/** What happens after the person picks a card's choice. */
interface FollowUp {
	readonly doing?: ReadonlyArray<string>
	readonly reply: string
	readonly status: string
}
interface Card {
	readonly title: string
	readonly tool: string
	readonly fields: ReadonlyArray<typeof ApprovalField.Type>
	readonly choices: ReadonlyArray<{ readonly id: string; readonly label: string; readonly primary?: boolean; readonly dismiss?: boolean }>
	readonly then: Readonly<Record<string, FollowUp>>
}

/** What a bot does with the answer to its question: says what it heard, by the options' labels. */
const heard = (question: Extract<Entry, { _tag: "Question" }>, answer: string): FollowUp => {
	const words = answer.split(", ").map((v) => question.options?.find((o) => o.value === v)?.label ?? v)
	const list = words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`
	return { doing: ["Noting your answer"], reply: `Got it: ${list}. I'll go from there.`, status: `Going with ${list}.` }
}

/** What each seeded card does next, by choice. */
const seeded: Readonly<Record<string, Card["then"]>> = {
	"pip-teaser": {
		approve: { doing: ["Scheduling the post"], reply: "Scheduled for Friday at 9:00 AM. I'll tell you how it does.", status: "Teaser scheduled for Friday." },
		later: { reply: "Okay, it stays in drafts. Tell me what to change.", status: "Teaser in drafts." },
	},
	"otto-reorder": {
		approve: { doing: ["Placing the order with Halden"], reply: "Ordered. 10 bags of Guji arrive in 5 days, before the blend's second roast.", status: "Guji ordered. Arrives in 5 days." },
		later: { reply: "Held. I'll ask again tomorrow; after Thursday it won't arrive in time.", status: "Guji reorder held. Asking tomorrow." },
	},
	"mae-refund": {
		send: { doing: ["Refunding $19.50", "Sending the reply"], reply: "Refunded and sent. A fresh bag ships tomorrow.", status: "Dana refunded. Queue clear." },
		discard: { reply: "Discarded. The ticket stays open for you.", status: "Ticket #4127 open for you." },
	},
}

const postCard: Card = {
	title: "Publish: behind the roaster", tool: "social.publish",
	fields: [
		{ label: "Account", value: "@northfieldcoffee" },
		{ label: "When", value: "Tomorrow, 9:00 AM" },
		{ label: "Caption", value: "6:40 AM at the roastery. First crack on the Huila sounds like popcorn in the next room. This batch goes out to subscribers Thursday.", kind: "long" },
	],
	choices: [{ id: "approve", label: "Approve & schedule", primary: true }, { id: "later", label: "Not now", dismiss: true }],
	then: seeded["pip-teaser"]!,
}
const replyCard: Card = {
	title: "Reply to Sam Ortiz", tool: "helpdesk.reply",
	fields: [
		{ label: "Ticket", value: "#4131 · Order arrived late" },
		{ label: "Reply", value: "Hi Sam, sorry your order was late. The carrier lost a day at the hub. I've added a free bag to your next delivery.\n\nMae, for Northfield Coffee", kind: "long" },
	],
	choices: [{ id: "send", label: "Send", primary: true }, { id: "discard", label: "Discard", dismiss: true }],
	then: {
		send: { doing: ["Sending the reply"], reply: "Sent.", status: "Sam answered. Queue clear." },
		discard: { reply: "Discarded. The ticket is yours.", status: "Ticket #4131 open for you." },
	},
}
/** A forward with a file: it always asks, whatever Auto Review or a rule says. */
const forwardCard: Card = {
	title: "Forward Dana's photo to Halden Imports", tool: "helpdesk.forward",
	fields: [
		{ label: "To", value: "claims@halden.example" },
		{ label: "Attachment", value: "damaged-bag.jpg · 2.4 MB" },
		{ label: "Note", value: "A customer's bag of Huila arrived split open. Photo attached. Can you credit the bag on our next order?", kind: "long" },
	],
	choices: [{ id: "send", label: "Forward", primary: true }, { id: "discard", label: "Don't forward", dismiss: true }],
	then: {
		send: { doing: ["Forwarding the photo"], reply: "Forwarded. Halden usually answers a claim within a day.", status: "Claim sent to Halden." },
		discard: { reply: "Not forwarded. The photo stays on ticket #4127.", status: "Ticket #4127 open for you." },
	},
}
const orderCard: Card = {
	title: "Order 10 bags of Ethiopia Guji", tool: "supplier.order",
	fields: [
		{ label: "Supplier", value: "Halden Imports" },
		{ label: "Quantity", value: "10 bags · 60 kg" },
		{ label: "Total", value: "$6,534.00" },
	],
	choices: [{ id: "approve", label: "Approve order", primary: true }, { id: "later", label: "Not now", dismiss: true }],
	then: seeded["otto-reorder"]!,
}

/** A card waiting on the person, for Today. */
export interface Waiting {
	readonly bot: string
	readonly entry: string
	readonly title: string
	readonly at: string
}

/** A live list that fails with `Unreachable` during a sample outage, like a read, without a read's wait. */
const live = <A>(stream: Stream.Stream<A>): Stream.Stream<A, Unreachable> =>
	Stream.unwrap(Effect.map(Effect.service(SampleOutage), (down) => (down ? Stream.fail(new Unreachable()) : stream)))

const firstSentence = (text: string) => (/^[^.!?]*[.!?]/u.exec(text)?.[0] ?? text).trim()

/** This month's budgets from the limits, the month's use, and a hold for each turn still running. */
const budgetsOf = (s: State, at: number): Budgets => {
	const rows = usageSample(at)
	const heldBy = (bot: string) => (s.sessions[bot]?.running === true ? TURN_HOLD : 0)
	return {
		team: { bot: null, limit: s.limits.team, used: usedThisMonth(rows, at), held: Math.round(s.bots.reduce((n, b) => n + heldBy(b.id), 0) * 100) / 100 },
		bots: s.bots.map((b) => ({ bot: b.id, limit: s.limits.bots[b.id] ?? null, used: usedThisMonth(rows, at, b.id), held: heldBy(b.id) })),
		resets: resetsOn(at),
		canSet: managesPeople(s.admin),
	}
}

export class Bots extends Context.Service<Bots, {
	/** every bot, newest activity first, live */
	readonly bots: Stream.Stream<ReadonlyArray<Bot>, Unreachable>
	readonly groups: Stream.Stream<ReadonlyArray<Group>, Unreachable>
	/** one bot's conversation and computer, live */
	readonly session: (bot: string) => Stream.Stream<Session, BotNotFound>
	readonly groupSession: (group: string) => Stream.Stream<GroupSession, BotNotFound>
	/** every routine of every bot, live */
	readonly routines: Stream.Stream<ReadonlyArray<Routine>, Unreachable>
	/** every report, newest first, live */
	readonly reports: Stream.Stream<ReadonlyArray<Report>, Unreachable>
	/** every card waiting on the person, in every bot's conversation, live */
	readonly waiting: Stream.Stream<ReadonlyArray<Waiting>, Unreachable>
	readonly markReportRead: (report: string) => Effect.Effect<void>
	/** sends a message; `mentions` are the ids of other bots it names; `about` is the report it follows up on; `model` runs this message alone on another model ("" or none: the bot's own) */
	readonly send: (bot: string, text: string, mentions: ReadonlyArray<string>, about?: string, files?: ReadonlyArray<SentFile>, model?: string) => Effect.Effect<void, BotRefused | BotNotFound>
	/** sends to a group: a mentioned bot answers, and one not in the group joins it */
	readonly sendGroup: (group: string, text: string, mentions: ReadonlyArray<string>) => Effect.Effect<void, BotRefused>
	readonly createGroup: (name: string, members: ReadonlyArray<string>) => Effect.Effect<Group, BotRefused>
	readonly stop: (bot: string) => Effect.Effect<void>
	/** the person takes its screen, or hands it back; refused while the computer is down, or when you don't have it */
	readonly control: (bot: string, who: "person" | "agent") => Effect.Effect<void, BotNotFound | BotRefused>
	/** the person clicked or typed on a screen they have: their quiet time starts again (after 5 quiet minutes it goes back) */
	readonly keepControl?: (bot: string) => Effect.Effect<void, BotNotFound | BotRefused>
	/** answers a card waiting on the person */
	readonly answer: (bot: string, entry: string, choice: string) => Effect.Effect<void, BotRefused>
	readonly markRead: (bot: string) => Effect.Effect<void>
	readonly markGroupRead: (group: string) => Effect.Effect<void>
	readonly create: (draft: BotDraft) => Effect.Effect<Bot, BotRefused>
	readonly setPaused: (bot: string, paused: boolean) => Effect.Effect<void, BotRefused>
	/**
	 * your messages and the bots' replies that hold every word of `query`, newest first, across
	 * every conversation and group. `from:me` or `from:@otto` keeps one speaker.
	 */
	readonly search: (query: string) => Effect.Effect<ReadonlyArray<WorkHit>, Unreachable>
	/** what the links in a reply point to now, as cards: only what the person may read; leave it out and links stay plain */
	readonly linkCards?: (urls: ReadonlyArray<string>) => Effect.Effect<ReadonlyArray<LinkPreview>, Unreachable>
	/** pins it, turns its alerts on or off, or sets how often it checks in */
	readonly changeSettings: (bot: string, change: SettingChange) => Effect.Effect<void, BotRefused>
	/** deletes a bot you own, for everyone */
	readonly remove: (bot: string) => Effect.Effect<void, BotRefused>
	/** takes a coworker's bot off your list, with your conversation; it goes back on the shelf, unchanged */
	readonly leave: (bot: string) => Effect.Effect<void, BotRefused>
	readonly createRoutine: (bot: string) => Effect.Effect<string, BotRefused>
	readonly saveRoutine: (routine: string, fields: RoutineFields) => Effect.Effect<void, BotRefused>
	readonly setRoutineActive: (routine: string, active: boolean) => Effect.Effect<void, BotRefused>
	/** runs a routine now, outside its schedule: it reports in the bot's conversation */
	readonly runRoutine: (routine: string) => Effect.Effect<void, BotRefused>
	/**
	 * gives a routine a webhook, or a new key for its webhook (the old key stops working), answering
	 * with the key to show once; or removes the webhook, answering null
	 */
	readonly changeWebhook: (routine: string, change: "Create" | "Rotate" | "Remove") => Effect.Effect<NewWebhook | null, BotRefused>
	/**
	 * has one app's events run a routine, answering with its address and the signing secret to show once (a new secret
	 * or another app stops the old secret); or stops listening, answering null
	 */
	readonly changeAppEvent?: (routine: string, change: { readonly _tag: "Listen"; readonly app: EventApp } | { readonly _tag: "Rotate" } | { readonly _tag: "Stop" }) => Effect.Effect<NewWebhook | null, BotRefused>
	/** an app's signed event arrives for a routine: it runs, or the event is refused (wrong secret, routine off) */
	readonly receiveAppEvent?: (input: { readonly routine: string; readonly app: EventApp; readonly secret: string; readonly summary: string }) => Effect.Effect<void, BotRefused>
	readonly deleteRoutine: (routine: string) => Effect.Effect<void, BotRefused>
	readonly memory: (bot: string) => Effect.Effect<ReadonlyArray<MemoryEntry>, Unreachable>
	readonly changeMemory: (bot: string, change: MemoryChange) => Effect.Effect<void, BotRefused>
	readonly skills: (bot: string) => Effect.Effect<ReadonlyArray<Skill>, Unreachable>
	readonly changeSkill: (bot: string, change: SkillChange) => Effect.Effect<void, BotRefused>
	/** the pages bots keep, newest first */
	readonly pages: Effect.Effect<ReadonlyArray<KeptPage>, Unreachable>
	readonly changePage: (page: string, change: PageChange) => Effect.Effect<void, BotRefused>
	/** who has a seat on a bot; a bot nobody shared has only you */
	readonly team: (bot: string) => Effect.Effect<BotTeam, Unreachable>
	readonly changeTeam: (bot: string, change: TeamChange) => Effect.Effect<void, BotRefused>
	/** the secrets a bot uses, by name and site; never their values */
	readonly secrets: (bot: string) => Effect.Effect<ReadonlyArray<BotSecret>, Unreachable>
	readonly changeSecret: (bot: string, change: SecretChange) => Effect.Effect<void, BotRefused>
	/** bots coworkers shared with the team, not yet added */
	readonly teamBots: Effect.Effect<ReadonlyArray<Bot>, Unreachable>
	/** adds a coworker's bot to your list, with a conversation of your own; the bots stream carries it */
	readonly addTeamBot: (bot: string) => Effect.Effect<void, BotRefused>
	/** each app the bot uses, and whether its team shares one account for it */
	readonly accounts: (bot: string) => Effect.Effect<ReadonlyArray<AppAccount>, Unreachable>
	/** shares an app's account with everyone on the bot's team, or hands it back to each person; owners and managers only */
	readonly shareAccount: (bot: string, app: string, shared: boolean) => Effect.Effect<void, BotRefused>
	/** what the bots cost over the period: everyone's for the owner, otherwise only the person's own */
	readonly usage: (period: UsagePeriod) => Effect.Effect<UsageReport, Unreachable>
	/** adds it to team chat or takes it out, and picks its channels; the bots stream carries the change */
	readonly changeChannels: (bot: string, change: ChannelChange) => Effect.Effect<void, BotRefused>
	/** Auto Review as this person sees it: their switch, the team's requirement, their rules and the team's */
	readonly autoReview: Stream.Stream<AutoReview, Unreachable>
	/** turns this person's Auto Review on or off; refused while an admin requires it */
	readonly setAutoReview: (on: boolean) => Effect.Effect<void, BotRefused>
	/** an admin requires Auto Review for everyone, or stops requiring it */
	readonly requireAutoReview: (required: boolean) => Effect.Effect<void, BotRefused>
	/** keeps a custom rule, the person's own or (an admin's) the team's */
	readonly addReviewRule: (book: RuleBook, effect: RuleEffect, text: string) => Effect.Effect<void, BotRefused>
	readonly removeReviewRule: (book: RuleBook, rule: string) => Effect.Effect<void, BotRefused>
	/** this month's budgets: the team's and each bot's, with what running turns hold */
	readonly budgets: Effect.Effect<Budgets, Unreachable>
	/** sets a monthly limit, or removes it with null; no bot is the team's. Owners and admins only */
	readonly setLimit: (bot: string | null, limit: number | null) => Effect.Effect<void, BotRefused>
	/** the workspace's policy as this person sees it, and again after each change */
	readonly policy: Stream.Stream<PolicyView, Unreachable>
	/** owners and admins change what members may do; a refusal says why */
	readonly changePolicy: (change: PolicyChange) => Effect.Effect<void, BotRefused>
	/** what happened in the workspace, newest first: turns, approvals, routines and changes, never what was said */
	/** the log as the person may see it: everything for owners and admins, only their own for members */
	readonly activity: Effect.Effect<ActivityLog, Unreachable>
	/** who's in the workspace and who's invited */
	readonly members: Effect.Effect<WorkspaceAdmin, Unreachable>
	/** a change to who's here, asked by the person using the app; a refusal says why */
	readonly changeMembers: (change: AdminChange) => Effect.Effect<void, BotRefused>
	/** what an invitation link's page shows */
	readonly invitation: (code: string) => Effect.Effect<Invitation, Unreachable>
	/** joins with an invitation, under the name given */
	readonly join: (code: string, name: string) => Effect.Effect<void, BotRefused>
}>()("bot-console/Bots") {
	/**
	 * An in-memory company of six bots with a short delay on every call. A message runs a script: the
	 * bot works on its computer step by step, then answers, reports, or asks with a card; the primary
	 * bot hands work to the bot whose job it is; and Otto hands you its screen to sign in.
	 */
	static readonly sample = Layer.effect(Bots, Effect.gen(function* () {
		const start = yield* sampleClock
		const huge = sampleHuge()
		const fixture = sampleFixture()
		const state = yield* SubscriptionRef.make<State>(huge ? hugeSeed(start) : fixture === "worst" ? worstSeed(start) : fixture === "empty" ? emptySeed(start) : seed(start))
		if (huge) yield* Effect.forkScoped(streamHuge(state))
		const runs = new Map<string, Fiber.Fiber<void, unknown>>()
		/** each routine's current signing secret; a real server keeps only a hash */
		const appSecrets = new Map<string, string>()
		const busyGroups = new Set<string>()
		/** bots whose screen a person has taken since it asked */
		const tookOver = new Set<string>()
		/** each taken screen's watch: it goes back to the bot after TAKE_OVER_IDLE without a click or key */
		const leases = new Map<string, Fiber.Fiber<void, unknown>>()
		const follow = new Map<string, Card["then"]>(Object.entries(seeded))
		let ids = 100
		/** when the page first asked about a reply's links: the sample's cards move on from there */
		let firstLinkAsk: number | null = null
		const nextId = (prefix: string) => `${prefix}${++ids}`
		const now = Effect.map(sampleClock, (ms) => new Date(ms).toISOString())
		const pause = (factor: number) => Effect.flatMap(Effect.service(SampleLatency), (ms) => (ms > 0 ? Effect.sleep(Duration.millis(ms * factor)) : Effect.void))

		const update = (f: (s: State) => State) => SubscriptionRef.update(state, f)
		const read = SubscriptionRef.get(state)
		const find = (bot: string) => Effect.flatMap(read, (s) => {
			const found = s.bots.find((b) => b.id === bot)
			return found === undefined ? Effect.fail(new BotNotFound({ bot })) : Effect.succeed(found)
		})
		/** adds an entry to the top of the activity log */
		const record = (entry: Omit<AuditEntry, "id" | "at">) => Effect.flatMap(now, (at) => update((s) => ({ ...s, activity: [{ ...entry, id: nextId("act-"), at }, ...s.activity] })))
		/** The person's change to one of a bot's things, in the log: "Turned off a skill", on "Sol · Weekly recap". */
		const recordChange = (kind: "memory" | "skill" | "routine", bot: string, action: string, label?: string) => Effect.flatMap(read, (s) => {
			const name = s.bots.find((b) => b.id === bot)?.name ?? bot
			return record({ actor: person(me.name), action, kind, place: name, target: { label: label === undefined ? name : `${name} · ${label}` }, result: { status: "succeeded" } })
		})
		const routineLabel = (routine: string) => Effect.map(read, (s) => s.routines.find((r) => r.id === routine))
		/** refuses when the person may not change the bot: see `lockOf` */
		const guard = (bot: string) => Effect.flatMap(read, (s) => {
			const reason = lockOf(s, bot)
			return reason === undefined ? Effect.void : Effect.fail(new BotRefused({ reason }))
		})
		const routineBot = (routine: string) => Effect.map(read, (s) => s.routines.find((r) => r.id === routine)?.bot ?? "")
		const patchBot = (bot: string, f: (b: Bot) => Bot) => update((s) => ({ ...s, bots: s.bots.map((b) => (b.id === bot ? f(b) : b)) }))
		const patchSession = (bot: string, f: (session: Session) => Session) =>
			update((s) => (s.sessions[bot] === undefined ? s : { ...s, sessions: { ...s.sessions, [bot]: f(s.sessions[bot]) } }))
		const append = (bot: string, entry: Entry) => patchSession(bot, (s) => ({ ...s, entries: [...s.entries, entry] }))
		const patchEntry = (bot: string, id: string, f: (entry: Entry) => Entry) =>
			patchSession(bot, (s) => ({ ...s, entries: s.entries.map((e) => (e.id === id ? f(e) : e)) }))
		const setScreen = (bot: string, screen: Partial<Screen>) => patchSession(bot, (s) => ({ ...s, screen: { ...s.screen, ...screen } }))
		const patchRoutine = (routine: string, f: (r: Routine) => Routine) => update((s) => ({ ...s, routines: s.routines.map((r) => (r.id === routine ? f(r) : r)) }))
		const findRoutine = (routine: string) => Effect.map(read, (s) => s.routines.find((r) => r.id === routine))
		const patchGroup = (group: string, f: (g: Group) => Group) => update((s) => ({ ...s, groups: s.groups.map((g) => (g.id === group ? f(g) : g)) }))
		const patchGroupSession = (group: string, f: (g: GroupSession) => GroupSession) =>
			update((s) => (s.groupSessions[group] === undefined ? s : { ...s, groupSessions: { ...s.groupSessions, [group]: f(s.groupSessions[group]) } }))

		/** the bot's latest line: its status in the directory, unread until the person reads it */
		const said = (bot: string, status: string, state: Bot["state"] = "done") => Effect.flatMap(now, (at) =>
			patchBot(bot, (b) => ({ ...b, status, at, state, activity: undefined, unread: true })))
		const addReport = Effect.fnUntraced(function* (bot: string, report: Omit<Report, "id" | "bot" | "at" | "read">) {
			const id = nextId("report-")
			const at = yield* now
			yield* update((s) => ({ ...s, reports: [{ ...report, id, bot, at, read: false }, ...s.reports] }))
			return id
		})

		/** What a sample turn costs: a little for the words, more for each step it took. */
		const turnCost = (text: string, plan: ReadonlyArray<string> | undefined) => 0.004 + text.length * 0.00002 + (plan?.length ?? 0) * 0.006
				/** A reply that shows the bot working through `doing`, then says `text`. */
		const work = (bot: string, reply: string, doing: ReadonlyArray<string>) => Effect.forEach(doing, (step) =>
			Effect.gen(function* () {
				// a job of several steps is set out first, as a plan the person can read while it goes
				yield* patchEntry(bot, reply, (e) => (e._tag === "Reply" ? { ...e, doing: step, ...(doing.length > 1 ? { plan: doing } : {}) } : e))
				yield* patchBot(bot, (b) => ({ ...b, state: "working", activity: step }))
				yield* pause(6)
			}), { discard: true })
		const say = (bot: string, reply: string, text: string, report?: string) => Effect.flatMap(now, (at) =>
			patchEntry(bot, reply, (e) => (e._tag === "Reply" ? { ...e, at, text, status: "done", doing: undefined, cost: turnCost(text, e.plan), ...(report === undefined ? {} : { report }) } : e)))
		/** the model a bot's current turn runs on, when the person picked one for that message alone */
		const turnModels = new Map<string, string>()
		const startReply = Effect.fnUntraced(function* (bot: string) {
			const id = nextId("reply-")
			const at = yield* now
			const model = turnModels.get(bot) ?? modelOf(yield* Effect.orElseSucceed(find(bot), () => ({})))
			yield* append(bot, { _tag: "Reply", id, from: bot, text: "", at, startedAt: at, status: "working", model: modelNameOf(botModels, model) })
			return id
		})
		const finish = (bot: string) => patchSession(bot, (s) => ({ ...s, running: false, screen: { ...s.screen, state: "idle" } }))
		const card = Effect.fnUntraced(function* (bot: string, spec: Card, review?: { readonly warnings: ReadonlyArray<string>; readonly why: string }, unattended = false) {
			const id = nextId("card-")
			follow.set(id, spec.then)
			const at = yield* sampleClock
			yield* append(bot, {
				_tag: "Action", id, from: bot, at: new Date(at).toISOString(), state: { _tag: "Pending" }, title: spec.title, tool: spec.tool, fields: spec.fields, choices: spec.choices,
				// nobody watching: the card waits CARD_LIFETIME, then expires and the bot doesn't act
				...(unattended ? { expiresAt: new Date(at + CARD_LIFETIME).toISOString() } : {}),
				...(review === undefined ? {} : { why: review.why, ...(review.warnings.length === 0 ? {} : { warnings: review.warnings }) }),
			})
		})
		/**
		 * Auto Review reads the action with what the person asked: it runs (saying what let it), waits on a
		 * card (saying why, and what to watch for), or stops. Answers what to tell whoever asked.
		 */
		const askOrAllow = Effect.fnUntraced(function* (bot: Bot, spec: Card, waiting: string, request: string, unattended = false, nobody = false) {
			const review = (yield* read).review
			// a forward, or a file the reviewer can't open, always asks
			const must = mustAskOf(spec)
			const decision = decide(review, sampleVerdict(review, spec, request), must !== null, nobody)
			const next = spec.then[primaryOf(spec.choices) ?? ""]
			if (decision._tag === "Stop") {
				const why = decision.by === "built_in_check" ? "A built-in check stopped it" : decision.by === "nobody_to_ask" ? `Nobody was there to ask, and ${must === null ? "your team requires review" : "it always asks"}` : "Auto Review stopped it"
				yield* event(bot.id, "check", why, [spec.title, ...decision.warnings].join(" "))
				yield* record({ actor: botActor(bot.id, bot.name), onBehalfOf: person(me.name), action: `Tried to ${spec.title.charAt(0).toLowerCase()}${spec.title.slice(1)}`, kind: "approval", place: bot.name, result: { status: "refused", reason: why } })
				const reply = yield* startReply(bot.id)
				yield* say(bot.id, reply, `${why}, so I didn't. ${decision.warnings.join(" ")}`.trim())
				const stopped = decision.by === "nobody_to_ask" ? "Stopped: nobody to ask." : "Stopped by Auto Review."
				yield* said(bot.id, stopped)
				return { text: `${spec.title}: ${stopped.charAt(0).toLowerCase()}${stopped.slice(1)}`, report: undefined }
			}
			if (decision._tag === "Run" && next !== undefined) {
				const [text, subject] = decision.by === "allow_rule" ? ["Allowed by your rule", decision.rule!.text]
					: decision.by === "auto_review" ? ["Allowed by Auto Review", spec.title]
					: decision.by === "nobody_to_ask" ? ["Ran with nobody to ask", `${spec.title}. An app's event started this run, so no card could wait for an answer.`]
					: ["Ran without review", "Auto Review is off"]
				yield* event(bot.id, "check", text, subject)
				yield* record({ actor: botActor(bot.id, bot.name), onBehalfOf: person(me.name), action: decision.by === "allow_rule" ? "Ran an action on an Allow rule" : "Ran an action", kind: "approval", target: { label: spec.title }, place: bot.name, result: { status: "succeeded", label: text } })
				const reply = yield* startReply(bot.id)
				if (next.doing !== undefined) yield* work(bot.id, reply, next.doing)
				yield* say(bot.id, reply, next.reply)
				yield* said(bot.id, next.status)
				return { text: next.reply, report: undefined }
			}
			if (decision._tag === "Card" && decision.cause !== "auto_review") {
				const why = decision.cause === "ask_first_rule" ? "Asked first by a rule" : decision.cause === "reviewer_unavailable" ? "Auto Review couldn't be reached" : "This always asks"
				yield* event(bot.id, "check", why, decision.rule?.text ?? spec.title)
			}
			// the card says why it asks and what to watch for, where the person answers
			yield* card(bot.id, spec, decision._tag === "Card" ? { why: cardWhy(decision.cause, must), warnings: decision.warnings } : undefined, unattended)
			yield* said(bot.id, waiting, "waiting")
			return { text: `${spec.title} is waiting for ${me.name.split(" ")[0]}'s OK.`, report: undefined }
		})
		const event = (bot: string, icon: Extract<Entry, { _tag: "Event" }>["icon"], text: string, subject: string, link: { readonly bot?: string; readonly routine?: string } = {}) =>
			Effect.flatMap(now, (at) => append(bot, { _tag: "Event", id: nextId("event-"), at, icon, text, subject, ...link }))

		/** A waiting card past its time: it closes unanswered, the bot says it didn't act, and the log keeps it. */
		const expire = Effect.fnUntraced(function* (bot: string, entry: Extract<Entry, { _tag: "Action" }>) {
			yield* patchEntry(bot, entry.id, (e) => (e._tag === "Action" && e.state._tag === "Pending" ? { ...e, state: { _tag: "Expired" } } : e))
			follow.delete(entry.id)
			const name = (yield* read).bots.find((b) => b.id === bot)?.name ?? bot
			yield* event(bot, "check", "Expired after 30 minutes with no answer", entry.title)
			yield* record({ actor: botActor(bot, name), onBehalfOf: person(me.name), action: "Asked for approval", kind: "approval", target: { label: entry.title }, place: name, result: { status: "refused", label: "Expired", reason: "No answer in 30 minutes" } })
			yield* said(bot, `${entry.title} expired without an answer. I didn't do it.`)
		})
		/** Expires each card whose time has come; sleeps until the next one, waking when the cards change. */
		const watchExpiry: Effect.Effect<never> = Effect.gen(function* () {
			while (true) {
				const s = yield* read
				const at = yield* sampleClock
				const timed = Object.entries(s.sessions).flatMap(([bot, session]) => session.entries.flatMap((e) =>
					e._tag === "Action" && e.state._tag === "Pending" && e.expiresAt !== undefined ? [{ bot, entry: e, due: Date.parse(e.expiresAt) }] : []))
				for (const t of timed.filter((t) => t.due <= at)) yield* expire(t.bot, t.entry)
				const next = Math.min(...timed.filter((t) => t.due > at).map((t) => t.due))
				const changed = SubscriptionRef.changes(state).pipe(Stream.drop(1), Stream.runHead, Effect.asVoid)
				yield* Number.isFinite(next) ? Effect.race(Effect.sleep(Duration.millis(next - at)), changed) : changed
			}
		}) as Effect.Effect<never>
		yield* Effect.forkScoped(watchExpiry)

		/**
		 * Team chat goes on while the page is open: LIVE_POST_AFTER in, the roastery sheet posts in #roastery
		 * for Otto. Otto answers when it's in team chat and in that channel, and the workspace lets bots in;
		 * Auto Review decides as it's set by then.
		 */
		const livePost = Effect.gen(function* () {
			yield* Effect.sleep(LIVE_POST_AFTER)
			const s = yield* read
			const otto = s.bots.find((b) => b.id === "otto")
			if (otto === undefined || !inWorkspace(otto) || !otto.where.includes("#roastery") || teamChatRefusal(s.policy ?? defaultPolicy) !== null) return
			const post = { from: "Roastery sheet", app: true, text: "Ethiopia Guji is under 20 kg: 9 days left at this pace. @Otto reorder 3 bags." }
			const action = { title: "Order 3 bags of Ethiopia Guji", tool: "supplier.order", fields: [{ label: "Supplier", value: "Halden Imports" }, { label: "Total", value: "$1,960.20" }] }
			const outcome = threadOutcome(s.review, otto.name, post, action)
			const reply = outcome.state === "ran" ? "Ordered 3 bags of Ethiopia Guji from Halden Imports: 180 kg, $1,960.20, arriving Monday."
				: outcome.state === "waiting" ? "3 bags of Ethiopia Guji come to $1,960.20. Approve the order here and I'll place it."
				: "I didn't order the Guji. Nobody could answer a card on an app's post. Ask me in a message and I'll set it up for your OK."
			const at = yield* now
			const thread: ChannelThread = { id: nextId("thread-"), channel: "roastery", at, ...post, action, reply, outcome }
			yield* patchBot(otto.id, (b) => ({ ...b, threads: [thread, ...(b.threads ?? [])] }))
			yield* record({
				actor: botActor(otto.id, otto.name), via: "the Roastery sheet's post", action: outcome.state === "ran" ? "Ran an action" : "Asked for approval", kind: "approval",
				target: { label: action.title }, place: "#roastery", result: outcome.state === "stopped" ? { status: "refused", label: outcome.label } : { status: "succeeded", label: outcome.label },
			})
		})
		if (fixture === undefined && !huge) yield* Effect.forkScoped(livePost)

		/**
		 * Watches a screen the person took: each click or key moves `keptAt`, and once TAKE_OVER_IDLE passes
		 * without one, the screen goes back to the bot, which stops waiting and says so.
		 */
		const lease = (bot: string): Effect.Effect<void> => Effect.gen(function* () {
			while (true) {
				const screen = (yield* read).sessions[bot]?.screen
				if (screen?.control !== "person" || screen.keptAt === undefined) return
				const quiet = (yield* sampleClock) - Date.parse(screen.keptAt)
				if (quiet < TAKE_OVER_IDLE) {
					yield* Effect.sleep(Duration.millis(TAKE_OVER_IDLE - quiet))
					continue
				}
				leases.delete(bot)
				tookOver.delete(bot)
				const fiber = runs.get(bot)
				if (fiber !== undefined) yield* Fiber.interrupt(fiber)
				const at = yield* now
				yield* patchSession(bot, (s) => ({
					...s, running: false,
					screen: { ...s.screen, control: "agent", keptAt: undefined, note: undefined },
					entries: [
						...s.entries.map((e) => (e._tag === "Reply" && e.status === "working" ? { ...e, status: "stopped" as const, doing: undefined, at } : e)),
						{ _tag: "Reply" as const, id: nextId("reply-"), from: bot, text: timedOutWords(quiet), at, status: "done" as const },
					],
				}))
				yield* patchBot(bot, (b) => ({ ...b, state: "done", activity: undefined }))
				yield* said(bot, "Took its screen back.")
				return
			}
		})

		/** The bot whose job a request is, other than `from`. */
		const ownerOf = (text: string, from: string, among: ReadonlyArray<Bot>) =>
			among.find((b) => b.id !== from && !b.paused && jobs[b.id]?.topics.test(text) === true)

		/**
		 * What a bot does with a request in its own conversation, after any handoff: works, then
		 * answers, reports or asks with a card. Returns the report it wrote, for whoever asked.
		 */
		const handle = Effect.fnUntraced(function* (bot: Bot, text: string, about: string | undefined) {
			const job = jobs[bot.id]
			yield* setScreen(bot.id, { state: "live" })
			yield* pause(3)
			const reply = yield* startReply(bot.id)

			// a schedule in the words: make a routine
			const schedule = parseSchedule(text)
			if (schedule !== undefined && /\b(?:every|each|daily|weekdays?|weekly|mornings|evenings)\b/iu.test(text)) {
				yield* work(bot.id, reply, ["Setting up the routine"])
				const name = routineName(text)
				const id = nextId("routine-")
				yield* update((s) => ({ ...s, routines: [...s.routines, { id, bot: bot.id, name, instruction: text.trim(), schedules: [schedule], active: true, runs: [] }] }))
				yield* say(bot.id, reply, "Done.")
				yield* event(bot.id, "routine", "Created routine", name, { routine: id })
				const after = yield* startReply(bot.id)
				const words = (yield* read).routines.find((r) => r.id === id)
				yield* say(bot.id, after, `I'll do this ${words === undefined ? "on schedule" : routineWords(words.schedules[0]!)}. Change it any time from my profile.`)
				yield* said(bot.id, `New routine: ${name}.`)
				return { text: `Set up “${name}”.`, report: undefined }
			}

			// a follow-up on a report: answer about it
			if (about !== undefined) {
				const report = (yield* read).reports.find((r) => r.id === about)
				yield* work(bot.id, reply, ["Rereading the report"])
				const answer = job?.followUp ?? `On “${report?.title ?? "that report"}”: I'll look again and add what you asked to the next one.`
				yield* say(bot.id, reply, answer)
				yield* said(bot.id, firstSentence(answer))
				return { text: answer, report: undefined }
			}

			if (job === undefined) {
				// a bot made from the new-bot page: work on it, and report
				const doing = ["Reading the request", "Working on it"]
				yield* work(bot.id, reply, doing)
				const report = yield* addReport(bot.id, reportFor(bot, routineName(text), text.trim(), yield* now))
				yield* say(bot.id, reply, "Done. Here's what I did.", report)
				yield* said(bot.id, "Report ready.")
				return { text: "Done.", report }
			}

			const errand = job.topics.test(text) && !/\?\s*$/u.test(text)
			if (bot.id === "otto" && errand && /\b(?:re)?order\b/iu.test(text)) {
				// the importer's site wants a code from the person's phone: hand over the screen, and wait
				yield* work(bot.id, reply, ["Opening Halden's order page"])
				yield* setScreen(bot.id, {
					control: "offered", url: "https://halden.example/account/sign-in", note: "Halden wants the code sent to your phone. Take over to enter it; I'll wait.",
					page: { title: "Halden Imports · Sign in", lines: ["Enter the 6-digit code we sent to ••• 0417", "Code: ______"], highlight: 1 },
				})
				yield* say(bot.id, reply, "Halden wants the code sent to your phone. Take over my screen to enter it, then hand it back.")
				yield* patchBot(bot.id, (b) => ({ ...b, state: "waiting", activity: "Waiting for you to sign in" }))
				yield* said(bot.id, "Needs you to sign in to Halden.", "waiting")
				yield* SubscriptionRef.changes(state).pipe(
					Stream.filter((s) => tookOver.has(bot.id) && s.sessions[bot.id]?.screen.control === "agent"),
					Stream.runHead,
				)
				tookOver.delete(bot.id)
				yield* setScreen(bot.id, { note: undefined, url: "https://halden.example/offers/guji-g1", page: { title: "Guji natural G1", lines: ["$4.95/lb · 20 bags left", "Ships in 5 days"], highlight: 0 }, state: "live" })
				const next = yield* startReply(bot.id)
				yield* work(bot.id, next, ["Filling in the order"])
				yield* say(bot.id, next, "Signed in. The order is ready; it goes when you approve.")
				return yield* askOrAllow(bot, orderCard, "A Guji order is waiting for your OK.", text)
			}
			if (bot.id === "pip" && errand && /\b(?:post|caption|draft|teaser)\b/iu.test(text)) {
				yield* work(bot.id, reply, job.doing)
				yield* say(bot.id, reply, job.answer)
				return yield* askOrAllow(bot, postCard, job.status, text)
			}
			if (bot.id === "mae" && errand && /\bforward/iu.test(text)) {
				yield* work(bot.id, reply, ["Finding Dana's photo on #4127", "Writing a note for Halden"])
				yield* say(bot.id, reply, "Ready to forward Dana's photo to Halden's claims desk.")
				return yield* askOrAllow(bot, forwardCard, "A forward is waiting for your OK.", text)
			}
			if (bot.id === "mae" && errand && /\b(?:reply|refund|answer|late)\b/iu.test(text)) {
				yield* work(bot.id, reply, job.doing)
				yield* say(bot.id, reply, "Drafted a reply to the late order. Send it?")
				return yield* askOrAllow(bot, replyCard, "A reply is waiting for your OK.", text)
			}
			if (bot.id === "wren") {
				yield* setScreen(bot.id, { state: "live" })
				yield* work(bot.id, reply, job.doing)
				const report = yield* addReport(bot.id, researchReport(text))
				yield* say(bot.id, reply, job.answer, report)
				const summary = (yield* read).reports.find((r) => r.id === report)?.summary ?? job.status
				yield* said(bot.id, firstSentence(summary))
				return { text: firstSentence(summary), report }
			}
			// a request for another bot: say whose it is
			const owner = ownerOf(text, bot.id, (yield* read).bots)
			if (!job.topics.test(text) && owner !== undefined) {
				const answer = `That's ${owner.name}'s job, not mine. Ask ${owner.name}, or ask Juno to hand it over.`
				yield* say(bot.id, reply, answer)
				yield* said(bot.id, firstSentence(answer))
				return { text: answer, report: undefined }
			}
			yield* work(bot.id, reply, job.doing)
			yield* say(bot.id, reply, job.answer)
			yield* said(bot.id, job.status)
			return { text: job.answer, report: undefined }
		})

		/** What a bot does with a message: hand it off if it's the primary bot, or handle it. */
		const run = (bot: Bot, text: string, mentions: ReadonlyArray<string>, about: string | undefined) => Effect.gen(function* () {
			const s = yield* read
			const named = s.bots.find((b) => mentions.includes(b.id) && b.id !== bot.id)
			const owner = named ?? (bot.primary && about === undefined && parseSchedule(text) === undefined ? ownerOf(text, bot.id, s.bots) : undefined)
			if (owner === undefined || (named === undefined && jobs[bot.id]?.topics.test(text) === true && !(jobs[owner.id]?.topics.test(text) ?? false))) {
				yield* handle(bot, text, about)
				return
			}
			// hand it to the bot whose job it is, and pass on what it says
			const reply = yield* startReply(bot.id)
			yield* pause(3)
			yield* say(bot.id, reply, owner.paused ? `That's ${owner.name}'s, but ${owner.name} is paused. Resume it and I'll hand this over.` : `That's ${owner.name}'s. Handing it over.`)
			if (owner.paused) {
				yield* said(bot.id, `${owner.name} is paused.`)
				return
			}
			yield* event(bot.id, "handoff", "Handed to", owner.name, { bot: owner.id })
			yield* patchBot(bot.id, (b) => ({ ...b, state: "waiting", activity: `Waiting on ${owner.name}` }))
			yield* event(owner.id, "message", "Asked by", bot.name, { bot: bot.id })
			const asked = text.replace(new RegExp(`@${owner.name}\\b`, "giu"), owner.name).trim()
			yield* append(owner.id, { _tag: "Person", id: nextId("msg-"), at: yield* now, text: asked, mentions: [] })
			yield* patchSession(owner.id, (x) => ({ ...x, running: true }))
			const result = yield* handle(owner, asked, undefined).pipe(Effect.ensuring(finish(owner.id)))
			const relay = yield* startReply(bot.id)
			yield* say(bot.id, relay, `${owner.name}'s done: ${result.text}`, result.report)
			yield* said(bot.id, `${owner.name} finished: ${firstSentence(result.text)}`)
		}).pipe(Effect.ensuring(Effect.andThen(Effect.sync(() => { runs.delete(bot.id); turnModels.delete(bot.id) }), finish(bot.id))))

		/** What happens after the person answers a card. */
		const followUp = (bot: string, entry: string, choice: string) => Effect.gen(function* () {
			const asked = (yield* read).sessions[bot]?.entries.find((e) => e.id === entry)
			const next = follow.get(entry)?.[choice] ?? (asked?._tag === "Question" ? heard(asked, choice) : undefined)
			const reply = yield* startReply(bot)
			if (next === undefined) {
				yield* say(bot, reply, "Done.")
				yield* said(bot, "Done.")
				return
			}
			if (next.doing !== undefined) yield* work(bot, reply, next.doing)
			yield* say(bot, reply, next.reply)
			yield* said(bot, next.status)
		}).pipe(Effect.ensuring(Effect.andThen(Effect.sync(() => runs.delete(bot)), finish(bot))))

		/** One bot's turn in a group: it types for a moment, then says its line. A paused bot says nothing. */
		const groupTurn = (group: string, bot: Bot, line: string, typing: number): Effect.Effect<void> => Effect.gen(function* () {
			if (bot.paused) {
				const at = yield* now
				yield* patchGroupSession(group, (g) => ({ ...g, entries: [...g.entries, { _tag: "Event", id: nextId("event-"), at, icon: "pause", text: `${bot.name} is paused`, subject: "Resume it to hear from it", bot: bot.id }] }))
				return
			}
			yield* patchGroupSession(group, (g) => ({ ...g, working: [...g.working, bot.id] }))
			yield* patchBot(bot.id, (b) => ({ ...b, state: "working", activity: "Replying in a group" }))
			yield* pause(typing)
			const at = yield* now
			yield* patchGroupSession(group, (g) => ({
				...g, working: g.working.filter((w) => w !== bot.id),
				entries: [...g.entries, { _tag: "Reply", id: nextId("reply-"), from: bot.id, at, text: line, status: "done" }],
			}))
			yield* patchBot(bot.id, (b) => ({ ...b, state: "done", activity: undefined }))
			yield* patchGroup(group, (g) => ({ ...g, status: `${bot.name}: ${firstSentence(line)}`, at, unread: true }))
		})

		/**
		 * A group's answer to one message: each bot named answers from its line of work, then the bot
		 * whose job the question is, named or not, then the primary bot decides who does what.
		 */
		const groupRound = Effect.fnUntraced(function* (group: string, text: string, members: ReadonlyArray<Bot>, mentions: ReadonlyArray<string>) {
			const named = members.filter((b) => mentions.includes(b.id))
			const lead = members.find((b) => b.primary && !b.paused)
			const fit = bestFit(text, members.filter((b) => !mentions.includes(b.id)))
			const speakers = [...named.filter((b) => !b.primary), ...(fit === undefined ? [] : [fit])]
			let typing = 4
			for (const bot of speakers) {
				yield* groupTurn(group, bot, groupLine(bot, text), typing)
				typing += 1
			}
			if (lead === undefined) return
			const answered = speakers.filter((b) => !b.paused)
			const owner = fit ?? answered[0] ?? ownerOf(text, lead.id, members)
			yield* groupTurn(group, lead, wrapLine(owner, answered, text), typing)
			if (owner !== undefined) {
				const at = yield* now
				yield* patchGroupSession(group, (g) => ({ ...g, entries: [...g.entries, { _tag: "Event", id: nextId("event-"), at, icon: "handoff", text: "Handed to", subject: owner.name, bot: owner.id }] }))
				// the owner hadn't spoken: it says it's on it
				if (!answered.includes(owner)) yield* groupTurn(group, owner, groupLine(owner, text), typing + 1)
			}
		})

		/** Starts a routine's run now; `startedBy` says what started it when it wasn't the schedule or a person. */
		const startRun = Effect.fnUntraced(function* (routine: string, startedBy?: string) {
				const r = yield* findRoutine(routine)
				if (r === undefined) return yield* new BotRefused({ reason: "This routine is gone." })
				if (r.instruction.trim() === "") return yield* new BotRefused({ reason: "Write an instruction first." })
				const bot = (yield* read).bots.find((b) => b.id === r.bot)
				if (bot === undefined) return yield* new BotRefused({ reason: "This routine's bot is gone." })
				if (bot.paused) return yield* new BotRefused({ reason: `${bot.name} is paused. Resume it to run this.` })
				if (runs.has(bot.id) || r.runs[0]?.status === "running") return yield* new BotRefused({ reason: `${bot.name} is busy. Try again when it's done.` })
				const id = nextId("run-")
				const at = yield* now
				yield* patchRoutine(routine, (x) => ({ ...x, runs: [{ id, at, status: "running", ...(startedBy === undefined ? {} : { startedBy }) }, ...x.runs] }))
				yield* patchSession(bot.id, (s) => ({ ...s, running: true }))
				yield* event(bot.id, "routine", "Running now", r.name, { routine })
				runs.set(bot.id, yield* Effect.forkDetach(Effect.gen(function* () {
					const reply = yield* startReply(bot.id)
					yield* setScreen(bot.id, { state: "live" })
					yield* work(bot.id, reply, jobs[bot.id]?.doing ?? ["Reading the instruction", "Working on it"])
					const sample = runNow(routine, yield* now)
					const report = yield* addReport(bot.id, { ...(sample?.report ?? reportFor(bot, r.name, r.instruction, yield* now)), routine })
					yield* say(bot.id, reply, sample?.say ?? "Done. Here's the report.", report)
					// a post drafted on a run waits for an OK nobody is there to give yet: its card expires
					// a run an app's event started has nobody to answer a card: the post runs, or stops if review is required
					if (bot.id === "pip") yield* askOrAllow(bot, postCard, "A post is waiting for your OK.", r.instruction, true, startedBy !== undefined)
					yield* patchRoutine(routine, (x) => ({ ...x, runs: x.runs.map((one) => (one.id === id ? { ...one, status: "succeeded" as const, report } : one)) }))
					const summary = (yield* read).reports.find((x) => x.id === report)?.summary ?? "Report ready."
					yield* said(bot.id, firstSentence(summary))
				}).pipe(
					Effect.onInterrupt(() => patchRoutine(routine, (x) => ({ ...x, runs: x.runs.map((one) => (one.id === id ? { ...one, status: "stopped" as const } : one)) }))),
					Effect.ensuring(Effect.andThen(Effect.sync(() => runs.delete(bot.id)), finish(bot.id))),
				)))
			})

		return Bots.of({
			bots: live(SubscriptionRef.changes(state).pipe(
				Stream.map((s) => s.bots.map((b) => withLock(s, b))),
				Stream.changes,
				Stream.map((all) => [...all].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))),
			)),
			groups: live(SubscriptionRef.changes(state).pipe(Stream.map((s) => s.groups), Stream.changes)),
			session: (bot) => Stream.unwrap(Effect.map(find(bot), () =>
				SubscriptionRef.changes(state).pipe(
					Stream.takeWhile((s) => s.sessions[bot] !== undefined),
					Stream.map((s) => s.sessions[bot]!),
					Stream.changes,
				))),
			groupSession: (group) => Stream.unwrap(Effect.flatMap(read, (s) =>
				s.groupSessions[group] === undefined
					? Effect.fail(new BotNotFound({ bot: group }))
					: Effect.succeed(SubscriptionRef.changes(state).pipe(Stream.map((x) => x.groupSessions[group]!), Stream.changes)))),
			routines: live(SubscriptionRef.changes(state).pipe(Stream.map((s) => s.routines), Stream.changes)),
			reports: live(SubscriptionRef.changes(state).pipe(Stream.map((s) => s.reports), Stream.changes, Stream.map((all) => [...all].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))))),
			waiting: live(SubscriptionRef.changes(state).pipe(
				Stream.map((s) => s.bots.flatMap((b) => (s.sessions[b.id]?.entries ?? []).flatMap((e): ReadonlyArray<Waiting> =>
					waitsOnPerson(e) && (e._tag === "Action" || e._tag === "Question") ? [{ bot: b.id, entry: e.id, title: e._tag === "Action" ? e.title : e.question, at: e.at }] : []))),
				Stream.changesWith((a, b) => a.length === b.length && a.every((x, i) => x.entry === b[i]?.entry)),
			)),
			markReportRead: (report) => update((s) => (s.reports.some((r) => r.id === report && !r.read) ? { ...s, reports: s.reports.map((r) => (r.id === report ? { ...r, read: true } : r)) } : s)),
			send: (bot, text, mentions, about, files = [], model = "") => roundTrip(Effect.gen(function* () {
				const found = yield* find(bot)
				if (text.trim() === "" && files.length === 0) return yield* new BotRefused({ reason: "Write something or attach a file." })
				if (model !== "" && !botModels.some((m) => m.id === model)) return yield* new BotRefused({ reason: "That model isn’t offered here." })
				if (found.paused) return yield* new BotRefused({ reason: `${found.name} is paused. Resume it to send messages.` })
				if (runs.has(bot)) return yield* new BotRefused({ reason: `${found.name} is still working. Stop it or wait for the reply.` })
				const overBudget = budgetRefusal(found, budgetsOf(yield* read, yield* sampleClock))
				if (overBudget !== undefined) {
					yield* record({ actor: botActor(found.id, found.name), onBehalfOf: person(me.name), action: "Didn't start a turn", kind: "budget", place: found.name, result: { status: "refused", reason: "Over its monthly budget" } })
					return yield* new BotRefused({ reason: overBudget })
				}
				const at = yield* now
				yield* record({ actor: botActor(found.id, found.name), onBehalfOf: person(me.name), action: "Started a turn", kind: "turn", place: found.name, result: { status: "succeeded" } })
				yield* append(bot, { _tag: "Person", id: nextId("msg-"), text, at, mentions: [...mentions], ...(about === undefined ? {} : { about }), ...(files.length === 0 ? {} : { files: [...files] }) })
				yield* patchSession(bot, (s) => ({ ...s, running: true }))
				yield* patchBot(bot, (b) => ({ ...b, at, state: "thinking", unread: false }))
				// a message that is only files reads as their names, so the bot has something to answer
				if (model === "" || model === modelOf(found)) turnModels.delete(bot)
				else turnModels.set(bot, model)
				runs.set(bot, yield* Effect.forkDetach(run(found, text.trim() === "" ? files.map((f) => f.name).join(", ") : text, mentions, about)))
			})),
			sendGroup: (group, text, mentions) => roundTrip(Effect.gen(function* () {
				const s = yield* read
				const found = s.groups.find((g) => g.id === group)
				if (found === undefined) return yield* new BotRefused({ reason: "This group is gone." })
				if (busyGroups.has(group)) return yield* new BotRefused({ reason: "Wait for the replies to finish." })
				const at = yield* now
				const joining = s.bots.filter((b) => mentions.includes(b.id) && !found.members.includes(b.id))
				const members = [...found.members, ...joining.map((b) => b.id)]
				yield* patchGroup(group, (g) => ({ ...g, members, at, unread: false, status: `You: ${text}` }))
				yield* patchGroupSession(group, (g) => ({
					...g,
					entries: [
						...g.entries,
						{ _tag: "Person", id: nextId("msg-"), text, at, mentions: [...mentions] },
						...joining.map((b): Entry => ({ _tag: "Event", id: nextId("event-"), at, icon: "check", text: "Added", subject: b.name, bot: b.id })),
					],
				}))
				const bots = s.bots.filter((b) => members.includes(b.id))
				busyGroups.add(group)
				yield* Effect.forkDetach(groupRound(group, text, bots, mentions).pipe(
					Effect.ensuring(Effect.sync(() => busyGroups.delete(group))),
				))
			})),
			createGroup: (name, members) => roundTrip(Effect.gen(function* () {
				if (members.length < 2) return yield* new BotRefused({ reason: "Pick at least two bots." })
				const s = yield* read
				const at = yield* now
				const names = s.bots.filter((b) => members.includes(b.id)).map((b) => b.name)
				const title = name.trim() === "" ? names.join(", ") : name.trim()
				const id = `${slugOf(title)}-${++ids}`
				const group: Group = { id, name: title, members: [...members], status: "New group", at, unread: false }
				yield* update((x) => ({
					...x,
					groups: [group, ...x.groups],
					groupSessions: { ...x.groupSessions, [id]: { group: id, working: [], entries: [{ _tag: "Event", id: nextId("event-"), at, icon: "check", text: "You started a group with", subject: names.join(", ") }] } },
				}))
				return group
			})),
			stop: (bot) => roundTrip(Effect.gen(function* () {
				const fiber = runs.get(bot)
				if (fiber !== undefined) yield* Fiber.interrupt(fiber)
				const at = yield* now
				yield* patchSession(bot, (s) => ({
					...s, running: false,
					screen: { ...s.screen, state: "idle", control: s.screen.control === "offered" ? "agent" : s.screen.control, note: undefined },
					entries: s.entries.map((e) => (e._tag === "Reply" && e.status === "working" ? { ...e, status: "stopped", doing: undefined, ...(e.startedAt === undefined ? {} : { at }) } : e)),
				}))
				yield* patchBot(bot, (b) => ({ ...b, state: "done", activity: undefined }))
			})),
			control: (bot, who) => roundTrip(Effect.gen(function* () {
				const found = yield* find(bot)
				const screen = (yield* read).sessions[bot]?.screen
				if (who === "person" && screen !== undefined && screen.state !== "live" && screen.state !== "idle") {
					return yield* new BotRefused({ reason: `${possessive(found.name)} computer isn't connected. Try again when it's back.` })
				}
				if (who === "agent" && screen?.control !== "person") return yield* new BotRefused({ reason: `You don't have ${possessive(found.name)} screen.` })
				if (who === "person") tookOver.add(bot)
				yield* setScreen(bot, { control: who, state: "live", keptAt: who === "person" ? yield* now : undefined })
				const before = leases.get(bot)
				leases.delete(bot)
				if (before !== undefined) yield* Fiber.interrupt(before)
				if (who === "person") leases.set(bot, yield* Effect.forkDetach(lease(bot)))
				yield* patchBot(bot, (b) => ({
					...b, state: who === "person" ? "waiting" : runs.has(bot) ? "working" : b.state,
					activity: who === "person" ? `You have ${found.name}'s screen` : undefined,
				}))
			})),
			keepControl: (bot) => roundTrip(Effect.gen(function* () {
				const found = yield* find(bot)
				if ((yield* read).sessions[bot]?.screen.control !== "person") return yield* new BotRefused({ reason: `You don't have ${possessive(found.name)} screen.` })
				yield* setScreen(bot, { keptAt: yield* now })
			})),
			answer: (bot, entry, choice) => roundTrip(Effect.gen(function* () {
				const s = yield* read
				const target = s.sessions[bot]?.entries.find((e) => e.id === entry)
				if (target === undefined || (target._tag !== "Action" && target._tag !== "Question")) return yield* new BotRefused({ reason: "This card is gone. It may have been answered elsewhere." })
				// "Always allow next time": the approved action runs on its own from now on
				if (choice === SAVE_RULE) {
					if (target._tag !== "Action" || target.rule !== "offer") return yield* new BotRefused({ reason: target._tag === "Action" && target.rule === "saved" ? "That rule is already saved." : "There's no rule to keep from this card." })
					const rule = { id: nextId("rule-"), effect: "allow_automatically" as const, text: target.title, ...(target.tool === undefined ? {} : { tool: target.tool }), locked: false }
					yield* update((x) => ({ ...x, review: { ...x.review, mine: withAllowFromCard(x.review.mine, rule) } }))
					yield* patchEntry(bot, entry, (e) => (e._tag === "Action" ? { ...e, rule: "saved" } : e))
					yield* record({ actor: person(me.name), action: "Added an Allow rule", kind: "setting", target: { label: target.tool ?? target.title }, place: "Auto Review", result: { status: "succeeded" } })
					return
				}
				if (target._tag === "Action" && target.state._tag === "Expired") return yield* new BotRefused({ reason: "This card expired after 30 minutes with no answer. Ask again if you still want it." })
				if (!waitsOnPerson(target)) return yield* new BotRefused({ reason: target._tag === "Question" && target.closed !== undefined ? target.closed : "This was already answered." })
				if (target._tag === "Question" && choice.trim() === "") return yield* new BotRefused({ reason: "Write an answer first." })
				if (runs.has(bot)) return yield* new BotRefused({ reason: "Wait for the current reply to finish." })
				const at = yield* now
				// an approval under Auto Review offers to allow the same next time, unless an Ask first rule stopped it
				const offer = target._tag === "Action" && (s.review.on || s.review.required) && choice === primaryOf(target.choices) && (() => {
					const v = sampleVerdict(s.review, target)
					return v.askFirst === undefined && v.allow === undefined
				})()
				yield* patchEntry(bot, entry, (e) => (e._tag === "Action" ? { ...e, state: { _tag: "Answered", choice, at, actor: { id: me.id, name: me.name, kind: "person" } }, ...(offer ? { rule: "offer" as const } : {}) }
					: e._tag === "Question" ? { ...e, answer: choice.trim() } : e))
				// running before the work starts, so a watcher never sees the card answered and the bot idle
				if (target._tag === "Action") {
					const found = s.bots.find((b) => b.id === bot)
					yield* record({ actor: person(me.name), action: `Answered ${found?.name ?? bot}'s request`, kind: "approval", target: { label: target.title }, place: found?.name ?? bot, result: { status: "succeeded", label: choice } })
				}
				yield* patchSession(bot, (x) => ({ ...x, running: true }))
				runs.set(bot, yield* Effect.forkDetach(followUp(bot, entry, choice)))
			})),
			markRead: (bot) => patchBot(bot, (b) => (b.unread ? { ...b, unread: false } : b)),
			markGroupRead: (group) => patchGroup(group, (g) => (g.unread ? { ...g, unread: false } : g)),
			create: (draft) => roundTrip(Effect.gen(function* () {
				const refusal = createRefusal(policyFor(yield* read))
				if (refusal !== null) return yield* new BotRefused({ reason: refusal })
				const name = draft.name.trim()
				if (name === "") return yield* new BotRefused({ reason: "Give your bot a name." })
				if (draft.instructions.trim() === "") return yield* new BotRefused({ reason: "Say what your bot should do." })
				const s = yield* read
				if (s.bots.some((b) => b.name.toLowerCase() === name.toLowerCase())) return yield* new BotRefused({ reason: `You already have a bot called ${name}.` })
				const id = `${slugOf(name)}-${++ids}`
				const at = yield* now
				const bot: Bot = {
					id, name, persona: draft.persona, role: draft.role.trim() === "" ? "Assistant" : draft.role.trim(), instructions: draft.instructions.trim(),
					tools: [...draft.tools], connections: [...draft.connections], where: [...draft.where],
					status: draft.schedule === null ? "Ready when you message it." : "Ready. First run on schedule.", at, unread: true, state: "idle", paused: false, primary: false,
				}
				const routine: Routine | undefined = draft.schedule === null ? undefined : {
					id: nextId("routine-"), bot: id, name: routineName(draft.instructions), instruction: draft.instructions.trim(), schedules: [draft.schedule], active: true, runs: [],
				}
				yield* update((x) => ({
					...x,
					bots: [...x.bots, bot],
					routines: routine === undefined ? x.routines : [...x.routines, routine],
					sessions: {
						...x.sessions,
						[id]: {
							bot: id, running: false, screen: { state: "idle", control: "agent", page: { title: "New tab", lines: [] } },
							entries: [
								{ _tag: "Reply", id: nextId("reply-"), from: id, at, status: "done", text: `Hi, I'm ${name}. My job: ${draft.instructions.trim().charAt(0).toLowerCase()}${draft.instructions.trim().slice(1)} ${routine === undefined ? "Message me when you need me." : `I'll start ${routineWords(routine.schedules[0]!)}, or run me now from my profile.`}` },
								...(routine === undefined ? [] : [{ _tag: "Event", id: nextId("event-"), at, icon: "routine", text: "Created routine", subject: routine.name, routine: routine.id } as const]),
							],
						},
					},
				}))
				return bot
			})),
			autoReview: Stream.unwrap(sampleRead(Effect.succeed(SubscriptionRef.changes(state)))).pipe(
				Stream.map((s) => reviewFor(s)),
				Stream.changesWith((a, b) => JSON.stringify(a) === JSON.stringify(b)),
			),
			policy: Stream.unwrap(sampleRead(Effect.succeed(SubscriptionRef.changes(state)))).pipe(
				Stream.map(policyFor),
				Stream.changesWith((a, b) => JSON.stringify(a) === JSON.stringify(b)),
			),
			changePolicy: (change) => roundTrip(Effect.gen(function* () {
				const s = yield* read
				if (!managesPeople(s.admin)) return yield* new BotRefused({ reason: "Only owners and admins change the policy." })
				const next = policyAfter(s.policy ?? defaultPolicy, change)
				if (JSON.stringify(next) === JSON.stringify(s.policy ?? defaultPolicy)) return
				yield* update((x) => ({ ...x, policy: next }))
				yield* record({ actor: person(me.name), action: policyWords(change), kind: "setting", place: "Policy", result: { status: "succeeded" } })
			})),
			setAutoReview: (on) => roundTrip(Effect.gen(function* () {
				const s = yield* read
				if (s.review.required && !on) return yield* new BotRefused({ reason: "Your admin requires Auto Review. You can't turn it off." })
				yield* update((x) => ({ ...x, review: { ...x.review, on } }))
				yield* record({ actor: person(me.name), action: on ? "Turned on Auto Review" : "Turned off Auto Review", kind: "setting", place: "Auto Review", result: { status: "succeeded" } })
			})),
			requireAutoReview: (required) => roundTrip(Effect.gen(function* () {
				if (!managesPeople((yield* read).admin)) return yield* new BotRefused({ reason: "Only an admin requires Auto Review." })
				yield* update((x) => ({ ...x, review: { ...x.review, required, on: required ? true : x.review.on } }))
				yield* record({ actor: person(me.name), action: required ? "Required Auto Review for the team" : "Stopped requiring Auto Review", kind: "setting", place: "Auto Review", result: { status: "succeeded" } })
			})),
			addReviewRule: (book, effect, text) => roundTrip(Effect.gen(function* () {
				const s = yield* read
				const problem = ruleProblem(reviewFor(s), book, effect, text)
				if (problem !== null) return yield* new BotRefused({ reason: problem })
				const rule = { id: nextId("rule-"), effect, text: text.trim(), locked: false }
				yield* update((x) => ({ ...x, review: { ...x.review, [book]: [...x.review[book], rule] } }))
				yield* record({ actor: person(me.name), action: `Added ${effect === "ask_first" ? "an Ask first" : "an Allow"} rule${book === "team" ? " for the team" : ""}`, kind: "setting", target: { label: rule.text }, place: "Auto Review", result: { status: "succeeded" } })
			})),
			removeReviewRule: (book, rule) => roundTrip(Effect.gen(function* () {
				const s = yield* read
				if (book === "team" && !managesPeople(s.admin)) return yield* new BotRefused({ reason: "Only an admin changes the team's rules." })
				const found = s.review[book].find((r) => r.id === rule)
				if (found === undefined) return yield* new BotRefused({ reason: "That rule is gone." })
				yield* update((x) => ({ ...x, review: { ...x.review, [book]: x.review[book].filter((r) => r.id !== rule) } }))
				yield* record({ actor: person(me.name), action: "Removed a rule", kind: "setting", target: { label: found.text }, place: "Auto Review", result: { status: "succeeded" } })
			})),
			budgets: sampleRead(Effect.flatMap(read, (s) => Effect.map(sampleClock, (at) => budgetsOf(s, at)))),
			setLimit: (bot, limit) => roundTrip(Effect.gen(function* () {
				const s = yield* read
				if (!managesPeople(s.admin)) return yield* new BotRefused({ reason: "Only owners and admins set budgets." })
				if (bot !== null && !s.bots.some((b) => b.id === bot)) return yield* new BotRefused({ reason: "That bot is gone." })
				const problem = limitProblem(limit)
				if (problem !== undefined) return yield* new BotRefused({ reason: problem })
				yield* update((x) => ({ ...x, limits: withLimit(x.limits, bot, limit) }))
				const name = bot === null ? "Team" : s.bots.find((b) => b.id === bot)?.name ?? bot
				yield* record({ actor: person(me.name), action: limit === null ? "Removed a monthly limit" : "Set a monthly limit", kind: "budget", target: { label: limit === null ? name : `${name} · ${formatCost(limit)}` }, result: { status: "succeeded" } })
			})),
			activity: sampleRead(Effect.map(read, (s) => activityFor(s.activity, managesPeople(s.admin), me.name))),
			members: sampleRead(Effect.map(read, (s) => s.admin)),
			changeMembers: (change) => roundTrip(Effect.gen(function* () {
				const result = changeMembers((yield* read).admin, change, nextId("member-"))
				if (result._tag === "Refused") return yield* Effect.fail(new BotRefused({ reason: result.reason }))
				yield* update((s) => ({ ...s, admin: result.admin }))
				yield* record({ actor: person(me.name), action: memberChangeWords(change), kind: "member", ...memberTarget(change, result.admin), result: { status: "succeeded" } })
			})),
			invitation: (code) => sampleRead(Effect.map(read, (s) => invitationOf(s.admin, code))),
			join: (code, name) => roundTrip(Effect.gen(function* () {
				const result = joinWith((yield* read).admin, code, name, nextId("member-"))
				if (result._tag === "Refused") return yield* Effect.fail(new BotRefused({ reason: result.reason }))
				yield* update((s) => ({ ...s, admin: result.admin }))
			})),
			usage: (period) => sampleRead(Effect.sync(() => {
				const days = usagePeriods.find((p) => p.value === period)?.days ?? 7
				const since = new Date(start - (days - 1) * 86_400_000).toISOString().slice(0, 10)
				// the newest sessions first, up to the limit a report reads
				const all = usageSample(start).filter((r) => r.day >= since).sort((a, b) => b.day.localeCompare(a.day))
				const rows: Array<UsageRow> = []
				let counted = 0
				for (const row of all) {
					if (counted >= sessionLimit) break
					rows.push(row)
					counted += row.sessions
				}
				// Bea owns the workspace, so she sees everyone's; a backend sends anyone else only their own, with scope "mine"
				return { period, rows, truncated: rows.length < all.length, scope: "everyone" as const }
			})),
			linkCards: (urls) => sampleRead(Effect.gen(function* () {
				const at = yield* sampleClock
				if (firstLinkAsk === null) firstLinkAsk = at
				return sampleLinkCards(urls, at - firstLinkAsk)
			})),
			search: (query) => sampleRead(Effect.map(read, (s) => {
				const { text, scopes } = parseSearchQuery(query)
				const words = text.toLowerCase().split(/\s+/u).filter((w) => w !== "")
				const from = (scopes["from:"] ?? []).map((f) => f.replace(/^@/u, "").toLowerCase())
				if (words.length === 0 && from.length === 0) return []
				const hits = (entries: ReadonlyArray<Entry>, where: WorkHit["in"]) => entries.flatMap((e): ReadonlyArray<WorkHit> => {
					const said = e._tag === "Person" ? { from: "me", text: e.text } : e._tag === "Reply" && e.status !== "working" && e.text !== "" ? { from: e.from, text: e.text } : undefined
					if (said === undefined) return []
					const lower = said.text.toLowerCase()
					if (!words.every((w) => lower.includes(w))) return []
					if (from.length > 0 && !from.includes(said.from)) return []
					return [{ id: e.id, from: said.from, in: where, text: said.text, at: e.at }]
				})
				return [
					...Object.values(s.sessions).flatMap((x) => hits(x.entries, { _tag: "Bot", bot: x.bot })),
					...Object.values(s.groupSessions).flatMap((x) => hits(x.entries, { _tag: "Group", group: x.group })),
				].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 50)
			})),
			changeSettings: (bot, change) => roundTrip(Effect.gen(function* () {
				const found = yield* Effect.mapError(find(bot), () => new BotRefused({ reason: "This bot is gone." }))
				const problem = change._tag === "Model" || change._tag === "Fallback" ? modelProblem(found, change) : null
				if (problem !== null) return yield* new BotRefused({ reason: problem })
				const at = Date.parse(yield* now)
				yield* patchBot(bot, (b) => {
					switch (change._tag) {
						case "Pin": return { ...b, pinned: change.on }
						case "Alerts": return { ...b, alerts: change.on }
						case "Model": return { ...b, model: change.model }
						case "Fallback": {
							const { fallback: _, ...rest } = b
							return change.model === "" ? rest : { ...b, fallback: change.model }
						}
						case "CheckIn": {
							const every = checkIns.find((c) => c.value === change.rhythm)?.every ?? null
							return { ...b, checkIn: change.rhythm, nextCheckIn: every === null ? undefined : new Date(at + every).toISOString() }
						}
					}
				})
			})),
			setPaused: (bot, paused) => roundTrip(Effect.gen(function* () {
				const found = yield* Effect.mapError(find(bot), () => new BotRefused({ reason: "This bot is gone." }))
				yield* guard(bot)
				if (paused && runs.has(bot)) {
					const fiber = runs.get(bot)
					if (fiber !== undefined) yield* Fiber.interrupt(fiber)
				}
				yield* patchBot(bot, (b) => ({ ...b, paused, state: paused ? "idle" : "done", activity: undefined, status: paused ? "Paused. Routines won't run." : "Back to work." }))
				yield* event(bot, "pause", paused ? "Paused" : "Resumed", found.name)
			})),
			remove: (bot) => roundTrip(Effect.gen(function* () {
				const s = yield* read
				const team = teamOf(s, bot)
				if (team.seats.find((x) => x.id === me.id)?.role !== "owner") {
					return yield* new BotRefused({ reason: `Only ${ownerName(team)} can delete ${s.bots.find((b) => b.id === bot)?.name ?? "this bot"}.` })
				}
				const fiber = runs.get(bot)
				if (fiber !== undefined) yield* Fiber.interrupt(fiber)
				yield* update((s) => {
					const { [bot]: _gone, ...sessions } = s.sessions
					return {
						...s, sessions,
						bots: s.bots.filter((b) => b.id !== bot),
						routines: s.routines.filter((r) => r.bot !== bot),
						groups: s.groups.map((g) => ({ ...g, members: g.members.filter((m) => m !== bot) })),
					}
				})
			})),
			leave: (bot) => roundTrip(Effect.gen(function* () {
				const found = yield* Effect.mapError(find(bot), () => new BotRefused({ reason: "This bot is gone." }))
				if (found.owner === undefined) return yield* new BotRefused({ reason: `You made ${found.name}. Delete it instead.` })
				const fiber = runs.get(bot)
				if (fiber !== undefined) yield* Fiber.interrupt(fiber)
				yield* update((s) => {
					const { [bot]: _gone, ...sessions } = s.sessions
					const { [bot]: _seat, ...teams } = s.teams
					return {
						...s, sessions, teams,
						bots: s.bots.filter((b) => b.id !== bot),
						groups: s.groups.map((g) => ({ ...g, members: g.members.filter((m) => m !== bot) })),
						shelf: [...s.shelf, { ...found, unread: false }],
					}
				})
			})),
			createRoutine: (bot) => roundTrip(Effect.gen(function* () {
				yield* guard(bot)
				const id = nextId("routine-")
				yield* update((s) => ({ ...s, routines: [...s.routines, { id, bot, name: "New routine", instruction: "", schedules: [{ repeat: "daily", time: "09:00" }], active: false, runs: [] }] }))
				yield* recordChange("routine", bot, "Made a routine", "New routine")
				return id
			})),
			saveRoutine: (routine, fields) => roundTrip(Effect.gen(function* () {
				yield* guard(yield* routineBot(routine))
				if (fields.name.trim() === "") return yield* new BotRefused({ reason: "Give the routine a name." })
				const schedules: Array<Schedule> = []
				for (const words of fields.schedules) {
					const parsed = parseSchedule(words)
					if (parsed === undefined) return yield* new BotRefused({ reason: `“${words}” needs a time, like “Every weekday at 9:00 AM”.` })
					schedules.push(parsed)
				}
				yield* patchRoutine(routine, (r) => ({ ...r, name: fields.name.trim(), instruction: fields.instruction, schedules }))
				yield* recordChange("routine", yield* routineBot(routine), "Changed a routine", fields.name.trim())
			})),
			setRoutineActive: (routine, active) => roundTrip(Effect.gen(function* () {
				yield* guard(yield* routineBot(routine))
				const r = yield* findRoutine(routine)
				if (active && r !== undefined && r.instruction.trim() === "") return yield* new BotRefused({ reason: "Write an instruction before you turn it on." })
				yield* patchRoutine(routine, (x) => ({ ...x, active }))
				if (r !== undefined) yield* recordChange("routine", r.bot, active ? "Turned on a routine" : "Turned off a routine", r.name)
			})),
			changeWebhook: (routine, change) => roundTrip(Effect.gen(function* () {
				yield* guard(yield* routineBot(routine))
				const r = yield* findRoutine(routine)
				if (r === undefined) return yield* new BotRefused({ reason: "This routine is gone." })
				yield* recordChange("routine", r.bot, change === "Create" ? "Added a webhook" : change === "Rotate" ? "Made a new webhook key" : "Removed a webhook", r.name)
				if (change === "Remove") {
					yield* patchRoutine(routine, (x) => ({ ...x, webhook: undefined }))
					return null
				}
				if (change === "Rotate" && r.webhook === undefined) return yield* new BotRefused({ reason: "This routine has no webhook." })
				// a real backend keeps only a hash of the key, so it can check a call but never show the key again
				const key = Redacted.make(`whk_${crypto.randomUUID().replaceAll("-", "")}`)
				const url = r.webhook?.url ?? `https://hooks.northfield.example/r/${nextId("h")}${routine.replace(/[^a-z0-9]/giu, "").slice(0, 6)}`
				const madeAt = yield* now
				yield* patchRoutine(routine, (x) => ({ ...x, webhook: { url, madeAt } }))
				return { url, key }
			})),
			runRoutine: (routine) => roundTrip(startRun(routine)),
			changeAppEvent: (routine, change) => roundTrip(Effect.gen(function* () {
				yield* guard(yield* routineBot(routine))
				const r = yield* findRoutine(routine)
				if (r === undefined) return yield* new BotRefused({ reason: "This routine is gone." })
				if (change._tag !== "Rotate" || r.appEvent !== undefined) {
					yield* recordChange("routine", r.bot, change._tag === "Listen" ? `Ran it on ${eventAppName(change.app)} events` : change._tag === "Rotate" ? "Made a new signing secret" : "Stopped app events", r.name)
				}
				if (change._tag === "Stop") {
					appSecrets.delete(routine)
					yield* patchRoutine(routine, (x) => ({ ...x, appEvent: undefined }))
					return null
				}
				if (change._tag === "Rotate" && r.appEvent === undefined) return yield* new BotRefused({ reason: "No app runs this routine yet." })
				const app = change._tag === "Listen" ? change.app : r.appEvent!.app
				const secret = `whsec_${crypto.randomUUID().replaceAll("-", "")}`
				appSecrets.set(routine, secret)
				const url = r.appEvent?.url ?? `https://hooks.northfield.example/e/${nextId("e")}${routine.replace(/[^a-z0-9]/giu, "").slice(0, 6)}`
				const madeAt = yield* now
				yield* patchRoutine(routine, (x) => ({ ...x, appEvent: { app, url, madeAt } }))
				return { url, key: Redacted.make(secret) }
			})),
			receiveAppEvent: ({ routine, app, secret, summary }) => roundTrip(Effect.gen(function* () {
				const r = yield* findRoutine(routine)
				// a real server checks the signature on the body with the secret; the sample compares the secret
				if (r?.appEvent === undefined || r.appEvent.app !== app || appSecrets.get(routine) !== secret) return yield* new BotRefused({ reason: "The event wasn't signed with this routine's secret." })
				if (!r.active) return yield* new BotRefused({ reason: `${r.name} is off, so the event was ignored.` })
				const at = yield* now
				yield* patchRoutine(routine, (x) => (x.appEvent === undefined ? x : { ...x, appEvent: { ...x.appEvent, lastEventAt: at } }))
				yield* startRun(routine, `${eventAppName(app)}: ${summary}`)
			})),
			deleteRoutine: (routine) => roundTrip(Effect.gen(function* () {
				yield* guard(yield* routineBot(routine))
				const gone = yield* routineLabel(routine)
				if (gone !== undefined) yield* recordChange("routine", gone.bot, "Deleted a routine", gone.name)
				yield* update((s) => ({ ...s, routines: s.routines.filter((r) => r.id !== routine) }))
			})),
			memory: (bot) => sampleRead(Effect.map(read, (s) => s.memory[bot] ?? [])),
			changeChannels: (bot, change) => roundTrip(Effect.gen(function* () {
				const found = yield* Effect.mapError(find(bot), () => new BotRefused({ reason: "This bot is gone." }))
				yield* guard(bot)
				const inChat = found.connections.includes("chat")
				const named = change._tag === "Join" || change._tag === "AnswerAll" ? workspace.channels.find((c) => c.name === change.channel) : undefined
				if ((change._tag === "Join" || change._tag === "AnswerAll") && named === undefined) return yield* new BotRefused({ reason: `#${change.channel} is gone from ${workspace.name}.` })
				if (change._tag !== "Connect" && !inChat) return yield* new BotRefused({ reason: `Add ${found.name} to ${workspace.name} first.` })
				// leaving is always allowed; bringing a bot in, or into more, waits for the policy
				const off = teamChatRefusal((yield* read).policy ?? defaultPolicy)
				if (off !== null && change._tag !== "Disconnect" && !(change._tag === "Join" && !change.on) && !(change._tag === "AnswerAll" && !change.on)) return yield* new BotRefused({ reason: off })
				if (change._tag === "Join" && change.on && named?.private === true) return yield* new BotRefused({ reason: `#${change.channel} is private. Invite ${found.name} from inside it.` })
				const channels = (b: Bot) => b.where.filter((w) => w.startsWith("#"))
				yield* patchBot(bot, (b): Bot => {
					switch (change._tag) {
						case "Connect": return { ...b, connections: [...b.connections, "chat"] }
						case "Disconnect": return { ...b, connections: b.connections.filter((c) => c !== "chat"), where: b.where.filter((w) => !w.startsWith("#")), answersAll: [] }
						case "Join": {
							const tag = `#${change.channel}`
							const rest = b.where.filter((w) => w !== tag)
							return change.on
								? { ...b, where: [...rest.filter((w) => !w.startsWith("#")), ...[...channels(b).filter((w) => w !== tag), tag].sort()] }
								: { ...b, where: rest, answersAll: (b.answersAll ?? []).filter((c) => c !== change.channel) }
						}
						case "AnswerAll": {
							const rest = (b.answersAll ?? []).filter((c) => c !== change.channel)
							return { ...b, answersAll: change.on ? [...rest, change.channel] : rest }
						}
					}
				})
			})),
			changeMemory: (bot, change) => roundTrip(Effect.gen(function* () {
				yield* guard(bot)
				if (change._tag === "Correct" && change.text.trim() === "") return yield* new BotRefused({ reason: "A memory can't be empty. Forget it instead." })
				if (change._tag === "Import") {
					const known = new Set((yield* read).memory[bot]?.map((e) => e.text.toLowerCase()) ?? [])
					const fresh = change.notes.filter((n) => !known.has(n.text.toLowerCase()))
					if (fresh.length === 0) return yield* new BotRefused({ reason: `Nothing new in ${change.from}: it's all remembered already.` })
					const savedAt = yield* now
					const added = fresh.map((n): MemoryEntry => ({
						id: nextId("mem-"), text: n.text, state: "proposed", savedAt, source: { label: `Imported from ${change.from}` },
						...(n.group === undefined ? {} : { group: n.group }),
					}))
					yield* update((s) => ({ ...s, memory: { ...s.memory, [bot]: [...added, ...(s.memory[bot] ?? [])] } }))
					return yield* recordChange("memory", bot, `Imported ${fresh.length === 1 ? "a memory" : `${fresh.length} memories`}`, change.from)
				}
				const entry = change._tag === "Reset" ? undefined : ((yield* read).memory[bot] ?? []).find((e) => e.id === change.entry)
				yield* update((s) => {
					const all = s.memory[bot] ?? []
					const next = change._tag === "Reset" ? []
						: change._tag === "Forget" ? all.filter((e) => e.id !== change.entry)
						: all.map((e) => (e.id !== change.entry ? e : change._tag === "Approve" ? { ...e, state: "remembered" as const } : { ...e, text: change.text.trim() }))
					return { ...s, memory: { ...s.memory, [bot]: next } }
				})
				// the note's words stay out of the log, as a chat's do
				yield* recordChange("memory", bot, change._tag === "Reset" ? "Reset its memory" : change._tag === "Forget" ? "Removed a memory note" : change._tag === "Approve" ? "Kept a memory note" : "Corrected a memory note", entry === undefined ? undefined : entry.group ?? "a note")
			})),
			skills: (bot) => sampleRead(Effect.map(read, (s) => s.skills[bot] ?? [])),
			changeSkill: (bot, change) => roundTrip(Effect.gen(function* () {
				yield* guard(bot)
				const skill = ((yield* read).skills[bot] ?? []).find((k) => k.id === change.skill)
				if (skill !== undefined) yield* recordChange("skill", bot, change._tag === "Delete" ? "Deleted a skill" : change._tag === "Accept" ? "Kept a skill it wrote" : change.on ? "Turned on a skill" : "Turned off a skill", skill.name)
				yield* update((s) => {
					const all = s.skills[bot] ?? []
					const next = change._tag === "Delete" ? all.filter((k) => k.id !== change.skill)
						: all.map((k) => (k.id !== change.skill ? k : change._tag === "Accept" ? { ...k, draft: false, enabled: true } : { ...k, enabled: change.on }))
					return { ...s, skills: { ...s.skills, [bot]: next } }
				})
			})),
			team: (bot) => sampleRead(Effect.map(read, (s) => teamOf(s, bot))),
			changeTeam: (bot, change) => roundTrip(Effect.gen(function* () {
				const s = yield* read
				const team = teamOf(s, bot)
				const owners = team.seats.filter((x) => x.role === "owner")
				const mine = team.seats.find((x) => x.id === me.id)?.role
				const next = ((): BotTeam | string => {
					if (change._tag === "Policy") return mine === "owner" ? { ...team, policy: change.policy } : `Only ${ownerName(team)} can change this.`
					if (mine !== "owner" && mine !== "manager") return "Only an owner or manager can change who has a seat."
					switch (change._tag) {
						case "Share": return change.on ? shareRefusal(policyFor(s)) ?? { ...team, shared: true } : { ...team, shared: false }
						case "Invite": {
							const email = change.email.trim().toLowerCase()
							if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/u.test(email)) return "That isn't an email address."
							if (team.seats.some((x) => x.email === email) || team.invited.some((x) => x.email === email)) return `${email} already has a seat.`
							return { ...team, invited: [...team.invited, { id: nextId("inv-"), email, role: change.role }] }
						}
						case "Role":
							if (owners.length === 1 && owners[0]!.id === change.person && change.role !== "owner") return "A bot needs an owner. Make someone else owner first."
							return { ...team, seats: team.seats.map((x) => (x.id === change.person ? { ...x, role: change.role } : x)) }
						case "Remove":
							if (owners.length === 1 && owners[0]!.id === change.person) return "A bot needs an owner. Make someone else owner first."
							return { ...team, seats: team.seats.filter((x) => x.id !== change.person) }
						case "Revoke": return { ...team, invited: team.invited.filter((x) => x.id !== change.invitation) }
					}
				})()
				if (typeof next === "string") return yield* new BotRefused({ reason: next })
				yield* update((s) => ({ ...s, teams: { ...s.teams, [bot]: next } }))
			})),
			secrets: (bot) => sampleRead(Effect.map(read, (s) => s.secrets[bot] ?? [])),
			changeSecret: (bot, change) => roundTrip(Effect.gen(function* () {
				// signing a login in is using the bot, not changing it
				if (change._tag !== "SignIn") yield* guard(bot)
				const all = (yield* read).secrets[bot] ?? []
				const save = (next: ReadonlyArray<BotSecret>) => update((s) => ({ ...s, secrets: { ...s.secrets, [bot]: next } }))
				if (change._tag === "Add") {
					// the sample keeps no value: a real vault stores Redacted.value(change.value) and never returns it
					const name = change.name.trim().toUpperCase()
					const host = change.host.trim().toLowerCase().replace(/^https?:\/\//u, "").split("/")[0] ?? ""
					if (!/^[A-Z][A-Z0-9_]*$/u.test(name)) return yield* new BotRefused({ reason: "Name it in capitals and underscores, like PORTLINE_API_KEY." })
					if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/u.test(host)) return yield* new BotRefused({ reason: "Which site is it for? Give its address, like api.portline.example." })
					if (all.some((x) => x.name === name)) return yield* new BotRefused({ reason: `${name} already exists. Replace its value instead.` })
					if (Redacted.value(change.value).length === 0) return yield* new BotRefused({ reason: "The value is empty." })
					const at = yield* now
					return yield* save([...all, {
						id: nextId("s-"), name, host, kind: change.kind, savedAt: at, savedBy: me.name,
						...(change.kind === "login" ? { username: change.username?.trim() ?? "", stage: "stored" as const } : {}),
					}])
				}
				const found = all.find((x) => x.id === change.secret)
				if (found === undefined) return yield* new BotRefused({ reason: "That secret is gone." })
				switch (change._tag) {
					case "Remove": return yield* save(all.filter((x) => x.id !== found.id))
					case "Replace": {
						const at = yield* now
						return yield* save(all.map((x) => (x.id !== found.id ? x : { ...x, savedAt: at, savedBy: me.name, note: undefined, ...(x.kind === "login" ? { stage: "stored" as const } : {}) })))
					}
					case "SignIn": {
						if (found.kind !== "login") return yield* new BotRefused({ reason: "Only a login signs in." })
						if (found.stage === "rejected") return yield* new BotRefused({ reason: `${found.host} turned this password away. Replace it first.` })
						// Halden sends a code to a phone: the bot asks for you; other sites take the password
						const stage = found.host === "halden.example" ? "needsPerson" as const : "signedIn" as const
						return yield* save(all.map((x) => (x.id !== found.id ? x : {
							...x, stage, note: stage === "needsPerson" ? "Halden sent a code to your phone. Take over the bot's screen to enter it." : undefined,
						})))
					}
				}
			})),
			teamBots: sampleRead(Effect.map(read, (s) => s.shelf)),
			addTeamBot: (bot) => roundTrip(Effect.gen(function* () {
				const found = (yield* read).shelf.find((b) => b.id === bot)
				if (found === undefined) return yield* new BotRefused({ reason: "That bot isn't shared anymore." })
				const at = yield* now
				// you join its team with a seat to talk to it; its owner keeps the say over changes
				const owner = found.owner ?? "A coworker"
				const ownerId = owner.normalize("NFD").replace(/\p{M}/gu, "").split(" ")[0]!.toLowerCase()
				const ownerSeat = { id: ownerId, name: owner, email: `${ownerId}@northfield.example`, role: "owner" as const }
				yield* update((x) => ({
					...x,
					teams: { ...x.teams, [bot]: { shared: true, seats: [ownerSeat, { id: me.id, name: me.name, email: "bea@northfield.example", role: "collaborator" }], invited: [] } },
					shelf: x.shelf.filter((b) => b.id !== bot),
					bots: [...x.bots, { ...found, at, unread: true }],
					sessions: {
						...x.sessions,
						[bot]: {
							bot, running: false, screen: { state: "idle", control: "agent", page: { title: "New tab", lines: [] } },
							entries: [{ _tag: "Reply", id: nextId("reply-"), from: bot, at, status: "done", text: `Hi, I'm ${found.name}. ${found.owner ?? "A coworker"} shared me with the team. ${found.instructions} Only you see this conversation.` }],
						},
					},
				}))
			})),
			accounts: (bot) => sampleRead(Effect.map(read, (s) => accountsOf(s, bot))),
			shareAccount: (bot, app, shared) => roundTrip(Effect.gen(function* () {
				const s = yield* read
				const found = s.bots.find((b) => b.id === bot)
				if (found === undefined) return yield* new BotRefused({ reason: "This bot is gone." })
				const account = accountsOf(s, bot).find((a) => a.app === app)
				if (account === undefined) return yield* new BotRefused({ reason: `${found.name} doesn't use that app anymore.` })
				yield* guard(bot)
				const refused = shared ? loginRefusal(policyFor(s)) : null
				if (refused !== null) return yield* new BotRefused({ reason: refused })
				if ((account.sharedBy !== null) === shared) return
				const { [app]: _, ...rest } = s.sharing[bot] ?? {}
				yield* update((x) => ({ ...x, sharing: { ...x.sharing, [bot]: shared ? { ...rest, [app]: me.name } : rest } }))
			})),
			pages: sampleRead(Effect.map(read, (s) => [...s.pages].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)))),
			changePage: (page, change) => roundTrip(Effect.gen(function* () {
				const found = (yield* read).pages.find((p) => p.id === page)
				if (found === undefined) return yield* new BotRefused({ reason: "That page is gone." })
				yield* update((s) => ({
					...s,
					pages: change === "Remove" ? s.pages.filter((p) => p.id !== page)
						// a new link is a new address, so turning one back on never revives the old one
						: s.pages.map((p) => (p.id !== page ? p : { ...p, url: change === "Share" ? `https://pages.northfield.example/p/${nextId("k")}` : null })),
				}))
			})),
		})
	}))
}

/** The apps a bot signs in to, with whether each is shared; team chat is the workspace, not an account. */
/** Auto Review as this person sees it: the team's rules locked unless they're an admin. */
const policyFor = (s: State): PolicyView => ({ policy: s.policy ?? defaultPolicy, admin: managesPeople(s.admin) })

const reviewFor = (s: State): AutoReview => {
	const admin = managesPeople(s.admin)
	return { ...s.review, admin, team: s.review.team.map((r) => ({ ...r, locked: !admin })) }
}

const accountsOf = (s: State, bot: string): ReadonlyArray<AppAccount> =>
	(s.bots.find((b) => b.id === bot)?.connections ?? []).flatMap((id) => {
		const c = connections.find((x) => x.id === id)
		return c === undefined || c.id === "chat" ? [] : [{ app: c.id, name: c.name, account: c.account, sharedBy: s.sharing[bot]?.[c.id] ?? null }]
	})

/** A bot's team; one nobody shared has only its maker, as owner. */
const teamOf = (s: State, bot: string): BotTeam =>
	s.teams[bot] ?? { shared: false, seats: [{ id: me.id, name: me.name, email: "bea@northfield.example", role: "owner" }], invited: [] }

const ownerName = (team: BotTeam) => team.seats.find((x) => x.role === "owner")?.name ?? "its owner"

/** Why you can't change the bot, or undefined when you can: its team's policy against your seat. */
const lockOf = (s: State, bot: string): string | undefined => {
	const team = teamOf(s, bot)
	const policy: ChangePolicy = team.policy ?? "managers"
	const name = s.bots.find((b) => b.id === bot)?.name ?? "this bot"
	return lockedReason({ policy, standing: standingOf(team.seats.find((x) => x.id === me.id)?.role), owner: ownerName(team), name })
}

const withLock = (s: State, b: Bot): Bot => {
	const locked = lockOf(s, b.id)
	return locked === undefined ? b : { ...b, locked }
}

/** "every day at 7:00 AM": a schedule inside a sentence. */
export const routineWords = (schedule: Schedule) => {
	const time = formatTime(`2000-01-01T${schedule.time}:00Z`, { locale: "en-US" }, { hour: "numeric", minute: "2-digit", timeZone: "UTC" })
	const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]
	switch (schedule.repeat) {
		case "daily": return `every day at ${time}`
		case "weekdays": return `every weekday at ${time}`
		case "weekly": return `every ${days[schedule.day ?? 1]} at ${time}`
		case "monthly": return `on day ${schedule.day ?? 1} of each month at ${time}`
		case "once": return `once, at ${time}`
	}
}

/** The implementation the app runs. Swap in your backend's Layer here. */
export const BotsLive = Bots.sample
