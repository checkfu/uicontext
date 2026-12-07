import { crmAssistant, crmMe } from "../domain/Base.ts"
import { defaultView, type Item, type Property, type SavedView, type Value } from "../../../domain/Record.ts"
import type { ConversationMessage } from "../../../Conversation.core.ts"
import type { ProposedChange } from "../../../domain/Proposal.ts"

// The sample base the in-memory service starts from: companies and the people at them, linked both
// ways. Every field kind shows up somewhere, and each table has saved views over several layouts, the
// companies' intake form among them. Delete this file once your backend serves real tables.

const owners = [
	{ value: "iris", label: "Iris Chen", glyph: { _tag: "Person", id: "iris", name: "Iris Chen", agent: false } },
	{ value: "theo", label: "Theo Robinson", glyph: { _tag: "Person", id: "theo", name: "Theo Robinson", agent: false } },
	{ value: "lena", label: "Lena Ortiz", glyph: { _tag: "Person", id: "lena", name: "Lena Ortiz", agent: false } },
	{ value: "relay", label: "Relay (agent)", glyph: { _tag: "Person", id: "relay", name: "Relay", agent: true } },
] as const

const stage: Property = {
	key: "stage",
	label: "Stage",
	kind: "select",
	options: [
		{ value: "lead", label: "Lead", tone: "gray" },
		{ value: "qualified", label: "Qualified", tone: "blue" },
		{ value: "proposal", label: "Proposal", tone: "purple" },
		{ value: "negotiation", label: "Negotiation", tone: "orange" },
		{ value: "won", label: "Won", tone: "green" },
		{ value: "lost", label: "Lost", tone: "red" },
	],
}

const companies = [
	["Morrow Studio", "Design", 28, "won", "iris", 48000, 1, 5, "morrow.example", "2027-01-14", "2026-11-24", true],
	["Fieldwork", "Software", 74, "negotiation", "theo", 126000, 0.7, 4, "fieldwork.example", "2026-12-18", "2026-11-23", true],
	["Common Thread", "Retail", 103, "proposal", "lena", 88000, 0.45, 3, "commonthread.example", "2027-02-03", "2026-11-22", false],
	["Northline", "Logistics", 0, "qualified", "relay", 0, 0.3, 2, "northline.example", null, "2026-11-21", false],
	["Pollen Labs", "Research", 16, "won", "iris", 32000, 1, 4, "pollen.example", "2026-12-09", "2026-11-20", true],
	["Paper Plane", "Education", 42, "lead", "theo", 21000, 0.1, 2, "paperplane.example", null, "2026-11-18", false],
	["Wayfinder", "Logistics", 210, "negotiation", "lena", 240000, 0.65, 5, "wayfinder.example", "2026-12-22", "2026-11-17", true],
	["Harbor & Pine", "Hospitality", 61, "lost", "theo", 54000, 0, 1, "harborpine.example", null, "2026-10-30", false],
	["Lumen Health", "Healthcare", 380, "proposal", "iris", 310000, 0.4, 3, "lumenhealth.example", "2027-03-01", "2026-11-25", true],
	["Brightwater", "Energy", 145, "qualified", "relay", 120000, 0.25, 3, "brightwater.example", null, "2026-11-19", false],
] as const

const contacts = [
	["Samira Desai", "c1", "VP Operations", "samira@fieldwork.example", "+1 415 555 0142", 5, "2026-11-23"],
	["Avery Grant", "c0", "Founder", "avery@morrow.example", "+1 212 555 0188", 4, "2026-11-24"],
	["Julian Rivera", "c5", "Head of IT", "julian@paperplane.example", "+44 20 7946 0123", 2, "2026-11-18"],
	["Sydney Hall", "c6", "COO", "sydney@wayfinder.example", "+1 312 555 0110", 5, "2026-11-17"],
	["Miles Park", "c4", "Research Lead", "miles@pollen.example", "+1 617 555 0133", 3, "2026-11-20"],
	["Iman Okafor", "c8", "CFO", "iman@lumenhealth.example", "+1 646 555 0177", 4, "2026-11-25"],
	["Grace Liu", "c1", "Engineering Manager", "grace@fieldwork.example", "+1 415 555 0168", 3, "2026-11-21"],
	["Owen Brooks", "c2", "Buyer", "owen@commonthread.example", "+1 503 555 0101", 2, "2026-11-22"],
	["Nadia Haddad", "c9", "Procurement", "nadia@brightwater.example", "+1 713 555 0119", 3, "2026-11-19"],
	["Lucas Meyer", "c3", "Founder", "lucas@northline.example", "+49 30 901820", 1, "2026-11-21"],
] as const

const companyIds = companies.map((_, i) => `c${i}`)
const contactIds = contacts.map((_, i) => `p${i}`)

