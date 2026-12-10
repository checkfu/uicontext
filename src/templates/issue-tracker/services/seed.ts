import { defaultReleaseStages, type Releases } from "../../../domain/Release.ts"
import type { Favorite } from "../../../domain/Favorites.ts"
import type { Actor } from "../../../domain/Actor.ts"
import { defaultAppearance, defaultPersonal } from "../../../domain/Appearance.ts"
import type { RecordLink } from "../../../RecordLinks.core.ts"
import { defaultView, type Item, type SavedView, type Value } from "../../../domain/Record.ts"
import type { ActivityEntry } from "../../../domain/Activity.ts"
import { type Block, fromMarkdown } from "../../../Blocks.ts"
import type { CommentThread } from "../../../domain/Comment.ts"
import type { SampleTime } from "../../shared/sample.ts"
import type { Customers } from "../domain/Customers.ts"
import type { DocumentDetail } from "../domain/Documents.ts"
import type { Notification } from "../domain/Inbox.ts"
import type { AiChange, AiLog } from "../domain/AiActivity.ts"
import { type IssuePullRequest, members, quietFields, slaValues, statusOptions } from "../domain/Issue.ts"
import { defaultNotify, type WorkspaceSettings } from "../domain/Settings.ts"
import { defaultSlaRules, slaRulesOf } from "../domain/Team.ts"
import { addDays, type Cycle, type Initiative, type Project, people, teams } from "../domain/Workspace.ts"

// The sample workspace the in-memory service starts from: a product team of eight in three teams
// (Web, Platform, Mobile), about 120 issues, the current and next cycle, and three projects. Dates
// are written as of `sampleNow` (Monday 30 November 2026) and moved to when the service starts, so
// the demo always reads fresh. Delete this file once your backend serves real issues.

type Row = readonly [title: string, project: "" | "checkout" | "offline" | "api", labels: string]

const web: ReadonlyArray<Row> = [
	["Card form loses focus after a validation error", "checkout", "bug"],
	["Show saved cards first in the payment step", "checkout", "feature"],
	["Collapse the order summary on small screens", "checkout", "design,improvement"],
	["Address autocomplete picks the wrong unit number", "checkout", "bug,customer"],
	["Inline errors for expired cards", "checkout", "improvement"],
	["Move promo codes below the total", "checkout", "design"],
	["Track drop-off per checkout step", "checkout", "feature"],
	["Pay button stays disabled after a retry", "checkout", "bug"],
	["Tax line rounds to the wrong cent in euros", "checkout", "bug,customer"],
	["Wallet buttons for one-tap checkout", "checkout", "feature"],
	["Receipt page links to the old order history", "checkout", "bug"],
	["Lazy-load the help widget", "", "performance"],
	["Settings page jumps when a toast appears", "", "bug"],
	["Keyboard shortcut sheet for the dashboard", "", "feature"],
	["Dark mode contrast on secondary buttons", "", "design,improvement"],
	["Remember the last workspace on sign-in", "", "improvement"],
	["Empty state for teams with no projects", "", "design"],
	["Date picker opens off screen near the bottom", "", "bug"],
	["Bundle size budget in CI", "", "performance"],
	["Replace the legacy tooltip component", "", "improvement"],
	["Invite dialog accepts a pasted list of emails", "", "feature,customer"],
	["Search results flash before they settle", "", "bug,performance"],
	["Breadcrumbs truncate the current page first", "", "bug"],
	["Audit focus rings across forms", "", "improvement"],
	["Copy link button on every record", "", "feature"],
	["Drag to reorder favorites", "", "feature"],
	["Avatars blur on high-density screens", "", "bug,design"],
	["Prefetch the next page of results", "", "performance"],
	["Session timeout warning", "", "security"],
	["Mark notifications read on open", "", "improvement"],
	["Table headers stick under the app bar", "", "bug"],
	["Resizable sidebar keeps its width", "", "improvement"],
	["Onboarding checklist for new workspaces", "", "feature"],
	["Error page explains what to do next", "", "design"],
	["Localize currency in exports", "", "customer"],
	["Undo for archived records", "", "feature"],
	["Print styles for invoices", "", "improvement"],
]

const plat: ReadonlyArray<Row> = [
	["Scoped API keys with read and write access", "api", "feature,security"],
	["Rotate API keys without downtime", "api", "security"],
	["Webhook signatures with a shared secret", "api", "security,feature"],
	["Retry webhooks with exponential backoff", "api", "feature"],
	["Cursor pagination for list endpoints", "api", "improvement"],
	["Rate-limit headers on every response", "api", "improvement"],
	["OpenAPI document generated from routes", "api", "docs"],
	["Idempotency keys for payment requests", "api", "feature,security"],
	["Webhook delivery log in the dashboard", "api", "feature"],
	["Versioned API base path", "api", "improvement"],
	["Reference docs for every endpoint", "api", "docs"],
	["Error responses carry a stable code", "api", "improvement"],
	["Sync endpoint for offline clients", "offline", "feature"],
	["Conflict resolution for concurrent edits", "offline", "feature"],
	["Slow query on the activity feed", "", "performance,bug"],
	["Move scheduled jobs to the shared queue", "", "improvement"],
	["Database connection pool exhaustion under load", "", "bug,performance"],
	["Encrypt backups at rest", "", "security"],
	["Read replicas for reporting queries", "", "performance"],
	["Alert when the job queue backs up", "", "improvement"],
	["Audit log export", "", "security,customer"],
	["Remove the deprecated v0 endpoints", "", "improvement"],
	["Cache avatars between sessions", "", "performance"],
	["Single sign-on with SAML", "", "feature,security,customer"],
	["Upgrade the runtime to the current LTS", "", "improvement"],
	["Email delivery fails for plus addresses", "", "bug,customer"],
	["Health check endpoint for the load balancer", "", "improvement"],
	["Trace ids in every log line", "", "improvement"],
	["Data retention settings per workspace", "", "feature,customer"],
	["Search index rebuild takes the app down", "", "bug"],
	["Staging data refresh every night", "", "improvement"],
	["Feature flags service", "", "feature"],
	["CSV import times out over 10,000 rows", "", "bug,performance"],
	["Permissions check on archived workspaces", "", "security,bug"],
	["Postmortem template", "", "docs"],
	["Usage metering for billing", "", "feature"],
	["Speed up the test suite", "", "performance"],
]

