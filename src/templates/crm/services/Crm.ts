import { Context, Effect, Layer, Ref } from "effect"
import type { SavedView, Value } from "../../../domain/Record.ts"
import { addDays, epochDay } from "../../../dates/DateMath.ts"
import { sampleClock, sampleNow, timeZone } from "../../shared/clock.ts"
import { read, roundTrip, sampleFixture, sampleTime, type Unreachable } from "../../shared/sample.ts"
import {
	type Company,
	type CompanyDetail,
	type CrmEdit,
	CrmNotFound,
	CrmRefused,
	type Deal,
	type DealDetail,
	type ImportResult,
	type ImportRow,
	isOpen,
	me,
	type NewDeal,
	type NewTask,
	type NewTouch,
	type Person,
	type PersonDetail,
	Stage,
	stageLabel,
	type Task,
	type Touch,
	type ViewDraft,
} from "../domain/Crm.ts"
import { type CrmState, emptyState, seedState, worstState } from "./seed.ts"
import { formatTime, isoDay } from "../../../domain/Time.ts"

// Every read and write the CRM makes goes through this service. Queries and Commands capture it;
// no page names it. To use your backend, implement `Crm` (over HTTP, a sync engine, a database
// client) and point `CrmLive` at your Layer. The backend knows who is signed in, so writes don't say
// who made them; the sample service writes as `me`.

/** Which sample the in-memory service starts from; tests provide `Layer.succeed(CrmFixture, "worst")`. */
export const CrmFixture: Context.Reference<"sample" | "worst" | "empty"> = Context.Reference<"sample" | "worst" | "empty">("crm/CrmFixture", {
	defaultValue: () => "sample",
})

