import { Schema } from "effect"
import type { ImportRow } from "./Crm.ts"

// Bringing people in from a spreadsheet, on either host: each column is matched to a person's field
// by its header, and each row is checked before it comes in.

/** A person's field a column can fill, or none. */
export const Target = /* @__PURE__ */ Schema.Literals(["name", "email", "title", "phone", "company", "skip"])
export type Target = typeof Target.Type
export const targets: ReadonlyArray<{ readonly value: Target; readonly label: string }> = [
	{ value: "name", label: "Name" }, { value: "email", label: "Email" }, { value: "title", label: "Job title" },
	{ value: "phone", label: "Phone" }, { value: "company", label: "Company" }, { value: "skip", label: "Don’t import" },
]

/** A small export from another tool, with the problems real files have. */
export const sampleCsv = [
	"Full name,Work email,Job title,Organization,Mobile",
	"Rosa Delacroix,rosa.delacroix@harbourline.example,Head of Operations,Harbourline Shipping,+1 (555) 301-2210",
	"Theo Marchetti,theo@copperline.example,Data lead,Copperline Analytics,",
	"\"Okoye, Adaeze\",adaeze.okoye@greenfield.example,\"VP, Finance\",Greenfield Grocers,+44 20 7946 0958",
	"Lars Pettersen,lars.pettersen@at-greenfield,Store manager,Greenfield Grocers,",
	",nobody@unknown.example,Intern,Greenfield Grocers,",
	"Mina Sato,mina.sato@yarrowlabs.example,Research director,Yarrow Labs,+1 (555) 778-0142",
	"Mina Sato,mina.sato@yarrowlabs.example,Research director,Yarrow Labs,+1 (555) 778-0142",
	"Jun Park,jun.park@quillmark.example,Editor in chief,Quillmark Publishing,",
].join("\n")

/** The field a header most likely names: "Work email" is the email. */
export const guess = (header: string): Target => {
	const h = header.toLowerCase()
	if (/e-?mail/u.test(h)) return "email"
	if (/(full )?name|contact|person/u.test(h) && !/company|org|account/u.test(h)) return "name"
	if (/title|role|position/u.test(h)) return "title"
	if (/phone|mobile|tel/u.test(h)) return "phone"
	if (/company|organi[sz]ation|account|employer/u.test(h)) return "company"
	return "skip"
}

const emailLike = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u

export interface Checked { readonly line: number; readonly row: ImportRow; readonly problem: string | null; readonly skip: string | null }

/** Each data row as a person, with what's wrong with it, if anything. */
export const checkRows = (rows: ReadonlyArray<ReadonlyArray<string>>, mapping: ReadonlyArray<Target>, known: ReadonlySet<string>): ReadonlyArray<Checked> => {
	const seen = new Set<string>()
	return rows.slice(1).map((cells, i) => {
		const value = (target: Target) => {
			const at = mapping.indexOf(target)
			return at < 0 ? "" : (cells[at] ?? "").trim()
		}
		const row: ImportRow = { name: value("name"), email: value("email"), title: value("title"), phone: value("phone"), company: value("company") }
		const email = row.email.toLowerCase()
		const problem = row.name === "" ? "No name" : row.email !== "" && !emailLike.test(row.email) ? `“${row.email}” isn’t an email address` : null
		const skip = problem !== null ? null : email !== "" && known.has(email) ? "Already a contact" : email !== "" && seen.has(email) ? "Listed twice in the file" : null
		if (email !== "") seen.add(email)
		return { line: i + 2, row, problem, skip }
	})
}

/** What keeps a mapping from going on to review: no name, or one field picked twice. */
export const mappingProblem = (mapping: ReadonlyArray<Target>) => {
	if (!mapping.includes("name")) return "Pick the column that holds each person’s name."
	const used = mapping.filter((t) => t !== "skip")
	const twice = used.find((t, i) => used.indexOf(t) !== i)
	return twice === undefined ? null : `Two columns are set to ${targets.find((t) => t.value === twice)?.label ?? twice}. Pick one.`
}

