import type { DeliverableContent, DeliverableSlide } from "../../../domain/Deliverable.ts"
import type { ScheduledTask } from "../../../domain/Schedule.ts"
import type { App, Deliverable, Entry, Plugin, Receipt, Tab, Task, TaskDetail } from "../domain/Work.ts"

// The sample workspace the in-memory service starts from: four tasks (a deck that's done, invoices
// waiting on your OK, a vendor comparison that runs as you watch, and a board update), the scheduled
// tasks, your apps with what the agent may do in each, and the plugins' commands. A new task picks
// the script nearest to what it asks. Times are minutes before the service starts. Delete this file
// once your backend runs a real agent.

export interface State {
	readonly tasks: ReadonlyArray<Task>
	readonly details: Readonly<Record<string, TaskDetail>>
	readonly scheduled: ReadonlyArray<ScheduledTask>
	readonly apps: ReadonlyArray<App>
	readonly plugins: ReadonlyArray<Plugin>
}

/** One step of a plan: what it's called, what the agent says while on it, what it touches. */
export interface Step {
	readonly label: string
	readonly working: string
	/** how long it takes, in the run's "Worked for" */
	readonly seconds: number
	/** the apps it needs, by id: an app set to Ask first stops the run to ask */
	readonly apps?: ReadonlyArray<string>
	readonly tab?: Tab
	readonly receipts: ReadonlyArray<Omit<Receipt, "id">>
	/** files it reads, into the task's context */
	readonly reads?: ReadonlyArray<string>
}

/** How the agent takes on a kind of job. */
export interface Script {
	readonly restate: string
	readonly folder?: string
	readonly steps: ReadonlyArray<Step>
	readonly deliverable: Omit<Deliverable, "id" | "generating">
	/** "Done — …": what it says with the file */
	readonly reply: string
	readonly ask?: { readonly title: string; readonly tool: string; readonly approve: string; readonly fields: ReadonlyArray<{ readonly label: string; readonly value: string }> }
	/** after approval */
	readonly done: { readonly reply: string; readonly receipt: Omit<Receipt, "id"> }
}

// ---------------------------------------------------------------------------
// Apps and plugins
// ---------------------------------------------------------------------------

export const apps: ReadonlyArray<App> = [
	{ id: "files", name: "Files", mark: { letter: "F", tone: "blue" }, description: "Read and edit files in your drive", access: "always", connected: true, scope: "full" },
	{ id: "browser", name: "Browser", mark: { letter: "B", tone: "gray" }, description: "Open sites and read them", access: "always", connected: true, scope: "view" },
	{ id: "sheets", name: "Spreadsheets", mark: { letter: "S", tone: "green" }, description: "Make and edit spreadsheets", access: "always", connected: true, scope: "full" },
	{ id: "chat", name: "Team chat", mark: { letter: "T", tone: "purple" }, description: "Read channels and post messages", access: "ask", connected: true, scope: "full", warning: "Can post as you" },
	{ id: "mail", name: "Mail", mark: { letter: "M", tone: "red" }, description: "Read, draft and send email", access: "ask", connected: true, scope: "full", warning: "Can send email as you" },
	{ id: "calendar", name: "Calendar", mark: { letter: "C", tone: "indigo" }, description: "See your events and add new ones", access: "ask", connected: true, scope: "full" },
	{ id: "ledger", name: "Accounting", mark: { letter: "A", tone: "orange" }, description: "Read invoices and payments", access: "ask", connected: true, scope: "view" },
	{ id: "crm", name: "CRM", mark: { letter: "R", tone: "yellow" }, description: "Read accounts and deals", access: "ask", connected: false, scope: "view" },
]

export const plugins: ReadonlyArray<Plugin> = [
	{ id: "sales", name: "Sales", commands: [
		{ name: "account-plan", description: "Update an account deck from the data room", prompt: "Add a forecast slide to the Halden account deck from the data room." },
		{ name: "research-prospect", description: "Everything to know before a first call", prompt: "Research Larkspur Labs before Thursday's call and give me a one-page brief." },
		{ name: "call-prep", description: "Talking points and risks for a customer meeting", prompt: "Prep me for tomorrow's renewal call with Halden: talking points, risks and asks." },
	] },
	{ id: "finance", name: "Finance", commands: [
		{ name: "reconcile", description: "Match last month's invoices to payments", prompt: "Reconcile last month's invoices against the payments and flag anything that doesn't match." },
		{ name: "vendor-compare", description: "Compare vendors' pricing in a sheet", prompt: "Research three vendors for our expense tool and compare them in a sheet." },
	] },
	{ id: "ops", name: "Operations", commands: [
		{ name: "board-update", description: "Draft the board update from the metrics", prompt: "Draft the Q4 board update from the metrics doc." },
		{ name: "weekly-review", description: "What changed this week, in one page", prompt: "Write this week's review: what shipped, what slipped, and what needs a decision." },
	] },
]

// ---------------------------------------------------------------------------
// Pages the browser shows
// ---------------------------------------------------------------------------

const dataRoom: Tab = {
	id: "data-room", title: "Halden · Data room", url: "https://files.brightwell.example/halden/data-room", mark: { letter: "F", tone: "blue" },
	page: { _tag: "Folder", path: "Halden / Data room", files: [
		{ name: "Halden-Account-Plan.pptx", modified: "Nov 21", by: "Nina Kowalski", open: true },
		{ name: "Halden-usage-Q4.xlsx", modified: "Nov 28", by: "Usage export" },
		{ name: "Pilot-proposal-v3.docx", modified: "Nov 19", by: "Jamal Carter" },
		{ name: "Security-review-notes.md", modified: "Nov 26", by: "Priya Anand" },
		{ name: "Pricing-options.xlsx", modified: "Nov 12", by: "Nina Kowalski" },
	] },
}

const haldenChannel: Tab = {
	id: "acct-halden", title: "#acct-halden", url: "https://chat.brightwell.example/c/acct-halden", mark: { letter: "T", tone: "purple" },
	page: { _tag: "Channel", channel: "acct-halden", messages: [
		{ id: "m1", who: "Jamal Carter", at: "Nov 25", text: "Elena confirmed they want forecasting in the pilot, not just reporting." },
		{ id: "m2", who: "Priya Anand", at: "Nov 26", text: "Their CISO still needs the audit log and data-boundary answers before Jan 15.", lit: true },
		{ id: "m3", who: "Nina Kowalski", at: "Nov 28", text: "If governance clears, expansion is roughly +$1.2M ARR. Let's say that plainly in the deck." },
	] },
}

const pricing = (id: string, vendor: string, tone: Tab["mark"]["tone"], tagline: string, plans: Extract<Tab["page"], { _tag: "Pricing" }>["plans"]): Tab => ({
	id, title: `${vendor} — Pricing`, url: `https://${vendor.toLowerCase()}.example/pricing`, mark: { letter: vendor[0]!, tone },
	page: { _tag: "Pricing", vendor, tagline, tone, plans },
})