const mob: ReadonlyArray<Row> = [
	["Queue edits made offline", "offline", "feature"],
	["Show what's waiting to sync", "offline", "feature,design"],
	["Resolve conflicts with a side-by-side view", "offline", "feature,design"],
	["Cache the last 30 days of records", "offline", "feature,performance"],
	["Offline banner when the connection drops", "offline", "design"],
	["Retry failed uploads when back online", "offline", "feature"],
	["Background sync on Android", "offline", "feature"],
	["Sync stalls after the app is backgrounded", "offline", "bug"],
	["Storage limit warning for offline data", "offline", "improvement"],
	["Native card scanner in checkout", "checkout", "feature"],
	["Wallet pay sheets", "checkout", "feature"],
	["Checkout keyboard covers the pay button", "checkout", "bug"],
	["One-page checkout on tablets", "checkout", "design"],
	["Push notification for mentions", "", "feature"],
	["Crash when opening a deleted record", "", "bug"],
	["Pull to refresh on every list", "", "improvement"],
	["Biometric unlock", "", "feature,security"],
	["Dynamic type support", "", "improvement,design"],
	["App start under two seconds", "", "performance"],
	["Deep links open the right workspace", "", "bug"],
	["Share sheet extension", "", "feature"],
	["Haptics on swipe actions", "", "design"],
	["Image uploads rotate on some Android phones", "", "bug,customer"],
	["Widget for today's tasks", "", "feature"],
	["Reduce APK size", "", "performance"],
	["Tablet split view", "", "design,feature"],
	["Dark mode follows the system", "", "improvement"],
	["Swipe to archive", "", "feature"],
	["Login loops after a password reset", "", "bug,security"],
	["Accessibility labels on icon buttons", "", "improvement"],
	["Release notes in the app", "", "feature"],
	["Crash reports include the screen name", "", "improvement"],
	["Calendar view on phones", "", "feature"],
	["Long titles overflow list rows", "", "bug,design"],
	["Background refresh drains battery", "", "bug,performance"],
	["In-app feedback form", "", "customer,feature"],
	["Remember scroll position in lists", "", "improvement"],
]

// incoming requests, waiting in triage: title, team, where it came from, and when
const incoming: ReadonlyArray<readonly [string, string, string, string]> = [
	["Notifications don't arrive on Android 15", "mob", "Support inbox", "2026-11-30T13:39:00.000Z"],
	["Export button does nothing in Safari", "web", "Support inbox", "2026-11-30T13:12:00.000Z"],
	["TypeError: cannot read 'total' of undefined in checkout", "web", "Error tracker", "2026-11-30T10:45:00.000Z"],
	["Webhook retries flood our endpoint", "plat", "Ada Okoye", "2026-11-30T09:20:00.000Z"],
	["Can't open settings after switching workspaces", "web", "Leo Martins", "2026-11-29T16:05:00.000Z"],
	["Upload fails for files over 25 MB", "plat", "Support inbox", "2026-11-29T11:30:00.000Z"],
	["Images look blurry on the tablet app", "mob", "Sam Rivera", "2026-11-28T15:00:00.000Z"],
	["Timeout: GET /v1/records took 31s", "plat", "Error tracker", "2026-11-28T08:10:00.000Z"],
	["Checkout total doesn't update after removing an item", "web", "Support inbox", "2026-11-27T14:40:00.000Z"],
]

// a small deterministic spread, so the sample reads the same on every load
const pick = <A>(seed: number, choices: ReadonlyArray<A>): A => choices[((seed * 2654435761) >>> 0) % choices.length]!

const teamMembers: Record<string, ReadonlyArray<string>> = {
	web: ["kwame", "priya", "leo", "sam"],
	plat: ["elliot", "noor", "ada"],
	mob: ["jonas", "sam", "priya"],
}
const milestoneOf: Record<string, ReadonlyArray<string>> = {
	checkout: ["checkout-design", "checkout-beta", "checkout-launch"],
	offline: ["offline-sync", "offline-conflicts", "offline-beta"],
	api: ["api-auth", "api-webhooks", "api-docs"],
}

// the cycles the sample plans around: two weeks each, Monday to Sunday
const C24 = { start: "2026-11-23", end: "2026-12-06" }
const C25 = { start: "2026-12-07", end: "2026-12-20" }

const statusMix = ["done", "done", "done", "started", "review", "todo", "todo", "backlog", "backlog", "started", "done", "todo", "canceled", "backlog", "done", "started"] as const

// open work's SLA clocks start a whole number of hours before noon on the sample's today: under 30
// distinct times across 10,000 issues, each worked out once
const slaNoon = Date.parse("2026-11-30T12:00:00.000Z")
const slaStarts = new Map<number, string>()
const hoursBefore = (hours: number) => {
	const known = slaStarts.get(hours)
	if (known !== undefined) return known
	const at = new Date(slaNoon - hours * 3_600_000).toISOString()
	slaStarts.set(hours, at)
	return at
}

