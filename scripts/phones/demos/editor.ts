import { Locator } from "effect/ui/testing"
import { Editor } from "../../../src/native/Editor.ts"
import type { Block } from "../../../src/Blocks.ts"
import { scene } from "../demo.ts"

const maya = { kind: "person", id: "maya", label: "Maya Chen" }

const page: ReadonlyArray<Block> = [
	{ id: "h", type: "heading1", content: [{ text: "Launch plan" }] },
	{ id: "p", type: "paragraph", content: [{ text: "We ship the beta on " }, { text: "Thursday", marks: ["bold"] }, { text: ". " }, { text: "Maya Chen", mention: maya }, { text: " owns the checklist." }] },
	{ id: "t1", type: "todo", checked: true, content: [{ text: "Freeze the release branch" }] },
	{ id: "t2", type: "todo", content: [{ text: "Write the changelog" }] },
	{ id: "t3", type: "todo", content: [{ text: "Email the waitlist" }] },
	{ id: "h2", type: "heading2", content: [{ text: "Risks" }] },
	{ id: "b1", type: "bulleted", content: [{ text: "Sync can lag on " }, { text: "slow networks", marks: ["italic"] }] },
	{ id: "b2", type: "bulleted", content: [{ text: "Import misses nested pages" }] },
	{ id: "q", type: "quote", content: [{ text: "Ship small, ship often." }] },
]

export default scene(
	(h) => Editor(h, { props: { id: "launch", label: "Launch plan", blocks: page, mentions: true, mentionOptions: [maya] } }),
	(play) => play.fire(Locator.testId("text-t2"), "press", { x: 0, y: 0 }),
)
