import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { formatNumber } from "./domain/Format.ts"
import { Outcome } from "./domain/Outcome.ts"
import { CheckRun, type ChecksState, checksSummary } from "./domain/Checks.ts"
import { labels } from "./locale/labels.ts"
import { checksLabels } from "./locale/en/checks.ts"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

const { t } = labels(checksLabels)

// CI checks' core: a branch's checks and the two switches that hand the loop to the agent. Re-run
// and the switches are requests the app answers. The browser draws it in Checks.ts, a phone in
// native/Checks.ts.

export { CheckRun, type ChecksState, checksSummary }

/** "2 failed", "3 of 5 running", "All 6 passed": the checks in a few words. */
export const checksText = (checks: ReadonlyArray<Pick<CheckRun, "status">>, locale?: string, from: object = {}) => {
	const { state, counts } = checksSummary(checks)
	switch (state) {
		case "none": return t(from, "checks.noChecks")
		case "failed": return t(from, "checks.nFailed", { n: formatNumber(counts.failed, locale) })
		case "pending": return t(from, "checks.nRunning", { n: formatNumber(counts.pending, locale) })
		case "passed": return counts.passed === 1 ? t(from, "checks.passed") : t(from, "checks.allPassed", { n: formatNumber(counts.passed, locale) })
	}
}

export const ChecksProps = /* @__PURE__ */ Schema.Struct({
	/** names the change these checks ran on, in events */
	id: Schema.String,
	checks: Schema.Array(CheckRun),
	/** a failed check goes back to the agent to fix; leave out for no switch */
	autoFix: Schema.optional(Schema.Boolean),
	/** merge once every required check passes; leave out for no switch */
	autoMerge: Schema.optional(Schema.Boolean),
	/** "rerun" offers Re-run on a failed check; "auto" lets the person flip the switches */
	can: Schema.Array(Schema.Literals(["rerun", "auto"])),
	/** the app's answer to the last request: "rerun:<check>", "auto-fix", "auto-merge" */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
	/** "CI checks" by default */
	label: Schema.optional(Schema.String),
	agentId: Schema.optional(Schema.String),
	locale: Schema.optional(Schema.String),
})
export type ChecksProps = typeof ChecksProps.Type

export const ChecksMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedRerun: { check: Schema.String },
	ToggledAutoFix: { on: Schema.Boolean },
	ToggledAutoMerge: { on: Schema.Boolean },
})

export const ChecksEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** run a failed check again; answer with outcome `rerun:<check>` */
	RequestedRerun: { id: Schema.String, check: Schema.String },
	RequestedAutoFix: { id: Schema.String, on: Schema.Boolean },
	RequestedAutoMerge: { id: Schema.String, on: Schema.Boolean },
})

/** The request on its way, if one is. */
export const pendingRequest = (props: ChecksProps) => (props.outcome?._tag === "Pending" ? props.outcome.request : null)
/** A failed check can run again, and nothing else is on its way. */
export const canRerun = (props: ChecksProps, check: string) =>
	props.can.includes("rerun") && pendingRequest(props) === null && props.checks.some((c) => c.name === check && c.status === "failed")

/** Why the app refused the last request, if it did. */
export const refusalOf = (props: ChecksProps) => (props.outcome?._tag === "Refused" ? props.outcome.reason : null)

/** Each status in words. */
export const statusWords: Record<CheckRun["status"], string> = { passed: "Passed", failed: "Failed", pending: "In progress", skipped: "Skipped" }

const ChecksDefinition = /* @__PURE__ */ Component.define({
	name: "Checks",
	props: ChecksProps,
	model: Schema.Struct({}),
	message: ChecksMessage,
	events: ChecksEvents,
	reads: { locale: localeSource, theme: themeSource },
})

/** The checks with no view: hosts finish them with `Html.component(ChecksLogic)` or `Native.component(ChecksLogic)`. */
export const ChecksLogic = /* @__PURE__ */ ChecksDefinition.logic({
	init: () => ({}),
	update: ($, message) =>
		ChecksMessage.match(message, {
			ClickedRerun: ({ check }) => (canRerun($.props, check) ? $.emit(ChecksEvents.RequestedRerun({ id: $.props.id, check })) : $.model),
			ToggledAutoFix: ({ on }) =>
				$.props.can.includes("auto") && $.props.autoFix !== undefined && $.props.autoFix !== on ? $.emit(ChecksEvents.RequestedAutoFix({ id: $.props.id, on })) : $.model,
			ToggledAutoMerge: ({ on }) =>
				$.props.can.includes("auto") && $.props.autoMerge !== undefined && $.props.autoMerge !== on ? $.emit(ChecksEvents.RequestedAutoMerge({ id: $.props.id, on })) : $.model,
		}),
})