const build = (team: string, key: string, rows: ReadonlyArray<Row>, time: SampleTime): ReadonlyArray<Item> =>
	rows.map(([title, project, labels], index) => {
		const n = rows.length - index + 10
		const seed = n * 7 + key.charCodeAt(0)
		const status = statusMix[(index + key.length) % statusMix.length]!
		// open work is planned into this cycle or the next; done work finished in this one or before
		const cycle = status === "backlog" || status === "canceled" ? null
			: status === "todo" ? (seed % 3 === 0 ? "c25" : "c24")
			: status === "done" && seed % 4 === 0 ? null : "c24"
		const created = addDays("2026-11-30", -(index * 2 + 3 + (seed % 5)))
		// work in this cycle started in its first days and finished a day or few later, before today
		const startDay = status === "started" || status === "review" || status === "done"
			? (cycle === "c24" ? addDays(C24.start, seed % 4) : addDays(C24.start, -(6 + (seed % 9))))
			: null
		const doneDay = status !== "done" || startDay === null ? null : addDays(startDay, 1 + (seed % 3))
		const estimate = status === "backlog" && seed % 2 === 0 ? null : pick(seed, ["1", "2", "3", "3", "5", "2", "8", "1"])
		const due = project !== "" && status !== "done" && seed % 3 !== 1 ? addDays("2026-11-30", (seed % 24) - 4) : null
		const values: Record<string, Value> = {
			status,
			priority: pick(seed + 3, ["urgent", "high", "high", "medium", "medium", "medium", "low", null, null]),
			assignee: status === "backlog" && seed % 3 === 0 ? null : pick(seed + 1, teamMembers[team]!),
			estimate,
			labels: labels.split(","),
			cycle,
			project: project === "" ? null : project,
			milestone: project === "" ? null : pick(seed + 2, milestoneOf[project]!),
			team,
			due: due === null ? null : time.day(due),
			start: startDay === null ? null : time.day(startDay),
			created: time.day(created),
			creator: pick(seed + 5, ["kwame", "elliot", "noor", "sam", "priya", "jonas", "ada", "leo"]),
			subscribers: [],
			startedAt: startDay === null ? null : time.instant(`${startDay}T10:00:00.000Z`),
			completedAt: doneDay === null ? null : time.instant(`${doneDay}T16:00:00.000Z`),
			// a few issues joined the cycle after it started: the scope line steps up
			added: cycle === "c24" && seed % 7 === 0 ? time.day(addDays(C24.start, 3 + (seed % 4))) : cycle === null ? null : time.day(cycle === "c24" ? C24.start : C25.start),
			parent: null,
			blocks: [],
			blockedBy: [],
			duplicateOf: null,
			related: [],
		}
		const id = `${key}-${n}`
		// urgent and high work runs an SLA: open work started it in the last day or few, so the
		// clocks stand at every stage; done work started it when it was created
		const slaStart = status === "backlog" || status === "canceled" ? null
			: status === "done" ? time.instant(`${created}T09:00:00.000Z`)
			: time.instant(hoursBefore(values["priority"] === "urgent" ? seed % 30 : (seed % 5) * 24))
		return { id, prefix: id, title, values: slaStart === null ? values : { ...values, ...slaValues(id, values["priority"] ?? null, slaStart, slaRulesOf(defaultSlaRules, values["team"])) } }
	})

/** Sub-issues and relations, laid over the generated issues by key. */
const links: ReadonlyArray<readonly [string, Partial<Record<"parent" | "blocks" | "related", string | ReadonlyArray<string>>>]> = [
	["WEB-46", { blocks: ["WEB-45"] }],
	["WEB-45", { parent: "WEB-47" }],
	["WEB-44", { parent: "WEB-47" }],
	["WEB-43", { parent: "WEB-47", related: ["MOB-38"] }],
	["PLT-47", { blocks: ["PLT-46", "PLT-45"] }],
	["PLT-44", { parent: "PLT-45" }],
	["PLT-43", { parent: "PLT-45" }],
	["MOB-47", { parent: "MOB-46" }],
	["MOB-45", { parent: "MOB-46" }],
	["MOB-40", { blocks: ["MOB-47"] }],
	["PLT-35", { blocks: ["MOB-47"] }],
]

export const seedIssues = (time: SampleTime): ReadonlyArray<Item> => {
	const all = [...build("web", "WEB", web, time), ...build("plat", "PLT", plat, time), ...build("mob", "MOB", mob, time)]
	const byId = new Map(all.map((i) => [i.id, { ...i, values: { ...i.values } }]))
	for (const [id, link] of links) {
		const issue = byId.get(id)
		if (issue === undefined) continue
		if (typeof link.parent === "string") issue.values["parent"] = link.parent
		for (const target of (link.blocks ?? []) as ReadonlyArray<string>) {
			const other = byId.get(target)
			if (other === undefined) continue
			issue.values["blocks"] = [...(issue.values["blocks"] as ReadonlyArray<string>), target]
			other.values["blockedBy"] = [...(other.values["blockedBy"] as ReadonlyArray<string>), id]
		}
		for (const target of (link.related ?? []) as ReadonlyArray<string>) {
			const other = byId.get(target)
			if (other === undefined) continue
			issue.values["related"] = [...(issue.values["related"] as ReadonlyArray<string>), target]
			other.values["related"] = [...(other.values["related"] as ReadonlyArray<string>), id]
		}
	}
	// "My issues" reads well: Kwame follows a few she didn't create
	for (const id of ["WEB-40", "PLT-47", "MOB-40"]) {
		const issue = byId.get(id)
		if (issue !== undefined) issue.values["subscribers"] = ["kwame"]
	}
	const triage = incoming.map(([title, team, source, at], index): Item => {
		const key = team === "web" ? "WEB" : team === "plat" ? "PLT" : "MOB"
		const id = `${key}-${60 + index}`
		return {
			id, prefix: id, title,
			values: {
				status: "triage", priority: null, assignee: null, estimate: null, labels: source === "Error tracker" ? ["bug"] : [], cycle: null, project: null, milestone: null,
				team, due: null, start: null, created: time.instant(at), creator: null, source, subscribers: [], startedAt: null, completedAt: null, added: null,
				parent: null, blocks: [], blockedBy: [], duplicateOf: null, related: [],
			},
		}
	})
	return [...triage, ...byId.values()]
}

/** The next free number per team's key. */
export const seedCounters: Readonly<Record<string, number>> = { WEB: 69, PLT: 69, MOB: 69 }

export const seedCycles = (time: SampleTime): ReadonlyArray<Cycle> => [
	{ id: "c24", number: 24, start: time.day(C24.start), end: time.day(C24.end), capacity: 180 },
	{ id: "c25", number: 25, start: time.day(C25.start), end: time.day(C25.end), capacity: 180 },
]

