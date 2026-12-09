import { Schema } from "effect"
import type { FlowStepKind } from "../../../domain/Flow.ts"
import { conditionOperators, type MapperDataType, type MapperOperator } from "../../../domain/Conditions.ts"
import { timeZone } from "../../shared/clock.ts"
import { formatTime } from "../../../domain/Time.ts"
import { ordinal, type Schedule, weekdays } from "../../../domain/Schedule.ts"

// The catalog: every app and built-in tool a step can use, what each event asks for, what it
// returns, and the sample records a trigger finds. It's configuration the app owns; add your
// integrations here and the step picker, the field mapping and the sample runner all offer them.

const weekdayNames = [...weekdays.slice(1), weekdays[0]]

/** A schedule's time, typed as people write it: "9:00", "5:30 pm". */
// The AI steps' quality tools: retry a bad reply, the model, and test cases run on each model named.
export const aiModels = [{ value: "standard", label: "Standard" }, { value: "fast", label: "Fast" }, { value: "deep", label: "Deep" }] as const
const retriesField: FieldSpec = {
	id: "retries", label: "Retry on a bad reply", kind: "select", initial: "0",
	options: [0, 1, 2, 3].map((n) => ({ value: String(n), label: n === 0 ? "Don’t retry" : `Ask again up to ${n === 1 ? "once" : `${n} times`}` })),
	hint: "When a reply doesn’t match what the step asks for, it tells the model what was wrong and asks again.",
}
const capField: FieldSpec = {
	id: "maxTokens", label: "Longest reply (tokens)", kind: "text", type: "number", plain: true, placeholder: "500",
	hint: "It’s asked to stay under this, and a reply far past it counts as a bad one. Leave empty for no limit.",
}
const creativityField: FieldSpec = {
	id: "creativity", label: "Creativity", kind: "select", initial: "balanced",
	options: [{ value: "precise", label: "Precise" }, { value: "balanced", label: "Balanced" }, { value: "creative", label: "Creative" }],
	hint: "How literal or varied the wording is. Balanced leaves it to the model; Precise gives the same answer each time.",
}
const modelField: FieldSpec = { id: "model", label: "Model", kind: "select", initial: "standard", options: aiModels, hint: "Fast is cheaper; Deep reads harder text better." }
const casesField: FieldSpec = {
	id: "cases", label: "Test cases", kind: "long", plain: true,
	hint: "A sample, then a line starting => with what the answer must hold: key=value to equal, key~value to contain. Separate cases with ---. They run with each test, and a publish waits while one fails.",
}
const caseModelsField: FieldSpec = {
	id: "caseModels", label: "Also test on", kind: "select", initial: "",
	options: [{ value: "", label: "Only its own model" }, { value: "fast", label: "Fast" }, { value: "deep", label: "Deep" }, { value: "fast,deep", label: "Fast and Deep" }],
	hint: "Each case also runs on these, and each model shows its own pass or fail.",
}
const modelOutput: OutputSpec = { path: "model", label: "Model used", type: "text", sample: "standard" }

const clockField: FieldSpec = { id: "time", label: "Time", kind: "text", required: true, placeholder: "09:00" }

/** The time zones a schedule can keep; none is UTC. */
export const scheduleZones = [
	["America/Los_Angeles", "Los Angeles"], ["America/Denver", "Denver"], ["America/Chicago", "Chicago"], ["America/New_York", "New York"],
	["America/Sao_Paulo", "São Paulo"], ["Europe/London", "London"], ["Europe/Berlin", "Berlin"], ["Africa/Lagos", "Lagos"], ["Asia/Dubai", "Dubai"],
	["Asia/Kolkata", "India"], ["Asia/Singapore", "Singapore"], ["Asia/Tokyo", "Tokyo"], ["Australia/Sydney", "Sydney"],
] as const

const zoneField: FieldSpec = {
	id: "zone", label: "Time zone", kind: "select", placeholder: "UTC",
	options: [{ value: "UTC", label: "UTC" }, ...scheduleZones.map(([value, label]) => ({ value, label }))],
}

/** A schedule trigger's schedule, read from its event and fields; undefined for any other step. */
export const scheduleOf = (step: { readonly app: string; readonly event: string; readonly fields: Readonly<Record<string, string>> }): Schedule | undefined => {
	if (step.app !== "schedule") return undefined
	const time = step.fields["time"] ?? ""
	switch (step.event) {
		case "daily": return { repeat: "daily", time }
		case "weekdays": return { repeat: "weekdays", time }
		case "weekly": return { repeat: "weekly", time, day: Math.max(0, weekdays.findIndex((d) => d.toLowerCase() === step.fields["day"])) }
		case "monthly": return { repeat: "monthly", time, day: Number(step.fields["date"] ?? "1") || 1 }
		default: return undefined
	}
}

export interface FieldSpec {
	readonly id: string
	readonly label: string
	readonly kind: "text" | "long" | "select" | "boolean" | "choices" | "conditions"
	readonly required?: boolean
	readonly type?: MapperDataType
	readonly hint?: string
	readonly placeholder?: string
	/** a fixed list; `fromAccount` lists choices that load from the connected account */
	readonly options?: ReadonlyArray<{ readonly value: string; readonly label: string }>
	readonly fromAccount?: boolean
	readonly mappable?: boolean
	/** shown, and checked, only while another field holds one of these values */
	readonly shownWhen?: { readonly field: string; readonly is: ReadonlyArray<string> }
	/** what a new step starts with */
	readonly initial?: string
	/** typed as it is: no data from earlier steps */
	readonly plain?: boolean
}

/** Whether a field shows, given the step's other fields. */
export const fieldShown = (field: FieldSpec, values: Readonly<Record<string, string>>) =>
	field.shownWhen === undefined || field.shownWhen.is.includes(values[field.shownWhen.field] ?? "")

const paged = ["cursor", "page", "offset"]

