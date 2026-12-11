import type { Favorite } from "../../../domain/Favorites.ts"
import type { Actor } from "../../../domain/Actor.ts"
import { defaultAppearance, defaultPersonal } from "../../../domain/Appearance.ts"
import type { RecordLink } from "../../../RecordLinks.core.ts"
import { defaultView, type Item, type SavedView, type Value } from "../../../domain/Record.ts"
import type { ActivityEntry } from "../../../domain/Activity.ts"
import { type Block, fromMarkdown } from "../../../Blocks.ts"
import type { CommentThread } from "../../../domain/Comment.ts"
import type { SampleTime } from "../../shared/sample.ts"
import type { Notification } from "../domain/Inbox.ts"
import { type IssuePullRequest, listQuietFields, members, quietFields, statusOptions } from "../domain/Issue.ts"
import { defaultNotify, noCycles, type WorkspaceSettings } from "../domain/Settings.ts"
import { addDays, type Cycle, type Project, people, teams } from "../domain/Workspace.ts"

/** A teammate as a comment names them. */
const member = (id: string): Actor => members.find((m) => m.id === id)!

// The sample workspace the in-memory service starts from: a product team of eight in three teams
// (Web, Platform, Mobile), about 120 issues, the current and next cycle, and five projects (one finished). Dates
// are written as of `sampleNow` (Monday 30 November 2026) and moved to when the service starts, so
// the demo always reads fresh. Delete this file once your backend serves real issues.

type Row = readonly [title: string, project: "" | "checkout" | "offline" | "api", labels: string, about?: string]

const web: ReadonlyArray<Row> = [
	["Card form loses focus after a validation error", "checkout", "bug"],
	["Show saved cards first in the payment step", "checkout", "feature", "Returning buyers scroll past the new-card form to find a card they already saved. List saved cards first."],
	["Collapse the order summary on small screens", "checkout", "design,improvement", "On a phone the summary pushes the pay button below the fold. Fold it into one line with the total."],
	["Address autocomplete picks the wrong unit number", "checkout", "bug,customer", "Typing \"12B\" fills in unit 12. The suggestion drops letters after the number."],
	["Inline errors for expired cards", "checkout", "improvement", "We only say the card was declined. Say it expired, next to the date field, before the request goes out."],
	["Move promo codes below the total", "checkout", "design", "People leave to hunt for a code when the field sits at the top. Put it under the total, folded."],
	["Track drop-off per checkout step", "checkout", "feature", "Count who reaches each step and who leaves, per device, so we know which step to fix first."],
	["Pay button stays disabled after a retry", "checkout", "bug"],
	["Tax line rounds to the wrong cent in euros", "checkout", "bug,customer", "We round each line, then add. The total comes out a cent off the invoice. Round the sum instead."],
	["Wallet buttons for one-tap checkout", "checkout", "feature", "Offer the phone's wallet above the card form when the browser supports it."],
	["Receipt page links to the old order history", "checkout", "bug", "\"View your orders\" still opens the page we retired in October."],
	["Lazy-load the help widget", "", "performance", "The widget's script loads on every page and costs about 300 ms. Load it on the first click."],
	["Settings page jumps when a toast appears", "", "bug", "The toast pushes the form down instead of floating over it."],
	["Keyboard shortcut sheet for the dashboard", "", "feature", "Press ? to list every shortcut, grouped the way the menus are."],
	["Dark mode contrast on secondary buttons", "", "design,improvement", "Secondary button labels fall under 4.5:1 on the dark surface."],
	["Remember the last workspace on sign-in", "", "improvement", "Signing in always opens the first workspace. Open the one used last."],
	["Empty state for teams with no projects", "", "design", "A new team sees a blank page. Say what a project is and offer to make one."],
	["Date picker opens off screen near the bottom", "", "bug", "Near the bottom of the window the calendar opens downward and gets cut off. Flip it up."],
	["Bundle size budget in CI", "", "performance", "Fail the build when the first load grows past its budget, and say which file grew."],
	["Replace the legacy tooltip component", "", "improvement"],
	["Invite dialog accepts a pasted list of emails", "", "feature,customer", "Admins paste a column from a spreadsheet. Split on commas, spaces and new lines."],
	["Search results flash before they settle", "", "bug,performance", "Results render for the old query, then the new one. Keep the old ones until the new ones arrive."],
	["Breadcrumbs truncate the current page first", "", "bug", "The page you're on loses its name before its parents do. Shorten the parents first."],
	["Audit focus rings across forms", "", "improvement", "Some inputs show no ring, others show two. One ring, the same everywhere."],
	["Copy link button on every record", "", "feature", "People copy the URL from the address bar and lose the selected tab. Add a button."],
	["Drag to reorder favorites", "", "feature"],
	["Avatars blur on high-density screens", "", "bug,design", "We serve 32 px images to 2x screens. Ask for the size the screen needs."],
	["Prefetch the next page of results", "", "performance", "Start loading the next page when the list is two screens from its end."],
	["Session timeout warning", "", "security", "Warn a minute before the session ends, with a button to stay signed in."],
	["Mark notifications read on open", "", "improvement"],
	["Table headers stick under the app bar", "", "bug", "Sticky headers slide under the app bar when the page scrolls."],
	["Resizable sidebar keeps its width", "", "improvement", "The sidebar goes back to its default width on every reload."],
	["Onboarding checklist for new workspaces", "", "feature", "Five steps: invite someone, make a project, file an issue, connect a repo, pick a theme."],
	["Error page explains what to do next", "", "design", "The error page shows a code and nothing else. Say what happened and offer a way back."],
	["Localize currency in exports", "", "customer", "Exports always use dollars with a period. Use the workspace's currency and number format."],
	["Undo for archived records", "", "feature"],
	["Print styles for invoices", "", "improvement", "Printing an invoice includes the sidebar and the app bar."],
]

