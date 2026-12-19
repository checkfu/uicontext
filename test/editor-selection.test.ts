import { Effect } from "effect"
import { Story } from "effect/ui/testing"
import { describe, expect, it } from "vitest"
import { type Block, endingInWords, fromMarkdown } from "../src/Blocks.ts"
import { Editor, EditorEvents, EditorMessage, type EditorProps, SeedBlockIds } from "../src/Editor.ts"

// What follows a triple-click on a line. The browser picks from the line's start to the start of
// the line after; the Mount ends that in the line's own words (`endingInWords`) and reports it. The
// toolbar opens for what was reported, and a mark from it changes that line alone.

let n = 0
const doc = fromMarkdown("First line of words\n\nSecond line of words", () => `b${++n}`)
const props: EditorProps = { id: "page", label: "Page content", blocks: doc }
const story = <A>(f: (s: Story.Steps<typeof Editor>) => A) =>
	Effect.runPromise(
		Effect.scoped(Effect.map(Story.make(Editor, props), (s) => f(s.resolve(SeedBlockIds, EditorMessage.CompletedSeedBlockIds({ seed: "t" }))))),
	)

describe("a line picked with a triple-click", () => {
	it("brings the toolbar back after Escape hid it, and marks the line's words alone", () =>
		story((s) => {
			const [first, second] = doc as [Block, Block]
			s.send(EditorMessage.PressedShortcut({ shortcut: "escape" }))
			expect(s.model.toolbar).toBe("hidden")
			s.send(
				EditorMessage.MovedSelection({
					selection: endingInWords(doc, { anchor: { block: first.id, offset: 0 }, focus: { block: second.id, offset: 0 } }),
				}),
			)
			expect(s.model.toolbar).toBe("auto")
			s.send(EditorMessage.ClickedMark({ mark: "bold" })).emitted(
				EditorEvents.RequestedChange({ id: "page", blocks: [{ ...first, content: [{ text: "First line of words", marks: ["bold"] }] }, second] }),
			)
			// the selection stays where the Mount put it, for the toolbar to act on again
			expect(s.model.select?.range).toEqual({ anchor: { block: first.id, offset: 0 }, focus: { block: first.id, offset: 19 } })
		}))
})
