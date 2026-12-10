import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { PullRequestOverview } from "../../../../src/PullRequestOverview.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"
import { germanLabel, longTitle } from "../_shared/worst-data.ts"

export const example = {
	title: "Worst case",
	description: "A long title, branch and issue, twelve reviewers, 40 checks with one failing and conflicts; then a merged one with nobody asked and no checks.",
}

const Message = UiSchema.TaggedEnum({ Did: {} })
const styles = stylex.create({ rows: { display: "grid", gap: space.xxl, minWidth: 0 } })

export const Worst = Html.component({ name: "PullRequestOverviewWorst", model: Schema.Struct({}), message: Message }).make({
	init: () => ({}),
	update: { Did: ($) => $.model },
	view: (h) => h.div.attrs(sx(styles.rows)).children(
		PullRequestOverview(h, {
			key: "busy",
			pullRequest: {
				title: longTitle, number: 1_204_331, author: germanLabel, head: `${germanLabel}/${germanLabel}-${germanLabel}`, base: "release/2026-12", state: "open",
				additions: 48_210, deletions: 12_004,
				issue: { key: "FW-100431", title: longTitle, state: "done" },
				reviewers: [
					...Array.from({ length: 10 }, (_, i) => ({ name: `${germanLabel} ${i + 1}`, state: (["requested", "approved", "changes", "commented"] as const)[i % 4] ?? "requested" })),
					{ name: "Review agent", kind: "agent" as const, state: "changes" as const },
					{ name: "Security agent", kind: "agent" as const, state: "requested" as const },
				],
				checks: Array.from({ length: 40 }, (_, i) => ({ name: `check ${i}`, status: i === 7 ? "failed" as const : i > 30 ? "pending" as const : "passed" as const })),
				sync: { state: "conflicts", files: 14 },
			},
			onUnlinkIssue: Message.Did(),
		}),
		PullRequestOverview(h, {
			key: "quiet",
			pullRequest: { title: "Fix a typo", number: 1, author: "Sam", head: "sam/typo", base: "main", state: "merged", issue: null, reviewers: [], checks: [] },
		}),
	),
})
