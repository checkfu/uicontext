import { Query } from "effect/ui"
import { Schema } from "effect"
import { parseEmail, type ParserTemplate } from "../../../domain/EmailParser.ts"

// Email parser mailboxes: each has an address of its own and keeps the emails sent to it. Its
// templates name the emails they read (by sender and subject) and the fields they pull out, each
// marked in a sample. A workflow that starts from "New parsed email" runs for each email one of the
// mailbox's templates reads, with that template's fields as its data.

export const MailboxTag = /* @__PURE__ */ Query.Tag("automation-builder/mailboxes")

export class MailboxRefused extends Schema.TaggedError<MailboxRefused>()("MailboxRefused", { reason: Schema.String }) {}

export const EmailPullSchema = /* @__PURE__ */ Schema.Struct({
	name: Schema.String,
	label: Schema.String,
	part: Schema.Literals(["subject", "body"]),
	before: Schema.String,
	after: Schema.String,
})

export const ParserTemplateSchema = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	fromContains: Schema.String,
	subjectContains: Schema.String,
	pulls: Schema.Array(EmailPullSchema),
})

export const MailboxEmail = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	from: Schema.String,
	subject: Schema.String,
	body: Schema.String,
	/** ISO 8601 */
	received: Schema.String,
	/** pasted here as a sample, not sent to the address */
	pasted: Schema.Boolean,
})
export type MailboxEmail = typeof MailboxEmail.Type

export const Mailbox = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	address: Schema.String,
	templates: Schema.Array(ParserTemplateSchema),
	/** newest first */
	emails: Schema.Array(MailboxEmail),
})
export type Mailbox = typeof Mailbox.Type

export const MAX_MAILBOXES = 20
export const MAX_EMAILS = 50

/** An email as the parser reads it. */
export const parsedOf = (email: MailboxEmail) => ({ from: email.from, subject: email.subject, body: email.body })

/** What the mailbox makes of an email: the template that reads it, and its values. */
export const readEmail = (mailbox: Pick<Mailbox, "templates">, email: MailboxEmail) => parseEmail(mailbox.templates, parsedOf(email))

/** The trigger's data for an email: its own fields, the template's name, then the fields it pulled out. */
export const parsedPayload = (mailbox: Pick<Mailbox, "templates">, email: MailboxEmail): Readonly<Record<string, string>> | null => {
	const read = readEmail(mailbox, email)
	return read.template === null ? null : { ...parsedOf(email), template: read.template.name, ...read.values }
}

/** "invoices-4f2a@parse.relay.example" */
export const mailboxAddress = (name: string, n: number) =>
	`${name.trim().toLowerCase().replace(/[^a-z0-9]+/gu, "-").replace(/^-+|-+$/gu, "").slice(0, 24) || "mailbox"}-${(n * 7919).toString(36).padStart(4, "0").slice(-4)}@parse.relay.example`

const harbor = (invoice: string, amount: string, due: string) =>
	`Hi,\n\nThe invoice below is 14 days overdue.\n\nInvoice number: ${invoice}\nAmount due: ${amount}\nDue date: ${due}\n\nThanks,\nHarbor billing`
const northwind = (order: string, total: string) =>
	`Thanks for your order.\n\nOrder ${order}\nItems: 3\nTotal paid: ${total}\nCard ending 4242\n\nNorthwind Supply`

const pull = (label: string, part: "subject" | "body", before: string, after = "") => ({ name: label.toLowerCase().replace(/[^a-z0-9]+/gu, "_"), label, part, before, after })

export const seedTemplates: ReadonlyArray<ParserTemplate> = [
	{ id: "t1", name: "Overdue notices", fromContains: "harbor.example", subjectContains: "overdue", pulls: [pull("Invoice number", "body", "Invoice number: "), pull("Amount due", "body", "Amount due: "), pull("Due date", "body", "Due date: ")] },
	{ id: "t2", name: "Receipts", fromContains: "", subjectContains: "receipt", pulls: [pull("Order", "body", "Order "), pull("Total paid", "body", "Total paid: ")] },
]

export const seedMailboxes: ReadonlyArray<Mailbox> = [
	{
		id: "mb-1", name: "Supplier invoices", address: mailboxAddress("Supplier invoices", 1), templates: seedTemplates,
		emails: [
			{ id: "e3", from: "orders@northwind.example", subject: "Your receipt for NW-77812", body: northwind("NW-77812", "$412.50"), received: "2026-12-01T15:20:00Z", pasted: false },
			{ id: "e2", from: "billing@harbor.example", subject: "Invoice NW-4502 overdue", body: harbor("NW-4502", "$86.40", "Dec 1, 2026"), received: "2026-11-30T09:05:00Z", pasted: false },
			{ id: "e1", from: "billing@harbor.example", subject: "Invoice NW-4471 overdue", body: harbor("NW-4471", "$1,290.00", "Nov 18, 2026"), received: "2026-11-29T08:12:00Z", pasted: false },
			{ id: "e0", from: "news@harbor.example", subject: "What's new this month", body: "A short note on what changed at Harbor.", received: "2026-11-28T12:00:00Z", pasted: false },
		],
	},
	{ id: "mb-2", name: "Lead forms", address: mailboxAddress("Lead forms", 2), templates: [], emails: [] },
]
