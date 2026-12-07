import { Context, Effect, Layer, Ref } from "effect"
import type { ApiAccess } from "../../../domain/Saas.ts"
import { sampleClock, sampleNow, timeZone } from "../../shared/clock.ts"
import { read, roundTrip, sampleTime, type Unreachable } from "../../shared/sample.ts"
import {
	AnalyticsNotFound,
	AnalyticsRefused,
	type EventDetail,
	type EventSummary,
	type Funnels,
	me,
	type Overview,
	project,
	type ReportArgs,
	type User,
	type UserDetail,
	type UsersArgs,
	type UsersPage,
	type Workspace,
} from "../domain/Analytics.ts"
import { eventOf, eventsOf, funnelsOf, overviewOf, userDetailOf, usersOf } from "./generate.ts"
import { formatTime, isoDay } from "../../../domain/Time.ts"

// Every report and setting the app reads goes through this service. Queries and Commands capture
// it; no page names it. To use your warehouse, implement `Analytics` over your query API and point
// `AnalyticsLive` at your Layer. Reports take a period and a segment and answer with the period
// before beside it, so the pages only draw.

/** Which sample the in-memory service starts from; tests provide `Layer.succeed(AnalyticsFixture, "empty")`. */
export const AnalyticsFixture: Context.Reference<"sample" | "worst" | "empty"> = Context.Reference<"sample" | "worst" | "empty">("analytics/AnalyticsFixture", {
	defaultValue: () => "sample",
})

