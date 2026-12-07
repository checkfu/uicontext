import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import { formatCount, formatNumber } from "./domain/Format.ts"
import { Select } from "./FormControls.ts"
import { sx } from "./Sx.ts"
import { tint } from "./tints.stylex.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { Dropzone } from "./upload/Dropzone.ts"
import { only } from "./Emit.ts"
import { countLabel, labels, localeOf, localeSource } from "./Locale.ts"
import { csvImportLabels } from "./locale/en/csvImport.ts"

const { t } = labels(csvImportLabels)

// CsvImport: bring a spreadsheet's rows into the app: contacts, products, transactions. Drop or
// choose a CSV (commas, semicolons or tabs, quoted or not, from Excel or Sheets), match its columns
// to the app's fields, check a preview, and import. Columns are matched by name where they can be
// ("E-mail address" to Email), and each field shows the first row's value, so a wrong match shows
// at a glance. Rows a required field leaves empty, or with a value that isn't an email, a number or
// a date where one is needed, are skipped, and the footer says how many and why before anything is
// imported. Import is held until every required field has a column.
//
//   CsvImport(h, { props: { noun: "contact", fields: [{ key: "email", label: "Email", kind: "email", required: true }, { key: "name", label: "Name" }] },
//     onEmit: { RequestedImport: ({ rows }) => Msg.Imported({ rows }) } })
//
// The rows go to the app as plain records of strings, keyed by field; the app saves them. Parsing,
// matching and checking are exported too (`parseCsv`, `guessMapping`, `importRows`), for an import
// that runs on the server.

export const ImportField = /* @__PURE__ */ Schema.Struct({
	key: Schema.String,
	label: Schema.String,
	/** A row without it is skipped. */
	required: Schema.optional(Schema.Boolean),
	/** What its value must be; `text` takes anything. */
	kind: Schema.optional(Schema.Literals(["text", "email", "number", "date"])),
	/** Other names a column might have: ["E-mail", "Mail"]. */
	aliases: Schema.optional(Schema.Array(Schema.String)),
})
export type ImportField = typeof ImportField.Type

export interface ParsedCsv {
	readonly headers: ReadonlyArray<string>
	readonly rows: ReadonlyArray<ReadonlyArray<string>>
}

/** The separator a file uses: whichever of , ; tab | appears most in its first line, outside quotes. */
export const detectDelimiter = (text: string): string => {
	const firstLine: Array<string> = []
	let quoted = false
	for (const char of text) {
		if (char === "\"") quoted = !quoted
		else if (!quoted && (char === "\n" || char === "\r")) break
		else if (!quoted) firstLine.push(char)
	}
	const counts = [",", ";", "\t", "|"].map((d) => [d, firstLine.filter((c) => c === d).length] as const)
	const best = counts.reduce((a, b) => (b[1] > a[1] ? b : a))
	return best[1] === 0 ? "," : best[0]
}

/** A CSV's header and rows: quotes, doubled quotes, line breaks inside quotes and a leading BOM all handled. */
export const parseCsv = (input: string, delimiter = detectDelimiter(input)): ParsedCsv => {
	const text = input.startsWith("﻿") ? input.slice(1) : input
	const records: Array<Array<string>> = []
	let record: Array<string> = []
	let cell = ""
	let quoted = false
	for (let i = 0; i < text.length; i++) {
		const char = text[i]!
		if (quoted) {
			if (char === "\"" && text[i + 1] === "\"") {
				cell += "\""
				i++
			} else if (char === "\"") quoted = false
			else cell += char
		} else if (char === "\"" && cell === "") quoted = true
		else if (char === delimiter) {
			record.push(cell)
			cell = ""
		} else if (char === "\n" || char === "\r") {
			if (char === "\r" && text[i + 1] === "\n") i++
			record.push(cell)
			records.push(record)
			record = []
			cell = ""
		} else cell += char
	}
	if (cell !== "" || record.length > 0) {
		record.push(cell)
		records.push(record)
	}
	const filled = records.filter((r) => r.some((c) => c.trim() !== ""))
	const [head = [], ...rows] = filled
	return { headers: head.map((h, i) => h.trim() === "" ? `Column ${i + 1}` : h.trim()), rows }
}

const normal = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]/g, "")

