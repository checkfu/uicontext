import { Schema } from "effect"

// Auto Review: each action a bot wants to take (a command, a connected app, its computer) is checked
// before it runs. Custom rules are plain sentences, "Ask first" or "Allow automatically". Ask first
// always stops a matching action and wins when both match; an Allow rule lets a matching action run
// with no card. The person's switch is their own, unless an admin requires it for the team; the team's
// rules apply to everyone and only an admin changes them.

export const RuleEffect = /* @__PURE__ */ Schema.Literals(["ask_first", "allow_automatically"])
export type RuleEffect = typeof RuleEffect.Type

/** Whose rules: the person's own, or the team's. */
export const RuleBook = /* @__PURE__ */ Schema.Literals(["mine", "team"])
export type RuleBook = typeof RuleBook.Type

export const ReviewRule = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	effect: RuleEffect,
	/** what the bot wants to do, in the person's words */
	text: Schema.String,
	/** the tool the rule names, when it was saved from a card; it matches that tool exactly */
	tool: Schema.optional(Schema.String),
	/** the team's rule, for someone who isn't an admin */
	locked: Schema.Boolean,
})
export type ReviewRule = typeof ReviewRule.Type

export const AutoReview = /* @__PURE__ */ Schema.Struct({
	on: Schema.Boolean,
	/** an admin requires it: everyone's stays on */
	required: Schema.Boolean,
	/** this person is an admin: they require it and change the team's rules */
	admin: Schema.Boolean,
	mine: Schema.Array(ReviewRule),
	team: Schema.Array(ReviewRule),
})
export type AutoReview = typeof AutoReview.Type

export const MAX_RULES = 20
export const MAX_RULE_LENGTH = 1000

export const effectWords: Record<RuleEffect, string> = { ask_first: "Ask first", allow_automatically: "Allow automatically" }

const words = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}\s.]/gu, " ").split(/\s+/u).filter((w) => w.length > 2)

/** Whether a rule covers an action: the tool it names, or most of its words in the action's title. */
export const covers = (rule: Pick<ReviewRule, "text" | "tool">, action: { readonly title: string; readonly tool?: string | undefined }): boolean => {
	if (rule.tool !== undefined) return rule.tool === action.tool
	const want = words(rule.text)
	const have = new Set([...words(action.title), ...(action.tool === undefined ? [] : words(action.tool.replace(/\./gu, " ")))])
	return want.length > 0 && want.filter((w) => have.has(w)).length / want.length >= 0.6
}

/** What review does with an action: ask (a card), or let it run on an Allow rule. Off, every card asks. */
export const reviewOf = (review: Pick<AutoReview, "on" | "mine" | "team">, action: { readonly title: string; readonly tool?: string | undefined }): { readonly _tag: "Ask"; readonly rule?: ReviewRule } | { readonly _tag: "Allow"; readonly rule: ReviewRule } => {
	if (!review.on) return { _tag: "Ask" }
	const all = [...review.team, ...review.mine]
	const ask = all.find((r) => r.effect === "ask_first" && covers(r, action))
	if (ask !== undefined) return { _tag: "Ask", rule: ask }
	const allow = all.find((r) => r.effect === "allow_automatically" && covers(r, action))
	return allow === undefined ? { _tag: "Ask" } : { _tag: "Allow", rule: allow }
}

/** Why a new rule can't be kept, or null. */
export const ruleProblem = (review: AutoReview, book: RuleBook, effect: RuleEffect, text: string): string | null => {
	const said = text.trim()
	if (book === "team" && !review.admin) return "Only an admin changes the team's rules."
	if (said === "") return "Say what the bot wants to do."
	if (said.length > MAX_RULE_LENGTH) return "A rule is at most 1,000 characters."
	if ((book === "team" ? review.team : review.mine).filter((r) => r.effect === effect).length >= MAX_RULES) return `That's ${MAX_RULES} rules of this kind. Remove one first.`
	return null
}

/**
 * Keeps an Allow rule saved from a card ("Always allow next time"). At twenty Allow rules the oldest
 * gives way, so the button always works.
 */
export const withAllowFromCard = (mine: ReadonlyArray<ReviewRule>, rule: ReviewRule): ReadonlyArray<ReviewRule> => {
	const allows = mine.filter((r) => r.effect === "allow_automatically")
	const oldest = allows.length >= MAX_RULES ? allows[0]?.id : undefined
	return [...mine.filter((r) => r.id !== oldest), rule]
}

/** The id of a card's main choice: the one approving picks. */
export const primaryOf = (choices: ReadonlyArray<{ readonly id: string; readonly primary?: boolean | undefined }>) => choices.find((c) => c.primary === true)?.id

/** The choice that keeps an approved card's action as an Allow rule: "Always allow next time". */
export const SAVE_RULE = "save-rule"

/** The switches at the top of Auto Review, for the kit's setting list on either host. */
export const reviewSwitches = (review: AutoReview) => [
	{
		id: "on", label: "Auto Review", on: review.on,
		description: review.on ? "Each action is checked before it runs. Anything that sends, buys, posts or deletes asks you first." : "Bots run actions unchecked, except those that always ask. Your rules are kept, but not used.",
		...(review.required ? { readOnly: "Required by your admin. You can't turn this off." } : {}),
	},
	...(review.admin ? [{ id: "required", label: "Require for the team", on: review.required, description: "Everyone's Auto Review stays on, and the team's rules apply to every bot and every person." }] : []),
]

/** What the line under a rule says: whose it is, and whether this person can change it. */
export const ruleOwner = (rule: ReviewRule, book: RuleBook) =>
	book === "mine" ? null : rule.locked ? "The team's rule. Only an admin changes it." : "The team's rule. It applies to everyone."
