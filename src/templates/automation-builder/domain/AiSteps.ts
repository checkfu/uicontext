import { type CaseResult, creativityOf, judge, modelsFor, overCap, parseCases, parseSchema, propertyLabel, dataTypeOf, replyCapOf, replyCapProblem, retriesOf, schemaProblem, casesProblem, styleLines, type OutputSchema } from "../../../domain/AiStepQuality.ts"
import { aiModels, type OutputSpec } from "./Apps.ts"

// The AI steps that write or classify: their output schema, retries and test cases (the kit's rules
// in domain/AiStepQuality.ts), and the sample models that answer them here. A backend asks a real
// model instead; the rest stays.

interface AiStep {
	readonly app: string
	readonly event: string
	readonly fields: Readonly<Record<string, string>>
}

/** A step these tools apply to: Write with AI or Classify text. */
export const isQualityStep = (step: AiStep) => step.app === "ai" && (step.event === "prompt" || step.event === "classify")

/** The output a check with no key is about. */
const mainOf = (step: AiStep) => (step.event === "classify" ? "label" : "text")

/** The step's own model; blank is Standard. */
export const modelOf = (step: AiStep) => (step.fields["model"] ?? "").trim() || "standard"
export const modelLabel = (model: string) => aiModels.find((m) => m.value === model)?.label ?? model

/** Its output schema, when it has a good one. */
export const schemaOf = (step: AiStep): OutputSchema | null => {
	if (step.event !== "prompt") return null
	const parsed = parseSchema(step.fields["schema"])
	return parsed.ok ? parsed.value : null
}

const sampleOf = (type: string, options: ReadonlyArray<string> | null) =>
	options?.[0] ?? (type === "number" ? "0.8" : type === "integer" ? "3" : type === "boolean" ? "true" : type === "array" ? "[]" : type === "object" ? "{}" : "Sample text")

/** What later steps get from a Write with AI step with a schema: each property, then the model; undefined otherwise. */
export const aiOutputs = (step: AiStep): ReadonlyArray<OutputSpec> | undefined => {
	const schema = schemaOf(step)
	return schema === null ? undefined : [
		...Object.entries(schema.properties).map(([path, p]) => ({ path, label: propertyLabel(path), type: dataTypeOf(p.type), sample: sampleOf(p.type, p.enum) })),
		{ path: "model", label: "Model used", type: "text" as const, sample: modelOf(step) },
	]
}

/** Why the schema or the cases can't be used, for under that field; undefined when they can. */
export const aiFieldError = (step: AiStep, field: string): string | undefined => {
	if (!isQualityStep(step)) return undefined
	if (field === "schema" && step.event === "prompt") {
		const parsed = parseSchema(step.fields["schema"])
		return parsed.ok ? undefined : parsed.problem
	}
	if (field === "maxTokens") return replyCapProblem(step.fields["maxTokens"])
	return field === "cases" ? casesProblem(step.fields["cases"]) : undefined
}

/** What the step adds to its instructions for its reply length and creativity, a line each. */
export const styleOf = (step: AiStep) => styleLines(replyCapOf(step.fields["maxTokens"]), creativityOf(step.fields["creativity"]))

/** Why the step can't run yet, in a few words, or undefined. */
export const aiProblem = (step: AiStep) =>
	aiFieldError(step, "schema") !== undefined ? "Fix the output schema"
		: aiFieldError(step, "maxTokens") !== undefined ? "Fix the longest reply"
		: aiFieldError(step, "cases") !== undefined ? "Fix the test cases" : undefined

// ---------------------------------------------------------------------------
// The sample models
// ---------------------------------------------------------------------------

// words that point to a label; the Fast model only knows the labels' own words
const hints: Readonly<Record<string, ReadonlyArray<string>>> = {
	billing: ["charged", "charge", "refund", "invoice", "payment", "card", "price"],
	bug: ["crash", "crashes", "error", "broken", "fails", "stuck"],
	demo: ["see it", "trial", "walk through", "show me", "before we buy"],
	support: ["help", "how do i", "can't", "cannot"],
	good: ["thanks", "fixed", "love", "great", "works"],
	bad: ["still", "broken", "worse", "angry", "refund"],
}
const pick = (options: ReadonlyArray<string>, text: string, model: string) => {
	const lower = text.toLowerCase()
	return options.find((o) => lower.includes(o.toLowerCase()))
		?? (model === "fast" ? undefined : options.find((o) => (hints[o.toLowerCase()] ?? []).some((w) => lower.includes(w))))
}