export class Crm extends Context.Service<Crm, {
	readonly deals: Effect.Effect<ReadonlyArray<Deal>, Unreachable>
	readonly deal: (id: string) => Effect.Effect<DealDetail, CrmNotFound | Unreachable>
	readonly companies: Effect.Effect<ReadonlyArray<Company>, Unreachable>
	readonly company: (id: string) => Effect.Effect<CompanyDetail, CrmNotFound | Unreachable>
	readonly people: Effect.Effect<ReadonlyArray<Person>, Unreachable>
	readonly person: (id: string) => Effect.Effect<PersonDetail, CrmNotFound | Unreachable>
	/** every email logged, newest first */
	readonly emails: Effect.Effect<ReadonlyArray<Touch>, Unreachable>
	readonly tasks: Effect.Effect<ReadonlyArray<Task>, Unreachable>
	/** changes one field of a deal, company or person */
	readonly update: (edit: CrmEdit) => Effect.Effect<void, CrmRefused | CrmNotFound>
	readonly createDeal: (deal: NewDeal) => Effect.Effect<Deal, CrmRefused>
	readonly log: (touch: NewTouch) => Effect.Effect<Touch, CrmRefused>
	readonly createTask: (task: NewTask) => Effect.Effect<Task, CrmRefused>
	readonly setTaskDone: (id: string, done: boolean) => Effect.Effect<void, CrmNotFound>
	/** adds people, and companies for names it doesn't know; an email already on file is skipped */
	readonly importPeople: (rows: ReadonlyArray<ImportRow>) => Effect.Effect<ImportResult, CrmRefused>
	readonly views: Effect.Effect<ReadonlyArray<SavedView>, Unreachable>
	readonly saveView: (draft: ViewDraft) => Effect.Effect<SavedView>
	readonly deleteView: (id: string) => Effect.Effect<void>
}>()("crm/Crm") {
	/**
	 * An in-memory book of business with a short delay on every call. It enforces two rules, as a
	 * backend would: a deal can't be Won without an amount, and every deal belongs to a company.
	 * `CrmFixture`, or in development `?fixture=worst` or `?fixture=empty` in the page's URL, starts
	 * from the stress case or an empty workspace instead.
	 */
	static readonly sample = Layer.effect(Crm, Effect.gen(function* () {
		const sample = yield* sampleTime
		// dates move to the reader's today, not UTC's, so "due today" is today where they are
		const localToday = isoDay(yield* sampleClock, timeZone)
		const time = { instant: sample.instant, day: (date: string) => addDays(localToday, epochDay(date.slice(0, 10)) - epochDay(sampleNow.slice(0, 10))) + date.slice(10) }
		const fixture = sampleFixture() ?? (yield* Effect.service(CrmFixture))
		const state = yield* Ref.make<CrmState>(fixture === "worst" ? worstState(time) : fixture === "empty" ? emptyState() : seedState(time))
		const ids = yield* Ref.make(0)
		const now = Effect.map(sampleClock, (ms) => new Date(ms).toISOString())
		const today = Effect.map(sampleClock, (ms) => isoDay(ms, timeZone))
		const freshId = (prefix: string) => Effect.map(Ref.updateAndGet(ids, (n) => n + 1), (n) => `${prefix}-${n}`)
		const get = Ref.get(state)
		const findDeal = (id: string) => Effect.flatMap(get, (s) => {
			const deal = s.deals.find((d) => d.id === id)
			return deal === undefined ? Effect.fail(new CrmNotFound({ kind: "deal", id })) : Effect.succeed(deal)
		})
		const touchesOf = (s: CrmState, test: (t: Touch) => boolean) => s.touches.filter(test)
		const record = (entry: Omit<Touch, "id" | "at" | "actor">) => Effect.gen(function* () {
			const touch: Touch = { id: yield* freshId("touch"), at: yield* now, actor: me.id, ...entry }
			yield* Ref.update(state, (s) => ({
				...s,
				touches: [touch, ...s.touches],
				people: entry.kind === "stage" ? s.people : s.people.map((p) => (touch.people.includes(p.id) ? { ...p, lastTouch: touch.at } : p)),
			}))
			return touch
		})
		const updateDeal = (deal: Deal, key: string, value: Value) => Effect.gen(function* () {
			let changed: Deal
			switch (key) {
				case "stage": {
					const stage = String(value)
					if (!(Stage.literals as ReadonlyArray<string>).includes(stage)) return yield* new CrmRefused({ reason: `${stage} isn't a stage.` })
					if (stage === "won" && (deal.amount === null || deal.amount <= 0)) {
						return yield* new CrmRefused({ reason: `Add an amount to ${deal.name} before marking it Won.` })
					}
					const to = stage as Stage
					if (to === deal.stage) return
					const closing = !isOpen(to)
					changed = { ...deal, stage: to, closedAt: closing ? yield* now : null, closeDate: closing ? yield* today : deal.closeDate,
						lostReason: to === "lost" ? deal.lostReason : null, nextStep: closing ? null : deal.nextStep }
					yield* record({ kind: "stage", deal: deal.id, company: deal.company, people: deal.contacts, subject: "Stage changed", body: "", from: deal.stage, to })
					break
				}
				case "title":
				case "name": {
					const name = String(value ?? "").trim()
					if (name === "") return yield* new CrmRefused({ reason: "A deal needs a name." })
					changed = { ...deal, name }
					break
				}
				case "amount":
					if (value !== null && (typeof value !== "number" || value < 0)) return yield* new CrmRefused({ reason: "An amount is a number of dollars, zero or more." })
					changed = { ...deal, amount: value }
					break
				case "owner": changed = { ...deal, owner: String(value ?? me.id) }; break
				case "closeDate":
					if (typeof value !== "string" || value === "") return yield* new CrmRefused({ reason: "A deal needs a close date." })
					changed = { ...deal, closeDate: value.slice(0, 10) }
					break
				case "source": changed = { ...deal, source: String(value) as Deal["source"] }; break
				case "nextStep": {
					const text = String(value ?? "").trim()
					changed = { ...deal, nextStep: text === "" ? null : { text, due: deal.nextStep?.due ?? null } }
					break
				}
				case "nextStepDue": changed = { ...deal, nextStep: deal.nextStep === null ? null : { ...deal.nextStep, due: typeof value === "string" && value !== "" ? value.slice(0, 10) : null } }; break
				case "lostReason": changed = { ...deal, lostReason: typeof value === "string" && value.trim() !== "" ? value.trim() : null }; break
				case "contacts": changed = { ...deal, contacts: Array.isArray(value) ? value : [] }; break
				default: return yield* new CrmRefused({ reason: `A deal's ${key} can't be changed here.` })
			}
			yield* Ref.update(state, (s) => ({ ...s, deals: s.deals.map((d) => (d.id === deal.id ? changed : d)) }))
		})
		return Crm.of({
			deals: read(Effect.map(get, (s) => s.deals)),
			deal: (id) => read(Effect.gen(function* () {
				const deal = yield* findDeal(id)
				const s = yield* get
				return {
					deal,
					company: s.companies.find((c) => c.id === deal.company) ?? null,
					contacts: s.people.filter((p) => deal.contacts.includes(p.id)),
					touches: touchesOf(s, (t) => t.deal === id),
					tasks: s.tasks.filter((t) => t.deal === id),
				}
			})),
			companies: read(Effect.map(get, (s) => s.companies)),
			company: (id) => read(Effect.gen(function* () {
				const s = yield* get
				const company = s.companies.find((c) => c.id === id)
				if (company === undefined) return yield* new CrmNotFound({ kind: "company", id })
				return {
					company,
					people: s.people.filter((p) => p.company === id),
					deals: s.deals.filter((d) => d.company === id),
					touches: touchesOf(s, (t) => t.company === id),
				}
			})),
			people: read(Effect.map(get, (s) => s.people)),
			person: (id) => read(Effect.gen(function* () {
				const s = yield* get
				const person = s.people.find((p) => p.id === id)
				if (person === undefined) return yield* new CrmNotFound({ kind: "person", id })
				return {
					person,
					company: s.companies.find((c) => c.id === person.company) ?? null,
					deals: s.deals.filter((d) => d.contacts.includes(id)),
					touches: touchesOf(s, (t) => t.people.includes(id)),
					tasks: s.tasks.filter((t) => t.person === id),
				}
			})),
			emails: read(Effect.map(get, (s) => s.touches.filter((t) => t.kind === "email"))),
			tasks: read(Effect.map(get, (s) => s.tasks)),
			update: ({ kind, id, key, value }) => roundTrip(Effect.gen(function* () {
				if (kind === "deal") return yield* updateDeal(yield* findDeal(id), key, value)
				const s = yield* get
				if (kind === "company") {
					const company = s.companies.find((c) => c.id === id)
					if (company === undefined) return yield* new CrmNotFound({ kind, id })
					const name = key === "title" ? String(value ?? "").trim() : company.name
					if (name === "") return yield* new CrmRefused({ reason: "A company needs a name." })
					const changed: Company = key === "title" ? { ...company, name }
						: key === "owner" ? { ...company, owner: String(value) }
						: key === "industry" || key === "location" ? { ...company, [key]: value === null ? (key === "location" ? null : "") : String(value) }
						: key === "employees" || key === "revenue" ? { ...company, [key]: typeof value === "number" ? value : null }
						: key === "founded" ? { ...company, founded: Number.isFinite(Number.parseInt(String(value ?? ""), 10)) ? Number.parseInt(String(value), 10) : null }
						: key === "domain" ? { ...company, domain: String(value ?? "").replace(/^https?:\/\//u, "").replace(/\/$/u, "") }
						: company
					if (changed === company && key !== "title") return yield* new CrmRefused({ reason: `A company's ${key} can't be changed here.` })
					yield* Ref.set(state, { ...s, companies: s.companies.map((c) => (c.id === id ? changed : c)) })
					return
				}
				const person = s.people.find((p) => p.id === id)
				if (person === undefined) return yield* new CrmNotFound({ kind, id })
				if (key === "email" && !/^\S+@\S+\.\S+$/u.test(String(value ?? ""))) return yield* new CrmRefused({ reason: "That doesn’t look like an email address." })
				if ((key === "title" || key === "name") && String(value ?? "").trim() === "") return yield* new CrmRefused({ reason: "A person needs a name." })
				const changed: Person = key === "role" ? { ...person, title: String(value ?? "") }
					: key === "title" || key === "name" ? { ...person, name: String(value ?? "").trim() || person.name }
					: key === "company" ? { ...person, company: value === null ? null : String(value) }
					: key === "email" ? { ...person, email: String(value).trim() }
					: key === "phone" ? { ...person, phone: value === null || value === "" ? null : String(value) }
					: key === "owner" ? { ...person, owner: String(value) }
					: person
				yield* Ref.set(state, { ...s, people: s.people.map((p) => (p.id === id ? changed : p)) })
			})),
			createDeal: (draft) => roundTrip(Effect.gen(function* () {
				const name = draft.name.trim()
				if (name === "") return yield* new CrmRefused({ reason: "Give the deal a name." })
				if (draft.stage === "won" && (draft.amount === null || draft.amount <= 0)) return yield* new CrmRefused({ reason: "Add an amount before marking a deal Won." })
				const s = yield* get
				let companyId: string
				if (draft.company._tag === "Existing") {
					if (!s.companies.some((c) => c.id === (draft.company as { readonly id: string }).id)) return yield* new CrmRefused({ reason: "Pick a company for the deal." })
					companyId = draft.company.id
				} else {
					const companyName = draft.company.name.trim()
					if (companyName === "") return yield* new CrmRefused({ reason: "Pick a company for the deal." })
					const existing = s.companies.find((c) => c.name.toLowerCase() === companyName.toLowerCase())
					if (existing !== undefined) companyId = existing.id
					else {
						companyId = yield* freshId("co")
						const company: Company = { id: companyId, name: companyName, domain: `${companyName.toLowerCase().replace(/[^a-z0-9]+/gu, "")}.example`, industry: "", employees: null,
							location: null, revenue: null, founded: null, owner: draft.owner, about: "" }
						yield* Ref.update(state, (st) => ({ ...st, companies: [...st.companies, company] }))
					}
				}
				const at = yield* now
				const deal: Deal = { id: yield* freshId("deal"), name, company: companyId, contacts: [], owner: draft.owner, stage: draft.stage, amount: draft.amount,
					closeDate: draft.closeDate, createdAt: at, closedAt: isOpen(draft.stage) ? null : at, source: "inbound", nextStep: null, lostReason: null }
				yield* Ref.update(state, (st) => ({ ...st, deals: [deal, ...st.deals] }))
				yield* record({ kind: "note", deal: deal.id, company: companyId, people: [], subject: "Deal created", body: `Created in ${stageLabel(deal.stage)}.` })
				return deal
			})),
			log: (entry) => roundTrip(Effect.gen(function* () {
				if (entry.subject.trim() === "" && entry.body.trim() === "") return yield* new CrmRefused({ reason: "Write what happened before you log it." })
				return yield* record({ ...entry, subject: entry.subject.trim() || defaultSubject[entry.kind], body: entry.body.trim(), ...(entry.kind === "email" ? { direction: "out" as const } : {}) })
			})),
			createTask: (draft) => roundTrip(Effect.gen(function* () {
				const title = draft.title.trim()
				if (title === "") return yield* new CrmRefused({ reason: "Say what the task is." })
				const task: Task = { id: yield* freshId("task"), title, due: draft.due, done: false, owner: me.id, deal: draft.deal, person: draft.person }
				yield* Ref.update(state, (s) => ({ ...s, tasks: [...s.tasks, task] }))
				return task
			})),
			setTaskDone: (id, done) => roundTrip(Effect.gen(function* () {
				const s = yield* get
				if (!s.tasks.some((t) => t.id === id)) return yield* new CrmNotFound({ kind: "deal", id })
				yield* Ref.set(state, { ...s, tasks: s.tasks.map((t) => (t.id === id ? { ...t, done } : t)) })
			})),
			importPeople: (rows) => roundTrip(Effect.gen(function* () {
				if (rows.length === 0) return yield* new CrmRefused({ reason: "There are no rows to import." })
				let created = 0
				let companies = 0
				let duplicates = 0
				for (const row of rows) {
					const s = yield* get
					const email = row.email.trim().toLowerCase()
					if (email !== "" && s.people.some((p) => p.email.toLowerCase() === email)) {
						duplicates++
						continue
					}
					let company: string | null = null
					const companyName = row.company.trim()
					if (companyName !== "") {
						const existing = s.companies.find((c) => c.name.toLowerCase() === companyName.toLowerCase())
						if (existing !== undefined) company = existing.id
						else {
							company = yield* freshId("co")
							companies++
							yield* Ref.update(state, (st) => ({ ...st, companies: [...st.companies, { id: company!, name: companyName, domain: email.split("@")[1] ?? "", industry: "",
								employees: null, location: null, revenue: null, founded: null, owner: me.id, about: "" }] }))
						}
					}
					const person: Person = { id: yield* freshId("p"), name: row.name.trim(), title: row.title.trim(), email: row.email.trim(), phone: row.phone.trim() || null, company, owner: me.id, lastTouch: null }
					yield* Ref.update(state, (st) => ({ ...st, people: [...st.people, person] }))
					created++
				}
				return { created, companies, duplicates }
			})),
			views: read(Effect.map(get, (s) => s.views)),
			saveView: ({ id, label, view }) => roundTrip(Effect.gen(function* () {
				const all = (yield* get).views
				const existing = id === null ? undefined : all.find((v) => v.id === id)
				if (existing !== undefined) {
					const saved = { ...existing, label: label.trim() || existing.label, view }
					yield* Ref.update(state, (s) => ({ ...s, views: s.views.map((v) => (v.id === existing.id ? saved : v)) }))
					return saved
				}
				const slug = label.toLowerCase().replace(/[^a-z0-9]+/gu, "-").replace(/^-|-$/gu, "") || "view"
				const fresh = { id: all.some((v) => v.id === slug) ? `${slug}-${all.length + 1}` : slug, label: label.trim() || "Untitled view", view }
				yield* Ref.update(state, (s) => ({ ...s, views: [...s.views, fresh] }))
				return fresh
			})),
			deleteView: (id) => roundTrip(Ref.update(state, (s) => ({ ...s, views: s.views.filter((v) => v.id !== id) }))),
		})
	}))
}

const defaultSubject = { email: "Email", call: "Call", meeting: "Meeting", note: "Note" } as const

/** The implementation the app runs. Swap in your backend's Layer here. */
export const CrmLive = Crm.sample
