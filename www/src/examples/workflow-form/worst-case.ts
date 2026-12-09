import type { Html } from "effect/ui/html"
import { WorkflowForm } from "../../../../src/WorkflowForm.ts"

// a long workflow name and label, many options, and a refusal from the app
export const WorkflowFormWorstCase = <M>(h: Html.H<M>) =>
	WorkflowForm(h, {
		key: "worst",
		props: {
			title: "Quarterly vendor security and compliance review intake",
			workflow: "Procurement, legal and security review for every new vendor contract over the threshold",
			fields: [
				{ name: "vendor", label: "Vendor's full legal name as it appears on the signed master services agreement", kind: "text", options: [], required: true },
				{ name: "tier", label: "Data tier", kind: "choice", options: Array.from({ length: 12 }, (_, i) => `Tier ${i + 1}: ${"restricted ".repeat(i % 3 + 1).trim()}`), required: true },
				{ name: "notes", label: "Notes", kind: "long", options: [], required: false },
			],
			problem: "This run was canceled by its owner while you were filling it out.",
		},
	})

export const example = { title: "Worst case" }