/** An API request's fields: what to call, how, what to do with an error answer, and how to walk pages. */
const requestFields: ReadonlyArray<FieldSpec> = [
	{ id: "method", label: "Method", kind: "select", required: true, initial: "GET", options: ["GET", "POST", "PUT", "PATCH", "DELETE"].map((m) => ({ value: m, label: m })) },
	{ id: "path", label: "Path", kind: "text", required: true, placeholder: "/v1/orders", hint: "Under the connection’s address; its sign-in is added for you." },
	{ id: "query", label: "Query", kind: "long", placeholder: "status=open", hint: "One name=value per line." },
	{ id: "headers", label: "Headers", kind: "long", placeholder: "Accept: application/json", hint: "One Name: value per line. The connection’s own header wins." },
	{ id: "body", label: "Body", kind: "long", type: "text", shownWhen: { field: "method", is: ["POST", "PUT", "PATCH"] }, hint: "JSON, with data from earlier steps." },
	{ id: "allowErrors", label: "Keep going on an error answer", kind: "boolean", hint: "Off: a 4xx or 5xx answer fails the step. On: its status and body come out for a later step. A refused sign-in always fails." },
	{ id: "retries", label: "Retries", kind: "text", placeholder: "2", hint: "When the app is busy (429) or fails for a moment (5xx). A call that changes something is retried only on 429. Up to 5." },
	{
		id: "paging", label: "Paging", kind: "select", initial: "none",
		options: [{ value: "none", label: "One request" }, { value: "link", label: "Follow the Link header" }, { value: "cursor", label: "A cursor in the answer" }, { value: "page", label: "Page numbers" }, { value: "offset", label: "Offsets" }],
		hint: "Collects every page’s list into Items. Up to 20 pages and 2,000 items.",
	},
	{ id: "itemsPath", label: "Where the list is", kind: "text", placeholder: "data.items", shownWhen: { field: "paging", is: ["link", ...paged] }, hint: "Its place in each answer, with dots. Empty when the answer is the list." },
	{ id: "cursorPath", label: "Where the next cursor is", kind: "text", required: true, placeholder: "meta.next", shownWhen: { field: "paging", is: ["cursor"] }, hint: "No cursor ends the walk." },
	{ id: "pageParam", label: "Page query name", kind: "text", placeholder: "page", shownWhen: { field: "paging", is: paged }, hint: "The query name the next request carries." },
	{ id: "pageSize", label: "Page size", kind: "text", placeholder: "100", shownWhen: { field: "paging", is: ["page", "offset"] }, hint: "A shorter page ends the walk." },
	{ id: "maxPages", label: "Most pages", kind: "text", placeholder: "5", shownWhen: { field: "paging", is: ["link", ...paged] }, hint: "Up to 20." },
]
const requestOutputs: ReadonlyArray<OutputSpec> = [
	{ path: "status", label: "Status", type: "number", sample: "200" },
	{ path: "body", label: "Response body", type: "object", sample: "{ \"data\": { \"items\": [ … ] } }" },
	{ path: "items", label: "Items", type: "object", sample: "[{ \"id\": \"ord_1042\" }, …]" },
	{ path: "pages", label: "Pages read", type: "number", sample: "3" },
]

/** What the sample API answers: one page, or up to three when paging, with the request's method. */
export const requestOutput = (fields: Readonly<Record<string, string>>): Readonly<Record<string, string>> => {
	const paging = fields["paging"] ?? "none"
	const pages = paging === "none" || paging === "" ? 1 : Math.min(3, Number(fields["maxPages"] || "5") || 5)
	const items = Array.from({ length: pages * 2 }, (_, i) => ({ id: `ord_${1042 + i}` }))
	return {
		status: fields["method"] === "POST" ? "201" : "200",
		items: JSON.stringify(items),
		pages: String(pages),
		body: JSON.stringify({ data: { items: items.slice(-2) }, meta: { next: null } }),
	}
}

/** Why an API request's settings can't run, beyond an empty required field. */
export const requestProblem = (fields: Readonly<Record<string, string>>): string | undefined => {
	const path = (fields["path"] ?? "").trim()
	if (path !== "" && !path.startsWith("/") && !path.startsWith("{{")) return "Start the path with /"
	const whole = (id: string, most: number) => {
		const raw = (fields[id] ?? "").trim()
		return raw === "" || (/^\d+$/u.test(raw) && Number(raw) <= most)
	}
	if (!whole("retries", 5)) return "Retries go up to 5"
	if ((fields["paging"] ?? "none") !== "none" && !whole("maxPages", 20)) return "Most pages goes up to 20"
	if (fields["paging"] === "offset" && (fields["pageSize"] ?? "").trim() === "") return "Fill in Page size"
	if (!whole("pageSize", 1000)) return "Page size is a whole number"
	return undefined
}
export interface OutputSpec {
	readonly path: string
	readonly label: string
	readonly type: MapperDataType
	/** a number that is money, in this ISO 4217 currency */
	readonly currency?: string
	readonly sample: string
}
export interface SampleRecord {
	readonly id: string
	readonly label: string
	readonly detail: string
	readonly values: Readonly<Record<string, string>>
}
export interface EventSpec {
	readonly id: string
	readonly label: string
	readonly kind: "trigger" | "action" | "search"
	readonly description: string
	readonly fields: ReadonlyArray<FieldSpec>
	readonly outputs: ReadonlyArray<OutputSpec>
	/** what a trigger's test finds */
	readonly samples?: ReadonlyArray<SampleRecord>
	/** what testing this step does: "Sends a real message to the channel." */
	readonly testNote?: string
}
export interface AppSpec {
	readonly id: string
	readonly name: string
	readonly category: string
	readonly description: string
	/** a tool the product provides, with the kind of step it makes */
	readonly builtIn?: FlowStepKind
	/** it signs in to an outside account */
	readonly auth: boolean
	/** why the workspace doesn't allow it */
	readonly disabled?: string
	readonly emoji?: string
	readonly events: ReadonlyArray<EventSpec>
}

/** The comparisons a filter or path rule can make; the step panel checks these against the sample data. */
export const operators: ReadonlyArray<MapperOperator> = conditionOperators
export const operatorLabel = (op: string) => operators.find((o) => o.value === op)?.label ?? op

