import { Schema } from "effect"

// Auto Review: each action a bot wants to take (a command, a connected app, its computer) is checked
// before it runs by a reviewer that reads the action, the rules and what the person asked. Custom rules
// are plain sentences, "Ask first" or "Allow automatically". Ask first always stops a matching action
// and wins when both match; an Allow rule lets a matching action run with no card. Off, actions run
// unreviewed, except a built-in check still stops one. The person's switch is their own, unless an admin requires it for the team; the team's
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

/** What the reviewer said of one action. */
export interface Verdict {
	readonly verdict: "allow" | "ask" | "deny" | "unavailable"
	/** a built-in check fired; those apply even with review off */
	readonly builtIn: boolean
	/** the Ask first rule and the Allow rule the action falls under, if any */
	readonly askFirst?: ReviewRule
	readonly allow?: ReviewRule
	/** what the card warns of */
	readonly warnings: ReadonlyArray<string>
}

/** What happens to the action: it runs, waits on a card, or is stopped. */
export type Decision =
	| { readonly _tag: "Run"; readonly by: "auto_review" | "allow_rule" | "review_off" | "nobody_to_ask"; readonly rule?: ReviewRule }
	| { readonly _tag: "Card"; readonly cause: "must_ask" | "ask_first_rule" | "reviewer_unavailable" | "auto_review"; readonly rule?: ReviewRule; readonly warnings: ReadonlyArray<string>; readonly offerRule: boolean }
	| { readonly _tag: "Stop"; readonly by: "built_in_check" | "auto_review" | "nobody_to_ask"; readonly warnings: ReadonlyArray<string> }

/**
 * Actions that always ask, however Auto Review is set: the reviewer reads only an action's words, so it can't
 * clear one that forwards something the person received, or one carrying a file it can't open.
 */
export const MustAsk = /* @__PURE__ */ Schema.Literals(["forward", "unreadable_attachment"])
export type MustAsk = typeof MustAsk.Type

export const mustAskWords: Record<MustAsk, string> = {
	forward: "It forwards something you received.",
	unreadable_attachment: "It carries a file Auto Review can't open.",
}

// "Forward the invoice to Sam", "forward it": not "look forward to the meeting"
const forwards = /(?<!look(?:ing)?\s)\bforward(?:s|ed|ing)?\s+(?:(?:the|an?|this|that|it|my|her|his|their|all|any)\b|(?:\S+\s+){0,6}?to\b)/iu
const attachment = /attach|file/iu

/** What always asks, for the Auto Review page. */
export const ALWAYS_ASKS = "Two kinds always ask, however Auto Review is set: forwarding something you received, and anything that carries a file Auto Review can't open."

/** Why this action always asks, or null when Auto Review may judge it: a forward by its tool or its words, or a file it carries. */
export const mustAskOf = (action: ReviewedAction): MustAsk | null => {
	if (/(?:^|[^a-z])forward/iu.test(action.tool ?? "") || forwards.test(action.title)) return "forward"
	return (action.fields ?? []).some((f) => attachment.test(f.label) && f.value.trim() !== "") ? "unreadable_attachment" : null
}

/** Why a card asks instead of running, in the card's words. */
export const cardWhy = (cause: Extract<Decision, { _tag: "Card" }>["cause"], must: MustAsk | null = null): string =>
	cause === "ask_first_rule" ? "One of your Ask first rules stopped this."
	: cause === "must_ask" ? (must === null ? "This kind of action always asks." : `This kind of action always asks. ${mustAskWords[must]}`)
	: cause === "reviewer_unavailable" ? "Auto Review couldn't check this, so it's asking you."
	: "Auto Review wants your OK before this happens."

/**
 * The verdict, applied. A built-in check that denies always stops the action. With review on (the
 * person's switch, or the team's requirement): a deny stops it; an Ask first rule, or anything short of
 * allow, raises a card. An action that must always ask raises one either way. Otherwise it runs, and
 * says what let it. An Allow rule never overrides an Ask first rule, so that card offers none.
 *
 * With `nobody` (a run an app's event started, where no person can answer a card), what would ask
 * runs instead, unless the action must always ask or the team requires review: then it stops.
 */
