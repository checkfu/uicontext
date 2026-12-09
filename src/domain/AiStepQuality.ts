import { Schema } from "effect"
import type { MapperDataType } from "./Conditions.ts"

// The quality tools of an AI step, with no host: an output schema the reply must match, how many
// times to ask again after a bad reply, and test cases (a sample input and what the answer must hold)
// run on each model the step names. An app keeps the schema and cases as the step's plain text, so
// they travel with the draft; these rules read them, check replies and say what failed.
//
//   I was charged twice this month
//   => label=billing
//   ---
//   The app crashes when I tap save
//   => label=bug; reason~crash

export const MAX_RETRIES = 3
export const MAX_CASES = 12
export const MAX_CASE_MODELS = 3
export const SCHEMA_TYPES = ["string", "number", "integer", "boolean", "array", "object"] as const
export type SchemaType = (typeof SCHEMA_TYPES)[number]

export interface SchemaProperty {
	readonly type: SchemaType
	readonly description: string
	readonly enum: ReadonlyArray<string> | null
}
export interface OutputSchema {
	readonly properties: Readonly<Record<string, SchemaProperty>>
	readonly required: ReadonlyArray<string>
}

type Parsed<A> = { readonly ok: true; readonly value: A } | { readonly ok: false; readonly problem: string }
const isRecord = (v: unknown): v is Readonly<Record<string, unknown>> => typeof v === "object" && v !== null && !Array.isArray(v)

/** The schema a builder typed: `{"properties": {…}, "required": […]}`. Empty text is no schema. */
export const parseSchema = (text: string | undefined): Parsed<OutputSchema | null> => {
	const raw = (text ?? "").trim()
	if (raw === "") return { ok: true, value: null }
	let json: unknown
	try {
		json = JSON.parse(raw)
	} catch {
		return { ok: false, problem: "The output schema isn’t valid JSON." }
	}
	if (!isRecord(json) || !isRecord(json["properties"])) return { ok: false, problem: "The schema needs \"properties\": {\"label\": {\"type\": \"string\"}}." }
	const entries = Object.entries(json["properties"])
	if (entries.length === 0) return { ok: false, problem: "The schema names no properties." }
	if (entries.length > 30) return { ok: false, problem: "The schema has more than 30 properties." }
	const properties: Record<string, SchemaProperty> = {}
	for (const [name, def] of entries) {
		if (!/^[A-Za-z_][A-Za-z0-9_]*$/u.test(name)) return { ok: false, problem: `“${name}” can’t be a property name: use letters, digits and _.` }
		if (name === "model" || name.startsWith("_")) return { ok: false, problem: `“${name}” is taken: the step adds it itself.` }
		const d = isRecord(def) ? def : {}
		const type = d["type"] ?? "string"
		if (typeof type !== "string" || !(SCHEMA_TYPES as ReadonlyArray<string>).includes(type)) return { ok: false, problem: `“${name}” needs a type: ${SCHEMA_TYPES.join(", ")}.` }
		const options = Array.isArray(d["enum"]) ? d["enum"].map(String) : []
		properties[name] = { type: type as SchemaType, description: typeof d["description"] === "string" ? d["description"] : "", enum: options.length > 0 ? options : null }
	}
	const required = Array.isArray(json["required"]) ? json["required"].filter((r): r is string => typeof r === "string" && r in properties) : Object.keys(properties)
	return { ok: true, value: { properties, required } }
}

const typeOk = (type: SchemaType, v: unknown) =>
	type === "string" ? typeof v === "string"
		: type === "number" ? typeof v === "number" && Number.isFinite(v)
		: type === "integer" ? Number.isInteger(v)
		: type === "boolean" ? typeof v === "boolean"
		: type === "array" ? Array.isArray(v)
		: isRecord(v)

