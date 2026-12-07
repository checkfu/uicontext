import { Schema } from "effect"
import { RunStatus } from "./Run.ts"

// A routine as data, with no host: its state, trigger, results, and the schedule preview.

export const RoutineState = /* @__PURE__ */ Schema.Literals(["active", "paused", "ended", "proposed", "draft"])
export type RoutineState = typeof RoutineState.Type

export const RoutineTrigger = /* @__PURE__ */ Schema.Struct({
	kind: Schema.Literals(["schedule", "event", "webhook", "manual"]),
	/** in plain words: "Every weekday at 9am", "When an issue enters Triage" */
	text: Schema.String,
	/** what the words were parsed into, shown beside them: "Mon–Fri 09:00", "0 9 * * 1-5" */
	parsed: Schema.optional(Schema.String),
})

export const RoutineResult = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** ISO 8601 */
	at: Schema.String,
	status: RunStatus,
	/** why it failed or was skipped */
	reason: Schema.optional(Schema.String),
	/** the run, task or turn it opened */
	href: Schema.optional(Schema.String),
})

/** The app's reading of a schedule the person is typing, for the editor's preview. */
export const SchedulePreview = /* @__PURE__ */ Schema.Struct({
	/** The exact text from RequestedPreview. */
	text: Schema.String,
	/** Echo RequestedPreview.request when requirePreview is enabled. */
	request: Schema.optional(Schema.String),
	parsed: Schema.optional(Schema.String),
	/** the next few runs, ISO 8601 */
	nextRuns: Schema.Array(Schema.String),
	/** why it can't be saved: "Routines can run at most every hour." */
	error: Schema.optional(Schema.String),
})
export type SchedulePreview = typeof SchedulePreview.Type

export const RoutineAction = /* @__PURE__ */ Schema.Literals(["pause", "resume", "test", "reschedule", "delete", "approve", "decline"])
export type RoutineAction = typeof RoutineAction.Type
