import { Schema } from "effect"

// Where someone is in a flow of steps, with no view: the browser draws it in src/Stepper.ts and a
// phone in src/native/Stepper.ts.

export const StepStatus = /* @__PURE__ */ Schema.Literals(["complete", "current", "upcoming", "error"])
export type StepStatus = typeof StepStatus.Type

export const Step = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	title: Schema.String,
	/** A line under the title: what the step asks for, or what went wrong. */
	description: Schema.optional(Schema.String),
	/** Can be skipped; the title says "Optional". */
	optional: Schema.optional(Schema.Boolean),
})
export type Step = typeof Step.Type

const statusWords: Record<StepStatus, string> = { complete: "completed", current: "current step", upcoming: "not started", error: "needs attention" }

/** The status of each step, from where someone is. */
export const stepStatus = (steps: ReadonlyArray<Step>, current: string, errors: ReadonlyArray<string> = [], completed: ReadonlyArray<string> = []) => {
	const at = steps.findIndex((s) => s.id === current)
	return steps.map((step, index): StepStatus =>
		errors.includes(step.id) ? "error" : step.id === current ? "current" : index < at || completed.includes(step.id) ? "complete" : "upcoming")
}

/** A step as a screen reader hears it: "Step 2 of 4: Invite your team · Optional, current step". */
export const stepWords = (step: Step, index: number, total: number, status: StepStatus) =>
	`Step ${index + 1} of ${total}: ${step.title}${step.optional === true ? " · Optional" : ""}${step.description === undefined ? "" : `, ${step.description}`}, ${statusWords[status]}`
