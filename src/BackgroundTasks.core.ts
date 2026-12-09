import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { BackgroundTask, runningFirst, taskElapsed } from "./domain/BackgroundTask.ts"
import { formatElapsed } from "./domain/Time.ts"
import { Outcome } from "./domain/Outcome.ts"
import { Can } from "./domain/Permission.ts"
import { labels } from "./locale/labels.ts"
import { backgroundTasksLabels } from "./locale/en/backgroundTasks.ts"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

const { t } = labels(backgroundTasksLabels)

// Background tasks: the commands and subagents an agent's turn left running, with no view. Two
// layouts share these rules. "bar" sits above the composer: one line that says how many run, opening
// to a row per task with its clock, Open, and Stop turn. "pane" lists every task and shows the picked
// one's output as it arrives. Nothing stops one task alone, so Stop asks the app to stop the turn.
// The browser draws it in BackgroundTasks.ts, a phone in native/BackgroundTasks.ts.

export { BackgroundTask, runningFirst, taskElapsed }

export const BackgroundTasksProps = /* @__PURE__ */ Schema.Struct({
	/** names the turn or workspace in events */
	id: Schema.String,
	/** in any order; running ones list first */
	tasks: Schema.Array(BackgroundTask),
	/** the host's clock, as an ISO time; running tasks count up from it */
	now: Schema.String,
	/** "bar" by default */
	layout: Schema.optional(Schema.Literals(["bar", "pane"])),
	/** the pane's picked task; the first running one, or the first, when left out */
	selected: Schema.optional(Schema.NullOr(Schema.String)),
	/** "stop" offers Stop turn on running tasks */
	can: Can(["stop"]),
	/** the app's answer to Stop: request "stop" */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
	/** "Background tasks" by default */
	label: Schema.optional(Schema.String),
})
export type BackgroundTasksProps = typeof BackgroundTasksProps.Type

export const BackgroundTasksModel = /* @__PURE__ */ Schema.Struct({
	/** the bar is open; it starts closed, one line, so the conversation keeps the screen */
	open: Schema.Boolean,
	/** the task picked here since the app last picked one: the pane shows it; a phone's bar opens its output */
	picked: Schema.NullOr(Schema.String),
})
export type BackgroundTasksModel = typeof BackgroundTasksModel.Type

export const BackgroundTasksMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ToggledOpen: { open: Schema.Boolean },
	ClickedTask: { task: Schema.String },
	ClickedStop: {},
	/** the app picked a task: its pick shows */
	ChangedSelected: {},
})
export type BackgroundTasksMessage = typeof BackgroundTasksMessage.Type

export const BackgroundTasksEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** show `task`'s output: the bar asks the app to open its pane; the pane picks it and says so */
	RequestedOpen: { id: Schema.String, task: Schema.String },
	/** stop the turn, and every task with it; answer with outcome `stop` */
	RequestedStop: { id: Schema.String },
})
export type BackgroundTasksEvents = typeof BackgroundTasksEvents.Type

/** A Stop is on its way. */
export const stopping = (props: BackgroundTasksProps) => props.outcome?._tag === "Pending" && props.outcome.request === "stop"

/** Why the app refused the Stop, if it did. */
export const stopRefusal = (props: BackgroundTasksProps) =>
	props.outcome?._tag === "Refused" && props.outcome.request === "stop" ? props.outcome.reason : null

/** Stop turn shows on a task: allowed, and the task still runs. */
export const showsStop = (props: BackgroundTasksProps, task: BackgroundTask) => props.can.includes("stop") && task.state === "running"

/** The task the pane shows: the one picked here, else the app's, else the first running one or the first. */
export const shownTask = (props: BackgroundTasksProps, model: BackgroundTasksModel): BackgroundTask | null => {
	const ordered = runningFirst(props.tasks)
	const byId = (id: string | null | undefined) => (id == null ? undefined : ordered.find((x) => x.id === id))
	return byId(model.picked) ?? byId(props.selected) ?? ordered[0] ?? null
}

/** "Command" or "Subagent". */
export const kindWord = (from: object, task: BackgroundTask) => t(from, task.kind === "subagent" ? "backgroundTasks.subagent" : "backgroundTasks.command")

const stateKeys = {
	running: "backgroundTasks.stateRunning",
	finished: "backgroundTasks.stateFinished",
	failed: "backgroundTasks.stateFailed",
	stopped: "backgroundTasks.stateStopped",
} as const

/** "Finished · 12s", or "Finished" when how long isn't known. */
export const stateLine = (from: object, task: BackgroundTask, now: string) => {
	const ms = taskElapsed(task, now)
	return ms === null ? t(from, stateKeys[task.state]) : `${t(from, stateKeys[task.state])} · ${formatElapsed(ms)}`
}

/** The bar's line: "2 running", or "3 ended" once none runs. */
export const barCount = (from: object, tasks: ReadonlyArray<BackgroundTask>) => {
	const running = tasks.filter((x) => x.state === "running").length
	return running > 0 ? t(from, "backgroundTasks.running", { n: String(running) }) : t(from, "backgroundTasks.ended", { n: String(tasks.length) })
}

/** The exit code a terminal shows: null while it runs, none for a stopped task, which has no code of its own. */
/** How the task ended, as a terminal entry says it: null while it runs, none for one that was stopped. */
export const exitCodeOf = (task: BackgroundTask): { readonly exitCode?: number | null } =>
	task.state === "running" ? { exitCode: null } : task.state === "finished" ? { exitCode: 0 } : task.state === "failed" ? { exitCode: 1 } : {}

const BackgroundTasksDefinition = /* @__PURE__ */ Component.define({
	name: "BackgroundTasks",
	props: BackgroundTasksProps,
	model: BackgroundTasksModel,
	message: BackgroundTasksMessage,
	events: BackgroundTasksEvents,
	reads: { locale: localeSource, theme: themeSource },
	restore: false,
})

/**
 * The tasks with no view: the bar opens and closes, the pane picks a task, and Stop asks once while
 * nothing is on its way. Hosts finish it with `Html.component(BackgroundTasksLogic)` or
 * `Native.component(BackgroundTasksLogic)`.
 */
export const BackgroundTasksLogic = /* @__PURE__ */ BackgroundTasksDefinition.logic({
	init: () => ({ open: false, picked: null }),
	update: ($, message) =>
		BackgroundTasksMessage.match(message, {
			ToggledOpen: ({ open }) => $.evolve({ open }),
			// the pane shows the task; the bar on a phone opens its output under its row, and a second tap folds it
			ClickedTask: ({ task }) =>
				!$.props.tasks.some((x) => x.id === task) ? $.model
					: $.evolve({ picked: $.props.layout !== "pane" && $.model.picked === task ? null : task })
						.emit(BackgroundTasksEvents.RequestedOpen({ id: $.props.id, task })),
			ChangedSelected: () => $.evolve({ picked: null }),
			ClickedStop: () =>
				stopping($.props) || !$.props.tasks.some((x) => showsStop($.props, x)) ? $.model : $.emit(BackgroundTasksEvents.RequestedStop({ id: $.props.id })),
		}),
	// a new pick from the app wins over the one made here
	onPropsChange: (props, previous) => (props.selected !== previous.selected ? BackgroundTasksMessage.ChangedSelected() : undefined),
})