/** One sample reply, as the model sends it. The Fast model leaves the last required property out on its first try. */
export const sampleReply = (step: AiStep, input: string, model: string, attempt: number): Readonly<Record<string, unknown>> => {
	if (step.event === "classify") {
		const labels = (step.fields["labels"] ?? "").split(",").map((l) => l.trim()).filter((l) => l !== "")
		const found = pick(labels, input, model)
		return { label: found ?? labels[0] ?? "", confidence: found === undefined ? 0.41 : 0.92 }
	}
	const schema = schemaOf(step)
	if (schema === null) {
		// a free reply runs long on its first try; asked again, it keeps to the cap
		const about = input.trim().slice(0, 60)
		const full = creativityOf(step.fields["creativity"]) === "creative"
			? `Your note about “${about}” made our morning. Here’s where things stand, what we’re doing next, and when you’ll hear from us again, with a person’s name you can write to directly.`
			: `Thanks for writing about “${about}”. We read every message, and someone from the team will reply today with an answer, or with the questions we need answered first.`
		const cap = replyCapOf(step.fields["maxTokens"])
		if (cap === null || attempt === 0) return { text: full }
		const words = full.split(" ")
		let short = ""
		for (const w of words) if (`${short} ${w}`.trim().length <= cap * 3) short = `${short} ${w}`.trim()
		return { text: short }
	}
	const keys = Object.keys(schema.properties)
	const skipped = model === "fast" && attempt === 0 ? schema.required.at(-1) : undefined
	return Object.fromEntries(keys.filter((k) => k !== skipped).map((k) => {
		const p = schema.properties[k]!
		const value = p.enum !== null ? (pick(p.enum, input, model) ?? p.enum[0] ?? "")
			: p.type === "number" ? 0.8 : p.type === "integer" ? 3 : p.type === "boolean" ? true : p.type === "array" ? [] : p.type === "object" ? {} : `About “${input.slice(0, 40)}”`
		return [k, value]
	}))
}

export interface AiAnswer {
	readonly output: Readonly<Record<string, string>>
	/** how many times it asked again */
	readonly retried: number
	/** why the last reply was still bad */
	readonly problem: string | undefined
	/** what was wrong with it: it missed the schema, or ran past the length cap */
	readonly bad?: "schema" | "length"
}

const text = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v))

/** Ask the step's model, asking again after a bad reply as many times as the step allows. */
export const answer = (step: AiStep, input: string, model = modelOf(step)): AiAnswer => {
	const schema = schemaOf(step)
	const retries = retriesOf(step.fields["retries"])
	for (let attempt = 0; ; attempt++) {
		const reply = sampleReply(step, input, model, attempt)
		const missed = schema === null ? undefined : schemaProblem(schema, reply)
		const long = overCap(replyCapOf(step.fields["maxTokens"]), typeof reply["text"] === "string" ? reply["text"] : JSON.stringify(reply))
		const problem = missed ?? long
		if (problem === undefined || attempt >= retries) {
			return { output: { ...Object.fromEntries(Object.entries(reply).map(([k, v]) => [k, text(v)])), model }, retried: attempt, problem, ...(problem === undefined ? {} : { bad: missed === undefined ? "length" : "schema" }) }
		}
	}
}

/** Every test case on every model the step names, each judged. */
export const runCases = (step: AiStep): ReadonlyArray<CaseResult> => {
	const cases = parseCases(step.fields["cases"], mainOf(step))
	const models = modelsFor(modelOf(step), step.fields["caseModels"])
	return cases.flatMap((c) => models.map((model) => {
		const got = answer(step, c.input, model)
		const problems = got.problem === undefined ? judge(c, got.output) : [got.problem]
		return { case: c.number, model, passed: problems.length === 0, problems }
	}))
}

/** The AI steps with test cases, in order. */
export const stepsWithCases = <S extends AiStep & { readonly id: string }>(steps: ReadonlyArray<S>): ReadonlyArray<S> =>
	steps.filter((s) => isQualityStep(s) && parseCases(s.fields["cases"], mainOf(s)).length > 0)

/** How each model did on every AI step's cases, and the first few that fail: "Test cases: Standard 3 of 3 pass; Fast 1 of 3 pass. …" */
export const casesSummary = (results: ReadonlyArray<{ readonly step: string; readonly results: ReadonlyArray<CaseResult> }>) => {
	const all = results.flatMap((r) => r.results)
	if (all.length === 0) return "No AI step has test cases yet."
	const models = [...new Set(all.map((r) => r.model))]
	const per = models.map((m) => {
		const mine = all.filter((r) => r.model === m)
		return `${modelLabel(m)} ${mine.filter((r) => r.passed).length} of ${mine.length} pass`
	}).join("; ")
	const failing = results.flatMap((r) => {
		const cases = r.results.filter((c) => !c.passed).map((c) => `case ${c.case} on ${modelLabel(c.model)}`)
		return cases.length === 0 ? [] : [`${r.step} fails ${cases.length === 1 ? cases[0] : `${cases.slice(0, -1).join(", ")} and ${cases.at(-1)}`}.`]
	}).slice(0, 3)
	return `Test cases: ${per}. ${failing.length === 0 ? "Nothing holds a publish." : failing.join(" ")}`
}
