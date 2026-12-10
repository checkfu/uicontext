import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { BranchRule } from "../../../../src/domain/BranchRule.ts"
import { BranchRules } from "../../../../src/BranchRules.ts"
import { only } from "../../../../src/Emit.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"

// A repository's branch rules. Edit one, add one for release branches, or remove one; the app keeps
// them and answers at once.

const styles = stylex.create({ frame: { display: "grid", gap: space.md, maxInlineSize: "36rem" } })

const Message = UiSchema.TaggedEnum({ SavedRule: { rule: BranchRule }, RemovedRule: { id: Schema.String } })

const rules: ReadonlyArray<BranchRule> = [
	{ id: "main", pattern: "main", reviews: 2, checks: true, forcePush: false, agents: "pullRequest" },
	{ id: "agents", pattern: "agent/**", reviews: 0, checks: true, forcePush: true, agents: "push" },
]

export const RepositoryRules = Html.component({
	name: "RepositoryRules",
	model: Schema.Struct({ rules: Schema.Array(BranchRule), saved: Schema.Number }),
	message: Message,
}).make({
	init: () => ({ rules, saved: 0 }),
	update: {
		SavedRule: ($, { rule }) => {
			const known = $.model.rules.some((r) => r.id === rule.id)
			const kept = known ? rule : { ...rule, id: `rule-${$.model.saved + 1}` }
			return $.evolve({ rules: known ? $.model.rules.map((r) => (r.id === rule.id ? kept : r)) : [...$.model.rules, kept], saved: $.model.saved + 1 })
		},
		RemovedRule: ($, { id }) => $.evolve({ rules: $.model.rules.filter((r) => r.id !== id) }),
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.frame)).children(
			BranchRules(h, {
				props: { label: "Branch rules for fieldwork/web", rules: model.rules },
				onEmit: only({ RequestedSave: ({ rule }) => Message.SavedRule({ rule }), RequestedRemove: ({ id }) => Message.RemovedRule({ id }) }),
			}),
		),
})

export const example = { title: "Repository rules" }
