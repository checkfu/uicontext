import { Schema } from "effect"

// Run policy: what an automation does on its own when runs fail, on any host. It retries a failed
// run a few times, turns itself off after too many failures in a row, stops runs that go over a
// budget, and can have an assistant look at each failure and propose a fix. The app keeps the policy and enforces it; these are its shape, its rules and its words.

/** At most this many retries, so a broken step can't run up a bill. */
export const MAX_RETRIES = 3
/** The failures in a row a policy can turn off after. */
export const PAUSE_AFTER = [3, 5, 10, 25] as const

export const RunPolicy = /* @__PURE__ */ Schema.Struct({
	/** retries of a failed run, 0 to 3, each after a longer wait */
	retries: Schema.Number,
	/** turn the automation off after this many failed runs in a row; null never does */
	pauseAfter: Schema.NullOr(Schema.Number),
	/** stop a run once it has used this much, in `unit`; null has no limit */
	budget: Schema.NullOr(Schema.Number),
	/** what the budget counts: "tasks", "credits", "AI tokens" */
	unit: Schema.String,
	/** an assistant explains each failed run and proposes a fix; left out where there's no assistant */
	watch: Schema.optional(Schema.Boolean),
})
export type RunPolicy = typeof RunPolicy.Type

export const defaultPolicy: RunPolicy = { retries: 1, pauseAfter: 5, budget: null, unit: "tasks" }

/** Minutes before each retry: 1, then 5, then 30. */
export const retryWaits = (retries: number): ReadonlyArray<number> => [1, 5, 30].slice(0, Math.max(0, Math.min(MAX_RETRIES, retries)))

/** Why a policy can't be kept, in words; undefined when it can. */
export const policyProblem = (policy: RunPolicy): string | undefined => {
	if (!Number.isInteger(policy.retries) || policy.retries < 0 || policy.retries > MAX_RETRIES) return `Retry 0 to ${MAX_RETRIES} times.`
	if (policy.pauseAfter !== null && (!Number.isInteger(policy.pauseAfter) || policy.pauseAfter < 1)) return "Turn off after at least 1 failed run."
	if (policy.budget !== null && (!Number.isFinite(policy.budget) || policy.budget <= 0)) return "Set a budget above 0, or no limit."
	return undefined
}

/** Whether these runs, newest first, call for turning the automation off: its last `pauseAfter` all failed. */
export const failuresInARow = (statuses: ReadonlyArray<string>) => {
	const at = statuses.findIndex((s) => s !== "failed")
	return at === -1 ? statuses.length : at
}
export const shouldPause = (policy: RunPolicy, statuses: ReadonlyArray<string>) =>
	policy.pauseAfter !== null && failuresInARow(statuses) >= policy.pauseAfter

/**
 * Whether the assistant watching an automation looks at this failure. One at a time: not while a fix
 * it proposed waits on a person, and not at the failure it looked at last, so a broken step that
 * fails every run costs one look.
 */
export const shouldLook = (policy: RunPolicy, watch: { readonly waiting: boolean; readonly last: string | null }, reason: string) =>
	policy.watch === true && !watch.waiting && watch.last !== reason

/** Whether a run that has used `used` goes over the budget. */
export const overBudget = (policy: RunPolicy, used: number) => policy.budget !== null && used > policy.budget

/** The policy in one line: "Retries twice · Off after 5 failures in a row · No budget". */
export const describePolicy = (policy: RunPolicy, format: (n: number) => string = String) =>
	[
		policy.retries === 0 ? "No retries" : policy.retries === 1 ? "Retries once" : policy.retries === 2 ? "Retries twice" : `Retries ${policy.retries} times`,
		policy.pauseAfter === null ? "Stays on" : `Off after ${policy.pauseAfter} failures in a row`,
		policy.budget === null ? "No budget" : `Stops at ${format(policy.budget)} ${policy.unit} a run`,
	].join(" · ")