export const seedProjects = (time: SampleTime): ReadonlyArray<Project> => [
	{
		id: "checkout", name: "Checkout redesign", color: "#6366f1", status: "started", labels: ["pl-revenue", "pl-customer"],
		summary: "A faster, calmer checkout on web and phones: saved cards first, one page, fewer surprises at the total.",
		lead: "priya", members: ["priya", "kwame", "leo", "sam", "jonas"], teams: ["web", "mob"],
		start: time.day("2026-10-19"), target: time.day("2027-01-29"),
		milestones: [
			{ id: "checkout-design", name: "Design review", target: time.day("2026-11-13") },
			{ id: "checkout-beta", name: "Beta", target: time.day("2026-12-18") },
			{ id: "checkout-launch", name: "Launch", target: time.day("2027-01-29") },
		],
		updates: [
			{ id: "u-checkout-1", health: "onTrack", author: "priya", at: time.instant("2026-11-16T15:00:00.000Z"),
				body: "Design review is done. The one-page layout tested well: people finished 18% faster. Engineering starts on saved cards this week." },
			{ id: "u-checkout-2", health: "atRisk", author: "priya", at: time.instant("2026-11-27T16:30:00.000Z"),
				body: "Tax rounding in euros is a launch blocker, and the wallet buttons need a review from the payments provider. Beta may slip a week unless both land in Cycle 24." },
		],
	},
	{
		id: "offline", name: "Offline mode", color: "#f97316", status: "started", labels: ["pl-customer"],
		summary: "Keep working without a connection: edits queue on the phone and sync when it's back, with conflicts shown side by side.",
		lead: "jonas", members: ["jonas", "sam", "noor", "priya"], teams: ["mob", "plat"],
		start: time.day("2026-11-02"), target: time.day("2027-02-26"),
		milestones: [
			{ id: "offline-sync", name: "Sync engine", target: time.day("2026-12-11") },
			{ id: "offline-conflicts", name: "Conflict handling", target: time.day("2027-01-22") },
			{ id: "offline-beta", name: "Public beta", target: time.day("2027-02-26") },
		],
		updates: [
			{ id: "u-offline-1", health: "onTrack", author: "jonas", at: time.instant("2026-11-24T10:00:00.000Z"),
				body: "The edit queue works end to end on iOS. Android background sync is next; the platform team has the sync endpoint in review." },
		],
	},
	{
		id: "api", name: "Public API v2", color: "#0ea5e9", status: "started", statusId: "in-review", labels: ["pl-debt"],
		summary: "A stable, documented API with scoped keys, signed webhooks and cursor pagination, so partners can build on us.",
		lead: "elliot", members: ["elliot", "noor", "ada"], teams: ["plat"],
		start: time.day("2026-10-05"), target: time.day("2027-01-15"),
		milestones: [
			{ id: "api-auth", name: "Auth & keys", target: time.day("2026-11-20") },
			{ id: "api-webhooks", name: "Webhooks", target: time.day("2026-12-18") },
			{ id: "api-docs", name: "Reference docs", target: time.day("2027-01-15") },
		],
		updates: [
			{ id: "u-api-1", health: "onTrack", author: "elliot", at: time.instant("2026-11-23T09:30:00.000Z"),
				body: "Scoped keys shipped to three partners. Webhook signatures are done; retries with backoff are in progress." },
		],
	},
	{
		id: "onboarding", name: "Self-serve signup", color: "#22c55e", status: "planned", labels: ["pl-revenue"],
		summary: "A new team signs up, invites people and files a first issue without talking to us.",
		lead: "ada", members: ["ada", "kwame", "leo"], teams: ["web"], blockedBy: ["checkout"],
		start: time.day("2027-01-11"), target: time.day("2027-03-26"),
		milestones: [{ id: "onboarding-beta", name: "Invite flow", target: time.day("2027-02-19") }],
		updates: [],
	},
]

export const seedInitiatives = (time: SampleTime): ReadonlyArray<Initiative> => [
	{
		id: "growth", name: "Double paid teams", status: "active", owner: "kwame", target: time.day("2027-06-30"), projects: [],
		summary: "Twice as many paying teams by summer: easier to buy, easier to start.",
		updates: [
			{ id: "iu-growth-1", health: "atRisk", author: "kwame", at: time.instant("2026-11-26T16:00:00.000Z"),
				body: "Checkout is on track, but self-serve onboarding hasn't started. Ada is staffing it this week; if it slips past January we move the target.",
				reactions: [{ emoji: "👀", count: 2, mine: false, names: ["Priya Das", "Ada Okoye"] }] },
		],
	},
	{
		id: "anywhere", name: "Buy from anywhere", status: "active", owner: "priya", target: time.day("2027-02-26"), projects: ["checkout", "offline"], parent: "growth",
		summary: "Shoppers finish an order on any device, with or without a connection.",
		updates: [
			{ id: "iu-anywhere-1", health: "onTrack", author: "priya", at: time.instant("2026-11-12T17:00:00.000Z"),
				body: "Saved cards shipped to everyone. Conversion on phones is up 4 points.",
				reactions: [{ emoji: "🎉", count: 4, mine: true, names: ["Kwame Asare", "Noor Patel", "Sam Rivera", "Leo Martins"] }, { emoji: "👍", count: 2, mine: false, names: ["Elliot James", "Jonas Keller"] }] },
			{ id: "iu-anywhere-2", health: "atRisk", author: "priya", at: time.instant("2026-11-25T15:30:00.000Z"),
				body: "Offline mode needs a decision on conflicts before we can finish the queue. One-page checkout is in review.",
				reactions: [{ emoji: "👍", count: 1, mine: false, names: ["Jonas Keller"] }] },
		],
	},
	{
		id: "partners", name: "Open to partners", status: "active", owner: "elliot", target: time.day("2027-03-31"), projects: ["api"],
		summary: "Partners build on a stable API, with keys and webhooks they can trust.",
	},
	{
		id: "self-serve", name: "Self-serve onboarding", status: "planned", owner: "ada", target: time.day("2027-06-30"), projects: ["onboarding"], parent: "growth",
		summary: "A new team sets itself up in ten minutes, without a call.",
	},
]

const markdown: Readonly<Record<string, string>> = {
	"WEB-47": "The card form, the address and the review should fit on one page. Keep each step's errors next to its field.\n\n## Done when\n\n- [x] Card form keeps focus after an error\n- [ ] Order summary collapses on small screens\n- [ ] Promo codes sit below the total",
	"WEB-40": "Clicking Pay after a field error clears the error, but the button stays disabled until a reload.\n\n> Seen on Safari and Chrome. Every retry after the first.",
	"PLT-47": "Each key gets a scope (read, write) and an optional expiry. Requests with a read key that try to write get `403` with a code that says why.",
	"PLT-44": "Retry failed deliveries at 1, 5 and 30 minutes, then hourly for a day. Record every attempt in the delivery log.",
	"MOB-47": "Edits made offline go into a queue on the device and replay in order once the connection is back.\n\n## Open questions\n\n- What happens to an edit on a record someone deleted?\n- How long do we keep a queue before asking?",
	"WEB-61": "Customer reports the Export button does nothing in Safari 18. No error in the console. Works in Chrome.",
	"MOB-60": "Several customers on Android 15 say push notifications stopped after the last update. Notifications arrive on Android 14.",
}