/** Each field's column, guessed from the headers: an exact name first, then a name that contains it; -1 for none. */
export const guessMapping = (fields: ReadonlyArray<ImportField>, headers: ReadonlyArray<string>): Record<string, number> => {
	const taken = new Set<number>()
	const names = headers.map(normal)
	const out: Record<string, number> = {}
	const pass = (match: (header: string, name: string) => boolean) => {
		for (const field of fields) {
			if (out[field.key] !== undefined && out[field.key] !== -1) continue
			const wanted = [field.key, field.label, ...(field.aliases ?? [])].map(normal).filter((n) => n !== "")
			const at = names.findIndex((header, i) => !taken.has(i) && header !== "" && wanted.some((name) => match(header, name)))
			out[field.key] = at
			if (at !== -1) taken.add(at)
		}
	}
	pass((header, name) => header === name)
	pass((header, name) => header.includes(name) || name.includes(header))
	return out
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Why a value doesn't fit its field, or null when it does. */
export const checkValue = (field: ImportField, value: string): string | null => {
	const v = value.trim()
	if (v === "") return field.required === true ? `no ${field.label}` : null
	switch (field.kind) {
		case "email":
			return EMAIL.test(v) ? null : `${field.label} isn't an email`
		case "number":
			return Number.isFinite(Number(v.replace(/[\s,]/g, ""))) ? null : `${field.label} isn't a number`
		case "date":
			return Number.isNaN(Date.parse(v)) ? `${field.label} isn't a date` : null
		default:
			return null
	}
}

export interface ImportResult {
	readonly rows: ReadonlyArray<Record<string, string>>
	/** The skipped rows, by their line in the file (the header is line 1), with why. */
	readonly skipped: ReadonlyArray<{ readonly line: number; readonly reason: string }>
}

/** The rows as records of the mapped fields, and the rows skipped with their reasons. */
export const importRows = (csv: ParsedCsv, fields: ReadonlyArray<ImportField>, mapping: Record<string, number>): ImportResult => {
	const rows: Array<Record<string, string>> = []
	const skipped: Array<{ line: number; reason: string }> = []
	csv.rows.forEach((cells, i) => {
		const record: Record<string, string> = {}
		let reason: string | null = null
		for (const field of fields) {
			const at = mapping[field.key] ?? -1
			const value = at === -1 ? "" : (cells[at] ?? "").trim()
			reason ??= checkValue(field, value)
			if (at !== -1) record[field.key] = value
		}
		if (reason === null) rows.push(record)
		else skipped.push({ line: i + 2, reason })
	})
	return { rows, skipped }
}

/** "12 with no Email, 2 where Amount isn't a number": the reasons, most common first. */
export const skipSummary = (skipped: ImportResult["skipped"]): string => {
	const counts = new Map<string, number>()
	for (const s of skipped) counts.set(s.reason, (counts.get(s.reason) ?? 0) + 1)
	return [...counts].sort((a, b) => b[1] - a[1]).map(([reason, n]) => `${formatNumber(n)} ${reason.startsWith("no ") ? "with" : "where"} ${reason}`).join(", ")
}

export const CsvImportProps = /* @__PURE__ */ Schema.Struct({
	/** What a row becomes, singular: "contact". The plural adds an s; give `nouns` otherwise. */
	noun: Schema.String,
	nouns: Schema.optional(Schema.String),
	/** The app's fields, in the order they're matched and shown. */
	fields: Schema.Array(ImportField),
	/** How many rows the preview shows; 5 by default. */
	preview: Schema.optional(Schema.Number),
	/** The largest file taken, in bytes; 20 MB by default. */
	maxSize: Schema.optional(Schema.Number),
	/** A file to try it with, offered under the drop zone: a template with the app's columns. */
	sample: Schema.optional(Schema.Struct({ name: Schema.String, text: Schema.String })),
	/** Starts the ids inside it, unique on the page; "csv" by default. */
	id: Schema.optional(Schema.String),
	/** For the counts; the browser's by default. */
	locale: Schema.optional(Schema.String),
})
export type CsvImportProps = typeof CsvImportProps.Type

export const CsvImportEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** Import was pressed: the rows that passed, keyed by field, and how many were skipped. */
	RequestedImport: { rows: Schema.Array(Schema.Record(Schema.String, Schema.String)), skipped: Schema.Number },
})

const CsvImportMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	PickedFiles: { files: Schema.Array(Schema.instanceOf(File)) },
	ReadFile: { name: Schema.String, text: Schema.String },
	FailedRead: { name: Schema.String },
	PickedColumn: { field: Schema.String, column: Schema.Number },
	ClickedImport: {},
	ClickedReset: {},
	ClickedSample: {},
})

const ReadText = /* @__PURE__ */ Command.make("CsvImport.ReadText", { args: { file: Schema.instanceOf(File) }, mode: "switch" }, ({ file }) =>
	Effect.tryPromise({ try: () => file.text(), catch: () => "Unreadable" as const }).pipe(
		Effect.match({
			onSuccess: (text) => CsvImportMessage.ReadFile({ name: file.name, text }),
			onFailure: () => CsvImportMessage.FailedRead({ name: file.name }),
		}),
	))

