import { UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Schema } from "effect"
import { BranchRule } from "../../../../src/domain/BranchRule.ts"
import { BranchRules } from "../../../../src/BranchRules.ts"
import { only } from "../../../../src/Emit.ts"
import type { Outcome } from "../../../../src/domain/Outcome.ts"

const Message = UiSchema.TaggedEnum({ SavedRule: { rule: BranchRule }, RemovedRule: { id: Schema.String } })

// the backend checks each rule again and enforces them on push; `outcome` carries its answer
export const RepositoryRules = (h: Html.H<typeof Message.Type>, repo: string, rules: ReadonlyArray<BranchRule>, outcome: Outcome | null) =>
	BranchRules(h, {
		props: { label: `Branch rules for ${repo}`, rules, outcome },
		onEmit: only({ RequestedSave: ({ rule }) => Message.SavedRule({ rule }), RequestedRemove: ({ id }) => Message.RemovedRule({ id }) }),
	})