/** Descriptions as blocks, with ids that stay the same between loads. */
export const seedDescriptions: Readonly<Record<string, ReadonlyArray<Block>>> = Object.fromEntries(Object.entries(markdown).map(([id, source]) => {
	let n = 0
	return [id, fromMarkdown(source, () => `${id.toLowerCase()}-b${n++}`)]
}))

const person = (id: string): Actor => members.find((m) => m.id === id)!
const ring = (value: string) => {
	const option = statusOptions.find((o) => o.value === value)!
	return { label: option.label, ...(option.glyph === undefined ? {} : { glyph: option.glyph }) }
}

export const seedThreads = (time: SampleTime): Readonly<Record<string, ReadonlyArray<CommentThread>>> => ({
	"WEB-40": [
		{ id: "t-web40-1", comments: [
			{ id: "c-web40-1", actor: person("leo"), at: time.instant("2026-11-29T16:20:00.000Z"), body: "The disabled state comes from the old submit handler. It never resets after the first try." },
			{ id: "c-web40-2", actor: person("kwame"), at: time.instant("2026-11-29T17:05:00.000Z"), body: "I'll move it onto the form's state. Should land with the card form fix.", mine: true },
		] },
		{ id: "t-web40-2", comments: [
			{ id: "c-web40-3", actor: person("priya"), at: time.instant("2026-11-30T12:58:00.000Z"), body: "@Kwame Asare this blocks the beta. Can we get it in this cycle?" },
		] },
	],
	"PLT-44": [
		{ id: "t-plt44-1", comments: [
			{ id: "c-plt44-1", actor: person("noor"), at: time.instant("2026-11-30T09:40:00.000Z"), body: "Two partners send `Retry-After` as a date. The parser only reads seconds." },
		] },
	],
})

/** The pull requests working on a few issues: one waiting on a failed check, one merged. */
export const seedPullRequests: Readonly<Record<string, ReadonlyArray<IssuePullRequest>>> = {
	"WEB-40": [{
		id: "pr-482", number: "#482", title: "Keep the pay button live after a failed retry", href: "https://code.northwind.dev/web/pull/482",
		repository: "northwind/web", head: "fix/pay-button-retry", base: "main", state: "open", author: "Opened by Elliot James",
		diff: { additions: 64, deletions: 12, files: 4 },
		checks: [
			{ name: "Build", status: "passed", required: true },
			{ name: "Unit tests", status: "failed", required: true, description: "2 tests failed in checkout.retry" },
			{ name: "Lint", status: "passed" },
		],
		review: { state: "approved", text: "Kwame approved" },
	}],
	"PLT-44": [{
		id: "pr-1207", number: "#1207", title: "Read Retry-After as a date or seconds", href: "https://code.northwind.dev/platform/pull/1207",
		repository: "northwind/platform", head: "noor/retry-after-dates", base: "main", state: "open", author: "Opened by Noor Patel",
		diff: { additions: 38, deletions: 6, files: 2 },
		checks: [{ name: "Build", status: "passed", required: true }, { name: "Unit tests", status: "passed", required: true }],
		review: { state: "requested", text: "Waiting for Kwame" },
	}],
}

/** What a few issues point at: the fix's pull request, the design, the doc it came from. */
export const seedLinks: Readonly<Record<string, ReadonlyArray<RecordLink>>> = {
	"WEB-40": [
		{ id: "link-web40-1", url: "https://code.example/northwind/web/pull/482", title: "Keep the pay button live after a failed retry" },
		{ id: "link-web40-2", url: "https://www.design.example/file/n7Kx2/checkout-states", title: "Checkout states" },
	],
	"PLT-44": [{ id: "link-plt44-1", url: "https://docs.northwind.dev/webhooks/retries" }],
}

export const seedActivity = (time: SampleTime): Readonly<Record<string, ReadonlyArray<ActivityEntry>>> => ({
	"WEB-40": [
		{ id: "a-web40-1", actor: person("sam"), action: "created the issue", at: time.instant("2026-11-25T10:12:00.000Z") },
		{ id: "a-web40-2", actor: person("priya"), action: "assigned", to: { label: "Kwame Asare" }, at: time.instant("2026-11-25T10:13:00.000Z") },
		{ id: "a-web40-3", actor: person("kwame"), action: "changed the status", from: ring("todo"), to: ring("started"), at: time.instant("2026-11-30T08:30:00.000Z") },
	],
	"PLT-44": [
		{ id: "a-plt44-1", actor: person("elliot"), action: "created the issue", at: time.instant("2026-11-20T15:00:00.000Z") },
		{ id: "a-plt44-2", actor: person("noor"), action: "changed the status", from: ring("todo"), to: ring("started"), at: time.instant("2026-11-26T11:00:00.000Z") },
	],
})

export const seedNotifications = (time: SampleTime): ReadonlyArray<Notification> => [
	{ id: "n1", issue: "WEB-40", kind: "mentioned", actor: "priya", text: "Priya Das mentioned you in a comment", at: time.instant("2026-11-30T12:58:00.000Z"), read: false },
	{ id: "n2", issue: "WEB-43", kind: "assigned", actor: "priya", text: "Priya Das assigned the issue to you", at: time.instant("2026-11-30T11:02:00.000Z"), read: false },
	{ id: "n3", issue: "PLT-47", kind: "status", actor: "elliot", text: "Elliot James moved it to In Review", at: time.instant("2026-11-30T09:15:00.000Z"), read: false },
	{ id: "n4", issue: "WEB-61", kind: "triage", actor: "leo", text: "New in Web triage, from the support inbox", at: time.instant("2026-11-30T13:12:00.000Z"), read: false },
	{ id: "n5", issue: "MOB-40", kind: "commented", actor: "jonas", text: "Jonas Keller commented: “Android needs a foreground service for this.”", at: time.instant("2026-11-29T15:40:00.000Z"), read: true },
	{ id: "n6", issue: "WEB-41", kind: "due", actor: "kwame", text: "Due tomorrow", at: time.instant("2026-11-29T09:00:00.000Z"), read: true },
	{ id: "n7", issue: "PLT-44", kind: "commented", actor: "noor", text: "Noor Patel commented: “Two partners send Retry-After as a date.”", at: time.instant("2026-11-30T09:40:00.000Z"), read: false },
	{ id: "n8", issue: "WEB-35", kind: "assigned", actor: "sam", text: "Sam Rivera assigned the issue to you", at: time.instant("2026-11-27T14:20:00.000Z"), read: true },
]

