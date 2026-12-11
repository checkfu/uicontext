import { foldText } from "./TextSearch.ts"

// Which records read alike: likely duplicates while one is written, and on a record's page. Each
// text becomes a bag of word stems ("crashes", "crashed" and "crash" meet), neighbouring stem pairs
// and the letter triples of longer stems ("blurry" meets "blur"); two bags compare by cosine, 0 to 1.
// No model and no host, so it runs anywhere; an app with an embedding service can rank with that and
// keep these rules for what to show.

const STOP = new Set(
	("a an and are as at be but by for from has have i if in into is it its of on or our so than that the their then there these they this " +
	"to was we were what when where which while who will with you your not no can could should would do does did done get got just also very " +
	"more most some any all how why after before don't doesn't can't won't isn't")
		.split(" "),
)

/** A light stemmer, enough that "crashes", "crashed" and "crashing" meet, with no dictionary. */
export const stem = (word: string): string => {
	for (const [suffix, min] of [["ingly", 5], ["edly", 5], ["ing", 4], ["ied", 3], ["ies", 3], ["ed", 4], ["es", 4], ["ly", 4], ["s", 3]] as const) {
		if (word.length > suffix.length + min - 1 && word.endsWith(suffix)) {
			const base = word.slice(0, word.length - suffix.length)
			return suffix === "ies" || suffix === "ied" ? `${base}y` : base
		}
	}
	return word
}

/** A text's topic words, folded and stemmed. */
export const stemsOf = (text: string): ReadonlyArray<string> =>
	foldText(text).split(/[^\p{L}\p{N}']+/u).map((w) => w.replace(/^'+|'+$/gu, "")).filter((w) => w.length > 1 && !STOP.has(w)).map(stem)

type Bag = ReadonlyMap<string, number>

const bagOf = (text: string): Bag => {
	const bag = new Map<string, number>()
	const add = (key: string, weight: number) => bag.set(key, (bag.get(key) ?? 0) + weight)
	const words = stemsOf(text)
	words.forEach((w, i) => {
		add(`w:${w}`, 1)
		if (i > 0) add(`p:${words[i - 1]} ${w}`, 0.6)
		if (w.length >= 4) for (let j = 0; j + 3 <= w.length; j++) add(`t:${w.slice(j, j + 3)}`, 0.25)
	})
	return bag
}

const normOf = (bag: Bag): number => {
	let sum = 0
	for (const v of bag.values()) sum += v * v
	return Math.sqrt(sum)
}

interface Weighed {
	readonly bag: Bag
	readonly norm: number
}

const weigh = (text: string): Weighed => {
	const bag = bagOf(text)
	return { bag, norm: normOf(bag) }
}

// Bags kept by their text, so a list of ten thousand records is weighed once, not on every keystroke
// or page draw. A record's bag is made again only when its text changes.
const weighed = new Map<string, Weighed>()
const KEEP = 50_000
const weighedOf = (text: string): Weighed => {
	const found = weighed.get(text)
	if (found !== undefined) return found
	if (weighed.size >= KEEP) weighed.clear()
	const made = weigh(text)
	weighed.set(text, made)
	return made
}

const cosineOf = (a: Weighed, b: Weighed): number => {
	if (a.norm === 0 || b.norm === 0) return 0
	const [small, large] = a.bag.size <= b.bag.size ? [a.bag, b.bag] : [b.bag, a.bag]
	let dot = 0
	for (const [k, v] of small) {
		const other = large.get(k)
		if (other !== undefined) dot += v * other
	}
	return dot / (a.norm * b.norm)
}

const cosine = (a: Bag, b: Bag): number => cosineOf({ bag: a, norm: normOf(a) }, { bag: b, norm: normOf(b) })

/** How alike two texts read, 0 to 1. */
export const likeness = (a: string, b: string): number => cosine(bagOf(a), bagOf(b))

export interface Candidate {
	readonly id: string
	/** the title, which counts most */
	readonly title: string
	/** more of it: a description, its words count less */
	readonly body?: string | undefined
}

export interface Alike {
	readonly id: string
	/** 0 to 1 */
	readonly score: number
}

/** Below this a match is noise. */
export const ALIKE_MIN = 0.35

/** A title counts twice as much as the rest of the text. */
const textOf = (title: string, body = "") => `${title} ${title} ${body.slice(0, 600)}`

/**
 * The candidates most like `title` and `body`, best first: at most `limit`, each at least `min` alike.
 * Nothing for a text under two topic words, where everything would match.
 */
export const mostAlike = (
	title: string,
	body: string,
	candidates: ReadonlyArray<Candidate>,
	options: { readonly limit?: number; readonly min?: number } = {},
): ReadonlyArray<Alike> => {
	if (stemsOf(`${title} ${body}`).length < 2) return []
	const query = weigh(textOf(title, body))
	const min = options.min ?? ALIKE_MIN
	const found: Array<Alike> = []
	for (const c of candidates) {
		const score = cosineOf(query, weighedOf(textOf(c.title, c.body)))
		if (score >= min) found.push({ id: c.id, score })
	}
	return found.sort((a, b) => b.score - a.score).slice(0, options.limit ?? 3)
}

/** The part of a title being typed that's settled: its last word may still be half written. */
export const settledText = (text: string): string => (/\s$/u.test(text) ? text : text.replace(/\S*$/u, ""))