const fernway = pricing("fernway", "Fernway", "green", "Expenses that close themselves.", [
	{ name: "Starter", price: "$8", unit: "/seat/mo", features: ["Cards and receipts", "Basic approvals"] },
	{ name: "Team", price: "$14", unit: "/seat/mo", features: ["SSO", "Audit log", "Accounting sync"], popular: true },
	{ name: "Business", price: "$22", unit: "/seat/mo", features: ["Custom policies", "API", "Priority support"] },
])
const quillstack = pricing("quillstack", "Quillstack", "indigo", "One place for every receipt.", [
	{ name: "Basic", price: "$10", unit: "/seat/mo", features: ["Receipts", "Approvals"] },
	{ name: "Pro", price: "$18", unit: "/seat/mo", features: ["SSO", "Accounting sync", "API"], popular: true },
	{ name: "Enterprise", price: "Talk to us", unit: "", features: ["Audit log", "SLA"] },
])
const orbitly = pricing("orbitly", "Orbitly", "orange", "Spend, sorted.", [
	{ name: "Core", price: "$12", unit: "/seat/mo", features: ["Cards", "Receipts", "Approvals"] },
	{ name: "Plus", price: "$16", unit: "/seat/mo", features: ["SSO", "API"], popular: true },
	{ name: "Scale", price: "$25", unit: "/seat/mo", features: ["Audit log", "Accounting sync", "24/7 support"] },
])

const opsChannel: Tab = {
	id: "ops-tools", title: "#ops-tools", url: "https://chat.brightwell.example/c/ops-tools", mark: { letter: "T", tone: "purple" },
	page: { _tag: "Channel", channel: "ops-tools", messages: [
		{ id: "o1", who: "Elena Ortiz", at: "Nov 20", text: "Whatever we pick has to sync with the ledger. Manual exports are killing month-end." },
		{ id: "o2", who: "Jamal Carter", at: "Nov 24", text: "SSO is a must; security won't approve anything without it.", lit: true },
		{ id: "o3", who: "Priya Anand", at: "Nov 27", text: "Budget is about $8k a year for 40 people." },
	] },
}

const payments: Tab = {
	id: "payments", title: "Payments · November", url: "https://books.brightwell.example/payments?month=2026-11", mark: { letter: "A", tone: "orange" },
	page: { _tag: "Ledger", title: "Payments · November", rows: [
		{ id: "p1", date: "Nov 28", text: "Marlow Freight · 7731", amount: "−$2,480.00", lit: true },
		{ id: "p2", date: "Nov 26", text: "Kestrel Foods · 4471", amount: "−$2,016.00" },
		{ id: "p3", date: "Nov 21", text: "Birch & Co · 2208", amount: "−$415.50" },
		{ id: "p4", date: "Nov 18", text: "Alder Supply · 4410", amount: "−$1,895.00", lit: true },
		{ id: "p5", date: "Nov 14", text: "Copperline Print · 9902", amount: "−$3,120.00" },
	] },
}

const metricsDoc: Tab = {
	id: "metrics", title: "Q4 metrics", url: "https://files.brightwell.example/finance/q4-metrics", mark: { letter: "F", tone: "blue" },
	page: { _tag: "Note", title: "Q4 metrics (live)", lines: ["Revenue $4.12M, up 18% on Q3", "Net revenue retention 121%", "Burn $410k a month; 26 months of runway", "Hiring: 9 of 12 roles filled"] },
}

const noteTab = (id: string, title: string, lines: ReadonlyArray<string>): Tab =>
	({ id, title, url: `https://files.brightwell.example/notes/${id}`, mark: { letter: "N", tone: "gray" }, page: { _tag: "Note", title, lines } })

// ---------------------------------------------------------------------------
// Deliverables
// ---------------------------------------------------------------------------

const haldenDeck: ReadonlyArray<DeliverableSlide> = [
	{ cover: true, eyebrow: "Account plan · Q1 2027", title: "Halden Health", subtitle: "Strategic account plan for the Dec 9 review" },
	{ eyebrow: "Executive summary", title: "Halden is ready to grow past the pilot", subtitle: "Usage and sponsorship are strong; governance is the one open question.",
		stats: [{ value: "$2.4M", label: "Current ARR" }, { value: "94%", label: "Weekly active seats" }, { value: "+42%", label: "Workflows since January" }],
		bullets: ["Two executive sponsors: Elena Marquez and Marcus Liu", "Forecasting is the next team to onboard", "CISO review due Jan 15"] },
	{ eyebrow: "Account overview", title: "Where we are today",
		bullets: ["Reporting and planning teams live since March", "1,240 seats across 4 regions", "Renewal on Jun 30, 2027", "Net retention 126% over two years"] },
	{ eyebrow: "Adoption", title: "Usage keeps climbing",
		chart: { label: "Workflows run per month (thousands)", bars: [
			{ label: "Jun", value: 6.1, display: "6.1k" }, { label: "Jul", value: 6.8, display: "6.8k" }, { label: "Aug", value: 7.4, display: "7.4k" },
			{ label: "Sep", value: 8, display: "8.0k" }, { label: "Oct", value: 8.9, display: "8.9k" }, { label: "Nov", value: 9.1, display: "9.1k", highlight: true },
		] }, source: "Source: Halden-usage-Q4.xlsx" },
	{ eyebrow: "Stakeholders", title: "Who decides",
		bullets: ["Elena Marquez, COO · sponsor, wants forecasting live by Q2", "Marcus Liu, VP Revenue Ops · champion, owns the pilot", "Priya Shah, CISO · blocker until audit and data-boundary answers land"] },
	{ eyebrow: "Proposal", title: "A focused 60-day forecasting pilot",
		bullets: ["Revenue Ops and one sales region", "Forecast variance alerts and deal-risk summaries", "Weekly read-out to Elena; go or no-go on Mar 15"] },
	{ eyebrow: "Risks", title: "What could slow us down",
		bullets: ["Security review slips past Jan 15", "Budget moves to FY28 if the pilot starts late", "A competing tool is in their procurement queue"] },
	{ eyebrow: "Forecast", title: "$1.2M upside if governance clears by Jan 15", subtitle: "Usage and sponsorship are already there; the CISO's evidence is what unlocks expansion.",
		chart: { label: "Forecast ARR ($M)", bars: [
			{ label: "Today", value: 2.4, display: "$2.4M" }, { label: "FY27 base", value: 2.9, display: "$2.9M" }, { label: "With expansion", value: 3.6, display: "$3.6M", highlight: true },
		] },
		notes: [
			{ label: "Key context", text: "$2.4M ARR · Elena and Marcus sponsor the pilot" },
			{ label: "Recent signals", text: "94% weekly active · 9,100 workflows in November" },
			{ label: "Risks", text: "CISO needs audit-log and data-boundary evidence" },
			{ label: "Next steps", text: "Dec 9 review → Jan 15 security sign-off → Feb 1 pilot" },
		],
		source: "Source: Halden data room and #acct-halden, Q4 2026" },
]

