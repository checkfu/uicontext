import { Schema } from "effect"
import { formatValue, isEmpty } from "./RecordQuery.ts"
import { type Item, type Property, Value } from "./Record.ts"

// Row templates and AI-written rows. A database keeps templates for its new rows (a title and
// values, with `{{ what to write }}` placeholders where the AI fills in), and may start every new
// row from one. A prompt becomes one new row: the model gets the properties, a few rows as examples
// and the template, and answers with JSON that is checked against the properties before it lands.
// The app runs the model; this module says what to ask and what to keep.

export const RowTemplate = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** what the New menu calls it: "Bug report" */
	label: Schema.String,
	/** the new row's title; may hold placeholders: "Bug: {{ what breaks }}" */
	title: Schema.String,
	/** values a new row starts with, by property key */
	values: Schema.Record(Schema.String, Value),
	/** what the row's page starts with, as Markdown; may hold placeholders, which are taken out */
	body: Schema.optional(Schema.String),
})
export type RowTemplate = typeof RowTemplate.Type

const PLACEHOLDER = /\{\{[^}]*\}\}/gu

/** The `{{ ... }}` asks in a text, trimmed: ["what breaks"]. */
export const placeholdersOf = (text: string): ReadonlyArray<string> =>
	[...text.matchAll(PLACEHOLDER)].map((m) => m[0].slice(2, -2).trim()).filter((p) => p !== "")

/** The text with placeholders the model left unfilled taken out, so a row never shows `{{ ... }}`. */
export const withoutPlaceholders = (text: string): string =>
	text.replaceAll(PLACEHOLDER, "").replaceAll(/[ \t]{2,}/gu, " ").replaceAll(/[ \t]+$/gmu, "").trim()

/** A new row from a template, by hand: its values, its page's Markdown, and its title, the placeholders gone. */
export const rowFromTemplate = (template: RowTemplate, fallbackTitle: string): { readonly title: string; readonly values: Readonly<Record<string, Value>>; readonly body: string } => {
	const title = withoutPlaceholders(template.title).replace(/[:\-–—\s]+$/u, "")
	return { title: title === "" ? fallbackTitle : title, values: template.values, body: withoutPlaceholders(template.body ?? "") }
}

/** Properties the AI never writes: links to other rows and what the database works out itself. */
export const writable = (properties: ReadonlyArray<Property>): ReadonlyArray<Property> =>
	properties.filter((p) => p.kind !== "relation" && p.kind !== "rollup" && p.kind !== "formula" && p.kind !== "attachment" && p.ai === undefined && p.readOnly === undefined)

const typeHint = (p: Property): string => {
	const options = p.options?.map((o) => `"${o.label}"`).join(", ")
	switch (p.kind) {
		case "multiSelect": return `a list of option names${options === undefined ? "" : `; each one of ${options}`}`
		case "select":
		case "person": return `one of ${options ?? "its options"}`
		case "checkbox": return "true or false"
		case "number":
		case "rating": return "a number"
		case "date": return "an ISO date, YYYY-MM-DD"
		default: return "text"
	}
}

const rowLines = (item: Pick<Item, "title" | "values">, properties: ReadonlyArray<Property>) =>
	[`Title: ${item.title}`, ...properties.flatMap((p) => {
		const v = item.values[p.key]
		return v === undefined || isEmpty(v) ? [] : [`${p.label}: ${formatValue(p, v)}`]
	})].join("\n")

