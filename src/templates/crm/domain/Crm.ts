import { Query } from "effect/ui"
import { Schema } from "effect"
import type { Item, Property } from "../../../domain/Record.ts"
import { defaultView, SavedView, Value, View } from "../../../domain/Record.ts"
import { IsoDate } from "../../../dates/DateMath.ts"

// The CRM's nouns. Companies, people and deals all point at each other: a person works at a
// company, a deal is with a company and has contacts. Touches (emails, calls, meetings, notes and
// stage changes) are the memory of each relationship, and every deal carries its next step. Stages,
// their odds and the team are configuration the app owns; change them here and the board, the
// table, the reports and the pickers follow.

export const Stage = /* @__PURE__ */ Schema.Literals(["lead", "qualified", "proposal", "negotiation", "won", "lost"])
export type Stage = typeof Stage.Type

/** The stages in pipeline order, with the odds a deal in each one closes. */
export const stages: ReadonlyArray<{ readonly value: Stage; readonly label: string; readonly odds: number; readonly open: boolean }> = [
	{ value: "lead", label: "Lead", odds: 0.1, open: true },
	{ value: "qualified", label: "Qualified", odds: 0.25, open: true },
	{ value: "proposal", label: "Proposal", odds: 0.5, open: true },
	{ value: "negotiation", label: "Negotiation", odds: 0.75, open: true },
	{ value: "won", label: "Won", odds: 1, open: false },
	{ value: "lost", label: "Lost", odds: 0, open: false },
]
export const stageOf = (value: string) => stages.find((s) => s.value === value)
export const stageLabel = (value: string) => stageOf(value)?.label ?? value
export const isOpen = (stage: Stage) => stageOf(stage)?.open === true

export const Source = /* @__PURE__ */ Schema.Literals(["inbound", "outbound", "referral", "partner", "expansion"])
export type Source = typeof Source.Type
export const sources: ReadonlyArray<{ readonly value: Source; readonly label: string }> = [
	{ value: "inbound", label: "Inbound" },
	{ value: "outbound", label: "Outbound" },
	{ value: "referral", label: "Referral" },
	{ value: "partner", label: "Partner" },
	{ value: "expansion", label: "Expansion" },
]

export const Company = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	domain: Schema.String,
	industry: Schema.String,
	/** what enrichment found; null until it has */
	employees: Schema.NullOr(Schema.Number),
	location: Schema.NullOr(Schema.String),
	/** yearly revenue in dollars, from enrichment */
	revenue: Schema.NullOr(Schema.Number),
	founded: Schema.NullOr(Schema.Number),
	owner: Schema.String,
	about: Schema.String,
})
export type Company = typeof Company.Type

export const Person = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	title: Schema.String,
	email: Schema.String,
	phone: Schema.NullOr(Schema.String),
	company: Schema.NullOr(Schema.String),
	owner: Schema.String,
	/** an ISO time, from the newest touch */
	lastTouch: Schema.NullOr(Schema.String),
})
export type Person = typeof Person.Type

export const NextStep = /* @__PURE__ */ Schema.Struct({ text: Schema.String, due: Schema.NullOr(IsoDate) })
export type NextStep = typeof NextStep.Type

export const Deal = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	company: Schema.String,
	contacts: Schema.Array(Schema.String),
	owner: Schema.String,
	stage: Stage,
	/** a year's contract value in dollars; null until it's known */
	amount: Schema.NullOr(Schema.Number),
	/** the day it's expected to close, or the day it closed */
	closeDate: IsoDate,
	createdAt: Schema.String,
	/** an ISO time once it's won or lost */
	closedAt: Schema.NullOr(Schema.String),
	source: Source,
	nextStep: Schema.NullOr(NextStep),
	lostReason: Schema.NullOr(Schema.String),
})
export type Deal = typeof Deal.Type

export const TouchKind = /* @__PURE__ */ Schema.Literals(["email", "call", "meeting", "note", "stage"])
export type TouchKind = typeof TouchKind.Type