const plat: ReadonlyArray<Row> = [
	["Scoped API keys with read and write access", "api", "feature,security"],
	["Rotate API keys without downtime", "api", "security", "Let an old key keep working for a day after a new one is made, so deploys can switch over."],
	["Webhook signatures with a shared secret", "api", "security,feature", "Sign every delivery with HMAC over the body and a timestamp. Document how to check it."],
	["Retry webhooks with exponential backoff", "api", "feature"],
	["Cursor pagination for list endpoints", "api", "improvement", "Offsets skip records when new ones arrive mid-scroll. Return a cursor with each page."],
	["Rate-limit headers on every response", "api", "improvement", "Send the limit, what's left and when it resets, on every response, not only on a 429."],
	["OpenAPI document generated from routes", "api", "docs", "Write the spec from the route definitions so it can't drift from the code."],
	["Idempotency keys for payment requests", "api", "feature,security", "A retried request with the same key returns the first result instead of charging twice."],
	["Webhook delivery log in the dashboard", "api", "feature", "Show each attempt with its status code, the response time and the body we sent."],
	["Versioned API base path", "api", "improvement", "Move every route under /v1 so the next breaking change can live under /v2."],
	["Reference docs for every endpoint", "api", "docs", "Twelve endpoints have no reference page. Each needs a request, a response and the errors."],
	["Error responses carry a stable code", "api", "improvement", "Clients match on our error messages, which we keep rewording. Add a code that never changes."],
	["Sync endpoint for offline clients", "offline", "feature", "Return everything changed since a cursor, deletions included, in one call."],
	["Conflict resolution for concurrent edits", "offline", "feature", "Two edits to the same field: keep the later one and tell the other person."],
	["Slow query on the activity feed", "", "performance,bug", "The feed query scans every event in the workspace. It needs an index on (workspace, time)."],
	["Move scheduled jobs to the shared queue", "", "improvement", "Cron jobs run on one machine, and a restart drops them. Put them on the queue with retries."],
	["Database connection pool exhaustion under load", "", "bug,performance", "At about 400 requests a second the pool runs out and requests wait for 30 s."],
	["Encrypt backups at rest", "", "security", "Nightly backups land in storage unencrypted. Use the managed key."],
	["Read replicas for reporting queries", "", "performance", "Monthly reports slow the app for everyone. Send them to a replica."],
	["Alert when the job queue backs up", "", "improvement", "Page whoever is on call when more than 5,000 jobs wait for over ten minutes."],
	["Audit log export", "", "security,customer", "Admins need the audit log as CSV for a date range, for their compliance review."],
	["Remove the deprecated v0 endpoints", "", "improvement", "Three clients still call v0. Email them a date, then turn it off."],
	["Cache avatars between sessions", "", "performance", "Avatars download again on every visit. Send cache headers."],
	["Single sign-on with SAML", "", "feature,security,customer", "Larger teams want to sign in through their identity provider and stop managing passwords."],
	["Upgrade the runtime to the current LTS", "", "improvement"],
	["Email delivery fails for plus addresses", "", "bug,customer", "Addresses like name+tag@ fail our validation and never get the invite."],
	["Health check endpoint for the load balancer", "", "improvement", "Answer 200 when the app and the database are up, and 503 when either is down."],
	["Trace ids in every log line", "", "improvement", "Log lines from one request can't be tied together. Add the trace id to each."],
	["Data retention settings per workspace", "", "feature,customer", "Let admins delete activity older than a set number of days."],
	["Search index rebuild takes the app down", "", "bug", "A full rebuild locks the table. Build into a new index and swap."],
	["Staging data refresh every night", "", "improvement", "Copy production to staging each night with emails and names scrambled."],
	["Feature flags service", "", "feature"],
	["CSV import times out over 10,000 rows", "", "bug,performance", "Imports run in the request. Move them to a job and show progress."],
	["Permissions check on archived workspaces", "", "security,bug", "Members of an archived workspace can still write through the API."],
	["Postmortem template", "", "docs"],
	["Usage metering for billing", "", "feature", "Count active members and API calls per workspace each day, for invoices."],
	["Speed up the test suite", "", "performance", "The suite takes 14 minutes in CI. Run files in parallel and share one database per worker."],
]

