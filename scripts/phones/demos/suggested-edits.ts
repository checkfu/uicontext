import { SuggestedEdits } from "../../../src/native/SuggestedEdits.ts"
import { padded } from "../demo.ts"

export default padded((h) => SuggestedEdits(h, { key: "edits", props: {
	id: "edits",
	by: { id: "scribe", name: "Scribe", kind: "agent" },
	summary: "Tightened the first steps and added the benefits deadline.",
	changes: [
		{ decision: "pending", change: { index: 0, kind: "changed", block: "a", after: "", before: { id: "a", type: "paragraph", content: [{ text: "Your laptop arrives at least 2 working days before you start." }] }, next: { id: "a", type: "paragraph", content: [{ text: "Your laptop arrives 2 working days before you start." }] } } },
		{ decision: "accepted", change: { index: 1, kind: "added", block: "b", after: "a", before: null, next: { id: "b", type: "todo", content: [{ text: "Pick your benefits by your second Friday." }] } } },
		{ decision: "pending", conflict: "edited", change: { index: 2, kind: "removed", block: "c", after: "b", before: { id: "c", type: "paragraph", content: [{ text: "Have lunch with your buddy." }] }, next: null } },
	],
} }))