const reconciliation: DeliverableContent = { _tag: "Sheet", sheets: [
	{ name: "Needs a look", columns: [
		{ label: "Invoice", width: 9 }, { label: "Vendor", width: 16 }, { label: "Billed", align: "end", width: 11 }, { label: "Paid", align: "end", width: 11 },
		{ label: "Gap", align: "end", width: 10 }, { label: "What happened", width: 40 },
	], rows: [
		["7731", "Marlow Freight", "$1,240.00", "$2,480.00", "+$1,240.00", "Paid twice: one pallet billed on two invoices"],
		["4410", "Alder Supply", "$1,920.00", "$1,895.00", "−$25.00", "Their bank kept a transfer fee"],
		["5126", "Copperline Print", "$3,545.00", "—", "−$3,545.00", "No payment found; due Dec 4"],
	], marks: [{ row: 0, tone: "danger" }, { row: 1, tone: "warning" }, { row: 2, tone: "danger" }] },
	{ name: "Summary", columns: [{ label: "", width: 26 }, { label: "Invoices", align: "end", width: 10 }, { label: "Amount", align: "end", width: 14 }], rows: [
		["Received in November", "48", "$186,420.00"],
		["Matched to a payment", "45", "$179,610.00"],
		["Need a look", "3", "$6,705.00"],
	] },
	{ name: "Matched", columns: [
		{ label: "Invoice", width: 9 }, { label: "Vendor", width: 18 }, { label: "Date", width: 9 }, { label: "Amount", align: "end", width: 12 }, { label: "Paid on", width: 9 }, { label: "Reference", width: 14 },
	], rows: [
		["4471", "Kestrel Foods", "Nov 3", "$2,016.00", "Nov 26", "KF-4471"],
		["2208", "Birch & Co", "Nov 4", "$415.50", "Nov 21", "BIRCH 2208"],
		["9902", "Copperline Print", "Nov 6", "$3,120.00", "Nov 14", "CP9902"],
		["6610", "Larch Logistics", "Nov 7", "$8,940.00", "Nov 20", "LL-6610"],
		["3318", "Ferro Metals", "Nov 9", "$12,300.00", "Nov 24", "FM 3318"],
		["1187", "Juniper Office", "Nov 10", "$684.20", "Nov 17", "JO1187"],
		["7702", "Marlow Freight", "Nov 12", "$2,210.00", "Nov 25", "MF7702"],
		["5590", "Tidepool Grocers", "Nov 13", "$5,470.00", "Nov 27", "TG-5590"],
	], total: ["", "45 invoices", "", "$179,610.00", "", ""] },
] }

const vendorSheet: DeliverableContent = { _tag: "Sheet", sheets: [
	{ name: "Comparison", columns: [
		{ label: "Vendor", width: 12 }, { label: "Plan", width: 10 }, { label: "Per seat / mo", align: "end", width: 13 }, { label: "40 seats / yr", align: "end", width: 13 },
		{ label: "SSO", width: 6 }, { label: "Ledger sync", width: 11 }, { label: "Audit log", width: 9 }, { label: "Fit", width: 34 },
	], rows: [
		["Fernway", "Team", "$14", "$6,720", "Yes", "Yes", "Yes", "Best fit: everything we need, under budget"],
		["Orbitly", "Scale", "$25", "$12,000", "Yes", "Yes", "Yes", "Fits, but over the $8k budget"],
		["Quillstack", "Pro", "$18", "$8,640", "Yes", "Yes", "No", "No audit log below Enterprise"],
	], marks: [{ row: 0, tone: "success" }] },
	{ name: "Sources", columns: [{ label: "Vendor", width: 12 }, { label: "Page", width: 34 }, { label: "Checked", width: 10 }], rows: [
		["Fernway", "fernway.example/pricing", "Today"],
		["Quillstack", "quillstack.example/pricing", "Today"],
		["Orbitly", "orbitly.example/pricing", "Today"],
		["Team needs", "#ops-tools, Nov 20–27", "Today"],
	] },
] }

const boardUpdate: DeliverableContent = { _tag: "Document", pages: [
	{ blocks: [
		{ _tag: "Heading", level: 1, text: "Q4 board update" },
		{ _tag: "Paragraph", text: "Brightwell closed the quarter ahead of plan. Revenue grew 18% on Q3 to $4.12M, retention stayed above 120%, and we filled nine of twelve open roles." },
		{ _tag: "Callout", text: "Decision needed: approve the $1.1M FY27 hiring plan so recruiting can start in January." },
		{ _tag: "Heading", level: 2, text: "Highlights" },
		{ _tag: "Bullets", items: ["Net revenue retention 121%, up from 116%", "Two enterprise logos: Halden Health and Larch Logistics", "Forecasting moved from beta to general availability"] },
	] },
	{ blocks: [
		{ _tag: "Heading", level: 2, text: "Financials" },
		{ _tag: "Table", table: { columns: ["", "Q3", "Q4", "Change"], rows: [
			["Revenue", "$3.49M", "$4.12M", "+18%"], ["Gross margin", "71%", "73%", "+2 pts"], ["Monthly burn", "$455k", "$410k", "−10%"], ["Runway", "22 mo", "26 mo", "+4 mo"],
		] } },
		{ _tag: "Paragraph", text: "Burn fell as the support team moved to the new tooling; we expect it to hold near $400k through Q1." },
		{ _tag: "Heading", level: 2, text: "Risks" },
		{ _tag: "Bullets", items: ["Two renewals over $500k land in Q2", "Security reviews are lengthening enterprise cycles"] },
	] },
	{ blocks: [
		{ _tag: "Heading", level: 2, text: "Next quarter" },
		{ _tag: "Bullets", items: ["Launch the forecasting add-on to all customers", "Hire the remaining three engineering roles", "Halden expansion decision by Feb 1"] },
		{ _tag: "Paragraph", text: "Full metrics are in the Q4 metrics doc; the appendix lists every number with its source." },
	] },
] }

/** A short deck about a subject, for a new task that asks for slides. */
const deckAbout = (subject: string): DeliverableContent => ({ _tag: "Slides", slides: [
	{ cover: true, eyebrow: "Draft for review", title: subject, subtitle: "Prepared from the files and channels you shared" },
	{ eyebrow: "Summary", title: "The short version", bullets: ["What changed since the last review", "Where the numbers point", "What we need from the room"] },
	{ eyebrow: "Numbers", title: "Trend over the last six months",
		chart: { label: "Index (June = 100)", bars: [
			{ label: "Jun", value: 100, display: "100" }, { label: "Jul", value: 104, display: "104" }, { label: "Aug", value: 109, display: "109" },
			{ label: "Sep", value: 113, display: "113" }, { label: "Oct", value: 118, display: "118" }, { label: "Nov", value: 124, display: "124", highlight: true },
		] }, source: "Source: files in your drive" },
	{ eyebrow: "Next steps", title: "What happens next", bullets: ["Review this draft", "Tell me what to change", "I'll update the deck and share it"] },
] })

/** A one-page brief, for a new task that doesn't ask for anything else. */
const briefAbout = (subject: string, request: string): DeliverableContent => ({ _tag: "Document", pages: [{ blocks: [
	{ _tag: "Heading", level: 1, text: subject },
	{ _tag: "Paragraph", text: `You asked: “${request}”` },
	{ _tag: "Heading", level: 2, text: "What I found" },
	{ _tag: "Bullets", items: ["The three most relevant files in your drive", "What the team said about it this month", "Two open questions only you can answer"] },
	{ _tag: "Callout", text: "Read the open questions first: they decide the rest." },
	{ _tag: "Heading", level: 2, text: "Suggested next steps" },
	{ _tag: "Bullets", items: ["Answer the open questions", "Share this brief with the people it affects"] },
] }] })

// ---------------------------------------------------------------------------
// Scripts
// ---------------------------------------------------------------------------