const formOutputs: ReadonlyArray<OutputSpec> = [
	{ path: "name", label: "Full name", type: "text", sample: "Iris Morrow" },
	{ path: "email", label: "Email", type: "email", sample: "iris@morrow.example" },
	{ path: "work_email", label: "Work email", type: "email", sample: "iris@halcyonhealth.example" },
	{ path: "company", label: "Company", type: "text", sample: "Halcyon Health" },
	{ path: "company_size", label: "Company size", type: "number", sample: "240" },
	{ path: "message", label: "Message", type: "text", sample: "We’d like a demo for our care coordination team." },
	{ path: "submitted_at", label: "Submitted at", type: "date", sample: "2026-11-30T13:40:00Z" },
]

/** "Nov 30": the day of a sample time. */
const day = (iso: string) => formatTime(new Date(iso), { locale: "en-US" }, { month: "short", day: "numeric", timeZone })

// a supplier's overdue notice: the same lines each time, different values
const harborBody = (invoice: string, amount: string, due: string) =>
	`Hi,\n\nThe invoice below is 14 days overdue.\n\nInvoice number: ${invoice}\nAmount due: ${amount}\nDue date: ${due}\n\nThanks,\nHarbor billing`

export const apps: ReadonlyArray<AppSpec> = [
	{
		id: "filter", name: "Filter", category: "Built-in tools", builtIn: "filter", auth: false, emoji: "⏚",
		description: "Only continue when conditions are true.",
		events: [{
			id: "only-if", label: "Only continue if…", kind: "action", description: "Stops the run here unless the conditions are true.",
			fields: [{ id: "conditions", label: "Only continue if", kind: "conditions", required: true }], outputs: [],
		}],
	},
	{
		id: "paths", name: "Paths", category: "Built-in tools", builtIn: "paths", auth: false, emoji: "⑂",
		description: "Split into paths, each with its own conditions.",
		events: [{ id: "split", label: "Split into paths", kind: "action", description: "Runs the first path whose conditions are true.", fields: [], outputs: [] }],
	},
	{
		id: "loop", name: "Looping", category: "Built-in tools", builtIn: "loop", auth: false, emoji: "↻",
		description: "Run steps once for each item in a list.",
		events: [{
			id: "each", label: "Loop over a list", kind: "action", description: "Runs the steps inside once per item.",
			fields: [{ id: "items", label: "List", kind: "text", required: true, type: "list", hint: "Insert a list from an earlier step." }],
			outputs: [{ path: "item", label: "Current item", type: "text", sample: "Care coordination" }, { path: "index", label: "Item number", type: "number", sample: "1" }],
		}],
	},
	{
		id: "delay", name: "Delay", category: "Built-in tools", builtIn: "delay", auth: false, emoji: "⏱",
		description: "Wait before the next step.",
		events: [
			{
				id: "for", label: "Delay for", kind: "action", description: "Waits a set time.", testNote: "Tests skip the wait.",
				fields: [
					{ id: "amount", label: "How long", kind: "text", required: true, type: "number", placeholder: "30" },
					{ id: "unit", label: "Unit", kind: "select", required: true, options: [{ value: "minutes", label: "Minutes" }, { value: "hours", label: "Hours" }, { value: "days", label: "Days" }] },
				],
				outputs: [{ path: "resumed_at", label: "Resumed at", type: "date", sample: "2026-11-30T14:10:00Z" }],
			},
			{
				id: "until", label: "Delay until", kind: "action", description: "Waits until a date and time.", testNote: "Tests skip the wait.",
				fields: [{ id: "until", label: "Until", kind: "text", required: true, type: "date", placeholder: "2026-12-01 09:00" }],
				outputs: [{ path: "resumed_at", label: "Resumed at", type: "date", sample: "2026-12-01T09:00:00Z" }],
			},
		],
	},
	{
		id: "formatter", name: "Formatter", category: "Built-in tools", builtIn: "formatter", auth: false, emoji: "Aa",
		description: "Change text, numbers and dates.",
		events: [
			{
				id: "text", label: "Format text", kind: "action", description: "Capitalize, trim or pull an email out of text.",
				fields: [
					{ id: "transform", label: "Transform", kind: "select", required: true, options: [{ value: "capitalize", label: "Capitalize" }, { value: "lowercase", label: "Lowercase" }, { value: "trim", label: "Trim spaces" }, { value: "extract-email", label: "Extract email" }] },
					{ id: "input", label: "Input", kind: "text", required: true, type: "text" },
				],
				outputs: [{ path: "output", label: "Output", type: "text", sample: "Iris Morrow" }],
			},
			{
				id: "date", label: "Format date", kind: "action", description: "Write a date the way people read it.",
				fields: [
					{ id: "input", label: "Date", kind: "text", required: true, type: "date" },
					{ id: "format", label: "Format", kind: "select", required: true, options: [{ value: "long", label: "November 30, 2026" }, { value: "short", label: "Nov 30" }, { value: "iso", label: "2026-11-30" }] },
				],
				outputs: [{ path: "output", label: "Output", type: "text", sample: "November 30, 2026" }],
			},
		],
	},
	{
		id: "code", name: "Code", category: "Built-in tools", builtIn: "code", auth: false, emoji: "{}",
		description: "Run a little JavaScript or Python on the data, with no network.",
		events: [{
			id: "run", label: "Run JavaScript", kind: "action", description: "Runs your code with the input data you name. Return an object; each key becomes data later steps can use.", testNote: "Testing runs the code on the sample data.",
			fields: [
				{ id: "input", label: "Input data", kind: "long", placeholder: "email: {{1.email}}", hint: "One name: value per line. The code reads them as input.email." },
				{ id: "script", label: "Code", kind: "long", required: true, placeholder: "return { domain: input.email.split(\"@\")[1] }", hint: "The body of an async function. No network; up to 10 seconds." },
			],
			outputs: [{ path: "result", label: "Everything returned", type: "object", sample: "{ \"domain\": \"morrow.example\" }" }],
		}, {
			id: "python", label: "Run Python", kind: "action", description: "Runs your Python with the input data you name. Return a dict; each key becomes data later steps can use.", testNote: "Testing runs the code on the sample data.",
			fields: [
				{ id: "input", label: "Input data", kind: "long", placeholder: "email: {{1.email}}", hint: "One name: value per line. The code reads them as input_data[\"email\"]." },
				{ id: "script", label: "Code", kind: "long", required: true, placeholder: "return {\"domain\": input_data[\"email\"].split(\"@\")[1]}", hint: "The body of a function, with the standard library. No network; up to 10 seconds." },
			],
			outputs: [{ path: "result", label: "Everything returned", type: "object", sample: "{ \"domain\": \"morrow.example\" }" }],
		}],
	},
	{
		id: "approval", name: "Approval", category: "Built-in tools", builtIn: "approval", auth: false, emoji: "✓",
		description: "Pause until a person approves.",
		events: [{
			id: "ask", label: "Ask for approval", kind: "action", description: "The run waits for an answer.", testNote: "Tests approve at once.",
			fields: [
				{ id: "approver", label: "Approver", kind: "select", required: true, options: [{ value: "tariq", label: "Tariq Hassan" }, { value: "jonah", label: "Jonah Okafor" }, { value: "priya", label: "Priya Sethi" }] },
				{ id: "request", label: "What to approve", kind: "long", required: true, type: "text" },
			],
			outputs: [{ path: "decision", label: "Decision", type: "text", sample: "approved" }, { path: "decided_by", label: "Decided by", type: "text", sample: "Tariq Hassan" }],
		}],
	},
	{
		id: "ai", name: "AI", category: "Built-in tools", builtIn: "ai", auth: false, emoji: "✦",
		description: "Write, classify, or hand a task to an agent.",
		events: [{
			id: "classify", label: "Classify text", kind: "action", description: "Sorts text into the labels you give.", testNote: "Testing uses 1 AI credit, and 1 more for each test case on each model.",
			fields: [
				{ id: "input", label: "Text", kind: "long", required: true, type: "text" },
				{ id: "labels", label: "Labels", kind: "text", required: true, placeholder: "demo, support, billing", hint: "Separate labels with commas." },
				{ id: "knowledge", label: "Knowledge files", kind: "select", options: [{ value: "none", label: "None" }, { value: "all", label: "All my files" }], hint: "It reads the passages that bear on this step’s data, each run. Add files on the Knowledge page." },
				retriesField, capField, creativityField, modelField,
				{ ...casesField, placeholder: "I was charged twice\n=> billing\n---\nCan I see it before we buy?\n=> demo" },
				caseModelsField,
			],
			outputs: [{ path: "label", label: "Label", type: "text", sample: "demo" }, { path: "confidence", label: "Confidence", type: "number", sample: "0.92" }, modelOutput],
		}, {
			id: "prompt", label: "Write with AI", kind: "action", description: "Writes text, or fills the fields of an output schema.", testNote: "Testing uses 1 AI credit, and 1 more for each test case on each model.",
			fields: [
				{ id: "instructions", label: "Instructions", kind: "long", required: true, type: "text", placeholder: "Write a short, warm reply to {{form.message}}" },
				{
					id: "schema", label: "Output schema", kind: "long", plain: true,
					placeholder: '{"properties": {"sentiment": {"type": "string", "enum": ["good", "bad"]}, "score": {"type": "number"}}}',
					hint: "JSON: each property with a type (string, number, integer, boolean, array, object), and an enum or a description if you like. The reply must match it, and later steps get each property.",
				},
				retriesField, capField, creativityField, modelField,
				{ ...casesField, placeholder: "Thanks, this fixed it!\n=> sentiment=good\n---\nStill broken after the update\n=> sentiment=bad" },
				caseModelsField,
				{ id: "knowledge", label: "Knowledge files", kind: "select", options: [{ value: "none", label: "None" }, { value: "all", label: "All my files" }], hint: "It reads the passages that bear on this step’s data, each run. Add files on the Knowledge page." },
			],
			outputs: [{ path: "text", label: "Text", type: "text", sample: "Thanks for reaching out, Iris! We’ll get back to you today." }, modelOutput],
		}, {
			id: "agent", label: "Hand off to an agent", kind: "action", description: "An agent works the task with its tools. It can keep notes from run to run.", testNote: "Testing uses AI credits, and saves notes too.",
			fields: [
				{ id: "task", label: "Task", kind: "long", required: true, type: "text", placeholder: "Read {{ticket.subject}}, find the customer in the CRM, and post a summary to #support." },
				{ id: "detect", label: "Use my connected apps", kind: "boolean", hint: "Gives it every tool of your connections that work now. Tools that only read run at once; any that change something ask first." },
				{ id: "pick", label: "Pick the tools it needs", kind: "boolean", shownWhen: { field: "detect", is: ["true"] }, hint: "It reads the task and chooses the few tools it needs, at most 8, or none. The rest are never offered. Tools that change something still ask first." },
				{ id: "tools", label: "Tools it may use", kind: "choices", shownWhen: { field: "detect", is: ["false", ""] }, hint: "Tools that change something ask a person first, each time." },
				{ id: "approve", label: "Ask before", kind: "choices", hint: "Tools that only read but should still wait for a person. Tools that change something always ask." },
				{ id: "remember", label: "Remember across runs", kind: "boolean", hint: "It reads its notes at the start of each run and keeps or removes them as it works. See and delete them on the Memory page." },
				{ id: "maxTurns", label: "Most turns", kind: "text", type: "number", placeholder: "6", plain: true, hint: "Each turn it may call tools; it stops after this many, at most 12." },
				{ id: "knowledge", label: "Knowledge files", kind: "select", options: [{ value: "none", label: "None" }, { value: "all", label: "All my files" }], hint: "It reads the passages that bear on this step’s data, each run. Add files on the Knowledge page." },
			],
			outputs: [
				{ path: "answer", label: "Answer", type: "text", sample: "Billing questions are up; two refunds wait on finance." },
				{ path: "tools", label: "Tools it had", type: "text", sample: "Help Desk: Count open tickets" },
				{ path: "why", label: "Why those tools", type: "text", sample: "The task asks for count open tickets." },
				{ path: "turns", label: "Turns used", type: "number", sample: "2" },
			],
		}],
	},
	{
		id: "schedule", name: "Schedule", category: "Built-in tools", builtIn: "trigger", auth: false, emoji: "◷",
		description: "Start on a schedule.",
		events: [
			{
				id: "weekly", label: "Every week", kind: "trigger", description: "On a day of the week, at a time.",
				fields: [
					{ id: "day", label: "Day", kind: "select", required: true, options: weekdayNames.map((d) => ({ value: d.toLowerCase(), label: d })) },
					clockField,
					zoneField,
				],
				outputs: [{ path: "week", label: "Week number", type: "number", sample: "48" }, { path: "date", label: "Date", type: "date", sample: "2026-11-30" }],
				samples: [{ id: "next", label: "Monday, November 30", detail: "Week 48", values: { week: "48", date: "2026-11-30" } }],
			},
			{
				id: "daily", label: "Every day", kind: "trigger", description: "Each day at a time.",
				fields: [clockField, zoneField],
				outputs: [{ path: "date", label: "Date", type: "date", sample: "2026-11-30" }],
				samples: [{ id: "next", label: "Monday, November 30", detail: "09:00", values: { date: "2026-11-30" } }],
			},
			{
				id: "weekdays", label: "Every weekday", kind: "trigger", description: "Monday to Friday, at a time.",
				fields: [clockField, zoneField],
				outputs: [{ path: "date", label: "Date", type: "date", sample: "2026-11-30" }],
				samples: [{ id: "next", label: "Monday, November 30", detail: "09:00", values: { date: "2026-11-30" } }],
			},
			{
				id: "monthly", label: "Every month", kind: "trigger", description: "On a date each month, at a time.",
				fields: [
					{ id: "date", label: "Date", kind: "select", required: true, options: Array.from({ length: 28 }, (_, i) => ({ value: String(i + 1), label: ordinal(i + 1) })) },
					clockField,
					zoneField,
				],
				outputs: [{ path: "date", label: "Date", type: "date", sample: "2026-12-01" }],
				samples: [{ id: "next", label: "Tuesday, December 1", detail: "09:00", values: { date: "2026-12-01" } }],
			},
		],
	},
	{
		id: "email-in", name: "Email in", category: "Built-in tools", builtIn: "trigger", auth: false, emoji: "✉",
		description: "Start when an email arrives at the workflow’s address, or a mailbox’s templates read one.",
		events: [{
			id: "receive", label: "New email", kind: "trigger", description: "Starts when an email arrives at the workflow’s address.",
			fields: [
				{ id: "fromContains", label: "Only from", kind: "text", plain: true, placeholder: "harbor.example", hint: "Skip emails whose sender doesn’t contain this. Empty takes every email." },
				{ id: "pull", label: "Pull out", kind: "long", plain: true, placeholder: "Invoice number = NW-4471\nAmount due = $1,290.00",
					hint: "Mark values in the sample email, or write a line each: a name, =, then the value as it reads there." },
			],
			outputs: [{ path: "from", label: "From", type: "email", sample: "billing@harbor.example" }, { path: "subject", label: "Subject", type: "text", sample: "Invoice NW-4471 overdue" }, { path: "body", label: "Body", type: "text", sample: harborBody("NW-4471", "$1,290.00", "Nov 18, 2026") }],
			samples: [
				{ id: "mail-1", label: "From billing@harbor.example", detail: "Invoice NW-4471 overdue", values: { from: "billing@harbor.example", subject: "Invoice NW-4471 overdue", body: harborBody("NW-4471", "$1,290.00", "Nov 18, 2026") } },
				{ id: "mail-2", label: "From billing@harbor.example", detail: "Invoice NW-4502 overdue", values: { from: "billing@harbor.example", subject: "Invoice NW-4502 overdue", body: harborBody("NW-4502", "$86.40", "Dec 1, 2026") } },
			],
		}, {
			id: "parsed", label: "New parsed email", kind: "trigger", description: "Starts for each email a mailbox’s templates read, with the fields they pull out.",
			fields: [
				{ id: "mailbox", label: "Mailbox", kind: "select", required: true, options: [], hint: "Make mailboxes and their templates on the Email parser page. Test this step to map the fields its templates pull out." },
			],
			outputs: [{ path: "from", label: "From", type: "email", sample: "billing@harbor.example" }, { path: "subject", label: "Subject", type: "text", sample: "Invoice NW-4471 overdue" }, { path: "body", label: "Body", type: "text", sample: harborBody("NW-4471", "$1,290.00", "Nov 18, 2026") }, { path: "template", label: "Template", type: "text", sample: "Overdue notices" }],
		}],
	},
	{
		id: "subflow", name: "Sub-workflows", category: "Built-in tools", builtIn: "trigger", auth: false, emoji: "↳",
		description: "Reuse steps: one workflow starts another and hands it data.",
		events: [
			{
				id: "called", label: "When another workflow calls it", kind: "trigger", description: "Starts when a Call a workflow step in another workflow runs.",
				fields: [],
				outputs: [{ path: "input", label: "Input", type: "text", sample: "Urgent ticket from Halcyon Health" }, { path: "caller", label: "Called by", type: "text", sample: "Escalate urgent tickets" }],
				samples: [{ id: "call-1", label: "From Escalate urgent tickets", detail: "Urgent ticket from Halcyon Health", values: { input: "Urgent ticket from Halcyon Health", caller: "Escalate urgent tickets" } }],
			},
			{
				id: "call", label: "Call a workflow", kind: "action", description: "Starts a workflow that begins with When another workflow calls it, with the data you give. It starts at this step and runs on its own; this run goes on without waiting.",
				testNote: "Tests don’t start the other workflow.",
				fields: [
					{ id: "workflow", label: "Workflow", kind: "select", required: true, hint: "Workflows that start with When another workflow calls it." },
					{ id: "input", label: "Input", kind: "long", type: "text", placeholder: "Urgent ticket from {{ticket.customer}}" },
				],
				outputs: [{ path: "run", label: "Run", type: "text", sample: "run-4f2a" }],
			},
		],
	},
	{
		id: "webhook", name: "Webhooks", category: "Built-in tools", builtIn: "trigger", auth: false, emoji: "⇄",
		description: "Start from, or send, an HTTP request.",
		events: [
			{
				id: "catch", label: "Catch a request", kind: "trigger", description: "Starts when something posts to the workflow’s address.",
				fields: [], outputs: [{ path: "body", label: "Body", type: "object", sample: "{ \"order\": \"NW-4471\" }" }, { path: "order", label: "Order", type: "text", sample: "NW-4471" }],
				samples: [{ id: "req-1", label: "POST from 203.0.113.8", detail: "order NW-4471", values: { body: "{ \"order\": \"NW-4471\" }", order: "NW-4471" } }],
			},
			{
				id: "post", label: "Send a request", kind: "action", description: "Posts JSON to an address.", testNote: "Testing sends a real request.",
				fields: [{ id: "url", label: "Address", kind: "text", required: true, type: "url", placeholder: "https://" }, { id: "body", label: "Body", kind: "long", type: "text" }],
				outputs: [{ path: "status", label: "Status", type: "number", sample: "200" }],
			},
		],
	},
	{
		id: "forms", name: "Forms", category: "Forms and surveys", auth: false, emoji: "▤",
		description: "Responses to your forms and surveys.",
		events: [{
			id: "new-response", label: "New form response", kind: "trigger", description: "Starts when someone submits the form.",
			fields: [{ id: "form", label: "Form", kind: "select", required: true, options: [{ value: "inquiries", label: "Website inquiries" }, { value: "cancellation", label: "Cancellation survey" }, { value: "event", label: "Event sign-up" }, { value: "onboarding", label: "New hire details" }] }],
			outputs: formOutputs,
			samples: [
				{ id: "resp-118", label: "Iris Morrow, Halcyon Health", detail: `${day("2026-11-30T13:40:00Z")} · “We’d like a demo for our care coordination team.”`, values: Object.fromEntries(formOutputs.map((o) => [o.path, o.sample])) },
				{ id: "resp-117", label: "Tomas Reyes, Northwind Freight", detail: `${day("2026-11-29T16:05:00Z")} · No work email`, values: { name: "Tomas Reyes", email: "tomas@reyes.example", work_email: "", company: "Northwind Freight", company_size: "38", message: "Pricing for 40 seats?", submitted_at: "2026-11-29T16:05:00Z" } },
				{ id: "resp-116", label: "Ana Lindqvist, Brightline Studio", detail: day("2026-11-28T10:12:00Z"), values: { name: "Ana Lindqvist", email: "ana@brightline.example", work_email: "ana@brightline.example", company: "Brightline Studio", company_size: "12", message: "Do you integrate with our calendar?", submitted_at: "2026-11-28T10:12:00Z" } },
			],
		}],
	},
	{
		id: "crm", name: "Pipeline CRM", category: "Sales and CRM", auth: true, emoji: "◆",
		description: "Contacts, companies and deals.",
		events: [
			{
				id: "new-deal", label: "New deal", kind: "trigger", description: "Starts when a deal is created.", fields: [],
				outputs: [
					{ path: "deal", label: "Deal name", type: "text", sample: "Halcyon Health, 240 seats" }, { path: "amount", label: "Amount", type: "number", currency: "USD", sample: "28800" },
					{ path: "stage", label: "Stage", type: "text", sample: "Won" }, { path: "billing_email", label: "Billing email", type: "email", sample: "ap@halcyonhealth.example" },
					{ path: "owner", label: "Owner", type: "text", sample: "Jonah Okafor" },
				],
				samples: [
					{ id: "deal-91", label: "Halcyon Health, 240 seats", detail: "$28,800 · Won · Jonah Okafor", values: { deal: "Halcyon Health, 240 seats", amount: "28800", stage: "Won", billing_email: "ap@halcyonhealth.example", owner: "Jonah Okafor" } },
					{ id: "deal-92", label: "Morrow Labs, 60 seats", detail: "$7,200 · Won · Priya Sethi", values: { deal: "Morrow Labs, 60 seats", amount: "7200", stage: "Won", billing_email: "ap@morrow.example", owner: "Priya Sethi" } },
					{ id: "deal-90", label: "Northwind Freight, 40 seats", detail: "$4,800 · Proposal · Priya Sethi", values: { deal: "Northwind Freight, 40 seats", amount: "4800", stage: "Proposal", billing_email: "", owner: "Priya Sethi" } },
				],
			},
			{
				id: "create-contact", label: "Create contact", kind: "action", description: "Adds a contact. Duplicates merge by email.", testNote: "Testing creates a real contact.",
				fields: [
					{ id: "email", label: "Email", kind: "text", required: true, type: "email" },
					{ id: "name", label: "Full name", kind: "text", type: "text" },
					{ id: "company", label: "Company", kind: "text", type: "text" },
					{ id: "stage", label: "Stage", kind: "select", options: [{ value: "lead", label: "Lead" }, { value: "qualified", label: "Qualified" }, { value: "customer", label: "Customer" }], mappable: true },
					{ id: "owner", label: "Owner", kind: "select", fromAccount: true, mappable: true },
				],
				outputs: [{ path: "id", label: "Contact ID", type: "text", sample: "c_8124" }, { path: "url", label: "Contact link", type: "url", sample: "https://crm.northwind.example/c/8124" }, { path: "owner", label: "Owner", type: "text", sample: "Jonah Okafor" }],
			},
			{
				id: "update-contact", label: "Update contact", kind: "action", description: "Changes a contact found by email.", testNote: "Testing changes a real contact.",
				fields: [{ id: "email", label: "Email", kind: "text", required: true, type: "email" }, { id: "stage", label: "Stage", kind: "select", required: true, options: [{ value: "lead", label: "Lead" }, { value: "at-risk", label: "At risk" }, { value: "churned", label: "Churned" }], mappable: true }],
				outputs: [{ path: "id", label: "Contact ID", type: "text", sample: "c_8124" }, { path: "owner_email", label: "Owner’s email", type: "email", sample: "jonah@northwind.example" }],
			},
			{
				id: "find-contact", label: "Find contact", kind: "search", description: "Looks a contact up by email.",
				fields: [{ id: "email", label: "Email", kind: "text", required: true, type: "email" }],
				outputs: [{ path: "id", label: "Contact ID", type: "text", sample: "c_8124" }, { path: "owner", label: "Owner", type: "text", sample: "Jonah Okafor" }, { path: "owner_email", label: "Owner’s email", type: "email", sample: "jonah@northwind.example" }],
			},
		],
	},
	{
		id: "chat", name: "Team Chat", category: "Communication", auth: true, emoji: "#",
		description: "Channels and direct messages.",
		events: [
			{
				id: "new-message", label: "New message in channel", kind: "trigger", description: "Starts when someone posts in a channel.",
				fields: [{ id: "channel", label: "Channel", kind: "select", required: true, fromAccount: true }],
				outputs: [{ path: "text", label: "Text", type: "text", sample: "Can someone check the Halcyon renewal?" }, { path: "author", label: "Author", type: "text", sample: "Priya Sethi" }],
				samples: [{ id: "msg-1", label: "Priya Sethi in #sales", detail: "“Can someone check the Halcyon renewal?”", values: { text: "Can someone check the Halcyon renewal?", author: "Priya Sethi" } }],
			},
			{
				id: "send-channel", label: "Send channel message", kind: "action", description: "Posts in a channel as the workflow.", testNote: "Testing posts a real message.",
				fields: [
					{ id: "channel", label: "Channel", kind: "select", required: true, fromAccount: true, mappable: true },
					{ id: "message", label: "Message", kind: "long", required: true, type: "text" },
					{ id: "notify", label: "Notify the channel", kind: "boolean", mappable: true },
				],
				outputs: [{ path: "link", label: "Message link", type: "url", sample: "https://chat.northwind.example/m/5512" }],
			},
			{
				id: "send-direct", label: "Send direct message", kind: "action", description: "Messages one person.", testNote: "Testing sends a real message.",
				fields: [{ id: "person", label: "Person", kind: "text", required: true, type: "email", hint: "Their email, or data with one." }, { id: "message", label: "Message", kind: "long", required: true, type: "text" }],
				outputs: [{ path: "link", label: "Message link", type: "url", sample: "https://chat.northwind.example/m/5513" }],
			},
		],
	},
	{
		id: "mail", name: "Mail", category: "Communication", auth: true, emoji: "✉",
		description: "Send and receive email.",
		events: [
			{
				id: "send-email", label: "Send email", kind: "action", description: "Sends from the connected address.", testNote: "Testing sends a real email.",
				fields: [{ id: "to", label: "To", kind: "text", required: true, type: "email" }, { id: "subject", label: "Subject", kind: "text", required: true, type: "text" }, { id: "body", label: "Body", kind: "long", required: true, type: "text" }],
				outputs: [{ path: "id", label: "Message ID", type: "text", sample: "m_20931" }],
			},
			{
				id: "new-email", label: "New email", kind: "trigger", description: "Starts when an email arrives.", fields: [],
				outputs: [{ path: "from", label: "From", type: "email", sample: "iris@morrow.example" }, { path: "subject", label: "Subject", type: "text", sample: "Demo next week?" }],
				samples: [{ id: "mail-1", label: "Demo next week?", detail: "From iris@morrow.example", values: { from: "iris@morrow.example", subject: "Demo next week?" } }],
			},
		],
	},
	{
		id: "sheets", name: "Sheets", category: "Productivity", auth: true, emoji: "▦",
		description: "Rows in a spreadsheet.",
		events: [
			{
				id: "add-row", label: "Add row", kind: "action", description: "Adds a row at the bottom.", testNote: "Testing adds a real row.",
				fields: [{ id: "sheet", label: "Sheet", kind: "select", required: true, fromAccount: true }, { id: "values", label: "Values", kind: "long", required: true, hint: "One cell per line." }],
				outputs: [{ path: "row", label: "Row number", type: "number", sample: "214" }],
			},
			{
				id: "new-row", label: "New row", kind: "trigger", description: "Starts when a row is added.", fields: [{ id: "sheet", label: "Sheet", kind: "select", required: true, fromAccount: true }],
				outputs: [{ path: "row", label: "Row", type: "list", sample: "Halcyon Health, 240, Jonah" }],
				samples: [{ id: "row-213", label: "Row 213", detail: "Halcyon Health, 240, Jonah", values: { row: "Halcyon Health, 240, Jonah" } }],
			},
		],
	},
	{
		id: "tasks", name: "Task Board", category: "Productivity", auth: true, emoji: "☐",
		description: "Tasks and projects.",
		events: [{
			id: "create-task", label: "Create task", kind: "action", description: "Adds a task to a project.", testNote: "Testing creates a real task.",
			fields: [{ id: "title", label: "Title", kind: "text", required: true, type: "text" }, { id: "assignee", label: "Assignee", kind: "text", type: "text" }, { id: "due", label: "Due", kind: "text", type: "date" }],
			outputs: [{ path: "id", label: "Task ID", type: "text", sample: "T-482" }],
		}],
	},
	{
		id: "billing", name: "Billing", category: "Payments", auth: true, emoji: "$",
		description: "Payments, invoices and subscriptions.",
		events: [
			{
				id: "subscription-canceled", label: "Subscription canceled", kind: "trigger", description: "Starts when a customer cancels.", fields: [],
				outputs: [{ path: "customer", label: "Customer", type: "text", sample: "Brightline Studio" }, { path: "email", label: "Billing email", type: "email", sample: "ana@brightline.example" }, { path: "mrr", label: "Monthly revenue", type: "number", currency: "USD", sample: "480" }],
				samples: [{ id: "sub-77", label: "Brightline Studio", detail: "$480 a month", values: { customer: "Brightline Studio", email: "ana@brightline.example", mrr: "480" } }],
			},
			{
				id: "payment-failed", label: "Payment failed", kind: "trigger", description: "Starts when a card payment is declined.", fields: [],
				outputs: [
					{ path: "customer", label: "Customer", type: "text", sample: "Kestrel Labs" }, { path: "email", label: "Billing email", type: "email", sample: "finance@kestrel.example" },
					{ path: "amount", label: "Amount", type: "number", currency: "USD", sample: "1290" }, { path: "decline", label: "Decline reason", type: "text", sample: "Card expired" },
				],
				samples: [{ id: "pay-3310", label: "Kestrel Labs, $1,290", detail: "Card expired", values: { customer: "Kestrel Labs", email: "finance@kestrel.example", amount: "1290", decline: "Card expired" } }],
			},
			{
				id: "create-invoice", label: "Create invoice", kind: "action", description: "Drafts an invoice.", testNote: "Testing drafts a real invoice.",
				fields: [{ id: "customer", label: "Customer email", kind: "text", required: true, type: "email" }, { id: "amount", label: "Amount", kind: "text", required: true, type: "number" }],
				outputs: [{ path: "invoice", label: "Invoice number", type: "text", sample: "INV-2208" }],
			},
		],
	},
	{
		id: "helpdesk", name: "Help Desk", category: "Support", auth: true, emoji: "?",
		description: "Support tickets and their replies.",
		events: [
			{
				id: "new-ticket", label: "New ticket", kind: "trigger", description: "Starts when a customer opens a ticket.", fields: [],
				outputs: [
					{ path: "subject", label: "Subject", type: "text", sample: "Checkout is down for all our stores" }, { path: "priority", label: "Priority", type: "text", sample: "Urgent" },
					{ path: "requester", label: "Requester email", type: "email", sample: "ops@lumenretail.example" }, { path: "customer", label: "Customer", type: "text", sample: "Lumen Retail" },
					{ path: "url", label: "Ticket link", type: "url", sample: "https://help.northwind.example/t/40917" },
				],
				samples: [
					{ id: "t-40917", label: "Checkout is down for all our stores", detail: "Urgent · Lumen Retail", values: { subject: "Checkout is down for all our stores", priority: "Urgent", requester: "ops@lumenretail.example", customer: "Lumen Retail", url: "https://help.northwind.example/t/40917" } },
					{ id: "t-40912", label: "How do I export last quarter’s invoices?", detail: "Normal · Brightline Studio", values: { subject: "How do I export last quarter’s invoices?", priority: "Normal", requester: "ana@brightline.example", customer: "Brightline Studio", url: "https://help.northwind.example/t/40912" } },
				],
			},
			{
				id: "count-open", label: "Count open tickets", kind: "search", description: "Counts open tickets in a view.",
				fields: [{ id: "view", label: "View", kind: "select", required: true, options: [{ value: "all", label: "All open tickets" }, { value: "urgent", label: "Urgent" }, { value: "waiting", label: "Waiting on us" }] }],
				outputs: [{ path: "count", label: "Open tickets", type: "number", sample: "37" }, { path: "oldest", label: "Oldest waiting", type: "text", sample: "3 days" }],
			},
		],
	},
	{
		id: "calendar", name: "Calendar", category: "Productivity", auth: true, emoji: "▣",
		description: "Events and meetings.",
		events: [
			{
				id: "event-starting", label: "Event starting soon", kind: "trigger", description: "Starts an hour before an event with an outside guest.", fields: [],
				outputs: [
					{ path: "title", label: "Event title", type: "text", sample: "Renewal call: Halcyon Health" }, { path: "start", label: "Starts at", type: "date", sample: "2026-11-30T15:00:00Z" },
					{ path: "guest", label: "Guest email", type: "email", sample: "iris@halcyonhealth.example" },
				],
				samples: [{ id: "ev-221", label: "Renewal call: Halcyon Health", detail: "Today 15:00 · iris@halcyonhealth.example", values: { title: "Renewal call: Halcyon Health", start: "2026-11-30T15:00:00Z", guest: "iris@halcyonhealth.example" } }],
			},
			{
				id: "create-event", label: "Create event", kind: "action", description: "Adds an event and invites the guests.", testNote: "Testing creates a real event and sends invites.",
				fields: [
					{ id: "title", label: "Title", kind: "text", required: true, type: "text" }, { id: "start", label: "Starts", kind: "text", required: true, type: "date", placeholder: "2026-12-07 10:00" },
					{ id: "guests", label: "Guests", kind: "text", type: "email", hint: "Emails, separated by commas." },
				],
				outputs: [{ path: "link", label: "Event link", type: "url", sample: "https://cal.northwind.example/e/8812" }],
			},
		],
	},
	{
		id: "api", name: "API request", category: "Developer tools", auth: true, emoji: "↯",
		description: "Call any app’s API with a saved sign-in, with retries and paging.",
		events: [{
			id: "request", label: "API request", kind: "action", description: "Calls a path under the connection’s address with its sign-in. The sign-in never shows in run history.",
			testNote: "Testing makes a real request.", fields: requestFields, outputs: requestOutputs,
		}],
	},
	{
		id: "warehouse", name: "Data Warehouse", category: "Databases", auth: true, emoji: "⛁",
		disabled: "Your admin hasn’t allowed this app.",
		description: "Query and load tables.",
		events: [{ id: "insert", label: "Insert rows", kind: "action", description: "Loads rows into a table.", fields: [], outputs: [] }],
	},
]