/** What's wrong with a reply against the schema, or undefined when it matches. */
export const schemaProblem = (schema: OutputSchema, reply: Readonly<Record<string, unknown>>): string | undefined => {
	const missing = schema.required.find((k) => reply[k] === undefined || reply[k] === null)
	if (missing !== undefined) return `“${missing}” is missing.`
	for (const [k, p] of Object.entries(schema.properties)) {
		const v = reply[k]
		if (v === undefined || v === null) continue
		if (!typeOk(p.type, v)) return `“${k}” should be ${p.type === "integer" || p.type === "array" || p.type === "object" ? "an" : "a"} ${p.type}.`
		if (p.enum !== null && !p.enum.includes(String(v))) return `“${k}” is “${String(v)}”, not one of ${p.enum.join(", ")}.`
	}
	return undefined
}

/** A schema property's type as data later steps map. */
export const dataTypeOf = (type: SchemaType): MapperDataType =>
	type === "number" || type === "integer" ? "number" : type === "boolean" ? "boolean" : type === "array" ? "list" : type === "object" ? "object" : "text"

/** "first_name" as a person reads it: "First name". */
export const propertyLabel = (name: string) => {
	const words = name.replaceAll("_", " ").replaceAll(/([a-z])([A-Z])/gu, "$1 $2").toLowerCase()
	return words.charAt(0).toUpperCase() + words.slice(1)
}

/** How many times to ask again after a bad reply: 0 to 3, 0 when blank. */
export const retriesOf = (text: string | undefined) => {
	const n = Number.parseInt((text ?? "").trim(), 10)
	return Number.isFinite(n) ? Math.min(Math.max(n, 0), MAX_RETRIES) : 0
}

// The reply's length and wording: a cap in tokens the model is asked to stay under, and how literal
// or varied it should be. A reply far past the cap counts as a bad one.
export const MIN_REPLY_TOKENS = 16
export const MAX_REPLY_TOKENS = 8000

/** Why a reply-length cap can't be used, for under its field; undefined when it's blank or fine. */
export const replyCapProblem = (text: string | undefined): string | undefined => {
	const t = (text ?? "").trim()
	if (t === "") return undefined
	const n = Number(t)
	return !Number.isInteger(n) || n < MIN_REPLY_TOKENS || n > MAX_REPLY_TOKENS ? `Write a whole number of tokens from ${MIN_REPLY_TOKENS} to ${MAX_REPLY_TOKENS}, or leave it empty for no limit.` : undefined
}

/** The reply-length cap in tokens, or null for none (blank or unusable). */
export const replyCapOf = (text: string | undefined): number | null =>
	(text ?? "").trim() === "" || replyCapProblem(text) !== undefined ? null : Number((text ?? "").trim())

export const CREATIVITY = ["precise", "balanced", "creative"] as const
export type Creativity = (typeof CREATIVITY)[number]
export const creativityOf = (text: string | undefined): Creativity | null =>
	(CREATIVITY as ReadonlyArray<string>).find((c) => c === (text ?? "").trim()) as Creativity | undefined ?? null

/** What the step adds to its instructions for the cap and the creativity, a line each. */
export const styleLines = (cap: number | null, creativity: Creativity | null): ReadonlyArray<string> => [
	...(cap === null ? [] : [`Keep the whole reply under ${cap} tokens (about ${cap * 3} characters).`]),
	...(creativity === "precise" ? ["Be precise and literal: give the most likely answer, the same way each time."]
		: creativity === "creative" ? ["Be creative: vary the wording and take a fresh angle."] : []),
]

/** Why a reply is too long for its cap (about 4 characters a token, with slack), or undefined. */
export const overCap = (cap: number | null, reply: string): string | undefined =>
	cap !== null && reply.length > cap * 6 ? `The reply is longer than the ${cap} tokens this step allows.` : undefined

export interface CaseCheck {
	readonly key: string
	readonly mode: "equals" | "contains"
	readonly value: string
}
export interface AiCase {
	/** 1-based, in the step's list */
	readonly number: number
	readonly input: string
	readonly checks: ReadonlyArray<CaseCheck>
}

