import { Story } from "effect/ui/testing"
import { describe, expect, it } from "vitest"
import { agentMayPush, type BranchRule, branchMatches, branchRuleProblem, newBranchRule, ruleFor } from "../src/domain/BranchRule.ts"
import { BranchRules } from "../src/BranchRules.ts"
import { BranchRulesEvents, BranchRulesMessage, ruleSummary } from "../src/BranchRules.core.ts"

// What it takes to change a repository's branches: the rules every host shares, and the edits a
// person makes.

const main: BranchRule = { id: "main", pattern: "main", reviews: 2, checks: true, forcePush: false, agents: "pullRequest" }
const releases: BranchRule = { id: "release", pattern: "release/*", reviews: 1, checks: true, forcePush: false, agents: "none" }
const agents: BranchRule = { id: "agents", pattern: "agent/**", reviews: 0, checks: false, forcePush: true, agents: "push" }
const rules = [releases, agents, main]

describe("branch rules", () => {
	it("matches a part with *, any parts with **, and prefers an exact name", () => {
		expect(branchMatches("release/*", "release/2.1")).toBe(true)
		expect(branchMatches("release/*", "release/2.1/hotfix")).toBe(false)
		expect(branchMatches("agent/**", "agent/sam/cache")).toBe(true)
		expect(branchMatches("v1.0", "v1x0")).toBe(false)
		expect(ruleFor([{ ...releases, pattern: "*" }, main], "main")).toBe(main)
		expect(ruleFor(rules, "feature/x")).toBeNull()
		expect(agentMayPush(rules, "main")).toBe(false)
		expect(agentMayPush(rules, "agent/fix")).toBe(true)
		expect(agentMayPush(rules, "feature/x")).toBe(true)
	})

	it("refuses a rule with no pattern, a space, a taken pattern, or reviews out of range", () => {
		expect(branchRuleProblem(newBranchRule("n"), rules)).toBe("pattern")
		expect(branchRuleProblem(newBranchRule("n", "my branch"), rules)).toBe("spaces")
		expect(branchRuleProblem(newBranchRule("n", "main"), rules)).toBe("taken")
		expect(branchRuleProblem({ ...main, reviews: 9 }, rules)).toBe("reviews")
		expect(branchRuleProblem(main, rules)).toBeNull()
	})

	it("reads a rule back in a line", () => {
		expect(ruleSummary({}, main)).toBe("Needs 2 reviews · checks pass · agents open pull requests")
		expect(ruleSummary({}, agents)).toBe("Force pushes allowed · agents push")
	})

	it("edits one rule, says what's wrong in place, and asks to keep it whole", () => {
		const s = Story.start(BranchRules, { label: "Rules", rules })
		s.send(BranchRulesMessage.ClickedEdit({ id: "main" })).send(BranchRulesMessage.PickedReviews({ reviews: 1 })).send(BranchRulesMessage.PickedAgents({ agents: "push" }))
		s.send(BranchRulesMessage.EditedPattern({ pattern: "release/*" })).send(BranchRulesMessage.ClickedSave())
		expect(s.model.problem).toBe("taken")
		expect(s.current.emitted).toEqual([])
		s.send(BranchRulesMessage.EditedPattern({ pattern: " trunk " })).send(BranchRulesMessage.ClickedSave())
			.emitted(BranchRulesEvents.RequestedSave({ rule: { ...main, pattern: "trunk", reviews: 1, agents: "push" } }))
		expect(s.model.draft).toBeNull()
	})

	it("adds a new rule with safe defaults, and removes one only after asking", () => {
		const s = Story.start(BranchRules, { label: "Rules", rules: [] })
		s.send(BranchRulesMessage.ClickedAdd()).send(BranchRulesMessage.EditedPattern({ pattern: "main" })).send(BranchRulesMessage.ClickedSave())
			.emitted(BranchRulesEvents.RequestedSave({ rule: { ...newBranchRule("new-1"), pattern: "main" } }))
		const r = Story.start(BranchRules, { label: "Rules", rules })
		r.send(BranchRulesMessage.ConfirmedRemove({ id: "main" }))
		expect(r.current.emitted).toEqual([])
		r.send(BranchRulesMessage.ClickedRemove({ id: "main" })).send(BranchRulesMessage.ClickedKeep()).send(BranchRulesMessage.ConfirmedRemove({ id: "main" }))
		expect(r.current.emitted).toEqual([])
		r.send(BranchRulesMessage.ClickedRemove({ id: "main" })).send(BranchRulesMessage.ConfirmedRemove({ id: "main" })).emitted(BranchRulesEvents.RequestedRemove({ id: "main" }))
	})

	it("changes nothing read-only", () => {
		const s = Story.start(BranchRules, { label: "Rules", rules, readOnly: "Only owners and admins change branch rules." })
		s.send(BranchRulesMessage.ClickedAdd()).send(BranchRulesMessage.ClickedEdit({ id: "main" })).send(BranchRulesMessage.ClickedRemove({ id: "main" }))
		expect(s.model.draft).toBeNull()
		expect(s.model.removing).toBeNull()
	})
})