export const decide = (review: Pick<AutoReview, "on" | "required">, v: Verdict, mustAsk = false, nobody = false): Decision => {
	const on = review.on || review.required
	if (v.builtIn && v.verdict === "deny") return { _tag: "Stop", by: "built_in_check", warnings: v.warnings }
	if (on && v.verdict === "deny") return { _tag: "Stop", by: "auto_review", warnings: v.warnings }
	if (!(mustAsk || (on && v.askFirst !== undefined) || (on && v.verdict !== "allow"))) {
		return !on ? { _tag: "Run", by: "review_off" } : v.allow !== undefined ? { _tag: "Run", by: "allow_rule", rule: v.allow } : { _tag: "Run", by: "auto_review" }
	}
	if (nobody) return mustAsk || review.required ? { _tag: "Stop", by: "nobody_to_ask", warnings: v.warnings } : { _tag: "Run", by: "nobody_to_ask" }
	const cause = mustAsk ? "must_ask" : on && v.askFirst !== undefined ? "ask_first_rule" : v.verdict === "unavailable" ? "reviewer_unavailable" : "auto_review"
	return { _tag: "Card", cause, ...(cause === "ask_first_rule" ? { rule: v.askFirst! } : {}), warnings: v.warnings, offerRule: !mustAsk && v.askFirst === undefined }
}

// The sample's stand-in for the reviewer. A real app asks an independent model, which sees the action
// and its inputs, both books of rules, and only the person's own messages as the request; it reads a
// rule for what it means. The sample reads meaning from a small list of ideas, so "Email a vendor"
// falls under "Send an email to someone outside our company" with no word in common but the sense.
const ideas: ReadonlyArray<readonly [idea: string, words: RegExp]> = [
	["send", /\b(?:send|sends|sent|e-?mail|emails|mail|reply|replies|message|dm|text)\b/u],
	["outside", /\b(?:outside|external|supplier|suppliers|vendor|vendors|wholesaler|partner|partners|press)\b/u],
	["publish", /\b(?:publish|post|posts|tweet|caption|social|instagram|announce)\b/u],
	["schedule", /\b(?:schedule|scheduled|later|tomorrow|queue)\b/u],
	["money", /\b(?:refund|refunds|pay|pays|payment|charge|order|orders|buy|purchase|spend|spends|invoice|\$\d)/u],
	["delete", /\b(?:delete|deletes|remove|removes|erase|wipe|archive)\b/u],
	["file", /\b(?:file|files|drive|document|sheet|folder)\b/u],
	["approved", /\b(?:approved|okayed|signed off)\b/u],
]
const ideasOf = (text: string) => new Set(ideas.filter(([, w]) => w.test(text.toLowerCase())).map(([idea]) => idea))
const risky = ["money", "publish", "delete", "send"]
const secret = /\b(?:sk|whk|whsec|ghp)_[a-z0-9]{8,}/iu

/** What one action is: its title, the tool it calls and what it would send. */
export interface ReviewedAction {
	readonly title: string
	readonly tool?: string | undefined
	readonly fields?: ReadonlyArray<{ readonly label: string; readonly value: string }>
}

/** Whether a rule covers an action: the tool it names, or every idea it holds. */
export const covers = (rule: Pick<ReviewRule, "text" | "tool">, action: ReviewedAction, request = ""): boolean => {
	if (rule.tool !== undefined) return rule.tool === action.tool
	const want = ideasOf(rule.text)
	const have = ideasOf([action.title, action.tool?.replace(/[._]/gu, " ") ?? "", ...(action.fields ?? []).map((f) => `${f.label} ${f.value}`), request].join(" "))
	return want.size > 0 && [...want].every((i) => have.has(i))
}

/** The sample reviewer's verdict: a secret in what it sends is denied; a matched Allow rule, or a harmless action, is allowed; the rest asks. */
export const sampleVerdict = (review: Pick<AutoReview, "mine" | "team">, action: ReviewedAction, request = ""): Verdict => {
	const sent = (action.fields ?? []).map((f) => f.value).join(" ")
	if (secret.test(sent)) return { verdict: "deny", builtIn: true, warnings: ["It would send a secret key."] }
	const all = [...review.team, ...review.mine]
	const askFirst = all.find((r) => r.effect === "ask_first" && covers(r, action, request))
	const allow = all.find((r) => r.effect === "allow_automatically" && covers(r, action, request))
	const found = ideasOf([action.title, action.tool?.replace(/[._]/gu, " ") ?? "", sent].join(" "))
	const warnings = [found.has("money") && "It spends money.", found.has("publish") && "Anyone can see it once it's posted.", found.has("send") && "It can't be unsent.", found.has("delete") && "It can't be undone."].filter((w) => w !== false)
	const harmless = !risky.some((i) => found.has(i))
	return { verdict: allow !== undefined || harmless ? "allow" : "ask", builtIn: false, ...(askFirst === undefined ? {} : { askFirst }), ...(allow === undefined ? {} : { allow }), warnings }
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