const parseChecks = (line: string, main: string): ReadonlyArray<CaseCheck> =>
	line.split(";").map((part) => part.trim()).filter((part) => part !== "").map((part) => {
		const at = part.search(/[=~]/u)
		const named = at > 0 && /^[\w.-]+$/u.test(part.slice(0, at).trim())
		return named
			? { key: part.slice(0, at).trim(), mode: part[at] === "~" ? "contains" as const : "equals" as const, value: part.slice(at + 1).trim() }
			: { key: main, mode: "equals" as const, value: part }
	})

const blocksOf = (text: string | undefined) => (text ?? "").split(/^\s*---\s*$/mu).filter((b) => b.trim() !== "")

/** The cases in a step's text; `main` is the output a check with no key is about ("label", "text"). */
export const parseCases = (text: string | undefined, main: string): ReadonlyArray<AiCase> =>
	blocksOf(text).flatMap((block) => {
		const lines = block.split("\n")
		const at = lines.findIndex((l) => l.trimStart().startsWith("=>"))
		const input = at < 0 ? "" : lines.slice(0, at).join("\n").trim()
		const checks = at < 0 ? [] : parseChecks(lines[at]!.trimStart().slice(2), main)
		return input === "" || checks.length === 0 ? [] : [{ input, checks }]
	}).slice(0, MAX_CASES).map((c, i) => ({ number: i + 1, ...c }))

/** What's wrong with the cases text as typed, or undefined: a case with no sample or no `=>` line. */
export const casesProblem = (text: string | undefined): string | undefined => {
	const blocks = blocksOf(text)
	const bad = blocks.findIndex((block) => {
		const lines = block.split("\n")
		const at = lines.findIndex((l) => l.trimStart().startsWith("=>"))
		return at < 1 || lines.slice(0, at).join("").trim() === "" || lines[at]!.trimStart().slice(2).trim() === ""
	})
	if (bad >= 0) return `Case ${bad + 1} needs a sample, then a line starting => with what the answer must hold.`
	return blocks.length > MAX_CASES ? `Keep it to ${MAX_CASES} cases.` : undefined
}

const same = (a: string, b: string) => a.trim().replaceAll(/\s+/gu, " ").toLowerCase() === b.trim().replaceAll(/\s+/gu, " ").toLowerCase()

/** What a case's checks find wrong with an answer; none is a pass. */
export const judge = (c: AiCase, answer: Readonly<Record<string, string>>): ReadonlyArray<string> =>
	c.checks.flatMap((k) => {
		const got = answer[k.key]
		if (got === undefined) return [`no “${k.key}” in the answer`]
		const ok = k.mode === "equals" ? same(got, k.value) : got.toLowerCase().includes(k.value.toLowerCase())
		return ok ? [] : [`${k.key} was “${got.slice(0, 80)}”, wanted ${k.mode === "equals" ? "" : "it to contain "}“${k.value}”`]
	})

/** The models a step's cases run on: its own, then the others it names, at most three. */
export const modelsFor = (own: string, more: string | undefined): ReadonlyArray<string> =>
	[...new Set([own, ...(more ?? "").split(",").map((m) => m.trim()).filter((m) => m !== "")])].slice(0, MAX_CASE_MODELS)

/** One case on one model. */
export const CaseResult = /* @__PURE__ */ Schema.Struct({
	case: Schema.Number,
	model: Schema.String,
	passed: Schema.Boolean,
	problems: Schema.Array(Schema.String),
})
export type CaseResult = typeof CaseResult.Type

/** How each model did, in the order first run: "Standard: 3 of 3 pass". */
export const passCounts = (results: ReadonlyArray<CaseResult>) =>
	[...new Set(results.map((r) => r.model))].map((model) => {
		const mine = results.filter((r) => r.model === model)
		return { model, passed: mine.filter((r) => r.passed).length, total: mine.length }
	})
