import type { Html } from "effect/ui/html"
import { AiDraft } from "../../../../src/AiDraft.ts"

const long = Array.from({ length: 40 }, (_, i) => `${i + 1}. Migrate the billing reconciliation job off the nightly cron and onto the event stream, with a backfill for every account created before the cutover.`).join("\n")

// a long ask and source, a long draft, many places with long names, and a refusal from the app
export const AiDraftWorstCase = <M>(h: Html.H<M>) =>
	AiDraft(h, {
		key: "worst",
		props: {
			id: "worst",
			title: "Summarize the risks, scope changes and everything that looks stuck across the quarter",
			source: "From Payments platform reliability and compliance, Q3 2027 (cycle 41, 128 issues)",
			status: "draft",
			text: long,
			destinations: [
				{ id: "document", label: "Save as a document in Payments platform reliability" },
				{ id: "update", label: "Post as an update on the project and notify every subscriber" },
			],
			choice: { label: "Health", options: [{ id: "onTrack", label: "On track" }, { id: "atRisk", label: "At risk" }, { id: "offTrack", label: "Off track" }], with: ["update"] },
			problem: "You can’t post updates on this project. Ask its lead to add you.",
			max: 20000,
			rating: "down",
		},
	})

export const example = { title: "Worst case" }