const styles = stylex.create({
	root: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: space.lg, minInlineSize: 0, containerType: "inline-size" },
	head: { display: "flex", flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between", gap: space.sm },
	file: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minInlineSize: 0 },
	meta: { fontWeight: weight.regular, color: color.muted, fontVariantNumeric: "tabular-nums" },
	link: {
		minBlockSize: density.control,
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.accent,
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: weight.medium,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	sectionTitle: { margin: 0, marginBlockEnd: space.sm, fontSize: font.sm, fontWeight: weight.semibold },
	mapList: { display: "grid", margin: 0, padding: 0, listStyle: "none", borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.control },
	mapRow: {
		display: "grid",
		gridTemplateColumns: { default: "minmax(8rem, 1fr) minmax(10rem, 1.2fr) minmax(0, 1fr)", "@container (max-width: 560px)": "1fr" },
		alignItems: "center",
		columnGap: space.md,
		rowGap: space.xs,
		paddingBlock: space.sm,
		paddingInline: space.md,
		borderBlockStartWidth: { default: stroke.hairline, ":first-child": 0 },
		borderBlockStartStyle: "solid",
		borderBlockStartColor: color.line,
	},
	fieldName: { fontSize: font.sm, fontWeight: weight.medium },
	required: { marginInlineStart: 2, color: color.danger },
	sample: { fontSize: font.xs, color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minInlineSize: 0 },
	sampleBad: { color: color.danger },
	tableWrap: { overflowX: "auto", overscrollBehavior: "contain", borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.control },
	table: { inlineSize: "100%", borderCollapse: "collapse", fontSize: font.xs },
	th: { paddingBlock: space.xs, paddingInline: space.sm, textAlign: "start", fontWeight: weight.semibold, color: color.muted, backgroundColor: color.app, whiteSpace: "nowrap" },
	td: { paddingBlock: space.xs, paddingInline: space.sm, borderBlockStartWidth: stroke.hairline, borderBlockStartStyle: "solid", borderBlockStartColor: color.line, whiteSpace: "nowrap", maxInlineSize: "16rem", overflow: "hidden", textOverflow: "ellipsis" },
	line: { color: color.muted, fontVariantNumeric: "tabular-nums" },
	bad: { color: color.danger, backgroundColor: tint.dangerWash },
	foot: { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: space.md },
	summary: { margin: 0, fontSize: font.sm, color: color.fg },
	skips: { display: "block", fontSize: font.xs, color: color.muted },
	primary: {
		minBlockSize: density.control,
		paddingInline: space.lg,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: color.accent,
		color: color.accentFg,
		fontFamily: "inherit",
		fontSize: font.sm,
		fontWeight: weight.semibold,
		cursor: { default: "pointer", ":is([aria-disabled=true])": "not-allowed" },
		opacity: { default: 1, ":is([aria-disabled=true])": 0.5 },
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: 2,
		transform: { default: "none", ":active:not([aria-disabled=true])": `scale(${motion.press})` },
		transitionProperty: "transform, opacity",
		transitionDuration: motion.fast,
	},
	error: { margin: 0, fontSize: font.sm, color: color.danger },
	done: { display: "grid", justifyItems: "start", gap: space.sm, padding: space.lg, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card },
	doneTitle: { margin: 0, fontSize: font.base, fontWeight: weight.semibold },
})

const CsvImportModel = /* @__PURE__ */ Schema.Struct({
	stage: Schema.Literals(["pick", "map", "done"]),
	name: Schema.String,
	text: Schema.String,
	mapping: Schema.Record(Schema.String, Schema.Number),
	error: Schema.NullOr(Schema.String),
	imported: Schema.Number,
	skipped: Schema.Number,
})

