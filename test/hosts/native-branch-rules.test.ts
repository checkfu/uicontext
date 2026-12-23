import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Locator, Play } from "effect/ui/testing"
import { Effect, Schema } from "effect"
import { describe, it } from "vitest"
import { BranchRule } from "../../src/domain/BranchRule.ts"
import { BranchRules } from "../../src/native/BranchRules.ts"
import { themeSource } from "../../src/native/Theme.ts"
import { role, run } from "./native.ts"

// Branch rules on a phone: edit a rule in its row with chips and switches, add one, remove one after
// asking.

const press = { x: 0, y: 0 }

const Rules = Native.component({
	name: "Rules",
	model: Schema.Struct({ rules: Schema.Array(BranchRule) }),
	message: UiSchema.TaggedEnum({ Saved: { rule: BranchRule }, Removed: { id: Schema.String } }),
	reads: { theme: themeSource },
}).make({
	init: () => ({ rules: [{ id: "main", pattern: "main", reviews: 2, checks: true, forcePush: false, agents: "pullRequest" as const }] }),
	update: {
		Saved: ($, { rule }) => $.evolve({ rules: $.model.rules.some((r) => r.id === rule.id) ? $.model.rules.map((r) => (r.id === rule.id ? rule : r)) : [...$.model.rules, rule] }),
		Removed: ($, { id }) => $.evolve({ rules: $.model.rules.filter((r) => r.id !== id) }),
	},
	view: (h, model) => h.view.children(BranchRules(h, {
		key: "rules",
		props: { label: "Branch rules", rules: model.rules },
		onEmit: { RequestedSave: ({ rule }) => ({ _tag: "Saved" as const, rule }), RequestedRemove: ({ id }) => ({ _tag: "Removed" as const, id }) },
	})),
})

describe("branch rules on native", () => {
	it("edits a rule, adds one, and removes one after asking", () =>
		run(Effect.gen(function* () {
			const play = yield* Play.make(Rules, {})
			yield* play.expect(Locator.text("Needs 2 reviews · checks pass · agents open pull requests")).toExist()
			yield* play.fire(role("button", { name: "Edit the rule for main" }), "press", press)
			yield* play.fire(Locator.testId("branch-rule-agents-none"), "press", press)
			yield* play.fire(Locator.testId("branch-rule-save"), "press", press)
			yield* play.expect(Locator.text("Needs 2 reviews · checks pass · agents keep off")).toExist()
			yield* play.fire(Locator.testId("branch-rule-add"), "press", press)
			yield* play.fire(Locator.testId("branch-rule-pattern"), "input", { value: "release/*" })
			yield* play.fire(Locator.testId("branch-rule-save"), "press", press)
			yield* play.expect(Locator.text("release/*")).toExist()
			yield* play.fire(role("button", { name: "Remove the rule for main?" }), "press", press)
			yield* play.fire(Locator.testId("branch-rule-confirm-main"), "press", press)
			yield* play.expect(Locator.text("main", { exact: false })).toBeAbsent()
		})))
})