const deckScript: Script = {
	restate: "I'll read the data room and #acct-halden, then add one forecast slide to the account deck in its own style.",
	folder: "Halden / Data room",
	steps: [
		{ label: "Read the data room", working: "Reading the data room", seconds: 38, apps: ["files"], tab: dataRoom, reads: ["Halden-usage-Q4.xlsx", "Pilot-proposal-v3.docx", "Security-review-notes.md"], receipts: [
			{ kind: "file", text: "Opened the data room", detail: "5 files", actions: ["Navigate to URL"] },
			{ kind: "sheet", text: "Read Halden-usage-Q4.xlsx", detail: "9,100 workflows in November" },
			{ kind: "document", text: "Read Pilot-proposal-v3.docx" },
		] },
		{ label: "Check the latest feedback", working: "Reading #acct-halden", seconds: 24, apps: ["chat"], tab: haldenChannel, receipts: [
			{ kind: "connector", text: "Read #acct-halden", detail: "12 messages since Nov 20", actions: ["Scroll", "Take screenshot"] },
		] },
		{ label: "Build the forecast", working: "Working out the forecast", seconds: 41, receipts: [
			{ kind: "think", text: "Worked out the forecast", detail: "$2.4M today, $3.6M with expansion" },
		] },
		{ label: "Add the slide in the deck's style", working: "Adding the slide", seconds: 47, apps: ["files"], receipts: [
			{ kind: "slides", text: "Added slide 8 to Halden-Account-Plan.pptx", detail: "matched the deck's layout and colors" },
			{ kind: "file", text: "Saved the deck to the data room" },
		] },
	],
	deliverable: { name: "Halden-Account-Plan.pptx", content: { _tag: "Slides", slides: haldenDeck }, changed: [7] },
	reply: "Done — I reviewed the Halden data room and #acct-halden, then added an executive-ready forecast slide as slide 8. It shows forecast ARR with and without the expansion, and the key context, signals, risks and next steps beside it, in the deck's own style.",
	ask: { title: "Share the updated deck with Nina Kowalski", tool: "files.share", approve: "Share", fields: [
		{ label: "File", value: "Halden-Account-Plan.pptx" }, { label: "With", value: "Nina Kowalski · can edit" }, { label: "Note", value: "Slide 8 is new: the forecast." },
	] },
	done: { reply: "Shared with Nina. She can edit it, and she'll get a note that slide 8 is new.", receipt: { kind: "file", text: "Shared Halden-Account-Plan.pptx with Nina Kowalski" } },
}

const reconcileScript: Script = {
	restate: "I'll match every November invoice to a payment, put the ones that don't match on their own sheet, and draft notes to those vendors.",
	folder: "Finance / November close",
	steps: [
		{ label: "Pull November's invoices", working: "Pulling November's invoices", seconds: 34, apps: ["ledger"], receipts: [
			{ kind: "connector", text: "Pulled 48 invoices from Accounting", detail: "$186,420.00" },
		] },
		{ label: "Pull the payments", working: "Pulling the payments", seconds: 29, apps: ["ledger", "browser"], tab: payments, receipts: [
			{ kind: "browser", text: "Opened Payments · November", actions: ["Navigate to URL", "Click", "Scroll"] },
			{ kind: "connector", text: "Pulled 46 payments", detail: "$181,505.00" },
		] },
		{ label: "Match them up", working: "Matching invoices to payments", seconds: 58, receipts: [
			{ kind: "think", text: "Matched 45 of 48 invoices", detail: "by amount, date and reference" },
		] },
		{ label: "Write up what doesn't match", working: "Writing up the mismatches", seconds: 36, apps: ["sheets"], receipts: [
			{ kind: "sheet", text: "Made November-Reconciliation.xlsx", detail: "3 sheets" },
		] },
	],
	deliverable: { name: "November-Reconciliation.xlsx", content: reconciliation },
	reply: "Done — 45 of November's 48 invoices match a payment. The 3 that don't are on the first sheet: Marlow Freight was paid twice ($1,240 back to us), Alder's bank kept a $25 fee, and Copperline's $3,545 hasn't been paid yet.",
	ask: { title: "Email the 3 vendors about their invoices", tool: "mail.send", approve: "Send", fields: [
		{ label: "To", value: "Marlow Freight, Alder Supply, Copperline Print" }, { label: "Says", value: "What we found, the amount, and what we'll do" }, { label: "From", value: "ap@brightwell.example" },
	] },
	done: { reply: "Sent. I'll watch for Marlow's refund and Copperline's reply, and update the sheet when they land.", receipt: { kind: "mail", text: "Sent 3 emails", detail: "Marlow Freight, Alder Supply, Copperline Print" } },
}

const vendorScript: Script = {
	restate: "I'll read three vendors' pricing pages, check them against what the team needs, and compare them in a sheet.",
	folder: "Operations / Tools",
	steps: [
		{ label: "Read Fernway's pricing", working: "Reading Fernway's pricing", seconds: 26, apps: ["browser"], tab: fernway, receipts: [
			{ kind: "browser", text: "Opened fernway.example/pricing", actions: ["Navigate to URL", "Scroll", "Take screenshot"] },
		] },
		{ label: "Read Quillstack's pricing", working: "Reading Quillstack's pricing", seconds: 24, apps: ["browser"], tab: quillstack, receipts: [
			{ kind: "browser", text: "Opened quillstack.example/pricing", actions: ["Navigate to URL", "Click", "Scroll"] },
		] },
		{ label: "Read Orbitly's pricing", working: "Reading Orbitly's pricing", seconds: 22, apps: ["browser"], tab: orbitly, receipts: [
			{ kind: "browser", text: "Opened orbitly.example/pricing", actions: ["Navigate to URL", "Scroll"] },
		] },
		{ label: "Check what the team needs", working: "Reading #ops-tools", seconds: 18, apps: ["chat"], tab: opsChannel, receipts: [
			{ kind: "connector", text: "Read #ops-tools", detail: "SSO, ledger sync, about $8k a year" },
		] },
		{ label: "Compare them in a sheet", working: "Building the comparison", seconds: 40, apps: ["sheets"], receipts: [
			{ kind: "sheet", text: "Made Vendor-Comparison.xlsx", detail: "3 vendors, 8 columns" },
		] },
	],
	deliverable: { name: "Vendor-Comparison.xlsx", content: vendorSheet },
	reply: "Done — Fernway's Team plan is the best fit: SSO, ledger sync and an audit log for $6,720 a year for 40 seats, under the $8k budget. Orbitly fits but costs $12,000; Quillstack has no audit log below Enterprise.",
	ask: { title: "Ask Fernway for a 40-seat quote", tool: "mail.send", approve: "Send", fields: [
		{ label: "To", value: "sales@fernway.example" }, { label: "Asks for", value: "Team plan, 40 seats, annual billing" }, { label: "From", value: "you" },
	] },
	done: { reply: "Sent the request. Fernway usually answers within a day; I'll add their quote to the sheet.", receipt: { kind: "mail", text: "Emailed sales@fernway.example", detail: "40-seat quote" } },
}