const mob: ReadonlyArray<Row> = [
	["Queue edits made offline", "offline", "feature"],
	["Show what's waiting to sync", "offline", "feature,design", "A badge on the sync icon with the number of edits still on the phone; tap to see them."],
	["Resolve conflicts with a side-by-side view", "offline", "feature,design", "When the server changed a record too, show both versions and let the person pick per field."],
	["Cache the last 30 days of records", "offline", "feature,performance", "Keep recent records on the device so lists open offline."],
	["Offline banner when the connection drops", "offline", "design", "A thin banner under the title bar, gone when the connection comes back."],
	["Retry failed uploads when back online", "offline", "feature", "Photos added offline fail silently. Queue them and send them later."],
	["Background sync on Android", "offline", "feature", "Sync runs only while the app is open. Schedule it with the system's job scheduler."],
	["Sync stalls after the app is backgrounded", "offline", "bug", "Coming back after ten minutes, the queue stays stuck until the app restarts."],
	["Storage limit warning for offline data", "offline", "improvement", "Warn at 80% of the space we set aside, and offer to clear older records."],
	["Native card scanner in checkout", "checkout", "feature", "Use the camera to fill in the card number and expiry."],
	["Wallet pay sheets", "checkout", "feature"],
	["Checkout keyboard covers the pay button", "checkout", "bug", "On smaller phones the keyboard hides the button. Scroll it into view when a field is focused."],
	["One-page checkout on tablets", "checkout", "design", "Tablets have room for the cart and the payment form side by side."],
	["Push notification for mentions", "", "feature", "Notify someone when a comment mentions them, and open that comment on tap."],
	["Crash when opening a deleted record", "", "bug", "Opening a link to a deleted record crashes the app. Show that it was deleted."],
	["Pull to refresh on every list", "", "improvement", "Only the inbox refreshes on pull. Every list should."],
	["Biometric unlock", "", "feature,security", "Unlock with the phone's face or fingerprint check after a minute in the background."],
	["Dynamic type support", "", "improvement,design", "Text ignores the system text size. Titles and rows should grow with it."],
	["App start under two seconds", "", "performance", "Cold start takes 3.4 s on a mid-range Android phone. Defer anything not on the first screen."],
	["Deep links open the right workspace", "", "bug", "A link from another workspace opens in the current one and says the record was not found."],
	["Share sheet extension", "", "feature", "Share a link or a screenshot from another app into a new issue."],
	["Haptics on swipe actions", "", "design"],
	["Image uploads rotate on some Android phones", "", "bug,customer", "Photos from some cameras upload sideways. Respect the orientation tag."],
	["Widget for today's tasks", "", "feature"],
	["Reduce APK size", "", "performance", "The APK is 48 MB. Split by screen density and drop unused fonts."],
	["Tablet split view", "", "design,feature", "List on the left, the record on the right."],
	["Dark mode follows the system", "", "improvement"],
	["Swipe to archive", "", "feature", "Swipe a row left to archive it, with Undo in the toast."],
	["Login loops after a password reset", "", "bug,security", "After a reset the app sends people back to sign-in again and again."],
	["Accessibility labels on icon buttons", "", "improvement", "Screen readers say \"button\" for twelve icon buttons."],
	["Release notes in the app", "", "feature"],
	["Crash reports include the screen name", "", "improvement", "Crash reports show a stack but not where the person was."],
	["Calendar view on phones", "", "feature"],
	["Long titles overflow list rows", "", "bug,design", "Very long titles push the status off the edge. Wrap to two lines, then truncate."],
	["Background refresh drains battery", "", "bug,performance", "Refresh runs every five minutes even with nothing new. Back off when nothing changes."],
	["In-app feedback form", "", "customer,feature", "Let people send feedback with a screenshot from the settings screen."],
	["Remember scroll position in lists", "", "improvement", "Going back from a record scrolls the list to the top."],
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

/** A row's key: the first row is the newest, so it has the highest number. */
const idAt = (key: string, rows: ReadonlyArray<Row>, index: number) => `${key}-${rows.length - index + 10}`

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
		const id = idAt(key, rows, index)
		return { id, prefix: id, title, values }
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
	// put away: a few finished issues archived by hand, and two deleted, one nearly out of time
	const away = ([id, title, team, status, key, at]: readonly [string, string, string, string, "archivedAt" | "deletedAt", string]): Item => ({
		id, prefix: id, title,
		values: {
			status, priority: null, assignee: null, estimate: 1, labels: [], cycle: null, project: null, milestone: null,
			team, due: null, start: null, created: time.instant("2026-09-14T10:00:00.000Z"), creator: "kwame", subscribers: [], startedAt: null,
			completedAt: status === "done" ? time.instant("2026-10-02T16:00:00.000Z") : null, added: null,
			parent: null, blocks: [], blockedBy: [], duplicateOf: null, related: [], [key]: time.instant(at),
		},
	})
	const putAway = ([
		["WEB-4", "Old marketing banner on the pricing page", "web", "done", "archivedAt", "2026-10-20T09:00:00.000Z"],
		["MOB-6", "Splash screen flickers on cold start", "mob", "done", "archivedAt", "2026-11-03T11:30:00.000Z"],
		["PLT-7", "Rate limit dashboards for the staging cluster", "plat", "canceled", "archivedAt", "2026-11-18T15:10:00.000Z"],
		["WEB-9", "Draft copy for the holiday promo", "web", "todo", "deletedAt", "2026-11-27T10:20:00.000Z"],
		["PLT-8", "Spike: move cron jobs to the queue", "plat", "backlog", "deletedAt", "2026-11-02T09:00:00.000Z"],
	] as const).map(away)
	return [...triage, ...byId.values(), ...putAway]
}