const columns = { hidden: quietFields }
const active = { match: "all" as const, conditions: [{ key: "status", op: "is" as const, value: ["todo", "started", "review"] }] }
/** Two pipelines, web and mobile: a release shipped, one on its way, one planned, and the app's next. */
export const seedReleases = (time: SampleTime): Releases => ({
	pipelines: [
		{ id: "web", name: "Web app", stages: defaultReleaseStages },
		{ id: "mobile", name: "Mobile app", stages: [...defaultReleaseStages.slice(0, 1), { id: "beta", name: "Beta", kind: "started" }, ...defaultReleaseStages.slice(1)] },
	],
	releases: [
		{ id: "web-2-3", name: "Web 2.3", version: "2.3.0", pipeline: "web", stage: "released", startDate: time.day("2026-11-02"), targetDate: time.day("2026-11-16"), closedDay: time.day("2026-11-17"), issues: ["WEB-35", "WEB-36"], notes: { state: "published", body: "Saved cards come first in the payment step, and the order summary folds away on small screens." } },
		{ id: "web-2-4", name: "Web 2.4", version: "2.4.0", pipeline: "web", stage: "in-progress", startDate: time.day("2026-11-23"), targetDate: time.day("2026-12-02"), closedDay: "", issues: ["WEB-40", "WEB-43", "WEB-41"], notes: { state: "draft", body: "Clearer card errors, and the Pay button works again after a failed attempt." } },
		{ id: "web-2-5", name: "Web 2.5", version: "2.5.0", pipeline: "web", stage: "planned", startDate: time.day("2026-12-07"), targetDate: time.day("2026-12-18"), closedDay: "", issues: ["WEB-42"], notes: { state: "none", body: "" } },
		{ id: "mobile-3-1", name: "Mobile 3.1", version: "3.1.0", pipeline: "mobile", stage: "beta", startDate: time.day("2026-11-16"), targetDate: time.day("2026-11-27"), closedDay: "", issues: ["MOB-40", "MOB-38"], notes: { state: "none", body: "" } },
	],
})

/** What the signed-in person starred: a view, a project and an issue, in their order. */
export const seedFavorites: ReadonlyArray<Favorite> = [
	{ kind: "view", target: "urgent-bugs", label: "Urgent bugs" },
	{ kind: "project", target: "checkout", label: "Checkout redesign" },
	{ kind: "issue", target: "WEB-40", label: "WEB-40 Pay button stays disabled after a retry" },
]

export const seedViews: ReadonlyArray<SavedView> = [
	{ id: "all", label: "All issues", shared: true, view: defaultView("list", { groupBy: "status", sort: [{ key: "priority", direction: "asc" }], ...columns }) },
	{ id: "active", label: "Active", shared: true, view: defaultView("list", { groupBy: "status", subGroupBy: null, sort: [{ key: "priority", direction: "asc" }], filter: active, ...columns }) },
	{ id: "backlog", label: "Backlog", shared: true, view: defaultView("list", {
		sort: [{ key: "priority", direction: "asc" }], filter: { match: "all", conditions: [{ key: "status", op: "is", value: ["backlog"] }] }, ...columns,
	}) },
	{ id: "board", label: "Board", shared: true, view: defaultView("board", {
		groupBy: "status", sort: [{ key: "priority", direction: "asc" }], hidden: [...quietFields, "due", "cycle"],
		filter: { match: "all", conditions: [{ key: "status", op: "isNot", value: ["canceled", "backlog"] }] },
	}) },
	{ id: "timeline", label: "Timeline", shared: true, view: defaultView("timeline", {
		start: "start", end: "due", sort: [{ key: "due", direction: "asc" }], hidden: quietFields.filter((k) => k !== "start"),
		filter: { match: "all", conditions: [{ key: "due", op: "isNotEmpty", value: null }] },
	}) },
	{ id: "urgent-bugs", label: "Urgent bugs", view: defaultView("list", {
		groupBy: "team", sort: [{ key: "priority", direction: "asc" }], ...columns,
		filter: { match: "all", conditions: [{ key: "labels", op: "hasAny", value: ["bug"] }, { key: "priority", op: "is", value: ["urgent", "high"] }, { key: "status", op: "isNot", value: ["done", "canceled"] }] },
	}) },
	// "My issues": its tabs are these, by the `my-` in their ids
	{ id: "my-assigned", label: "Assigned", view: defaultView("list", {
		groupBy: "status", sort: [{ key: "priority", direction: "asc" }], ...columns,
		filter: { match: "all", conditions: [{ key: "assignee", op: "is", value: ["kwame"] }] },
	}) },
	{ id: "my-created", label: "Created", view: defaultView("list", {
		groupBy: "status", sort: [{ key: "priority", direction: "asc" }], ...columns,
		filter: { match: "all", conditions: [{ key: "creator", op: "is", value: ["kwame"] }] },
	}) },
	{ id: "my-subscribed", label: "Subscribed", view: defaultView("list", {
		groupBy: "status", sort: [{ key: "priority", direction: "asc" }], ...columns,
		filter: { match: "all", conditions: [{ key: "subscribers", op: "hasAny", value: ["kwame"] }] },
	}) },
]

const docBlocks = (id: string, source: string) => {
	let n = 0
	return fromMarkdown(source, () => `${id}-b${n++}`)
}