const boardScript: Script = {
	restate: "I'll read the Q4 metrics doc, draft the board update in our usual shape, and flag the one decision the board needs to make.",
	folder: "Finance / Board",
	steps: [
		{ label: "Read the metrics doc", working: "Reading the metrics doc", seconds: 30, apps: ["files"], tab: metricsDoc, reads: ["Q4-metrics.xlsx", "Hiring-plan-FY27.docx"], receipts: [
			{ kind: "file", text: "Read Q4 metrics", detail: "revenue, retention, burn, hiring" },
		] },
		{ label: "Draft the update", working: "Drafting the update", seconds: 72, apps: ["files"], receipts: [
			{ kind: "document", text: "Wrote Q4-Board-Update.docx", detail: "3 pages" },
		] },
		{ label: "Check every number", working: "Checking the numbers", seconds: 28, receipts: [
			{ kind: "think", text: "Checked 14 numbers against the metrics doc" },
		] },
	],
	deliverable: { name: "Q4-Board-Update.docx", content: boardUpdate },
	reply: "Done — the Q4 board update is three pages: highlights, financials and next quarter, with the hiring plan called out as the decision the board needs to make.",
	ask: { title: "Post the draft in #leadership", tool: "chat.post", approve: "Post", fields: [{ label: "Channel", value: "#leadership" }, { label: "Message", value: "Q4 board update draft for review by Friday" }] },
	done: { reply: "Posted in #leadership with a Friday deadline for comments.", receipt: { kind: "connector", text: "Posted in #leadership" } },
}

const churnSummary: DeliverableContent = { _tag: "Document", pages: [{ blocks: [
	{ _tag: "Heading", level: 1, text: "Q4 churn" },
	{ _tag: "Paragraph", text: "We lost 6 of 212 customers in Q4, $96k of ARR. Gross revenue churn fell to 2.3% from 3.1% in Q3; expansion more than covered it, so net revenue retention rose to 121%." },
	{ _tag: "Table", table: { columns: ["", "Q3", "Q4", "Change"], rows: [
		["Customers lost", "9", "6", "−3"], ["ARR lost", "$108k", "$96k", "−11%"], ["Gross revenue churn", "3.1%", "2.3%", "−0.8 pts"], ["Net revenue retention", "116%", "121%", "+5 pts"],
	] } },
	{ _tag: "Heading", level: 2, text: "Why they left" },
	{ _tag: "Bullets", items: ["Four were under 20 seats and moved to a cheaper tool", "Two were acquired; the buyer's tool won"] },
	{ _tag: "Callout", text: "Watch: two renewals over $500k land in Q2. Both sponsors are engaged." },
] }] }

const churnScript: Script = {
	restate: "I'll pull Q4 churn from the metrics doc, compare it with Q3, and fit it on one page for Friday's board pack.",
	folder: "Finance / Board",
	steps: [
		{ label: "Read the metrics doc", working: "Reading the metrics doc", seconds: 24, apps: ["files"], tab: metricsDoc, reads: ["Q4-metrics.xlsx"], receipts: [
			{ kind: "file", text: "Read Q4 metrics", detail: "customers, ARR, retention" },
		] },
		{ label: "Write the summary", working: "Writing the summary", seconds: 41, apps: ["files"], receipts: [
			{ kind: "document", text: "Wrote Q4-Churn-Summary.docx", detail: "1 page" },
		] },
		{ label: "Check every number", working: "Checking the numbers", seconds: 18, receipts: [
			{ kind: "think", text: "Checked 8 numbers against the metrics doc" },
		] },
	],
	deliverable: { name: "Q4-Churn-Summary.docx", content: churnSummary },
	reply: "Done — one page: churn fell to 2.3% of revenue (6 customers, $96k ARR), net retention rose to 121%, and the two big Q2 renewals are flagged.",
	ask: { title: "Add it to Friday's board pack", tool: "files.move", approve: "Add", fields: [{ label: "File", value: "Q4-Churn-Summary.docx" }, { label: "To", value: "Finance / Board / Board pack" }] },
	done: { reply: "Added to the board pack.", receipt: { kind: "file", text: "Moved Q4-Churn-Summary.docx", detail: "Board pack" } },
}

/** A one-page brief written from named sources, for the sample commands that ask for one. */
const pageScript = (options: {
	readonly restate: string
	readonly read: Step
	readonly name: string
	readonly blocks: Extract<DeliverableContent, { _tag: "Document" }>["pages"][number]["blocks"]
	readonly reply: string
}): Script => ({
	restate: options.restate,
	steps: [
		options.read,
		{ label: "Write the brief", working: "Writing the brief", seconds: 38, apps: ["files"], receipts: [{ kind: "document", text: `Wrote ${options.name}`, detail: "1 page" }] },
	],
	deliverable: { name: options.name, content: { _tag: "Document", pages: [{ blocks: options.blocks }] } },
	reply: options.reply,
	ask: { title: "Email the brief to yourself", tool: "mail.send", approve: "Send", fields: [{ label: "To", value: "you" }, { label: "Attach", value: options.name }] },
	done: { reply: "Sent to your inbox.", receipt: { kind: "mail", text: "Emailed the brief to you" } },
})

const callPrepScript = pageScript({
	restate: "I'll read the Halden data room and #acct-halden, then put the talking points, risks and asks for the renewal call on one page.",
	read: { label: "Read the account", working: "Reading the data room", seconds: 34, apps: ["files", "chat"], tab: dataRoom, reads: ["Halden-usage-Q4.xlsx", "Security-review-notes.md"], receipts: [
		{ kind: "file", text: "Read the Halden data room", detail: "2 files" }, { kind: "connector", text: "Read #acct-halden", detail: "this month" },
	] },
	name: "Halden-Renewal-Call.docx",
	blocks: [
		{ _tag: "Heading", level: 1, text: "Halden renewal call" },
		{ _tag: "Heading", level: 2, text: "Talking points" },
		{ _tag: "Bullets", items: ["94% of seats are active every week", "Workflows are up 42% since January", "The pilot team wants forecasting for the whole region"] },
		{ _tag: "Heading", level: 2, text: "Risks" },
		{ _tag: "Bullets", items: ["Their security review is still open; it has slowed two other deals", "Their new CFO hasn't joined a call yet"] },
		{ _tag: "Heading", level: 2, text: "Asks" },
		{ _tag: "Bullets", items: ["A two-year renewal at the current rate", "An intro to the CFO before Feb 1"] },
	],
	reply: "Done — one page: three talking points, the two risks (the open security review and a new CFO), and the two asks.",
})

const prospectScript = pageScript({
	restate: "I'll read Larkspur Labs' site and recent news, then write a one-page brief for Thursday's call.",
	read: { label: "Read about Larkspur", working: "Reading the web", seconds: 41, apps: ["browser"], receipts: [{ kind: "browser", text: "Read 5 pages", actions: ["Navigate to URL", "Scroll"] }] },
	name: "Larkspur-Labs-Brief.docx",
	blocks: [
		{ _tag: "Heading", level: 1, text: "Larkspur Labs" },
		{ _tag: "Paragraph", text: "Lab-automation software for mid-size biotech. About 140 people, Series B in March, three finance hires since." },
		{ _tag: "Heading", level: 2, text: "Why they might buy" },
		{ _tag: "Bullets", items: ["They're hiring a head of FP&A: forecasting is about to be someone's job", "Their pricing moved to usage-based, which makes revenue harder to predict"] },
		{ _tag: "Heading", level: 2, text: "Questions for the call" },
		{ _tag: "Bullets", items: ["Who owns the forecast today, and in what tool?", "When does the new FP&A lead start?"] },
	],
	reply: "Done — one page on Larkspur Labs: who they are, two reasons they might buy now, and the questions to ask on Thursday.",
})

