import { Schema } from "effect"
import { ToolCall } from "./ToolCall.ts"

// Work an agent starts in a turn and leaves running beside it, with no host: a command (a dev server,
// a watch) or a subagent it handed part of the job to. A task runs until it ends, is killed, or its
// turn ends; once the turn ends none runs. Nothing stops one task alone: the stop is the turn's.

export const BackgroundTaskKind = /* @__PURE__ */ Schema.Literals(["command", "subagent"])
export type BackgroundTaskKind = typeof BackgroundTaskKind.Type

export const BackgroundTaskState = /* @__PURE__ */ Schema.Literals(["running", "finished", "failed", "stopped"])
export type BackgroundTaskState = typeof BackgroundTaskState.Type

export const BackgroundTask = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	kind: BackgroundTaskKind,
	/** the command it runs, or what the subagent was asked */
	title: Schema.String,
	state: BackgroundTaskState,
	startedAt: Schema.String,
	/** null while it runs */
	endedAt: Schema.NullOr(Schema.String),
	/** the latest of what it printed or said */
	output: Schema.String,
	/** a subagent's own tool calls, which aren't in its turn's list */
	calls: Schema.optional(Schema.Array(ToolCall)),
})
export type BackgroundTask = typeof BackgroundTask.Type

/** Running tasks first, then the rest, each group in the order given. */
export const runningFirst = (tasks: ReadonlyArray<BackgroundTask>) => [
	...tasks.filter((t) => t.state === "running"),
	...tasks.filter((t) => t.state !== "running"),
]

/** Milliseconds a task has run, or ran; null when it ended in the same instant it began, so how long isn't known. */
export const taskElapsed = (task: BackgroundTask, now: string): number | null => {
	const ms = Math.max(0, Date.parse(task.endedAt ?? now) - Date.parse(task.startedAt))
	return task.endedAt !== null && ms < 1000 ? null : ms
}

/** The turn ended or was stopped: whatever still ran becomes `state`, ending at `at`. */
export const endTasks = (tasks: ReadonlyArray<BackgroundTask>, state: "finished" | "stopped", at: string) =>
	tasks.map((t) => (t.state === "running" ? { ...t, state, endedAt: at } : t))