/** One thing that happened with a customer: what the timeline, the inbox and "last touch" read. */
export const Touch = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	kind: TouchKind,
	at: Schema.String,
	/** the teammate who logged it */
	actor: Schema.String,
	deal: Schema.NullOr(Schema.String),
	company: Schema.NullOr(Schema.String),
	people: Schema.Array(Schema.String),
	subject: Schema.String,
	body: Schema.String,
	/** an email's way: from the customer, or to them */
	direction: Schema.optional(Schema.Literals(["in", "out"])),
	/** a call's or meeting's length */
	minutes: Schema.optional(Schema.Number),
	/** a stage change */
	from: Schema.optional(Stage),
	to: Schema.optional(Stage),
})
export type Touch = typeof Touch.Type

export const Task = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	title: Schema.String,
	due: IsoDate,
	done: Schema.Boolean,
	owner: Schema.String,
	deal: Schema.NullOr(Schema.String),
	person: Schema.NullOr(Schema.String),
})
export type Task = typeof Task.Type

export const DealDetail = /* @__PURE__ */ Schema.Struct({
	deal: Deal,
	company: Schema.NullOr(Company),
	contacts: Schema.Array(Person),
	/** newest first */
	touches: Schema.Array(Touch),
	tasks: Schema.Array(Task),
})
export type DealDetail = typeof DealDetail.Type

export const CompanyDetail = /* @__PURE__ */ Schema.Struct({
	company: Company,
	people: Schema.Array(Person),
	deals: Schema.Array(Deal),
	touches: Schema.Array(Touch),
})
export type CompanyDetail = typeof CompanyDetail.Type

export const PersonDetail = /* @__PURE__ */ Schema.Struct({
	person: Person,
	company: Schema.NullOr(Company),
	deals: Schema.Array(Deal),
	touches: Schema.Array(Touch),
	tasks: Schema.Array(Task),
})
export type PersonDetail = typeof PersonDetail.Type

/** A deal to create: what the quick-add form asks for. A new company is made by name. */
export const NewDeal = /* @__PURE__ */ Schema.Struct({
	name: Schema.String,
	company: Schema.Union([Schema.TaggedStruct("Existing", { id: Schema.String }), Schema.TaggedStruct("New", { name: Schema.String })]),
	stage: Stage,
	amount: Schema.NullOr(Schema.Number),
	closeDate: IsoDate,
	owner: Schema.String,
})
export type NewDeal = typeof NewDeal.Type

/** Something to log on the timeline. */
export const NewTouch = /* @__PURE__ */ Schema.Struct({
	kind: Schema.Literals(["email", "call", "meeting", "note"]),
	deal: Schema.NullOr(Schema.String),
	company: Schema.NullOr(Schema.String),
	people: Schema.Array(Schema.String),
	subject: Schema.String,
	body: Schema.String,
	minutes: Schema.optional(Schema.Number),
})
export type NewTouch = typeof NewTouch.Type

export const NewTask = /* @__PURE__ */ Schema.Struct({ title: Schema.String, due: IsoDate, deal: Schema.NullOr(Schema.String), person: Schema.NullOr(Schema.String) })
export type NewTask = typeof NewTask.Type

/** One field change on one record. */
export const RecordKind = /* @__PURE__ */ Schema.Literals(["deal", "company", "person"])
export type RecordKind = typeof RecordKind.Type
export const CrmEdit = /* @__PURE__ */ Schema.Struct({ kind: RecordKind, id: Schema.String, key: Schema.String, value: Value })
export type CrmEdit = typeof CrmEdit.Type

/** A person from an import, as mapped: only the name is required. */
export const ImportRow = /* @__PURE__ */ Schema.Struct({
	name: Schema.String,
	email: Schema.String,
	title: Schema.String,
	phone: Schema.String,
	company: Schema.String,
})
export type ImportRow = typeof ImportRow.Type
export const ImportResult = /* @__PURE__ */ Schema.Struct({ created: Schema.Number, companies: Schema.Number, duplicates: Schema.Number })
export type ImportResult = typeof ImportResult.Type

/** A saved view to store: a new one (id null) or a change to an existing one. */
export const ViewDraft = /* @__PURE__ */ Schema.Struct({ id: Schema.NullOr(Schema.String), label: Schema.String, view: View })
export type ViewDraft = typeof ViewDraft.Type

