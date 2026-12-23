import { describe, expect, it } from "@effect/vitest"
import { Schema } from "effect"
import { type Block, fromMarkdown, toMarkdown } from "../src/Blocks.ts"

// A document saved as Markdown and opened again says what it said. The words are made of the pieces
// Markdown gives a meaning to, since plain letters would never find a mistake.

const Piece = Schema.Literals(["a", "b c", "_", "*", "\\", "[", "]", "(", ")", "https://x.io/a_b", "www.q.io/(z)", ".", " ", "\n", "- x", "1. y", "---", "+ z", "# h", "|", "`", "~~~", "<", ">", "$", "http", "ü", "🚀"])
const Line = Schema.Struct({
	type: Schema.Literals(["paragraph", "bulleted", "numbered", "todo", "quote", "heading2"]),
	pieces: Schema.NonEmptyArray(Piece),
	deeper: Schema.Boolean,
})

/** The app doesn't keep the space around a line, or an empty line inside a block. */
const words = (text: string) => text.split("\n").map((line) => line.trim()).filter((line) => line !== "").join("\n") || "w"
const says = (blocks: ReadonlyArray<Block>) => blocks.map((block) => [block.type, block.indent ?? 0, words(block.content.map((inline) => inline.text).join(""))])

/** Blocks the editor could hold: an item at most one level under the one above it, and a heading on one line. */
const documentOf = (lines: ReadonlyArray<typeof Line.Type>): ReadonlyArray<Block> => {
	let depth = -1
	return lines.map(({ type, pieces, deeper }, index) => {
		const listed = type === "bulleted" || type === "numbered" || type === "todo"
		depth = listed ? Math.min(6, deeper ? depth + 1 : Math.max(0, depth)) : -1
		const text = words(pieces.join(""))
		return {
			id: `${index}`,
			type,
			content: [{ text: type === "heading2" ? text.replaceAll("\n", " ") : text }],
			...(depth > 0 ? { indent: depth } : {}),
			...(type === "todo" ? { checked: false } : {}),
		}
	})
}

describe("Markdown", () => {
	it.prop("reads back the document it wrote", [Schema.NonEmptyArray(Line)], ([lines]) => {
		const blocks = documentOf(lines)
		expect(says(fromMarkdown(toMarkdown(blocks)))).toEqual(says(blocks))
	}, { arbitrary: { runs: 2_000 } })
})