/** What the model is asked for one new row of `database`. */
export const rowPrompt = (input: {
	readonly database: string
	readonly properties: ReadonlyArray<Property>
	readonly examples: ReadonlyArray<Item>
	readonly template: RowTemplate | null
	readonly request: string
}): string => {
	const mine = writable(input.properties)
	return [
		`Write one new row for the database "${input.database}", from the request below.`,
		"",
		"The database's properties:",
		...mine.map((p) => `- "${p.label}": ${typeHint(p)}`),
		...(input.examples.length === 0 ? [] : ["", "Rows it has, for their style (don't copy them):", ...input.examples.slice(0, 3).map((e) => `<example>\n${rowLines(e, mine)}\n</example>`)]),
		...(input.template === null ? [] : [
			"",
			"Follow this row template. Give the row its own title; where it holds {{ placeholder }} text, write what the placeholder asks for.",
			`<template>\n${rowLines({ title: input.template.title, values: input.template.values }, mine)}\n</template>`,
		]),
		"",
		`Request: ${input.request}`,
		"",
		'Answer with only a JSON object: {"title": "...", "values": {"<property name>": <value>}}. Give only the properties you have a real value for.',
	].join("\n")
}

/** A row the model wrote: what fits the properties, and what didn't, in words. */
export interface GeneratedRow {
	readonly title: string
	readonly values: Readonly<Record<string, Value>>
	readonly skipped: ReadonlyArray<string>
}

type Json = string | number | boolean | null | ReadonlyArray<Json> | { readonly [key: string]: Json }

const objectIn = (reply: string): Readonly<Record<string, Json>> => {
	try {
		const found: unknown = JSON.parse(reply.slice(reply.indexOf("{"), reply.lastIndexOf("}") + 1))
		return typeof found === "object" && found !== null && !Array.isArray(found) ? (found as Record<string, Json>) : {}
	} catch {
		return {}
	}
}

const optionValue = (p: Property, name: string): string | undefined => {
	const n = name.trim().toLowerCase()
	return p.options?.find((o) => o.label.toLowerCase() === n || o.value.toLowerCase() === n)?.value
}

/** A value the model gave for `p`, as the property stores it, or why it doesn't fit. */
const fit = (p: Property, raw: Json): { readonly value: Value } | { readonly refused: string } => {
	const no = { refused: `${p.label}: “${Array.isArray(raw) ? raw.join(", ") : String(raw)}” doesn’t fit` }
	switch (p.kind) {
		case "select":
		case "person": {
			const v = typeof raw === "string" ? optionValue(p, raw) : undefined
			return v === undefined ? no : { value: v }
		}
		case "multiSelect": {
			const names = Array.isArray(raw) ? raw.map(String) : typeof raw === "string" ? raw.split(",") : []
			const values = names.map((n) => optionValue(p, n))
			return names.length === 0 || values.some((v) => v === undefined) ? no : { value: values.filter((v): v is string => v !== undefined) }
		}
		case "checkbox": return typeof raw === "boolean" ? { value: raw } : raw === "true" || raw === "false" ? { value: raw === "true" } : no
		case "number":
		case "rating": {
			const n = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw) : Number.NaN
			return Number.isFinite(n) ? { value: n } : no
		}
		case "date": return typeof raw === "string" && /^\d{4}-\d{2}-\d{2}/u.test(raw) ? { value: raw.slice(0, 10) } : no
		default: return typeof raw === "string" || typeof raw === "number" ? { value: withoutPlaceholders(String(raw)) } : no
	}
}

/** The model's answer as a row: values matched to properties by name or key, the rest said in `skipped`. */
export const parseGeneratedRow = (reply: string, properties: ReadonlyArray<Property>): GeneratedRow => {
	const answer = objectIn(reply)
	const given = answer["values"]
	const entries = typeof given === "object" && given !== null && !Array.isArray(given) ? Object.entries(given) : []
	const mine = writable(properties)
	const values: Record<string, Value> = {}
	const skipped: Array<string> = []
	for (const [name, raw] of entries) {
		const p = mine.find((m) => m.label.toLowerCase() === name.toLowerCase() || m.key === name)
		if (p === undefined) {
			skipped.push(`no property “${name}”`)
			continue
		}
		if (raw === null || raw === "") continue
		const fitted = fit(p, raw)
		if ("refused" in fitted) skipped.push(fitted.refused)
		else values[p.key] = fitted.value
	}
	const title = typeof answer["title"] === "string" ? withoutPlaceholders(answer["title"]).slice(0, 200) : ""
	return { title, values, skipped }
}
