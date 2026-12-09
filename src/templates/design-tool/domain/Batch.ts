import type { Shape } from "../../../canvas/Scene.ts"

// An agent run as one batch on the page: its plan (a frame a step), where it got to, and what a
// resume skips. Each run's shapes carry its id as their prefix, so the batch is found on the canvas
// without a list of its own: Revert removes its frames, and a resume picks up past what's there.

export type PlanStatus = "todo" | "doing" | "done"

export interface PlanStep {
	readonly id: string
	readonly name: string
	readonly status: PlanStatus
}

/** The plan as it stands: frames drawn are done, the one on the go is doing, the rest wait. */
export const planOf = (
	frames: ReadonlyArray<{ readonly id: string; readonly name: string }>,
	drawn: ReadonlyArray<string>,
	building: string | null,
	working: boolean,
): ReadonlyArray<PlanStep> =>
	frames.map((f) => ({ ...f, status: drawn.includes(f.id) ? "done" : working && f.id === building ? "doing" : "todo" }))

/** How a plan step is marked: done, on the go, or waiting. */
export const markOf = (status: PlanStatus) => (status === "done" ? "✓" : status === "doing" ? "●" : "○")

/** "2 of 3 frames": how far the plan got. */
export const planProgress = (plan: ReadonlyArray<PlanStep>) => {
	const done = plan.filter((s) => s.status === "done").length
	return `${done} of ${plan.length} ${plan.length === 1 ? "frame" : "frames"}`
}

/** The shapes of a run already on the canvas, by id: what a resume leaves as they are. */
export const batchShapes = (shapes: ReadonlyArray<Shape>, run: string): ReadonlyArray<string> =>
	shapes.filter((s) => s.id === run || s.id.startsWith(`${run}-`)).map((s) => s.id)

/**
 * The frame a `Drew` step finishes: a step into a new frame means the one before it is done. With
 * `building` null nothing was on the go.
 */
export const finishedBy = (building: string | null, frame: string, top: boolean) =>
	building !== null && !top && building !== frame ? building : null

/** A finished run's frames still waiting for an answer: its variations, to compare and pick from. */
export const variationsOf = <F extends { readonly id: string }>(frames: ReadonlyArray<F>, reviewed: ReadonlyArray<string>): ReadonlyArray<F> =>
	frames.filter((f) => !reviewed.includes(f.id))

/** Keep this one: the run's other frames still waiting, to revert. */
export const keepOnly = (frames: ReadonlyArray<{ readonly id: string }>, reviewed: ReadonlyArray<string>, keep: string): ReadonlyArray<string> =>
	variationsOf(frames, reviewed).map((f) => f.id).filter((id) => id !== keep)
