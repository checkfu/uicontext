import { Schema } from "effect"
import { Block, plainText } from "../Blocks.ts"

// Suggested edits to a document, reviewed one change at a time. An agent or a model proposes a whole
// new body; this lines it up with the body it was made against (a rewritten block keeps its id),
// lists the changes in page order, and takes one into the page as it is now. A change the page has
// moved under since (its block edited or gone) comes back as a conflict for a person to decide.
// No host: the hosts draw the list (SuggestedEdits) and the app keeps which changes were taken.

const change = {
	index: Schema.Number,
	/** the block it is about */
	block: Schema.String,
	/** where an added block goes: after this block, "" for the top */
	after: Schema.String,
}

/** One change to review. `before` is the block the suggestion was made against, `next` what it proposes. */
export const BlockChange = /* @__PURE__ */ Schema.Union([
	/* @__PURE__ */ Schema.Struct({ ...change, kind: /* @__PURE__ */ Schema.Literal("added"), before: Schema.Null, next: Block }),
	/* @__PURE__ */ Schema.Struct({ ...change, kind: /* @__PURE__ */ Schema.Literal("removed"), before: Block, next: Schema.Null }),
	/* @__PURE__ */ Schema.Struct({ ...change, kind: /* @__PURE__ */ Schema.Literal("changed"), before: Block, next: Block }),
])
export type BlockChange = typeof BlockChange.Type
export type BlockChangeKind = BlockChange["kind"]

/** Everything a block says but its id, in a stable order: two blocks with the same signature say the same. */
export const blockSignature = (block: Block): string => {
	const { id: _, ...rest } = block
	const sorted = (value: unknown): unknown =>
		Array.isArray(value) ? value.map(sorted)
			: value !== null && typeof value === "object"
				? Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => [k, sorted(v)]))
				: value
	return JSON.stringify(sorted(rest))
}

const wordsOf = (block: Block): ReadonlySet<string> =>
	new Set((plainText(block.content) || JSON.stringify(block.embed ?? block.table ?? "")).toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])

/** How many words two blocks of one kind share, 0 to 1. */
const likeness = (a: Block, b: Block): number => {
	if (a.type !== b.type) return 0
	const x = wordsOf(a)
	const y = wordsOf(b)
	const shared = [...x].filter((w) => y.has(w)).length
	return shared === 0 ? 0 : shared / (x.size + y.size - shared)
}

/** At least this alike, and a new block is a rewrite of an old one. */
const REWRITE = 0.35

/**
 * The proposed body with the ids of the blocks it keeps. A model writes every block anew, so by id
 * everything would read as replaced: blocks that say the same are matched in order (the longest common
 * run), and between two matches a new block that reads like an old one is its rewrite and takes its
 * id. The rest are added, with ids the base doesn't use.
 */
export const alignBlocks = (base: ReadonlyArray<Block>, proposed: ReadonlyArray<Block>): ReadonlyArray<Block> => {
	const a = base.map(blockSignature)
	const b = proposed.map(blockSignature)
	const common: Array<Array<number>> = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0))
	for (let i = a.length - 1; i >= 0; i--) {
		for (let j = b.length - 1; j >= 0; j--) {
			common[i]![j] = a[i] === b[j] ? common[i + 1]![j + 1]! + 1 : Math.max(common[i + 1]![j]!, common[i]![j + 1]!)
		}
	}
	const taken = new Set(base.map((x) => x.id))
	const out: Array<Block> = []
	// the old blocks base[i, toI) and new ones proposed[j, toJ) between two matches
	const between = (i: number, toI: number, j: number, toJ: number) => {
		const old = base.slice(i, toI)
		let from = 0
		for (const block of proposed.slice(j, toJ)) {
			let best = -1
			let score = 0
			for (let n = from; n < old.length; n++) {
				const s = likeness(old[n]!, block)
				if (s > score) (best = n), (score = s)
			}
			if (best >= 0 && score >= REWRITE) {
				from = best + 1
				out.push({ ...block, id: old[best]!.id })
			} else {
				let id = block.id
				while (taken.has(id)) id = `${id}-n`
				taken.add(id)
				out.push({ ...block, id })
			}
		}
	}
	let i = 0
	let j = 0
	while (i < a.length || j < b.length) {
		if (i < a.length && j < b.length && a[i] === b[j]) {
			out.push(base[i]!)
			i += 1
			j += 1
			continue
		}
		// step to the next match on the longest common run, or the end
		let ni = i
		let nj = j
		while (ni < a.length && nj < b.length && a[ni] !== b[nj]) {
			if (common[ni + 1]![nj]! >= common[ni]![nj + 1]!) ni += 1
			else nj += 1
		}
		const end = ni >= a.length || nj >= b.length
		between(i, end ? a.length : ni, j, end ? b.length : nj)
		i = end ? a.length : ni
		j = end ? b.length : nj
	}
	return out
}

