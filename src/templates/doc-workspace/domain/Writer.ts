import { Schema } from "effect"
import { type Block, Range } from "../../../Blocks.ts"
import { InlineAiStatus } from "../../../InlineAi.core.ts"
import { keepWriting, wordCount, wordsShown, writingAction } from "../../../domain/Writing.ts"
import type { AiFill } from "../../../domain/AiProperty.ts"
import type { Property } from "../../../domain/Record.ts"
import { formatTime } from "../../../domain/Time.ts"
import { placeholdersOf, type RowTemplate, writable } from "../../../domain/RowTemplate.ts"

/** The `/` command and the selection toolbar's action that open Ask AI. */
export const WRITER = "ai"

// Ask AI on a page, for both hosts: the text it works on, where the run stands, and the answer, shown
// a few words at a time. `run` counts the asks, so a late answer to an earlier one is dropped.
export const Writer = /* @__PURE__ */ Schema.Struct({
	range: Range,
	text: Schema.String,
	/** text was picked: rewrites offered, the answer can replace it */
	picked: Schema.Boolean,
	status: InlineAiStatus,
	prompt: Schema.String,
	preset: Schema.NullOr(Schema.String),
	answer: Schema.String,
	shown: Schema.Number,
	run: Schema.Number,
})
export type Writer = typeof Writer.Type

/** How many words each step of the stream shows. */
const STEP = 3

export const openWriter = (was: Writer | null, range: Range, text: string, picked: boolean): Writer =>
	({ range, text, picked, status: "idle", prompt: "", preset: null, answer: "", shown: 0, run: (was?.run ?? 0) + 1 })

/** Asked: waiting for the first words of a new run. */
export const askWriter = (w: Writer, prompt: string, preset: string | null): Writer =>
	({ ...w, status: "waiting", prompt, preset, answer: "", shown: 0, run: w.run + 1 })

/** The answer came for `run`; null when it's late (stopped, or asked again since). */
export const answeredWriter = (w: Writer | null, run: number, answer: string): Writer | null =>
	w === null || w.run !== run || w.status !== "waiting" ? null : { ...w, status: "streaming", answer, shown: 0 }

/** A few more words show; at the end the answer is proposed. Null when the stream isn't running. */
export const revealWords = (w: Writer | null, run: number): Writer | null => {
	if (w === null || w.run !== run || w.status !== "streaming") return null
	const shown = w.shown + STEP
	return shown >= wordCount(w.answer) ? { ...w, status: "proposed", shown } : { ...w, shown }
}

/** Stopped while waiting: nothing came. While streaming: what came so far is the answer. */
export const stopWriter = (w: Writer): Writer =>
	w.status === "waiting" ? { ...w, status: "idle", run: w.run + 1 }
		: w.status === "streaming" ? { ...w, status: "proposed", answer: wordsShown(w.answer, w.shown) }
			: w

/** The answer as far as it shows. */
export const writerText = (w: Writer): string => wordsShown(w.answer, w.status === "streaming" ? w.shown : Number.POSITIVE_INFINITY)

/**
 * The page with the kept answer in it. Ids come from the run and `edits`, so an update stays pure,
 * and never one the page has.
 */
export const keptWriting = (blocks: ReadonlyArray<Block>, w: Writer, option: string, edits: number): ReadonlyArray<Block> => {
	const taken = new Set(blocks.map((b) => b.id))
	let n = 0
	const makeId = () => {
		let id = `${w.range.focus.block}-ai${w.run}-${edits}-${n++}`
		while (taken.has(id)) id = `${w.range.focus.block}-ai${w.run}-${edits}-${n++}`
		return id
	}
	return keepWriting(blocks, w.range, w.answer, option, makeId)
}

// The sample's writer: what "Ask AI" on a page answers, as Markdown. It stands in for a model, so it
// works from the words alone (rules, not understanding). An app swaps `Docs.write` for a model call
// with the action's prompt, the picked text and the page around it, and streams the answer back.

const sentences = (text: string): ReadonlyArray<string> =>
	text.replaceAll(/\s+/gu, " ").trim().split(/(?<=[.!?])\s+/u).filter((s) => s !== "")

const paragraphs = (text: string): ReadonlyArray<string> => text.split(/\n+/u).map((p) => p.trim()).filter((p) => p !== "")

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

const ended = (s: string) => (/[.!?:]$/u.test(s) ? s : `${s}.`)

const swap = (text: string, pairs: ReadonlyArray<readonly [RegExp, string]>) => pairs.reduce((t, [from, to]) => t.replace(from, to), text)

