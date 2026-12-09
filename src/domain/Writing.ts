import { type Block, fromMarkdown, inColumnOf, indentOf, type MakeId, type Range, replaceRange } from "../Blocks.ts"

// Writing with AI in a document: the quick actions an AI prompt offers on picked text or a page, and
// where each one's answer goes. Rewrites (improve, shorter, a tone, a language) replace the text;
// the rest (summarize, action items, continue, brainstorm, explain, a table) go below it, so nothing
// the person wrote is lost. No host: a prompt card offers these as its presets, and the app runs them.

/** A quick action: `prompt` is what the model is asked; `group` heads the list it sits in. */
export interface WritingAction {
	readonly id: string
	readonly label: string
	readonly prompt: string
	readonly group: string
	/** needs text picked first: there's nothing to rewrite in an empty line */
	readonly selection: boolean
	/** the answer goes after the text instead of replacing it */
	readonly below: boolean
}

const action = (id: string, label: string, prompt: string, group: string, selection: boolean, below: boolean): WritingAction =>
	({ id, label, prompt, group, selection, below })

export const writingTones: ReadonlyArray<string> = ["Professional", "Casual", "Direct", "Confident", "Friendly"]

export const writingLanguages: ReadonlyArray<string> = ["English", "Spanish", "French", "German", "Japanese", "Chinese", "Korean", "Portuguese"]

/** Every quick action, in the order a prompt lists them. */
export const writingActions: ReadonlyArray<WritingAction> = [
	action("improve", "Improve writing", "Improve the writing", "Edit", true, false),
	action("fix", "Fix spelling & grammar", "Fix the spelling and grammar", "Edit", true, false),
	action("shorter", "Make shorter", "Make it shorter", "Edit", true, false),
	action("longer", "Make longer", "Make it longer", "Edit", true, false),
	action("simplify", "Simplify language", "Use simpler words", "Edit", true, false),
	action("explain", "Explain this", "Explain this in plain words", "Edit", true, true),
	action("summarize", "Summarize", "Summarize it", "Write", false, true),
	action("actions", "Find action items", "List the action items as to-dos", "Write", false, true),
	action("continue", "Continue writing", "Continue writing from here", "Write", false, true),
	action("brainstorm", "Brainstorm ideas", "Brainstorm ideas about it", "Write", false, true),
	...writingTones.map((tone) => action(`tone:${tone.toLowerCase()}`, tone, `Rewrite it in a ${tone.toLowerCase()} tone`, "Change tone", true, false)),
	...writingLanguages.map((language) => action(`translate:${language}`, language, `Translate it to ${language}`, "Translate", true, false)),
	action("list:bulleted", "Bulleted list", "Turn it into a bulleted list", "Turn into", true, false),
	action("list:numbered", "Numbered list", "Turn it into a numbered list", "Turn into", true, false),
	action("list:todo", "To-do list", "Turn it into a to-do list", "Turn into", true, false),
	action("table", "Table", "Turn it into a table", "Turn into", true, true),
]

/** The quick actions for what's picked: all of them over text, only those that write something new on an empty line. */
export const writingActionsFor = (picked: boolean): ReadonlyArray<WritingAction> =>
	picked ? writingActions : writingActions.filter((a) => !a.selection)

export const writingAction = (id: string | null | undefined): WritingAction | undefined =>
	id == null ? undefined : writingActions.find((a) => a.id === id)

/** Whether an answer goes below the text: an action that adds, or anything asked with nothing picked. */
export const writesBelow = (id: string | null | undefined, picked: boolean): boolean =>
	!picked || (writingAction(id)?.below ?? false)

/** How an answer can be kept: in place of the picked text or below it; below only, for an answer that adds. */
export const writingKeepOptions = (id: string | null | undefined, picked: boolean): ReadonlyArray<{ readonly id: "replace" | "below"; readonly label: string }> =>
	writesBelow(id, picked)
		? [{ id: "below", label: "Insert below" }]
		: [{ id: "replace", label: "Replace selection" }, { id: "below", label: "Insert below" }]

/** What a run says while it writes: "Translating to French…", "Make shorter…". */
export const writingBusyLabel = (id: string | null | undefined): string => {
	if (id?.startsWith("translate:") === true) return `Translating to ${id.slice("translate:".length)}…`
	const found = writingAction(id)
	return found === undefined ? "Writing…" : `${found.label}…`
}

/** The first `shown` words of an answer, for showing it as it streams; the whole answer from `Infinity`. */
export const wordsShown = (answer: string, shown: number): string => {
	if (!Number.isFinite(shown)) return answer
	const words = answer.split(/(?<=\s)/u)
	return words.length <= shown ? answer : words.slice(0, shown).join("").trimEnd()
}

/** How many words an answer has, as `wordsShown` counts them. */
export const wordCount = (answer: string): number => answer.split(/(?<=\s)/u).length

/**
 * Puts a kept answer (Markdown) in the document: in place of `range`, or after the last block it
 * touches, in that block's column.
 */
export const keepWriting = (blocks: ReadonlyArray<Block>, range: Range, answer: string, option: string, makeId: MakeId): ReadonlyArray<Block> => {
	const written = fromMarkdown(answer, makeId)
	if (written.length === 0) return blocks
	if (option === "replace") return replaceRange(blocks, range, written, makeId).blocks
	const a = blocks.findIndex((b) => b.id === range.anchor.block)
	const f = blocks.findIndex((b) => b.id === range.focus.block)
	let last = Math.max(a, f)
	if (last < 0) return [...blocks, ...written]
	// below the block and anything nested under it
	const depth = indentOf(blocks[last]!)
	while (last + 1 < blocks.length && indentOf(blocks[last + 1]!) > depth) last += 1
	return [...blocks.slice(0, last + 1), ...written.map((b) => inColumnOf(blocks[last], b)), ...blocks.slice(last + 1)]
}