export const companyFields: ReadonlyArray<Property> = [
	stage,
	{ key: "owner", label: "Owner", kind: "person", empty: "No owner", options: owners },
	{
		key: "industry",
		label: "Industry",
		kind: "select",
		options: ["Design", "Software", "Retail", "Logistics", "Research", "Education", "Hospitality", "Healthcare", "Energy"].map(
			(label) => ({ value: label, label }),
		),
	},
	{ key: "arr", label: "ARR", kind: "number", format: { style: "currency", currency: "USD", decimals: 0 }, empty: "No ARR", emptyAs: "dash" },
	{ key: "probability", label: "Win chance", kind: "number", format: { style: "percent" } },
	{ key: "health", label: "Health", kind: "rating", max: 5 },
	{ key: "headcount", label: "Employees", kind: "number", format: { style: "integer" } },
	{ key: "website", label: "Website", kind: "url" },
	{
		key: "contacts",
		label: "Contacts",
		kind: "relation",
		relation: { target: "Contacts" },
		options: contacts.map(([name], i) => ({ value: contactIds[i]!, label: name })),
	},
	{
		key: "people",
		label: "People",
		kind: "rollup",
		rollup: { relation: "contacts", field: "title", aggregate: "count" },
		result: "number",
	},
	{
		key: "perSeat",
		label: "ARR per seat",
		kind: "formula",
		formula: 'prop("ARR") / prop("Employees")',
		result: "number",
		format: { style: "currency", currency: "USD", decimals: 0 },
	},
	{ key: "renewal", label: "Renewal", kind: "date" },
	{ key: "updated", label: "Last touch", kind: "date" },
	{ key: "champion", label: "Champion", kind: "checkbox" },
	{ key: "contracts", label: "Contracts", kind: "attachment" },
]

export const contactFields: ReadonlyArray<Property> = [
	{
		key: "company",
		label: "Company",
		kind: "relation",
		relation: { target: "Companies", multiple: false },
		options: companies.map(([name], i) => ({ value: companyIds[i]!, label: name })),
	},
	{ key: "role", label: "Role", kind: "text" },
	{ key: "email", label: "Email", kind: "email" },
	{ key: "phone", label: "Phone", kind: "phone" },
	{ key: "engagement", label: "Engagement", kind: "rating", max: 5 },
	{
		key: "companyArr",
		label: "Company ARR",
		kind: "rollup",
		rollup: { relation: "company", field: "arr", aggregate: "max" },
		result: "number",
		format: { style: "currency", currency: "USD", decimals: 0 },
	},
	{ key: "owner", label: "Owner", kind: "person", empty: "No owner", options: owners },
	{ key: "updated", label: "Last touch", kind: "date" },
]

const contactsOf = (company: string) => contacts.flatMap(([, at], i) => (at === company ? [contactIds[i]!] : []))

/** ARR per seat, as the formula computes it; nothing when either side is zero. */
const perSeatOf = (arr: number, headcount: number) => (arr === 0 || headcount === 0 ? null : Math.round(arr / headcount))

export const companiesSeed: ReadonlyArray<Item> = companies.map(
	([title, industry, headcount, stageValue, owner, arr, probability, health, site, renewal, updated, champion], i) => {
		const id = companyIds[i]!
		const people = contactsOf(id)
		return {
			id,
			title,
			values: {
				stage: stageValue,
				owner,
				industry,
				arr: arr === 0 ? null : arr,
				probability,
				health,
				headcount,
				website: `https://${site}`,
				contacts: people,
				people: people.length,
				perSeat: perSeatOf(arr, headcount),
				renewal,
				updated,
				champion,
				contracts:
					stageValue === "won" || stageValue === "negotiation"
						? [`https://files.example/${id}/Master%20agreement.pdf`, `https://files.example/${id}/Order%20form.pdf`]
						: [],
			},
			...(headcount === 0
				? { cells: { perSeat: { status: "error" as const, note: "Employees is 0, so ARR per seat divides by zero" } } }
				: {}),
		}
	},
)

export const contactsSeed: ReadonlyArray<Item> = contacts.map(([title, company, role, email, phone, engagement, updated], i) => ({
	id: contactIds[i]!,
	title,
	values: {
		company: [company],
		role,
		email,
		phone,
		engagement,
		companyArr: companies[Number(company.slice(1))]?.[5] ?? null,
		owner: companies[Number(company.slice(1))]?.[4] ?? null,
		updated,
	},
}))