export class CrmNotFound extends Schema.TaggedError<CrmNotFound>()("CrmNotFound", { kind: RecordKind, id: Schema.String }) {}

/** The backend refused a change: `reason` is the sentence to show. */
export class CrmRefused extends Schema.TaggedError<CrmRefused>()("CrmRefused", { reason: Schema.String }) {}

/** Every query of CRM records carries this tag; a write invalidates it. */
export const CrmTag = Query.Tag("crm/records")
export const ViewsTag = Query.Tag("crm/views")

// --- the team ------------------------------------------------------------------------------------

export const team = [
	{ id: "jordan", name: "Jordan Ellis", title: "Account executive" },
	{ id: "priya", name: "Priya Raman", title: "Account executive" },
	{ id: "marcus", name: "Marcus Webb", title: "Senior account executive" },
	{ id: "sofia", name: "Sofia Alvarez", title: "Sales development" },
	{ id: "kenji", name: "Kenji Watanabe", title: "Head of sales" },
] as const

/** The person using the app. With sign-in, this comes from the session. */
export const me = team[0]

export const teammate = (id: string) => team.find((t) => t.id === id)
export const teammateName = (id: string) => teammate(id)?.name ?? "Someone"

const ownerOptions = team.map((t) => ({ value: t.id, label: t.name, glyph: { _tag: "Person" as const, id: t.id, name: t.name, agent: false } }))
const stageTone = { lead: "gray", qualified: "blue", proposal: "indigo", negotiation: "orange", won: "green", lost: "red" } as const
const stageOptions = stages.map((s) => ({ value: s.value, label: s.label, tone: stageTone[s.value] }))
const money = { style: "currency", currency: "USD", decimals: 0 } as const

/** The fields a deal shows on the board, the table and its page. Company is filled per render. */
export const dealFields = (companies: ReadonlyArray<Company>): ReadonlyArray<Property> => [
	{ key: "stage", label: "Stage", kind: "select", options: stageOptions },
	{ key: "amount", label: "Amount", kind: "number", format: money, empty: "No amount", emptyAs: "dash" },
	{ key: "company", label: "Company", kind: "select", options: companies.map((c) => ({ value: c.id, label: c.name })), readOnly: "A deal stays with its company" },
	{ key: "owner", label: "Owner", kind: "person", options: ownerOptions },
	{ key: "closeDate", label: "Close date", kind: "date" },
	{ key: "weighted", label: "Weighted", kind: "number", format: money, readOnly: "Amount times the stage's odds", emptyAs: "dash" },
	{ key: "source", label: "Source", kind: "select", options: sources.map((s) => ({ ...s, tone: "gray" as const })) },
	{ key: "nextStep", label: "Next step", kind: "text", empty: "No next step", emptyAs: "dash" },
	{ key: "lastTouch", label: "Last touch", kind: "date", readOnly: "From the newest email, call or meeting", emptyAs: "dash" },
]

export const companyFields: ReadonlyArray<Property> = [
	{ key: "domain", label: "Domain", kind: "url" },
	{ key: "industry", label: "Industry", kind: "text" },
	{ key: "employees", label: "Employees", kind: "number", format: { style: "integer" }, emptyAs: "dash" },
	{ key: "location", label: "Headquarters", kind: "text", emptyAs: "dash" },
	{ key: "revenue", label: "Annual revenue", kind: "number", format: { style: "currency", currency: "USD", decimals: 0 }, emptyAs: "dash" },
	{ key: "founded", label: "Founded", kind: "text", emptyAs: "dash" },
	{ key: "owner", label: "Owner", kind: "person", options: ownerOptions },
	{ key: "openDeals", label: "Open deals", kind: "number", format: money, readOnly: "The sum of its open deals", emptyAs: "dash" },
	{ key: "people", label: "People", kind: "number", format: { style: "integer" }, readOnly: "Counted from its people" },
]

