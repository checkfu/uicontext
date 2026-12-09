import type { Html } from "effect/ui/html"
import { blankDraft, freshStep } from "../../../../src/domain/ChatWorkflow.ts"
import { WorkflowEditor } from "../../../../src/WorkflowEditor.ts"

// a long name, every kind of step, a form with many questions, and a refusal from the app
export const WorkflowEditorWorstCase = <M>(h: Html.H<M>) =>
	WorkflowEditor(h, {
		key: "worst",
		props: {
			draft: {
				...blankDraft(), id: "w", trigger: "schedule", every: 10_080, conversation: "c",
				name: "Quarterly vendor security, procurement and compliance review reminder for every team",
				steps: [
					{ _tag: "Form", title: "Vendor review", fields: Array.from({ length: 6 }, (_, i) => ({ name: `q_${i + 1}`, label: `Question ${i + 1} about the vendor's data handling, retention and subprocessors`, kind: i % 3 === 0 ? "choice" as const : "text" as const, options: i % 3 === 0 ? ["Yes", "No", "Not sure"] : [], required: i % 2 === 0 })) },
					{ _tag: "App", app: "Issue tracker", action: "Create an issue", input: { title: "Review {{q_1}}" }, as: "issue" },
					freshStep("Ai"),
					{ _tag: "Message", to: "c", text: "Review filed as {{issue}}. ".repeat(12) },
				],
			},
			channels: [{ id: "c", label: "#procurement-security-and-compliance-reviews-for-all-regions" }],
			apps: [{ app: "Issue tracker", actions: [{ action: "Create an issue", inputs: ["title", "priority", "team", "assignee", "labels"] }] }],
			problem: "Someone changed this workflow while you were editing it. Reload to see their changes.",
		},
	})

export const example = { title: "Worst case" }
