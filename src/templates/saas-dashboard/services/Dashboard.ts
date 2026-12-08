import { Context, Effect, Layer, Ref } from "effect"
import type { Invoice } from "../../../domain/Saas.ts"
import { sampleClock, timeZone } from "../../shared/clock.ts"
import { read, roundTrip, sampleTime, type Unreachable } from "../../shared/sample.ts"
import {
	type Activity,
	type Customer,
	type CustomerDetail,
	DashboardNotFound,
	DashboardRefused,
	type FailedPayment,
	me,
	type Note,
	type Notice,
	type Overview,
	type Settings,
} from "../domain/Dashboard.ts"
import type { DateRange } from "../../../dates/DateMath.ts"
import { activityOf, overviewOf, sampleCustomers, sampleNotices, worstCustomers, worstNotices } from "./seed.ts"
import { formatTime, isoDay } from "../../../domain/Time.ts"

// Every read and write the dashboard makes goes through this service. Queries and Commands capture
// it; no page names it. To use your backend, implement `Dashboard` over your API and point
// `DashboardLive` at your Layer.

/** Which sample the in-memory service starts from; tests provide `Layer.succeed(DashboardFixture, "worst")`. */
export const DashboardFixture: Context.Reference<"sample" | "worst" | "empty"> = Context.Reference<"sample" | "worst" | "empty">("dashboard/DashboardFixture", {
	defaultValue: () => "sample",
})

export interface RetryResult {
	readonly recovered: ReadonlyArray<string>
	readonly failed: ReadonlyArray<{ readonly id: string; readonly reason: string }>
}

