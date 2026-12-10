import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { BranchRule, branchRuleProblem, type BranchRuleProblem, newBranchRule } from "./domain/BranchRule.ts"
import { Outcome } from "./domain/Outcome.ts"
import { localeSource } from "./locale/key.ts"
import { countLabel, labels } from "./locale/labels.ts"
import { branchRulesLabels } from "./locale/en/branchRules.ts"
import { themeSource } from "./theme/key.ts"

// Branch Rules' core, on any host: a repository's rules, one open to edit at a time (or a new one),
// and Remove asked in place. A rule is saved whole: the app keeps the rules, checks them again, and
// answers through `outcome`. The browser's view is BranchRules.ts, the phone's native/BranchRules.ts.

export { BranchRule } from "./domain/BranchRule.ts"

export const BranchRulesProps = /* @__PURE__ */ Schema.Struct({
	/** what they govern, for screen readers: "Branch rules for fieldwork/web" */
	label: Schema.String,
	rules: Schema.Array(BranchRule),
	/** false shows the rules without changing them */
	editable: Schema.optional(Schema.Boolean),
	/** why they can't be changed, said where Add rule would be */
	readOnly: Schema.optional(Schema.String),
	/**
	 * the app's answer to the last request: its id is the rule's id for `RequestedSave` and
	 * `RequestedRemove`. Pending marks that rule busy; a refusal shows its reason under it.
	 */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
})
export type BranchRulesProps = typeof BranchRulesProps.Type

export const BranchRulesModel = /* @__PURE__ */ Schema.Struct({
	/** the rule being edited, as it stands in the form; a new one has an id no rule has */
	draft: Schema.NullOr(BranchRule),
	/** the problem the last Save found */
	problem: Schema.NullOr(Schema.String),
	/** the rule whose Remove is being asked */
	removing: Schema.NullOr(Schema.String),
	/** how many new rules were started, for their ids */
	made: Schema.Number,
})
export type BranchRulesModel = typeof BranchRulesModel.Type

export const BranchRulesMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedAdd: {},
	ClickedEdit: { id: Schema.String },
	EditedPattern: { pattern: Schema.String },
	PickedReviews: { reviews: Schema.Number },
	ToggledChecks: { on: Schema.Boolean },
	ToggledForcePush: { on: Schema.Boolean },
	PickedAgents: { agents: Schema.String },
	ClickedSave: {},
	ClickedCancel: {},
	ClickedRemove: { id: Schema.String },
	ClickedKeep: {},
	ConfirmedRemove: { id: Schema.String },
})

export const BranchRulesEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** keep this rule: a changed one, or a new one */
	RequestedSave: { rule: BranchRule },
	/** remove this rule, after the person confirmed */
	RequestedRemove: { id: Schema.String },
})

/** Whether the rules may be changed. */
export const editableOf = (props: BranchRulesProps) => props.editable !== false && props.readOnly === undefined

/** The rule a request with this id is about is waiting on the app. */
export const busyOf = (props: BranchRulesProps, id: string) => props.outcome?._tag === "Pending" && props.outcome.request === id

/** The app's refusal of the last request about this rule, if any. */
export const refusedOf = (props: BranchRulesProps, id: string) => (props.outcome?._tag === "Refused" && props.outcome.request === id ? props.outcome.reason : null)

/** The label key for a problem a rule has. */
export const problemKey = (problem: BranchRuleProblem) => `branchRules.${problem}Problem` as const

const { t } = labels(branchRulesLabels)

/** A rule in a line, in the reader's language: "Needs 2 reviews · checks pass · agents open pull requests". */
export const ruleSummary = (from: object, rule: BranchRule): string => {
	const parts = [
		rule.reviews > 0 ? t(from, "branchRules.needsReviews", { reviews: countLabel(from, rule.reviews, "review") }) : null,
		rule.checks ? t(from, "branchRules.sumChecks") : null,
		rule.forcePush ? t(from, "branchRules.sumForce") : null,
		t(from, rule.agents === "push" ? "branchRules.sumAgentsPush" : rule.agents === "pullRequest" ? "branchRules.sumAgentsPullRequest" : "branchRules.sumAgentsNone"),
	].filter((part) => part !== null)
	const line = parts.join(" · ")
	return line.charAt(0).toUpperCase() + line.slice(1)
}

/** The choices for what coding agents may do, as label keys. */
export const AGENT_CHOICES = [
	{ value: "push", label: "branchRules.agentsPush" },
	{ value: "pullRequest", label: "branchRules.agentsPullRequest" },
	{ value: "none", label: "branchRules.agentsNone" },
] as const

const isAgents = (value: string): value is BranchRule["agents"] => value === "push" || value === "pullRequest" || value === "none"

const BranchRulesDefinition = /* @__PURE__ */ Component.define({
	name: "BranchRules",
	props: BranchRulesProps,
	model: BranchRulesModel,
	message: BranchRulesMessage,
	events: BranchRulesEvents,
	reads: { locale: localeSource, theme: themeSource },
})

export const BranchRulesLogic = /* @__PURE__ */ BranchRulesDefinition.logic({
	init: () => ({ draft: null, problem: null, removing: null, made: 0 }),
	update: ($, message) => {
		const editable = editableOf($.props)
		const draft = $.model.draft
		const edit = (next: Partial<BranchRule>) => (draft === null || !editable ? $.model : $.evolve({ draft: { ...draft, ...next }, problem: null }))
		return BranchRulesMessage.match(message, {
			ClickedAdd: () => (!editable ? $.model : $.evolve({ draft: newBranchRule(`new-${$.model.made + 1}`), made: $.model.made + 1, problem: null, removing: null })),
			ClickedEdit: ({ id }) => {
				const rule = $.props.rules.find((r) => r.id === id)
				return rule === undefined || !editable ? $.model : $.evolve({ draft: rule, problem: null, removing: null })
			},
			EditedPattern: ({ pattern }) => edit({ pattern }),
			PickedReviews: ({ reviews }) => edit({ reviews }),
			ToggledChecks: ({ on }) => edit({ checks: on }),
			ToggledForcePush: ({ on }) => edit({ forcePush: on }),
			PickedAgents: ({ agents }) => (isAgents(agents) ? edit({ agents }) : $.model),
			ClickedSave: () => {
				if (draft === null || !editable || busyOf($.props, draft.id)) return $.model
				const rule = { ...draft, pattern: draft.pattern.trim() }
				const problem = branchRuleProblem(rule, $.props.rules)
				return problem !== null ? $.evolve({ problem }) : $.evolve({ draft: null }).emit(BranchRulesEvents.RequestedSave({ rule }))
			},
			ClickedCancel: () => $.evolve({ draft: null, problem: null }),
			ClickedRemove: ({ id }) => (!editable ? $.model : $.evolve({ removing: id, draft: null })),
			ClickedKeep: () => $.evolve({ removing: null }),
			ConfirmedRemove: ({ id }) => (!editable || $.model.removing !== id ? $.model : $.evolve({ removing: null }).emit(BranchRulesEvents.RequestedRemove({ id }))),
		})
	},
})