export class Analytics extends Context.Service<Analytics, {
	readonly overview: (args: ReportArgs) => Effect.Effect<Overview, Unreachable>
	readonly funnels: (args: ReportArgs) => Effect.Effect<Funnels, Unreachable>
	readonly events: (args: ReportArgs) => Effect.Effect<ReadonlyArray<EventSummary>, Unreachable>
	readonly event: (name: string, args: ReportArgs) => Effect.Effect<EventDetail, AnalyticsNotFound | Unreachable>
	readonly users: (args: UsersArgs) => Effect.Effect<UsersPage, Unreachable>
	readonly user: (id: string) => Effect.Effect<UserDetail, AnalyticsNotFound | Unreachable>
	readonly workspace: Effect.Effect<Workspace, Unreachable>
	readonly invite: (email: string, role: string) => Effect.Effect<void, AnalyticsRefused>
	readonly setRole: (person: string, role: string) => Effect.Effect<void, AnalyticsRefused>
	readonly removeMember: (person: string) => Effect.Effect<void, AnalyticsRefused>
	readonly revokeInvitation: (id: string) => Effect.Effect<void>
	/** makes a key and returns its whole value, which is never shown again */
	readonly createKey: (name: string, access: ApiAccess, expires: string) => Effect.Effect<string, AnalyticsRefused>
	readonly revokeKey: (id: string) => Effect.Effect<void>
	readonly setCancelled: (cancelled: boolean) => Effect.Effect<void>
}>()("analytics/Analytics") {
	/**
	 * A sample project with a year of traffic, 1,284 users and its workspace settings, answering after
	 * a short wait so loading states show. `AnalyticsFixture`, or in development `?fixture=empty` or
	 * `?fixture=worst` in the page's URL, starts from a project with no data yet or the stress case:
	 * millions of visitors and very long names.
	 */
	static readonly sample = Layer.effect(Analytics, Effect.gen(function* () {
		const time = yield* sampleTime
		const fixture = wantsFixture() ?? (yield* Effect.service(AnalyticsFixture))
		// the reader's today, not UTC's, so a report ending today ends where they are
		const today = isoDay(yield* sampleClock, timeZone)
		const live = fixture !== "empty"
		const scale = fixture === "worst" ? 1800 : 1
		// users are written against the sample's today and moved like every sample time; none is later than now
		const base = live ? usersOf("2026-11-30", (iso) => time.instant(iso > sampleNow ? sampleNow : iso), 1284) : []
		const users: ReadonlyArray<User> = fixture === "worst"
			? [{ ...base[0]!, id: "u-long", name: "Maximiliana Oyelaran-Featherstonehaugh", email: "maximiliana.oyelaran-featherstonehaugh@consolidated-intercontinental-logistics.example", revenue: 1_284_000 },
				{ ...base[1]!, id: "u-cjk", name: "王秀英", email: "wang@example.cn" }, { ...base[2]!, id: "u-q", name: "Q", email: "q@q.example" }, ...base]
			: base
		const now = Effect.map(sampleClock, (ms) => new Date(ms).toISOString())
		const scaled = <A extends object>(value: A, keys: ReadonlyArray<keyof A>): A =>
			scale === 1 ? value : { ...value, ...Object.fromEntries(keys.map((k) => [k, Math.round((value[k] as number) * scale)])) }
		const slow = <A, E>(effect: Effect.Effect<A, E>) => roundTrip(read(effect))
		const workspace = yield* Ref.make<Workspace>({
			members: [
				{ id: me.id, name: me.name, kind: "person", email: me.email, role: "owner" },
				{ id: "marcus", name: "Marcus Adler", kind: "person", email: "marcus@larkspur.studio", role: "admin" },
				{ id: "priya", name: "Priya Qureshi", kind: "person", email: "priya@larkspur.studio", role: "member" },
				{ id: "lena", name: "Lena Virtanen", kind: "person", email: "lena@larkspur.studio", role: "member" },
				{ id: "tomas", name: "Tomás Ibáñez", kind: "person", email: "tomas@agency.example", role: "viewer" },
			],
			invitations: [{ id: "i1", email: "sam@larkspur.studio", role: "member", sent: "Sent 2 days ago by Sienna" }],
			keys: [
				{ id: "k1", name: "Web snippet", prefix: project.key.slice(0, 12), access: "write", created: "Created Mar 3 by Sienna", lastUsed: "Used 2 minutes ago" },
				{ id: "k2", name: "Nightly warehouse export", prefix: "lk_live_c21e", access: "read", created: "Created Jun 12 by Marcus", lastUsed: "Used 6 hours ago", expires: "Expires in 3 months" },
				{ id: "k3", name: "Old reporting script", prefix: "lk_live_77b0", access: "admin", created: "Created Jan 9 by Sienna", lastUsed: "Never used", expires: "Expired Nov 2", expired: true },
			],
			plan: { name: "Growth", amount: 1490, period: "yearly", seats: 10, renews: "March 3, 2027", status: "active" },
			invoices: [
				{ id: "in3", number: "INV-2026-0311", date: "Mar 3, 2026", description: "Growth plan, 10 seats, yearly", amount: 1490, status: "paid", href: "#invoice-2026-0311" },
				{ id: "in2", number: "INV-2025-0287", date: "Mar 3, 2025", description: "Growth plan, 6 seats, yearly", amount: 990, status: "paid", href: "#invoice-2025-0287" },
				{ id: "in1", number: "INV-2024-0144", date: "Mar 3, 2024", description: "Starter plan, yearly", amount: 290, status: "refunded", href: "#invoice-2024-0144" },
			],
			eventsThisMonth: live ? 4_812_330 * scale : 0,
		})
		const keys = yield* Ref.make(0)
		return Analytics.of({
			overview: ({ range, segment }) => slow(Effect.sync(() => {
				const o = overviewOf(range, today, segment, live)
				const dayKeys = ["visitors", "active", "signups", "revenue"] as const
				return scale === 1 ? o : {
					...o, days: o.days.map((d) => scaled(d, dayKeys)), previous: o.previous.map((d) => scaled(d, dayKeys)),
					totals: scaled(o.totals, dayKeys), previousTotals: scaled(o.previousTotals, dayKeys),
					pages: o.pages.map((p) => scaled(p, ["views", "visitors"])), sources: o.sources.map((s) => scaled(s, ["visitors", "signups"])),
				}
			})),
			funnels: ({ range, segment }) => slow(Effect.sync(() => {
				const f = funnelsOf(range, today, segment, live)
				return scale === 1 ? f : { ...f, steps: f.steps.map((s) => scaled(s, ["users"])), previous: f.previous.map((s) => scaled(s, ["users"])), cohorts: f.cohorts.map((c) => scaled(c, ["users"])) }
			})),
			events: ({ range, segment }) => slow(Effect.sync(() => eventsOf(range, today, segment, live).map((e) => scaled(e, ["count", "previous", "users"])))),
			event: (name, { range, segment }) => slow(Effect.gen(function* () {
				const detail = eventOf(name, range, today, segment, live, users, yield* now)
				if (detail === null) return yield* new AnalyticsNotFound({ what: `event ${name}` })
				return detail
			})),
			users: ({ query, page, pageSize, segment, sort }) => read(Effect.sync(() => {
				const needle = query.trim().toLowerCase()
				const matching = users
					.filter((u) => segment.every((f) => f.values.length === 0 || f.values.includes(u[f.dimension])))
					.filter((u) => needle === "" || `${u.name} ${u.email}`.toLowerCase().includes(needle))
				const sorted = [...matching].sort((a, b) => (sort === "revenue" || sort === "events" ? b[sort] - a[sort] : b[sort].localeCompare(a[sort])))
				const size = Math.max(1, Math.min(100, Math.floor(pageSize)))
				const start = (Math.max(1, Math.floor(page)) - 1) * size
				return { rows: sorted.slice(start, start + size), total: matching.length }
			})),
			user: (id) => read(Effect.gen(function* () {
				const user = users.find((u) => u.id === id)
				if (user === undefined) return yield* new AnalyticsNotFound({ what: `user ${id}` })
				return userDetailOf(user, yield* now)
			})),
			workspace: read(Ref.get(workspace)),
			invite: (email, role) => roundTrip(Effect.gen(function* () {
				const clean = email.trim().toLowerCase()
				const w = yield* Ref.get(workspace)
				if (w.members.some((m) => m.email?.toLowerCase() === clean)) return yield* new AnalyticsRefused({ reason: `${clean} is already in the workspace.` })
				if (w.members.filter((m) => m.role !== "viewer").length + w.invitations.length >= w.plan.seats && role !== "viewer") {
					return yield* new AnalyticsRefused({ reason: `All ${w.plan.seats} seats are taken. Invite them as a viewer, or add a seat.` })
				}
				yield* Ref.set(workspace, { ...w, invitations: [...w.invitations, { id: `i${w.invitations.length + 2}`, email: clean, role, sent: "Sent just now by Sienna" }] })
			})),
			setRole: (person, role) => roundTrip(Effect.gen(function* () {
				const w = yield* Ref.get(workspace)
				if (person === me.id) return yield* new AnalyticsRefused({ reason: "You can’t change your own role. Ask another owner." })
				yield* Ref.set(workspace, { ...w, members: w.members.map((m) => (m.id === person ? { ...m, role } : m)) })
			})),
			removeMember: (person) => roundTrip(Effect.gen(function* () {
				if (person === me.id) return yield* new AnalyticsRefused({ reason: "You can’t remove yourself. Transfer the workspace first." })
				yield* Ref.update(workspace, (w) => ({ ...w, members: w.members.filter((m) => m.id !== person) }))
			})),
			revokeInvitation: (id) => roundTrip(Ref.update(workspace, (w) => ({ ...w, invitations: w.invitations.filter((i) => i.id !== id) }))),
			createKey: (name, access, expires) => roundTrip(Effect.gen(function* () {
				const clean = name.trim()
				if (clean === "") return yield* new AnalyticsRefused({ reason: "Name the key after what uses it." })
				const n = yield* Ref.updateAndGet(keys, (k) => k + 1)
				const secret = `lk_live_${["9d4c", "1a7f", "e05b"][n % 3]}${"x7Kq2mP8vR3nW6yT1sL5hJ9gF4".slice(0, 24)}`
				yield* Ref.update(workspace, (w) => ({ ...w, keys: [{ id: `new${n}`, name: clean, prefix: secret.slice(0, 12), access, created: "Created just now by Sienna", lastUsed: "Never used",
					...(expires === "never" ? {} : { expires: `Expires in ${expires} days` }) }, ...w.keys] }))
				return secret
			})),
			revokeKey: (id) => roundTrip(Ref.update(workspace, (w) => ({ ...w, keys: w.keys.filter((k) => k.id !== id) }))),
			setCancelled: (cancelled) => roundTrip(Ref.update(workspace, (w) => {
				const { cancelsOn: _, ...plan } = w.plan
				return { ...w, plan: cancelled ? { ...plan, cancelsOn: plan.renews } : plan }
			})),
		})
	}))
}

const wantsFixture = (): "worst" | "empty" | undefined => {
	if (!import.meta.env.DEV || typeof location === "undefined") return undefined
	const fixture = new URLSearchParams(location.search).get("fixture")
	return fixture === "worst" || fixture === "empty" ? fixture : undefined
}

/** The implementation the app runs. Swap in your backend's Layer here. */
export const AnalyticsLive = Analytics.sample
