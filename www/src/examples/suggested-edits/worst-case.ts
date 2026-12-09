import type { Html } from "effect/ui/html"
import { paragraph } from "../../../../src/Blocks.ts"
import { SuggestedEdits } from "../../../../src/SuggestedEdits.ts"

const long = "Verylongwordwithoutanyspacesthatagentssometimeswritewhentheypasteaurlorahash ".repeat(3).trim()
const line = (id: string, text: string) => paragraph(id, text)

// a long summary, unbroken words, every kind of change, a conflict and a gone block, some decided
export const WorstCaseEdits = (h: Html.H<never>) =>
	SuggestedEdits(h, {
		props: {
			id: "worst",
			by: { id: "a", name: "Quarterly planning assistant for the operations team", kind: "agent" },
			summary: `Rewrote the whole section so it reads in one voice. ${long}`,
			changes: [
				{ decision: "pending", change: { index: 0, kind: "changed", block: "a", after: "", before: line("a", `Old: ${long}`), next: line("a", `New: ${long}`) } },
				{ decision: "pending", conflict: "edited", change: { index: 1, kind: "removed", block: "b", after: "a", before: line("b", "A line someone else has edited since."), next: null } },
				{ decision: "pending", conflict: "gone", change: { index: 2, kind: "changed", block: "c", after: "b", before: line("c", "Gone."), next: line("c", "Still gone.") } },
				{ decision: "accepted", change: { index: 3, kind: "added", block: "d", after: "c", before: null, next: line("d", "Added and accepted.") } },
				{ decision: "rejected", change: { index: 4, kind: "added", block: "e", after: "d", before: null, next: { id: "e", type: "divider", content: [] } } },
			],
		},
	})

export const example = { title: "Worst case", description: "Long words, a conflict, a gone block, and changes already decided." }