/** The next free number per team's key. */
export const seedCounters: Readonly<Record<string, number>> = { WEB: 69, PLT: 69, MOB: 69 }

export const seedCycles = (time: SampleTime): ReadonlyArray<Cycle> => [
	{ id: "c24", number: 24, start: time.day(C24.start), end: time.day(C24.end), capacity: 180 },
	{ id: "c25", number: 25, start: time.day(C25.start), end: time.day(C25.end), capacity: 180 },
]

export const seedProjects = (time: SampleTime): ReadonlyArray<Project> => [
	{
		id: "checkout", name: "Checkout redesign", color: "#6366f1", status: "started", priority: "high", labels: ["pl-revenue", "pl-customer"],
		summary: "A faster, calmer checkout on web and phones: saved cards first, one page, fewer surprises at the total.",
		lead: "priya", members: ["priya", "kwame", "leo", "sam", "jonas"], teams: ["web", "mob"],
		start: time.day("2026-10-19"), target: time.day("2027-01-29"),
		resources: [
			{ id: "res-checkout-1", url: "https://docs.northwind.dev/specs/one-page-checkout", title: "One-page checkout spec" },
			{ id: "res-checkout-2", url: "https://www.design.example/file/n7Kx2/checkout-states", title: "Checkout states" },
		],
		milestones: [
			{ id: "checkout-design", name: "Design review", target: time.day("2026-11-13") },
			{ id: "checkout-beta", name: "Beta", target: time.day("2026-12-18") },
			{ id: "checkout-launch", name: "Launch", target: time.day("2027-01-29") },
		],
		updates: [
			{ id: "u-checkout-1", health: "onTrack", author: "priya", at: time.instant("2026-11-16T15:00:00.000Z"),
				body: "Design review is done. The one-page layout tested well: people finished 18% faster. Engineering starts on saved cards this week.",
				snapshot: { done: 2, issues: 9, share: 0.18, target: time.day("2027-01-15"), status: "In progress" },
				reactions: [{ emoji: "🎉", count: 2, mine: false, names: ["Leo Martins", "Sam Rivera"] }] },
			{ id: "u-checkout-2", health: "atRisk", author: "priya", at: time.instant("2026-11-27T16:30:00.000Z"),
				body: "Tax rounding in euros is a launch blocker, and the wallet buttons need a review from the payments provider. Beta may slip a week unless both land in Cycle 24.",
				snapshot: { done: 4, issues: 12, share: 0.31, target: time.day("2027-01-29"), status: "In progress" },
				reactions: [{ emoji: "👀", count: 1, mine: false, names: ["Jonas Keller"] }],
				comments: [
					{ id: "c-u-checkout-2-1", actor: member("sam"), at: time.instant("2026-11-27T17:05:00.000Z"), body: "I can take the rounding fix this cycle if Leo reviews it." },
				] },
		],
	},
	{
		id: "offline", name: "Offline mode", color: "#f97316", status: "started", priority: "medium", labels: ["pl-customer"],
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
		id: "api", name: "Public API v2", color: "#0ea5e9", status: "started", statusId: "in-review", priority: "urgent", labels: ["pl-debt"],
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
		id: "onboarding", name: "Self-serve signup", color: "#22c55e", status: "planned", priority: "low", labels: ["pl-revenue"],
		summary: "A new team signs up, invites people and files a first issue without talking to us.",
		lead: "ada", members: ["ada", "kwame", "leo"], teams: ["web"], blockedBy: ["checkout"],
		start: time.day("2027-01-11"), target: time.day("2027-03-26"),
		milestones: [{ id: "onboarding-beta", name: "Invite flow", target: time.day("2027-02-19") }],
		updates: [],
	},
	{
		id: "help-center", name: "Help center refresh", color: "#f59e0b", status: "planned", priority: "low", labels: [],
		summary: "Folded into the onboarding work.",
		lead: "leo", members: ["leo"], teams: ["web"],
		start: time.day("2026-12-07"), target: time.day("2027-02-05"),
		milestones: [], updates: [], trashed: true, trashedAt: time.instant("2026-11-24T14:00:00.000Z"),
	},
	{
		id: "magic-links", name: "Sign in by email link", color: "#a855f7", status: "completed", priority: "medium", labels: ["pl-customer"],
		summary: "No password to forget: a link in the inbox signs you in, and expires after fifteen minutes.",
		lead: "noor", members: ["noor", "elliot"], teams: ["plat"],
		start: time.day("2026-09-07"), target: time.day("2026-11-13"), completedAt: time.instant("2026-11-12T17:00:00.000Z"),
		milestones: [{ id: "magic-links-beta", name: "Staff beta", target: time.day("2026-10-16") }],
		updates: [
			{ id: "u-magic-1", health: "onTrack", author: "noor", at: time.instant("2026-11-12T17:00:00.000Z"),
				body: "Shipped to everyone. A third of sign-ins this week used a link." },
		],
	},
]

