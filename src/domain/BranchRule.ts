import { Schema } from "effect"

// Branch rules: what it takes to change a repository's branches. Each rule names branches by a
// pattern ("main", "release/*") and says how many reviews a pull request needs before it merges,
// whether its checks must pass, whether a force push is allowed, and what coding agents may do there:
// push to it, open pull requests only, or leave it alone. A branch follows the first rule whose
// pattern names it exactly, else the first whose pattern matches.

export const AGENT_ACCESS = ["push", "pullRequest", "none"] as const
export type AgentAccess = (typeof AGENT_ACCESS)[number]

export const BranchRule = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** the branches it covers: a name, with `*` for any part between slashes and `**` for any number of parts */
	pattern: Schema.String,
	/** reviews a pull request needs before it merges; 0 for none */
	reviews: Schema.Number,
	/** its required checks must pass before it merges */
	checks: Schema.Boolean,
	/** a force push may rewrite it */
	forcePush: Schema.Boolean,
	/** what coding agents may do on it */
	agents: Schema.Literals(AGENT_ACCESS),
})
export type BranchRule = typeof BranchRule.Type

/** The most reviews a rule asks for. */
export const MAX_REVIEWS = 6

/** A new rule's starting point: reviewed, checked, never forced, agents through pull requests. */
export const newBranchRule = (id: string, pattern = ""): BranchRule => ({ id, pattern, reviews: 1, checks: true, forcePush: false, agents: "pullRequest" })

const escape = (s: string) => s.replaceAll(/[.+?^${}()|[\]\\]/gu, "\\$&")

/** Whether `pattern` names `branch`: `*` is any part between slashes, `**` any number of parts. */
export const branchMatches = (pattern: string, branch: string): boolean => {
	const source = pattern.split("**").map((part) => part.split("*").map(escape).join("[^/]*")).join(".*")
	return new RegExp(`^${source}$`, "u").test(branch)
}

/** The rule a branch follows: the first that names it exactly, else the first that matches; null when none does. */
export const ruleFor = (rules: ReadonlyArray<BranchRule>, branch: string): BranchRule | null =>
	rules.find((r) => r.pattern === branch) ?? rules.find((r) => branchMatches(r.pattern, branch)) ?? null

export type BranchRuleProblem = "pattern" | "spaces" | "taken" | "reviews"

/** Why a rule can't be kept beside the others, or null: no pattern, a space in it, a pattern another rule has, or reviews out of range. */
export const branchRuleProblem = (rule: BranchRule, others: ReadonlyArray<BranchRule>): BranchRuleProblem | null => {
	const pattern = rule.pattern.trim()
	if (pattern === "") return "pattern"
	if (/\s/u.test(pattern)) return "spaces"
	if (others.some((r) => r.id !== rule.id && r.pattern.trim() === pattern)) return "taken"
	if (!Number.isInteger(rule.reviews) || rule.reviews < 0 || rule.reviews > MAX_REVIEWS) return "reviews"
	return null
}

/** Whether an agent may push to `branch` itself, rather than through a pull request. */
export const agentMayPush = (rules: ReadonlyArray<BranchRule>, branch: string): boolean => (ruleFor(rules, branch)?.agents ?? "push") === "push"
