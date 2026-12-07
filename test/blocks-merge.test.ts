import { describe, expect, it } from "vitest"
import { type Block, blockPrint, mergeBlocks, mergeValue, othersIn, plainText } from "../src/Blocks.ts"

// Co-editing: what someone else saved, merged into what the person is writing, block by block.

const p = (id: string, text: string, extra: Partial<Block> = {}): Block => ({ id, type: "paragraph", content: text === "" ? [] : [{ text }], ...extra })
const texts = (blocks: ReadonlyArray<Block>) => blocks.map((b) => `${b.id}:${plainText(b.content)}`)

const base = [p("a", "Plan the launch"), p("b", "Write the docs"), p("c", "Ship it")]

describe("mergeBlocks", () => {
	it("takes the only side that changed", () => {
		const mine = [p("a", "Plan the launch today"), ...base.slice(1)]
		expect(mergeBlocks(base, mine, base)).toBe(mine)
		expect(mergeBlocks(base, base, mine)).toBe(mine)
	})

	it("keeps each side's change to different blocks, and each side's new blocks where they were added", () => {
		const mine = [p("a", "Plan the launch today"), p("m", "Mine"), base[1]!, base[2]!]
		const theirs = [base[0]!, base[1]!, p("c", "Ship it Friday"), p("t", "Theirs")]
		expect(texts(mergeBlocks(base, mine, theirs))).toEqual(["a:Plan the launch today", "m:Mine", "b:Write the docs", "c:Ship it Friday", "t:Theirs"])
	})

	it("keeps both people's typing in one block when they touched different words", () => {
		const mine = [p("a", "Plan the big launch"), base[1]!, base[2]!]
		const theirs = [p("a", "Plan the launch on Monday"), base[1]!, base[2]!]
		expect(texts(mergeBlocks(base, mine, theirs))[0]).toBe("a:Plan the big launch on Monday")
	})

	it("keeps mine when both changed the same words, or one restyled them", () => {
		const mine = [p("a", "Plan the rollout"), base[1]!, base[2]!]
		const theirs = [p("a", "Plan the release"), base[1]!, base[2]!]
		expect(texts(mergeBlocks(base, mine, theirs))[0]).toBe("a:Plan the rollout")
		const bold = [{ ...base[0]!, content: [{ text: "Plan ", marks: [] }, { text: "the launch", marks: ["bold" as const] }] }, base[1]!, base[2]!]
		expect(mergeBlocks(base, [p("a", "Plan the launch now"), base[1]!, base[2]!], bold)[0]!.content).toEqual([{ text: "Plan the launch now" }])
	})

	it("merges a block's other parts one by one", () => {
		const todo = [{ ...p("a", "Call Ana"), type: "todo" as const, checked: false }]
		const mine = [{ ...todo[0]!, checked: true }]
		const theirs = [{ ...todo[0]!, color: "red" as const }]
		expect(mergeBlocks(todo, mine, theirs)[0]).toMatchObject({ checked: true, color: "red" })
	})

	it("drops a block one side deleted, unless the other changed it", () => {
		const mine = [base[0]!, base[2]!]
		expect(texts(mergeBlocks(base, mine, [base[0]!, base[1]!, p("c", "Ship it now")]))).toEqual(["a:Plan the launch", "c:Ship it now"])
		expect(texts(mergeBlocks(base, mine, [base[0]!, p("b", "Write the docs first"), base[2]!]))).toEqual(["a:Plan the launch", "b:Write the docs first", "c:Ship it"])
	})

	it("follows the side that moved blocks", () => {
		const moved = [base[2]!, base[0]!, base[1]!]
		const edited = [base[0]!, p("b", "Write the docs well"), base[2]!]
		expect(texts(mergeBlocks(base, edited, moved))).toEqual(["c:Ship it", "a:Plan the launch", "b:Write the docs well"])
	})
})

describe("othersIn", () => {
	it("takes this client's own saves back out, so a line typed, saved and removed stays removed", () => {
		const typed = p("n", "Draft line")
		const sent = new Set([blockPrint(typed)])
		const saved = [...base, typed]
		// the person removed it since saving: it isn't someone else's new line
		expect(othersIn(saved, base, base, sent)).toEqual(base)
		expect(mergeBlocks(base, base, othersIn(saved, base, base, sent))).toEqual(base)
	})

	it("reads one value either side may have changed", () => {
		expect(mergeValue("a", "a", "b")).toBe("b")
		expect(mergeValue("a", "c", "b")).toBe("c")
	})
})
