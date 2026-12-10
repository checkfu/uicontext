import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import type { BranchRule } from "../../../../src/domain/BranchRule.ts"
import { BranchRules } from "../../../../src/BranchRules.ts"
import { refused } from "../../../../src/domain/Outcome.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"

export const example = {
	title: "Worst case",
	description: "Forty rules, a very long pattern, other scripts, a rule the app refused, and a repository you can only read.",
}

const rules: ReadonlyArray<BranchRule> = [
	{ id: "main", pattern: "main", reviews: 6, checks: true, forcePush: false, agents: "none" },
	{ id: "long", pattern: "release/2026-q4-enterprise-billing-migration/hotfix/**/aleksandra.wisniewska-kowalczyk-*", reviews: 2, checks: true, forcePush: false, agents: "pullRequest" },
	{ id: "intl", pattern: "功能/日本語-ブランチ/*", reviews: 1, checks: false, forcePush: true, agents: "push" },
	...Array.from({ length: 37 }, (_, i): BranchRule => ({ id: `team-${i}`, pattern: `team-${i + 1}/**`, reviews: i % 3, checks: i % 2 === 0, forcePush: i % 5 === 0, agents: i % 2 === 0 ? "pullRequest" : "push" })),
]

const styles = stylex.create({ frame: { display: "grid", gap: space.xl, inlineSize: "min(100%, 40rem)" } })

export const BranchRulesWorstCase = Html.component({ name: "BranchRulesWorstCase", model: Schema.Struct({}), message: Schema.Never }).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) => h.div.attrs(sx(styles.frame)).children(
		BranchRules(h, {
			key: "many",
			props: { label: "Branch rules for fieldwork/web", rules, outcome: refused("long", "A rule for main already asks for more reviews than this one allows.") },
		}),
		BranchRules(h, {
			key: "read-only",
			props: { label: "Branch rules for fieldwork/api", rules: rules.slice(0, 3), editable: false, readOnly: "Only an admin of fieldwork/api changes its rules." },
		}),
	),
})