/** The changes from `base` to `proposed`, in page order. Line `proposed` up with `alignBlocks` first. */
export const blockChanges = (base: ReadonlyArray<Block>, proposed: ReadonlyArray<Block>): ReadonlyArray<BlockChange> => {
	const at = new Map(base.map((b, i) => [b.id, i]))
	const kept = new Set(proposed.map((b) => b.id))
	const out: Array<BlockChange> = []
	let next = 0
	let previous = ""
	const removeUntil = (end: number) => {
		for (; next < end; next++) {
			const block = base[next]!
			if (!kept.has(block.id)) out.push({ index: out.length, kind: "removed", block: block.id, after: previous, before: block, next: null })
			previous = block.id
		}
	}
	for (const block of proposed) {
		const p = at.get(block.id)
		if (p === undefined) out.push({ index: out.length, kind: "added", block: block.id, after: previous, before: null, next: block })
		else {
			if (p >= next) removeUntil(p)
			const before = base[p]!
			if (blockSignature(before) !== blockSignature(block)) out.push({ index: out.length, kind: "changed", block: block.id, after: previous, before, next: block })
			if (p >= next) next = p + 1
		}
		previous = block.id
	}
	removeUntil(base.length)
	return out
}

/** Why a change can't go in as it is: its block was edited since, or is gone. */
export type ChangeConflict = "edited" | "gone"

/**
 * One change taken into the page as it is now. When the page moved under it (the block was edited, or
 * is gone) it is a conflict; `force` takes it anyway. An added block goes after the block it followed,
 * or at the top, or at the end when that block is gone.
 */
export const applyBlockChange = (
	blocks: ReadonlyArray<Block>,
	change: BlockChange,
	force = false,
): { readonly blocks: ReadonlyArray<Block>; readonly conflict: null } | { readonly blocks: null; readonly conflict: ChangeConflict } => {
	const index = blocks.findIndex((b) => b.id === change.block)
	const now = blocks[index]
	switch (change.kind) {
		case "added": {
			if (now !== undefined) return { blocks, conflict: null }
			const after = change.after === "" ? -1 : blocks.findIndex((b) => b.id === change.after)
			const cut = change.after === "" ? 0 : after < 0 ? blocks.length : after + 1
			return { blocks: [...blocks.slice(0, cut), change.next, ...blocks.slice(cut)], conflict: null }
		}
		case "removed":
			if (now === undefined) return { blocks, conflict: null }
			if (!force && blockSignature(now) !== blockSignature(change.before)) return { blocks: null, conflict: "edited" }
			return { blocks: blocks.filter((b) => b.id !== change.block), conflict: null }
		case "changed":
			if (now === undefined) {
				if (!force) return { blocks: null, conflict: "gone" }
				const after = blocks.findIndex((b) => b.id === change.after)
				const cut = after < 0 ? blocks.length : after + 1
				return { blocks: [...blocks.slice(0, cut), change.next, ...blocks.slice(cut)], conflict: null }
			}
			if (!force && blockSignature(now) !== blockSignature(change.before)) return { blocks: null, conflict: "edited" }
			return { blocks: blocks.map((b) => (b.id === change.block ? change.next : b)), conflict: null }
	}
}

/** Whether a change no longer fits the page as it is now. */
export const conflictOf = (blocks: ReadonlyArray<Block>, change: BlockChange): ChangeConflict | null => {
	const applied = applyBlockChange(blocks, change)
	return applied.conflict
}