export const appOf = (id: string) => apps.find((a) => a.id === id)
export const eventOf = (app: string, event: string) => appOf(app)?.events.find((e) => e.id === event)

/** The kind of step an app's event makes in the flow diagram. */
export const kindOf = (app: string, event: string): FlowStepKind => {
	const spec = appOf(app)
	const e = eventOf(app, event)
	if (e?.kind === "trigger") return "trigger"
	if (spec?.builtIn !== undefined && spec.builtIn !== "trigger") return spec.builtIn
	return e?.kind === "search" ? "search" : "action"
}

/** What an account-backed select offers once an account is connected. */
export const accountChoices: Readonly<Record<string, ReadonlyArray<{ readonly value: string; readonly label: string }>>> = {
	"chat.channel": ["#sales", "#new-accounts", "#support", "#support-escalations", "#customer-success", "#finance", "#automation-alerts"].map((c) => ({ value: c, label: c })),
	"crm.owner": [{ value: "jonah", label: "Jonah Okafor" }, { value: "priya", label: "Priya Sethi" }, { value: "tariq", label: "Tariq Hassan" }],
	"sheets.sheet": [{ value: "pipeline", label: "Pipeline 2026" }, { value: "events-archive", label: "Event sign-ups (archive)" }, { value: "hires", label: "New hires 2026" }],
}

export const ConnectionStatus = /* @__PURE__ */ Schema.Literals(["connected", "expired"])
export const Connection = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	app: Schema.String,
	/** "Sales team (sales@northwind.example)" */
	label: Schema.String,
	status: ConnectionStatus,
	/** why it needs signing in again */
	reason: Schema.optional(Schema.String),
	/** how many workflows have a step that signs in with it */
	usedIn: Schema.optional(Schema.Number),
	/** the member who signed in; it's theirs until they share it */
	owner: Schema.String,
	/** shared with the workspace: anyone's workflows may use it */
	shared: Schema.Boolean,
})
export type Connection = typeof Connection.Type