/** Specs and notes beside the work: two on Checkout, one on an issue, a team handbook, one in the trash. */
export const seedDocuments = (time: SampleTime): ReadonlyArray<DocumentDetail> => [
	{
		id: "doc-checkout-spec", title: "One-page checkout spec", icon: "🧾", home: { _tag: "Project", project: "checkout" },
		author: "priya", updatedBy: "kwame", createdAt: time.instant("2026-10-21T10:00:00.000Z"), updatedAt: time.instant("2026-11-30T11:10:00.000Z"), trashed: false,
		blocks: docBlocks("spec", "## Goal\nPeople pay in one page, with their saved card first.\n\n## Scope\n- Saved cards on top\n- Address and payment on one page\n- The total never changes after Pay\n\n## Not now\nGift cards and split payments."),
		threads: [{ id: "t-spec-1", comments: [
			{ id: "c-spec-1", actor: person("leo"), at: time.instant("2026-11-28T11:00:00.000Z"), body: "Do we show the saved card's expiry? Two cards expire in December for a lot of people." },
			{ id: "c-spec-2", actor: person("priya"), at: time.instant("2026-11-28T12:30:00.000Z"), body: "Yes, and warn a month ahead." },
		] }],
	},
	{
		id: "doc-checkout-research", title: "Checkout interviews, November", icon: "🎙️", home: { _tag: "Project", project: "checkout" },
		author: "sam", updatedBy: "sam", createdAt: time.instant("2026-11-05T09:00:00.000Z"), updatedAt: time.instant("2026-11-12T16:45:00.000Z"), trashed: false,
		blocks: docBlocks("research", "Eight people, two devices each.\n\n- Six looked for the total before anything else\n- Five didn't trust a card they hadn't typed this session\n- Everyone missed the promo field"),
		threads: [],
	},
	{
		id: "doc-checkout-old", title: "Two-step checkout (old)", icon: "", home: { _tag: "Project", project: "checkout" },
		author: "priya", updatedBy: "priya", createdAt: time.instant("2026-09-01T09:00:00.000Z"), updatedAt: time.instant("2026-10-20T09:00:00.000Z"), trashed: true,
		blocks: docBlocks("old", "Replaced by the one-page spec."),
		threads: [],
	},
	{
		id: "doc-web40-repro", title: "Pay button repro steps", icon: "🐞", home: { _tag: "Issue", issue: "WEB-40" },
		author: "leo", updatedBy: "leo", createdAt: time.instant("2026-11-29T15:00:00.000Z"), updatedAt: time.instant("2026-11-29T15:20:00.000Z"), trashed: false,
		blocks: docBlocks("repro", "1. Add any item\n2. Pay with a card that declines\n3. Pay again: the button stays disabled"),
		threads: [],
	},
	{
		id: "doc-web-handbook", title: "Web team handbook", icon: "📘", home: { _tag: "Team", team: "web" },
		author: "kwame", updatedBy: "priya", createdAt: time.instant("2026-08-01T09:00:00.000Z"), updatedAt: time.instant("2026-11-24T10:00:00.000Z"), trashed: false,
		blocks: docBlocks("handbook", "## On call\nOne week each, handed over on Monday.\n\n## Reviews\nOne approval; two for checkout and auth."),
		threads: [],
	},
]

/** Six customers, from a freight company on Enterprise to a two-person studio, and what they asked for. */
export const seedCustomers = (time: SampleTime): Customers => {
	const request = (id: string, customer: string, issue: string, author: string, at: string, body: string) => ({ id, customer, issue, author, at: time.instant(at), body })
	return {
		customers: [
			{ id: "halden", name: "Halden Freight", domain: "halden.com", tier: "enterprise", revenue: 184_000, owner: "priya" },
			{ id: "orbit", name: "Orbit Health", domain: "orbithealth.io", tier: "enterprise", revenue: 126_000, owner: "kwame" },
			{ id: "lumen", name: "Lumen Bank", domain: "lumenbank.com", tier: "enterprise", revenue: 98_500, owner: "priya" },
			{ id: "tallyho", name: "Tallyho Outdoor", domain: "tallyho.shop", tier: "growth", revenue: 24_000, owner: "leo" },
			{ id: "fernway", name: "Fernway Books", domain: "fernway.co", tier: "growth", revenue: 12_600, owner: "leo" },
			{ id: "nook", name: "Nook Studio", domain: "nook.studio", tier: "starter", revenue: 1_440, owner: "sam" },
		],
		requests: [
			request("req-1", "halden", "PLT-42", "priya", "2026-11-26T15:00:00.000Z", "Our dispatch scripts back off blindly. They need to know how long to wait before the next call."),
			request("req-2", "orbit", "PLT-42", "kwame", "2026-11-24T10:30:00.000Z", "Batch exports hit the limit at night and fail without saying when to retry."),
			request("req-3", "lumen", "WEB-43", "priya", "2026-11-27T09:15:00.000Z", "Customers with expired cards get stuck at checkout and call support."),
			request("req-4", "tallyho", "WEB-43", "leo", "2026-11-20T13:00:00.000Z", "Lost a few orders on Black Friday from expired cards. Can the form say what's wrong?"),
			request("req-5", "fernway", "WEB-11", "leo", "2026-11-18T16:40:00.000Z", "Shops print invoices for their books. The header runs off the page."),
			request("req-6", "orbit", "PLT-37", "kwame", "2026-11-25T11:00:00.000Z", "Their integration team wants every endpoint with an example before they sign the renewal."),
			request("req-7", "halden", "MOB-42", "priya", "2026-11-29T08:20:00.000Z", "Drivers upload proof of delivery from bad signal. Failed uploads should retry on their own."),
			request("req-8", "nook", "WEB-11", "sam", "2026-11-12T12:00:00.000Z", "Print view cuts the totals in half."),
		],
	}
}

const teamPeople: Readonly<Record<string, ReadonlyArray<string>>> = { web: ["kwame", "elliot", "noor", "leo"], plat: ["sam", "priya"], mob: ["jonas", "ada"] }

const roleOf: Readonly<Record<string, string>> = { kwame: "owner", elliot: "admin", leo: "guest" }

/** Who's in the workspace, who's invited, two API keys, and the reader's notification choices. */
export const seedSettings: WorkspaceSettings = {
	members: people.map((p) => ({ id: p.id, name: p.name, kind: "person" as const, email: `${p.id}@northstar.dev`, role: roleOf[p.id] ?? "member", ...(p.id === "jonas" ? { suspended: true } : {}) })),
	invitations: [
		{ id: "invite-1", email: "mina@northstar.dev", role: "member", sent: "Sent Nov 28 by Kwame Asare" },
		{ id: "invite-2", email: "contractor@studio-brava.com", role: "guest", sent: "Sent Nov 2 by Elliot James", expired: true },
	],
	keys: [
		{ id: "key-ci", name: "CI pipeline", prefix: "nst_8f2a", access: "write", created: "Created Sep 4 by Elliot James", lastUsed: "Used 12 minutes ago" },
		{ id: "key-dash", name: "Status dashboard", prefix: "nst_c41d", access: "read", created: "Created Jun 18 by Kwame Asare", lastUsed: "Used 3 days ago", expires: "Expires in 9 days" },
	],
	notify: defaultNotify,
	appearance: defaultAppearance,
	personal: defaultPersonal,
	teams: teams.map((t) => ({ id: t.id, name: t.name, key: t.key, members: teamPeople[t.id] ?? [] })),
}