export const companyViews: ReadonlyArray<SavedView> = [
	{
		id: "companies",
		label: "All companies",
		shared: true,
		view: defaultView("table", { widths: { stage: 128, arr: 120, contacts: 190 } }),
	},
	{
		id: "pipeline",
		label: "Pipeline",
		shared: true,
		view: defaultView("board", {
			groupBy: "stage",
			sort: [{ key: "arr", direction: "desc" }],
			hidden: ["website", "contracts", "contacts", "headcount", "perSeat", "renewal", "industry", "champion"],
		}),
	},
	{
		id: "renewals",
		label: "Renewals",
		view: defaultView("calendar", {
			start: "renewal",
			filter: { match: "all", conditions: [{ key: "renewal", op: "isNotEmpty", value: null }] },
		}),
	},
	{
		id: "big",
		label: "Over $100k",
		view: defaultView("list", {
			filter: { match: "all", conditions: [{ key: "arr", op: "gte", value: 100000 }] },
			sort: [{ key: "arr", direction: "desc" }],
			groupBy: "owner",
		}),
	},
	{
		id: "intake",
		label: "Intake form",
		shared: true,
		view: defaultView("form", {
			form: {
				title: "Tell us about your company",
				description: "We'll set up a workspace for your team and reply within one business day.",
				fields: [
					{ key: "title", label: "Company name", required: true },
					{ key: "website", required: true, help: "Your company's site, so we can match your domain." },
					{ key: "industry", required: true },
					{ key: "headcount", label: "How many people work there?" },
					{ key: "stage", hidden: true },
				],
				defaults: { stage: "lead" },
				submitLabel: "Send",
				success: "Thanks! Someone from our team will be in touch tomorrow.",
			},
		}),
	},
]

export const contactViews: ReadonlyArray<SavedView> = [
	{ id: "contacts", label: "All contacts", shared: true, view: defaultView("table") },
	{
		id: "engaged",
		label: "Most engaged",
		view: defaultView("list", {
			filter: { match: "all", conditions: [{ key: "engagement", op: "gte", value: 4 }] },
			sort: [{ key: "engagement", direction: "desc" }],
		}),
	},
	{ id: "by-owner", label: "By owner", view: defaultView("board", { groupBy: "owner", hidden: ["phone", "companyArr"] }) },
]

// --- the assistant ---------------------------------------------------------------------------------
// What the base's assistant proposes after reviewing the pipeline. Each change shows as an inline
// value change, links to its record, and maps to one edit the app applies (or puts back on Undo).


/** The edit behind each proposal: the record, the field, and its value before and after. */
export interface AssistantEdit {
	readonly dataset: "Companies" | "Contacts"
	readonly item: string
	readonly key: string
	readonly before: Value
	readonly after: Value
}

export const assistantEdits: Readonly<Record<string, AssistantEdit>> = {
	"fieldwork-won": { dataset: "Companies", item: "c1", key: "stage", before: "negotiation", after: "won" },
	"northline-arr": { dataset: "Companies", item: "c3", key: "arr", before: null, after: 64000 },
	"harbor-won": { dataset: "Companies", item: "c7", key: "stage", before: "lost", after: "won" },
	"grace-role": { dataset: "Contacts", item: "p6", key: "role", before: "Engineering Manager", after: "Director of Engineering" },
	"paperplane-owner": { dataset: "Companies", item: "c5", key: "owner", before: "theo", after: "lena" },
}

export const assistantChanges: ReadonlyArray<ProposedChange> = [
	{
		id: "fieldwork-won", title: "Mark Fieldwork as Won", status: "proposed",
		target: { id: "fieldwork-won", label: "Fieldwork · Stage" },
		change: { _tag: "Diff", kind: "text", before: "Negotiation", after: "Won" },
	},
	{
		id: "northline-arr", title: "Fill the missing ARR for Northline", status: "proposed",
		target: { id: "northline-arr", label: "Northline · ARR" },
		change: { _tag: "Diff", kind: "text", before: "No ARR", after: "$64,000" },
	},
	{
		id: "grace-role", title: "Update Grace Liu's title from her signature", status: "proposed",
		target: { id: "grace-role", label: "Grace Liu · Role" },
		change: { _tag: "Diff", kind: "text", before: "Engineering Manager", after: "Director of Engineering" },
	},
	{
		id: "harbor-won", title: "Reopen Harbor & Pine as Won", status: "proposed",
		target: { id: "harbor-won", label: "Harbor & Pine · Stage" },
		change: { _tag: "Diff", kind: "text", before: "Lost", after: "Won" },
	},
	{
		id: "paperplane-owner", title: "Hand Paper Plane to Lena", status: "proposed",
		target: { id: "paperplane-owner", label: "Paper Plane · Owner" },
		change: { _tag: "Suggestion", field: "Owner", value: { value: "lena", label: "Lena Ortiz" },
			reason: "Lena owns the other education accounts, and Theo is over his book." },
	},
]

export const assistantGreeting: ReadonlyArray<ConversationMessage> = [
	{ id: "ask-0", actor: crmMe, at: "2026-11-30T13:30:00.000Z", body: "Clean up the pipeline before Monday's forecast." },
	{ id: "answer-0", actor: crmAssistant, at: "2026-11-30T13:30:00.000Z", reasoning: { seconds: 7 },
		body: "Fieldwork signed on Friday and Northline's ARR is in their order form. Grace Liu's signature has a new title, and Harbor & Pine replied that they want to proceed after all." },
]