const weeklyScript = pageScript({
	restate: "I'll read this week's channels, then write what shipped, what slipped and what needs a decision on one page.",
	read: { label: "Read the week", working: "Reading the channels", seconds: 29, apps: ["chat"], receipts: [{ kind: "connector", text: "Read 4 channels", detail: "this week" }] },
	name: "Weekly-Review.docx",
	blocks: [
		{ _tag: "Heading", level: 1, text: "This week" },
		{ _tag: "Heading", level: 2, text: "Shipped" },
		{ _tag: "Bullets", items: ["Forecasting is generally available", "Invoices export to the ledger nightly"] },
		{ _tag: "Heading", level: 2, text: "Slipped" },
		{ _tag: "Bullets", items: ["SSO for the admin console moves a week: the security review isn't done"] },
		{ _tag: "Heading", level: 2, text: "Needs a decision" },
		{ _tag: "Bullets", items: ["Approve the FY27 hiring plan so recruiting can start in January"] },
	],
	reply: "Done — two things shipped, SSO slipped a week, and one decision is waiting on you: the FY27 hiring plan.",
})

/** A task's title from the request that started it: its first sentence, short. */
export const titleFor = (text: string) => {
	const first = text.trim().split(/(?<=[.?!])\s|\n/u)[0]!.replace(/[.?!]+$/u, "").trim()
	const title = first.charAt(0).toUpperCase() + first.slice(1)
	return title.length > 52 ? `${title.slice(0, 51).trimEnd()}…` : title
}

/** A file name from a title: "Q1 sales review" → "Q1-Sales-Review". */
export const fileNameFor = (title: string) =>
	title.replace(/[^\p{L}\p{N}\s-]/gu, "").trim().split(/\s+/u).filter((w) => !/^(a|an|the|for|on|of|and|to|in|with|about)$/iu.test(w))
		.slice(0, 5).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join("-") || "Draft"