export const personFields = (companies: ReadonlyArray<Company>): ReadonlyArray<Property> => [
	{ key: "role", label: "Job title", kind: "text", emptyAs: "dash" },
	{ key: "company", label: "Company", kind: "select", options: companies.map((c) => ({ value: c.id, label: c.name })), empty: "No company" },
	{ key: "email", label: "Email", kind: "email" },
	{ key: "phone", label: "Phone", kind: "phone", emptyAs: "dash" },
	{ key: "owner", label: "Owner", kind: "person", options: ownerOptions },
	{ key: "lastTouch", label: "Last touch", kind: "date", readOnly: "From the newest email, call or meeting", emptyAs: "dash" },
]

/** What enrichment fills, so the page can say where a value came from. */
export const enrichedKeys = ["employees", "location", "revenue", "founded", "industry"] as const

// --- records for the record views ------------------------------------------------------------------

/** The odds-weighted amount of a deal: what it's worth to the forecast. */
export const weighted = (deal: Pick<Deal, "amount" | "stage">) => (deal.amount ?? 0) * (stageOf(deal.stage)?.odds ?? 0)

export const dealItem = (deal: Deal, href: string, lastTouch: string | null): Item => ({
	id: deal.id,
	title: deal.name,
	href,
	values: {
		stage: deal.stage,
		amount: deal.amount,
		company: deal.company,
		owner: deal.owner,
		closeDate: deal.closeDate,
		weighted: isOpen(deal.stage) ? Math.round(weighted(deal)) : null,
		source: deal.source,
		nextStep: deal.nextStep?.text ?? null,
		lastTouch: lastTouch?.slice(0, 10) ?? null,
	},
})

export const companyItem = (company: Company, href: string, deals: ReadonlyArray<Deal>, people: number): Item => {
	const open = deals.filter((d) => d.company === company.id && isOpen(d.stage)).reduce((sum, d) => sum + (d.amount ?? 0), 0)
	return {
		id: company.id,
		title: company.name,
		href,
		values: {
			domain: `https://${company.domain}`, industry: company.industry, employees: company.employees, location: company.location,
			revenue: company.revenue, founded: company.founded === null ? null : String(company.founded), owner: company.owner, openDeals: open === 0 ? null : open, people,
		},
		cells: Object.fromEntries(enrichedKeys.map((key) => [key, { setBy: { label: "Enrichment", agent: true } }])),
	}
}

export const personItem = (person: Person, href: string): Item => ({
	id: person.id,
	title: person.name,
	href,
	values: { role: person.title, company: person.company, email: person.email, phone: person.phone, owner: person.owner, lastTouch: person.lastTouch?.slice(0, 10) ?? null },
})

/** The deals table's saved views, before anyone saves their own. */
const widths = { stage: 130, amount: 120, company: 190, owner: 160, closeDate: 120, weighted: 120, source: 120, nextStep: 240, lastTouch: 120 }

export const startingViews = (): ReadonlyArray<SavedView> => [
	{ id: "open", label: "Open deals", view: defaultView("table", {
		filter: { match: "all", conditions: [{ key: "stage", op: "isNot", value: ["won", "lost"] }] },
		sort: [{ key: "closeDate", direction: "asc" }], widths,
	}) },
	{ id: "mine", label: "My deals", view: defaultView("table", {
		filter: { match: "all", conditions: [{ key: "owner", op: "is", value: [me.id] }, { key: "stage", op: "isNot", value: ["won", "lost"] }] },
		sort: [{ key: "amount", direction: "desc" }], widths,
	}) },
	{ id: "big", label: "Over $50K", view: defaultView("table", {
		filter: { match: "all", conditions: [{ key: "amount", op: "gte", value: 50000 }, { key: "stage", op: "isNot", value: ["won", "lost"] }] },
		sort: [{ key: "amount", direction: "desc" }], widths,
	}) },
	{ id: "won", label: "Won", view: defaultView("table", {
		filter: { match: "all", conditions: [{ key: "stage", op: "is", value: ["won"] }] },
		sort: [{ key: "closeDate", direction: "desc" }], widths,
		hidden: ["weighted", "nextStep"],
	}) },
	{ id: "all", label: "All deals", view: defaultView("table", { sort: [{ key: "closeDate", direction: "desc" }], widths }) },
]

export { SavedView }