const fixes: ReadonlyArray<readonly [RegExp, string]> = [
	[/\bteh\b/gu, "the"], [/\brecieve/gu, "receive"], [/\bseperate/gu, "separate"], [/\bdefinately\b/gu, "definitely"],
	[/\boccured\b/gu, "occurred"], [/\buntill\b/gu, "until"], [/\bi\b/gu, "I"], [/ {2,}/gu, " "], [/\s+([,.!?])/gu, "$1"],
]

const wordy: ReadonlyArray<readonly [RegExp, string]> = [
	[/\b[Dd]ue to the fact that\b/gu, "because"], [/\b[Ii]n order to\b/gu, "to"], [/\bat this point in time\b/giu, "now"],
	[/\b(very|really|just|basically|actually) /giu, ""], [/\b[Ii]t is important to note that /gu, ""], [/\bin the event that\b/giu, "if"],
]

const plain: ReadonlyArray<readonly [RegExp, string]> = [
	[/\butili[sz]e\b/giu, "use"], [/\bapproximately\b/giu, "about"], [/\bcommence\b/giu, "start"], [/\bfacilitate\b/giu, "help"],
	[/\badditional\b/giu, "more"], [/\bprior to\b/giu, "before"], [/\bsubsequently\b/giu, "then"], [/\bendeavou?r\b/giu, "try"],
]

const hedges: ReadonlyArray<readonly [RegExp, string]> = [[/\b(I think|maybe|perhaps|probably|kind of|sort of) /giu, ""]]

const tidy = (text: string, pairs: ReadonlyArray<readonly [RegExp, string]>) =>
	paragraphs(text).map((p) => sentences(swap(swap(p, fixes), pairs)).map((s) => ended(capital(s))).join(" ")).join("\n\n")

const items = (text: string): ReadonlyArray<string> => {
	const lines = paragraphs(text)
	const parts = lines.length > 1 ? lines : sentences(text)
	return parts.map((p) => p.replace(/^([-*]|\d+\.|\[[ x]\])\s+/u, "").replace(/[.]$/u, ""))
}

// headings and labels (lines without a full stop) don't make points; a sentence opening a paragraph does
const firstSentences = (text: string, most: number) => {
	const lines = paragraphs(text)
	const prose = lines.filter((p) => /[.!?]$/u.test(p))
	return (prose.length > 0 ? prose : lines).flatMap((p) => sentences(p).slice(0, 1)).slice(0, most)
}

/** The answer to one quick action (or a typed prompt) over `text`, with `page` as the whole page's words. */
export const draftWriting = (input: { readonly action: string | null; readonly prompt: string; readonly text: string; readonly page: string; readonly title: string }): string => {
	const text = input.text.trim() === "" ? input.page : input.text
	const topic = input.title.trim() === "" ? "this page" : input.title.trim()
	const id = input.action ?? (/translat/iu.test(input.prompt) ? "translate:Spanish" : /short|brief|trim/iu.test(input.prompt) ? "shorter" : /summar/iu.test(input.prompt) ? "summarize" : /list|bullet/iu.test(input.prompt) ? "list:bulleted" : "improve")
	switch (id) {
		case "fix":
			return tidy(text, [])
		case "improve":
		case "tone:professional":
			return tidy(text, wordy)
		case "shorter":
		case "tone:direct":
			return paragraphs(text).map((p) => ended(capital(swap(sentences(p)[0] ?? p, wordy)))).join("\n\n")
		case "longer":
			return paragraphs(tidy(text, wordy)).map((p) => `${p} In practice, this shapes what the team does next and what it can leave for later.`).join("\n\n")
		case "simplify":
			return tidy(text, [...wordy, ...plain])
		case "tone:confident":
			return tidy(text, [...wordy, ...hedges])
		case "tone:casual":
			return `So, ${tidy(text, wordy).replace(/^./u, (c) => c.toLowerCase())}`
		case "tone:friendly":
			return `Quick note: ${tidy(text, wordy).replace(/^./u, (c) => c.toLowerCase())} Thanks!`
		case "explain":
			return `**In short:** ${firstSentences(text, 1)[0] ?? text} It's about ${topic.toLowerCase()}, and the rest of the page fills in the details.`
		case "summarize":
			return ["**Summary**", ...firstSentences(text, 4).map((s) => `- ${s}`)].join("\n")
		case "actions": {
			const asks = sentences(text).filter((s) => /\b(will|need|needs|should|must|todo|follow up|by (mon|tue|wed|thu|fri)|@)/iu.test(s))
			return (asks.length > 0 ? asks : [`Follow up on ${topic}`]).slice(0, 6).map((s) => `- [ ] ${s.replace(/[.]$/u, "")}`).join("\n")
		}
		case "continue":
			return `Next, we'll turn this into steps with owners and dates, then check ${topic.toLowerCase()} again at the end of the month.`
		case "brainstorm":
			return [`Ideas for ${topic}:`, "- Ask the people closest to it what slows them down", "- Write the smallest version first and try it for a week", "- Measure one number before and after", "- Share what we learn in the team's weekly notes"].join("\n")
		case "list:bulleted":
			return items(text).map((s) => `- ${s}`).join("\n")
		case "list:numbered":
			return items(text).map((s, i) => `${i + 1}. ${s}`).join("\n")
		case "list:todo":
			return items(text).map((s) => `- [ ] ${s}`).join("\n")
		case "table":
			return ["| Item | Notes |", "| --- | --- |", ...items(text).map((s) => {
				const [head, ...rest] = s.split(/[:–—-]\s+/u)
				return `| ${(head ?? s).replaceAll("|", "/")} | ${rest.join(" ").replaceAll("|", "/")} |`
			})].join("\n")
		default:
			return id.startsWith("translate:")
				? `*(${id.slice("translate:".length)}, by the sample writer: connect a model to translate.)*\n\n${text.trim()}`
				: tidy(text, writingAction(id) === undefined ? wordy : [])
	}
}

