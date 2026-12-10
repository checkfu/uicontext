import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { Outcome, pendingOf } from "./domain/Outcome.ts"
import { allows, Can } from "./domain/Permission.ts"
import { localeSource } from "./locale/key.ts"

// Usage's core, with no view: the numbers (used against a limit, in a unit or money), where they stand,
// and the limit editor's logic, for any host. The browser draws it in ./Usage.ts, a phone in
// ./native/Usage.ts.

export type UsageLevel = "unlimited" | "under" | "near" | "at" | "over"

export const UsageNumbers = /* @__PURE__ */ Schema.Struct({
	used: Schema.Number,
	/** null: no limit */
	limit: Schema.NullOr(Schema.Number),
	/** plural noun: "tasks", "credits", "USD" */
	unit: Schema.String,
	/** "this month", "this week", "this session" */
	period: Schema.optional(Schema.String),
	/** reserved by work in flight, not yet settled: "120 on hold" */
	held: Schema.optional(Schema.Number),
	/** the fraction of the limit that counts as near it; 0.8 by default */
	warnAt: Schema.optional(Schema.Number),
	/** money, as an ISO code ("USD"): amounts read "$12.40 of $20.00" and the unit is left out */
	currency: Schema.optional(Schema.String),
})
export type UsageNumbers = typeof UsageNumbers.Type

export const usageLevel = (usage: {
	readonly used: number
	readonly limit: number | null
	readonly warnAt?: number | undefined
}): UsageLevel => {
	if (usage.limit === null) {
		return "unlimited"
	}
	if (usage.used > usage.limit) {
		return "over"
	}
	if (usage.used >= usage.limit) {
		return "at"
	}
	return usage.used >= usage.limit * (usage.warnAt ?? 0.8) ? "near" : "under"
}


const number = (n: number) => new Intl.NumberFormat().format(n)

/** An amount in the meter's terms: "1,240", or "$12.40" for money. */
export const amount = (usage: { readonly currency?: string | undefined }, n: number) =>
	usage.currency === undefined ? number(n) : new Intl.NumberFormat(undefined, { style: "currency", currency: usage.currency }).format(n)

/** The unit after an amount: none for money, whose symbol already says it. */
export const unitOf = (usage: { readonly unit: string; readonly currency?: string | undefined }) => (usage.currency === undefined ? ` ${usage.unit}` : "")

/** A sentence with an amount and its unit, without the gap an empty unit leaves. */
export const tidy = (text: string) => text.replace(/ {2,}/gu, " ")

/** "1,240 of 2,000 tasks this month", "$12.40 of $20.00 this month", or "1,240 tasks this month · no limit". */
export const usageText = (usage: UsageNumbers): string => {
	const period = usage.period === undefined ? "" : ` ${usage.period}`
	return usage.limit === null
		? `${amount(usage, usage.used)}${unitOf(usage)}${period} · no limit`
		: `${amount(usage, usage.used)} of ${amount(usage, usage.limit)}${unitOf(usage)}${period}`
}


/** What a level says beside the meter, if anything. */
export const statusText: Record<UsageLevel, string | null> = {
	unlimited: null,
	under: null,
	near: "Near the limit",
	at: "At the limit",
	over: "Over the limit",
}

export const UsageLimitProps = /* @__PURE__ */ Schema.Struct({
	/** this editor's id for agents, unique on the page: "spend-limit-workspace" */
	agentId: Schema.optional(Schema.String),
	/** what is counted: "Tasks", "Monthly spend" */
	label: Schema.String,
	/** whose usage, when there are several: "#design", "Workspace" */
	scope: Schema.optional(Schema.String),
	/** how much is used so far */
	used: Schema.Number,
	/** the limit; null for no limit */
	limit: Schema.NullOr(Schema.Number),
	/** plural noun: "tasks", "credits", "USD" */
	unit: Schema.String,
	/** "this month", "this week", "this session" */
	period: Schema.optional(Schema.String),
	/** reserved by work in flight, not yet settled: "120 on hold" */
	held: Schema.optional(Schema.Number),
	/** the fraction of the limit that counts as near it; 0.8 by default */
	warnAt: Schema.optional(Schema.Number),
	/** money, as an ISO code ("USD"): amounts read "$12.40 of $20.00" and the unit is left out */
	currency: Schema.optional(Schema.String),
	/** when it resets, formatted by the app: "Resets Dec 1" */
	resets: Schema.optional(Schema.String),
	/** what happens at the limit: "New runs pause until the 1st. Running work finishes." */
	atLimit: Schema.optional(Schema.String),
	/** what this person may do: "edit" sets the limit, "clear" removes it (no limit) */
	can: Can(["edit", "clear"]),
	/** bounds for a new limit, also given to the native input */
	min: Schema.optional(Schema.Number),
	/** the largest limit allowed */
	max: Schema.optional(Schema.Number),
	/** the step a new limit moves in */
	step: Schema.optional(Schema.Number),
	/** said under the editor: "Changing a limit applies to the next run." */
	note: Schema.optional(Schema.String),
	/**
	 * the app's answer to the last change: "limit" for `RequestedLimit`, "clear" for
	 * `RequestedClearLimit`. Pending shows "Saving…"; a refusal shows its reason.
	 */
	outcome: Schema.optional(Outcome),
	/** for people who can't edit: "Request more", and whether a request is already waiting */
	request: Schema.optional(Schema.Struct({ label: Schema.String, sent: Schema.optional(Schema.Boolean) })),
})
export type UsageLimitProps = typeof UsageLimitProps.Type