// most issues say a line or two about themselves; these say more
const longer: Readonly<Record<string, string>> = {
	"WEB-47": "The card form, the address and the review should fit on one page. Keep each step's errors next to its field.\n\n## Done when\n\n- [x] Card form keeps focus after an error\n- [ ] Order summary collapses on small screens\n- [ ] Promo codes sit below the total",
	"WEB-40": "Clicking Pay after a field error clears the error, but the button stays disabled until a reload.\n\n> Seen on Safari and Chrome. Every retry after the first.",
	"PLT-47": "Each key gets a scope (read, write) and an optional expiry. Requests with a read key that try to write get `403` with a code that says why.",
	"PLT-44": "Retry failed deliveries at 1, 5 and 30 minutes, then hourly for a day. Record every attempt in the delivery log.",
	"MOB-47": "Edits made offline go into a queue on the device and replay in order once the connection is back.\n\n## Open questions\n\n- What happens to an edit on a record someone deleted?\n- How long do we keep a queue before asking?",
	"WEB-61": "Customer reports the Export button does nothing in Safari 18. No error in the console. Works in Chrome.",
	"MOB-60": "Several customers on Android 15 say push notifications stopped after the last update. Notifications arrive on Android 14.",
}

const abouts = (key: string, rows: ReadonlyArray<Row>) =>
	rows.flatMap(([, , , about], index) => (about === undefined ? [] : [[idAt(key, rows, index), about] as const]))