export class Dashboard extends Context.Service<Dashboard, {
	readonly customers: Effect.Effect<ReadonlyArray<Customer>, Unreachable>
	readonly customer: (id: string) => Effect.Effect<CustomerDetail, DashboardNotFound | Unreachable>
	readonly overview: (range: DateRange) => Effect.Effect<Overview, Unreachable>
	readonly addNote: (customer: string, body: string) => Effect.Effect<Note, DashboardRefused>
	/** charges the failed payments again; a card that keeps failing stays failed, with why */
	readonly retryPayments: (ids: ReadonlyArray<string>) => Effect.Effect<RetryResult>
	readonly setCancelled: (customer: string, cancelled: boolean) => Effect.Effect<void, DashboardRefused>
	readonly notices: Effect.Effect<ReadonlyArray<Notice>, Unreachable>
	readonly markRead: (ids: ReadonlyArray<string>, read: boolean) => Effect.Effect<void>
	readonly settings: Effect.Effect<Settings, Unreachable>
	readonly saveProfile: (profile: { readonly name: string; readonly title: string; readonly zone: string }) => Effect.Effect<void, DashboardRefused>
	readonly setNotify: (keys: ReadonlyArray<string>, on: boolean) => Effect.Effect<void>
	readonly setDigest: (digest: string) => Effect.Effect<void>
	readonly invite: (email: string, role: string) => Effect.Effect<void, DashboardRefused>
	readonly setRole: (person: string, role: string) => Effect.Effect<void, DashboardRefused>
	readonly removeMember: (person: string) => Effect.Effect<void, DashboardRefused>
	readonly revokeInvitation: (id: string) => Effect.Effect<void>
	readonly resendInvitation: (id: string) => Effect.Effect<void>
}>()("dashboard/Dashboard") {
	/**
	 * The sample company, answering after a short wait so loading states show. `DashboardFixture`, or in
	 * development `?fixture=worst` or `?fixture=empty` in the page's URL, starts from the stress case or
	 * a company with no customers yet instead.
	 */
	static readonly sample = Layer.effect(Dashboard, Effect.gen(function* () {
		const time = yield* sampleTime
		const fixture = wantsFixture() ?? (yield* Effect.service(DashboardFixture))
		const moved = (c: Customer): Customer => ({
			...c, signedUp: time.instant(c.signedUp), lastActive: time.instant(c.lastActive),
			...(c.trialEnds === undefined ? {} : { trialEnds: time.instant(c.trialEnds) }),
		})
		const customers = yield* Ref.make<ReadonlyArray<Customer>>((fixture === "worst" ? worstCustomers : fixture === "empty" ? [] : sampleCustomers).map(moved))
		const notes = yield* Ref.make<Readonly<Record<string, ReadonlyArray<Note>>>>({
			"bluefin-analytics": [{ id: "seed-1", at: time.instant("2026-11-27T16:00:00.000Z"), author: "Marcus Chen", body: "Their data team moved to a homegrown tool. Champion is still with us; offer a usage review." }],
			"harbor-logistics": [{ id: "seed-2", at: time.instant("2026-11-30T09:40:00.000Z"), author: "Priya Bhatt", body: "Renewal signed for two years at the new seat count." }],
		})
		const extra = yield* Ref.make<Readonly<Record<string, ReadonlyArray<Activity>>>>({})
		const initialFailed = (yield* Ref.get(customers)).filter((c) => c.status === "past_due")
			.map((c, i): FailedPayment => ({ id: `pay-${c.id}`, customer: c.id, name: c.name, amount: c.mrr, number: `INV-2026-${String(1180 + i).padStart(4, "0")}` }))
		const failed = yield* Ref.make<ReadonlyArray<FailedPayment>>(initialFailed)
		const notices = yield* Ref.make<ReadonlyArray<Notice>>((fixture === "worst" ? worstNotices : fixture === "empty" ? [] : sampleNotices).map((n) => ({ ...n, at: time.instant(n.at) })))
		const settings = yield* Ref.make<Settings>({
			profile: { id: me.id, name: me.name, title: me.title, email: me.email, zone: timeZone },
			notify: ["payment:email", "payment:app", "risk:app", "risk:email", "mention:app", "mention:email", "signup:app"],
			digest: "daily",
			members: [
				{ id: me.id, name: me.name, kind: "person", email: me.email, role: "owner" },
				{ id: "marcus", name: "Marcus Chen", kind: "person", email: "marcus@tallyhawk.example", role: "admin" },
				{ id: "priya", name: "Priya Bhatt", kind: "person", email: "priya@tallyhawk.example", role: "member" },
				{ id: "lena", name: "Lena Hartmann", kind: "person", email: "lena@tallyhawk.example", role: "member" },
				...(fixture === "worst" ? [
					{ id: "aleksandra", name: "Aleksandra Wiśniewska-Kowalczyk", kind: "person" as const, email: "bartholomew.fitzgerald@northwind-industries-holdings.example.com", role: "admin" },
					{ id: "j", name: "J", kind: "person" as const, email: "a@b.test", role: "member" },
					{ id: "noor", name: "نور الهدى عبد الرحمن", kind: "person" as const, email: "noor@tallyhawk.example", role: "member" },
				] : []),
			],
			invitations: [{ id: "inv-1", email: "sam@tallyhawk.example", role: "member", sent: "Sent Nov 27 by Ada" }, ...(fixture === "worst" ? [{ id: "inv-2", email: "first.last+billing-notifications@example.com", role: "admin", sent: "Sent Nov 2 by Christopher Alexander Montgomery III · expired 12 days ago" }] : [])],
		})
		const now = Effect.map(sampleClock, (ms) => new Date(ms).toISOString())
		const today = Effect.map(sampleClock, (ms) =>
			isoDay(ms, timeZone))
		const find = (id: string) => Effect.flatMap(Ref.get(customers), (list) => {
			const found = list.find((c) => c.id === id)
			return found === undefined ? Effect.fail(new DashboardNotFound({ what: id })) : Effect.succeed(found)
		})
		const log = (customer: string, item: Omit<Activity, "id" | "at">) => Effect.flatMap(now, (at) =>
			Ref.update(extra, (all) => ({ ...all, [customer]: [{ ...item, id: `${customer}-${at}-${item.kind}`, at }, ...(all[customer] ?? [])] })))
		const long = (iso: string) => formatTime(iso, { locale: "en-US" }, { month: "long", day: "numeric", year: "numeric", timeZone })
		const short = (iso: string) => formatTime(iso, { locale: "en-US" }, { month: "short", day: "numeric", year: "numeric", timeZone })
		const updateCustomer = (id: string, f: (c: Customer) => Customer) => Ref.update(customers, (list) => list.map((c) => (c.id === id ? f(c) : c)))
		return Dashboard.of({
			customers: read(Ref.get(customers)),
			customer: (id) => read(Effect.gen(function* () {
				const c = yield* find(id)
				const stamp = yield* now
				const failedNow = (yield* Ref.get(failed)).some((f) => f.customer === id)
				const invoices: ReadonlyArray<Invoice> = c.status === "trial" ? [] : Array.from({ length: 6 }, (_, m) => {
					const date = new Date(Date.parse(stamp) - (m * 30 + 4) * 86_400_000).toISOString()
					return {
						id: `${id}-inv-${m}`, number: `INV-2026-${String(900 - m * 37 + id.length).padStart(4, "0")}`, date: short(date),
						description: `${c.plan} plan, ${c.seats} seats, monthly`, amount: m === 0 ? c.mrr : c.mrrBefore, status: m === 0 && failedNow ? "failed" as const : "paid" as const, href: "#invoice",
					}
				}).filter((invoice, m) => m === 0 || Date.parse(c.signedUp) < Date.parse(stamp) - (m * 30 + 4) * 86_400_000 || invoice.amount < 0)
				const renews = new Date(Date.parse(stamp) + 26 * 86_400_000).toISOString()
				return {
					customer: c,
					activity: [...((yield* Ref.get(extra))[id] ?? []), ...activityOf(c)],
					notes: (yield* Ref.get(notes))[id] ?? [],
					plan: {
						name: c.plan, amount: c.mrr, period: "monthly" as const, seats: c.seats, renews: long(c.trialEnds ?? renews),
						status: c.status === "trial" ? "trialing" as const : c.status === "past_due" ? "past_due" as const : "active" as const,
						...(c.status === "cancelling" ? { cancelsOn: long(renews) } : {}),
					},
					invoices,
					card: c.status === "trial" ? null : { brand: "Card", last4: String(4000 + ((id.length * 373) % 5999)).slice(-4), expires: "08/28" },
				}
			})),
			overview: (range) => read(Effect.gen(function* () {
				const list = yield* Ref.get(customers)
				const paying = list.filter((c) => c.status !== "trial")
				const total = paying.reduce((s, c) => s + c.mrr, 0)
				return { ...overviewOf(range, yield* today, total, paying.length), failed: yield* Ref.get(failed) }
			})),
			addNote: (customer, body) => roundTrip(Effect.gen(function* () {
				yield* find(customer).pipe(Effect.mapError(() => new DashboardRefused({ reason: "This account no longer exists." })))
				const text = body.trim()
				if (text === "") return yield* Effect.fail(new DashboardRefused({ reason: "Write something first." }))
				if (text.length > 2000) return yield* Effect.fail(new DashboardRefused({ reason: "Notes can be up to 2,000 characters." }))
				const note: Note = { id: `note-${yield* sampleClock}`, at: yield* now, author: me.name, body: text }
				yield* Ref.update(notes, (all) => ({ ...all, [customer]: [note, ...(all[customer] ?? [])] }))
				return note
			})),
			retryPayments: (ids) => roundTrip(roundTrip(Effect.gen(function* () {
				const list = (yield* Ref.get(failed)).filter((f) => ids.includes(f.id))
				// the sample's one stubborn card: its account's card expired
				const stubborn = (f: FailedPayment) => f.customer === "meridian-legal"
				const recovered = list.filter((f) => !stubborn(f))
				yield* Ref.update(failed, (all) => all.filter((f) => !recovered.some((r) => r.id === f.id)))
				for (const f of recovered) {
					yield* updateCustomer(f.customer, (c) => ({ ...c, status: "active", health: Math.min(100, c.health + 8) }))
					yield* log(f.customer, { kind: "payment", text: "Payment recovered on retry" })
				}
				return { recovered: recovered.map((f) => f.id), failed: list.filter(stubborn).map((f) => ({ id: f.id, reason: `${f.name}’s card expired. Ask them to update it.` })) }
			}))),
			setCancelled: (customer, cancelled) => roundTrip(Effect.gen(function* () {
				const c = yield* find(customer).pipe(Effect.mapError(() => new DashboardRefused({ reason: "This account no longer exists." })))
				if (c.status === "trial") return yield* Effect.fail(new DashboardRefused({ reason: "A trial ends on its own; there’s nothing to cancel." }))
				yield* updateCustomer(customer, (x) => ({ ...x, status: cancelled ? "cancelling" : "active" }))
				yield* log(customer, { kind: cancelled ? "downgrade" : "upgrade", text: cancelled ? "Set to cancel at the end of the period" : "Kept the plan instead of cancelling" })
			})),
			notices: read(Ref.get(notices)),
			markRead: (ids, read) => roundTrip(Ref.update(notices, (list) => list.map((n) => (ids.includes(n.id) ? { ...n, read } : n)))),
			settings: read(Ref.get(settings)),
			saveProfile: (profile) => roundTrip(Effect.gen(function* () {
				if (profile.name.trim() === "") return yield* Effect.fail(new DashboardRefused({ reason: "Your name can’t be empty." }))
				yield* Ref.update(settings, (s) => ({ ...s, profile: { ...s.profile, ...profile, name: profile.name.trim(), title: profile.title.trim() } }))
			})),
			setNotify: (keys, on) => roundTrip(Ref.update(settings, (s) => ({ ...s, notify: on ? [...new Set([...s.notify, ...keys])] : s.notify.filter((k) => !keys.includes(k)) }))),
			setDigest: (digest) => roundTrip(Ref.update(settings, (s) => ({ ...s, digest }))),
			invite: (email, role) => roundTrip(Effect.gen(function* () {
				const s = yield* Ref.get(settings)
				const address = email.trim().toLowerCase()
				if (s.members.some((m) => m.email === address)) return yield* Effect.fail(new DashboardRefused({ reason: `${address} is already on the team.` }))
				if (s.invitations.some((i) => i.email === address)) return yield* Effect.fail(new DashboardRefused({ reason: `${address} already has an invitation.` }))
				yield* Ref.set(settings, { ...s, invitations: [...s.invitations, { id: `inv-${yield* sampleClock}`, email: address, role, sent: "Sent just now by Ada" }] })
			})),
			setRole: (person, role) => roundTrip(Effect.gen(function* () {
				if (person === me.id) return yield* Effect.fail(new DashboardRefused({ reason: "You can’t change your own role." }))
				yield* Ref.update(settings, (s) => ({ ...s, members: s.members.map((m) => (m.id === person ? { ...m, role } : m)) }))
			})),
			removeMember: (person) => roundTrip(Effect.gen(function* () {
				if (person === me.id) return yield* Effect.fail(new DashboardRefused({ reason: "You can’t remove yourself. Ask another owner." }))
				yield* Ref.update(settings, (s) => ({ ...s, members: s.members.filter((m) => m.id !== person) }))
			})),
			resendInvitation: (id) => roundTrip(Ref.update(settings, (s) => ({ ...s, invitations: s.invitations.map((inv) => (inv.id === id ? { ...inv, sent: "Sent just now by Ada" } : inv)) }))),
			revokeInvitation: (id) => roundTrip(Ref.update(settings, (s) => ({ ...s, invitations: s.invitations.filter((i) => i.id !== id) }))),
		})
	}))
}

const wantsFixture = (): "worst" | "empty" | undefined => {
	if (!import.meta.env.DEV || typeof location === "undefined") return undefined
	const fixture = new URLSearchParams(location.search).get("fixture")
	return fixture === "worst" || fixture === "empty" ? fixture : undefined
}

/** The Layer every query and Command uses. Point it at your own implementation. */
export const DashboardLive = Dashboard.sample