export const canEdit = (props: UsageLimitProps) => allows(props.can, "edit")
export const canClear = (props: UsageLimitProps) => canEdit(props) && allows(props.can, "clear")
export const isPending = (props: UsageLimitProps) => pendingOf(props.outcome) !== null

export const UsageLimitModel = /* @__PURE__ */ Schema.Struct({
	editing: Schema.Boolean,
	draft: Schema.String,
	error: Schema.NullOr(Schema.String),
})
export type UsageLimitModel = typeof UsageLimitModel.Type

export const UsageLimitMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedEdit: {},
	ClickedCancel: {},
	UpdatedDraft: { value: Schema.String },
	SubmittedLimit: { limit: Schema.Number },
	ClickedClearLimit: {},
	ClickedRequestMore: {},
})

export const UsageLimitEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** set this new limit */
	RequestedLimit: { limit: Schema.Number },
	/** remove the limit */
	RequestedClearLimit: {},
	/** ask an admin for more: the `request` button was pressed */
	RequestedMore: {},
})

/** Why a new limit isn't allowed, or undefined. */
export const limitProblem = (props: UsageLimitProps, limit: number): string | undefined => {
	if (!Number.isFinite(limit)) {
		return "Enter a number."
	}
	const min = props.min ?? 0
	if (limit < min) {
		return `The limit can't be below ${amount(props, min)}.`
	}
	if (props.max !== undefined && limit > props.max) {
		return `The limit can't be above ${amount(props, props.max)}.`
	}
	if (
		props.step !== undefined &&
		props.step > 0 &&
		Math.abs(limit / props.step - Math.round(limit / props.step)) > 1e-9
	) {
		return `Use a multiple of ${amount(props, props.step)}.`
	}
	return undefined
}

const UsageLimitDefinition = /* @__PURE__ */ Component.define({
	name: "UsageLimit",
	props: UsageLimitProps,
	model: UsageLimitModel,
	message: UsageLimitMessage,
	events: UsageLimitEvents,
	reads: { locale: localeSource },
})

/** The limit editor with no view: `Html.component(UsageLimitLogic)` or `Native.component(UsageLimitLogic)` draws it. */
export const UsageLimitLogic = /* @__PURE__ */ UsageLimitDefinition.logic({
	init: () => ({ editing: false, draft: "", error: null }),
	update: {
		ClickedEdit: ($) =>
			canEdit($.props)
				? $.evolve({ editing: true, draft: $.props.limit === null ? "" : String($.props.limit), error: null })
				: $.model,
		ClickedCancel: ($) => $.evolve({ editing: false, draft: "", error: null }),
		UpdatedDraft: ($, { value }) => $.evolve({ draft: value, error: null }),
		SubmittedLimit: ($, { limit }) => {
			if (!canEdit($.props) || isPending($.props)) {
				return $.model
			}
			const problem = limitProblem($.props, limit)
			return problem !== undefined
				? $.evolve({ error: problem })
				: $.evolve({ editing: false, draft: "", error: null }).emit(UsageLimitEvents.RequestedLimit({ limit }))
		},
		ClickedClearLimit: ($) =>
			canClear($.props) && $.props.limit !== null && !isPending($.props)
				? $.evolve({ editing: false, draft: "", error: null }).emit(UsageLimitEvents.RequestedClearLimit())
				: $.model,
		ClickedRequestMore: ($) =>
			$.props.request !== undefined && $.props.request.sent !== true
				? $.emit(UsageLimitEvents.RequestedMore())
				: $.model,
	},
})

// ---- prepaid credits ---------------------------------------------------------------------------------
// Credits bought, given or granted in batches, each with its own end date. A run draws on the batch
// that ends soonest, so nothing goes to waste. Limits cap what a scope may spend in a period: the app
// says which limits count a run (the workspace's, the person's, the feature's).

export const CreditGrant = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** what's left of it */
	left: Schema.Number,
	/** when it ends, as an ISO timestamp */
	expires: Schema.String,
})
export type CreditGrant = typeof CreditGrant.Type

const round = (n: number) => Math.round(n * 100) / 100

/** The grants a run may draw on at `now`, the one that ends soonest first. */
export const liveGrants = <G extends CreditGrant>(grants: ReadonlyArray<G>, now: string): ReadonlyArray<G> =>
	grants.filter((g) => g.expires > now && g.left > 0).toSorted((a, b) => a.expires.localeCompare(b.expires))

/** What's left to spend at `now`, across the grants not yet ended. */
export const creditBalance = (grants: ReadonlyArray<CreditGrant>, now: string) =>
	round(liveGrants(grants, now).reduce((n, g) => n + g.left, 0))

/** The grants after `cost` is drawn, soonest to end first, and what they couldn't cover. */
export const drawCredits = <G extends CreditGrant>(grants: ReadonlyArray<G>, cost: number, now: string): { readonly grants: ReadonlyArray<G>; readonly short: number } => {
	const take = new Map<string, number>()
	let owed = round(cost)
	for (const g of liveGrants(grants, now)) {
		if (owed <= 0) break
		const part = Math.min(g.left, owed)
		take.set(g.id, part)
		owed = round(owed - part)
	}
	return { grants: grants.map((g) => (take.has(g.id) ? { ...g, left: round(g.left - take.get(g.id)!) } : g)), short: owed }
}

/** The first limit that `cost` would take past its cap, of the limits that count it; undefined when it fits. */
export const limitPassed = <L extends { readonly cap: number; readonly spent: number }>(limits: ReadonlyArray<L>, cost: number): L | undefined =>
	limits.find((l) => round(l.spent + cost) > l.cap)
