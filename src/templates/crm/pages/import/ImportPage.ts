import { Command, Component, UiSchema } from "effect/ui"
import { Html, HtmlFiles } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../agent/Agent.ts"
import { Badge } from "../../../../Badge.ts"
import { Button } from "../../../../Button.ts"
import { Callout } from "../../../../Callout.ts"
import { Select } from "../../../../FormControls.ts"
import { Stepper } from "../../../../Stepper.ts"
import { sx } from "../../../../Sx.ts"
import { tint } from "../../../../tints.stylex.ts"
import { color, corner, font, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { Dropzone } from "../../../../upload/Dropzone.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { parseCsv } from "../../components/csv.ts"
import { count } from "../../components/format.ts"
import { CrmTag, type ImportRow } from "../../domain/Crm.ts"
import { ListPeople } from "../../queries/ListPeople.ts"
import { CrmRoute, SIDEBAR } from "../../routes.ts"
import { Crm, CrmLive } from "../../services/Crm.ts"
import { formatNumber } from "../../../../domain/Format.ts"
import { only } from "../../../../Emit.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/import`: bring contacts in from a spreadsheet. Drop a CSV; each column is matched to a
// person's field by its header, and every match can be changed; the review says which rows can't
// come in and why (no name, an email that isn't one, someone already here); then the import adds
// the people, and companies for names it doesn't know.

const Target = Schema.Literals(["name", "email", "title", "phone", "company", "skip"])
type Target = typeof Target.Type
const targets: ReadonlyArray<{ readonly value: Target; readonly label: string }> = [
	{ value: "name", label: "Name" }, { value: "email", label: "Email" }, { value: "title", label: "Job title" },
	{ value: "phone", label: "Phone" }, { value: "company", label: "Company" }, { value: "skip", label: "Don’t import" },
]

const Step = Schema.Literals(["upload", "map", "review", "done"])

export const ImportPageMessage = UiSchema.TaggedEnum({
	PickedFile: { file: Schema.instanceOf(File) },
	ClickedSample: {},
	SucceededReadFile: { name: Schema.String, text: Schema.String },
	FailedReadFile: { reason: Schema.String },
	PickedTarget: { column: Schema.Number, target: Schema.String },
	ClickedStep: { step: Schema.String },
	ClickedContinue: {},
	ClickedImport: {},
	SucceededImport: { created: Schema.Number, companies: Schema.Number, duplicates: Schema.Number },
	FailedImport: { reason: Schema.String },
	ClickedStartOver: {},
})

/** Reads the chosen file's text; a file that isn't text says so. */
const ReadFile = Command.make("crm/ReadFile", { args: { file: Schema.instanceOf(File) } }, ({ file }) =>
	HtmlFiles.readAsText(file).pipe(Effect.match({
		onSuccess: (text) => ImportPageMessage.SucceededReadFile({ name: file.name, text }),
		onFailure: () => ImportPageMessage.FailedReadFile({ reason: `${file.name} couldn’t be read. Save it as CSV (UTF-8) and try again.` }),
	})))

export class ImportPeople extends Command.Service<ImportPeople>()("crm/ImportPeople", {
	args: { rows: Schema.Array(Schema.Struct({ name: Schema.String, email: Schema.String, title: Schema.String, phone: Schema.String, company: Schema.String })) },
	success: ImportPageMessage,
	invalidates: () => [CrmTag],
}) {
	static readonly layer = this.toLayer(Crm.useSync((crm) => ({ rows }) =>
		crm.importPeople(rows).pipe(Effect.match({ onSuccess: (r) => ImportPageMessage.SucceededImport(r), onFailure: ({ reason }) => ImportPageMessage.FailedImport({ reason }) }))))
}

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

const guess = (header: string): Target => {
	const h = header.toLowerCase()
	if (/e-?mail/u.test(h)) return "email"
	if (/(full )?name|contact|person/u.test(h) && !/company|org|account/u.test(h)) return "name"
	if (/title|role|position/u.test(h)) return "title"
	if (/phone|mobile|tel/u.test(h)) return "phone"
	if (/company|organi[sz]ation|account|employer/u.test(h)) return "company"
	return "skip"
}

const emailLike = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u

interface Checked { readonly line: number; readonly row: ImportRow; readonly problem: string | null; readonly skip: string | null }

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

const narrow = "@container (max-width: 639px)"
const styles = stylex.create({
	body: { display: "grid", gap: space.xl, width: "100%", maxWidth: 860, marginInline: "auto", boxSizing: "border-box", paddingBlock: space.xl,
		paddingInline: { default: space.xl, [narrow]: space.lg }, alignContent: "start" },
	title: { margin: 0, fontSize: font.xl, fontWeight: weight.semibold, letterSpacing: "-0.01em" },
	sub: { margin: 0, color: color.muted, fontSize: font.sm, maxWidth: "65ch" },
	panel: { display: "grid", gap: space.lg },
	row: { display: "flex", gap: space.sm, flexWrap: "wrap", alignItems: "center" },
	end: { justifyContent: "flex-end" },
	table: { width: "100%", borderCollapse: "collapse", fontSize: font.sm },
	th: { textAlign: "start", fontWeight: weight.medium, color: color.muted, fontSize: font.xs, paddingBlock: space.sm, paddingInline: space.sm, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line, whiteSpace: "nowrap" },
	td: { paddingBlock: space.sm, paddingInline: space.sm, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line, verticalAlign: "middle", overflowWrap: "anywhere" },
	header: { fontWeight: weight.medium },
	sample: { color: color.muted, maxWidth: "16rem", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	select: { minWidth: "10rem" },
	scroll: { overflowX: "auto", borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel },
	line: { color: color.faint, fontVariantNumeric: "tabular-nums", width: "3rem" },
	bad: { backgroundColor: tint.dangerWash },
	error: { margin: 0, color: color.danger, fontSize: font.sm },
	file: { margin: 0, fontSize: font.sm, color: color.muted, overflowWrap: "anywhere" },
	counts: { display: "flex", gap: space.lg, flexWrap: "wrap", fontSize: font.sm, color: color.muted },
	strong: { color: color.fg, fontWeight: weight.semibold, fontVariantNumeric: "tabular-nums" },
	big: { margin: 0, fontSize: font.lg, fontWeight: weight.semibold },
})

const ImportPageModel = Schema.Struct({
	step: Step,
	file: Schema.NullOr(Schema.Struct({ name: Schema.String, rows: Schema.Array(Schema.Array(Schema.String)) })),
	mapping: Schema.Array(Target),
	reading: Schema.Boolean,
	error: Schema.NullOr(Schema.String),
	importing: Schema.Boolean,
	result: Schema.NullOr(Schema.Struct({ created: Schema.Number, companies: Schema.Number, duplicates: Schema.Number, skipped: Schema.Number })),
})
type ImportPageModel = typeof ImportPageModel.Type

const mappingProblem = (mapping: ReadonlyArray<Target>) => {
	if (!mapping.includes("name")) return "Pick the column that holds each person’s name."
	const used = mapping.filter((t) => t !== "skip")
	const twice = used.find((t, i) => used.indexOf(t) !== i)
	return twice === undefined ? null : `Two columns are set to ${targets.find((t) => t.value === twice)?.label ?? twice}. Pick one.`
}

const ImportAgent = Agent.contract({
	component: "ImportPage",
	message: ImportPageMessage,
	id: () => "crm-import",
	label: () => "Import contacts",
	snapshot: { schema: Schema.Struct({ step: Schema.String, file: Schema.NullOr(Schema.String) }), from: (model: ImportPageModel) => ({ step: model.step, file: model.file?.name ?? null }) },
	actions: {
		ClickedSample: { description: "Load the sample CSV" },
		PickedTarget: { description: "Match a column (by its 0-based index) to name, email, title, phone, company or skip" },
		ClickedContinue: { description: "Go on to the next step" },
		ClickedImport: { description: "Import the rows that passed the review" },
	},
})

export const ImportPageNoDeps = Html.component({
	name: "ImportPage",
	props: Schema.Struct({}),
	model: ImportPageModel,
	message: ImportPageMessage,
	reads: { locale: localeSource },
	queries: { people: { query: ListPeople, args: () => ({}) } },
	restore: (model) => ({ ...model, reading: false, importing: false }),
}).make({
	init: () => ({ step: "upload", file: null, mapping: [], reading: false, error: null, importing: false, result: null }),
	subscriptions: ($) => [ImportAgent($)],
	update: {
		PickedFile: ($, { file }) => $.evolve({ reading: true, error: null }).run(ReadFile.make({ file })),
		ClickedSample: ($) => {
			const rows = parseCsv(sampleCsv)
			return $.evolve({ error: null, step: "map", file: { name: "contacts-export.csv", rows }, mapping: (rows[0] ?? []).map(guess) })
		},
		SucceededReadFile: ($, { name, text }) => {
			const rows = parseCsv(text)
			if (rows.length < 2) return $.evolve({ reading: false, error: `${name} has no rows under its header.` })
			return $.evolve({ reading: false, step: "map", file: { name, rows }, mapping: (rows[0] ?? []).map(guess) })
		},
		FailedReadFile: ($, { reason }) => $.evolve({ reading: false, error: reason }),
		PickedTarget: ($, { column, target }) => $.evolve({ mapping: (m) => m.map((t, i) => (i === column ? (Schema.is(Target)(target) ? target : "skip") : t)) }),
		ClickedStep: ($, { step }) => {
			const order = Step.literals
			const to = order.indexOf(step as typeof order[number])
			// only back to a step already passed
			return to >= 0 && to < order.indexOf($.model.step) && $.model.step !== "done" ? $.evolve({ step: order[to]!, error: null }) : $.model
		},
		ClickedContinue: ($) => {
			if ($.model.step === "map") {
				const problem = mappingProblem($.model.mapping)
				return problem === null ? $.evolve({ step: "review", error: null }) : $.evolve({ error: problem })
			}
			return $.model
		},
		ClickedImport: ($) => {
			if ($.model.file === null || $.model.importing) return $.model
			const known = new Set(AsyncResult.getOrElse($.queries.people, () => []).map((p) => p.email.toLowerCase()))
			const checked = checkRows($.model.file.rows, $.model.mapping, known)
			const ready = checked.filter((c) => c.problem === null && c.skip === null).map((c) => c.row)
			if (ready.length === 0) return $.evolve({ error: "No rows are ready to import. Fix the file and upload it again." })
			return $.evolve({ importing: true, error: null, result: { created: 0, companies: 0, duplicates: 0, skipped: checked.length - ready.length } })
				.run(ImportPeople.make({ rows: ready }))
		},
		SucceededImport: ($, r) => $.evolve({ importing: false, step: "done", result: (prev) => ({ ...r, skipped: (prev?.skipped ?? 0) }) }),
		FailedImport: ($, { reason }) => $.evolve({ importing: false, error: reason }),
		ClickedStartOver: ($) => $.evolve({ step: "upload", file: null, mapping: [], error: null, result: null }),
	},
	view: (h, model) => {
		const locale = localeOf(h, undefined) ?? "en-US"
		const known = new Set(AsyncResult.getOrElse(h.queries.people, () => []).map((p) => p.email.toLowerCase()))
		const steps = [
			{ id: "upload", title: "Upload" },
			{ id: "map", title: "Match columns" },
			{ id: "review", title: "Review" },
			{ id: "done", title: "Done" },
		]
		const file = model.file
		const header = file?.rows[0] ?? []
		const checked = file === null ? [] : checkRows(file.rows, model.mapping, known)
		const ready = checked.filter((c) => c.problem === null && c.skip === null)
		const bad = checked.filter((c) => c.problem !== null)
		const skipped = checked.filter((c) => c.skip !== null)
		const errorLine = model.error !== null && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(model.error)
		const panel = () => {
			switch (model.step) {
				case "upload": return h.div.attrs(sx(styles.panel)).children(
					Dropzone(h, {
						props: { label: "Upload a CSV of contacts", prompt: model.reading ? "Reading the file…" : "Drop a CSV here or choose one", accept: { types: [".csv", "text/csv"], typeLabel: "CSV", typeNoun: "a CSV file", maxSize: 5_000_000, maxFiles: 1 }, multiple: false, locale: localeOf(h, undefined) ?? "en-US" },
						onEmit: only({ RequestedPick: ({ files }) => (files[0] === undefined ? undefined : ImportPageMessage.PickedFile({ file: files[0] })) }),
					}),
					errorLine,
					h.div.attrs(sx(styles.row)).children(
						h.span.attrs(sx(styles.file)).children("No file handy?"),
						Button(h, { size: "sm" }).on("click", ImportPageMessage.ClickedSample()).children("Use a sample file"),
					),
				)
				case "map": return h.div.attrs(sx(styles.panel)).children(
					h.p.attrs(sx(styles.file)).children(`${file?.name ?? ""} · ${count(checked.length, "row", "rows", locale)}`),
					h.div.attrs(sx(styles.scroll)).children(h.table.attrs(sx(styles.table)).children(
						h.thead.children(h.tr.children(
							h.th.attrs({ scope: "col", ...sx(styles.th) }).children("Column in your file"),
							h.th.attrs({ scope: "col", ...sx(styles.th) }).children("First value"),
							h.th.attrs({ scope: "col", ...sx(styles.th) }).children("Import as"),
						)),
						h.tbody.children(header.map((name, i) => h.tr.key(`${i}`).children(
							h.td.attrs(sx(styles.td, styles.header)).children(name.trim() === "" ? `Column ${i + 1}` : name),
							h.td.attrs(sx(styles.td)).children(h.span.attrs(sx(styles.sample)).children(file?.rows.slice(1).find((r) => (r[i] ?? "").trim() !== "")?.[i] ?? "—")),
							h.td.attrs(sx(styles.td)).children(Select(h, { style: styles.select }).attrs({ "aria-label": `Import ${name || `column ${i + 1}`} as` }).value(model.mapping[i] ?? "skip")
								.on("change", ({ value }) => ImportPageMessage.PickedTarget({ column: i, target: value }))
								.children(targets.map((t) => h.option.key(t.value).attr("value", t.value).children(t.label)))),
						))),
					)),
					errorLine,
					h.div.attrs(sx(styles.row, styles.end)).children(
						Button(h).on("click", ImportPageMessage.ClickedStartOver()).children("Choose another file"),
						Button(h, { tone: "primary" }).on("click", ImportPageMessage.ClickedContinue()).children("Continue"),
					),
				)
				case "review": return h.div.attrs(sx(styles.panel)).children(
					h.div.attrs({ "aria-live": "polite", ...sx(styles.counts) }).children(
						h.span.children(h.span.attrs(sx(styles.strong)).children(formatNumber(ready.length)), " ready"),
						bad.length > 0 && h.span.children(h.span.attrs(sx(styles.strong)).children(formatNumber(bad.length)), bad.length === 1 ? " can’t be imported" : " can’t be imported"),
						skipped.length > 0 && h.span.children(h.span.attrs(sx(styles.strong)).children(formatNumber(skipped.length)), " skipped"),
					),
					bad.length > 0 && Callout(h, {}, "Fix the marked rows in the file and import it again. The rest can come in now."),
					h.div.attrs(sx(styles.scroll)).children(h.table.attrs(sx(styles.table)).children(
						h.thead.children(h.tr.children(
							h.th.attrs({ scope: "col", ...sx(styles.th) }).children("Row"),
							h.th.attrs({ scope: "col", ...sx(styles.th) }).children("Name"),
							h.th.attrs({ scope: "col", ...sx(styles.th) }).children("Email"),
							h.th.attrs({ scope: "col", ...sx(styles.th) }).children("Company"),
							h.th.attrs({ scope: "col", ...sx(styles.th) }).children("Status"),
						)),
						h.tbody.children(checked.map((c) => h.tr.key(`${c.line}`).attrs(sx(c.problem !== null && styles.bad)).children(
							h.td.attrs(sx(styles.td, styles.line)).children(String(c.line)),
							h.td.attrs(sx(styles.td)).children(c.row.name || "—"),
							h.td.attrs(sx(styles.td)).children(c.row.email || "—"),
							h.td.attrs(sx(styles.td)).children(c.row.company || "—"),
							h.td.attrs(sx(styles.td)).children(c.problem !== null
								? Badge(h, { tone: "danger", size: "sm" }).children(c.problem)
								: c.skip !== null ? Badge(h, { size: "sm" }).children(c.skip) : Badge(h, { tone: "success", size: "sm" }).children("Ready")),
						))),
					)),
					errorLine,
					h.div.attrs(sx(styles.row, styles.end)).children(
						Button(h).on("click", ImportPageMessage.ClickedStep({ step: "map" })).children("Back"),
						Button(h, { tone: "primary" }).attrs({ disabled: ready.length === 0 || model.importing ? "" : undefined, "aria-busy": model.importing ? "true" : undefined })
							.on("click", ImportPageMessage.ClickedImport()).children(model.importing ? "Importing…" : ready.length === 0 ? "Nothing to import" : `Import ${count(ready.length, "person", "people", locale)}`),
					),
				)
				case "done": {
					const r = model.result
					return h.div.attrs({ role: "status", ...sx(styles.panel) }).children(
						h.p.attrs(sx(styles.big)).children(r === null ? "Imported." : `Imported ${count(r.created, "person", "people", locale)}${r.companies > 0 ? ` and ${count(r.companies, "new company", "new companies", locale)}` : ""}.`),
						r !== null && (r.skipped + r.duplicates) > 0 && h.p.attrs(sx(styles.sub)).children(`Left out ${count(r.skipped + r.duplicates, "row", "rows", locale)}.`),
						h.div.attrs(sx(styles.row)).children(
							h.a.attrs({ href: CrmRoute.print(CrmRoute.People()) }).children("See your people"),
							Button(h).on("click", ImportPageMessage.ClickedStartOver()).children("Import another file"),
						),
					)
				}
			}
		}
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { heading: false, sidebarId: SIDEBAR, trail: [{ label: "Sales", href: CrmRoute.print(CrmRoute.Pipeline()) }, { label: "People", href: CrmRoute.print(CrmRoute.People()) }, { label: "Import" }] }),
			h.div.attrs(sx(frame.scroll)).children(h.div.attrs(sx(styles.body)).children(
				h.div.children(
					h.h1.attrs(sx(styles.title)).children("Import contacts"),
					h.p.attrs(sx(styles.sub)).children("Bring people in from a spreadsheet. Companies are matched by name, and new ones are added."),
				),
				Stepper(h, { steps, current: model.step, label: "Import steps", ...(model.step === "done" ? {} : { onSelect: (id: string) => ImportPageMessage.ClickedStep({ step: id }) }) }),
				panel(),
			)),
		)
	},
})

export const ImportPage = ImportPageNoDeps.pipe(Component.provide(Layer.mergeAll(ListPeople.layer, ImportPeople.layer).pipe(Layer.provide(CrmLive))))
