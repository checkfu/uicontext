import { Command } from "effect/ui"
import { Schema } from "effect"
import { Task, WorkMode, WorkRefused } from "../domain/Work.ts"
import { Work } from "../services/Work.ts"

// The writes the phone's screens make, over the same `Work` service as the browser's. The overview
// and the task are live, so nothing needs asking again; a screen maps a refusal to its message with
// `Command.match`.

/** Hands over an outcome as a new task. */
export class StartTask extends Command.Service<StartTask>()("work/native/StartTask", {
	args: { text: Schema.String, mode: WorkMode },
	success: Task,
	error: WorkRefused,
}) {
	static readonly layer = this.toLayer(Work.useSync((work) => ({ text, mode }) => work.start(text, { mode })))
}

/** A follow-up on a task. */
export class SendFollowUp extends Command.Service<SendFollowUp>()("work/native/SendFollowUp", {
	args: { task: Schema.String, text: Schema.String },
	error: WorkRefused,
}) {
	static readonly layer = this.toLayer(Work.useSync((work) => ({ task, text }) => work.send(task, text)))
}

/** Answers an action with outside impact. */
export class AnswerAsk extends Command.Service<AnswerAsk>()("work/native/AnswerAsk", {
	args: { task: Schema.String, entry: Schema.String, choice: Schema.String },
	error: WorkRefused,
}) {
	static readonly layer = this.toLayer(Work.useSync((work) => ({ task, entry, choice }) => work.answer(task, entry, choice)))
}

/** Lets the task use the apps it asked for, or not. */
export class GrantApps extends Command.Service<GrantApps>()("work/native/GrantApps", {
	args: { task: Schema.String, entry: Schema.String, allow: Schema.Boolean },
	error: WorkRefused,
}) {
	static readonly layer = this.toLayer(Work.useSync((work) => ({ task, entry, allow }) => work.grant(task, entry, allow)))
}

export class StopTask extends Command.Service<StopTask>()("work/native/StopTask", { args: { task: Schema.String } }) {
	static readonly layer = this.toLayer(Work.useSync((work) => ({ task }) => work.stop(task)))
}

export class MarkTaskRead extends Command.Service<MarkTaskRead>()("work/native/MarkTaskRead", { args: { task: Schema.String } }) {
	static readonly layer = this.toLayer(Work.useSync((work) => ({ task }) => work.markRead(task)))
}

export class PauseSchedule extends Command.Service<PauseSchedule>()("work/native/PauseSchedule", { args: { id: Schema.String, paused: Schema.Boolean } }) {
	static readonly layer = this.toLayer(Work.useSync((work) => ({ id, paused }) => work.pauseSchedule(id, paused)))
}

export class DeleteSchedule extends Command.Service<DeleteSchedule>()("work/native/DeleteSchedule", { args: { id: Schema.String } }) {
	static readonly layer = this.toLayer(Work.useSync((work) => ({ id }) => work.deleteSchedule(id)))
}

/** Runs a scheduled task now, as a new task. */
export class RunSchedule extends Command.Service<RunSchedule>()("work/native/RunSchedule", {
	args: { id: Schema.String },
	success: Task,
	error: WorkRefused,
}) {
	static readonly layer = this.toLayer(Work.useSync((work) => ({ id }) => work.runSchedule(id)))
}
