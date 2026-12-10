import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { ReleasePipeline, type Releases } from "../../../../src/ReleasePipeline.ts"
import { sx } from "../../../../src/Sx.ts"

// a name with no spaces, right-to-left words, no version or dates, one overdue and one late, a
// release with hundreds of items and a stage with none, in a column as narrow as a phone's
const styles = stylex.create({ column: { inlineSize: 320 } })

const none = { state: "none", body: "" } as const
const data: Releases = {
	pipelines: [{
		id: "tv", name: "Living-room and set-top box builds for every regional storefront",
		stages: [
			{ id: "p", name: "Planned", kind: "planned" },
			{ id: "c", name: "Certification with the platform holder", kind: "started" },
			{ id: "s", name: "Shipped", kind: "completed" },
			{ id: "x", name: "Dropped", kind: "canceled" },
		],
	}],
	releases: [
		{ id: "a", name: "StreamboxRegionalCertificationCandidateBuildNumberSeventeen", version: "17.0.0-rc.3+build.20261209", pipeline: "tv", stage: "c", startDate: "2026-11-01", targetDate: "2026-11-30", closedDay: "", issues: Array.from({ length: 412 }, (_, i) => `TV-${i}`), notes: none },
		{ id: "b", name: "إصدار الشتاء", version: "", pipeline: "tv", stage: "p", startDate: "", targetDate: "", closedDay: "", issues: [], notes: none },
		{ id: "c", name: "Autumn", version: "16.2", pipeline: "tv", stage: "s", startDate: "2026-09-01", targetDate: "2026-09-20", closedDay: "2026-10-02", issues: ["TV-1"], notes: none },
	],
}

export const ReleasePipelineWorstCase = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.column)).children(ReleasePipeline(h, { data, pipeline: "tv", today: "2026-12-09", href: (id) => `#${id}` }))

export const example = { title: "Worst case" }