/** The plan for a new task, from what it asks. */
export const scriptFor = (text: string): Script => {
	const lower = text.toLowerCase()
	if (/halden/u.test(lower) && /(slide|deck|forecast)/u.test(lower)) return deckScript
	if (/reconcil|invoice/u.test(lower)) return reconcileScript
	if (/vendor|compare|pricing/u.test(lower)) return vendorScript
	if (/churn/u.test(lower)) return churnScript
	if (/halden/u.test(lower) && /renewal|call/u.test(lower)) return callPrepScript
	if (/larkspur/u.test(lower)) return prospectScript
	if (/week'?s review|weekly review/u.test(lower)) return weeklyScript
	if (/board update/u.test(lower)) return boardScript
	const title = titleFor(text)
	const subject = title
		.replace(/^(please\s+)?(make|build|create|draft|write|prepare|prep|put together|turn)\s+(me\s+)?((a|an|the)\s+)?/iu, "")
		.replace(/^(short\s+)?(deck|slides|presentation|brief|doc|document|one-pager)\s+(on|about|for|covering)\s+/iu, "")
	const name = fileNameFor(subject.charAt(0).toUpperCase() + subject.slice(1))
	if (/slide|deck|presentation/u.test(lower)) {
		return {
			restate: `I'll gather what's in your files and the team's channels, then build a short deck on ${subject}.`,
			steps: [
				{ label: "Find the source files", working: "Searching your drive", seconds: 31, apps: ["files"], receipts: [{ kind: "search", text: "Searched your drive", detail: "6 matching files" }] },
				{ label: "Read what the team said", working: "Reading the channels", seconds: 22, apps: ["chat"], receipts: [{ kind: "connector", text: "Read 2 channels", detail: "this month" }] },
				{ label: "Build the deck", working: "Building the deck", seconds: 64, apps: ["files"], receipts: [{ kind: "slides", text: `Made ${name}.pptx`, detail: "4 slides" }] },
			],
			deliverable: { name: `${name}.pptx`, content: deckAbout(subject.charAt(0).toUpperCase() + subject.slice(1)) },
			reply: `Done — the deck is four slides: the short version, the six-month trend and next steps. It's a draft; tell me what to change.`,
			ask: { title: "Share the deck with your team", tool: "files.share", approve: "Share", fields: [{ label: "File", value: `${name}.pptx` }, { label: "With", value: "Your team · can comment" }] },
			done: { reply: "Shared. Your team can comment on it now.", receipt: { kind: "file", text: `Shared ${name}.pptx`, detail: "your team" } },
		}
	}
	return {
		restate: `I'll look through your files and the web, then write it up as a one-page brief you can share.`,
		steps: [
			{ label: "Look through your files", working: "Searching your drive", seconds: 28, apps: ["files"], receipts: [{ kind: "search", text: "Searched your drive", detail: "4 matching files" }] },
			{ label: "Check the web", working: "Reading the web", seconds: 35, apps: ["browser"], tab: noteTab("notes", "Notes", [text.trim()]), receipts: [{ kind: "browser", text: "Read 3 pages", actions: ["Navigate to URL", "Scroll"] }] },
			{ label: "Write the brief", working: "Writing the brief", seconds: 46, apps: ["files"], receipts: [{ kind: "document", text: `Wrote ${name}.docx`, detail: "1 page" }] },
		],
		deliverable: { name: `${name}.docx`, content: briefAbout(subject.charAt(0).toUpperCase() + subject.slice(1), text.trim()) },
		reply: "Done — the brief is one page: what I found, the two questions only you can answer, and next steps.",
		ask: { title: "Email the brief to yourself", tool: "mail.send", approve: "Send", fields: [{ label: "To", value: "you" }, { label: "Attach", value: `${name}.docx` }] },
		done: { reply: "Sent to your inbox.", receipt: { kind: "mail", text: "Emailed the brief to you" } },
	}
}

// ---------------------------------------------------------------------------
// The sample state
// ---------------------------------------------------------------------------

const receiptsOf = (script: Script) => script.steps.flatMap((step, s) => step.receipts.map((r, i): Receipt => ({ id: `r${s}-${i}`, ...r })))
const secondsOf = (script: Script) => script.steps.reduce((total, step) => total + step.seconds, 0)
const appsOf = (script: Script) => [...new Set(script.steps.flatMap((step) => step.apps ?? []))]
const filesOf = (script: Script) => script.steps.flatMap((step) => step.reads ?? []).map((name) => ({ id: name, name }))

/** A task the agent has finished: its request, plan, run, file, reply and approval. */
const finished = (id: string, script: Script, request: string, at: (minutes: number) => string, ago: number, answered: "approve" | "pending"): TaskDetail => {
	const deliverable: Deliverable = { id: `${id}-file`, ...script.deliverable }
	const entries: Array<Entry> = [
		{ _tag: "Person", id: `${id}-1`, at: at(ago + 6), text: request },
		{ _tag: "Plan", id: `${id}-2`, at: at(ago + 6), text: script.restate },
		{ _tag: "Run", id: `${id}-3`, at: at(ago + 5), seconds: secondsOf(script), running: false, receipts: receiptsOf(script) },
		{ _tag: "Output", id: `${id}-4`, at: at(ago + 1), deliverable: deliverable.id },
		{ _tag: "Reply", id: `${id}-5`, at: at(ago + 1), text: script.reply },
	]
	if (script.ask !== undefined) {
		entries.push({
			_tag: "Ask", id: `${id}-6`, at: at(ago), title: script.ask.title, tool: script.ask.tool, fields: script.ask.fields,
			choices: [{ id: "approve", label: script.ask.approve, primary: true }, { id: "later", label: "Not now", dismiss: true }],
			state: answered === "approve" ? { _tag: "Answered", choice: "approve", at: at(ago - 2), actor: { id: "callum", name: "Callum Reid", kind: "person" } } : { _tag: "Pending" },
		})
		if (answered === "approve") entries.push({ _tag: "Reply", id: `${id}-7`, at: at(ago - 2), text: script.done.reply })
	}
	return {
		task: id, entries, running: false, active: script.steps.findLast((s) => s.tab !== undefined)?.tab?.id ?? null,
		tabs: script.steps.flatMap((s) => (s.tab === undefined ? [] : [s.tab])),
		deliverables: [deliverable],
		progress: script.steps.map((s, i) => ({ id: `p${i}`, label: s.label, status: "done" })),
		context: { apps: appsOf(script), files: filesOf(script), ...(script.folder === undefined ? {} : { folder: script.folder }) },
	}
}

/** The vendor comparison starts at its first step when someone looks: it runs as you watch. */
export const liveTask = "vendors"

/** The scripts the sample tasks follow, by task id. */
export const seedScripts: Readonly<Record<string, Script>> = {
	"halden-forecast": deckScript,
	"november-invoices": reconcileScript,
	vendors: vendorScript,
	"board-update": boardScript,
}

/** The sample state, with every time `minutes` before `now` (epoch milliseconds). */
export const seed = (now: number): State => {
	const at = (minutes: number) => new Date(now - minutes * 60_000).toISOString()
	const tasks: ReadonlyArray<Task> = [
		{ id: "vendors", title: "Research three vendors and compare them in a sheet", at: at(1), state: "working", unread: false },
		{ id: "november-invoices", title: "Reconcile last month's invoices", at: at(22), state: "waiting", unread: true },
		{ id: "halden-forecast", title: "Add a forecast slide to the Halden account deck", at: at(95), state: "done", unread: false },
		{ id: "board-update", title: "Draft the Q4 board update", at: at(60 * 26), state: "done", unread: false },
	]
	const board = finished("board-update", boardScript, "Draft the Q4 board update from the metrics doc. Same shape as last quarter's.", at, 60 * 26 + 4, "approve")
	const details: Record<string, TaskDetail> = {
		"halden-forecast": finished("halden-forecast", deckScript,
			"I have 20 minutes before the Halden account review. Add one forecast slide to the account deck from the data room and #acct-halden: forecast ARR and the most important account notes.",
			at, 95, "approve"),
		"november-invoices": finished("november-invoices", reconcileScript, "Reconcile last month's invoices against the payments. Flag anything that doesn't match.", at, 22, "pending"),
		"board-update": {
			...board,
			entries: [...board.entries,
				{ _tag: "Person", id: "board-update-8", at: at(60 * 25), text: "Do this every month on the 1st." },
				{ _tag: "Scheduled", id: "board-update-9", at: at(60 * 25 - 1), schedule: "monthly-board", title: "Monthly board metrics", sentence: "On the 1st of every month at 9:00 AM" },
			],
		},
		vendors: {
			task: "vendors", running: true, active: null, tabs: [], deliverables: [],
			entries: [
				{ _tag: "Person", id: "vendors-1", at: at(2), text: "Research three vendors for our expense tool and compare them in a sheet. We're looking at Fernway, Quillstack and Orbitly." },
				{ _tag: "Plan", id: "vendors-2", at: at(2), text: vendorScript.restate },
			],
			progress: vendorScript.steps.map((s, i) => ({ id: `p${i}`, label: s.label, status: "not-started" })),
			context: { apps: appsOf(vendorScript), files: [], folder: "Operations / Tools" },
		},
	}
	const scheduled: ReadonlyArray<ScheduledTask> = [
		{ id: "morning-triage", title: "Morning inbox triage", instruction: "Every weekday morning, read new mail and team-chat DMs, answer what's simple, and give me a list of what needs me.",
			schedule: { repeat: "weekdays", time: "07:30" }, paused: false, lastRun: at(36) },
		{ id: "pipeline-review", title: "Weekly pipeline review", instruction: "Every Monday, refresh the pipeline sheet, say what moved and why, and flag deals at risk before the forecast call.",
			schedule: { repeat: "weekly", time: "08:00", day: 1 }, paused: false, lastRun: at(60 * 24 * 3) },
		{ id: "monthly-board", title: "Monthly board metrics", instruction: "On the 1st, pull last month's metrics, update the board doc, and post the draft in #leadership for review.",
			schedule: { repeat: "monthly", time: "09:00", day: 1 }, paused: false },
		{ id: "price-watch", title: "Vendor price watch", instruction: "Every Friday, check our main vendors' pricing pages and tell me if anything changed.",
			schedule: { repeat: "weekly", time: "16:00", day: 5 }, paused: true, lastRun: at(60 * 24 * 12) },
	]
	return { tasks, details, scheduled, apps, plugins }
}

// ---------------------------------------------------------------------------
// The stress case and an empty workspace
// ---------------------------------------------------------------------------

const longEmail = "bartholomew.fitzgerald@northwind-industries-holdings.example.com"
const longUrl = "https://example.com/workspaces/acme/projects/q3-launch/docs/9f8e7d6c5b4a?tab=comments&filter=unresolved"
const longDeck = "Q3 Board Deck — FINAL (revised) v12 [approved by legal].pptx"
const cameraFile = "IMG_20250914_183022_HDR_portrait_edited_edited.HEIC"

/** The deck job with everything stretched: a long file name, unbroken URLs and emails, a German compound. */
const worstDeckScript: Script = {
	...deckScript,
	restate: `I'll read ${longUrl} and the thread with ${longEmail}, then add one forecast slide to ${longDeck}.`,
	folder: "Northwind Industries Holdings / Board meetings / FY2027 / Q3 / Final (revised) / Approved by legal",
	steps: deckScript.steps.map((step, i) => i === 0
		? { ...step, reads: [cameraFile, longDeck, "Benachrichtigungseinstellungen.xlsx", "a.txt"], receipts: [
			{ kind: "browser", text: `Opened ${longUrl}`, detail: "1,284 files", actions: ["Navigate to URL", "Scroll", "Take screenshot", "Click", "Type"] },
			{ kind: "sheet", text: "Read Benachrichtigungseinstellungen.xlsx", detail: "1 row" },
			{ kind: "file", text: `Read ${cameraFile}`, problem: "The image is 0 bytes, so I skipped it." },
		] }
		: step),
	deliverable: { ...deckScript.deliverable, name: longDeck },
	ask: { title: `Share ${longDeck} with Aleksandra Wiśniewska-Kowalczyk`, tool: "files.share", approve: "Share", fields: [
		{ label: "File", value: longDeck }, { label: "With", value: longEmail }, { label: "Note", value: "" },
	] },
}

/**
 * The stress case: task titles that are a URL, one letter, emoji, Arabic, Japanese and a German
 * compound, three hundred more tasks, apps and plugins with long and non-Latin names, and scheduled
 * tasks that never ran or say a lot.
 */
export const worstState = (now: number): State => {
	const at = (minutes: number) => new Date(now - minutes * 60_000).toISOString()
	const base = seed(now)
	const odd: ReadonlyArray<{ readonly id: string; readonly title: string; readonly request: string; readonly state: Task["state"]; readonly unread: boolean }> = [
		{ id: "w-url", title: longUrl, request: `Read every comment on ${longUrl}, add a forecast slide to ${longDeck}, and send it to ${longEmail}.`, state: "waiting", unread: true },
		{ id: "w-j", title: "J", request: "j", state: "done", unread: false },
		{ id: "w-emoji", title: "🦊👩🏽‍💻 Priya's first week, planned", request: "Plan 👩🏽‍💻 Priya's first week with 🦊 Fox as her buddy.", state: "done", unread: true },
		{ id: "w-rtl", title: "ملخص اجتماع فريق المنتج يوم الأحد", request: "لخص ملاحظات اجتماع يوم الأحد في شريحة واحدة", state: "done", unread: false },
		{ id: "w-cjk", title: "顧客の請求書でPDFの会社名が切れる問題を調査する", request: "顧客の請求書でPDFの会社名が切れる問題を調べてスライドにまとめて", state: "stopped", unread: false },
		{ id: "w-german", title: "Benachrichtigungseinstellungen", request: "Übersetze die Benachrichtigungseinstellungen für das Deck.", state: "done", unread: false },
	]
	const tasks: ReadonlyArray<Task> = [
		...odd.map((t, i) => ({ id: t.id, title: t.title, at: at(3 + i * 7), state: t.state, unread: t.unread })),
		...base.tasks,
		...Array.from({ length: 300 }, (_, i): Task => ({
			id: `bulk-${i}`,
			title: i % 13 === 0
				? "Pull every invoice from the accounting app, match each one to its payment, and write up the ones that don't match for the auditors"
				: `${["Draft", "Review", "Research", "Summarize", "Reconcile"][i % 5]} ${["the vendor contract", "Q3 pipeline", "onboarding deck", "board metrics", "expense report"][i % 5]} #${i + 1}`,
			at: at(60 * 30 + i * 220),
			state: "done",
			unread: false,
		})),
	]
	const details: Record<string, TaskDetail> = { ...base.details }
	for (const t of odd) details[t.id] = finished(t.id, worstDeckScript, t.request, at, 3 + odd.indexOf(t) * 7, t.id === "w-url" ? "pending" : "approve")
	for (let i = 0; i < 300; i++) details[`bulk-${i}`] = finished(`bulk-${i}`, deckScript, tasks[odd.length + base.tasks.length + i]!.title, at, 60 * 30 + i * 220, "approve")
	const worstApps: ReadonlyArray<App> = [
		...base.apps,
		{ id: "northwind", name: "Northwind Industries Holdings Procurement Portal", mark: { letter: "N", tone: "indigo" }, description: "Read and approve purchase orders, invoices and vendor onboarding requests across every subsidiary", access: "ask", connected: true, scope: "full", warning: "Can approve purchase orders up to $12,345,678.90 as you" },
		{ id: "einstellungen", name: "Benachrichtigungseinstellungen", mark: { letter: "B", tone: "red" }, description: "Benachrichtigungseinstellungen verwalten", access: "never", connected: false, scope: "view" },
		{ id: "riyadh", name: "بوابة الموردين", mark: { letter: "ب", tone: "green" }, description: "قراءة طلبات الشراء", access: "always", connected: true, scope: "view" },
		{ id: "x", name: "X", mark: { letter: "X", tone: "gray" }, description: "", access: "ask", connected: true, scope: "view" },
	]
	const worstPlugins: ReadonlyArray<Plugin> = [
		...base.plugins,
		{ id: "enterprise", name: "Enterprise customer onboarding and renewals", commands: [
			{ name: "customer-feedback-from-enterprise-onboarding", description: `Summarize every onboarding comment on ${longUrl} and send it to ${longEmail}`, prompt: `Summarize every onboarding comment on ${longUrl} and send it to ${longEmail}.` },
			{ name: "x", description: "", prompt: "x" },
		] },
		{ id: "empty", name: "Benachrichtigungseinstellungen", commands: [] },
	]
	const scheduled: ReadonlyArray<ScheduledTask> = [
		{ id: "w-never", title: "Weekly digest of every unresolved comment across the Northwind Industries Holdings workspaces", instruction: `Every Monday, read ${longUrl}, list what's unresolved, and email it to ${longEmail}.`,
			schedule: { repeat: "weekly", time: "06:00", day: 1 }, paused: false },
		{ id: "w-j", title: "J", instruction: "j", schedule: { repeat: "daily", time: "23:59" }, paused: true, lastRun: at(60 * 24 * 400) },
		{ id: "w-rtl", title: "ملخص يومي لصندوق الوارد", instruction: "كل صباح، اقرأ البريد الجديد ولخصه في قائمة.", schedule: { repeat: "weekdays", time: "07:00" }, paused: false, lastRun: at(1) },
		...base.scheduled,
	]
	return { tasks, details, scheduled, apps: worstApps, plugins: worstPlugins }
}

/** A workspace with no tasks and nothing scheduled: what a new account sees. */
export const emptyState = (): State => ({ tasks: [], details: {}, scheduled: [], apps, plugins })

/** What Download hands over for the sample files: a spreadsheet as CSV, slides and documents as an outline. */
export const exportOf = (deliverable: Deliverable): { readonly name: string; readonly type: string; readonly text: string } => {
	const base = deliverable.name.replace(/\.[a-z0-9]+$/iu, "")
	const c = deliverable.content
	if (c._tag === "Sheet") {
		const quote = (v: string) => (/[",\n\r]/u.test(v) ? `"${v.replaceAll("\"", "\"\"")}"` : v)
		const sheet = c.sheets[0]
		const rows = sheet === undefined ? [] : [sheet.columns.map((col) => col.label), ...sheet.rows, ...(sheet.total === undefined ? [] : [sheet.total])]
		return { name: `${base}.csv`, type: "text/csv", text: rows.map((r) => r.map(quote).join(",")).join("\r\n") + "\r\n" }
	}
	if (c._tag === "Slides") {
		const text = c.slides.map((s, i) => [`## ${i + 1}. ${s.title}`, s.subtitle ?? "", ...(s.bullets ?? []).map((b) => `- ${b}`), ...(s.notes ?? []).map((n) => `- ${n.label}: ${n.text}`)].filter((l) => l !== "").join("\n")).join("\n\n")
		return { name: `${base}.md`, type: "text/markdown", text: `# ${base}\n\n${text}\n` }
	}
	const text = c.pages.flatMap((p) => p.blocks).map((b) =>
		b._tag === "Heading" ? `${"#".repeat(b.level)} ${b.text}` : b._tag === "Bullets" ? b.items.map((i) => `- ${i}`).join("\n")
			: b._tag === "Table" ? [b.table.columns.join(" | "), ...b.table.rows.map((r) => r.join(" | "))].join("\n") : b.text).join("\n\n")
	return { name: `${base}.md`, type: "text/markdown", text: `${text}\n` }
}