/** Bring a CSV's rows in: drop a file, match columns to fields, preview, import. */
export const CsvImport = /* @__PURE__ */ Html.component({
	name: "CsvImport",
	props: CsvImportProps,
	model: CsvImportModel,
	message: CsvImportMessage,
	events: CsvImportEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({ stage: "pick" as const, name: "", text: "", mapping: {}, error: null, imported: 0, skipped: 0 }),
	update: {
		ClickedSample: ($) => {
			const sample = $.props.sample
			if (sample === undefined) return $.model
			const csv = parseCsv(sample.text)
			return $.evolve({ stage: "map" as const, name: sample.name, text: sample.text, mapping: guessMapping($.props.fields, csv.headers), error: null })
		},
		PickedFiles: ($, { files }) => {
			const file = files[0]
			return file === undefined ? $.model : $.evolve({ error: null }).run(ReadText.make({ file }))
		},
		ReadFile: ($, { name, text }) => {
			const csv = parseCsv(text)
			if (csv.headers.length === 0 || csv.rows.length === 0) return $.evolve({ error: `${name} has no rows under its header.` })
			return $.evolve({ stage: "map" as const, name, text, mapping: guessMapping($.props.fields, csv.headers), error: null })
		},
		FailedRead: ($, { name }) => $.evolve({ error: `Couldn't read ${name}. Save it as CSV and try again.` }),
		PickedColumn: ($, { field, column }) => $.evolve({ mapping: (m) => ({ ...m, [field]: column }) }),
		ClickedImport: ($) => {
			const csv = parseCsv($.model.text)
			const missing = $.props.fields.some((f) => f.required === true && ($.model.mapping[f.key] ?? -1) === -1)
			if (missing) return $.model
			const result = importRows(csv, $.props.fields, $.model.mapping)
			if (result.rows.length === 0) return $.model
			return $.evolve({ stage: "done" as const, imported: result.rows.length, skipped: result.skipped.length })
				.emit(CsvImportEvents.RequestedImport({ rows: result.rows, skipped: result.skipped.length }))
		},
		ClickedReset: ($) => $.evolve({ stage: "pick" as const, name: "", text: "", mapping: {}, error: null }),
	},
	view: (h, model) => {
		const props = h.props
		const nouns = (n: number) => formatCount(n, props.noun, props.nouns, localeOf(h, props.locale))
		if (model.stage === "done") {
			return h.div.attrs({ role: "status", ...sx(styles.root, styles.done) }).children(
				h.p.attrs(sx(styles.doneTitle)).children(t(h, "csvImport.importedNouns", { nouns: nouns(model.imported) })),
				model.skipped === 0 ? null : h.p.attrs(sx(styles.skips)).children(t(h, "csvImport.formatcountSkipped", { formatCount: countLabel(h, model.skipped, "row") })),
				h.button.attrs({ type: "button", ...sx(styles.link) }).on("click", CsvImportMessage.ClickedReset()).children(t(h, "csvImport.importAnotherFile")),
			)
		}
		if (model.stage === "pick") {
			return h.div.attrs(sx(styles.root)).children(
				Dropzone(h, {
					key: "csv",
					props: {
						label: t(h, "csvImport.importNounsFromCsv", { nouns: (props.nouns ?? `${props.noun}s`) }),
						prompt: t(h, "csvImport.dropACsvFile"),
						accept: { types: [".csv", ".tsv", ".txt", "text/csv", "text/tab-separated-values", "text/plain"], typeLabel: "CSV or TSV", typeNoun: "a CSV file", maxSize: props.maxSize ?? 20 * 1024 * 1024, maxFiles: 1 },
						multiple: false,
					},
					onEmit: only({ RequestedPick: ({ files }) => CsvImportMessage.PickedFiles({ files }) }),
				}),
				model.error === null ? null : h.p.attrs({ role: "alert", ...sx(styles.error) }).children(model.error),
				props.sample === undefined
					? null
					: h.p.attrs(sx(styles.summary)).children(
						t(h, "csvImport.noFileToHand"),
						h.button.attrs({ type: "button", ...sx(styles.link) }).on("click", CsvImportMessage.ClickedSample()).children(t(h, "csvImport.tryName", { name: props.sample.name })),
					),
			)
		}
		const csv = parseCsv(model.text)
		const result = importRows(csv, props.fields, model.mapping)
		const missing = props.fields.filter((f) => f.required === true && (model.mapping[f.key] ?? -1) === -1)
		const mapped = props.fields.filter((f) => (model.mapping[f.key] ?? -1) !== -1)
		const first = csv.rows[0] ?? []
		const previewRows = csv.rows.slice(0, props.preview ?? 5)
		const blocked = missing.length > 0 || result.rows.length === 0
		const base = props.id ?? "csv"
		const fieldId = (key: string) => `${base}-map-${key}`
		return h.div.attrs(sx(styles.root)).children(
			h.div.attrs(sx(styles.head)).children(
				h.p.attrs(sx(styles.file)).children(model.name, h.span.attrs(sx(styles.meta)).children(` · ${countLabel(h, csv.rows.length, "row", localeOf(h, props.locale))}, ${countLabel(h, csv.headers.length, "column", localeOf(h, props.locale))}`)),
				h.button.attrs({ type: "button", ...sx(styles.link) }).on("click", CsvImportMessage.ClickedReset()).children(t(h, "csvImport.chooseAnotherFile")),
			),
			h.section.attrs({ "aria-labelledby": `${base}-map-title` }).children(
				h.h3.attrs({ id: `${base}-map-title`, ...sx(styles.sectionTitle) }).children(t(h, "csvImport.matchColumns")),
				h.ul.attrs(sx(styles.mapList)).children(
					props.fields.map((field) => {
						const at = model.mapping[field.key] ?? -1
						const sample = at === -1 ? "" : (first[at] ?? "")
						const problem = at === -1 ? null : checkValue(field, sample)
						return h.li.key(field.key).attrs(sx(styles.mapRow)).children(
							h.label.attrs({ for: fieldId(field.key), ...sx(styles.fieldName) }).children(
								field.label,
								field.required === true ? h.span.attrs({ "aria-hidden": "true", ...sx(styles.required) }).children("*") : null,
							),
							Select(h, { size: "sm", invalid: field.required === true && at === -1 })
								.attrs({ id: fieldId(field.key), "aria-describedby": `${fieldId(field.key)}-sample`, ...(field.required === true ? { "aria-required": "true" } : {}) })
								.value(String(at))
								.on("change", ({ value }) => CsvImportMessage.PickedColumn({ field: field.key, column: Number(value) }))
								.children(
									h.option.attrs({ value: "-1" }).children(field.required === true ? t(h, "csvImport.chooseAColumn") : t(h, "csvImport.donTImport")),
									...csv.headers.map((header, i) => h.option.key(String(i)).attrs({ value: String(i) }).children(header)),
								),
							h.span.attrs({ id: `${fieldId(field.key)}-sample`, title: sample, ...sx(styles.sample, (problem !== null || (field.required === true && at === -1)) && styles.sampleBad) }).children(
								at === -1 ? (field.required === true ? t(h, "csvImport.requiredPickItsColumn") : t(h, "csvImport.notImported")) : (problem ?? (sample === "" ? t(h, "csvImport.firstRowIsEmpty") : `e.g. ${sample}`)),
							),
						)
					}),
				),
			),
			mapped.length === 0
				? null
				: h.section.attrs({ "aria-labelledby": `${base}-preview-title` }).children(
					h.h3.attrs({ id: `${base}-preview-title`, ...sx(styles.sectionTitle) }).children(t(h, "csvImport.previewFirstFormatcount", { formatCount: countLabel(h, previewRows.length, "row", localeOf(h, props.locale)) })),
					h.div.attrs({ tabindex: "0", role: "region", "aria-labelledby": `${base}-preview-title`, ...sx(styles.tableWrap) }).children(
						h.table.attrs(sx(styles.table)).children(
							h.thead.children(h.tr.children(
								h.th.attrs({ scope: "col", ...sx(styles.th) }).children(t(h, "csvImport.line")),
								...mapped.map((f) => h.th.key(f.key).attrs({ scope: "col", ...sx(styles.th) }).children(f.label)),
							)),
							h.tbody.children(
								previewRows.map((cells, i) =>
									h.tr.key(String(i)).children(
										h.td.attrs(sx(styles.td, styles.line)).children(String(i + 2)),
										...mapped.map((f) => {
											const value = (cells[model.mapping[f.key]!] ?? "").trim()
											const problem = checkValue(f, value)
											return h.td.key(f.key).attrs({ ...(problem === null ? {} : { title: problem }), ...sx(styles.td, problem !== null && styles.bad) }).children(value === "" ? "—" : value)
										}),
									)),
							),
						),
					),
				),
			h.div.attrs(sx(styles.foot)).children(
				h.p.attrs({ role: "status", ...sx(styles.summary) }).children(
					missing.length > 0 ? t(h, "csvImport.chooseAColumnFor", { format: new Intl.ListFormat(localeOf(h, props.locale) ?? "en", { type: "conjunction" }).format(missing.map((f) => f.label)) }) : t(h, "csvImport.nounsReadyToImport", { nouns: nouns(result.rows.length) }),
					result.skipped.length === 0 || missing.length > 0
						? null
						: h.span.attrs(sx(styles.skips)).children(t(h, "csvImport.formatcountWillBeSkipped", { formatCount: countLabel(h, result.skipped.length, "row", localeOf(h, props.locale)), skipSummary: skipSummary(result.skipped) })),
				),
				h.button
					.attrs({ type: "button", "aria-disabled": blocked ? "true" : "false", ...sx(styles.primary) })
					.on("click", CsvImportMessage.ClickedImport())
					.children(t(h, "csvImport.importNouns", { nouns: nouns(result.rows.length) })),
			),
		)
	},
})
