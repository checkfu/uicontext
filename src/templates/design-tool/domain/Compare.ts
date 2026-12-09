import type { Shape } from "../../../canvas/Scene.ts"

// Two snapshots of a page set side by side: which layers are new, changed or gone, and what changed
// in each, in words. The canvas outlines them on either side: Before shows what's changed and
// gone, After what's new and changed.

export type Mark = "added" | "changed" | "removed"
export type Side = "before" | "after"

export interface Change {
	readonly id: string
	readonly name: string
	readonly mark: Mark
	/** "Moved and recolored", "Added", "Removed" */
	readonly text: string
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** What differs on a layer in both snapshots, in a few words; empty when nothing does. */
export const differences = (before: Shape, after: Shape): ReadonlyArray<string> => {
	const out: Array<string> = []
	if (before.x !== after.x || before.y !== after.y) out.push("moved")
	if (before.w !== after.w || before.h !== after.h) out.push("resized")
	if (before.text !== after.text) out.push("text edited")
	if (!same(before.fills, after.fills) || !same(before.strokes, after.strokes)) out.push("recolored")
	if (!same(before.layout, after.layout)) out.push("respaced")
	if (before.name !== after.name) out.push("renamed")
	if (out.length > 0) return out
	const { x: _x, y: _y, w: _w, h: _h, text: _t, fills: _f, strokes: _s, name: _n, layout: _l, ...restBefore } = before
	const { x: _x2, y: _y2, w: _w2, h: _h2, text: _t2, fills: _f2, strokes: _s2, name: _n2, layout: _l2, ...restAfter } = after
	return same(restBefore, restAfter) ? [] : ["restyled"]
}

const sentence = (words: ReadonlyArray<string>) => {
	const text = words.length <= 1 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`
	return text.charAt(0).toUpperCase() + text.slice(1)
}

/** Every layer that differs between the two, in the order they're drawn: new and changed by `after`, gone by `before`. */
export const changesBetween = (before: ReadonlyArray<Shape>, after: ReadonlyArray<Shape>): ReadonlyArray<Change> => {
	const was = new Map(before.map((s) => [s.id, s]))
	const now = new Set(after.map((s) => s.id))
	const out: Array<Change> = []
	for (const s of after) {
		const old = was.get(s.id)
		if (old === undefined) out.push({ id: s.id, name: s.name, mark: "added", text: "Added" })
		else {
			const words = differences(old, s)
			if (words.length > 0) out.push({ id: s.id, name: s.name, mark: "changed", text: sentence(words) })
		}
	}
	for (const s of before) if (!now.has(s.id)) out.push({ id: s.id, name: s.name, mark: "removed", text: "Removed" })
	return out
}

/**
 * A change inside a layer that's itself new or gone says nothing more: only the outermost of each
 * is listed and outlined.
 */
export const outermost = (changes: ReadonlyArray<Change>, before: ReadonlyArray<Shape>, after: ReadonlyArray<Shape>): ReadonlyArray<Change> => {
	const parentOf = new Map([...before, ...after].map((s) => [s.id, s.parent ?? null]))
	const whole = new Set(changes.filter((c) => c.mark !== "changed").map((c) => c.id))
	const inside = (id: string) => {
		for (let p = parentOf.get(id) ?? null; p !== null; p = parentOf.get(p) ?? null) if (whole.has(p)) return true
		return false
	}
	return changes.filter((c) => !inside(c.id))
}

/** "2 new · 3 changed · 1 gone", or "No changes". */
export const tally = (changes: ReadonlyArray<Change>) => {
	const count = (mark: Mark) => changes.filter((c) => c.mark === mark).length
	const parts = [[count("added"), "new"], [count("changed"), "changed"], [count("removed"), "gone"]] as const
	const said = parts.filter(([n]) => n > 0).map(([n, word]) => `${n} ${word}`)
	return said.length === 0 ? "No changes" : said.join(" · ")
}

/** The marks a side outlines: Before what's changed and gone, After what's new and changed. */
export const marksOn = (changes: ReadonlyArray<Change>, side: Side) =>
	changes.filter((c) => (side === "before" ? c.mark !== "added" : c.mark !== "removed")).map((c) => ({ id: c.id, tone: c.mark }))
