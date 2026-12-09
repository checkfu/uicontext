import { Schema } from "effect"
import { AiInput } from "../../../domain/AiInput.ts"

// Create with AI: a person pastes what they have (a bug report, meeting notes, a screenshot, a PDF, a
// voice note) and the AI proposes issues from it. Each proposal can be edited, left out or created;
// created ones go to the team's triage as the person's own issues, with the files they came from.
// The AI files nothing itself.

/** One issue the AI proposes. */
export const Proposal = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	title: Schema.String,
	description: Schema.String,
	/** the files it was read from, by id: they go with it when it's created */
	inputs: Schema.Array(Schema.String),
	/** the points the AI guesses it takes, from `estimateOptions`; null for no guess */
	estimate: Schema.NullOr(Schema.String),
})
export type Proposal = typeof Proposal.Type

/** What the person hands over: their words and their files, for one team. */
export const ProposalAsk = /* @__PURE__ */ Schema.Struct({ text: Schema.String, inputs: Schema.Array(AiInput), team: Schema.String })
export type ProposalAsk = typeof ProposalAsk.Type

/** The longest a proposed title may be: what an issue's title takes. */
export const PROPOSAL_TITLE_MAX = 120

const nouns: Readonly<Record<AiInput["kind"], string>> = { image: "picture", document: "PDF", audio: "voice note" }

/** The words a file goes by in a description: "the picture Crash.png". */
export const inputPhrase = (input: Pick<AiInput, "kind" | "name">) => `the ${nouns[input.kind]} ${input.name}`

/** The sample's guess at the points: more words and more files, more work. */
const guessEstimate = (title: string, files: number) => {
	const words = title.split(/\s+/u).length
	return words <= 4 && files === 0 ? "1" : words <= 8 ? "2" : "3"
}

const sentence = (s: string) => {
	const t = s.trim().replace(/^[-*•\d.)\s]+/u, "").replace(/[.!?]+$/u, "")
	return t === "" ? "" : `${t.charAt(0).toUpperCase()}${t.slice(1)}`
}

/**
 * The sample writer: one proposal per line, bullet or sentence of what was written (a sentence joined
 * by "and" is two), and one for each file nothing written speaks for. A real model reads the files;
 * this one names them.
 */
export const proposeSample = (ask: Pick<ProposalAsk, "text" | "inputs">): ReadonlyArray<Omit<Proposal, "id">> => {
	const parts = ask.text
		.split(/\n+|(?<=[.!?])\s+|,?\s+and\s+(?=[a-z]+\s)/u)
		.map(sentence)
		.filter((s) => s.split(/\s+/u).length >= 2)
	const fromText = parts.map((title) => ({
		title: title.slice(0, PROPOSAL_TITLE_MAX),
		estimate: guessEstimate(title, ask.inputs.length),
		description: `${title}.\n\nFrom what you wrote${ask.inputs.length === 0 ? "" : `, with ${ask.inputs.map(inputPhrase).join(", ")}`}.`,
		inputs: ask.inputs.map((i) => i.id),
	}))
	if (fromText.length > 0) return fromText
	return ask.inputs.map((input) => ({
		title: `Look into ${input.name.replace(/\.[a-z0-9]+$/iu, "")}`.slice(0, PROPOSAL_TITLE_MAX),
		description: `Read from ${inputPhrase(input)}.`,
		inputs: [input.id],
		estimate: null,
	}))
}
