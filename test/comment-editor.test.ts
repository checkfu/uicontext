import { Story } from "effect/ui/testing"
import { describe, expect, it } from "vitest"
import type { Block } from "../src/Blocks.ts"
import { CommentEditorEvents, CommentEditorMessage, commentBlocks, commentText } from "../src/CommentEditor.core.ts"
import { CommentEditor } from "../src/CommentEditor.ts"
import type { Actor } from "../src/domain/Actor.ts"

// The rich comment box: Markdown in and out, "@Name" as chips, the app's text taking over after a post.

const ada: Actor = { id: "ada", name: "Ada Lovelace", kind: "person" }
const scout: Actor = { id: "scout", name: "Scout", kind: "agent" }

describe("comment editor", () => {
	it("reads a comment's Markdown as blocks with mention chips, and writes it back the same", () => {
		const text = "Ask @Scout about **paging**\n\n- one\n- two"
		const blocks = commentBlocks(text, [ada, scout], "x")
		expect(blocks.map((b) => b.type)).toEqual(["paragraph", "bulleted", "bulleted"])
		expect(blocks[0]!.content.find((i) => i.mention !== undefined)?.mention).toEqual({ kind: "agent", id: "scout", label: "Scout" })
		expect(commentText(blocks)).toBe(text)
		// an empty box is one empty line, and reads back as nothing
		const empty = commentBlocks("", [], "x")
		expect(empty).toHaveLength(1)
		expect(commentText(empty)).toBe("")
	})

	it("sends the text as Markdown, posts on request, and starts again from the app's text", () => {
		const s = Story.start(CommentEditor, { id: "box", label: "Reply…", text: "", mentionables: [ada, scout] })
		const typed: ReadonlyArray<Block> = [{ id: "a", type: "bulleted", content: [{ text: "Ship it", marks: ["bold"] }] }]
		s.send(CommentEditorMessage.EditedBlocks({ blocks: typed }))
		s.emitted(CommentEditorEvents.ChangedText({ text: "- **Ship it**" }))
		s.send(CommentEditorMessage.PressedPost())
		s.emitted(CommentEditorEvents.RequestedPost())
		// the app echoes what was typed: the blocks (and their ids) stay
		s.props({ id: "box", label: "Reply…", text: "- **Ship it**", mentionables: [ada, scout] })
		expect(s.current.model.blocks).toEqual(typed)
		// the post emptied the box
		s.props({ id: "box", label: "Reply…", text: "", mentionables: [ada, scout] })
		expect(commentText(s.current.model.blocks)).toBe("")
		expect(s.current.model.blocks[0]!.id).not.toBe("a")
	})
})