const QUIET = new Set(["a", "an", "and", "the", "of", "for", "to", "in", "on", "with", "by", "at", "our", "we", "is", "it"])

/**
 * What the sample model writes in an AI property's cell, from the record as `aiInputs` reads it.
 * A connected model gets `aiInstruction(fill)` and the same inputs.
 */
export const draftAiCell = (fill: AiFill, title: string, inputs: string): string => {
	const lines = inputs.split("\n").filter((l) => l !== "" && !l.startsWith("Title: "))
	// "Due: 2026-12-09" reads "due Dec 9"
	const day = (text: string) => text.replace(/\b(\d{4})-(\d{2})-(\d{2})(T[\d:.]+Z?)?\b/gu, (_all, y: string, m: string, d: string) =>
		formatTime(Date.UTC(Number(y), Number(m) - 1, Number(d)), { locale: "en-US", timeZone: "UTC" }, { month: "short", day: "numeric" }))
	const facts = lines.map((l) => {
		const at = l.indexOf(": ")
		return day(at < 0 ? l : `${l.slice(0, at).toLowerCase()} ${l.slice(at + 2)}`)
	})
	const name = title.trim() === "" ? "Untitled" : title.trim()
	switch (fill.preset) {
		case "summary":
			return facts.length === 0 ? `${name}.` : `${facts.slice(0, 4).join(", ").replace(/^./u, (c) => c.toUpperCase())}.`
		case "keywords": {
			const words = [...name.split(/[^\p{L}\p{N}]+/u), ...lines.map((l) => l.slice(l.indexOf(": ") + 2))]
				.map((w) => w.trim().toLowerCase())
				.filter((w) => w.length > 2 && !QUIET.has(w) && !/^\d/u.test(w))
			return [...new Set(words)].slice(0, 5).join(", ")
		}
		case "translate":
			return `(${fill.prompt?.trim() || "English"}) ${name}`
		case "custom":
			return facts.length === 0 ? name : `${name}, ${facts[0]}.`
	}
}

/**
 * What the sample model answers when asked for a new row (`rowPrompt`): JSON with a title and the
 * values the request names (an option said in it: "for Theo", "in progress"), following the
 * template. A connected model answers the same shape, and `parseGeneratedRow` checks either.
 */
const mentions = (said: string, words: string) =>
	words !== "" && new RegExp(`(^|[^\\p{L}])${words.toLowerCase().replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")}($|[^\\p{L}])`, "u").test(said)

export const draftRowReply = (request: string, properties: ReadonlyArray<Property>, template: RowTemplate | null): string => {
	const asked = request.trim().replace(/[.!?]+$/u, "")
	const said = asked.toLowerCase()
	const subject = capital((asked.split(/\s+(?:for|by|owned by|due)\s+/iu)[0] ?? asked).replace(/[\s,;:–—-]+$/u, "")).slice(0, 80)
	// the template's title with its asks written: "Bug: {{ what breaks }}" -> "Bug: Search is slow"
	const title = template === null ? subject : placeholdersOf(template.title).length > 0 ? template.title.replace(/\{\{[^}]*\}\}/u, subject).replace(/\{\{[^}]*\}\}/gu, "") : subject
	const values: Record<string, unknown> = {}
	for (const p of writable(properties)) {
		const named = template?.values[p.key]
		// a person by their first name too: "for Theo"
		const option = p.options?.find((o) => mentions(said, o.label) || (p.kind === "person" && mentions(said, o.label.split(" ")[0] ?? "")))
		if (option !== undefined) values[p.label] = p.kind === "multiSelect" ? [option.label] : option.label
		else if (typeof named === "string") values[p.label] = p.options?.find((o) => o.value === named)?.label ?? named
		else if (named !== undefined && named !== null) values[p.label] = named
	}
	return JSON.stringify({ title, values })
}
