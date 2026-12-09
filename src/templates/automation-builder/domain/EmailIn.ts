import { type EmailPull, fromMatches, parseWith, pullsFrom } from "../../../domain/EmailParser.ts"
import { eventOf, type OutputSpec } from "./Apps.ts"

// The Email in trigger's parser, from the kit's rules (domain/EmailParser.ts): the fields a step
// pulls out are marked in its first sample email, then read from whichever email arrives.

interface EmailStep {
	readonly app: string
	readonly event: string
	readonly sample: string | null
	readonly fields: Readonly<Record<string, string>>
}

const isEmailIn = (step: EmailStep) => step.app === "email-in" && step.event === "receive"
const samplesOf = (step: EmailStep) => eventOf(step.app, step.event)?.samples ?? []

/** The fields to pull out, learned from the first sample, or why they can't be. */
export const emailPulls = (step: EmailStep): { readonly pulls: ReadonlyArray<EmailPull>; readonly problem?: string } =>
	isEmailIn(step) ? pullsFrom(step.fields["pull"] ?? "", samplesOf(step)[0]?.values ?? {}) : { pulls: [] }

const isParsed = (step: EmailStep) => step.app === "email-in" && step.event === "parsed"
const humane = (path: string) => path.replaceAll("_", " ").replace(/^./u, (c) => c.toUpperCase())

/** The trigger's outputs: the email's own fields, then each one pulled out; undefined for other steps. */
export const emailOutputs = (step: EmailStep & { readonly test?: { readonly status: string; readonly output: Readonly<Record<string, string>> } | null }): ReadonlyArray<OutputSpec> | undefined => {
	if (isParsed(step)) {
		// a mailbox's fields are known once a test reads an email: they follow the email's own
		const base = eventOf(step.app, step.event)?.outputs ?? []
		const found = step.test?.status === "succeeded" ? Object.entries(step.test.output).filter(([path]) => !base.some((o) => o.path === path)) : []
		return [...base, ...found.map(([path, sample]): OutputSpec => ({ path, label: humane(path), type: "text", sample }))]
	}
	if (!isEmailIn(step)) return undefined
	const base = eventOf(step.app, step.event)?.outputs ?? []
	const first = samplesOf(step)[0]?.values ?? {}
	const pulled = parseWith(emailPulls(step).pulls, first)
	return [...base, ...emailPulls(step).pulls.map((p): OutputSpec => ({ path: p.name, label: p.label, type: "text", sample: pulled[p.name] ?? "" }))]
}

/** What a chosen sample gives up: its own value for each pulled field. */
export const emailValues = (step: EmailStep, email: Readonly<Record<string, string>>) =>
	isEmailIn(step) ? parseWith(emailPulls(step).pulls, email) : {}

/** The samples the step takes, with "Only from". */
export const emailTaken = (step: EmailStep, email: Readonly<Record<string, string>>) => !isEmailIn(step) || fromMatches(step.fields["fromContains"] ?? "", email)

/** The email "Pull out" learns from, shown beside it to mark values in. */
export const emailSampleOf = (step: EmailStep, field: string) => {
	const first = isEmailIn(step) && field === "pull" ? samplesOf(step)[0]?.values : undefined
	return first === undefined ? undefined : { from: first["from"] ?? "", subject: first["subject"] ?? "", body: first["body"] ?? "" }
}

export const emailFieldError = (step: EmailStep, field: string) => (field === "pull" ? emailPulls(step).problem : undefined)
export const emailProblem = (step: EmailStep) => (emailPulls(step).problem === undefined ? undefined : "Fix the fields to pull out")