// --- the huge sample -------------------------------------------------------------------------------
// The scale check, for `?fixture=huge`: 10,000 issues (2,000 on Web's board, 4,000 each on Platform
// and Mobile), and WEB-2010 with 500 comments and 50 links. Generated the same way every time.

/** `count` rows made from a team's titles, numbered so no two read the same. */
const many = (rows: ReadonlyArray<Row>, count: number): ReadonlyArray<Row> =>
	Array.from({ length: count }, (_, i) => {
		const [title, project, labels] = rows[i % rows.length]!
		return [i < rows.length ? title : `${title} (${Math.floor(i / rows.length) + 1})`, project, labels] as const
	})

export const hugeIssues = (time: SampleTime): ReadonlyArray<Item> =>
	[...build("web", "WEB", many(web, 2_000), time), ...build("plat", "PLT", many(plat, 4_000), time), ...build("mob", "MOB", many(mob, 4_000), time)]

export const hugeCounters: Readonly<Record<string, number>> = { WEB: 2_011, PLT: 4_011, MOB: 4_011 }

/** The issue with the long discussion. */
export const hugeDiscussed = "WEB-2010"

export const hugeThreads = (time: SampleTime): Readonly<Record<string, ReadonlyArray<CommentThread>>> => {
	const who = ["leo", "kwame", "priya", "noor", "sam", "elliot"] as const
	const said = [
		"Reproduced on staging. Logs attached below.",
		"I think this is the retry handler again.",
		"👍",
		"Can we split this into two issues? The second half is a separate bug.",
		"```\nTypeError: Cannot read properties of undefined (reading 'id')\n    at submit (form.ts:212)\n```",
		"Moving this to next cycle.",
		"Pneumonoultramicroscopicsilicovolcanoconiosis-level-long-identifier-in-a-stack-trace-that-never-breaks",
	]
	const threads = Array.from({ length: 125 }, (_, t): CommentThread => ({
		id: `t-huge-${t + 1}`,
		comments: Array.from({ length: 4 }, (_, c) => {
			const n = t * 4 + c
			return { id: `c-huge-${n + 1}`, actor: person(who[n % who.length]!), at: time.instant(new Date(Date.parse("2026-10-01T09:00:00.000Z") + n * 3_600_000).toISOString()), body: said[n % said.length]!, ...(who[n % who.length] === "kwame" ? { mine: true } : {}) }
		}),
	}))
	return { [hugeDiscussed]: threads }
}

export const hugeLinks: Readonly<Record<string, ReadonlyArray<RecordLink>>> = {
	[hugeDiscussed]: Array.from({ length: 50 }, (_, i): RecordLink => ({
		id: `link-huge-${i + 1}`,
		url: `https://code.example/northwind/web/pull/${1_000 + i}`,
		...(i % 3 === 0 ? {} : { title: i % 7 === 0 ? "A pull request with a very long title that keeps going well past the width of the panel it sits in" : `Fix part ${i + 1}` }),
	})),
}

/**
 * What the AI changed before the sample opened, made from the issues as they are, so each change's "after" is
 * what the issue holds now and putting it back works. One change was edited since; a sweep waits for a person.
 */
export const seedAiLog = (issues: ReadonlyArray<Item>, time: SampleTime): AiLog => {
	const web = issues.filter((i) => i.id.startsWith("WEB-") && i.values["archivedAt"] == null)
	const priorities = ["urgent", "high", "medium", "low"]
	const prioritized = web.filter((i) => typeof i.values["priority"] === "string").slice(0, 2)
	const assigned = web.filter((i) => typeof i.values["assignee"] === "string").slice(2, 5)
	const estimated = web.find((i) => i.values["estimate"] != null && !prioritized.includes(i) && !assigned.includes(i))
	const stale = issues.filter((i) => i.values["status"] === "backlog").slice(0, 5)
	const at = (iso: string) => time.instant(iso)
	const otherPriority = (p: Value) => priorities[(priorities.indexOf(String(p)) + 2) % priorities.length]!
	const changes: Array<AiChange> = [
		...prioritized.map((i, n) => ({ id: `ai-c${n + 1}`, run: "ai-r1", issue: i.id, field: "priority", before: otherPriority(i.values["priority"] ?? null), after: i.values["priority"] ?? null, stage: "applied" as const })),
		...(estimated === undefined ? [] : [
			{ id: "ai-c3", run: "ai-r2", issue: estimated.id, field: "title", before: `${estimated.title.split(" ").slice(0, 3).join(" ")} (from support)`, after: estimated.title, stage: "applied" as const },
			{ id: "ai-c4", run: "ai-r2", issue: estimated.id, field: "estimate", before: null, after: estimated.values["estimate"] ?? null, stage: "applied" as const },
		]),
		...assigned.map((i, n) => ({ id: `ai-c${n + 5}`, run: "ai-r3", issue: i.id, field: "assignee", before: null, after: i.values["assignee"] ?? null,
			...(n === 2 ? { stage: "edited" as const, by: "Leo Martins" } : { stage: "applied" as const }) })),
	]
	return {
		runs: [
			{ id: "ai-r1", feature: "triage", asker: "Kwame Asare", client: "Triage suggestions", summary: `Set the priority of ${prioritized.length} new issues`, at: at("2026-11-30T08:10:00.000Z"), rating: "up" },
			{ id: "ai-r2", feature: "agent", asker: "Kwame Asare", client: "Scout", summary: estimated === undefined ? "Tidied an issue" : `Retitled and estimated ${estimated.id}`, at: at("2026-11-30T10:42:00.000Z") },
			{ id: "ai-r3", feature: "ask", asker: "Kwame Asare", client: "Ask", summary: `Assigned ${assigned.length} issues from this week’s review`, at: at("2026-11-30T12:05:00.000Z") },
		],
		changes,
		held: stale.length === 0 ? [] : [{
			id: "ai-h1", feature: "loop", asker: "Kwame Asare", client: "Stale issue sweep", summary: `Cancel ${stale.length} backlog issues nobody touched in 30 days`,
			why: `Changes ${stale.length} issues at once`, issues: stale.map((i) => i.id), field: "status", value: "canceled", at: at("2026-11-30T13:20:00.000Z"), stage: "waiting",
		}],
	}
}