const markdown: Readonly<Record<string, string>> = { ...Object.fromEntries([...abouts("WEB", web), ...abouts("PLT", plat), ...abouts("MOB", mob)]), ...longer }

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

const columns = { hidden: listQuietFields }
const active = { match: "all" as const, conditions: [{ key: "status", op: "is" as const, value: ["todo", "started", "review"] }] }
/** The projects list's saved views: their ids start with `projects-`, so they never mix with the issues'. */
export const seedProjectViews: ReadonlyArray<SavedView> = [
	// a row reads priority, status, name, target date, progress and lead; Display shows the rest
	{ id: "projects-all", label: "All projects", shared: true, view: defaultView("list", { groupBy: "status", hidden: ["start", "labels", "milestone", "health"] }) },
	{ id: "projects-attention", label: "Needs attention", shared: true, icon: "alert", tone: "orange", view: defaultView("list", {
		hidden: ["start", "labels"], filter: { match: "all", conditions: [{ key: "health", op: "is", value: ["atRisk", "offTrack"] }] },
	}) },
	{ id: "projects-board", label: "By status", icon: "board", tone: "blue", view: defaultView("board", { groupBy: "status", hidden: ["start", "labels"] }) },
]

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
	{ id: "timeline", label: "Timeline", shared: true, icon: "calendar", tone: "indigo", view: defaultView("timeline", {
		start: "start", end: "due", sort: [{ key: "due", direction: "asc" }], hidden: quietFields.filter((k) => k !== "start"),
		filter: { match: "all", conditions: [{ key: "due", op: "isNotEmpty", value: null }] },
	}) },
	{ id: "urgent-bugs", label: "Urgent bugs", icon: "alert", tone: "red", view: defaultView("list", {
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
	// every team runs two-week cycles from Nov 23
	cycles: Object.fromEntries(teams.map((t) => [t.id, { ...noCycles, enabled: true }])),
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
