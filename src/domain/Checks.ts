import { Schema } from "effect"

// A branch's CI checks, with no host: each check and the state of the whole.

// A check's status is the code host's own: passed, failed, pending (still running or not yet
// started; the host doesn't say which) and skipped. It reports a check the host runs, not a run this
// app performs, so it keeps the host's words rather than RunStatus.
export const PullRequestCheck = /* @__PURE__ */ Schema.Struct({
	name: Schema.String,
	status: Schema.Literals(["passed", "failed", "pending", "skipped"]),
	href: Schema.optional(Schema.String),
	/** a short line under its name: "2 tests failed", "Waiting for a runner" */
	description: Schema.optional(Schema.String),
	/** it must pass before the pull request can merge */
	required: Schema.optional(Schema.Boolean),
})
export type PullRequestCheck = typeof PullRequestCheck.Type

export const CheckRun = /* @__PURE__ */ Schema.Struct({
	...PullRequestCheck.fields,
	/** milliseconds it ran */
	duration: Schema.optional(Schema.Number),
})
export type CheckRun = typeof CheckRun.Type

export type ChecksState = "none" | "pending" | "passed" | "failed"

/** How many checks are in each state, and the state of the whole: failed beats pending beats passed. */
export const checksSummary = (checks: ReadonlyArray<Pick<CheckRun, "status">>) => {
	const count = (status: CheckRun["status"]) => checks.filter((c) => c.status === status).length
	const counts = { pending: count("pending"), passed: count("passed"), failed: count("failed"), skipped: count("skipped") }
	const state: ChecksState = checks.length === 0 ? "none" : counts.failed > 0 ? "failed" : counts.pending > 0 ? "pending" : "passed"
	return { state, counts }
}
