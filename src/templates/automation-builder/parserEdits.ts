import { extract, MAX_PULLS, MAX_TEMPLATES, type ParserTemplate, pullAt } from "../../domain/EmailParser.ts"
import { type Mailbox, type MailboxEmail, parsedOf, readEmail } from "./domain/Mailboxes.ts"

// Editing a mailbox's templates, the same in the browser and on a phone: which template is open,
// a new one for emails like the one on show, and a value marked in that email added as a field.

/** The smallest `tN` no template uses. */
const freshId = (templates: ReadonlyArray<ParserTemplate>) => {
	for (let n = 1; ; n++) if (!templates.some((t) => t.id === `t${n}`)) return `t${n}`
}

/** A new template for emails like this one: from its sender's domain. */
export const newTemplate = (templates: ReadonlyArray<ParserTemplate>, email: MailboxEmail | undefined): ParserTemplate => ({
	id: freshId(templates), name: `Template ${templates.length + 1}`, fromContains: email?.from.split("@")[1] ?? "", subjectContains: "", pulls: [],
})

/** The email on show: the one picked, else the newest. */
export const emailOf = (box: Mailbox | undefined, picked: string | null) => box?.emails.find((e) => e.id === picked) ?? box?.emails[0]

/**
 * The template on show: the one picked, else the one that reads the email on show. With an email no
 * template reads, none: marking it makes a template for emails like it.
 */
export const openOf = (templates: ReadonlyArray<ParserTemplate>, picked: string | null, email: MailboxEmail | undefined) =>
	templates.find((t) => t.id === picked) ?? (email === undefined ? templates[0] : templates.find((t) => t.id === readEmail({ templates }, email).template?.id))

/** What each of a template's fields finds in an email, by label: the sample's marks. */
export const marksIn = (template: ParserTemplate | undefined, email: MailboxEmail) =>
	(template?.pulls ?? []).map((p) => ({ label: p.label, value: extract(parsedOf(email)[p.part], p) }))

export type Edited = { readonly templates: ReadonlyArray<ParserTemplate>; readonly open: string } | { readonly problem: string }

/** Another template, opened. */
export const addTemplate = (templates: ReadonlyArray<ParserTemplate>, email: MailboxEmail | undefined): Edited => {
	if (templates.length >= MAX_TEMPLATES) return { problem: `A mailbox takes up to ${MAX_TEMPLATES} templates.` }
	const next = newTemplate(templates, email)
	return { templates: [...templates, next], open: next.id }
}

/** The open template with the value marked in the email as a field; with no template, a new one for emails like it. */
export const markField = (templates: ReadonlyArray<ParserTemplate>, open: ParserTemplate | undefined, email: MailboxEmail, label: string, part: "subject" | "body", start: number, end: number): Edited => {
	const pull = pullAt(label, part, parsedOf(email), start, end)
	if (pull === null) return { problem: "That text shows up elsewhere with nothing to tell them apart. Select it with its label." }
	const base = open ?? newTemplate(templates, email)
	if (base.pulls.length >= MAX_PULLS) return { problem: `A template pulls out up to ${MAX_PULLS} fields.` }
	const next = { ...base, pulls: [...base.pulls, pull] }
	return { templates: open === undefined ? [...templates, next] : templates.map((t) => (t.id === base.id ? next : t)), open: base.id }
}

/** One template changed. */
export const changeTemplate = (templates: ReadonlyArray<ParserTemplate>, id: string, change: (t: ParserTemplate) => ParserTemplate) =>
	templates.map((t) => (t.id === id ? change(t) : t))

/** Whether the draft differs from what's saved. */
export const isDirty = (draft: ReadonlyArray<ParserTemplate> | null, saved: ReadonlyArray<ParserTemplate>) => draft !== null && JSON.stringify(draft) !== JSON.stringify(saved)
